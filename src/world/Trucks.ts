import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Heap, Heaps } from './Heaps';
import { distance } from './math';
import type { Site } from './site';
import { Track } from './Track';

const T = balance.truck;

export interface Truck { readonly id: number; pos: Vec3; from: Vec3; yaw: number; yawFrom: number;
  /** Wohin der Greifer zuletzt gefasst hat, nur fuer die Anzeige */
  grab: Vec3 | null }

/**
 * Muldenkipper mit Ladekran. Sie fahren auf einem Ring um das Bauwerk, im Kolosseum auch durch die Arena, und greifen von dort grosse Haufen.
 * Der Ort auf dem Ring ist eine Strecke `s`, gezaehlt ab der Mitte der Suedseite nach Osten.
 */
export class Trucks {
  readonly list: Truck[] = [];
  private s: number[] = [];
  /** Wie lange der Spieler schon im Weg steht, und die Richtung, die der Wagen dann nimmt */
  private held: number[] = [];
  private detour: number[] = [];
  private wait = 0;
  private due = 0;
  private begun = new Set<number>();

  private readonly tracks: Track[];
  /** Mit zwei Strecken greift der Kran weiter, damit dazwischen nichts liegen bleibt */
  private readonly reach: number;

  constructor(private heaps: Heaps, site: Site) {
    this.tracks = [site.ring, site.ring?.inner].flatMap((r) => (r ? [new Track(r)] : []));
    this.reach = this.tracks.length > 1 ? T.wide : T.reach;
  }

  /** Jeder Wagen bleibt auf seiner Strecke. Gibt es eine zweite, wechseln sie sich ab. */
  private on(t: { id: number }) { return this.tracks[t.id % this.tracks.length]; }

  /** Was angefangen ist, wird ganz geladen */
  private work() {
    const list = this.heaps.list.filter((h) => h.resting && h.amount > (this.begun.has(h.id) ? 0 : T.bulk));
    this.begun = new Set(list.map((h) => h.id));
    return list;
  }

  step(dt: number, count: number, amount: number, player: Vec3) {
    if (!this.tracks.length || !count) return;
    while (this.list.length < count) {
      const id = this.list.length, track = this.on({ id }), s = (id * track.length) / T.most, { pos, yaw } = track.spot(s);
      this.s.push(s);
      this.held.push(0);
      this.detour.push(0);
      this.list.push({ id, pos, from: pos, yaw, yawFrom: yaw, grab: null });
    }
    const work = this.work();
    for (const t of this.list) this.drive(t, work, dt, player);
    this.due += amount;
    if ((this.wait -= dt) > 0) return;
    this.wait = T.pause;
    const near = this.list.flatMap((t) => work.map((h) => ({ t, h, d: distance([h.pos[0], 0, h.pos[2]], t.pos) })))
      .filter((o) => o.d < this.reach).sort((a, b) => b.h.amount - a.h.amount).slice(0, T.grabs * this.list.length);
    for (const t of this.list) t.grab = null;
    for (const { t, h } of near) {
      const n = Math.min(h.amount, this.due);
      if (n <= 1e-9) continue;
      this.heaps.hoist(h, n, [t.pos[0], T.bed, t.pos[2]], 'kipper');
      t.grab ??= h.pos;
      this.due -= n;
    }
    this.due = 0;
  }

  private drive(t: Truck, work: Heap[], dt: number, player: Vec3) {
    t.from = t.pos;
    t.yawFrom = t.yaw;
    const at = this.s[t.id], track = this.on(t), mates = this.list.filter((o) => o.id < t.id && this.on(o) === track);
    let goal = 0, score = 0;
    for (const h of work) {
      const s = track.stop(h.pos), v = h.amount / (this.reach + Math.abs(track.way(at, s)));
      if (v > score && distance([h.pos[0], 0, h.pos[2]], track.spot(s).pos) < this.reach && !mates.some((o) => Math.abs(track.way(this.s[o.id], s)) < T.near)) { score = v; goal = s; }
    }
    if (!score) return;
    let way = track.way(at, goal);
    if (Math.abs(way) < 1) { this.detour[t.id] = 0; return; }
    if (way * this.detour[t.id] < 0) way += this.detour[t.id] * track.length;
    const go = Math.sign(way);
    const ahead = (p: Vec3) => (p[0] - t.pos[0]) * dir[0] + (p[2] - t.pos[2]) * dir[1] > 0, { yaw } = track.spot(at + go * 0.5), dir = [Math.sin(yaw) * go, Math.cos(yaw) * go];
    // Rueckwaerts statt wenden: Der Wagen dreht sich nur an den Ecken
    let off = Math.atan2(Math.sin(yaw - t.yaw), Math.cos(yaw - t.yaw));
    if (Math.abs(off) > Math.PI / 2 + 0.01) off -= Math.sign(off) * Math.PI;
    t.yaw += Math.max(-T.turn * dt, Math.min(T.turn * dt, off));
    if (distance(player, t.pos) < T.brake && ahead(player)) {
      if ((this.held[t.id] += dt) > T.patience) { this.detour[t.id] = -go; this.held[t.id] = 0; }
      return;
    }
    this.held[t.id] = 0;
    if (this.list.some((o) => o.id < t.id && distance(o.pos, t.pos) < T.near && ahead(o.pos))) return;
    this.s[t.id] = at + go * Math.min(Math.abs(way), T.speed * dt * Math.max(0, Math.cos(off)));
    t.pos = track.spot(this.s[t.id]).pos;
  }
}

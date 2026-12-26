import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Heap, Heaps } from './Heaps';
import { distance } from './math';
import type { Site } from './site';

const T = balance.truck;

export interface Truck { readonly id: number; pos: Vec3; from: Vec3; yaw: number; yawFrom: number;
  /** Wohin der Greifer zuletzt gefasst hat, nur fuer die Anzeige */
  grab: Vec3 | null }

/**
 * Muldenkipper mit Ladekran. Sie fahren auf einem rechteckigen Ring um das Bauwerk und greifen von dort grosse Haufen.
 * Der Ort auf dem Ring ist eine Strecke `s`, gezaehlt ab der Mitte der Suedseite nach Osten.
 */
export class Trucks {
  readonly list: Truck[] = [];
  private s: number[] = [];
  private wait = 0;
  private due = 0;
  private begun = new Set<number>();

  constructor(private heaps: Heaps, private site: Site) {}

  private get round() { const { x, z } = this.site.ring!; return 4 * (x + z); }

  /** Punkt und Fahrtrichtung zu einer Strecke */
  private spot(s: number): { pos: Vec3; yaw: number } {
    const { x, z } = this.site.ring!, u = ((s % this.round) + this.round) % this.round;
    if (u < x) return { pos: [u, 0, z], yaw: Math.PI / 2 };
    if (u < x + 2 * z) return { pos: [x, 0, z - (u - x)], yaw: Math.PI };
    if (u < 3 * x + 2 * z) return { pos: [x - (u - x - 2 * z), 0, -z], yaw: -Math.PI / 2 };
    if (u < 3 * x + 4 * z) return { pos: [-x, 0, -z + (u - 3 * x - 2 * z)], yaw: 0 };
    return { pos: [-x + (u - 3 * x - 4 * z), 0, z], yaw: Math.PI / 2 };
  }
  /** Die Stelle auf dem Ring, die einem Haufen am naechsten liegt */
  private stop(p: Vec3) {
    const { x, z } = this.site.ring!, a = Math.max(-x, Math.min(x, p[0])), b = Math.max(-z, Math.min(z, p[2]));
    const sides = [
      { d: Math.abs(p[2] - z), s: a }, { d: Math.abs(p[0] - x), s: x + z - b },
      { d: Math.abs(p[2] + z), s: 2 * x + 2 * z - a }, { d: Math.abs(p[0] + x), s: 3 * x + 3 * z + b },
    ];
    return sides.reduce((m, o) => (o.d < m.d ? o : m)).s;
  }
  /** Kuerzester Weg mit Vorzeichen */
  private way(from: number, to: number) { const n = this.round, d = (((to - from) % n) + n) % n; return d > n / 2 ? d - n : d; }

  /** Was angefangen ist, wird ganz geladen */
  private work() {
    const list = this.heaps.list.filter((h) => h.resting && h.amount > (this.begun.has(h.id) ? 0 : T.bulk));
    this.begun = new Set(list.map((h) => h.id));
    return list;
  }

  step(dt: number, count: number, amount: number, player: Vec3) {
    if (!this.site.ring || !count) return;
    while (this.list.length < count) {
      const id = this.list.length, s = (id * this.round) / T.most, { pos, yaw } = this.spot(s);
      this.s.push(s);
      this.list.push({ id, pos, from: pos, yaw, yawFrom: yaw, grab: null });
    }
    const work = this.work();
    for (const t of this.list) this.drive(t, work, dt, player);
    this.due += amount;
    if ((this.wait -= dt) > 0) return;
    this.wait = T.pause;
    const near = this.list.flatMap((t) => work.map((h) => ({ t, h, d: distance([h.pos[0], 0, h.pos[2]], t.pos) })))
      .filter((o) => o.d < T.reach).sort((a, b) => b.h.amount - a.h.amount).slice(0, T.grabs * this.list.length);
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
    const at = this.s[t.id];
    let goal = 0, score = 0;
    for (const h of work) {
      const s = this.stop(h.pos), v = h.amount / (T.reach + Math.abs(this.way(at, s)));
      if (v > score && !this.list.some((o) => o.id < t.id && Math.abs(this.way(this.s[o.id], s)) < T.near)) { score = v; goal = s; }
    }
    if (!score) return;
    const way = this.way(at, goal);
    if (Math.abs(way) < 1) return;
    const go = Math.sign(way);
    const ahead = (p: Vec3) => (p[0] - t.pos[0]) * dir[0] + (p[2] - t.pos[2]) * dir[1] > 0, { yaw } = this.spot(at + go * 0.5), dir = [Math.sin(yaw) * go, Math.cos(yaw) * go];
    // Rueckwaerts statt wenden: Der Wagen dreht sich nur an den Ecken
    let off = Math.atan2(Math.sin(yaw - t.yaw), Math.cos(yaw - t.yaw));
    if (Math.abs(off) > Math.PI / 2 + 0.01) off -= Math.sign(off) * Math.PI;
    t.yaw += Math.max(-T.turn * dt, Math.min(T.turn * dt, off));
    if (distance(player, t.pos) < T.brake && ahead(player)) return;
    if (this.list.some((o) => o.id < t.id && distance(o.pos, t.pos) < T.near && ahead(o.pos))) return;
    this.s[t.id] = at + go * Math.min(Math.abs(way), T.speed * dt * Math.max(0, Math.cos(off)));
    t.pos = this.spot(this.s[t.id]).pos;
  }
}

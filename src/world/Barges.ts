import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Heap, Heaps } from './Heaps';
import { distance } from './math';
import type { Site } from './site';

const B = balance.barge;

export interface Barge { readonly id: number; pos: Vec3; from: Vec3; yaw: number; yawFrom: number;
  /** Wohin der Greifer zuletzt gefasst hat, nur fuer die Anzeige */
  grab: Vec3 | null }

/**
 * Flache Lastkaehne im Hafenbecken. Sie fahren zum groessten Haufen und laden ihn mit dem Greifer.
 * An Land reicht der Greifer nur bis `reach`, Ferneres zieht die Winde langsam heran, und fuer kleine Haufen lohnt sich beides nicht.
 */
export class Barges {
  readonly list: Barge[] = [];
  private wait = 0;
  private due = 0;
  private begun = new Set<number>();

  constructor(private heaps: Heaps, private site: Site) {}

  private ashore(h: Heap) { return h.pos[2] >= this.site.basin!.edge; }
  /** Was angefangen ist, wird ganz geladen */
  private work() {
    const list = this.heaps.list.filter((h) => h.resting && h.amount > (this.ashore(h) && !this.begun.has(h.id) ? B.bulk : 0));
    this.begun = new Set(list.filter((h) => this.ashore(h)).map((h) => h.id));
    return list;
  }
  /** Der Liegeplatz, von dem ein Kahn einen Haufen laedt */
  private berth(h: Heap): Vec3 {
    const [w, d] = this.site.half;
    return [Math.max(-w + B.margin, Math.min(w - B.margin, h.pos[0])), 0, Math.max(-d + B.margin, Math.min(this.site.basin!.edge - B.margin, h.pos[2]))];
  }

  step(dt: number, count: number, amount: number) {
    if (!this.site.basin) return;
    const [w, d] = this.site.half;
    while (this.list.length < count) {
      const i = this.list.length, pos: Vec3 = [(i === 1 ? 1 : i === 2 ? 0 : -1) * (w - 12), 0, -d + 14];
      this.list.push({ id: i, pos, from: pos, yaw: 0, yawFrom: 0, grab: null });
    }
    if (!count) return;
    const work = this.work();
    for (const b of this.list) this.sail(b, work, dt);
    this.due += amount;
    if ((this.wait -= dt) > 0) return;
    this.wait = B.pause;
    const all = this.list.flatMap((b) => work.map((h) => ({ b, h, d: distance([h.pos[0], 0, h.pos[2]], b.pos) }))).sort((a, b) => a.d - b.d);
    const near = all.filter((o) => o.d < B.reach), grabs = B.grabs * this.list.length;
    this.load(near.slice(0, grabs));
    // Was der Greifer nicht schafft, holt die Winde vom Land. Ein Rest im Wasser darf sie nicht aufhalten.
    this.due *= B.winch;
    this.load(all.filter((o) => o.d >= B.reach && this.ashore(o.h)).slice(0, Math.max(0, grabs - near.length)));
    this.due = 0;
  }

  private load(jobs: { b: Barge; h: Heap }[]) {
    for (const { b, h } of jobs) {
      const n = Math.min(h.amount, this.due);
      if (n <= 1e-9) continue;
      this.heaps.hoist(h, n, [b.pos[0], B.deck, b.pos[2]]);
      b.grab = h.pos;
      this.due -= n;
    }
  }

  private sail(b: Barge, work: Heap[], dt: number) {
    b.from = b.pos;
    b.yawFrom = b.yaw;
    // Jeder Kahn nimmt sich den Haufen vor, der im Verhaeltnis zum Weg am meisten bringt
    let best: Heap | null = null, score = 0;
    for (const h of work) {
      const s = (h.amount * (this.ashore(h) ? B.winch : 1)) / (B.reach + distance(this.berth(h), b.pos));
      if (s > score && !this.list.some((o) => o !== b && o.id < b.id && distance(o.pos, h.pos) < B.near)) { best = h; score = s; }
    }
    if (!best) return;
    const goal = this.berth(best);
    let dx = goal[0] - b.pos[0], dz = goal[2] - b.pos[2];
    const way = Math.hypot(dx, dz);
    if (way < (this.ashore(best) ? 1 : B.near)) return;
    dx /= way; dz /= way;
    for (const o of this.list) {
      const ox = b.pos[0] - o.pos[0], oz = b.pos[2] - o.pos[2], n = Math.hypot(ox, oz);
      if (o !== b && n < B.apart) { dx += (ox / (n || 1)) * 1.2; dz += (oz / (n || 1)) * 1.2; }
    }
    const want = Math.atan2(dx, dz), off = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
    b.yaw += Math.max(-B.turn * dt, Math.min(B.turn * dt, off));
    const [w, d] = this.site.half, v = B.speed * dt / Math.max(1, Math.hypot(dx, dz));
    b.pos = [Math.max(-w + B.margin, Math.min(w - B.margin, b.pos[0] + dx * v)), 0, Math.max(-d + B.margin, Math.min(this.site.basin!.edge - B.margin, b.pos[2] + dz * v))];
  }
}

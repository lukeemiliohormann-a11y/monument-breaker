import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { StructuralGraph, StructuralPart } from '../sim/statics/StructuralGraph';
import { add, distance } from './math';

const G = balance.digger;

export interface Digger { readonly id: number; pos: Vec3; from: Vec3; yaw: number; yawFrom: number;
  /** Bauteil unter dem Meissel, sonst -1 */
  target: number;
  /** Wohin der Meissel zeigt */
  tip: Vec3 | null }

/**
 * Abbruchbagger mit Hydraulikmeissel. Sie fahren an der aeussersten noch stehenden Bogenwand entlang und schlagen Pfeiler an,
 * bis der Bogenschub sie umwerfen kann. Einen Streifen, der noch steht, bringen sie nie allein zu Fall. Sind alle Pfeilerringe
 * weg, brechen sie die Keilwaende und die unteren Raenge ganz ab.
 */
export class Diggers {
  readonly list: Digger[] = [];
  /** Von aussen nach innen: die drei Pfeilerringe, dann Keilwaende und untere Raenge */
  private rings: StructuralPart[][];
  /** Ort auf dem Ring in Pfeilern, je Bagger */
  private at: number[] = [];
  private rest: number[] = [];
  private look = 0;

  constructor(private graph: StructuralGraph) {
    const names = [...new Set(graph.parts.flatMap((p) => (p.ring && p.unit === null ? [p.ring.name] : [])))];
    this.rings = names.map((n) => graph.parts.filter((p) => p.ring?.name === n && p.unit === null).sort((a, b) => a.ring!.at - b.ring!.at));
  }

  /** Aeusserster Ring, von dem noch etwas steht. Bei den Pfeilerringen zaehlt die Bogenwand darueber. */
  private front() {
    const i = this.rings.findIndex(([p]) => this.graph.parts.some((q) => q.ring?.name === p.ring!.name && (q.unit !== null || p.row === null) && this.graph.isStanding(q.id)));
    return i < 0 ? this.rings.length - 1 : i;
  }
  /** Pfeiler bleiben stehen, bis der Spieler sie faellt. Dahinter gilt keine Schonung. */
  private spared(p: StructuralPart) { return p.hp <= p.maxHp * G.chip && p.row !== null && !this.graph.isBare(p.id); }
  /** Platz vor dem Ring, `k` in Pfeilern */
  private stand(ring: number, k: number): Vec3 {
    const list = this.rings[ring], n = list.length, i = ((Math.floor(k) % n) + n) % n, a = list[i], b = list[(i + 1) % n], f = k - Math.floor(k);
    const x = a.pos[0] + (b.pos[0] - a.pos[0]) * f, z = a.pos[2] + (b.pos[2] - a.pos[2]) * f;
    const nx = Math.sin(a.yaw ?? 0) * (1 - f) + Math.sin(b.yaw ?? 0) * f, nz = Math.cos(a.yaw ?? 0) * (1 - f) + Math.cos(b.yaw ?? 0) * f;
    return [x + nx * G.stand, 0, z + nz * G.stand];
  }
  private way(from: number, to: number, n: number) { const d = (((to - from) % n) + n) % n; return d > n / 2 ? d - n : d; }

  /** Naechste Arbeit: erst ganze Pfeiler anschlagen, dann abraeumen, worauf nichts mehr liegt */
  private seek(d: Digger, ring: number) {
    const { graph } = this, list = this.rings[ring], n = list.length, k = this.at[d.id], taken = new Set(this.list.filter((o) => o !== d).map((o) => o.target));
    const near = (ids: { id: number; at: number }[]) => ids.filter((o) => !taken.has(o.id)).sort((a, b) => Math.abs(this.way(k, a.at, n)) - Math.abs(this.way(k, b.at, n)) || a.id - b.id)[0]?.id ?? -1;
    const whole = near(list.flatMap((p, at) => (graph.isStanding(p.id) && !this.spared(p) && (p.row === null || !graph.isBare(p.id)) ? [{ id: p.id, at }] : [])));
    if (whole >= 0) return whole;
    return near(graph.parts.flatMap((p) => {
      if (!graph.isStanding(p.id) || p.pos[1] - p.halfExtents[1] > G.high || !graph.isBare(p.id)) return [];
      const at = this.beside(p, list);
      return distance([p.pos[0], 0, p.pos[2]], this.stand(ring, at)) < G.reach ? [{ id: p.id, at }] : [];
    }));
  }
  private beside(p: StructuralPart, list: StructuralPart[]) {
    let best = 0, least = Infinity;
    list.forEach((q, i) => { const d = Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]); if (d < least) { least = d; best = i; } });
    return best;
  }

  step(dt: number, count: number, hit: (part: number, seconds: number, from: Vec3) => void) {
    if (!this.rings.length || !count) return;
    const ring = this.front(), list = this.rings[ring], n = list.length;
    while (this.list.length < count) {
      const id = this.list.length, k = (n * (0.25 + id / G.most)) % n, pos = this.stand(ring, k);
      this.at.push(k);
      this.rest.push(0);
      this.list.push({ id, pos, from: pos, yaw: 0, yawFrom: 0, target: -1, tip: null });
    }
    const fresh = (this.look -= dt) <= 0;
    if (fresh) this.look = G.look;
    for (const d of this.list) {
      const { graph } = this, held = d.target >= 0 ? graph.parts[d.target] : null;
      const done = !held || !graph.isStanding(held.id) || this.spared(held);
      if (done) { d.target = -1; d.tip = null; if (fresh) d.target = this.seek(d, ring); }
      d.from = d.pos;
      d.yawFrom = d.yaw;
      if (d.target >= 0) {
        const p = graph.parts[d.target], goal = p.ring && p.unit === null && p.ring.name === list[0].ring!.name ? list.indexOf(p) : this.beside(p, list);
        const way = this.way(this.at[d.id], goal, n), pace = (G.speed * dt) / distance(this.stand(ring, goal), this.stand(ring, goal + 1));
        this.at[d.id] = (this.at[d.id] + Math.sign(way) * Math.min(Math.abs(way), pace) + n) % n;
      }
      // Wechselt der Ring, faehrt er mit derselben Geschwindigkeit nach innen
      const to = this.stand(ring, this.at[d.id]), gap = distance(to, d.pos), go = Math.min(1, (G.speed * 1.2 * dt) / Math.max(gap, 1e-6));
      d.pos = add(d.pos, [(to[0] - d.pos[0]) * go, 0, (to[2] - d.pos[2]) * go]);
      const dx = d.pos[0] - d.from[0], dz = d.pos[2] - d.from[2];
      if (Math.hypot(dx, dz) > 1e-4) {
        // Ketten fahren vorwaerts wie rueckwaerts
        let off = Math.atan2(Math.sin(Math.atan2(dx, dz) - d.yaw), Math.cos(Math.atan2(dx, dz) - d.yaw));
        if (Math.abs(off) > Math.PI / 2) off -= Math.sign(off) * Math.PI;
        d.yaw += Math.max(-G.turn * dt, Math.min(G.turn * dt, off));
      }
      const p = d.target >= 0 ? graph.parts[d.target] : null;
      if (!p || gap > 0.5 || distance([p.pos[0], 0, p.pos[2]], d.pos) > G.reach) { d.tip = null; this.rest[d.id] = G.every; continue; }
      d.tip = [p.pos[0], Math.min(p.pos[1], G.aim), p.pos[2]];
      if ((this.rest[d.id] -= dt) > 0) continue;
      this.rest[d.id] = G.every;
      hit(d.target, G.every, d.pos);
    }
  }
}

import balance from '../data/balance.json';
import type { Vec3 } from './part';
import type { StructuralGraph } from './statics/StructuralGraph';

const R = balance.resonance;

/** Abstand zweier Quader */
const apart = (a: { pos: Vec3; halfExtents: Vec3 }, b: { pos: Vec3; halfExtents: Vec3 }) =>
  Math.hypot(...[0, 1, 2].map((k) => Math.max(0, Math.abs(a.pos[k] - b.pos[k]) - a.halfExtents[k] - b.halfExtents[k])));
const reach = (p: { pos: Vec3; halfExtents: Vec3 }, at: Vec3) => Math.hypot(...[0, 1, 2].map((k) => Math.max(0, Math.abs(p.pos[k] - at[k]) - p.halfExtents[k])));

/**
 * Glas schwingt mit jedem Schlag in der Naehe mit und klingt wieder ab. Bei 1 springt die Scheibe
 * und gibt ihren Nachbarn einen Stoss. Sind sie schon laut genug, laeuft der Bruch weiter.
 */
export class Resonance {
  readonly panes: number[];
  private level = new Map<number, number>();
  private near = new Map<number, { id: number; delay: number }[]>();
  /** Scheiben, die gleich springen */
  private due = new Map<number, number>();

  constructor(private graph: StructuralGraph) {
    const list = graph.parts.filter((p) => p.material === 'glas' && p.kind !== 'moebel');
    this.panes = list.map((p) => p.id);
    for (const p of list) {
      this.near.set(p.id, list.filter((o) => o !== p && apart(p, o) < R.touch)
        .map((o) => ({ id: o.id, delay: Math.hypot(...[0, 1, 2].map((k) => p.pos[k] - o.pos[k])) / R.speed })));
    }
  }

  /** Schwingung einer Scheibe von 0 bis 1 */
  of(id: number) { return this.level.get(id) ?? 0; }
  /** Wie laut das Glas im Ganzen singt: die lauteste stehende Scheibe */
  get loudest() { let most = 0; for (const v of this.level.values()) most = Math.max(most, v); return Math.min(1, most); }

  /** Ein Stoss bei `at`, zum Rand hin schwaecher */
  ring(at: Vec3, energy: number, radius = R.radius) {
    for (const id of this.panes) {
      if (!this.graph.isStanding(id)) continue;
      const k = 1 - reach(this.graph.parts[id], at) / radius;
      if (k > 0) this.push(id, energy * k, 0);
    }
  }

  private push(id: number, energy: number, delay: number) {
    const v = this.of(id) + energy;
    this.level.set(id, v);
    if (v >= 1 && !this.due.has(id)) this.due.set(id, delay);
  }

  /** Gibt die Scheiben zurueck, die in diesem Schritt springen. `carry` ist der Stoss an jeden Nachbarn. */
  step(dt: number, carry: number): number[] {
    if (!this.level.size) return [];
    const keep = 0.5 ** (dt / R.fade), out: number[] = [];
    for (const [id, v] of this.level) {
      if (!this.graph.isStanding(id)) { this.level.delete(id); this.due.delete(id); } else if (v * keep < 1e-3) this.level.delete(id); else this.level.set(id, v * keep);
    }
    for (const [id, wait] of this.due) if (wait <= dt) out.push(id); else this.due.set(id, wait - dt);
    for (const id of out) { this.level.delete(id); this.due.delete(id); }
    for (const id of out) for (const n of this.near.get(id)!) if (this.graph.isStanding(n.id) && !out.includes(n.id)) this.push(n.id, carry, n.delay);
    return out;
  }
}

import balance from '../data/balance.json';
import { nearestOnPart, type Vec3 } from '../sim/part';
import type { Simulation } from '../sim/Simulation';
import { distance } from './math';

const C = balance.crew;

export interface Apprentice { pos: Vec3; from: Vec3; target: number; wait: number; swings: number; yaw: number }

/** Lehrlinge schlagen mit, wo der Spieler gerade arbeitet. Sonst stehen sie oben auf der Mauer und klopfen ab, worauf nichts mehr liegt. */
export class Crew {
  readonly list: Apprentice[] = [];
  constructor(private sim: Simulation, private home: Vec3) {}

  /** `hit` traegt den Schaden ein; Lehrlinge loesen selbst nie einen Einsturz aus */
  step(dt: number, tempo: number, help: { part: number; from: Vec3 } | null, hit: (part: number, damage: number) => void) {
    const { sim } = this, shared = help && sim.crewMayHelp(help.part) ? help : null;
    while (this.list.length < sim.economy.crew()) {
      const pos: Vec3 = [this.home[0] + this.list.length * 0.8, 0, this.home[2]];
      this.list.push({ pos, from: pos, target: -1, wait: 0, swings: 0, yaw: 0 });
    }
    for (const [i, a] of this.list.entries()) {
      a.from = a.pos;
      if (shared) { if (a.target !== shared.part) { a.target = shared.part; a.wait = C.interval; } }
      else if (a.target < 0 || !sim.graph.isFree(a.target)) {
        a.target = -1;
        a.wait -= dt;
        if (a.wait > 0) continue;
        a.wait = 0.4;
        a.target = sim.crewTarget(a.pos, this.list.filter((o) => o !== a).map((o) => o.target));
        if (a.target < 0) continue;
      }
      const p = sim.graph.parts[a.target];
      const goal = shared ? this.beside(shared, i) : this.atop(a.target, i);
      const d = distance(goal, a.pos);
      if (d > 0.05) {
        const k = Math.min(1, (C.speed * dt) / d);
        a.yaw = Math.atan2(goal[0] - a.pos[0], goal[2] - a.pos[2]);
        a.pos = [a.pos[0] + (goal[0] - a.pos[0]) * k, a.pos[1] + (goal[1] - a.pos[1]) * k, a.pos[2] + (goal[2] - a.pos[2]) * k];
        a.wait = C.interval;
        continue;
      }
      a.wait -= dt;
      if (a.wait > 0) continue;
      if (shared) a.yaw = Math.atan2(p.pos[0] - a.pos[0], p.pos[2] - a.pos[2]);
      a.wait = C.interval / tempo;
      a.swings++;
      hit(a.target, sim.economy.crewDamage() * C.interval);
    }
  }

  /** Am Boden im Halbkreis um das Teil, der Platz des Spielers bleibt frei */
  private beside({ part, from }: { part: number; from: Vec3 }, i: number): Vec3 {
    const p = this.sim.graph.parts[part], turn = Math.atan2(from[0] - p.pos[0], from[2] - p.pos[2]) + (i % 2 ? -1 : 1) * C.apart * (1 + Math.floor(i / 2) * 0.6);
    const far: Vec3 = [p.pos[0] + Math.sin(turn) * 20, 0, p.pos[2] + Math.cos(turn) * 20], at = nearestOnPart(p, far);
    return [at[0] + Math.sin(turn) * 0.6, from[1], at[2] + Math.cos(turn) * 0.6];
  }
  /** Zu mehreren auf einem Teil stehen sie nebeneinander */
  private atop(part: number, i: number): Vec3 {
    const p = this.sim.graph.parts[part], side = ((i % C.team) - (C.team - 1) / 2) * 0.7, along = p.halfExtents[0] >= p.halfExtents[2];
    const x = Math.max(-p.halfExtents[0], Math.min(p.halfExtents[0], along ? side : 0)), z = Math.max(-p.halfExtents[2], Math.min(p.halfExtents[2], along ? 0 : side));
    const s = Math.sin(p.yaw ?? 0), c = Math.cos(p.yaw ?? 0);
    return [p.pos[0] + x * c + z * s, p.pos[1] + p.halfExtents[1], p.pos[2] - x * s + z * c];
  }
}

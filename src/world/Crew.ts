import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Simulation } from '../sim/Simulation';
import { distance } from './math';

const C = balance.crew;

export interface Apprentice { pos: Vec3; from: Vec3; target: number; wait: number; swings: number; yaw: number }

/** Lehrlinge stehen oben auf der Mauer und klopfen ab, worauf nichts mehr liegt */
export class Crew {
  readonly list: Apprentice[] = [];
  constructor(private sim: Simulation, private home: Vec3) {}

  /** `hit` traegt den Schaden ein; Lehrlinge loesen selbst nie einen Einsturz aus */
  step(dt: number, tempo: number, hit: (part: number, damage: number) => void) {
    const { sim } = this;
    while (this.list.length < sim.economy.crew()) {
      const pos: Vec3 = [this.home[0] + this.list.length * 0.8, 0, this.home[2]];
      this.list.push({ pos, from: pos, target: -1, wait: 0, swings: 0, yaw: 0 });
    }
    for (const a of this.list) {
      a.from = a.pos;
      if (a.target < 0 || !sim.graph.isFree(a.target)) {
        a.target = -1;
        a.wait -= dt;
        if (a.wait > 0) continue;
        a.wait = 0.4;
        a.target = sim.crewTarget(a.pos, this.list.map((o) => o.target));
        if (a.target < 0) continue;
      }
      const p = sim.graph.parts[a.target];
      const goal: Vec3 = [p.pos[0], p.pos[1] + p.halfExtents[1], p.pos[2]];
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
      a.wait = C.interval / tempo;
      a.swings++;
      hit(a.target, sim.economy.crewDamage() * C.interval);
    }
  }
}

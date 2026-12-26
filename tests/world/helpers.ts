import type { BuildingId } from '../../src/sim/Economy';
import { Session, IDLE, type Input } from '../../src/world/Session';
import { initPhysics } from '../../src/world/PhysicsWorld';

export const DT = 1 / 60;
export const start = async (seed = 1, building: BuildingId = 'kassenhaus') => { await initPhysics(); return new Session(building, seed); };
export const partId = (s: Session, name: string) => s.sim.graph.parts.find((p) => p.name === name)!.id;
export const advance = (s: Session, seconds: number, input: Partial<Input> = {}, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) { s.step({ ...IDLE, ...input }); each?.(); }
};

/** Substanz aus den echten Objekten gezaehlt, unabhaengig vom Substanzbuch */
export const counted = (s: Session) => {
  const g = s.sim.graph;
  const standing = g.parts.reduce((a, p) => a + (g.isStanding(p.id) ? p.hp : 0), 0) / g.hardness;
  const falling = s.physics.debris.reduce((a, d) => a + d.substance, 0);
  const heaps = s.heaps.list.reduce((a, h) => a + h.amount, 0) + s.heaps.flying.reduce((a, c) => a + c.amount, 0);
  return { standing, falling, heaps, total: standing + falling + heaps + s.sim.ledger.backpack + s.sim.ledger.sold };
};

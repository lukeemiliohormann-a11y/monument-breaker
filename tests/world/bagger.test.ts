import { beforeAll, describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { IDLE, Session } from '../../src/world/Session';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { counted } from './helpers';

beforeAll(initPhysics);
const G = balance.digger;
const start = (level = 5) => {
  const s = new Session('kolosseum', 1);
  s.sim.economy.building = 4;
  s.sim.economy.levels.bagger = level;
  return s;
};
const piers = (s: Session, ring = 'a') => s.sim.graph.parts.filter((p) => p.row === `ring-${ring}`);
const run = (s: Session, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 60; i++) { s.step({ ...IDLE }); each?.(); } };
/** So stark, dass ein Pfeiler in gut einer Sekunde angeschlagen ist */
const strong = (s: Session) => { s.sim.economy.levels.werkstatt_niveau = Math.ceil(Math.log(piers(s)[0].maxHp / s.sim.economy.diggerDamage()) / Math.log(balance.nodes.werkstatt_niveau.effect)); };

describe('Abbruchbagger', () => {
  it('ohne Stufe ist keiner da, am Kristallpalast auch nicht', () => {
    const s = start(0);
    run(s, 0.2);
    expect(s.diggers).toEqual([]);
    s.dispose();
    const p = new Session('kristallpalast', 1);
    p.sim.economy.levels.bagger = 3;
    run(p, 0.2);
    expect(p.diggers).toEqual([]);
    p.dispose();
  });
  it('schlaegt einen Pfeiler nach dem anderen an, bringt aber keinen Streifen allein zu Fall', () => {
    const s = start();
    strong(s);
    let jump = 0;
    run(s, 45, () => { for (const d of s.diggers) jump = Math.max(jump, Math.hypot(d.pos[0] - d.from[0], d.pos[2] - d.from[2])); });
    expect(s.diggers).toHaveLength(2);
    const chipped = piers(s).filter((p) => p.hp < p.maxHp);
    expect(chipped.length).toBeGreaterThan(6);
    for (const p of chipped) expect(p.hp / p.maxHp).toBeGreaterThan(balance.statics.breakAt);
    expect(piers(s).every((p) => s.sim.graph.isStanding(p.id))).toBe(true);
    expect(jump).toBeLessThan((G.speed / 60) * 1.5);
    expect(Math.abs(counted(s).total / s.sim.def.substance - 1)).toBeLessThan(1e-6);
    s.dispose();
  }, 60_000);
  it('ist der ganze Ring angeschlagen, steht er noch, und die beiden warten', () => {
    const s = start();
    for (const p of piers(s)) s.heaps.add(p.pos, s.sim.hurt(p.id, p.maxHp * (1 - G.chip))!.substance, -1);
    run(s, 8);
    expect(piers(s).every((p) => s.sim.graph.isStanding(p.id) && p.state !== 'cracking')).toBe(true);
    s.dispose();
  }, 60_000);
  it('faellt der aeussere Ring, geht es am zweiten weiter', () => {
    const s = start();
    strong(s);
    for (const p of s.sim.graph.parts) if (p.row === 'ring-a' || p.unit?.startsWith('aussen')) s.sim.graph.break(p.id);
    run(s, 40);
    expect(piers(s, 'b').some((p) => p.hp < p.maxHp)).toBe(true);
    s.dispose();
  }, 60_000);
  it('sind alle Pfeiler weg, raeumen sie Keilwaende und Raenge ab', () => {
    const s = start();
    strong(s);
    for (const p of s.sim.graph.parts) if (p.row || p.unit || p.name.startsWith('gewoelbe') || p.name.startsWith('oberrang') || p.name.startsWith('rang')) s.sim.graph.break(p.id);
    const up = () => s.sim.graph.parts.filter((p) => s.sim.graph.isStanding(p.id)).length, before = up();
    run(s, 45);
    expect(up()).toBeLessThan(before - 2);
    s.dispose();
  }, 60_000);
});

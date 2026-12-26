import { beforeAll, describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { initPhysics } from '../../src/world/PhysicsWorld';
import type { Session } from '../../src/world/Session';
import { watchCollapse } from './collapse';
import { advance, counted, partId, start } from './helpers';

beforeAll(initPhysics);

const COLLAPSES: Record<string, string[]> = {
  'vordere Reihe': ['stuetze-vl-0', 'stuetze-vm-0'],
  'hintere Reihe': ['stuetze-hm-0', 'stuetze-hr-0'],
  'alle Stuetzen, nur der unterste Block': ['vl', 'vm', 'vr', 'hl', 'hm', 'hr'].map((p) => `stuetze-${p}-0`),
  'alle Stuetzen': ['vl', 'vm', 'vr', 'hl', 'hm', 'hr'].flatMap((p) => [0, 1, 2, 3].map((i) => `stuetze-${p}-${i}`)),
};
const knock = (s: Session, names: string[]) => names.forEach((n) => s.breakPart(partId(s, n)));

describe.each(Object.entries(COLLAPSES))('Einsturz: %s', (_, names) => {
  it.each([1, 2, 3, 4])('faellt im Ganzen, zerlegt sich, nichts schwebt, Substanz bleibt (Seed %d)', async (seed) => {
    const s = await start(seed);
    const { events, released, floating, maxBodies, worst } = watchCollapse(s, names, 14);
    expect(released).toBeGreaterThan(0);
    const roof = events.filter((e) => e.type === 'release' && e.roof);
    expect(roof).toHaveLength(1);
    expect(events.some((e) => e.type === 'impact' && e.roof)).toBe(true);
    expect(events.some((e) => e.type === 'crush' && e.name.startsWith('schreibtisch')), 'der Schreibtisch wird getroffen').toBe(true);
    expect(floating).toEqual([]);
    expect(maxBodies).toBeLessThanOrEqual(balance.physics.maxBodies);
    expect(worst).toBeLessThan(0.001);
    expect(s.physics.dynamicCount(), 'nach 14 s liegt alles').toBe(0);
  });
});

it('gleicher Seed ergibt den gleichen Einsturz', async () => {
  const once = async () => {
    const s = await start(5);
    knock(s, COLLAPSES['vordere Reihe']);
    advance(s, 8);
    return s.heaps.list.map((h) => [h.amount.toFixed(4), ...h.pos.map((v) => v.toFixed(4))].join());
  };
  expect(await once()).toEqual(await once());
});

it('ueber dem Koerperlimit wird Ueberschuss zu Haufen', async () => {
  const s = await start();
  for (const p of s.sim.graph.parts) if (s.sim.graph.isStanding(p.id)) s.breakPart(p.id);
  let max = 0;
  advance(s, 6, {}, () => { max = Math.max(max, s.physics.dynamicCount()); });
  expect(max).toBeGreaterThan(100);
  expect(max).toBeLessThanOrEqual(balance.physics.maxBodies);
  expect(counted(s).total).toBeCloseTo(6100, 1);
});

it('ein Haufen auf der Mauer faellt, wenn die Mauer weg ist', async () => {
  const s = await start();
  const top = s.sim.graph.parts.filter((p) => p.name.startsWith('rueckwand-l-5'))[1];
  s.sim.ledger.move('standing', 'heaps', 5);
  s.heaps.add([top.pos[0], top.pos[1] + 0.6, top.pos[2]], 5, -1);
  advance(s, 1);
  expect(s.heaps.list[0].pos[1]).toBeCloseTo(2.7, 1);
  for (const p of s.sim.graph.parts) if (p.name.startsWith('rueckwand-l')) s.breakPart(p.id);
  advance(s, 2);
  for (const h of s.heaps.list) expect(h.pos[1]).toBeLessThan(0.15);
});

describe('Spieler', () => {
  it('kommt erst nach getaner Arbeit durch das Parktor', async () => {
    const s = await start();
    s.player.teleport([0, 0, -17]);
    advance(s, 3, { forward: 1, jump: true });
    expect(s.player.pos[2]).toBeGreaterThan(-20);
    expect(s.drain().some((e) => e.type === 'leave')).toBe(false);
  });
  it('laeuft auch im Sprung nicht durch eine Stuetze', async () => {
    const s = await start();
    s.player.teleport([-2.4, 0, 4]);
    advance(s, 3, { forward: 1, jump: true });
    expect(s.player.pos[2]).toBeGreaterThan(1.8 + 0.3 + 0.25);
    expect(s.player.pos[2]).toBeLessThan(2.6);
  });
  it('kommt unter einem Einsturz wieder frei', async () => {
    const s = await start();
    s.player.teleport([1.2, 0, 0.9]);
    knock(s, COLLAPSES['alle Stuetzen']);
    advance(s, 6);
    const from = [...s.player.pos];
    let far = 0;
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      s.player.teleport(from as [number, number, number]);
      advance(s, 1.5, { forward: 1, yaw });
      far = Math.max(far, Math.hypot(s.player.pos[0] - from[0], s.player.pos[2] - from[2]));
    }
    expect(far).toBeGreaterThan(1.5);
    expect(s.player.pos[1]).toBeGreaterThan(-0.1);
  });
  it('schlaegt, sammelt und verkauft mit echten Eingaben', async () => {
    const s = await start();
    s.player.teleport([-1.2, 0, 3]);
    advance(s, 8, { attack: true, pitch: -0.75 });
    expect(s.sim.ledger.backpack).toBeGreaterThan(10);
    const [x, , z] = s.site.chutes[0];
    s.player.teleport([x, 0, z + 1.2]);
    advance(s, 1.2);
    expect(s.sim.ledger.backpack).toBe(0);
    expect(s.sim.money).toBeGreaterThan(10);
  });
});

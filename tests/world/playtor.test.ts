import { expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { advance } from './helpers';
import { playBot } from './play';

it('Kassenhaus, Parktor, Brandenburger Tor: alles zu 100 % abtragbar', async () => {
  const first = await playBot('kassenhaus', 1);
  const before = first.session;
  expect(before.sim.economy.stones).toBe(1);
  before.player.teleport([0, 0, -17]);
  advance(before, 2, { forward: 1 });
  expect(before.drain().filter((e) => e.type === 'leave')).toHaveLength(1);

  const r = await playBot('brandenburger_tor', 1, true, before.sim.economy.next());
  before.dispose();
  expect(r.done, 'fertig').toBeGreaterThan(0);
  expect(r.collapse).toBeGreaterThan(0);
  expect(r.session.sim.ledger.sold).toBeCloseTo(430000, 0);
  expect(r.session.sim.economy.stones).toBe(2);
  expect(r.worst).toBeLessThan(0.001);
  expect(r.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
  for (const tool of ['hammer', 'vorschlaghammer'] as const) expect(r.session.sim.economy.tools).toContain(tool);
}, 280_000);

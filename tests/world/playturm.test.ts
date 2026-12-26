import { expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, isTool } from '../../src/sim/Economy';
import { forecastRun } from '../sim/forecast';
import { playBot } from './play';

/** Stand nach dem Tor, wie ihn die Prognose dort erreicht */
const afterTor = () => {
  const e = new Economy(), run = forecastRun(1, undefined, 2);
  e.building = 1;
  for (const id of run.bought) if (isTool(id)) e.tools = [...new Set([...e.tools, id])]; else e.levels[id]++;
  return e.next();
};

it('Leuchtturm: der Bot faellt ihn ins Becken und raeumt alles weg', async () => {
  const r = await playBot('leuchtturm', 1, true, afterTor());
  console.log('Stufen', JSON.stringify(Object.fromEntries(Object.entries(r.session.sim.economy.levels).filter(([, v]) => v))));
  expect(r.done, 'fertig').toBeGreaterThan(0);
  expect(r.collapse).toBeGreaterThan(0);
  // Der Plan verlangt, dass nie zehn Minuten ohne Ereignis vergehen
  expect(r.quiet).toBeLessThan(600);
  expect(r.worst).toBeLessThan(0.001);
  expect(r.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
  expect(r.by.kahn).toBeGreaterThan(r.session.sim.def.substance * 0.1);
  r.session.dispose();
}, 280_000);

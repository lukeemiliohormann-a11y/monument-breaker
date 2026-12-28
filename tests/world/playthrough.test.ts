import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { playBot } from './play';

describe('Kassenhaus mit Bot', () => {
  it('nur mit Teeloeffel und ohne Kauf ganz abtragbar', async () => {
    const r = await playBot('kassenhaus', 3, false);
    expect(r.earned).toBeGreaterThan(0);
    expect(r.earned).toBeLessThan(30);
    expect(r.collapse).toBeGreaterThan(0);
    expect(r.collapse).toBeLessThan(240);
    expect(r.done, 'zu 100 % abgetragen und verkauft').toBeGreaterThan(0);
    expect(r.session.sim.ledger.sold).toBeCloseTo(6100, 1);
    expect(r.worst).toBeLessThan(0.001);
    expect(r.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
  }, 180_000);

  it.each([1, 2, 3])('mit Kaeufen: erster Kauf unter 30 s, fertig in 3 bis 7 min (Seed %d)', async (seed) => {
    const r = await playBot('kassenhaus', seed);
    expect(r.bought[0].at).toBeLessThan(30);
    expect(r.done / 60).toBeGreaterThanOrEqual(3);
    expect(r.done / 60).toBeLessThanOrEqual(7);
    expect(r.session.sim.ledger.sold).toBeCloseTo(6100, 1);
    expect(r.worst).toBeLessThan(0.001);
    expect(r.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
  }, 180_000);
});


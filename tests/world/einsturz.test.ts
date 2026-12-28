import { beforeAll, describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { ChainTracker } from '../../src/sim/ChainTracker';
import { readSave } from '../../src/sim/save';
import { Simulation } from '../../src/sim/Simulation';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { advance, counted, partId, start } from './helpers';

const { cash } = balance.collapse;
beforeAll(initPhysics);

describe('Sofortgeld beim Einsturz', () => {
  it('ein Sturz verkauft den groesseren Teil sofort, der Rest bleibt als Schutt liegen', () => {
    const s = new Simulation('kassenhaus', 1), { chain } = s.recordFall(20);
    s.ledger.move('standing', 'falling', 20);
    const r = s.land(20, chain)!;
    expect(cash).toBeGreaterThan(0.5);
    expect(r.amount).toBeCloseTo(20 * cash);
    expect(s.money).toBeCloseTo(20 * cash);
    expect(s.ledger.sold).toBeCloseTo(20 * cash);
    expect(s.ledger.heaps).toBeCloseTo(20 * (1 - cash));
    expect(s.ledger.falling).toBeCloseTo(0);
  });
  it('waechst die Kette danach noch, wird der hoehere Wert nachgezahlt', () => {
    const s = new Simulation('kassenhaus', 1), all = 1000;
    s.ledger.move('standing', 'falling', all);
    const first = s.recordFall(70).chain;
    s.land(70, first);
    s.recordFall(all - 70);
    s.land(all - 70, first);
    expect(s.money).toBeCloseTo(all * cash * new ChainTracker(6100, [{ start: 0, amount: all }]).bonus(0));
  });
  it('im Spiel: Substanz bleibt gleich, und das Geld kommt ohne einen Schritt zur Rutsche', async () => {
    const s = await start(1, 'kassenhaus');
    const sales: { by: string; gain: number }[] = [];
    for (const p of s.sim.graph.parts.filter((p) => p.name.startsWith('stuetze-v')).slice(0, 2)) s.breakPart(p.id);
    advance(s, 14, {}, () => { for (const e of s.drain()) if (e.type === 'sell') sales.push(e); });
    expect(sales.length).toBeGreaterThan(0);
    expect(sales.every((e) => e.by === 'einsturz')).toBe(true);
    expect(s.sim.money).toBeGreaterThan(100);
    expect(counted(s).total).toBeCloseTo(6100, 3);
  });
  it('was der Spieler abklopft, bringt weiter erst beim Verkauf Geld', async () => {
    const s = await start(1, 'kassenhaus');
    s.sim.ledger.move('standing', 'heaps', 10);
    s.heaps.add([0, 0, 13], 10, -1);
    advance(s, 2);
    expect(s.sim.money).toBe(0);
  });
  it('ein Spielstand merkt sich, was schon ausgezahlt ist, und alte Staende gehen weiter', async () => {
    const s = await start(1, 'kassenhaus');
    for (const p of s.sim.graph.parts.filter((p) => p.name.startsWith('stuetze-v')).slice(0, 2)) s.breakPart(p.id);
    advance(s, 14);
    const save = s.snapshot(), again = readSave(JSON.stringify(save))!;
    expect(again.chains).toEqual(save.chains);
    expect(save.chains.some((c) => (c.cashed ?? 0) > 0)).toBe(true);
    const old = { ...save, chains: save.chains.map(({ start: at, amount }) => ({ start: at, amount })) };
    expect(readSave(JSON.stringify(old))).not.toBeNull();
    expect(readSave(JSON.stringify({ ...save, chains: [{ start: 0, amount: 1, cashed: 'x' }] }))).toBeNull();
  });
  it('eine Nachzahlung meldet sich erst mit dem naechsten Aufschlag und nie am Kopf des Spielers', async () => {
    const s = await start(1, 'kassenhaus');
    let gain = 0, seen = 0;
    const before = s.sim.money, total = s.sim.def.substance;
    // Knapp unter der naechsten Stufe und schon ausgezahlt: Der naechste Bruch loest die Nachzahlung aus
    s.sim.chains.chains.push({ start: s.sim.time, amount: total * (balance.collapse.tiers[1].share - 1e-4), cashed: total * 0.03 });
    s.breakPart(partId(s, 'stuetze-vl-1'));
    expect(s.sim.money).toBeGreaterThan(before);
    advance(s, 14, {}, () => { for (const e of s.drain()) if (e.type === 'sell') {
      gain += e.gain;
      if (e.by !== 'einsturz') continue;
      seen++;
      expect(e.amount).toBeGreaterThan(0);
      expect(e.pos).not.toEqual(s.player.pos);
    } else if (e.type === 'milestone') gain += e.gain; });
    expect(seen).toBeGreaterThan(0);
    expect(s.sim.chains.chains.length).toBeGreaterThan(0);
    expect(gain).toBeCloseTo(s.sim.money - before, 4);
  });
});

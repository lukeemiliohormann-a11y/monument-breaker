import { beforeAll, describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Combo } from '../../src/sim/Combo';
import { Economy } from '../../src/sim/Economy';
import { readSave } from '../../src/sim/save';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { advance, partId, start } from './helpers';

const K = balance.combo;
beforeAll(initPhysics);

describe('Kettenzaehler', () => {
  it('zaehlt Einstuerze in Folge und hebt den Faktor bis zur Obergrenze', () => {
    const c = new Combo();
    expect(c.factor(0)).toBe(1);
    c.hit(0);
    expect(c.factor(1)).toBe(1);
    c.hit(3);
    expect(c.factor(3)).toBeCloseTo(1 + K.step);
    for (let i = 1; i < 60; i++) c.hit(3 + i);
    expect(c.factor(62)).toBeCloseTo(1 + K.most);
    expect(c.count).toBe(61);
  });
  it('was im selben Augenblick faellt, zaehlt einmal, haelt die Kette aber am Leben', () => {
    const c = new Combo();
    expect(c.hit(0)).toBe(true);
    expect(c.hit(K.gap / 2)).toBe(false);
    expect(c.count).toBe(1);
    expect(c.left(K.gap / 2)).toBe(1);
  });
  it('reisst nach der Frist und beginnt von vorn', () => {
    const c = new Combo();
    c.hit(0); c.hit(1); c.earn(50);
    expect(c.left(1 + K.window / 2)).toBeCloseTo(0.5);
    expect(c.factor(1 + K.window + 0.01)).toBe(1);
    c.hit(1 + K.window + 1);
    expect(c.count).toBe(1);
    expect(c.gain).toBe(0);
  });
});

describe('Kette im Spiel', () => {
  it('hebt Sofortgeld und zerschlagenen Schutt, aber keinen Verkauf an der Rutsche', async () => {
    const s = await start(1, 'kassenhaus'), { sim } = s;
    sim.ledger.move('standing', 'heaps', 40);
    const plain = sim.shatter(10, -1)!.gain;
    sim.combo.hit(sim.time); sim.combo.hit(sim.time + 1);
    expect(sim.shatter(10, -1)!.gain).toBeCloseTo(plain * (1 + K.step));
    expect(sim.sellLoose(10, -1)!.gain).toBeCloseTo(plain);
    sim.ledger.move('standing', 'falling', 10);
    expect(sim.land(10, sim.recordFall(10).chain)!.gain).toBeCloseTo(10 * balance.collapse.cash * (1 + K.step));
  });
  it('zwei weggeschlagene Stuetzen starten sie, der Rekord bleibt je Bauwerk erhalten', async () => {
    const s = await start(1, 'kassenhaus');
    for (const n of ['stuetze-vl-1', 'stuetze-vm-1']) s.breakPart(partId(s, n));
    const counts: { count: number; record: boolean }[] = [];
    advance(s, 8, {}, () => { for (const e of s.drain()) if (e.type === 'combo') counts.push(e); });
    expect(counts.length).toBeGreaterThan(0);
    const best = Math.max(...counts.map((c) => c.count)), { economy } = s.sim;
    expect(economy.records.kassenhaus).toBe(best);
    expect(counts[0].record).toBe(true);
    const save = readSave(JSON.stringify(s.snapshot()))!;
    expect(save.economy.records).toEqual({ kassenhaus: best });
    expect(economy.next().records).toEqual({ kassenhaus: best });
    expect(economy.clone().records).toEqual({ kassenhaus: best });
    expect(readSave(JSON.stringify({ ...save, economy: { ...save.economy, records: undefined } }))).not.toBeNull();
    expect(readSave(JSON.stringify({ ...save, economy: { ...save.economy, records: { kassenhaus: 'viel' } } }))).toBeNull();
  });
  it('Lehrlinge halten keine Kette am Leben', async () => {
    const s = await start(1, 'kassenhaus');
    Object.assign(s.sim.economy.levels, { erster_lehrling: 6, eingespielt: 8, werkstatt_niveau: 100 });
    let broke = 0, combo = 0;
    advance(s, 25, {}, () => { for (const e of s.drain()) { if (e.type === 'break') broke++; if (e.type === 'combo') combo++; } });
    expect(broke).toBeGreaterThan(0);
    expect(combo).toBe(0);
  });
  it('ein frischer Spielstand hat keine Rekorde', () => { expect(new Economy().records).toEqual({}); });
});

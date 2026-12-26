import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { ChainTracker } from '../../src/sim/ChainTracker';
import { Simulation } from '../../src/sim/Simulation';

describe('Substanzbuch', () => {
  it('bucht nur um und erhaelt die Summe', () => {
    const s = new Simulation('kassenhaus', 1);
    expect(s.ledger.total()).toBeCloseTo(6100);
    const r = s.strike(0)!;
    expect(r.substance).toBeCloseTo(2 * balance.tools.teeloeffel.interval);
    expect(s.ledger.standing).toBeCloseTo(6100 - r.substance);
    expect(s.ledger.heaps).toBeCloseTo(r.substance);
    expect(s.stow(r.substance, -1)).toBeCloseTo(r.substance);
    s.sell(1);
    expect(s.ledger.sold).toBeCloseTo(r.substance);
    expect(s.money).toBeCloseTo(r.substance);
    expect(s.ledger.total()).toBeCloseTo(6100);
  });
  it('nimmt nie mehr in den Rucksack, als passt', () => {
    const s = new Simulation('kassenhaus', 1);
    s.ledger.move('standing', 'heaps', 500);
    expect(s.capacity()).toBe(balance.economy.transportBase * balance.economy.backpackSeconds);
    expect(s.stow(500, -1)).toBeCloseTo(s.capacity());
    expect(s.stow(1, -1)).toBe(0);
  });
  it('lehnt unmoegliche Buchungen ab', () => {
    const s = new Simulation('kassenhaus', 1);
    expect(() => s.ledger.move('heaps', 'backpack', 5)).toThrow();
  });
});

describe('Einsturzkette', () => {
  it('steigt durch die Stufen und beginnt nach zehn Sekunden neu', () => {
    const c = new ChainTracker(1000);
    const a = c.add(5, 0);
    expect(c.bonus(a.chain)).toBe(1);
    expect(c.add(5, 1)).toMatchObject({ tier: 1, raised: true });
    expect(c.bonus(a.chain)).toBe(1.2);
    c.add(40, 5);
    expect(c.bonus(a.chain)).toBe(1.5);
    expect(c.add(100, 9).tier).toBe(3);
    expect(c.bonus(a.chain)).toBe(2);
    const b = c.add(5, 11);
    expect(b.chain).not.toBe(a.chain);
    expect(c.bonus(b.chain)).toBe(1);
    expect(c.bonus(-1)).toBe(1);
  });
  it('Einsturzschutt ist mehr wert als abgeklopfter', () => {
    const s = new Simulation('kassenhaus', 1);
    const chain = s.recordFall(1000).chain;
    s.ledger.move('standing', 'heaps', 16);
    s.stow(8, -1);
    s.stow(8, chain);
    s.sell(1);
    expect(s.money).toBeCloseTo(8 + 8 * 2);
  });
});

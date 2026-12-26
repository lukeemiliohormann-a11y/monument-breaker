import { describe, expect, it } from 'vitest';
import { admits, carry, PANE_REACH } from '../../src/view/AudioEngine';
import { DustFront } from '../../src/view/DustFront';
import { SITES } from '../../src/world/site';

const HALF = [16, 6] as const, spawn = SITES.brandenburger_tor.spawn;
const run = (f: DustFront, seconds: number, each: (t: number) => void) => { for (let t = 0; t < seconds; t += 1 / 60) { f.update(1 / 60); each(t); } };

describe('Staubfront', () => {
  it('rollt vom Tor nach aussen, erreicht den Startpunkt nach 1 bis 4 Sekunden und verschluckt dort die Sicht', () => {
    const f = new DustFront();
    f.raise([0, 0, 0], HALF, 1);
    let arrives = -1, thick = 0;
    run(f, 8, (t) => { const d = f.at(spawn[0], 1.7, spawn[2]); if (arrives < 0 && d > 0.15) arrives = t; thick = Math.max(thick, d); });
    expect(arrives).toBeGreaterThan(1);
    expect(arrives).toBeLessThan(4);
    expect(thick).toBeGreaterThan(0.6);
    expect(thick).toBeLessThanOrEqual(1);
  });

  it('gibt die Sicht nach spaetestens 11 Sekunden frei und verschwindet ganz', () => {
    const f = new DustFront();
    f.raise([0, 0, 0], HALF, 1);
    run(f, 1.2, () => {});
    f.raise([-4, 0, 2], HALF, 0.8);
    let last = 0;
    run(f, 25, (t) => { if (f.at(0, 1.7, 8) > 0.2) last = t; });
    expect(last).toBeLessThan(11);
    expect(f.at(0, 1.7, 8)).toBe(0);
    expect(f.puffs()).toHaveLength(0);
  });

  it('bleibt unten dicht und oben duenn, eine einzelne Saeule staubt nur in ihrer Naehe', () => {
    const f = new DustFront();
    f.raise([0, 0, 0], HALF, 1);
    run(f, 2, () => {});
    expect(f.at(0, 1.7, 12)).toBeGreaterThan(2 * f.at(0, 20, 12));
    const small = new DustFront();
    small.raise([0, 0, 4], [1.6, 1.6], 0.3);
    run(small, 10, () => { expect(small.at(spawn[0], 1.7, spawn[2])).toBe(0); });
  });

  it('haelt die Zahl der Wolken im Budget und alle Werte endlich', () => {
    const f = new DustFront();
    for (let i = 0; i < 14; i++) f.raise([i, 0, 0], HALF, 1);
    let most = 0;
    run(f, 6, () => { const p = f.puffs(); most = Math.max(most, p.length); for (const q of p) for (const v of [q.x, q.y, q.z, q.size, q.alpha, q.erode]) expect(Number.isFinite(v)).toBe(true); });
    expect(most).toBeGreaterThan(80);
    expect(most).toBeLessThanOrEqual(DustFront.MAX);
  });
});

it('der Aufschlag klingt auch, wenn das Bersten der Saeulen schon alle Stimmen belegt', () => {
  expect(admits(41, 'world')).toBe(false);
  expect(admits(41, 'impact')).toBe(true);
  expect(admits(80, 'impact')).toBe(false);
});

describe('Reichweite', () => {
  it('eine berstende Scheibe traegt durch die Halle, ein Loeffelschlag nicht', () => {
    expect(carry(50, PANE_REACH)).toBeGreaterThan(0.12);
    expect(carry(50)).toBeLessThan(0.05);
    // Aus der Naehe klingt beides wie bisher
    expect(carry(1, PANE_REACH)).toBe(carry(1));
  });
});

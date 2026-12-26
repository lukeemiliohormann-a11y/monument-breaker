import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { buildLeuchtturm, TURM } from '../../src/sim/buildings/leuchtturm';
import type { PartDef } from '../../src/sim/part';
import { Simulation } from '../../src/sim/Simulation';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';

const def = balance.buildings.leuchtturm;
const graph = () => new StructuralGraph(buildLeuchtturm(), def.substance, def.hardness);
const span = (list: PartDef[], k: 0 | 1 | 2) => [Math.min(...list.map((p) => p.pos[k] - p.halfExtents[k])), Math.max(...list.map((p) => p.pos[k] + p.halfExtents[k]))];
const run = (g: StructuralGraph, seconds: number) => {
  const clusters = [];
  for (let i = 0; i < seconds * 60; i++) clusters.push(...g.step(1 / 60).clusters);
  return clusters;
};
/** Nimmt aus jedem Pfeiler einer Seite die unterste Lage */
const notch = (g: StructuralGraph, side: (x: number, z: number) => boolean) => {
  for (const p of g.parts) if (p.shaft && p.isGrounded && p.name.startsWith('sockel') && side(p.pos[0], p.pos[2] - TURM.z)) g.break(p.id);
};

describe('Leuchtturm von Alexandria', () => {
  const parts = buildLeuchtturm(), tower = parts.filter((p) => !p.name.startsWith('rampe'));

  it('hat die Masse aus al-Balawis Messung: 30 m Kante, Stufen bis 62, 92 und 100 m, mit Statue 106 m', () => {
    const [x0, x1] = span(tower, 0), [y0, y1] = span(tower, 1);
    expect(x1 - x0).toBeCloseTo(30);
    expect([y0, y1]).toEqual([0, 106]);
    const tier = (n: string) => span(tower.filter((p) => p.name.startsWith(n)), 1);
    expect(tier('achteck')).toEqual([62, 92]);
    expect(tier('laterne')).toEqual([92, 100]);
    const eight = tower.filter((p) => p.name.startsWith('achteck'));
    expect(span(eight, 0)[1] - span(eight, 0)[0]).toBeCloseTo(16.4);
  });
  it('traegt oben Zeus und an den Ecken vier Tritonen', () => {
    expect(parts.filter((p) => p.label === 'triton')).toHaveLength(4);
    expect(parts.filter((p) => p.label === 'zeus')).toHaveLength(1);
  });
  it('hat eindeutige Namen und verteilt die Substanz nach den Anteilen der Balance', () => {
    expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
    expect(Object.values(def.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const g = graph(), sum = (n: string) => g.parts.filter((p) => p.name.startsWith(n)).reduce((a, p) => a + p.maxHp, 0) / def.hardness;
    expect(sum('sockel') / def.substance).toBeCloseTo(def.shares.sockel);
    expect(sum('rampe') / def.substance).toBeCloseTo(def.shares.rampe);
  });
  it('steht ohne Eingriff ruhig', () => {
    const g = graph();
    expect(run(g, 3)).toEqual([]);
    expect(g.parts.every((p) => p.state === 'intact')).toBe(true);
  });
  it('steht noch, wenn drei von sechs Pfeilern einer Seite fehlen', () => {
    const g = graph();
    notch(g, (x, z) => z < -9 && x < 0);
    expect(run(g, 5).flatMap((c) => c.parts).some((id) => g.parts[id].name === 'zeus')).toBe(false);
  });
  it.each([['Hafen', 0, -1], ['Land', 0, 1], ['Westen', -1, 0], ['Osten', 1, 0]])('kippt im Ganzen zur Kerbe: %s', (_, dx, dz) => {
    const g = graph();
    notch(g, (x, z) => x * dx + z * dz > 9);
    const falls = run(g, 6).filter((c) => c.parts.some((id) => g.parts[id].name === 'zeus'));
    expect(falls).toHaveLength(1);
    expect(falls[0].parts.filter((id) => g.parts[id].unit === 'turm')).toHaveLength(parts.filter((p) => p.unit === 'turm').length);
    expect(falls[0].cause).toBe('tip');
    // Drehachse waagrecht und quer zur Fallrichtung: Kreuzprodukt mit oben zeigt zur Kerbe
    const [ax, , az] = falls[0].sag!.axis;
    expect(-az * dx + ax * dz).toBeGreaterThan(0.9);
  });
});

it('gilt als geraeumt, auch wenn beim Umbuchen ein Rundungsrest stehen bleibt', () => {
  const s = new Simulation('leuchtturm', 1), rest = s.def.substance * 1e-14;
  s.ledger.move('standing', 'heaps', s.def.substance - rest);
  s.ledger.move('heaps', 'sold', s.ledger.heaps - 1000);
  expect(s.ledger.standing).toBeGreaterThan(1e-6);
  expect(s.autoCollect()).toBe(true);
});

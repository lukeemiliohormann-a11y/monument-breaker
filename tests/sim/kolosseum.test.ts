import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { buildKolosseum } from '../../src/sim/buildings/kolosseum';
import type { PartDef } from '../../src/sim/part';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';

const def = balance.buildings.kolosseum;
const graph = () => new StructuralGraph(buildKolosseum(), def.substance, def.hardness);
const run = (g: StructuralGraph, seconds: number) => {
  const clusters = [];
  for (let i = 0; i < seconds * 60; i++) clusters.push(...g.step(1 / 60).clusters);
  return clusters;
};
const units = (g: StructuralGraph, clusters: { parts: number[] }[]) => [...new Set(clusters.flatMap((c) => c.parts).map((id) => g.parts[id].unit).filter((u) => u?.startsWith('aussen')))].sort();
const id = (g: StructuralGraph, name: string) => g.parts.find((p) => p.name === name)!.id;
/** Ecken eines gedrehten Quaders von oben */
const corners = (p: PartDef) => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => {
  const x = a * p.halfExtents[0], z = b * p.halfExtents[2], s = Math.sin(p.yaw ?? 0), c = Math.cos(p.yaw ?? 0);
  return [p.pos[0] + x * c + z * s, p.pos[2] - x * s + z * c];
});

describe('Kolosseum', () => {
  const parts = buildKolosseum();

  it('hat die Masse nach Platner: Ellipse 188 x 156 m, 48,5 m hoch, Arena 86 x 54 m', () => {
    const all = parts.flatMap(corners), wide = (k: number) => Math.max(...all.map((c) => c[k])) - Math.min(...all.map((c) => c[k]));
    expect(Math.abs(wide(0) - 188)).toBeLessThan(0.8);
    expect(Math.abs(wide(1) - 156)).toBeLessThan(0.8);
    expect(Math.max(...parts.map((p) => p.pos[1] + p.halfExtents[1]))).toBeCloseTo(48.5);
    for (const [x, z] of all) expect((x / (86 / 2)) ** 2 + (z / (54 / 2)) ** 2).toBeGreaterThan(0.95);
  });
  it('steht aussen auf 80 Pfeilern, 2,40 m breit und 2,70 m tief, mit gut vier Meter weiten Boegen dazwischen', () => {
    const piers = parts.filter((p) => p.row === 'ring-a');
    expect(piers).toHaveLength(80);
    for (const p of piers) { expect(2 * p.halfExtents[0]).toBeCloseTo(2.4); expect(2 * p.halfExtents[2]).toBeCloseTo(2.7); }
    piers.forEach((p, i) => { const n = piers[(i + 1) % 80]; expect(Math.abs(Math.hypot(p.pos[0] - n.pos[0], p.pos[2] - n.pos[2]) - 2.4 - 4.2)).toBeLessThan(0.15); });
  });
  it('laesst auf beiden Achsen den Weg zur Arena frei', () => {
    const low = parts.filter((p) => p.pos[1] - p.halfExtents[1] < 2.2);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let r = 0; r < 100; r += 0.5) {
      const x = dx * r, z = dz * r;
      for (const p of low) {
        const s = Math.sin(p.yaw ?? 0), c = Math.cos(p.yaw ?? 0), a = x - p.pos[0], b = z - p.pos[2];
        expect(Math.abs(a * c - b * s) < p.halfExtents[0] + 1 && Math.abs(a * s + b * c) < p.halfExtents[2] + 1, `${p.name} bei ${x}, ${z}`).toBe(false);
      }
    }
  });
  it('hat eindeutige Namen, hoechstens 1450 Teile und verteilt die Substanz nach den Anteilen der Balance', () => {
    expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
    expect(parts.length).toBeLessThanOrEqual(1450);
    expect(Object.values(def.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const g = graph(), weigh = (test: (p: (typeof g.parts)[number]) => unknown) => g.parts.reduce((a, p) => a + (test(p) ? p.maxHp : 0), 0) / def.hardness / def.substance;
    expect(weigh((p) => p.row)).toBeCloseTo(def.shares.pfeiler);
    expect(weigh((p) => p.unit?.startsWith('aussen'))).toBeCloseTo(def.shares.aussen);
  });
  it('steht ohne Eingriff ruhig, jedes Teil hat Halt', () => {
    const g = graph();
    expect(run(g, 3)).toEqual([]);
    expect(g.parts.every((p) => p.state === 'intact')).toBe(true);
  });
  it('jeder Pfeiler darf einzeln fehlen, ohne dass die Aussenwand faellt', () => {
    for (const i of [0, 1, 7, 19, 20, 33, 40, 61, 79]) {
      const g = graph();
      g.break(id(g, `pfeiler-a-${i}`));
      expect(units(g, run(g, 3)), `Pfeiler ${i}`).toEqual([]);
    }
  });
  it('zwei Pfeiler nebeneinander reissen genau ihren Streifen ein, die Nachbarn stehen', () => {
    for (const i of [2, 18, 38, 57, 78]) {
      const g = graph();
      g.break(id(g, `pfeiler-a-${i}`));
      g.break(id(g, `pfeiler-a-${i + 1}`));
      expect(units(g, run(g, 4)), `Pfeiler ${i}`).toEqual([`aussen-${Math.floor(i / 2)}`]);
    }
  });
  it('faellt ein Streifen, stuerzen seine Gewoelbe mit, der zweite Ring bleibt', () => {
    const g = graph();
    for (const i of [2, 3]) g.break(id(g, `pfeiler-a-${i}`));
    run(g, 4);
    for (const s of [1, 2]) expect(g.isStanding(id(g, `gewoelbe-ab-1-${s}`))).toBe(false);
    expect(g.isStanding(id(g, 'pfeiler-b-3'))).toBe(true);
    expect(g.parts.filter((p) => p.unit === 'mitte-1').every((p) => g.isStanding(p.id))).toBe(true);
  });
  it('faellt eine Keilwand, verlieren die Sitzstufen auf beiden Seiten den Halt', () => {
    const g = graph();
    g.break(id(g, 'keilwand-5-0'));
    run(g, 2);
    expect(g.isStanding(id(g, 'rang-4-0'))).toBe(false);
    expect(g.isStanding(id(g, 'rang-5-0'))).toBe(false);
    expect(g.isStanding(id(g, 'rang-6-0'))).toBe(true);
  });
  it('haelt eine Sprengung ueber zwanzig Pfeiler im selben Schritt aus', () => {
    const g = graph();
    for (let i = 0; i < 20; i++) g.break(id(g, `pfeiler-a-${i}`));
    expect(units(g, run(g, 4)).length).toBeGreaterThanOrEqual(9);
  });
});

import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { buildKristallpalast, FOOT, PALAST } from '../../src/sim/buildings/kristallpalast';
import type { PartDef } from '../../src/sim/part';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';

const def = balance.buildings.kristallpalast;
const graph = () => new StructuralGraph(buildKristallpalast(), def.substance, def.hardness);
const span = (list: PartDef[], k: 0 | 1 | 2) => [Math.min(...list.map((p) => p.pos[k] - p.halfExtents[k])), Math.max(...list.map((p) => p.pos[k] + p.halfExtents[k]))];
const run = (g: StructuralGraph, seconds: number) => {
  const clusters = [];
  for (let i = 0; i < seconds * 60; i++) clusters.push(...g.step(1 / 60).clusters);
  return clusters;
};
const fallen = (g: StructuralGraph, clusters: { parts: number[] }[]) => new Set(clusters.flatMap((c) => c.parts).map((id) => g.parts[id].unit).filter(Boolean));

describe('Querschiff des Kristallpalasts', () => {
  const parts = buildKristallpalast(), M = PALAST.module;

  it('hat die Masse von 1851: 408 Fuss lang, Mittelschiff 72 Fuss, Scheitel 108 Fuss, alles im 24-Fuss-Raster', () => {
    const [x0, x1] = span(parts, 0), [y0, y1] = span(parts, 1), [z0, z1] = span(parts, 2);
    expect(M).toBeCloseTo(24 * FOOT);
    expect(Math.abs(z1 - z0 - 408 * FOOT)).toBeLessThan(0.6);
    expect(Math.abs(x1 - x0 - 120 * FOOT)).toBeLessThan(0.6);
    expect(y0).toBeCloseTo(0);
    expect(y1).toBeCloseTo(108 * FOOT, 0);
    const columns = parts.filter((p) => p.name.startsWith('saeule'));
    for (const p of columns) expect(Math.abs(p.pos[2] / M - Math.round(p.pos[2] / M - 0.5) - 0.5)).toBeLessThan(1e-6);
    const inner = columns.map((p) => Math.abs(p.pos[0])).filter((x) => x > M);
    expect(Math.min(...inner) * 2).toBeCloseTo(72 * FOOT);
  });
  it('laesst das Hauptschiff 72 Fuss breit durch die Mitte', () => {
    const inside = parts.filter((p) => p.name.startsWith('saeule') && Math.abs(p.pos[2]) < 35 * FOOT);
    expect(inside).toEqual([]);
  });
  it('besteht aus Eisen, Glas und Holz, das Glas ist eigenes Bauteil', () => {
    expect(new Set(parts.filter((p) => !p.name.startsWith('brunnen')).map((p) => p.material))).toEqual(new Set(['eisen', 'glas', 'holz']));
    const glass = parts.filter((p) => p.material === 'glas');
    expect(glass.length).toBeGreaterThan(150);
    expect(parts.length).toBeLessThanOrEqual(1300);
  });
  it('hat in der Mitte den glaesernen Brunnen, 27 Fuss hoch', () => {
    const well = parts.filter((p) => p.name.startsWith('brunnen'));
    expect(span(well, 1)[1]).toBeCloseTo(27 * FOOT, 1);
    expect(well.some((p) => p.material === 'glas')).toBe(true);
  });
  it('hat eindeutige Namen und verteilt die Substanz nach den Anteilen der Balance', () => {
    expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
    expect(Object.values(def.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const g = graph();
    expect(g.parts.filter((p) => p.material === 'glas' && !p.name.startsWith('brunnen')).reduce((a, p) => a + p.maxHp, 0) / def.hardness / def.substance).toBeCloseTo(def.shares.glas);
  });
  it('steht ohne Eingriff ruhig', () => {
    const g = graph();
    expect(run(g, 3)).toEqual([]);
    expect(g.parts.every((p) => p.state === 'intact')).toBe(true);
  });
  it('steht weiter, wenn alles Glas fehlt', () => {
    const g = graph();
    for (const p of g.parts) if (p.material === 'glas') g.break(p.id);
    const falls = run(g, 3);
    expect(falls.flatMap((c) => c.parts).filter((id) => g.parts[id].material === 'eisen')).toEqual([]);
  });
  it('eine Saeule reisst ihre Ecke mit, der Bogen darueber haelt auf den drei anderen', () => {
    const g = graph();
    g.break(g.parts.find((p) => p.name === 'saeule-innen-l-3-0')!.id);
    const falls = run(g, 4);
    expect(falls.length).toBeGreaterThan(0);
    expect(fallen(g, falls).size).toBe(0);
  });
  it('fehlen innen und aussen beide Saeulen einer Seite, faellt genau ein Joch und nicht das ganze Dach', () => {
    const g = graph();
    for (const n of ['saeule-innen-l-3-0', 'saeule-aussen-l-3-0']) g.break(g.parts.find((p) => p.name === n)!.id);
    const units = fallen(g, run(g, 4));
    expect(units.has('joch-3')).toBe(true);
    expect(units.size).toBeLessThanOrEqual(3);
  });
  it('bleibt auch dann stabil gerechnet, wenn alle Saeulen im Erdgeschoss zugleich brechen', () => {
    const g = graph();
    for (const p of g.parts) if (p.name.startsWith('saeule') && p.isGrounded) g.break(p.id);
    const t = performance.now();
    const falls = run(g, 0.5);
    expect(performance.now() - t).toBeLessThan(3000);
    expect(fallen(g, falls).size).toBe(18);
    expect(g.parts.filter((p) => g.isStanding(p.id) && p.pos[1] > 19)).toEqual([]);
  });
});

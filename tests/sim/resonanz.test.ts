import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { buildKristallpalast } from '../../src/sim/buildings/kristallpalast';
import { buildTor } from '../../src/sim/buildings/tor';
import { Resonance } from '../../src/sim/Resonance';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';

const R = balance.resonance, d = balance.buildings.kristallpalast;
const setup = () => { const g = new StructuralGraph(buildKristallpalast(), d.substance, d.hardness); return { g, r: new Resonance(g) }; };
const pane = (g: StructuralGraph, name: string) => g.parts.find((p) => p.name === name)!;
/** Laesst alles, was zerspringt, wirklich brechen und zaehlt mit */
const settle = (g: StructuralGraph, r: Resonance, level: number, seconds: number) => {
  const order: { id: number; at: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) for (const id of r.step(1 / 60, R.carry + level * R.carryPerLevel)) { g.break(id); order.push({ id, at: i / 60 }); }
  return order;
};

describe('Schwingendes Glas', () => {
  it('gibt es nur an Bauwerken mit Scheiben, der Brunnen zaehlt nicht', () => {
    const { g, r } = setup();
    expect(r.panes.length).toBeGreaterThan(150);
    expect(r.panes.some((id) => g.parts[id].name.startsWith('brunnen'))).toBe(false);
    expect(new Resonance(new StructuralGraph(buildTor(), 430000, 1.5)).panes).toEqual([]);
  });
  it('ein einzelner Schlag klingt ab, ohne dass etwas bricht', () => {
    const { g, r } = setup(), p = pane(g, 'dachglas-5-0');
    r.ring(p.pos, 0.1);
    expect(r.of(p.id)).toBeGreaterThan(0.05);
    expect(settle(g, r, 0, 30)).toEqual([]);
    expect(r.of(p.id)).toBeLessThan(0.01);
  });
  it('beharrliches Klopfen bringt die naechste Scheibe zum Springen, die fernste bleibt still', () => {
    const { g, r } = setup(), p = pane(g, 'wand-l-3-1'), far = pane(g, 'wand-r-14-1');
    let first = -1;
    for (let i = 0; i < 60 * 60 && first < 0; i++) { r.ring(p.pos, R.hum / 60); first = r.step(1 / 60, 0)[0] ?? -1; }
    expect(first).toBe(p.id);
    expect(r.of(far.id)).toBe(0);
  });
  it('ohne Knoten endet die Kette nach wenigen Scheiben, voll ausgebaut laeuft sie durch das ganze Dach', () => {
    const burst = (level: number) => {
      const { g, r } = setup();
      for (let i = 0; i < 6; i++) r.ring(pane(g, `dachglas-0-${i}`).pos, 0.5);
      const list = settle(g, r, level, 8);
      return { g, list };
    };
    const small = burst(0), big = burst(6);
    expect(small.list.length).toBeGreaterThan(2);
    expect(small.list.length).toBeLessThan(60);
    const roof = big.list.filter(({ id }) => big.g.parts[id].name.startsWith('dachglas'));
    expect(roof.length).toBe(108);
    // Nacheinander: Die Welle laeuft vom Nordende nach Sueden
    const at = (k: number) => roof.find(({ id }) => big.g.parts[id].name === `dachglas-${k}-2`)!.at;
    expect(at(6)).toBeGreaterThan(at(1));
    expect(at(17)).toBeGreaterThan(at(6));
    expect(at(17) - at(1)).toBeGreaterThan(1.2);
  });
});

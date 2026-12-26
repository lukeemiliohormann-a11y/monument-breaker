import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { buildKolosseum } from '../../src/sim/buildings/kolosseum';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';
import { Thrust } from '../../src/sim/Thrust';

const def = balance.buildings.kolosseum;
/** Laesst Statik und Bogenschub zusammen laufen. `notch` ist, was von jedem Pfeiler der Aussenwand noch da ist. */
const play = (push: number, notch: (at: number) => number, seconds = 40) => {
  const g = new StructuralGraph(buildKolosseum(), def.substance, def.hardness), t = new Thrust(g), piers = g.parts.filter((p) => p.row === 'ring-a');
  for (const p of piers) if (notch(p.ring!.at) < 1) g.damage(p.id, p.maxHp * (1 - notch(p.ring!.at)));
  const order: { unit: string; at: number }[] = [];
  for (const i of [10, 11]) g.break(piers[i].id);
  for (let i = 0; i < seconds * 60; i++) {
    for (const { part, share } of t.step(1 / 60, push)) g.damage(part, g.parts[part].maxHp * share);
    for (const c of g.step(1 / 60).clusters) {
      for (const u of new Set(c.parts.map((id) => g.parts[id].unit))) if (u?.startsWith('aussen')) order.push({ unit: u, at: i / 60 });
      t.fell(c.parts);
    }
  }
  return { g, order, piers };
};

describe('Bogenschub', () => {
  const P = balance.thrust.push;
  it('an heilen Pfeilern bleibt die Welle sofort stehen, schlaegt sie aber an', () => {
    const { g, order, piers } = play(P, () => 1, 6);
    expect(order.map((o) => o.unit)).toEqual(['aussen-5']);
    for (const i of [9, 12, 13]) expect(piers[i].hp / piers[i].maxHp, `Pfeiler ${i}`).toBeCloseTo(1 - P);
    expect(g.parts[piers[14].id].hp).toBe(piers[14].maxHp);
  });
  it('laeuft durch angeschlagene Pfeiler und haelt am ersten heilen Streifen', () => {
    const { order } = play(P, (at) => (at >= 6 && at <= 21 ? 0.5 : 1), 12);
    expect(order.map((o) => o.unit).sort()).toEqual(['aussen-10', 'aussen-3', 'aussen-4', 'aussen-5', 'aussen-6', 'aussen-7', 'aussen-8', 'aussen-9'].sort());
  });
  it('geht um den ganzen Ring, wenn jeder Pfeiler angeschlagen ist, ein Streifen nach dem anderen', () => {
    const { order } = play(P, () => 0.5);
    expect(order).toHaveLength(40);
    expect(new Set(order.map((o) => o.unit)).size).toBe(40);
    const times = order.map((o) => o.at);
    // Beide Wellen treffen sich gegenueber
    expect(order[39].unit).toBe('aussen-25');
    expect(times[39] - times[0]).toBeGreaterThan(5);
    expect(times[39] - times[0]).toBeLessThan(25);
  });
  it('mit allen Stufen reicht ein kleiner Anschlag je Pfeiler, an heilen kommt die Welle nicht weit', () => {
    const most = P + balance.nodes.bogenschub.effect * balance.nodes.bogenschub.max;
    expect(play(most, () => 0.88).order).toHaveLength(40);
    // Der Nachbar traegt danach mehr Last mit weniger Rest und kann noch nachgeben, weiter reicht es nicht
    expect(play(most, () => 1, 20).order.length).toBeLessThanOrEqual(3);
  });
  it('macht nichts, solange kein Streifen faellt', () => {
    const g = new StructuralGraph(buildKolosseum(), def.substance, def.hardness), t = new Thrust(g);
    t.fell([g.parts.find((p) => p.name === 'rang-3-0')!.id]);
    for (let i = 0; i < 120; i++) expect(t.step(1 / 60, 0.5)).toEqual([]);
  });
});

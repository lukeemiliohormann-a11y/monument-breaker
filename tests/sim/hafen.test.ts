import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, type NodeId } from '../../src/sim/Economy';
import { Simulation } from '../../src/sim/Simulation';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';
import { buildLeuchtturm, TURM } from '../../src/sim/buildings/leuchtturm';
import { forecastRun } from './forecast';

const N = balance.nodes;
const at = (levels: Partial<Record<NodeId, number>>) => {
  const e = new Economy();
  e.building = 2; e.tools = ['teeloeffel', 'vorschlaghammer'];
  Object.assign(e.levels, levels);
  return e;
};

describe('Knoten ab dem Leuchtturm', () => {
  const fresh: NodeId[] = ['breiter_schlag', 'fallrichtung', 'sortieranlage', 'eingespielt', 'fuehrerschein', 'lastkahn'];
  it('sind am Tor noch zu und kosten Grenzen aus dem Plan', () => {
    const e = at({ volltreffer: 1, kettenreaktion: 1, schuttrutsche: 1, erster_lehrling: 1, radlader: 1 });
    e.money = 1e9; e.building = 1;
    for (const id of fresh) expect(e.status(id), id).toBe('building');
    e.building = 2;
    for (const id of fresh) expect(e.status(id), id).toBe('buyable');
    expect([N.breiter_schlag.price, N.fallrichtung.price, N.sortieranlage.price, N.eingespielt.price, N.fuehrerschein.price]).toEqual([1.3e6, 790e3, 1e6, 190e3, 470e3]);
  });
  it('Breiter Schlag hebt jedes Schlagwerkzeug, Eingespielt die Helfer, Fuehrerschein den Radlader', () => {
    expect(at({ breiter_schlag: 2 }).hitDamage()).toBeCloseTo(at({}).hitDamage() * N.breiter_schlag.effect ** 2);
    expect(at({ erster_lehrling: 1, eingespielt: 1 }).crewDamage()).toBeCloseTo(at({ erster_lehrling: 1 }).crewDamage() * N.eingespielt.effect);
    expect(at({ radlader: 1, fuehrerschein: 2 }).loaderLoad()).toBeCloseTo(at({ radlader: 1 }).loaderLoad() * N.fuehrerschein.effect ** 2);
  });
  it('Fallrichtung trifft tragende Teile haerter und hebt den Einsturz in der Prognose', () => {
    expect(at({ fallrichtung: 2 }).bearingBonus()).toBeCloseTo(at({}).bearingBonus() + 2 * N.fallrichtung.effect);
    expect(at({ fallrichtung: 2 }).forecast().power).toBeGreaterThan(at({}).forecast().power);
  });
  it('Sortieranlage bringt je Stufe zehn Prozent mehr Erloes, im Rucksack wie ab Haufen', () => {
    const gain = (levels: Partial<Record<NodeId, number>>) => {
      const s = new Simulation('leuchtturm', 1, at(levels));
      s.ledger.move('standing', 'heaps', 20);
      const loose = s.sellLoose(10, -1)!.gain;
      s.stow(10, -1);
      return [loose, s.sell(10)!.gain];
    };
    gain({ sortieranlage: 3 }).forEach((g, i) => expect(g).toBeCloseTo(gain({})[i] * 1.3));
    expect(at({ sortieranlage: 3 }).forecast().income).toBeCloseTo(at({}).forecast().income * 1.3);
  });
  it('Lastkahn: ohne Stufe nichts, dann mit jeder Stufe um denselben Faktor mehr', () => {
    expect(at({}).bargeRate()).toBe(0);
    expect(at({}).barges()).toBe(0);
    expect(at({ lastkahn: 3 }).bargeRate()).toBeCloseTo(at({ lastkahn: 1 }).bargeRate() * N.lastkahn.effect ** 2);
    expect([1, 3, 4, 7, 8].map((l) => at({ lastkahn: l }).barges())).toEqual([1, 1, 2, 3, 3]);
    expect(at({ lastkahn: 1 }).forecast().transport).toBeGreaterThan(at({}).forecast().transport);
  });
  it.each([1, 0.75, 0.5])('bei %d Schlagleistung dauert der Leuchtturm 25 bis 50 Minuten', (skill) => {
    const run = forecastRun(skill);
    console.log(`Leuchtturm ${skill}: ${run.minutes[2].toFixed(1)} min, laengste Wartezeit ${run.longestWait} s, ${run.bought.length} Kaeufe`);
    expect(run.minutes[2]).toBeGreaterThanOrEqual(25);
    expect(run.minutes[2]).toBeLessThanOrEqual(50);
    expect(run.bought).toContain('lastkahn');
  });
});

describe('Fallrichtung', () => {
  const d = balance.buildings.leuchtturm;
  it('zeigt zur Kerbe und ist am heilen Turm unentschieden', () => {
    const g = new StructuralGraph(buildLeuchtturm(), d.substance, d.hardness);
    expect(g.lean()!.pull).toBeLessThan(0.02);
    for (const p of g.parts) if (p.shaft && p.isGrounded && p.name.startsWith('sockel') && p.pos[2] < TURM.z - 9 && p.pos[0] < 0) g.break(p.id);
    g.step(1 / 60);
    const { dir, pull } = g.lean()!;
    expect(dir[1]).toBeLessThan(-0.6);
    expect(pull).toBeGreaterThan(0.1);
  });
  it('gibt es am Tor nicht', async () => {
    const { buildTor } = await import('../../src/sim/buildings/tor');
    expect(new StructuralGraph(buildTor(), 430000, 1.5).lean()).toBeNull();
  });
});

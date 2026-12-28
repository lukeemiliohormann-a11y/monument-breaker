import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, type NodeId } from '../../src/sim/Economy';
import { forecastRun } from './forecast';

const N = balance.nodes;
const at = (levels: Partial<Record<NodeId, number>>, building = 4) => {
  const e = new Economy();
  e.building = building; e.tools = ['teeloeffel', 'vorschlaghammer'];
  Object.assign(e.levels, levels);
  return e;
};

describe('Knoten ab dem Kolosseum', () => {
  const fresh: NodeId[] = ['bagger', 'bogenschub', 'spolien', 'fuhrpark', 'diamantmeissel'];
  it('sind am Kristallpalast noch zu', () => {
    const e = at({ schwerer_aufprall: 1, sortieranlage: 1, grosse_schaufel: 1, materialkunde: 1 }, 3);
    e.money = 1e15;
    for (const id of fresh) expect(e.status(id), id).toBe('building');
    e.building = 4;
    for (const id of fresh) expect(e.status(id), id).toBe('buyable');
  });
  it('Bagger: ohne Stufe keiner, dann hoechstens zwei und je Stufe um denselben Faktor staerker', () => {
    expect(at({}).diggers()).toBe(0);
    expect(at({}).diggerDamage()).toBe(0);
    expect(at({ bagger: 3 }).diggerDamage()).toBeCloseTo(at({ bagger: 1 }).diggerDamage() * N.bagger.effect ** 2);
    expect([1, 4, 5, 8].map((l) => at({ bagger: l }).diggers())).toEqual([1, 1, 2, 2]);
  });
  it('Bogenschub hebt den Schub, Spolien den Verkaufspreis, Fuhrpark die Fahrzeuge, Diamantmeissel jeden Schlag und den Bagger', () => {
    expect(at({ bogenschub: 2 }).archPush()).toBeCloseTo(balance.thrust.push + 2 * N.bogenschub.effect);
    expect(at({ spolien: 2 }).proceeds()).toBeCloseTo(1 + 2 * N.spolien.effect);
    const base = { radlader: 1, muldenkipper: 1, raeumroboter: 1, bagger: 1 }, plain = at(base), f = at({ ...base, fuhrpark: 1 }), d = at({ ...base, diamantmeissel: 1 });
    expect(f.truckRate()).toBeCloseTo(plain.truckRate() * N.fuhrpark.effect);
    expect(f.loaderLoad()).toBeCloseTo(plain.loaderLoad() * N.fuhrpark.effect);
    expect(d.hitDamage()).toBeCloseTo(plain.hitDamage() * N.diamantmeissel.effect);
    expect(d.diggerDamage()).toBeCloseTo(plain.diggerDamage() * N.diamantmeissel.effect);
  });
  it.each([1, 0.75, 0.5])('bei %d Schlagleistung dauert das Kolosseum 25 bis 50 Minuten, jeder neue Knoten lohnt sich', (skill) => {
    const run = forecastRun(skill);
    console.log(`Kolosseum ${skill}: ${run.minutes.map((m) => m.toFixed(1)).join(' / ')} min, laengste Wartezeit ${run.longestWait} s, ${run.bought.length} Kaeufe`);
    expect(run.minutes[4]).toBeGreaterThanOrEqual(25);
    expect(run.minutes[4]).toBeLessThanOrEqual(50);
    expect(run.longestWait).toBeLessThan(600);
    for (const id of fresh) expect(run.bought, id).toContain(id);
  }, 90_000);
});

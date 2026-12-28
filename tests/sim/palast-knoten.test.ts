import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, type NodeId } from '../../src/sim/Economy';
import { forecastRun } from './forecast';

const N = balance.nodes;
const at = (levels: Partial<Record<NodeId, number>>) => {
  const e = new Economy();
  e.building = 3; e.tools = ['teeloeffel', 'vorschlaghammer'];
  Object.assign(e.levels, levels);
  return e;
};

describe('Knoten ab dem Kristallpalast', () => {
  const fresh: NodeId[] = ['muldenkipper', 'hydraulik', 'grosse_schaufel', 'abbruchroboter', 'schwerer_aufprall', 'resonanz', 'materialkunde'];
  it('sind am Leuchtturm noch zu', () => {
    const e = at({ breiter_schlag: 1, fallrichtung: 1, kettenreaktion: 1, eingespielt: 1, muldenkipper: 1, hydraulik: 1 });
    e.money = 1e12; e.building = 2;
    for (const id of fresh) expect(e.status(id), id).toBe('building');
    e.building = 3;
    for (const id of fresh) expect(e.status(id), id).toBe('buyable');
  });
  it('Muldenkipper: ohne Stufe nichts, dann mit jeder Stufe um denselben Faktor mehr und hoechstens drei Wagen', () => {
    expect(at({}).truckRate()).toBe(0);
    expect(at({ muldenkipper: 3 }).truckRate()).toBeCloseTo(at({ muldenkipper: 1 }).truckRate() * N.muldenkipper.effect ** 2);
    expect([0, 1, 3, 4, 7, 8].map((l) => at({ muldenkipper: l }).trucks())).toEqual([0, 1, 1, 2, 3, 3]);
  });
  it('Hydraulik und Grosse Schaufel heben Radlader und Kipper, nur die Schaufel auch die Roboter', () => {
    const base = { radlader: 1, muldenkipper: 1, raeumroboter: 1 }, plain = at(base), h = at({ ...base, hydraulik: 2 }), g = at({ ...base, grosse_schaufel: 2 });
    for (const [e, k] of [[h, N.hydraulik.effect ** 2], [g, N.grosse_schaufel.effect ** 2]] as const) {
      expect(e.loaderLoad()).toBeCloseTo(plain.loaderLoad() * k);
      expect(e.truckRate()).toBeCloseTo(plain.truckRate() * k);
    }
    expect(h.robotLoad()).toBeCloseTo(plain.robotLoad());
    expect(g.robotLoad()).toBeCloseTo(plain.robotLoad() * N.grosse_schaufel.effect ** 2);
  });
  it('Abbruchroboter heben die Lehrlinge, Materialkunde hebt Schlag und Transport', () => {
    expect(at({ erster_lehrling: 1, abbruchroboter: 1 }).crewDamage()).toBeGreaterThan(at({ erster_lehrling: 1 }).crewDamage());
    expect(at({ materialkunde: 2 }).hitDamage()).toBeCloseTo(at({}).hitDamage() * N.materialkunde.effect ** 2);
    expect(at({ materialkunde: 2 }).forecast().transport).toBeGreaterThan(at({}).forecast().transport);
  });
  it.each([1, 0.75, 0.5])('bei %d Schlagleistung dauert der Kristallpalast 25 bis 50 Minuten, jeder neue Knoten lohnt sich', (skill) => {
    const run = forecastRun(skill);
    console.log(`Kristallpalast ${skill}: ${run.minutes[3].toFixed(1)} min, laengste Wartezeit ${run.longestWait} s, ${run.bought.length} Kaeufe`);
    expect(run.minutes[3]).toBeGreaterThanOrEqual(25);
    expect(run.minutes[3]).toBeLessThanOrEqual(50);
    expect(run.longestWait).toBeLessThan(600);
    for (const id of fresh.filter((i) => i !== 'abbruchroboter' || skill < 1)) expect(run.bought, id).toContain(id);
  }, 60_000);
});

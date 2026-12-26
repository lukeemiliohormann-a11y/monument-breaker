import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, MASTERIES, needsOf, NODE_IDS, SYNERGIES, TOOL_IDS, type NodeId } from '../../src/sim/Economy';
import { BASICS, ON_FOOT, TACTICS, type TacticId } from '../../src/sim/tactics';
import { forecastRun } from './forecast';

const at = (levels: Partial<Record<NodeId, number>>, tools = [...TOOL_IDS]) => {
  const e = new Economy();
  e.building = 1; e.tools = tools;
  Object.assign(e.levels, levels);
  return e;
};

describe('Meisterschaft', () => {
  it('hebt nur das eigene Werkzeug, je Stufe um denselben Faktor', () => {
    const plain = at({}), e = at({ meister_vorschlaghammer: 3 });
    expect(e.hitDamage('vorschlaghammer')).toBeCloseTo(plain.hitDamage('vorschlaghammer') * balance.nodes.meister_vorschlaghammer.effect ** 3);
    for (const t of TOOL_IDS) if (t !== 'vorschlaghammer') expect(e.hitDamage(t), t).toBe(plain.hitDamage(t));
  });
  it('jedes Schlag- und Sprengwerkzeug hat eine, sie setzt das Werkzeug voraus', () => {
    for (const t of TOOL_IDS) if (balance.tools[t].damage > 0) expect(MASTERIES, t).toContain(`meister_${t}`);
    const e = at({}, ['teeloeffel']);
    e.money = 1e9;
    expect(e.status('meister_hammer')).toBe('parent');
    e.buy('hammer');
    expect(e.status('meister_hammer')).toBe('buyable');
  });
  it('ein ausgebauter einfacher Hammer schlaegt den nackten Presslufthammer', () => {
    const e = at({ meister_hammer: 10 }), perSecond = (t: 'hammer' | 'presslufthammer') => e.hitDamage(t) / e.hitInterval(t);
    expect(perSecond('hammer')).toBeGreaterThan(perSecond('presslufthammer') * 2);
  });
  it('schaltet auf zwei Stufen eine Eigenschaft frei', () => {
    for (const id of MASTERIES) {
      const [first, second] = (balance.nodes[id] as { traits: number[] }).traits;
      expect(at({ [id]: first - 1 }).trait(id, 1), id).toBe(false);
      expect(at({ [id]: first }).trait(id, 1), id).toBe(true);
      expect(at({ [id]: first }).trait(id, 2), id).toBe(false);
      expect(at({ [id]: second }).trait(id, 2), id).toBe(true);
      expect(second).toBeLessThanOrEqual(balance.nodes[id].max!);
    }
  });
});

describe('Synergien', () => {
  it('verbinden je zwei oder drei Zweige und heben sie alle', () => {
    expect(SYNERGIES.length).toBeGreaterThanOrEqual(6);
    for (const id of SYNERGIES) {
      const { lifts, effect } = balance.nodes[id] as { lifts: Parameters<Economy['boost']>[0][]; effect: number };
      expect(needsOf(id).length, id).toBeGreaterThanOrEqual(2);
      expect(needsOf(id).length, id).toBeLessThanOrEqual(3);
      expect(lifts.length, id).toBeGreaterThanOrEqual(2);
      for (const target of lifts) expect(at({ [id]: 2 }).boost(target), `${id} ${target}`).toBeCloseTo(effect ** 2);
    }
  });
  it('sind erst kaufbar, wenn alle Voraussetzungen ihre Stufe haben', () => {
    const e = at({ meister_vorschlaghammer: 3, meister_dynamit: 2 });
    e.money = 1e9;
    expect(e.status('sollbruch')).toBe('parent');
    e.levels.meister_dynamit = 3;
    expect(e.status('sollbruch')).toBe('buyable');
  });
  it('Automatik: Lehrlinge, Roboter und Baender wachsen gemeinsam', () => {
    const plain = at({ erster_lehrling: 1, raeumroboter: 1, foerderband: 1 }), e = at({ erster_lehrling: 1, raeumroboter: 1, foerderband: 1, nachtschicht: 1 }), k = balance.nodes.nachtschicht.effect;
    expect(e.crewDamage()).toBeCloseTo(plain.crewDamage() * k);
    expect(e.robotLoad()).toBeCloseTo(plain.robotLoad() * k);
    expect(e.beltRate()).toBeCloseTo(plain.beltRate() * k);
  });
});

describe('Radlader', () => {
  it('jede Stufe fasst mehr, ohne ihn gibt es keine Ladung', () => {
    expect(at({}).loaderLoad()).toBe(0);
    const one = at({ radlader: 1 }).loaderLoad();
    expect(one).toBeGreaterThan(at({}).capacity());
    expect(at({ radlader: 3 }).loaderLoad()).toBeCloseTo(one * balance.nodes.radlader.effect ** 2);
  });
  it('laufen oder fahren: In der Prognose zaehlt, was mehr schafft', () => {
    const driven = (levels: Partial<Record<NodeId, number>>) => (at(levels).loaderLoad() / balance.loader.cycle) * balance.loader.share;
    const walk = at({ groesserer_rucksack: 10, schnelle_schuhe: 6, truemmermagnet: 8, radlader: 1 }, ['teeloeffel']);
    expect(walk.forecast().transport).toBeCloseTo(walk.transport());
    expect(at({ radlader: 6 }, ['teeloeffel']).forecast().transport).toBeCloseTo(driven({ radlader: 6 }));
  });
});

describe('Taktiken', () => {
  it('alle Knoten und Werkzeuge gehoeren zu einer Taktik, zu den Grundlagen oder sind eine Synergie', () => {
    const known = new Set<string>([...BASICS, ...ON_FOOT, ...Object.values(TACTICS).flat(), ...SYNERGIES, 'teeloeffel']);
    for (const id of [...NODE_IDS, ...TOOL_IDS]) expect(known.has(id), id).toBe(true);
  });
  it('jede kommt allein ans Ziel, keine haengt die anderen weit ab', () => {
    const minutes = Object.fromEntries((Object.keys(TACTICS) as TacticId[]).map((id) => [id, forecastRun(0.75, [...BASICS, ...(id === 'steuer' ? TACTICS.wucht : ON_FOOT), ...TACTICS[id]]).minutes[1]]));
    console.log('Tor je Taktik:', Object.entries(minutes).map(([k, v]) => `${k} ${v.toFixed(1)} min`).join(', '));
    const list = Object.values(minutes);
    expect(Math.max(...list)).toBeLessThan(60);
    expect(Math.max(...list) / Math.min(...list)).toBeLessThan(1.3);
  }, 60_000);
});

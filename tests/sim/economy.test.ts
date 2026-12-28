import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy, NODE_IDS, TOOL_IDS, type ItemId } from '../../src/sim/Economy';
import { forecastRun } from './forecast';

describe('Kaufregeln', () => {
  it('kaufbar nur mit Geld, Vorgaenger und erreichtem Bauwerk', () => {
    const e = new Economy();
    expect(e.status('fester_griff')).toBe('money');
    expect(e.status('schnelles_handgelenk')).toBe('parent');
    expect(e.status('statikblick')).toBe('building');
    expect(e.status('hammer')).toBe('building');
    expect(e.status('teeloeffel')).toBe('max');
    e.money = 1e9;
    expect(e.buy('schnelles_handgelenk')).toBe(false);
    expect(e.buy('fester_griff')).toBe(true);
    expect(e.buy('schnelles_handgelenk')).toBe(true);
    e.building = 1;
    expect(e.status('hammer')).toBe('buyable');
  });
  it('Preis waechst je Stufe, die Hoechststufe haelt', () => {
    const e = new Economy();
    e.money = 1e9;
    for (let i = 0; i < 10; i++) {
      expect(e.price('fester_griff')).toBeCloseTo(12 * 1.6 ** i);
      const before = e.money, price = e.price('fester_griff');
      e.buy('fester_griff');
      expect(before - e.money).toBeCloseTo(price);
    }
    expect(e.status('fester_griff')).toBe('max');
    expect(e.buy('fester_griff')).toBe(false);
  });
  it('es gibt genau 55 Knoten und 8 Werkzeuge', () => {
    expect(NODE_IDS).toHaveLength(55);
    expect(TOOL_IDS).toHaveLength(8);
  });
  it('die alten Werkzeuge behalten ihre Plaetze in der Leiste', () => {
    expect(TOOL_IDS.slice(0, 4)).toEqual(['teeloeffel', 'suppenkelle', 'hammer', 'vorschlaghammer']);
  });
  it('ein Knoten kann ein Werkzeug voraussetzen', () => {
    const e = new Economy();
    e.money = 1e9; e.building = 1;
    expect(e.status('saugkraft')).toBe('parent');
    expect(e.status('sprengkraft')).toBe('parent');
    e.buy('schuttsauger'); e.buy('dynamit');
    expect(e.status('saugkraft')).toBe('buyable');
    expect(e.status('sprengkraft')).toBe('buyable');
  });
});

describe('Formeln', () => {
  const full = () => {
    const e = new Economy();
    e.building = 1;
    Object.assign(e.levels, { fester_griff: 3, schnelles_handgelenk: 2, blick_fuer_risse: 2, volltreffer: 1, statikblick: 2, kettenreaktion: 1,
      groesserer_rucksack: 4, schnelle_schuhe: 2, truemmermagnet: 1, schuttrutsche: 1, erster_lehrling: 2, werkstatt_niveau: 5 });
    e.tools = ['teeloeffel', 'suppenkelle', 'hammer'];
    return e;
  };
  it('Prognose wie im Auftrag', () => {
    const e = full(), shop = 1.03 ** 5;
    const hand = 12 * 1.6 * 1.08 ** 2 * 1.08 ** 2 * 1.1;
    const power = ((hand + 8) * shop * (1.3 + 0.2 + 0.12)) / 1.5;
    const transport = 3.2 * 2.2 * 1.08 ** 2 * 1.15 * 1.35 * shop;
    // Was beim Aufschlag sofort zu Geld wird, muss niemand wegtragen
    const cleared = transport / (1 - balance.collapse.cash * balance.buildings.brandenburger_tor.fallen);
    const f = e.forecast();
    expect(f.power).toBeCloseTo(power);
    expect(f.transport).toBeCloseTo(transport);
    expect(f.cleared).toBeCloseTo(cleared);
    expect(f.income).toBeCloseTo(Math.min(power, cleared) * 3);
    expect(f.removal).toBeCloseTo(Math.min(power, Math.max(cleared, power / 2)));
    expect(e.capacity()).toBeCloseTo(transport * balance.economy.backpackSeconds);
  });
  it('echte Schlaege treffen im Mittel die Handformel, ohne Einsturzfaktor', () => {
    const e = full();
    for (const tool of TOOL_IDS) {
      const c = e.crit();
      const perSecond = (e.hitDamage(tool) * (1 - c.chance + c.chance * c.factor)) / e.hitInterval(tool);
      expect(perSecond).toBeCloseTo(balance.tools[tool].damage * 1.6 * 1.08 ** 4 * 1.1 * 1.03 ** 5);
    }
  });
  it('schnelles_handgelenk verkuerzt nur den Abstand', () => {
    const e = new Economy(), before = e.hitDamage('teeloeffel');
    e.levels.schnelles_handgelenk = 3;
    expect(e.hitDamage('teeloeffel')).toBe(before);
    expect(e.hitInterval('teeloeffel')).toBeCloseTo(0.36 / 1.08 ** 3);
  });
});

describe('Sprengen und Raeumen', () => {
  const T = balance.tools, N = balance.nodes;
  it('eine Ladung traegt den Schaden ihrer Nachladezeit, Sprengkraft wirkt nur auf Sprengzeug', () => {
    const e = new Economy();
    expect(e.blast('hammer')).toBeNull();
    const plain = e.blast('panzerfaust')!;
    expect(plain.damage).toBeCloseTo(T.panzerfaust.damage * T.panzerfaust.interval);
    expect(plain.reload).toBeCloseTo(T.panzerfaust.interval);
    expect(plain.shots).toBe(T.panzerfaust.blast.shots);
    const hammer = e.hitDamage('hammer');
    Object.assign(e.levels, { sprengkraft: 2, sprengradius: 1, schnellladen: 3, munitionsgurt: 2 });
    const more = e.blast('panzerfaust')!;
    expect(more.damage).toBeCloseTo(plain.damage * N.sprengkraft.effect ** 2);
    expect(more.radius).toBeCloseTo(plain.radius * N.sprengradius.effect);
    expect(more.reload).toBeCloseTo(plain.reload / N.schnellladen.effect ** 3);
    expect(more.shots).toBe(plain.shots + 2);
    expect(e.hitDamage('hammer')).toBe(hammer);
  });
  it('Sprengzeug kommt in der Prognose zum besten Handwerkzeug dazu', () => {
    const e = new Economy(), power = (dps: number) => dps * balance.economy.collapseBase;
    e.tools = ['teeloeffel', 'suppenkelle', 'dynamit'];
    expect(e.forecast().power).toBeCloseTo(power(T.suppenkelle.damage + T.dynamit.damage));
    e.levels.sprengkraft = 1;
    expect(e.forecast().power).toBeCloseTo(power(T.suppenkelle.damage + T.dynamit.damage * N.sprengkraft.effect));
  });
  it('der Presslufthammer ist das staerkste Handwerkzeug und am Tor bezahlbar', () => {
    const gate = balance.buildings.brandenburger_tor;
    for (const id of TOOL_IDS) if (id !== 'presslufthammer') expect(T.presslufthammer.damage).toBeGreaterThan(T[id].damage);
    expect(T.presslufthammer.price).toBeLessThan(gate.substance * gate.value * 0.1);
  });
  it('Raeumgeraete vergroessern den Rucksack nicht, zaehlen aber beim Transport der Prognose', () => {
    const e = new Economy(), bag = e.capacity(), before = e.forecast().transport;
    expect(e.suction()).toBe(0);
    expect(e.robots()).toBe(0);
    e.levels.raeumroboter = 2; e.levels.ladeflaeche = 1;
    const robots = (2 * balance.robot.load * N.ladeflaeche.effect) / balance.robot.cycle * balance.robot.share;
    expect(e.robotLoad()).toBeCloseTo(balance.robot.load * N.ladeflaeche.effect);
    expect(e.forecast().transport).toBeCloseTo(before + robots);
    e.levels.foerderband = 2;
    expect(e.beltRate()).toBeCloseTo(2 * N.foerderband.effect);
    expect(e.forecast().transport).toBeCloseTo(before + robots + e.beltRate() * balance.belt.share);
    e.money = 1e9; e.buy('schuttsauger'); e.levels.saugkraft = 2;
    expect(e.suction()).toBeCloseTo(T.schuttsauger.suction * N.saugkraft.effect ** 2);
    expect(e.forecast().transport).toBeCloseTo(before + e.suction() * balance.hose.share + robots + e.beltRate() * balance.belt.share);
    expect(e.capacity()).toBe(bag);
  });
  it('was die Geraete einbringen, steigt mit jedem Kauf', () => {
    const e = new Economy(); e.building = 1;
    expect(e.machineIncome()).toBe(0);
    let last = 0;
    for (const id of ['raeumroboter', 'ladeflaeche', 'foerderband', 'werkstatt_niveau'] as const) { e.levels[id]++; expect(e.machineIncome(), id).toBeGreaterThan(last); last = e.machineIncome(); }
  });
  it('schwerer Sandstein bremst die Geraete im gleichen Mass wie die Schlaege', () => {
    const e = new Economy();
    e.tools = ['teeloeffel', 'schuttsauger'];
    Object.assign(e.levels, { raeumroboter: 1, foerderband: 1 });
    const light = [e.suction(), e.robotLoad(), e.beltRate()], bag = e.capacity();
    e.building = 1;
    [e.suction(), e.robotLoad(), e.beltRate()].forEach((v, i) => expect(v).toBeCloseTo(light[i] / balance.buildings.brandenburger_tor.hardness));
    expect(e.capacity()).toBe(bag);
  });
});

describe('Balance-Prognose', () => {
  it.each([1, 0.75, 0.5])('bei %d Schlagleistung liegen beide Bauwerke in der Zielzeit', (skill) => {
    const run = forecastRun(skill);
    console.log(`Schlagleistung ${skill}: Kassenhaus ${run.minutes[0].toFixed(1)} min, Tor ${run.minutes[1].toFixed(1)} min, laengste Wartezeit ${run.longestWait.toFixed(0)} s, ${run.bought.length} Kaeufe`);
    // Gesenkt am 28.12.2026: Einsturz und Zerschlagen zahlen sofort, geraeumt wird viel weniger
    expect(run.minutes[0]).toBeGreaterThanOrEqual(3);
    expect(run.minutes[0]).toBeLessThanOrEqual(7);
    expect(run.minutes[1]).toBeGreaterThanOrEqual(15);
    expect(run.minutes[1]).toBeLessThanOrEqual(30);
    expect(run.bought as ItemId[]).toContain('hammer');
    for (const id of ['vorschlaghammer', 'dynamit', 'panzerfaust', 'schuttsauger', 'raeumroboter'] as const) expect(run.bought as ItemId[], id).toContain(id);
    // Schon am Kassenhaus gibt es etwas zum Sprengen und zwei Geraete zum Raeumen
    for (const id of ['dynamit', 'schuttsauger', 'raeumroboter'] as const) expect(run.at(id), id).toBe(0);
  });
});

import { expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { Economy } from '../../src/sim/Economy';
import { BASICS, ON_FOOT, TACTICS, type TacticId } from '../../src/sim/tactics';
import { Bot } from './bot';
import { playBot } from './play';

/** Stand nach dem Kassenhaus, wie ihn der Bot dort erreicht */
const ready = () => {
  const e = new Economy();
  e.building = 1; e.money = 500;
  e.tools = ['teeloeffel', 'suppenkelle'];
  Object.assign(e.levels, { fester_griff: 7, schnelles_handgelenk: 3, groesserer_rucksack: 5, schnelle_schuhe: 2, werkstatt_niveau: 8 });
  return e;
};

/** Traegt das Tor allein mit einer Taktik ab. Je Taktik eine Testdatei, damit sie nebeneinander laufen. */
export const tactic = (id: TacticId) => it(`Brandenburger Tor nur mit der Taktik ${id}`, async () => {
  const e = ready();
  if (id === 'steuer') e.levels.radlader = 2;
  // Wer auf den Radlader setzt, faehrt den Schutt weg, statt ihn zu zerschlagen
  if (id === 'steuer') Bot.EAGER = Infinity;
  const r = await playBot('brandenburger_tor', 4, true, e, [...BASICS, ...(id === 'steuer' ? TACTICS.wucht : ON_FOOT), ...TACTICS[id]]);
  console.log('Taktik', id, (r.done / 60).toFixed(1), 'min', JSON.stringify(Object.fromEntries(Object.entries(e.levels).filter(([, v]) => v))), e.tools.join());
  expect(r.done).toBeGreaterThan(0);
  expect(r.worst).toBeLessThan(0.001);
  expect(r.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
  // Von dem, was nach dem Sofortgeld noch zu raeumen bleibt, faehrt er mindestens die Haelfte
  if (id === 'steuer') expect(r.by.radlader).toBeGreaterThan((r.session.sim.def.substance - r.by.einsturz) * 0.5);
  r.session.dispose();
}, 200_000);

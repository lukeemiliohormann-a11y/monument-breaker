import { beforeAll, describe, expect, it } from 'vitest';
import { Economy } from '../../src/sim/Economy';
import { initPhysics } from '../../src/world/PhysicsWorld';
import type { Session } from '../../src/world/Session';
import { advance, counted, start } from './helpers';

beforeAll(initPhysics);

/** Ein Haufen zwei Schritte vor dem Spieler, der auf freiem Platz steht und auf ihn hinunterschaut */
const facing = async (amount: number) => {
  const s = await start(1, 'kassenhaus');
  s.player.teleport([0, 0, 13]);
  s.sim.ledger.move('standing', 'heaps', amount);
  s.heaps.add([0, 0, 11], amount, -1);
  advance(s, 1);
  s.drain();
  return s;
};
const DOWN = { yaw: 0, pitch: -0.6 };
const pile = (s: Session) => s.heaps.list.reduce((a, h) => a + h.amount, 0);

describe('Brocken zerschlagen', () => {
  it('ein Schlag auf einen Haufen zahlt sofort, ohne Rucksack und Rutsche', async () => {
    const s = await facing(400), before = pile(s);
    advance(s, 1 / 60, { ...DOWN, attack: true });
    advance(s, 0.2, DOWN);
    const events = s.drain(), smash = events.filter((e) => e.type === 'smash');
    expect(smash).toHaveLength(1);
    expect(pile(s)).toBeCloseTo(before - smash[0].amount);
    expect(s.sim.money).toBeCloseTo(smash[0].gain);
    expect(s.sim.money).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'sell' && e.by === 'brocken')).toBe(true);
    expect(s.sim.ledger.total()).toBeCloseTo(6100, 3);
    expect(counted(s).heaps).toBeCloseTo(s.sim.ledger.heaps, 3);
  });
  it('mehr Schlagkraft und mehr Tragkraft zerschlagen beide mehr, gleich stark gewichtet', async () => {
    const run = async (node: 'fester_griff' | 'groesserer_rucksack', level: number) => { const s = await facing(400); s.sim.economy.levels[node] = level; advance(s, 1 / 60, { ...DOWN, attack: true }); return s.sim.ledger.sold; };
    const e = new Economy(), one = e.hitDamage(), bag = e.transport(), plain = await run('fester_griff', 0);
    e.levels.fester_griff = 5; e.levels.groesserer_rucksack = 5;
    expect((await run('fester_griff', 5)) / plain).toBeCloseTo(Math.sqrt(e.hitDamage() / one), 3);
    expect((await run('groesserer_rucksack', 5)) / plain).toBeCloseTo(Math.sqrt(e.transport() / bag), 3);
  });
  it('mehr als da liegt, gibt es nicht, und der Haufen verschwindet', async () => {
    const s = await facing(400);
    s.sim.economy.levels.werkstatt_niveau = 400;
    advance(s, 1 / 60, { ...DOWN, attack: true });
    advance(s, 0.5, DOWN);
    expect(s.sim.ledger.sold + s.sim.ledger.backpack).toBeCloseTo(400);
    expect(s.sim.ledger.sold).toBeGreaterThan(300);
    expect(s.heaps.list).toHaveLength(0);
  });
  it('wer geradeaus schaut oder zu weit weg steht, trifft keinen Haufen', async () => {
    const s = await facing(400);
    advance(s, 1, { yaw: 0, pitch: 0.1, attack: true });
    s.player.teleport([0, 0, 16]);
    advance(s, 1, { yaw: 0, pitch: -0.3, attack: true });
    expect(s.sim.ledger.sold).toBe(0);
  });
  it('das Fadenkreuz weiss, ob es auf Schutt zeigt', async () => {
    const s = await facing(400);
    advance(s, 0.1, DOWN);
    expect(s.rubbleAhead).toBe(true);
    advance(s, 0.1, { yaw: 0, pitch: 0.3 });
    expect(s.rubbleAhead).toBe(false);
  });
  it('die Suppenkelle schaufelt weiter in den Rucksack', async () => {
    const s = await facing(400);
    s.sim.economy.tools.push('suppenkelle'); s.selectTool('suppenkelle');
    advance(s, 0.6, { ...DOWN, attack: true });
    expect(s.sim.ledger.backpack).toBeGreaterThan(0);
    expect(s.drain().some((e) => e.type === 'smash')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import type { Session } from '../../src/world/Session';
import { advance, counted, start } from './helpers';

const L = balance.loader;
const spill = (s: Session, at: readonly [number, number, number], amount: number) => { s.sim.ledger.move('standing', 'heaps', 0); let left = amount;
  for (const p of s.sim.graph.parts) { if (left <= 1e-6) break; if (p.name.startsWith('rueckwand') || p.name.startsWith('platte')) left -= s.sim.hurt(p.id, Math.min(left, p.hp * 0.5))!.substance; }
  s.heaps.add(at, amount - Math.max(0, left), -1); };
const equip = async (level = 1) => { const s = await start(); s.sim.economy.levels.radlader = level; advance(s, 0.05); return s; };
/** Stellt den Radlader hin und steigt ein */
const board = (s: Session, x: number, z: number, yaw: number) => {
  advance(s, 0.02);
  if (s.driving) { advance(s, 0.02, { enter: true }); advance(s, 0.02); }
  s.loader!.place([x, 0, z], yaw);
  s.player.teleport([x + 1.8, 0, z]);
  advance(s, 0.02, { enter: true });
  expect(s.driving).toBe(true);
};
const total = (s: Session) => expect(counted(s).total).toBeCloseTo(6100, 1);

describe('Radlader', () => {
  it('steht nach dem Kauf auf dem Gelaende, vorher nicht', async () => {
    const s = await start();
    advance(s, 0.1);
    expect(s.loader).toBeNull();
    s.sim.economy.money = 1e6;
    expect(s.buy('radlader')).toBe(true);
    advance(s, 0.05);
    expect(s.loader!.pos).toEqual(s.site.loader.pos);
  });
  it('einsteigen geht nur aus der Naehe, aussteigen stellt den Spieler neben das Fahrzeug', async () => {
    const s = await equip();
    s.player.teleport([0, 0, 15]);
    advance(s, 0.02, { enter: true });
    expect(s.driving).toBe(false);
    board(s, 9, 12, Math.PI);
    advance(s, 0.02);
    advance(s, 0.02, { enter: true });
    expect(s.driving).toBe(false);
    const [x, , z] = s.loader!.pos;
    advance(s, 0.3);
    expect(Math.hypot(s.player.pos[0] - x, s.player.pos[2] - z)).toBeGreaterThan(1.2);
    expect(Math.hypot(s.player.pos[0] - x, s.player.pos[2] - z)).toBeLessThan(4);
  });
  it('faehrt mit W vorwaerts, lenkt mit A und D und nimmt den Fahrer mit', async () => {
    const s = await equip();
    board(s, 0, 14, Math.PI / 2);
    advance(s, 1, { forward: 1 });
    expect(s.loader!.pos[0]).toBeGreaterThan(2);
    expect(s.loader!.pos[2]).toBeCloseTo(14, 1);
    expect(Math.hypot(s.player.pos[0] - s.loader!.pos[0], s.player.pos[2] - s.loader!.pos[2])).toBeLessThan(1);
    const yaw = s.loader!.yaw;
    advance(s, 0.5, { forward: 1, side: -1 });
    expect(s.loader!.yaw).toBeGreaterThan(yaw + 0.2);
  });
  it('laedt Haufen im Vorbeifahren, verkauft an der Rutsche und haelt die Substanz konstant', async () => {
    const s = await equip();
    spill(s, [4.6, 0, 14], 30);
    advance(s, 0.4);
    board(s, 4.6, 18, Math.PI);
    advance(s, 1.1, { forward: 1 });
    expect(s.loader!.load).toBeCloseTo(30, 1);
    expect(s.sim.ledger.backpack).toBe(0);
    total(s);
    advance(s, 3, { forward: 1 });
    expect(s.loader!.load).toBeCloseTo(0, 3);
    expect(s.sim.ledger.sold).toBeCloseTo(30, 1);
    expect(s.drain().filter((e) => e.type === 'sell').every((e) => e.type === 'sell' && e.by === 'radlader')).toBe(true);
    total(s);
  });
  it('laedt hoechstens, was in die Schaufel passt', async () => {
    const s = await equip();
    spill(s, [0, 0, 14], 200);
    advance(s, 0.4);
    board(s, 0, 18, Math.PI);
    advance(s, 1, { forward: 1 });
    expect(s.loader!.load).toBeCloseTo(s.sim.economy.loaderLoad(), 3);
    total(s);
  });
  it('faehrt nicht durch Bauteile und den Zaun, sondern rammt sie', async () => {
    const s = await equip();
    const before = s.sim.ledger.standing;
    board(s, -2.4, 12, Math.PI);
    advance(s, 3, { forward: 1 });
    expect(s.loader!.pos[2]).toBeGreaterThan(2);
    expect(s.sim.ledger.standing).toBeLessThan(before);
    expect(s.drain().some((e) => e.type === 'ram')).toBe(true);
    board(s, 0, 16, 0);
    advance(s, 4, { forward: 1 });
    expect(s.loader!.pos[2]).toBeLessThan(20);
    total(s);
  });
  it('am Steuer schlaegt niemand, und nichts landet im Rucksack', async () => {
    const s = await equip();
    spill(s, [0, 0, 17], 10);
    board(s, 0, 16, Math.PI);
    advance(s, 1, { attack: true });
    expect(s.sim.ledger.backpack).toBe(0);
    expect(s.drain().some((e) => e.type === 'swing')).toBe(false);
  });
  it('die Ladung steht im Spielstand als Haufen, der Fahrer neben dem Fahrzeug', async () => {
    const s = await equip();
    spill(s, [0, 0, 14], 20);
    advance(s, 0.4);
    board(s, 0, 18, Math.PI);
    advance(s, 1, { forward: 1 });
    const save = s.snapshot();
    expect(save.heaps.reduce((a, h) => a + h[3], 0)).toBeCloseTo(20, 1);
    expect(save.player.pos[1]).toBe(0);
  });
  it('die Zahlen passen zusammen: rueckwaerts langsamer als vorwaerts', () => { expect(L.reverse).toBeLessThan(L.speed); });
});

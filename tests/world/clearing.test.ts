import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import type { Session } from '../../src/world/Session';
import { advance, counted, partId, start } from './helpers';

/** Loest Substanz als liegenden Haufen aus dem Bauwerk */
const spill = (s: Session, at: readonly [number, number, number], amount: number) => {
  let left = amount;
  for (const p of [...s.sim.graph.parts].filter((q) => q.name.startsWith('rueckwand') || q.name.startsWith('platte'))) {
    if (left <= 1e-6) break;
    if (p.hp < p.maxHp) continue;
    const r = s.sim.hurt(p.id, Math.min(left, p.hp * 0.5))!;
    left -= r.substance;
  }
  expect(left).toBeLessThan(1e-3);
  s.heaps.add(at, amount, -1);
};
const total = (s: Session) => { expect(counted(s).total).toBeCloseTo(6100, 1); expect(s.sim.ledger.total()).toBeCloseTo(6100, 1); };

describe('Schuttsauger', () => {
  const equip = async () => { const s = await start(); s.sim.economy.money = 1e4; s.buy('schuttsauger'); s.sim.economy.money = 0; s.player.teleport([0, 0, 13]); return s; };
  it('saugt Haufen in Blickrichtung ein und verkauft sie ohne Rucksack und ohne Weg', async () => {
    const s = await equip();
    spill(s, [0, 0, 7.5], 40);
    advance(s, 0.5);
    advance(s, 4, { attack: true, pitch: -0.25 });
    expect(s.sim.ledger.backpack).toBe(0);
    expect(s.sim.ledger.sold).toBeCloseTo(40, 1);
    expect(s.sim.money).toBeCloseTo(40, 1);
    total(s);
  });
  it('schafft hoechstens seine Saugleistung', async () => {
    const s = await equip();
    spill(s, [0, 0, 7.5], 200);
    const most = s.sim.economy.suction() * (1 + 200 / balance.hose.bulk);
    advance(s, 0.5);
    advance(s, 4, { attack: true, pitch: -0.25 });
    expect(s.sim.ledger.sold).toBeGreaterThan(s.sim.economy.suction() * 3);
    expect(s.sim.ledger.sold).toBeLessThanOrEqual(most * 4 + 1e-6);
    total(s);
  });
  it('laesst liegen, was hinter dem Spieler oder zu weit weg ist', async () => {
    const s = await equip();
    spill(s, [0, 0, 18], 20); spill(s, [0, 0, 0.2], 20);
    advance(s, 0.5);
    advance(s, 3, { attack: true });
    expect(s.sim.ledger.sold).toBe(0);
  });
  it('leert nebenbei den Rucksack', async () => {
    const s = await equip();
    s.sim.ledger.move('standing', 'heaps', 10); s.sim.stow(10, -1);
    advance(s, 2, { attack: true });
    expect(s.sim.ledger.backpack).toBeCloseTo(0);
    expect(s.sim.money).toBeCloseTo(10);
  });
});

describe('Raeumroboter', () => {
  it('holt Schutt vom Boden, bringt ihn zur Rutsche und verkauft ihn, waehrend der Spieler nichts tut', async () => {
    const s = await start();
    s.sim.economy.levels.raeumroboter = 1;
    s.player.teleport([-14, 0, 14]);
    spill(s, [-3, 0, 6.5], 20);
    let worst = 0, carried = 0;
    advance(s, 50, {}, () => { worst = Math.max(worst, Math.abs(counted(s).total - 6100)); carried = Math.max(carried, s.fleet.list[0]?.load ?? 0); });
    expect(carried).toBeGreaterThan(0);
    expect(carried).toBeLessThanOrEqual(s.sim.economy.robotLoad() + 1e-6);
    expect(s.sim.ledger.sold).toBeCloseTo(20, 1);
    expect(s.sim.money).toBeCloseTo(20, 1);
    expect(s.sim.ledger.backpack).toBe(0);
    expect(worst).toBeLessThan(0.01);
  });
  it('faehrt um Waende und Hindernisse herum, nie hindurch', async () => {
    const s = await start();
    s.sim.economy.levels.raeumroboter = 3;
    s.player.teleport([-14, 0, 14]);
    spill(s, [0, 0, -4.5], 60);
    const solid = [...s.sim.graph.parts.filter((p) => p.pos[1] - p.halfExtents[1] < 0.8).map((p) => ({ pos: p.pos, half: p.halfExtents })), ...s.site.props];
    let inside = 0;
    advance(s, 40, {}, () => {
      for (const r of s.fleet.list) for (const b of solid) if (Math.abs(r.pos[0] - b.pos[0]) < b.half[0] + 0.1 && Math.abs(r.pos[2] - b.pos[2]) < b.half[2] + 0.1) inside++;
    });
    expect(inside).toBe(0);
    expect(s.sim.ledger.sold).toBeGreaterThan(20);
  });
  it('raeumt nach einem Einsturz allein den Platz', async () => {
    const s = await start();
    s.sim.economy.levels.raeumroboter = 4; s.sim.economy.levels.ladeflaeche = 4;
    s.player.teleport([-14, 0, 14]);
    for (const n of ['stuetze-vl-0', 'stuetze-vm-0']) s.breakPart(partId(s, n));
    let worst = 0;
    advance(s, 90, {}, () => { worst = Math.max(worst, Math.abs(counted(s).total - 6100)); });
    expect(s.sim.ledger.sold).toBeGreaterThan(400);
    expect(worst).toBeLessThan(6);
  });
  it('die Ladung steht im Spielstand', async () => {
    const s = await start();
    s.sim.economy.levels.raeumroboter = 1;
    s.player.teleport([-14, 0, 14]);
    spill(s, [-3, 0, 6.5], 20);
    for (let i = 0; i < 1800 && !(s.fleet.list[0]?.load > 0); i++) advance(s, 1 / 60);
    expect(s.fleet.list[0].load).toBeGreaterThan(0);
    const sum = s.snapshot().heaps.reduce((a, h) => a + h[3], 0);
    expect(sum).toBeCloseTo(20 - s.sim.ledger.sold, 1);
  });
});

describe('Foerderband', () => {
  it('nimmt Schutt neben der Strecke auf, mehr Stufen reichen weiter', async () => {
    const s = await start(), [x, , z] = s.site.chutes[0], { gap, length } = balance.belt;
    s.player.teleport([-14, 0, 14]);
    spill(s, [x + 1, 0, z - gap - length * 0.5], 10);
    advance(s, 3);
    expect(s.sim.ledger.sold, 'ohne Band').toBe(0);
    s.sim.economy.levels.foerderband = 1;
    advance(s, 6);
    expect(s.sim.ledger.sold).toBeCloseTo(10, 1);
    const far = z - gap - length - s.belts()[0].reach - 0.5;
    spill(s, [x + 1, 0, far], 10);
    advance(s, 6);
    expect(s.sim.ledger.sold, 'noch zu weit weg').toBeCloseTo(10, 1);
    s.sim.economy.levels.foerderband = 2;
    advance(s, 9);
    expect(s.sim.ledger.sold).toBeCloseTo(20, 1);
    expect(s.sim.money).toBeCloseTo(20, 1);
    total(s);
  });
  it('am Tor laufen die Baender durch die Durchfahrten, nicht durch Saeulen', async () => {
    const s = await start(1, 'brandenburger_tor');
    s.sim.economy.levels.foerderband = 5; s.sim.economy.levels.schuttrutsche = 1;
    advance(s, 0.1);
    for (const b of s.belts().slice(0, 2)) for (let d = b.from; d < b.to; d += 0.25) {
      const px = b.chute[0] + b.dir[0] * d, pz = b.chute[2] + b.dir[1] * d;
      for (const p of s.sim.graph.parts) if (p.pos[1] - p.halfExtents[1] < 0.5) expect(Math.abs(px - p.pos[0]) < p.halfExtents[0] + 0.35 && Math.abs(pz - p.pos[2]) < p.halfExtents[2], p.name).toBe(false);
    }
  });
});

it('Bonus der Einsturzkette gilt auch fuer Geraete', async () => {
  const s = await start();
  s.sim.ledger.move('standing', 'heaps', 10);
  const chain = s.sim.recordFall(2000).chain, bonus = s.sim.chains.bonus(chain);
  expect(bonus).toBeGreaterThan(1);
  expect(s.sim.sellLoose(10, chain)!.gain).toBeCloseTo(10 * bonus);
});

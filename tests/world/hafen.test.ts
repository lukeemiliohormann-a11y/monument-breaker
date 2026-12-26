import { describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { TURM } from '../../src/sim/buildings/leuchtturm';
import { readSave } from '../../src/sim/save';
import { Session } from '../../src/world/Session';
import type { WorldEvent } from '../../src/world/events';
import { advance, counted, start } from './helpers';

const fell = async (side: (x: number, z: number) => boolean) => {
  const s = await start(1, 'leuchtturm'), events: WorldEvent[] = [], times: number[] = [];
  for (const p of s.sim.graph.parts) if (p.name.startsWith('sockel') && p.isGrounded && side(p.pos[0], p.pos[2] - TURM.z)) s.breakPart(p.id);
  let steep = 0;
  advance(s, 22, {}, () => {
    for (const e of s.drain()) { events.push(e); times.push(s.sim.time); }
    for (const d of s.physics.debris) if (d.tall) { const [x, , z] = d.to.rot; steep = Math.max(steep, Math.acos(1 - 2 * (x * x + z * z)) * 180 / Math.PI); }
    expect(s.physics.dynamicCount()).toBeLessThanOrEqual(balance.physics.maxBodies);
  });
  return { s, events, times, steep };
};

describe('Turm faellen', () => {
  it('legt sich der Laenge nach ins Hafenbecken, bevor er zerbricht', async () => {
    const { s, events, steep } = await fell((_, z) => z < -9);
    expect(steep).toBeGreaterThan(80);
    const far = s.heaps.list.filter((h) => h.pos[2] < TURM.z - 80);
    expect(far.length).toBeGreaterThan(3);
    const wet = s.heaps.list.filter((h) => h.pos[2] < s.site.basin!.edge).reduce((a, h) => a + h.amount, 0);
    expect(wet / s.sim.ledger.heaps).toBeGreaterThan(0.6);
    expect(events.filter((e) => e.type === 'torn')).toHaveLength(1);
    expect(counted(s).total).toBeCloseTo(s.sim.def.substance, -2);
    s.dispose();
  }, 60_000);
  it('faellt er zur Seite, liegt trotzdem aller Schutt innerhalb des Zauns', async () => {
    const { s, steep } = await fell((x) => x < -9);
    expect(steep).toBeGreaterThan(60);
    for (const h of s.heaps.list) expect(Math.abs(h.pos[0]) < s.site.half[0] && Math.abs(h.pos[2]) < s.site.half[1], h.pos.join()).toBe(true);
    s.dispose();
  }, 60_000);
});

describe('Sturz des Turms', () => {
  it('der Aufschlag kommt erst, wenn er liegt: zwischen Abreissen und Knall vergehen gut neun Sekunden', async () => {
    const { s, events, times } = await fell((_, z) => z < -9);
    const at = (type: 'release' | 'impact') => times[events.findIndex((e) => e.type === type && e.roof)];
    expect(at('impact') - at('release')).toBeGreaterThan(8);
    expect(at('impact') - at('release')).toBeLessThan(13);
    s.dispose();
  }, 60_000);
  it('Speichern mitten im Fall erhaelt Substanz und Ausbau, nach dem Laden laesst er sich fertig raeumen', async () => {
    const s = await start(1, 'leuchtturm');
    s.sim.economy.levels.lastkahn = 8;
    for (const p of s.sim.graph.parts) if (p.name.startsWith('sockel') && p.isGrounded && p.pos[2] - TURM.z < -9) s.breakPart(p.id);
    advance(s, 6);
    expect(s.physics.debris.some((d) => d.tall)).toBe(true);
    const save = readSave(JSON.stringify(s.snapshot()))!, total = s.sim.def.substance;
    expect(save).not.toBeNull();
    const t = new Session(save.building, save.seed, undefined, save);
    expect(t.sim.ledger.falling).toBe(0);
    expect(t.sim.economy.levels).toEqual(s.sim.economy.levels);
    expect(Math.abs(counted(t).total - total) / total).toBeLessThan(1e-6);
    advance(t, 30);
    expect(Math.abs(counted(t).total - total) / total).toBeLessThan(1e-6);
    expect(t.sim.ledger.sold).toBeGreaterThan(0);
    s.dispose(); t.dispose();
  }, 60_000);
  it('vor dem Ende fuehrt kein Weg aus dem Bauwerk, auch nicht ueber den Zaun', async () => {
    const s = await start(1, 'brandenburger_tor');
    s.player.teleport([0, 0, 40]);
    advance(s, 0.2);
    expect(s.drain().some((e) => e.type === 'leave')).toBe(false);
    s.dispose();
  });
});

describe('Lastkaehne', () => {
  it('laden den Schutt aus dem Becken und lassen kleine Haufen an Land liegen', async () => {
    const s = await start(1, 'leuchtturm');
    s.sim.economy.levels.lastkahn = 4;
    s.sim.ledger.move('standing', 'heaps', 4000);
    s.heaps.add([10, 0, -40], 2000, -1);
    s.heaps.add([10, 0, 60], 2000, -1);
    let gain = 0;
    advance(s, 60, {}, () => { for (const e of s.drain()) if (e.type === 'sell') { expect(e.by).toBe('kahn'); gain += e.gain; } });
    expect(gain).toBeCloseTo(2000 * s.sim.def.value, -1);
    expect(s.heaps.list.reduce((a, h) => a + h.amount, 0)).toBeCloseTo(2000);
    expect(s.barges).toHaveLength(2);
    for (const b of s.barges) expect(b.pos[2]).toBeLessThan(s.site.basin!.edge);
    s.dispose();
  }, 30_000);
  it('ziehen auch grosse Haufen an Land heran, je weiter weg, desto langsamer, und laden sie ganz', async () => {
    const seconds = async (z: number) => {
      const s = await start(1, 'leuchtturm'), much = balance.barge.bulk * 4;
      s.sim.economy.levels.lastkahn = 6;
      s.sim.ledger.move('standing', 'heaps', much);
      s.heaps.add([30, 0, z], much, -1);
      for (let i = 0; i < 240 && s.heaps.list.length + s.heaps.flying.length; i++) advance(s, 1);
      expect(s.sim.ledger.sold).toBeCloseTo(much, 0);
      const { time } = s.sim;
      s.dispose();
      return time;
    };
    const near = await seconds(24), far = await seconds(76);
    expect(near).toBeLessThan(120);
    expect(far).toBeGreaterThan(near * 1.2);
  }, 60_000);
  it('stehen nicht still, wenn noch ein kleiner Rest im Wasser liegt und ein grosser Haufen weit an Land', async () => {
    const s = await start(1, 'leuchtturm'), much = balance.barge.bulk * 40;
    s.sim.economy.levels.lastkahn = 8;
    s.sim.ledger.move('standing', 'heaps', much + 200);
    s.heaps.add([4, 0, 76], much, -1);
    s.heaps.add([13, 0, -39], 200, -1);
    // Alle drei liegen schon am Ufer, den Rest im Wasser erreicht von dort keiner
    advance(s, 0.1);
    s.barges.forEach((b, i) => { b.pos = b.from = [i * 14 - 10, 0, 12]; });
    advance(s, 60);
    expect(s.sim.ledger.sold).toBeGreaterThan(much * 0.95);
    s.dispose();
  }, 30_000);
  it('gibt es nur, wo ein Becken ist', async () => {
    const s = await start(1, 'brandenburger_tor');
    s.sim.economy.levels.lastkahn = 4;
    advance(s, 1);
    expect(s.barges).toHaveLength(0);
    s.dispose();
  });
});

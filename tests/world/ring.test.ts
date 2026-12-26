import { beforeAll, describe, expect, it } from 'vitest';
import balance from '../../src/data/balance.json';
import { box, nearestOnPart, reachOf } from '../../src/sim/part';
import { StructuralGraph } from '../../src/sim/statics/StructuralGraph';
import { initPhysics, PhysicsWorld, type PhysicsOutput } from '../../src/world/PhysicsWorld';
import { Roads } from '../../src/world/Roads';
import { SITES } from '../../src/world/site';
import { createRng } from '../../src/sim/rng';
import { IDLE, STEP, Session } from '../../src/world/Session';
import { Track } from '../../src/world/Track';
import { counted } from './helpers';

beforeAll(initPhysics);
const empty = (): PhysicsOutput => ({ events: [], heaps: [], crushed: [] });
/** Mauer 6 x 3 x 1 m, um 30 Grad gedreht */
const turned = box('wand', 4, 0, 2, 6, 3, 1, { yaw: Math.PI / 6 });

describe('gedrehte Bauteile', () => {
  it('nearestOnPart und reachOf rechnen im Blickwinkel des Teils', () => {
    const s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6);
    const front = nearestOnPart(turned, [4 + 5 * s, 1, 2 + 5 * c]);
    expect(front[0]).toBeCloseTo(4 + 0.5 * s); expect(front[2]).toBeCloseTo(2 + 0.5 * c);
    expect(nearestOnPart({ ...turned, yaw: undefined }, [4, 1, 9])).toEqual([4, 1, 2.5]);
    expect(reachOf(turned)[0]).toBeCloseTo(3 * c + 0.5 * s);
  });
  it('die Physik stellt sie gedreht auf: Strahl trifft die schraege Flaeche mit ihrer Normalen', () => {
    const g = new StructuralGraph([turned], 10, 1), w = new PhysicsWorld(g.parts, SITES.kassenhaus, createRng(1), STEP), s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6);
    w.step(STEP, empty());
    const hit = w.aim([4 + 3 * s, 1, 2 + 3 * c], [-s, 0, -c], 5)!;
    expect(hit.part).toBe(0);
    expect(hit.normal[0]).toBeCloseTo(s, 2); expect(hit.normal[2]).toBeCloseTo(c, 2);
    expect(w.aim([4 + 2.9, 1, 2 + 3], [0, 0, -1], 1.2)).toBeNull();
    w.dispose();
  });
  it('Bruchstuecke entstehen dort, wo das Teil stand, und liegen in seinem Winkel', () => {
    const g = new StructuralGraph([turned], 10, 1), w = new PhysicsWorld(g.parts, SITES.kassenhaus, createRng(1), STEP), p = g.parts[0];
    w.removePart(0);
    w.scatter([{ offset: [0, 0, 0], half: p.halfExtents, substance: 10, material: 'stein', part: 0, yaw: p.yaw }], p.pos, [0, 0, 0, 1], [0, 0, 0], [0, 0, 0], 1, 0, empty());
    expect(w.debris.length).toBeGreaterThan(2);
    for (const d of w.debris) {
      const near = nearestOnPart(p, d.to.pos);
      expect(Math.hypot(...near.map((v, k) => v - d.to.pos[k]))).toBeLessThan(1e-6);
      expect(2 * Math.asin(d.to.rot[1])).toBeCloseTo(Math.PI / 6);
    }
    w.dispose();
  });
  it('Wege fuehren schraeg an der Mauer entlang, nicht um ihren Umriss herum', () => {
    const r = new Roads([20, 20], 0.5, 2);
    r.build([{ pos: turned.pos, half: turned.halfExtents, yaw: turned.yaw }]);
    const s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6);
    expect(r.open(4, 2)).toBe(false);
    expect(r.open(4 + 2.6 * c, 2 - 2.6 * s)).toBe(false);
    expect(r.open(4 + 2.4 * c + 1.6 * s, 2 - 2.4 * s + 1.6 * c)).toBe(true);
  });
});

describe('Fahrstrecke', () => {
  it('ein Rechteck bleibt wie bisher, eine Ellipse laeuft gleichmaessig rund', () => {
    for (const round of [false, true]) {
      const t = new Track({ x: 30, z: 20, round });
      let way = 0;
      for (let s = 0; s < t.length; s += 0.5) { const a = t.spot(s).pos, b = t.spot(s + 0.5).pos; way += Math.hypot(a[0] - b[0], a[2] - b[2]); }
      expect(Math.abs(way - t.length)).toBeLessThan(2.5);
      for (const s of [3, 40, 77, 120]) expect(Math.abs(t.way(t.stop(t.spot(s).pos), s)), `${round} ${s}`).toBeLessThan(0.6);
    }
  });
});

describe('Muldenkipper auf dem Ring', () => {
  it('steht der Spieler im Weg, wartet der Wagen kurz und faehrt dann andersherum', () => {
    const s = new Session('kolosseum', 1), far = 6e9;
    s.sim.economy.building = 4;
    s.sim.economy.levels.muldenkipper = 1;
    for (let i = 0; i < 30; i++) s.step({ ...IDLE });
    const t = s.trucks[0], a = t.pos, x = 96;
    s.sim.ledger.move('standing', 'heaps', far);
    s.heaps.add([x, 0.5, 0], far, -1);
    // Er will nach Osten, zwei Meter vor ihm steht jemand
    s.player.teleport([a[0] + 3.5, 0, a[2]]);
    let least = a[0], near = Infinity;
    for (let i = 0; i < 60 * 80; i++) { s.step({ ...IDLE }); least = Math.min(least, t.pos[0]); near = Math.min(near, Math.hypot(t.pos[0] - x, t.pos[2])); }
    expect(least).toBeLessThan(a[0] - 40);
    expect(near).toBeLessThan(balance.truck.wide);
    s.dispose();
  }, 60_000);
});

describe('Kolosseum in der Welt', () => {
  const start = (level = 0) => { const s = new Session('kolosseum', 1); s.sim.economy.building = 4; s.sim.economy.levels.bogenschub = level; return s; };
  const pier = (s: Session, i: number) => s.sim.graph.parts.find((p) => p.name === `pfeiler-a-${i}`)!;
  const run = (s: Session, seconds: number) => {
    const seen = { release: 0, thrust: 0, bodies: 0, slow: 0 };
    for (let i = 0; i < seconds * 60; i++) {
      const t = performance.now();
      s.step({ ...IDLE });
      seen.slow = Math.max(seen.slow, performance.now() - t);
      for (const e of s.drain()) { if (e.type === 'release') seen.release++; if (e.type === 'thrust') seen.thrust++; }
      seen.bodies = Math.max(seen.bodies, s.physics.dynamicCount());
    }
    return seen;
  };
  const strips = (s: Session) => new Set(s.sim.graph.parts.filter((p) => p.unit?.startsWith('aussen') && !s.sim.graph.isStanding(p.id)).map((p) => p.unit)).size;

  it('steht nach der Ankunft, der Spieler auch', () => {
    const s = start();
    run(s, 2);
    expect(s.sim.graph.parts.every((p) => s.sim.graph.isStanding(p.id))).toBe(true);
    s.dispose();
  });
  it('zwei Pfeiler reissen ihren Streifen ein, der Ring daneben bleibt stehen', () => {
    const s = start();
    for (const i of [60, 61]) s.breakPart(pier(s, i).id);
    const seen = run(s, 14);
    console.log('ein Streifen', JSON.stringify(seen), 'gefallen', strips(s));
    expect(seen.release).toBeGreaterThan(0);
    expect(seen.thrust).toBeGreaterThan(0);
    expect(strips(s)).toBeLessThanOrEqual(3);
    expect(seen.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
    expect(Math.abs(counted(s).total / s.sim.def.substance - 1)).toBeLessThan(1e-6);
    s.dispose();
  }, 60_000);
  it('sind alle Pfeiler angeschlagen, laeuft die Welle durch den ganzen Ring', () => {
    const s = start();
    for (let i = 0; i < 80; i++) { const p = pier(s, i); s.heaps.add(p.pos, s.sim.hurt(p.id, p.maxHp * 0.5)!.substance, -1); }
    for (const i of [60, 61]) s.breakPart(pier(s, i).id);
    const seen = run(s, 25);
    console.log('ganzer Ring', JSON.stringify(seen), 'gefallen', strips(s), 'Haufen', s.heaps.list.length);
    expect(strips(s)).toBe(40);
    expect(seen.bodies).toBeLessThanOrEqual(balance.physics.maxBodies);
    expect(s.heaps.list.length).toBeLessThanOrEqual(balance.physics.maxHeaps);
    expect(Math.abs(counted(s).total / s.sim.def.substance - 1)).toBeLessThan(1e-6);
    s.dispose();
  }, 90_000);
});

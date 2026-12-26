import type * as THREE from 'three';
import { beforeAll, expect, it, vi } from 'vitest';
import { Blocks } from '../../src/view/Blocks';
import { EVENING, EVENING_PHOTO } from '../../src/view/looks';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { advance, partId, start } from '../world/helpers';

beforeAll(initPhysics);

/** Alle Brocken samt Farbe, so wie sie zur Grafikkarte gehen */
const picture = (b: Blocks) => b.group.children.map((o) => { const m = o as unknown as { count: number; instanceMatrix: { array: Float32Array }; instanceColor: { array: Float32Array } | null }; return [m.count, m.instanceMatrix.array.slice(0, m.count * 16), m.instanceColor?.array.slice(0, m.count * 3)]; });

it('gemerkte Schuttkegel sehen genauso aus wie frisch gerechnete, im Fall, liegend und beim Abtragen', async () => {
  const s = await start(1, 'brandenburger_tor');
  const kept = new Blocks(s, EVENING);
  for (const n of ['v1', 'v2', 'v3']) s.breakPart(partId(s, `saeule-${n}-0`));
  let most = 0;
  for (let k = 0; k < 12; k++) {
    advance(s, 1.5);
    if (k > 8) for (const h of s.heaps.list.slice(0, 5)) h.amount *= 0.6;
    kept.update(0.5, 1);
    const fresh = new Blocks(s, EVENING);
    fresh.update(0.5, 1);
    expect(picture(kept)).toEqual(picture(fresh));
    most = Math.max(most, s.heaps.list.length);
    fresh.dispose();
  }
  expect(most).toBeGreaterThan(50);
  kept.dispose();
}, 60_000);

it('kleine Haufen werfen Schatten, im grossen Schutt sparen die Krumen ihn ein, und danach stimmt die Zahl wieder', async () => {
  const s = await start(1, 'brandenburger_tor'), b = new Blocks(s, EVENING_PHOTO);
  const { mesh } = (b as unknown as { rubble: { mesh: THREE.InstancedMesh } }).rubble;
  const shadows = () => {
    const all = mesh.count, call = (f: unknown) => (f as () => void)();
    call(mesh.onBeforeShadow);
    const n = mesh.count;
    call(mesh.onAfterShadow);
    expect(mesh.count).toBe(all);
    return [n, all];
  };
  s.sim.ledger.move('standing', 'heaps', 5);
  s.heaps.add([0, 0, 16], 5, -1);
  b.update(1, 1);
  let [n, all] = shadows();
  expect(all).toBeGreaterThan(5);
  expect(n).toBe(all);
  for (const v of ['v1', 'v2', 'v3', 'v4']) s.breakPart(partId(s, `saeule-${v}-0`));
  advance(s, 12);
  b.update(1, 1);
  [n, all] = shadows();
  expect(all).toBeGreaterThan(4000);
  expect(n).toBeLessThan(all);
  // Ohne Schatten bleiben genau die kleinen
  const m = mesh.instanceMatrix.array, across = Array.from({ length: all }, (_, i) => Math.hypot(m[i * 16], m[i * 16 + 1], m[i * 16 + 2]));
  expect(Math.max(...across.slice(n))).toBeLessThan(0.4);
  expect(Math.min(...across.slice(0, n))).toBeGreaterThanOrEqual(0.4 - 1e-6);
  b.dispose();
}, 60_000);

it('fallender Schutt fuellt die Fallhoehe, statt als Regal in der Luft zu haengen, und liegt danach als Kegel', async () => {
  const s = await start(1, 'brandenburger_tor');
  const [x, z] = [0, 16], b = new Blocks(s, EVENING);
  s.sim.ledger.move('standing', 'heaps', 40);
  s.heaps.add([x, 9, z], 40, -1);
  const heights = () => {
    b.update(1, 1);
    const out: number[] = [];
    for (const [, matrices] of picture(b)) { const m = matrices as Float32Array; for (let i = 0; i < m.length; i += 16) if (Math.hypot(m[i + 12] - x, m[i + 14] - z) < 6) out.push(m[i + 13]); }
    return out;
  };
  advance(s, 0.5);
  const h = s.heaps.list.at(-1)!;
  expect(h.resting).toBe(false);
  const air = heights();
  expect(air.length).toBeGreaterThan(8);
  expect(Math.max(...air) - Math.min(...air)).toBeGreaterThan(3);
  advance(s, 2);
  expect(h.resting).toBe(true);
  const lying = heights();
  expect(Math.min(...lying)).toBeGreaterThan(0);
  expect(Math.max(...lying)).toBeLessThan(3);
  b.dispose();
});

it.each([60, 1078])('auf einem schmalen Stumpf haengt bei Menge %i kein Brocken in der Luft: Was uebersteht, liegt an seinem Fuss', async (load) => {
  const s = await start(1, 'brandenburger_tor');
  // Von einer Saeule steht nur noch die unterste Trommel
  s.breakPart(partId(s, 'saeule-v5-1'));
  advance(s, 12);
  const stump = s.sim.graph.parts[partId(s, 'saeule-v5-0')], [x, , z] = stump.pos, top = stump.pos[1] + stump.halfExtents[1];
  expect(s.sim.graph.isStanding(stump.id)).toBe(true);
  for (const h of s.heaps.list) if (Math.hypot(h.pos[0] - x, h.pos[2] - z) < 6) { s.sim.ledger.move('heaps', 'sold', h.amount); h.amount = 0; }
  s.sim.ledger.move('standing', 'heaps', load);
  s.heaps.add([x, top + 0.5, z], load, -1);
  advance(s, 2);
  const h = s.heaps.list.at(-1)!, amount = h.amount;
  expect(h.pos[1]).toBeGreaterThan(top - 0.3);
  const b = new Blocks(s, EVENING_PHOTO);
  for (let i = 0; i < 40; i++) b.update(1, 1);
  const rocks: number[][] = [];
  { const { mesh } = (b as unknown as { rubble: { mesh: THREE.InstancedMesh } }).rubble, m = mesh.instanceMatrix.array; for (let i = 0; i < 16 * mesh.count; i += 16) if (Math.hypot(m[i + 12] - x, m[i + 14] - z) < 3.2) rocks.push([m[i + 12], m[i + 13], m[i + 14], Math.hypot(m[i + 4], m[i + 5], m[i + 6])]); }
  // Jeder Brocken liegt auf dem, was unter ihm steht, oder ueber andere Brocken bis dorthin auf
  // Meldet die Messung etwas ueber dem Brocken, steckt er in einer Wand, und die traegt ihn nicht
  const rests = (px: number, py: number, pz: number, size: number) => { const gap = py - s.physics.surfaceBelow([px, py, pz]); return gap <= size * 0.6 + 0.1 && gap > -0.119; };
  const held = new Set(rocks.filter(([px, py, pz, size]) => rests(px, py, pz, size)));
  for (let grown = true; grown;) {
    grown = false;
    for (const r of rocks) if (!held.has(r) && [...held].some((q) => q[1] < r[1] && Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) < 0.5 * (q[3] + r[3]))) { held.add(r); grown = true; }
  }
  const loose = rocks.filter((r) => !held.has(r));
  // Keiner, der direkt auf dem Stumpf liegt, ist breiter als er
  const onTop = rocks.filter(([px, py, pz]) => py > top && Math.hypot(px - x, pz - z) < 0.9);
  expect(onTop.every((r) => r[3] < 2 * stump.halfExtents[0] / 0.7), 'zu breit fuer den Stumpf').toBe(true);
  expect(rocks.length).toBeGreaterThan(20);
  expect(loose).toEqual([]);
  expect(rocks.filter(([, py]) => py < 0.8).length, 'am Fuss liegt etwas').toBeGreaterThan(8);
  expect(h.amount).toBe(amount);
  b.dispose();
}, 60_000);

it('liegender Schutt wird nicht jedes Bild neu aufgebaut, und das Gemerkte gleicht dem neu Gerechneten', async () => {
  const s = await start(1, 'brandenburger_tor'), b = new Blocks(s, EVENING_PHOTO), inner = b as unknown as { rubble: { push: () => void }; laidOut: number[] };
  for (const n of ['v1', 'v2', 'v3']) s.breakPart(partId(s, `saeule-${n}-0`));
  for (let k = 0; k < 20; k++) { advance(s, 1); b.update(1, 1); }
  for (let k = 0; k < 120; k++) b.update(1, 1);
  const push = vi.spyOn(inner.rubble, 'push');
  b.update(1, 1);
  expect(push).not.toHaveBeenCalled();
  const again = () => { const kept = picture(b); inner.laidOut = []; b.update(1, 1); expect(push).toHaveBeenCalled(); expect(kept).toEqual(picture(b)); push.mockClear(); };
  again();
  // Wird ein Haufen kleiner oder faellt ein Teil, muss der Schutt folgen
  s.heaps.list[3].amount *= 0.5;
  b.update(1, 1);
  expect(push).toHaveBeenCalled();
  again();
  s.heaps.list.splice(5, 1);
  push.mockClear();
  b.update(1, 1);
  expect(push).toHaveBeenCalled();
  again();
  b.dispose();
}, 60_000);

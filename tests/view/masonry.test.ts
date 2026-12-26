import { beforeAll, describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { buildTor } from '../../src/sim/buildings/tor';
import { dress, SHAFT, type Element } from '../../src/view/ornament';
import { SHAPES, shapeGeometry, type ShapeId } from '../../src/view/shapes';
import { initPhysics } from '../../src/world/PhysicsWorld';
import { IDLE, Session } from '../../src/world/Session';

/** Ecken so, wie der Shader sie setzt: Einheitskoerper mal Groesse plus Auskragung in Metern */
function corners(geo: THREE.BufferGeometry, size: readonly number[]) {
  const p = geo.getAttribute('position'), out = geo.getAttribute('aOut'), v: number[][] = [];
  for (let i = 0; i < p.count; i++) v.push([0, 1, 2].map((k) => p.getComponent(i, k) * size[k] + (out ? out.getComponent(i, k) : 0)));
  return v;
}

describe('Formen', () => {
  for (const id of Object.keys(SHAPES) as ShapeId[]) {
    it(`${id}: geschlossen, nach aussen gerichtet, sparsam`, () => {
      const geo = shapeGeometry(id), v = corners(geo, SHAPES[id].size), n = geo.getAttribute('normal'), index = geo.getIndex()!;
      let volume = 0, wrong = 0;
      const edges = new Map<string, number>(), key = (a: number[]) => a.map((x) => Math.round(x * 2000)).join(',');
      for (let i = 0; i < index.count; i += 3) {
        const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], [a, b, c] = t.map((k) => v[k]);
        const u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        volume += (a[0] * f[0] + a[1] * f[1] + a[2] * f[2]) / 6;
        if (Math.hypot(...f) < 1e-7) continue;
        if (t.some((k) => n.getX(k) * f[0] + n.getY(k) * f[1] + n.getZ(k) * f[2] < 0)) wrong++;
        for (let k = 0; k < 3; k++) {
          const p = key(v[t[k]]), q = key(v[t[(k + 1) % 3]]);
          if (p === q) continue;
          edges.set(`${p}|${q}`, (edges.get(`${p}|${q}`) ?? 0) + 1);
        }
      }
      expect(volume).toBeGreaterThan(0);
      expect(wrong / (index.count / 3), 'Normalen gegen die Flaeche').toBeLessThan(0.01);
      let open = 0;
      for (const [e, count] of edges) { const [p, q] = e.split('|'); if ((edges.get(`${q}|${p}`) ?? 0) !== count) open++; }
      expect(open / edges.size, 'offene Kanten').toBeLessThan(0.005);
      for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2);
      expect(index.count / 3).toBeLessThan(id === 'pferd' || id === 'viktoria' || id === 'wagen' ? 16_000 : 1200);
    });
  }
});

beforeAll(initPhysics);

describe('Bruchstuecke', () => {
  it('kennen ihren Platz im Bauteil und fuellen es zusammen aus', () => {
    const session = new Session('brandenburger_tor', 3), horse = session.sim.graph.parts.find((p) => p.name === 'pferd-1')!;
    session.breakPart(horse.id);
    for (let i = 0; i < 90 && !session.physics.debris.length; i++) session.step(IDLE);
    const list = session.physics.debris.flatMap((d) => d.pieces).filter((c) => c.part === horse.id);
    expect(list.length).toBeGreaterThan(1);
    for (const k of [0, 1, 2]) {
      expect(Math.min(...list.map((c) => c.within![k] - c.half[k]))).toBeCloseTo(-horse.halfExtents[k], 5);
      expect(Math.max(...list.map((c) => c.within![k] + c.half[k]))).toBeCloseTo(horse.halfExtents[k], 5);
    }
  });
});

describe('Brandenburger Tor im Kleid', () => {
  const parts = buildTor(), dressed = parts.map((p) => ({ p, list: dress(p) }));
  const reach = (e: Element) => {
    const v = corners(shapeGeometry(e.shape), [e.w, e.h, e.d]), quarter = Math.abs(Math.sin(e.yaw ?? 0)) > 0.5;
    const span = [0, 1, 2].map((k) => v.reduce(([lo, hi], c) => [Math.min(lo, c[k]), Math.max(hi, c[k])], [9e9, -9e9]));
    const [x, y, z] = quarter ? [span[2], span[1], span[0]] : span;
    return { x: [x[0] + e.x, x[1] + e.x], y: [y[0] + e.y, y[1] + e.y], z: [z[0] + e.z, z[1] + e.z] };
  };

  it('in Reichweite des Spielers bleibt die Form am Koerper, oben darf sie auskragen', () => {
    for (const { p, list } of dressed) for (const e of list ?? []) {
      // Die Giebelstufen rechnen als Pyramide, gezeigt wird ein Satteldach mit durchgehender Tiefe
      const r = reach(e), low = p.pos[1] - p.halfExtents[1] < 3, spare = low ? 0.06 : p.kind === 'figur' ? 0.75 : e.shape === 'keil' ? 2.9 : 1;
      for (const [k, s] of [[0, r.x], [2, r.z]] as const) {
        expect(s[1], `${p.name} ${e.shape}`).toBeLessThan(p.halfExtents[k] + spare);
        expect(s[0], `${p.name} ${e.shape}`).toBeGreaterThan(-p.halfExtents[k] - spare);
      }
    }
  });

  it('jedes verkleidete Steinteil fuellt seine ganze Hoehe, sonst klaffen Luecken', () => {
    for (const { p, list } of dressed) {
      if (!list || p.kind === 'figur') continue;
      const spans = list.map((e) => reach(e).y).sort((a, b) => a[0] - b[0]);
      let top = -p.halfExtents[1];
      for (const [lo, hi] of spans) { if (lo <= top + 0.004) top = Math.max(top, hi); }
      expect(top, p.name).toBeGreaterThan(p.halfExtents[1] - 0.004);
    }
  });

  it('der Fries zeigt je Langseite 17 Triglyphen und damit 16 Metopen wie das Vorbild', () => {
    const front = dressed.flatMap(({ p, list }) => (p.pos[2] > 0 ? list ?? [] : []).filter((e) => e.shape === 'triglyph' && Math.abs(Math.sin(e.yaw ?? 0)) < 0.5).map((e) => p.pos[0] + e.x)).sort((a, b) => a - b);
    expect(front).toHaveLength(17);
    const gaps = front.slice(1).map((x, i) => x - front[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.05);
  });

  it('Saeulen werden nach oben schlanker, ohne Sprung zwischen den Trommeln', () => {
    expect(SHAFT(0.5)).toBeCloseTo(1.73, 2);
    expect(SHAFT(12.5)).toBeLessThan(1.55);
    for (let y = 0.5; y < 12.5; y += 0.5) expect(SHAFT(y + 0.5)).toBeLessThan(SHAFT(y));
  });
});

import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { buildKristallpalast, PALAST } from '../../src/sim/buildings/kristallpalast';
import { crystal, signed } from '../../src/view/conservatory';
import { COAT } from '../../src/view/ironwork';
import type { Element } from '../../src/view/ornament';
import { core, outfit } from '../../src/view/pavilion';
import { SHAPES, shapeGeometry, type ShapeId } from '../../src/view/shapes';

const parts = buildKristallpalast(), dressed = parts.map((p) => ({ p, list: outfit('kristallpalast', p) ?? [], panes: p.material === 'glas' && !p.round ? crystal(p) : [] }));
const spin = (e: Element, x: number, y: number) => { const t = e.turn ?? 0; return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)]; };
/** Ausdehnung eines Elements samt Drehung */
const reach = (e: Element) => {
  const p = shapeGeometry(e.shape).getAttribute('position'), cos = Math.cos(e.yaw ?? 0), sin = Math.sin(e.yaw ?? 0), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
  for (let i = 0; i < p.count; i++) {
    const [x, y] = spin(e, p.getX(i) * e.w, p.getY(i) * e.h), z = p.getZ(i) * e.d;
    [x * cos + z * sin + e.x, y + e.y, -x * sin + z * cos + e.z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
  }
  return { lo, hi };
};
/** Flaeche je Anstrich in Quadratmetern, auf Wunsch nur die in eine Richtung */
const coats = (id: ShapeId, keep: (n: number[]) => boolean = () => true) => {
  const g = shapeGeometry(id), size = SHAPES[id].size, p = g.getAttribute('position'), c = g.getAttribute('aCoat'), index = g.getIndex()!, sum = new Map<number, number>();
  for (let i = 0; i < index.count; i += 3) {
    const at = [0, 1, 2].map((k) => index.getX(i + k)), [a, b, d] = at.map((v) => [0, 1, 2].map((k) => p.getComponent(v, k) * size[k]));
    const u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l > 1e-9 && keep(n.map((v) => v / l))) sum.set(Math.round(c.getX(at[0])), (sum.get(Math.round(c.getX(at[0]))) ?? 0) + l / 2);
  }
  return sum;
};

describe('Kristallpalast im Kleid', () => {
  it('jedes Bauteil ist verkleidet oder verglast, und alles ausser den Scheiben weiss, woraus seine Bruchstuecke bestehen', () => {
    for (const { p, list, panes } of dressed) {
      expect(list.length + panes.length, p.name).toBeGreaterThan(0);
      if (p.material === 'glas' && !p.round) continue;
      const inside = core('kristallpalast', p);
      expect(inside && SHAPES[inside], p.name).toBeTruthy();
    }
  });

  it('auf Kopfhoehe bleibt die Form am Koerper', () => {
    for (const { p, list } of dressed) {
      if (p.pos[1] - p.halfExtents[1] > 1.5) continue;
      for (const e of list) {
        const { lo, hi } = reach(e);
        if (lo[1] + p.pos[1] > 2.2) continue;
        for (const k of [0, 2]) {
          expect(hi[k], `${p.name} ${e.shape}`).toBeLessThan(p.halfExtents[k] + 0.12);
          expect(lo[k], `${p.name} ${e.shape}`).toBeGreaterThan(-p.halfExtents[k] - 0.12);
        }
      }
    }
  });

  it('Saeulen, Traeger und Bretterwaende fuellen ihre ganze Hoehe', () => {
    for (const { p, list } of dressed) {
      if (p.kind === 'moebel' || p.bend || p.material === 'glas') continue;
      let top = -p.halfExtents[1];
      for (const [lo, hi] of list.map((e) => { const r = reach(e); return [r.lo[1], r.hi[1]]; }).sort((a, b) => a[0] - b[0])) if (lo <= top + 0.004) top = Math.max(top, hi);
      expect(top, p.name).toBeGreaterThan(p.halfExtents[1] - 0.004);
    }
  });

  it('Bogenbinder und Dachglas laufen rund und ohne Stufe ueber das Schiff', () => {
    const joint = (list: { p: (typeof parts)[number]; ends: number[][] }[]) => {
      for (let i = 1; i < list.length; i++) {
        const gap = Math.min(...list[i - 1].ends.flatMap((a) => list[i].ends.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
        expect(gap, list[i].p.name).toBeLessThan(0.02);
      }
    };
    const ribs = dressed.filter(({ p }) => /^rippe-4-\d$/.test(p.name)), roof = dressed.filter(({ p }) => /^dachglas-4-\d$/.test(p.name));
    expect(ribs).toHaveLength(6);
    joint(ribs.map(({ p, list }) => {
      const e = list.find((s) => s.shape === 'bogen')!;
      // Die Enden des Bogens liegen an den beiden Raendern seines Koerpers, ganz unten
      return { p, ends: [-1, 1].map((s) => { const g = shapeGeometry('bogen').getAttribute('position'); let best = [0, 0], far = -9; for (let i = 0; i < g.count; i++) { const v = s * g.getX(i); if (v > far + 1e-6) { far = v; best = spin(e, g.getX(i) * e.w, g.getY(i) * e.h); } } return [p.pos[0] + e.x + best[0], p.pos[1] + e.y + best[1]]; }) };
    }));
    joint(roof.map(({ p, panes }) => ({ p, ends: panes.flatMap((s) => [-1, 1].map((k) => [p.pos[0] + s.x + (k * Math.cos(s.turn) * s.w) / 2, p.pos[1] + s.y + (k * Math.sin(s.turn) * s.w) / 2])) })));
    for (const { p, panes } of roof) for (const s of panes) expect(Math.hypot(p.pos[0] + s.x, p.pos[1] + s.y - PALAST.spring)).toBeCloseTo(PALAST.span + 0.05, 0);
  });

  it('die Farben folgen Owen Jones: Gelb auf Rundungen, Blau in Vertiefungen, Rot auf Unterseiten', () => {
    const under = coats('feld', (n) => n[1] < -0.9), side = coats('feld', (n) => Math.abs(n[2]) > 0.9), shaft = coats('saeule', (n) => Math.abs(n[1]) < 0.1);
    expect(under.get(COAT.rot)!).toBeGreaterThan([...under.values()].reduce((a, b) => a + b) * 0.4);
    expect(side.get(COAT.blau)!).toBeGreaterThan(side.get(COAT.gelb) ?? 0);
    expect(shaft.get(COAT.gelb)!).toBeGreaterThan(0.2);
    expect(shaft.get(COAT.blau)!).toBeGreaterThan(0.2);
    // Ueber den ganzen Bau: am meisten Blau, dann Rot, dann Gelb, wie 8 zu 5 zu 3
    const all = new Map<number, number>();
    for (const { list } of dressed) for (const { shape } of list) if (SHAPES[shape].fabric === 'anstrich') for (const [c, a] of coats(shape)) all.set(c, (all.get(c) ?? 0) + a);
    const [blue, red, yellow] = [COAT.blau, COAT.rot, COAT.gelb].map((c) => all.get(c) ?? 0);
    expect(blue).toBeGreaterThan(red);
    expect(red).toBeGreaterThan(yellow);
    expect(yellow, `Blau ${blue.toFixed(0)}, Rot ${red.toFixed(0)}, Gelb ${yellow.toFixed(0)} Quadratmeter`).toBeGreaterThan(blue * 0.15);
  }, 30_000);

  it('Gesims und Zinnen sitzen nur an Aussenseiten, Fahnen auf den Aussensaeulen', () => {
    const with_ = (shape: ShapeId) => dressed.filter(({ list }) => list.some((e) => e.shape === shape)).map(({ p }) => p.name);
    expect(with_('kranz').length).toBeGreaterThan(30);
    for (const n of with_('kranz')) expect(n).toMatch(/^(traeger-aussen|giebeltraeger|fachwerk-aussen)/);
    expect(with_('fahne').length).toBeGreaterThan(20);
    for (const n of with_('fahne')) expect(n).toMatch(/^saeule-(aussen|giebel).*-2$/);
  });

  it('bleibt sparsam: hoechstens 280.000 Dreiecke je Durchgang', () => {
    const count = (g: THREE.BufferGeometry) => g.getIndex()!.count / 3;
    let sum = 0;
    for (const { list, panes } of dressed) sum += panes.length * 12 + list.reduce((a, e) => a + count(shapeGeometry(e.shape)), 0);
    expect(sum).toBeLessThan(280_000);
  });

  it('das Schwachstellenzeichen steht je Saeule nur einmal, am Schaft', () => {
    for (const { p, list } of dressed) if (p.name.startsWith('saeule')) expect(list.filter(signed).map((e) => e.shape), p.name).toEqual(['saeule']);
  });
});

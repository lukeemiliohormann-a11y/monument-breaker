import { describe, expect, it } from 'vitest';
import { buildKassenhaus } from '../../src/sim/buildings/kassenhaus';
import { buildTor } from '../../src/sim/buildings/tor';
import { dress, type Element } from '../../src/view/ornament';
import { core, outfit } from '../../src/view/pavilion';
import { SHAPES, shapeGeometry } from '../../src/view/shapes';

const parts = buildKassenhaus(), dressed = parts.map((p) => ({ p, list: outfit('kassenhaus', p) ?? [] }));
/** Ausdehnung eines Elements samt Drehung und Auskragung auf den offenen Seiten */
const reach = (e: Element) => {
  const g = shapeGeometry(e.shape), p = g.getAttribute('position'), o = g.getAttribute('aOut'), size = [e.w, e.h, e.d], sides = e.sides ?? 15, cos = Math.cos(e.yaw ?? 0), sin = Math.sin(e.yaw ?? 0);
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
  for (let i = 0; i < p.count; i++) {
    const open = [p.getX(i) > 0 ? sides & 1 : sides & 2, 1, p.getZ(i) > 0 ? sides & 4 : sides & 8];
    const [x, y, z] = [0, 1, 2].map((k) => p.getComponent(i, k) * size[k] + (o && open[k] ? o.getComponent(i, k) : 0));
    [x * cos + z * sin + e.x, y + e.y, -x * sin + z * cos + e.z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
  }
  return { lo, hi };
};

describe('Kassenhaus im Kleid', () => {
  it('jedes Bauteil ist verkleidet und weiss, woraus seine Bruchstuecke bestehen', () => {
    for (const { p, list } of dressed) {
      expect(list.length, p.name).toBeGreaterThan(0);
      const inside = core('kassenhaus', p);
      expect(inside && SHAPES[inside], p.name).toBeTruthy();
    }
  });

  it('in Reichweite des Spielers bleibt die Form am Koerper', () => {
    for (const { p, list } of dressed) for (const e of list) {
      const { lo, hi } = reach(e), spare = p.pos[1] - p.halfExtents[1] < 3 ? 0.06 : 0.12;
      for (const k of [0, 2]) {
        expect(hi[k], `${p.name} ${e.shape}`).toBeLessThan(p.halfExtents[k] + spare);
        expect(lo[k], `${p.name} ${e.shape}`).toBeGreaterThan(-p.halfExtents[k] - spare);
      }
    }
  });

  it('tragende Teile, Waende und Dach fuellen ihre ganze Hoehe', () => {
    for (const { p, list } of dressed) {
      if (p.kind === 'moebel') continue;
      let top = -p.halfExtents[1];
      for (const [lo, hi] of list.map((e) => { const r = reach(e); return [r.lo[1], r.hi[1]]; }).sort((a, b) => a[0] - b[0])) if (lo <= top + 0.004) top = Math.max(top, hi);
      expect(top, p.name).toBeGreaterThan(p.halfExtents[1] - 0.004);
    }
  });

  it('das Schild zeigt die Buchstaben KASSE von links nach rechts', () => {
    const word = dressed.filter(({ p }) => p.kind === 'schild').sort((a, b) => a.p.pos[0] - b.p.pos[0]).map(({ list }) => list.map((e) => e.shape).find((s) => /^buchstabe_/.test(s))!.slice(-1).toUpperCase());
    expect(word.join('')).toBe('KASSE');
  });

  it('Putz liegt nur auf Aussenseiten, an Stoessen zwischen zwei Bloecken nie', () => {
    for (const { p, list } of dressed) for (const e of list) {
      if (e.shape !== 'wand') continue;
      const along = p.halfExtents[2] < 0.16 ? 'x' : 'z';
      expect((e.sides ?? 15) & (along === 'x' ? 12 : 3), p.name).toBe(along === 'x' ? 12 : 3);
      expect(e.sides, p.name).not.toBe(15);
    }
  });

  it('an der Tuer endet der Putz in einer geraden Linie, die Verzahnung davor ist blanker Ziegel', () => {
    const ends = dressed.filter(({ p }) => /^seite-r-[1-5]-1$/.test(p.name)).map(({ p, list }) => p.pos[2] + Math.max(...list.filter((e) => e.shape === 'wand').map((e) => e.z + e.d / 2)));
    expect(ends).toHaveLength(5);
    for (const z of ends) expect(z).toBeCloseTo(0);
  });

  it('das Tor behaelt seine eigene Verkleidung', () => {
    for (const p of buildTor()) { expect(outfit('brandenburger_tor', p)).toEqual(dress(p)); expect(core('brandenburger_tor', p)).toBeNull(); }
  });
});

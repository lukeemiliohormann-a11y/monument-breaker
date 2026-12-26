import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { City } from '../../src/view/City';
import { EVENING } from '../../src/view/looks';
import { AXIS, HOUSES, plantTrees } from '../../src/view/cityPlan';
import { ORANGE } from '../../src/view/palette';
import { lamp, tree } from '../../src/view/street';
import { SITES } from '../../src/world/site';

const site = SITES.brandenburger_tor, [hx, hz] = site.half;
const count = (g: THREE.BufferGeometry) => (g.getIndex() ?? g.getAttribute('position')).count / 3;

describe('Pariser Platz', () => {
  it('kein Haus ragt in den Spielbereich oder in die Blickachse', () => {
    for (const h of HOUSES) {
      const inside = Math.abs(h.x) - h.w / 2 < hx + 1 && Math.abs(h.z) - h.d / 2 < hz + 1;
      expect(inside, h.name).toBe(false);
      expect(Math.abs(h.x) - h.w / 2, h.name).toBeGreaterThan(AXIS);
    }
  });

  it('Haeuser stecken nicht ineinander', () => {
    HOUSES.forEach((a, i) => HOUSES.slice(i + 1).forEach((b) => {
      const apart = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1e-6 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - 1e-6;
      expect(apart, `${a.name} und ${b.name}`).toBe(true);
    }));
  });

  it('Baeume stehen ausserhalb des Zauns, neben der Achse und nicht in Haeusern', () => {
    const trees = plantTrees(site);
    expect(trees.length).toBeGreaterThan(120);
    expect(trees.length).toBeLessThanOrEqual(320);
    for (const { x, z } of trees) {
      expect(Math.abs(x) < hx + 2 && Math.abs(z) < hz + 2, `${x} ${z}`).toBe(false);
      expect(Math.abs(x)).toBeGreaterThan(AXIS);
      for (const h of HOUSES) expect(Math.abs(x - h.x) > h.w / 2 + 2 || Math.abs(z - h.z) > h.d / 2 + 2, h.name).toBe(true);
    }
    expect(plantTrees(site)).toEqual(trees);
  });

  it('keine Fassade konkurriert mit dem Orange', () => {
    const hsl = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), signal = hsl(ORANGE);
    for (const h of HOUSES) for (const hex of [h.wall, h.roof ?? h.wall]) {
      const c = hsl(hex), hue = Math.abs(((c.h - signal.h + 1.5) % 1) - 0.5) * 360;
      expect(hue > 25 || c.s * (1 - Math.abs(2 * c.l - 1)) < 0.45, h.name).toBe(true);
    }
  });
});

describe('Baeume und Laternen', () => {
  it('der Stamm passt zum Hindernis, die Krone haengt ueber Kopfhoehe', () => {
    const p = tree(1, false).getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 1.9 && p.getY(i) > 0.3) expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThan(0.3);
  });

  it('bleibt im Dreiecksbudget, ferne Baeume sind viel sparsamer', () => {
    expect(count(tree(1, false))).toBeLessThan(4500);
    expect(count(tree(2, true))).toBeLessThan(900);
    expect(count(lamp().post)).toBeLessThan(1500);
    const total = plantTrees(site).length * count(tree(2, true)) + site.props.filter((q) => q.kind === 'baum').length * count(tree(1, false)) * 2;
    expect(total).toBeLessThan(400_000);
  });

  it('die ganze Umgebung laesst dem Einsturz genug Dreiecke uebrig', () => {
    let sum = 0;
    const city = new City(site, EVENING);
    city.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) sum += count(m.geometry) * (m.count ?? 1) * (m.castShadow ? 2 : 1); });
    city.dispose();
    expect(sum).toBeLessThan(340_000);
  });

  it('gleicher Seed, gleicher Baum, alle Normalen sind Einheitsvektoren', () => {
    const a = tree(3, false), n = a.getAttribute('normal');
    expect(Array.from(tree(3, false).getAttribute('position').array)).toEqual(Array.from(a.getAttribute('position').array));
    for (let i = 0; i < n.count; i += 7) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2);
  });
});

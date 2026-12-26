import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { City } from '../../src/view/City';
import { HOUSES } from '../../src/view/cityPlan';
import { lantern, parkBench } from '../../src/view/furniture';
import { faces, houseParts, raster } from '../../src/view/houseParts';
import { EVENING_PHOTO } from '../../src/view/looks';
import { ORANGE } from '../../src/view/palette';
import { blades, createTurf, nearLawn } from '../../src/view/turf';
import { SITES } from '../../src/world/site';

const count = (g: THREE.BufferGeometry) => (g.getIndex() ?? g.getAttribute('position')).count / 3;
const points = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position'); return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]); };
const unit = (g: THREE.BufferGeometry) => { const n = g.getAttribute('normal'); for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2); };

describe('Haeuser am Platz', () => {
  it('alles Vorgebaute haengt an einem Haus und bleibt draussen vor dem Zaun', () => {
    const site = SITES.brandenburger_tor;
    for (const [x, y, z] of points(houseParts())) {
      // Gewaende reichen etwas in den Boden
      expect(y).toBeGreaterThan(-0.5);
      expect(Math.abs(x) < site.half[0] + 0.3 && Math.abs(z) < site.half[1] + 0.3).toBe(false);
      expect(HOUSES.some((h) => Math.abs(x - h.x) <= h.w / 2 + 2.5 && Math.abs(z - h.z) <= h.d / 2 + 2.5 && y < h.h + 10)).toBe(true);
    }
  });

  it('Fenster passen in ihr Feld, und jede Platzseite wird gezeigt', () => {
    for (const h of HOUSES) for (const f of faces(h)) {
      const g = raster(h, f.width);
      expect(g.ground + g.floors * g.rise, h.name).toBeLessThanOrEqual(h.h);
      expect(g.open[0] + 0.3, h.name).toBeLessThan(g.bay / 2 + 0.01);
      expect(g.open[1], h.name).toBeLessThan(g.rise / 2);
      expect(g.bays * g.bay + 1.4).toBeCloseTo(f.width, 6);
    }
    for (const h of HOUSES) expect(faces(h)[0].side, h.name).toBe(h.x > 0 ? -1 : 1);
  });

  it('Markisen, Tueren und Schornsteine konkurrieren nicht mit dem Orange', () => {
    const c = houseParts().getAttribute('color'), hsl = (k: THREE.Color) => k.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), signal = hsl(new THREE.Color(ORANGE));
    for (let i = 0; i < c.count; i += 4) {
      const k = hsl(new THREE.Color().fromBufferAttribute(c, i)), hue = Math.abs(((k.h - signal.h + 1.5) % 1) - 0.5) * 360;
      expect(hue > 25 || k.s * (1 - Math.abs(2 * k.l - 1)) < 0.45).toBe(true);
    }
  });

  it('die Umgebung mit Aufnahmen laesst dem Einsturz genug Dreiecke uebrig', () => {
    let sum = 0;
    const city = new City(SITES.brandenburger_tor, EVENING_PHOTO);
    city.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) sum += count(m.geometry) * (m.count ?? 1) * (m.castShadow ? 2 : 1); });
    city.dispose();
    expect(count(houseParts())).toBeLessThan(90_000);
    expect(sum).toBeLessThan(520_000);
  });
});

describe('Laterne, Bank und Wiese', () => {
  it('der Schaft passt zum Hindernis, die Bank auch', () => {
    const { post, glass, mantle } = lantern(), bench = parkBench();
    for (const [x, y, z] of points(post)) if (y > 1 && y < 2.9) expect(Math.hypot(x, z)).toBeLessThan(0.12);
    expect(Math.max(...points(post).map((p) => p[1]))).toBeLessThan(4.7);
    for (const g of [post, glass, mantle, bench.wood, bench.iron]) unit(g);
    for (const [x, y, z] of [...points(bench.wood), ...points(bench.iron)]) { expect(Math.abs(x)).toBeLessThanOrEqual(0.9); expect(Math.abs(z)).toBeLessThan(0.5); expect(y).toBeGreaterThanOrEqual(-0.001); expect(y).toBeLessThan(1); }
  });

  it('Halme bleiben kurz und kosten in der Ferne je ein Dreieck', () => {
    for (const ring of ['nah', 'fern'] as const) { unit(blades(ring)); for (const [, y] of points(blades(ring))) { expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(0.13); } }
    expect(count(blades('fern'))).toBe(16);
  });

  it('gezeichnet wird nur Gras vor dem Spieler und rund um seine Fuesse, beim Umdrehen wieder alles davon', () => {
    const { mesh, thin } = createTurf(EVENING_PHOTO, SITES.brandenburger_tor, { value: 0 }, 'fern'), all = mesh.count;
    const seats = () => new Set(Array.from({ length: mesh.count }, (_, i) => `${mesh.instanceMatrix.array[i * 16 + 12].toFixed(3)} ${mesh.instanceMatrix.array[i * 16 + 14].toFixed(3)}`));
    thin(39, 22, 1, 0);
    const first = seats();
    expect(first.size).toBeGreaterThan(20);
    expect(first.size).toBeLessThan(all / 2);
    thin(39, 22, -1, 0);
    expect(seats()).not.toEqual(first);
    thin(0, 8, 1, 0);
    expect(mesh.visible).toBe(false);
    thin(39, 22, 1, 0);
    expect(seats()).toEqual(first);
    expect(mesh.visible).toBe(true);
    mesh.dispose();
  });

  it('mitten auf dem Pflaster wird keine Wiese gezeichnet, an ihrem Rand schon', () => {
    const tor = SITES.brandenburger_tor, park = SITES.kassenhaus;
    expect(nearLawn('platz', tor, 0, 8, 13.2)).toBe(false);
    expect(nearLawn('platz', tor, 0, 22, 13.2)).toBe(true);
    expect(nearLawn('platz', tor, -40, 0, 4.6)).toBe(true);
    expect(nearLawn('park', park, 0, 0, 4.6)).toBe(false);
    expect(nearLawn('park', park, 12, 3, 4.6)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { MORNING, MORNING_PHOTO } from '../../src/view/looks';
import { Park } from '../../src/view/Park';
import { LANE, plantBushes, plantPark, sowGrass } from '../../src/view/parkPlan';
import { bush, tuft } from '../../src/view/street';
import { SITES } from '../../src/world/site';

const site = SITES.kassenhaus, [hx, hz] = site.half;
const count = (g: THREE.BufferGeometry) => (g.getIndex() ?? g.getAttribute('position')).count / 3;

describe('Park ums Kassenhaus', () => {
  it('Baeume stehen hinter dem Zaun und lassen den Blick durch das Parktor frei', () => {
    const trees = plantPark(site);
    expect(trees.length).toBeGreaterThan(90);
    expect(trees.length).toBeLessThanOrEqual(260);
    for (const { x, z } of trees) {
      expect(Math.abs(x) < hx + 2 && Math.abs(z) < hz + 2, `${x} ${z}`).toBe(false);
      if (z < 0) expect(Math.abs(x)).toBeGreaterThan(LANE);
    }
    expect(plantPark(site)).toEqual(trees);
  });

  it('Straeucher stehen am Zaun, nie davor im Weg oder vor dem Parktor', () => {
    const bushes = plantBushes(site);
    expect(bushes.length).toBeGreaterThan(20);
    for (const { x, z } of bushes) {
      expect(Math.abs(x) > hx + 0.5 || Math.abs(z) > hz + 0.5, `${x} ${z}`).toBe(true);
      expect(z < 0 && Math.abs(x) < 4).toBe(false);
    }
  });

  it('Gras waechst nur auf der Wiese, nicht auf Platz, Weg, Baenken oder unter dem Kiosk', () => {
    const grass = sowGrass(site);
    expect(grass.length).toBeGreaterThan(2000);
    for (const { x, z } of grass) {
      expect(Math.abs(x) <= site.plaza[0] && Math.abs(z) <= site.plaza[1]).toBe(false);
      expect(z < 0 && Math.abs(x) < 2.4).toBe(false);
      for (const p of site.props) if (p.kind === 'kiosk' || p.kind === 'bank') expect(Math.abs(x - p.pos[0]) < p.half[0] && Math.abs(z - p.pos[2]) < p.half[2], p.kind).toBe(false);
    }
    expect(sowGrass(site)).toEqual(grass);
  });

  it.each([['ohne', MORNING], ['mit', MORNING_PHOTO]])('bleibt %s Aufnahmen im Dreiecksbudget und wirft Schatten nur, wo man sie sieht', (_, look) => {
    expect(count(tuft())).toBeLessThan(24);
    expect(count(bush(1))).toBeLessThan(900);
    let sum = 0, calls = 0;
    const park = new Park(site, look);
    park.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { calls++; sum += count(m.geometry) * (m.count ?? 1) * (m.castShadow ? 2 : 1); } });
    park.dispose();
    expect(sum).toBeLessThan(420_000);
    expect(calls).toBeLessThan(40);
  });
});

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PALAST } from '../../src/sim/buildings/kristallpalast';
import { GREY, MAYDAY } from '../../src/view/looks';
import { Hyde } from '../../src/view/Hyde';
import { plantHyde } from '../../src/view/hydePlan';
import { elm } from '../../src/view/plants';
import { Wings } from '../../src/view/Wings';
import { nearLawn } from '../../src/view/turf';
import { SITES } from '../../src/world/site';

const site = SITES.kristallpalast, [hx, hz] = site.half, elms = site.props.filter((p) => p.kind === 'ulme');
const count = (g: THREE.BufferGeometry) => (g.getIndex() ?? g.getAttribute('position')).count / 3;

describe('Hyde Park rund um den Kristallpalast', () => {
  it('Baeume stehen hinter dem Zaun, nie in den Laengsfluegeln, und lassen den Weg zum Haupteingang frei', () => {
    const trees = plantHyde(site);
    expect(trees.length).toBeGreaterThan(120);
    for (const { x, z } of trees) {
      expect(Math.abs(x) < hx + 3 && Math.abs(z) < hz + 3, `${x} ${z}`).toBe(false);
      expect(Math.abs(x) > site.wings!.from - 6 && Math.abs(x) < site.wings!.to + 6 && Math.abs(z) < 68, `Fluegel ${x} ${z}`).toBe(false);
      if (z > 0) expect(Math.abs(x)).toBeGreaterThan(6);
    }
    expect(plantHyde(site)).toEqual(trees);
  });

  it('die alten Ulmen im Querschiff sind hoch, passen aber unter das Bogendach und stehen im Gras', () => {
    expect(elms).toHaveLength(3);
    for (const k of [1, 2, 3]) {
      const { wood, leaves } = elm(k);
      leaves.computeBoundingBox();
      const { min, max } = leaves.boundingBox!;
      expect(max.y).toBeGreaterThan(15);
      expect(min.y).toBeGreaterThan(4);
      for (const { pos: [x] } of elms) {
        const reach = Math.max(-min.x, max.x) + Math.abs(x);
        expect(reach, 'Krone am Traeger').toBeLessThan(PALAST.span - 0.3);
        expect(Math.hypot(reach * 0.6, Math.max(0, max.y - PALAST.spring)), 'Krone im Dach').toBeLessThan(PALAST.span - 0.6);
      }
      // Der Stamm passt zum Hindernis des Gelaendes
      const p = wood.getAttribute('position'), half = elms[0].half[0];
      let trunk = 0;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 1 && p.getY(i) < 1.9) trunk = Math.max(trunk, Math.hypot(p.getX(i), p.getZ(i)));
      expect(trunk).toBeGreaterThan(half * 0.6);
      expect(trunk).toBeLessThan(half * 1.25);
    }
    for (const { pos: [x, , z] } of elms) expect(nearLawn('hyde', site, x, z, 0.5)).toBe(true);
    expect(nearLawn('hyde', site, 10, 10, 2)).toBe(false);
  });

  it('bleibt im Budget an Dreiecken und Zeichenaufrufen', () => {
    let sum = 0, calls = 0;
    const park = new Hyde(site, MAYDAY);
    park.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { calls++; sum += count(m.geometry) * (m.count ?? 1) * (m.castShadow ? 2 : 1); } });
    park.dispose();
    expect(sum).toBeLessThan(460_000);
    expect(calls).toBeLessThan(45);
  });
});

describe('Laengsfluegel im fertigen Aussehen', () => {
  const wings = new Wings(site, MAYDAY), box = new THREE.Box3(), counts = { tri: 0, calls: 0 };
  wings.group.updateMatrixWorld(true);
  wings.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh) { counts.calls++; counts.tri += count(m.geometry) * (m.count ?? 1); if (!m.isInstancedMesh) box.expandByObject(m); } });

  it('kommen mit wenig Geometrie aus, das Fachwerk malt der Shader', () => {
    expect(counts.tri).toBeLessThan(90_000);
    expect(counts.calls).toBeLessThanOrEqual(6);
  });
  it('Zinnen und Fahnen sitzen auf der obersten Stufe und ragen nicht ins Gelaende des Querschiffs', () => {
    expect(box.max.y).toBeGreaterThan(63 * 0.3048 + 0.4);
    expect(box.max.x).toBeLessThan(site.wings!.to + 4);
    wings.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) expect(Math.abs(p.getX(i))).toBeGreaterThan(site.half[0] + 3);
    });
  });
  it('bleiben ohne fertiges Aussehen grau wie bisher', () => {
    const grey = new Wings(site, GREY);
    expect(grey.group.children).toHaveLength(2);
    grey.dispose(); wings.dispose();
  });
});

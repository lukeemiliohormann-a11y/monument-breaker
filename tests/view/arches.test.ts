import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildKolosseum } from '../../src/sim/buildings/kolosseum';
import { archGeometry, Arches } from '../../src/view/Arches';

/** Rauminhalt aus den Dreiecken */
const volume = (g: THREE.BufferGeometry) => {
  const p = g.toNonIndexed().getAttribute('position'), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  let v = 0;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); v += a.dot(b.cross(c)) / 6; }
  return v;
};

describe('Bogenfelder', () => {
  it('sind genau um die Oeffnung leichter als der Quader und bleiben in seinen Massen', () => {
    const g = archGeometry([0.3, 0.8, 0.5]);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.toArray().map((v) => +v.toFixed(3))).toEqual([-0.5, -0.5, -0.5]);
    expect(g.boundingBox!.max.toArray().map((v) => +v.toFixed(3))).toEqual([0.5, 0.5, 0.5]);
    expect(volume(g)).toBeCloseTo(1 - (0.6 * 0.5 + (Math.PI * 0.3 * 0.3) / 2), 2);
  });
  it('teilen sich am Kolosseum hoechstens zwoelf Formen, jedes Bogenfeld hat eine', () => {
    const parts = buildKolosseum(), arches = new Arches(parts, new THREE.MeshBasicMaterial());
    expect(arches.meshes.length).toBeLessThanOrEqual(12);
    expect(parts.filter((p) => p.arch).length).toBe(400);
    for (const p of parts) expect(!!arches.mesh(p), p.name).toBe(!!p.arch);
    arches.dispose();
  });
});

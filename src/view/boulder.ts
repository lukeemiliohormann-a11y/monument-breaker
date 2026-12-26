import * as THREE from 'three';
import { createRng } from '../sim/rng';

/**
 * Bruchstein: ein Koerper, dem zufaellige Ebenen die Seiten abschlagen. Jede Ebene wird an allen anderen beschnitten,
 * so entstehen flache Bruchflaechen mit scharfen Kanten aus wenigen Dreiecken. Kantenlaenge etwa 1.
 */
export function boulder(seed = 5, cuts = 13) {
  const r = createRng(seed), planes = Array.from({ length: cuts }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / cuts, a = i * 2.4 + r() * 1.1, ring = Math.sqrt(1 - y * y);
    return { n: new THREE.Vector3(Math.cos(a) * ring, y + (r() - 0.5) * 0.35, Math.sin(a) * ring).normalize(), d: 0.4 + r() * 0.2 };
  });
  const pos: number[] = [], nor: number[] = [], round = new THREE.Vector3();
  for (const { n, d } of planes) {
    const u = new THREE.Vector3(n.y, n.z, n.x).cross(n).normalize(), v = n.clone().cross(u);
    let face = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => n.clone().multiplyScalar(d).addScaledVector(u, a * 3).addScaledVector(v, b * 3));
    for (const other of planes) {
      if (other.n === n) continue;
      const next: THREE.Vector3[] = [];
      face.forEach((p, i) => {
        const q = face[(i + 1) % face.length], a = p.dot(other.n) - other.d, b = q.dot(other.n) - other.d;
        if (a <= 0) next.push(p);
        if (a <= 0 !== b <= 0) next.push(p.clone().lerp(q, a / (a - b)));
      });
      face = next;
    }
    for (let i = 1; i + 1 < face.length; i++) for (const p of [face[0], face[i], face[i + 1]]) {
      pos.push(p.x, p.y, p.z);
      // Zur Ecke hin neigt sich die Flaeche etwas nach aussen, das liest sich als abgestossene Kante
      round.copy(p).normalize().lerp(n, 0.8).normalize();
      nor.push(round.x, round.y, round.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}

/** Abgerissene Leiste, laengs x, mit schraegen Enden. Flach gedrueckt ist sie eine vierkantige Scherbe. Kantenlaenge etwa 1. */
export function splinter() {
  const plan = [[-0.5, -0.5], [0.37, -0.47], [0.52, 0.44], [-0.4, 0.5]] as const, pos: number[] = [];
  const at = (k: number, y: number) => [plan[k % 4][0], y, plan[k % 4][1]], tri = (...ps: number[][]) => pos.push(...ps.flat());
  for (const y of [0.5, -0.5]) for (const k of [1, 2]) { const [a, b, c] = [at(0, y), at(k, y), at(k + 1, y)]; if (y > 0) tri(a, c, b); else tri(a, b, c); }
  for (let k = 0; k < 4; k++) { const [a, b, c, d] = [at(k, -0.5), at(k + 1, -0.5), at(k + 1, 0.5), at(k, 0.5)]; tri(a, c, b); tri(a, d, c); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

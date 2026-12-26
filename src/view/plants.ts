import * as THREE from 'three';
import { createRng } from '../sim/rng';
import { rod } from './sculpt';
import { Solid, type V3 } from './solid';

/** Sammelt Karten: Vierecke mit einem Ausschnitt eines Bogens, weich beleuchtet wie eine grosse Krone */
class Cards {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private tone: number[] = [];
  private index: number[] = [];
  /** `right` und `up` spannen die Karte auf, `box` ist der Ausschnitt [u0, v0, u1, v1] */
  add(at: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, box: readonly number[], normal: (p: THREE.Vector3) => V3, light: (p: THREE.Vector3) => V3) {
    const first = this.pos.length / 3, p = new THREE.Vector3();
    for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      p.copy(at).addScaledVector(right, i).addScaledVector(up, j);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(...normal(p));
      this.uv.push(i < 0 ? box[0] : box[2], j ? box[3] : box[1]);
      this.tone.push(...light(p));
    }
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.tone, 3));
    geo.setIndex(this.index);
    return geo;
  }
}
/** Vier Zweige liegen auf dem Bogen */
const twig = (k: number) => { const u = (k % 2) / 2, v = (k >> 1) / 2; return [u + 0.004, v + 0.004, u + 0.496, v + 0.496]; };

/** Laubbaum aus Stamm samt Aesten und Zweigkarten. `far` hat weniger, dafuer groessere Karten. */
export function linden(seed: number, far: boolean, sparse = false) {
  const r = createRng(seed * 977), wood = new Solid(), leaves = new Cards(), middle = new THREE.Vector3(0, 5.5, 0);
  const steps = far ? 5 : 11;
  rod(wood, [0, -0.05, 0], [0, 0.35, 0], 0.30, steps, 0.2);
  rod(wood, [0, 0.3, 0], [0.05, 2.2, 0.03], 0.2, steps, 0.165);
  rod(wood, [0.05, 2.15, 0.03], [0.02, 4.8, -0.05], 0.165, steps, 0.08);
  // Die Krone besteht aus Ballen, zwischen ihnen bleibt Himmel frei
  const clumps: { at: THREE.Vector3; r: number }[] = [], n = far ? 9 : 17;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, y = 1 - 2 * t, ring = Math.sqrt(1 - y * y), a = i * 2.4 + r() * 0.7, wide = 1.5 + r() * 0.85;
    clumps.push({ at: new THREE.Vector3(Math.cos(a) * ring * wide, middle.y + y * 1.95 + (r() - 0.5) * 0.6, Math.sin(a) * ring * wide), r: 0.72 + r() * 0.5 });
  }
  if (!far) for (const c of clumps) {
    const from: V3 = [0.04, Math.max(2, Math.min(4.6, c.at.y - 1.1 - r() * 0.8)), 0], knee: V3 = [c.at.x * 0.55, (from[1] + c.at.y) / 2 + 0.15, c.at.z * 0.55];
    rod(wood, from, knee, 0.062, 5, 0.04);
    rod(wood, knee, [c.at.x, c.at.y, c.at.z], 0.04, 5, 0.014);
  }
  const out = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), at = new THREE.Vector3();
  const count = sparse ? 54 : far ? 130 : 460, size = sparse ? 1.7 : far ? 1.15 : 0.74;
  for (let i = 0; i < count; i++) {
    const c = clumps[i % n], y = 2 * r() - 1, a = r() * Math.PI * 2, ring = Math.sqrt(1 - y * y);
    dir.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    at.copy(c.at).addScaledVector(dir, c.r * Math.cbrt(r()));
    if (at.y < 2.5) at.y = 2.5 + r() * 0.5;
    // Der Zweig waechst vom Ballen weg und haengt an der Spitze
    up.copy(dir).multiplyScalar(0.9).add(out.copy(at).sub(middle).multiplyScalar(0.25)).add(right.set(r() - 0.5, r() * 0.5 - 0.35, r() - 0.5)).normalize();
    right.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(up).normalize();
    const s = size * (0.75 + r() * 0.5), k = 0.82 + r() * 0.36, warm = r() * r() * 0.22;
    at.addScaledVector(up, -0.45 * s);
    leaves.add(at, right.multiplyScalar(s * 0.5), up.multiplyScalar(s), twig(Math.floor(r() * 4)),
      (p) => { from.copy(p).sub(c.at).normalize(); out.copy(p).sub(middle).multiplyScalar(0.3).add(from); out.y += 0.35; out.normalize(); return [out.x, out.y, out.z]; },
      (p) => { const o = Math.min(1, p.distanceTo(middle) / 3), high = Math.min(1, Math.max(0, (p.y - 2.6) / 5)), l = k * (0.30 + 0.5 * o * o + 0.32 * high); return [l * (1 + warm), l, l * (1 - warm)]; });
  }
  return { wood: wood.build(), leaves: leaves.build() };
}

/** Alte Ulme, rund 18 m hoch: hoher Stamm, der sich in wenige steile Aeste teilt, und eine Krone aus uebereinander liegenden Schirmen */
export function elm(seed: number) {
  const r = createRng(seed * 1409), wood = new Solid(), leaves = new Cards(), middle = new THREE.Vector3(0, 11.5, 0);
  rod(wood, [0, -0.05, 0], [0, 0.9, 0], 0.66, 13, 0.46);
  rod(wood, [0, 0.85, 0], [0.02, 1.7, -0.01], 0.46, 13, 0.43);
  rod(wood, [0.02, 1.65, -0.01], [0.12, 5.4, -0.06], 0.43, 13, 0.34);
  rod(wood, [0.12, 5.3, -0.06], [0.05, 11, 0.1], 0.32, 11, 0.15);
  rod(wood, [0.05, 10.9, 0.1], [-0.1, 15.6, 0], 0.15, 8, 0.04);
  const clumps: { at: THREE.Vector3; r: number }[] = [];
  for (let i = 0; i < 26; i++) {
    const t = i / 25, y = 7 + 9.6 * t, wide = 4.1 * Math.sin(Math.PI * (0.2 + 0.72 * t)) ** 0.8 * (0.6 + 0.4 * r()), a = i * 2.4 + r() * 0.6, at = new THREE.Vector3(Math.cos(a) * wide, y, Math.sin(a) * wide);
    clumps.push({ at, r: 1.05 + r() * 0.55 });
    const from: V3 = [0.08, Math.max(5, y - 2.6 - r() * 1.6), 0], knee: V3 = [at.x * 0.5, (from[1] + y) / 2 + 0.35, at.z * 0.5];
    rod(wood, from, knee, 0.13 - 0.06 * t, 6, 0.08 - 0.03 * t);
    rod(wood, knee, [at.x, at.y, at.z], 0.08 - 0.03 * t, 5, 0.02);
  }
  const out = new THREE.Vector3(), from = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), at = new THREE.Vector3();
  for (let i = 0; i < 1900; i++) {
    const c = clumps[i % clumps.length], y = 2 * r() - 1, a = r() * Math.PI * 2, ring = Math.sqrt(1 - y * y), s = 0.8 * (0.75 + r() * 0.5), k = 0.82 + r() * 0.36, warm = r() * r() * 0.2;
    // Flache Ballen: Die Zweige einer Ulme liegen in Schirmen uebereinander
    dir.set(Math.cos(a) * ring, y * 0.62, Math.sin(a) * ring);
    at.copy(c.at).addScaledVector(dir, c.r * Math.cbrt(r()));
    up.copy(dir).multiplyScalar(0.9).add(out.copy(at).sub(middle).multiplyScalar(0.12)).add(right.set(r() - 0.5, r() * 0.5 - 0.4, r() - 0.5)).normalize();
    right.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(up).normalize();
    at.addScaledVector(up, -0.45 * s);
    leaves.add(at, right.multiplyScalar(s * 0.5), up.multiplyScalar(s), twig(Math.floor(r() * 4)),
      (p) => { from.copy(p).sub(c.at).normalize(); out.copy(p).sub(middle).multiplyScalar(0.15).add(from); out.y += 0.35; out.normalize(); return [out.x, out.y, out.z]; },
      (p) => { const o = Math.min(1, p.distanceTo(c.at) / 1.5), high = Math.min(1, Math.max(0, (p.y - 6) / 10)), l = k * (0.34 + 0.42 * o * o + 0.32 * high); return [l * (1 + warm), l, l * (1 - warm)]; });
  }
  return { wood: wood.build(), leaves: leaves.build() };
}

/** Strauch bis zum Boden */
export function shrub(seed: number) {
  const r = createRng(seed * 613), leaves = new Cards(), dir = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), at = new THREE.Vector3();
  for (let i = 0; i < 95; i++) {
    const y = r(), a = r() * Math.PI * 2, ring = Math.sqrt(1 - y * y), d = Math.cbrt(r()), s = 0.42 + r() * 0.24, k = 0.75 + r() * 0.45;
    dir.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    at.set(dir.x * 0.85 * d, 0.02 + dir.y * 0.85 * d, dir.z * 0.85 * d);
    up.copy(dir).add(right.set(r() - 0.5, r() * 0.7, r() - 0.5)).normalize();
    right.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(up).normalize();
    leaves.add(at, right.multiplyScalar(s * 0.5), up.multiplyScalar(s), twig(Math.floor(r() * 4)),
      (p) => { const l = Math.hypot(p.x, p.y + 0.4, p.z) || 1; return [p.x / l, (p.y + 0.4) / l, p.z / l]; },
      (p) => { const l = k * (0.34 + 0.6 * Math.min(1, Math.max(0, p.y) / 1.1)); return [l, l, l]; });
  }
  return leaves.build();
}

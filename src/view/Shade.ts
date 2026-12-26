import * as THREE from 'three';

/** Quader in Metern: Mitte und halbe Kanten. `solid` ist seine Dichte, Laub laesst Licht durch. */
export interface Occluder { pos: readonly number[]; half: readonly number[]; solid?: number }

/** Himmelsrichtungen in Gitterschritten mit ihrem Anteil am Licht. Von oben kommt am meisten. */
const DIRS: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 0, 2.4],
  ...[[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([x, z]) => [[x * 0.6, 1, z * 0.6, 1.5], [x, 0.45, z, 1]] as [number, number, number, number][]),
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => [x * 0.75, 0.75, z * 0.75, 1.1] as [number, number, number, number]),
];
const TOTAL = DIRS.reduce((s, d) => s + d[3], 0);

/** Wie voll jede Zelle ist, 0 bis 1 */
export function fill(size: readonly number[], origin: readonly number[], cell: number, list: Iterable<Occluder>, out: Float32Array = new Float32Array(size[0] * size[1] * size[2])) {
  out.fill(0);
  const [nx, ny, nz] = size;
  for (const { pos, half, solid = 1 } of list) {
    const lo = [0, 1, 2].map((k) => (pos[k] - half[k] - origin[k]) / cell), hi = [0, 1, 2].map((k) => (pos[k] + half[k] - origin[k]) / cell);
    const cover = (i: number, k: number) => Math.max(0, Math.min(i + 1, hi[k]) - Math.max(i, lo[k]));
    for (let z = Math.max(0, Math.floor(lo[2])); z < Math.min(nz, hi[2]); z++) for (let y = Math.max(0, Math.floor(lo[1])); y < Math.min(ny, hi[1]); y++) {
      const a = cover(z, 2) * cover(y, 1) * solid;
      for (let x = Math.max(0, Math.floor(lo[0])); x < Math.min(nx, hi[0]); x++) { const i = (z * ny + y) * nx + x; out[i] = Math.min(1, out[i] + a * cover(x, 0)); }
    }
  }
  return out;
}

/**
 * Schickt das Licht einer Richtung durch das Gitter: Jede Zelle bekommt, was die Zelle Richtung Himmel durchlaesst.
 * So kostet eine Richtung nur einen Durchgang statt eines Strahls je Zelle, und die Schatten werden von selbst weich.
 */
export function sweep(size: readonly number[], full: Float32Array, [dx, dy, dz]: readonly number[], open: Float32Array) {
  const [nx, ny, nz] = size, sx = dx > 0 ? -1 : 1, sz = dz > 0 ? -1 : 1, ax = Math.abs(dx), az = Math.abs(dz), sum = ax + dy + az;
  const wx = ax / sum, wy = dy / sum, wz = az / sum, stepY = nx, stepZ = nx * ny;
  for (let y = ny - 1; y >= 0; y--) for (let k = 0; k < nz; k++) {
    const z = sz > 0 ? k : nz - 1 - k, back = sz > 0 ? z - 1 : z + 1;
    for (let i = 0; i < nx; i++) {
      const x = sx > 0 ? i : nx - 1 - i, prev = sx > 0 ? x - 1 : x + 1, at = z * stepZ + y * stepY + x;
      const above = y + 1 < ny ? open[at + stepY] * (1 - full[at + stepY]) : 1;
      const beside = wx && prev >= 0 && prev < nx ? open[at - sx] * (1 - full[at - sx]) : 1, behind = wz && back >= 0 && back < nz ? open[at - sz * stepZ] * (1 - full[at - sz * stepZ]) : 1;
      open[at] = above * wy + beside * wx + behind * wz;
    }
  }
}

/** Wie viel Himmel jeder Punkt rund ums Bauwerk sieht. Rechnet nach, wenn etwas faellt, je Bild nur ein paar Richtungen. */
export class Shade {
  readonly texture: THREE.Data3DTexture;
  private size: [number, number, number];
  private full: Float32Array;
  private open: Float32Array;
  private sum: Float32Array;
  private bytes: Uint8Array<ArrayBuffer>;
  private next = DIRS.length;
  private stale = false;
  private cell: number;
  private low: readonly number[];
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(low: readonly number[], high: readonly number[], private list: () => Iterable<Occluder>, cells = 150_000) {
    const span = [0, 1, 2].map((k) => high[k] - low[k]);
    this.cell = Math.cbrt((span[0] * span[1] * span[2]) / cells);
    this.size = span.map((s) => Math.max(2, Math.ceil(s / this.cell))) as [number, number, number];
    const n = this.size[0] * this.size[1] * this.size[2];
    this.low = low;
    [this.full, this.open, this.sum] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    this.bytes = new Uint8Array(n).fill(255);
    this.texture = new THREE.Data3DTexture(this.bytes, ...this.size);
    this.texture.format = THREE.RedFormat;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
    this.uniforms = { uShade: { value: this.texture }, uShadeLow: { value: new THREE.Vector4(...low as [number, number, number], this.cell) }, uShadeSize: { value: new THREE.Vector3(...this.size.map((s) => s * this.cell)) } };
    this.changed();
    this.update(Infinity);
  }

  changed() { this.stale = true; }

  update(steps = 1) {
    if (this.next >= DIRS.length) {
      if (!this.stale) return;
      this.stale = false;
      this.next = 0;
      this.sum.fill(0);
      fill(this.size, this.low, this.cell, this.list(), this.full);
    }
    for (; steps > 0 && this.next < DIRS.length; steps--, this.next++) {
      const [x, y, z, share] = DIRS[this.next], k = share / TOTAL;
      sweep(this.size, this.full, [x, y, z], this.open);
      for (let i = 0; i < this.sum.length; i++) this.sum[i] += this.open[i] * k;
    }
    if (this.next < DIRS.length) return;
    for (let i = 0; i < this.sum.length; i++) this.bytes[i] = Math.round(this.sum[i] * 255);
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); }
}

/** Dimmt in einem Material das Himmelslicht dort, wo der Himmel verdeckt ist. Helle Flaechen geben sich gegenseitig Licht zurueck. */
export function shaded<T extends THREE.Material>(mat: T, uniforms: Record<string, THREE.IUniform>): T {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShadeAt;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 shadeAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          shadeAt = instanceMatrix * shadeAt;
        #endif
        vShadeAt = (modelMatrix * shadeAt).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        precision highp sampler3D; uniform sampler3D uShade; uniform vec4 uShadeLow; uniform vec3 uShadeSize; varying vec3 vShadeAt;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        {
        vec3 toSky = inverseTransformDirection(normal, viewMatrix), inBox = (vShadeAt + toSky * uShadeLow.w * 0.9 - uShadeLow.xyz) / uShadeSize;
        vec3 rim = min(inBox, 1.0 - inBox) * uShadeSize / (uShadeLow.w * 3.0);
        float seen = mix(1.0, texture(uShade, inBox).r, clamp(min(rim.x, min(rim.z, (1.0 - inBox.y) * uShadeSize.y / uShadeLow.w)), 0.0, 1.0));
        seen = mix(0.17, 1.0, seen * seen * (3.0 - 2.0 * seen));
        vec3 dim = mix(vec3(seen), sqrt(vec3(seen)), diffuseColor.rgb);
        reflectedLight.indirectDiffuse *= dim; reflectedLight.indirectSpecular *= seen;
        }`);
  };
  mat.customProgramCacheKey = () => `shade:${key()}`;
  return mat;
}

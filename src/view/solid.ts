import * as THREE from 'three';

export type Point = readonly [number, number];
export type V3 = readonly [number, number, number];

/** Sammelt Flaechen. `out` ist die Auskragung in Metern, die beim Strecken eines Bauteils gleich bleibt. */
export class Solid {
  private pos: number[] = [];
  private out: number[] = [];
  private nor: number[] = [];
  private index: number[] = [];

  add(p: V3, n: V3, o: V3 = [0, 0, 0]) { this.pos.push(...p); this.nor.push(...n); this.out.push(...o); return this.pos.length / 3 - 1; }
  /** Vier Ecken gegen den Uhrzeigersinn, von aussen gesehen */
  quad(a: number, b: number, c: number, d: number) { this.index.push(a, b, c, a, c, d); }
  /** Zahl der Ecken bisher */
  get size() { return this.pos.length / 3; }
  tri(a: number, b: number, c: number) { this.index.push(a, b, c); }
  flat(ps: V3[]) {
    const [a, b, c] = ps, u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    const at = ps.map((p) => this.add(p, [n[0] / l, n[1] / l, n[2] / l]));
    for (let i = 2; i < at.length; i++) this.index.push(at[0], at[i - 1], at[i]);
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('aOut', new THREE.Float32BufferAttribute(this.out, 3));
    geo.setIndex(this.index);
    return geo;
  }
}

/** Normalen eines Profils von unten nach oben. Sanfte Knicke werden rund, scharfe bleiben Kanten. */
export function facets(profile: readonly Point[]) {
  const n = profile.slice(1).map(([o, y], i) => { const a = o - profile[i][0], b = y - profile[i][1], l = Math.hypot(a, b) || 1; return [b / l, -a / l] as Point; });
  const blend = (a: Point, b?: Point): Point => {
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.77) return a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  return n.map((f, i) => [blend(f, n[i - 1]), blend(f, n[i + 1])] as const);
}

/** Gedrehtes Profil um die Hochachse, Masse in Metern, Mitte auf halber Hoehe */
export function turned(solid: Solid, profile: readonly Point[], steps: number, [cx, cy, cz]: V3 = [0, 0, 0]) {
  const face = facets(profile), mid = (profile[0][1] + profile[profile.length - 1][1]) / 2, at = (r: number, y: number, k: number): V3 => {
    const a = ((k % steps) / steps) * Math.PI * 2;
    return [cx + r * Math.cos(a), cy + y - mid, cz + r * Math.sin(a)];
  };
  for (let i = 0; i < face.length; i++) for (let k = 0; k < steps; k++) {
    const v = ([[0, k], [1, k], [1, k + 1], [0, k + 1]] as const).map(([up, j]) => {
      const a = ((j % steps) / steps) * Math.PI * 2, n = face[i][up];
      return solid.add(at(profile[i + up][0], profile[i + up][1], j), [n[0] * Math.cos(a), n[1], n[0] * Math.sin(a)]);
    });
    solid.quad(v[0], v[1], v[2], v[3]);
  }
  for (const [[r, y], up] of [[profile[0], -1], [profile[profile.length - 1], 1]] as const) {
    const c = solid.add([cx, cy + y - mid, cz], [0, up, 0]), rim = Array.from({ length: steps }, (_, k) => solid.add(at(r, y, k), [0, up, 0]));
    rim.forEach((v, k) => { const w = rim[(k + 1) % steps]; if (up > 0) solid.tri(c, w, v); else solid.tri(c, v, w); });
  }
}

export const box = (solid: Solid, [x, y, z]: V3, [a, b, c]: V3) => {
  const p = (i: number, j: number, k: number): V3 => [x + i * a, y + j * b, z + k * c];
  solid.flat([p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)]);
  solid.flat([p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)]);
  solid.flat([p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)]);
  solid.flat([p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)]);
  solid.flat([p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)]);
  solid.flat([p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)]);
};

/** Schneidet einen Umriss (gegen den Uhrzeigersinn) aus einer Platte zwischen z0 und z1, mit Loechern */
export function cutout(solid: Solid, outline: readonly Point[], z0: number, z1: number, holes: readonly (readonly Point[])[] = []) {
  const flat = (list: readonly Point[]) => list.map(([x, y]) => new THREE.Vector2(x, y)), all = [outline, ...holes].flat();
  const faces = THREE.ShapeUtils.triangulateShape(flat(outline), holes.map(flat));
  for (const [z, n] of [[z1, 1], [z0, -1]] as const) {
    const ids = all.map(([x, y]) => solid.add([x, y, z], [0, 0, n]));
    for (const [a, b, c] of faces) {
      const turn = (all[b][0] - all[a][0]) * (all[c][1] - all[a][1]) - (all[b][1] - all[a][1]) * (all[c][0] - all[a][0]);
      if (turn * n > 0) solid.tri(ids[a], ids[b], ids[c]); else solid.tri(ids[a], ids[c], ids[b]);
    }
  }
  const wall = (list: readonly Point[]) => list.forEach(([x, y], i) => { const [u, v] = list[(i + 1) % list.length]; solid.flat([[x, y, z0], [u, v, z0], [u, v, z1], [x, y, z1]]); });
  wall(outline);
  // Loecher laufen anders herum, damit ihre Waende nach innen zeigen
  for (const h of holes) wall([...h].reverse());
}

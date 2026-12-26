import { box, Solid, turned, type V3 } from './solid';

/** Kegel mit runden Enden, `k` ist die Breite des weichen Uebergangs zum Rest */
interface Limb { a: V3; ra: number; b: V3; rb: number; k: number }
const limb = (a: V3, ra: number, b: V3, rb: number, k = 0.08): Limb => ({ a, ra, b, rb, k });
/** Kette aus Kegeln: Punkte mit Radius */
const chain = (points: readonly (readonly [number, number, number, number])[], k = 0.08) =>
  points.slice(1).map(([x, y, z, r], i) => { const [a, b, c, s] = points[i]; return limb([a, b, c], s, [x, y, z], r, k); });
const both = (list: readonly Limb[]) => list.flatMap((l) => [l, { ...l, a: [-l.a[0], l.a[1], l.a[2]] as V3, b: [-l.b[0], l.b[1], l.b[2]] as V3 }]);

function distance(limbs: readonly Limb[], x: number, y: number, z: number) {
  let d = 1e3;
  for (const { a, ra, b, rb, k } of limbs) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = Math.min(1, Math.max(0, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz || 1)));
    const e = Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - ra - (rb - ra) * t;
    const h = Math.max(0, k - Math.abs(d - e)) / k;
    d = Math.min(d, e) - (h * h * k) / 4;
  }
  return d;
}

/** Zieht eine Haut um weich verschmolzene Glieder (Surface Nets). `at` verschiebt das Ergebnis. */
function skin(solid: Solid, limbs: readonly Limb[], cell: number, at: V3, field = (x: number, y: number, z: number) => distance(limbs, x, y, z)) {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
  for (const l of limbs) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], l.a[i] - l.ra, l.b[i] - l.rb);
    hi[i] = Math.max(hi[i], l.a[i] + l.ra, l.b[i] + l.rb);
  }
  const from = lo.map((v) => v - 2.2 * cell), n = hi.map((v, i) => Math.ceil((v + 2.2 * cell - from[i]) / cell) + 1);
  const id = (i: number, j: number, k: number) => i + n[0] * (j + n[1] * k);
  const d = new Float32Array(n[0] * n[1] * n[2]), vertex = new Int32Array(d.length).fill(-1);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    d[id(i, j, k)] = field(from[0] + i * cell, from[1] + j * cell, from[2] + k * cell);
  }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const sum = [0, 0, 0];
    let count = 0;
    for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) {
      if (c & (1 << axis)) continue;
      const p = [c & 1, (c >> 1) & 1, c >> 2], q = [...p];
      q[axis] = 1;
      const u = d[id(i + p[0], j + p[1], k + p[2])], v = d[id(i + q[0], j + q[1], k + q[2])];
      if (u < 0 === v < 0) continue;
      p[axis] = u / (u - v);
      p.forEach((w, m) => { sum[m] += w; });
      count++;
    }
    if (!count) continue;
    const [x, y, z] = [i, j, k].map((v, m) => from[m] + (v + sum[m] / count) * cell), e = cell * 0.25;
    const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)];
    const l = Math.hypot(...g) || 1;
    vertex[id(i, j, k)] = solid.add([x + at[0], y + at[1], z + at[2]], [g[0] / l, g[1] / l, g[2] / l]);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const inside = d[id(i, j, k)] < 0;
    for (let axis = 0; axis < 3; axis++) {
      const step = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0];
      step[axis] = 1; u[(axis + 1) % 3] = 1; v[(axis + 2) % 3] = 1;
      if (d[id(i + step[0], j + step[1], k + step[2])] < 0 === inside) continue;
      const q = [[1, 1], [0, 1], [0, 0], [1, 0]].map(([a, b]) => vertex[id(i - a * u[0] - b * v[0], j - a * u[1] - b * v[1], k - a * u[2] - b * v[2])]);
      if (inside) solid.quad(q[0], q[1], q[2], q[3]); else solid.quad(q[0], q[3], q[2], q[1]);
    }
  }
}

/** Zwei Achsen quer zu einer Richtung, zusammen ein Rechtssystem */
function across(dir: V3): [V3, V3] {
  const s: V3 = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const u = c(s, dir), l = Math.hypot(...u), n: V3 = [u[0] / l, u[1] / l, u[2] / l];
  return [n, c(dir, n)];
}

/** Rundstab zwischen zwei Punkten, auf Wunsch verjuengt */
export function rod(solid: Solid, a: V3, b: V3, r: number, steps = 10, end = r, closed = true) {
  const w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...w), dir: V3 = [w[0] / l, w[1] / l, w[2] / l], [u, v] = across(dir);
  const rim = (at: V3, radius: number, normal?: V3) => Array.from({ length: steps }, (_, k) => {
    const t = (k / steps) * Math.PI * 2, n = [0, 1, 2].map((i) => u[i] * Math.cos(t) + v[i] * Math.sin(t)) as unknown as V3;
    return solid.add([at[0] + n[0] * radius, at[1] + n[1] * radius, at[2] + n[2] * radius], normal ?? n);
  });
  const p = rim(a, r), q = rim(b, end);
  p.forEach((_, k) => { const m = (k + 1) % steps; solid.quad(p[k], p[m], q[m], q[k]); });
  if (!closed) return;
  const low = rim(a, r, [-dir[0], -dir[1], -dir[2]]), high = rim(b, end, dir);
  for (let k = 1; k < steps - 1; k++) { solid.tri(low[0], low[k + 1], low[k]); solid.tri(high[0], high[k], high[k + 1]); }
}

export function hoop(solid: Solid, at: V3, axis: V3, radius: number, r: number, steps = 28, sides = 8, wave = 0) {
  const [u, v] = across(axis), ids: number[][] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2, out = [0, 1, 2].map((k) => u[k] * Math.cos(t) + v[k] * Math.sin(t)), thick = r * (1 + wave * (i % 2 ? -1 : 1));
    ids.push(Array.from({ length: sides }, (_, j) => {
      const s = (j / sides) * Math.PI * 2, n = [0, 1, 2].map((k) => out[k] * Math.cos(s) + axis[k] * Math.sin(s)) as unknown as V3;
      return solid.add([0, 1, 2].map((k) => at[k] + out[k] * radius + n[k] * thick) as unknown as V3, n);
    }));
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < sides; j++) {
    const m = (i + 1) % steps, o = (j + 1) % sides;
    solid.quad(ids[i][j], ids[m][j], ids[m][o], ids[i][o]);
  }
}

/** Pferd im Schritt mit gebeugtem Hals, Blick nach +z, 2,5 m hoch */
export function horse() {
  const hind = (x: number, z: number) => chain([[x, 1.24, -0.72, 0.22], [x * 1.1, 0.95, -0.55 + z, 0.15], [x, 0.58, -0.9 + z, 0.08], [x, 0.2, -0.82 + z, 0.056], [x, 0.05, -0.76 + z, 0.085]], 0.07);
  const limbs = [
    ...chain([[0, 1.4, -0.74, 0.3], [0, 1.26, -0.2, 0.33], [0, 1.28, 0.42, 0.34]], 0.2),
    limb([0, 1.36, 0.5], 0.3, [0, 1.2, 0.62], 0.24, 0.15),
    ...chain([[0, 1.48, 0.52, 0.27], [0, 1.85, 0.8, 0.19], [0, 2.14, 0.98, 0.145], [0, 2.24, 1.1, 0.12]], 0.16),
    ...both([limb([0.035, 2.14, 1.13], 0.1, [0.03, 1.95, 1.27], 0.06, 0.05)]),
    limb([0, 2.24, 1.14], 0.115, [0, 1.88, 1.4], 0.075, 0.06),
    ...both([limb([0.06, 2.34, 1.07], 0.045, [0.08, 2.48, 1.06], 0.014, 0.03)]),
    ...chain([[0, 2.42, 1.08, 0.045], [0, 2.27, 0.88, 0.075], [0, 2.0, 0.66, 0.075], [0, 1.72, 0.36, 0.05]], 0.05),
    ...chain([[0, 1.62, -0.98, 0.07], [0, 1.56, -1.14, 0.09], [0, 1.15, -1.26, 0.11], [0, 0.7, -1.24, 0.045]], 0.07),
    ...hind(0.17, 0.12), ...hind(-0.17, -0.1),
    ...chain([[0.17, 1.24, 0.48, 0.18], [0.18, 0.7, 0.52, 0.088], [0.17, 0.2, 0.5, 0.054], [0.17, 0.05, 0.56, 0.085]], 0.07),
    ...chain([[-0.17, 1.24, 0.48, 0.18], [-0.18, 0.95, 0.86, 0.095], [-0.17, 0.56, 0.72, 0.056], [-0.17, 0.45, 0.62, 0.08]], 0.07),
  ];
  const solid = new Solid();
  skin(solid, limbs, 0.066, [0, -1.25, 0], (x, y, z) => Math.max(distance(limbs, x, y, z), -y));
  return solid.build();
}

/** Zweiraedriger Wagen: Boden, gebogener Schild, Speichenraeder und Deichsel */
export function chariot() {
  const solid = new Solid(), axle = -0.36, z = -0.1;
  box(solid, [0, -0.24, -0.12], [0.6, 0.05, 0.56]);
  rod(solid, [-0.96, axle, z], [0.96, axle, z], 0.05);
  for (const s of [-1, 1]) {
    const x = 0.84 * s;
    hoop(solid, [x, axle, z], [1, 0, 0], 0.53, 0.055, 36);
    rod(solid, [x - 0.11, axle, z], [x + 0.11, axle, z], 0.1, 14);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; rod(solid, [x, axle, z], [x, axle + 0.52 * Math.sin(a), z + 0.52 * Math.cos(a)], 0.036, 7, 0.026); }
  }
  // Schild: vorne hoch, nach hinten abfallend
  const steps = 26, out = 0.66, inner = 0.59, low = -0.28, wall = Array.from({ length: steps + 1 }, (_, i) => {
    const a = -0.35 + (i / steps) * (Math.PI + 0.7), c = Math.cos(a), s = Math.sin(a), top = 0.32 + 0.5 * Math.pow(Math.max(0, s), 1.5);
    return { c, s, top };
  });
  const p = (w: { c: number; s: number }, r: number, y: number): V3 => [w.c * r, y, w.s * r];
  for (let i = 0; i < steps; i++) {
    const a = wall[i], b = wall[i + 1];
    const face = (r: number, sign: number) => [[a, low], [a, a.top], [b, b.top], [b, low]].map(([w, y]) => { const v = w as typeof a; return solid.add(p(v, r, y as number), [v.c * sign, 0, v.s * sign]); });
    const o = face(out, 1), n = face(inner, -1);
    solid.quad(o[0], o[1], o[2], o[3]);
    solid.quad(n[3], n[2], n[1], n[0]);
    solid.flat([p(a, out, a.top), p(a, inner, a.top), p(b, inner, b.top), p(b, out, b.top)]);
    solid.flat([p(b, out, low), p(b, inner, low), p(a, inner, low), p(a, out, low)]);
    rod(solid, p(a, (out + inner) / 2, a.top), p(b, (out + inner) / 2, b.top), 0.055, 7);
  }
  const first = wall[0], last = wall[steps];
  solid.flat([p(first, out, low), p(first, inner, low), p(first, inner, first.top), p(first, out, first.top)]);
  solid.flat([p(last, inner, low), p(last, out, low), p(last, out, last.top), p(last, inner, last.top)]);
  rod(solid, [0, -0.3, 0.3], [0, 0.05, 1.8], 0.05, 10, 0.04);
  return solid.build();
}

/** Viktoria mit Fluegeln und Stab. Sie steht im Wagen, ihre Fuesse reichen deshalb unter das eigene Bauteil. */
export function victory() {
  const base = -3.12, solid = new Solid(), staff: V3 = [-0.5, 2.5, 0.42];
  const wing: Limb[] = chain([[0.12, 2.05, -0.24, 0.09], [0.36, 2.55, -0.36, 0.1], [0.62, 2.86, -0.44, 0.09], [0.82, 2.84, -0.46, 0.06]], 0.06);
  for (let i = 0; i <= 7; i++) {
    const t = i / 7, x = 0.2 + 0.62 * t, y = 2.2 + 0.62 * Math.sqrt(t), z = -0.28 - 0.18 * t;
    wing.push(limb([x, y, z], 0.07, [0.26 + 0.78 * t, 1.12 + 0.42 * t, z - 0.12], 0.055, 0.02));
    if (i < 6) wing.push(limb([x + 0.03, y, z + 0.06], 0.065, [0.27 + 0.6 * t, 1.78 + 0.36 * t, z + 0.03], 0.05, 0.02));
  }
  const limbs = [
    ...chain([[0, 0.12, 0, 0.4], [0, 0.8, 0.02, 0.32], [0, 1.46, 0.02, 0.26], [0, 1.78, 0.02, 0.2], [0, 2.14, 0.03, 0.225]], 0.12),
    limb([0, 0.3, -0.34], 0.26, [0, 1.4, -0.08], 0.18, 0.12),
    limb([0.12, 0.5, 0.16], 0.24, [0.1, 1.2, 0.1], 0.17, 0.1),
    ...both([limb([0.1, 2.1, 0.17], 0.09, [0.1, 2.16, 0.13], 0.09, 0.08), limb([0.05, 2.3, 0], 0.13, [0.26, 2.3, 0], 0.11, 0.08)]),
    limb([0, 2.34, 0], 0.095, [0, 2.6, 0.03], 0.08, 0.05),
    limb([0, 2.66, 0.07], 0.115, [0, 2.78, 0.03], 0.15, 0.04),
    limb([0, 2.76, -0.08], 0.12, [0, 2.68, -0.18], 0.08, 0.05),
    limb([0, 2.68, 0.17], 0.03, [0, 2.73, 0.18], 0.02, 0.03),
    ...chain([[-0.28, 2.3, 0, 0.1], [-0.58, 2.1, 0.2, 0.078], [-0.52, 2.5, 0.4, 0.065]], 0.05),
    ...chain([[0.28, 2.3, 0, 0.1], [0.42, 1.95, 0.12, 0.078], [0.36, 1.88, 0.48, 0.06]], 0.05),
    ...both(wing),
  ];
  // Falten: das Gewand wellt sich unten staerker als an der Taille
  const folds = (x: number, y: number, z: number) => (y < 1.7 && z > -0.62 && Math.abs(x) < 0.6 ? 0.026 * (1 - y / 1.7) * Math.cos(Math.atan2(x, z) * 13 + y * 1.4) : 0);
  skin(solid, limbs, 0.066, [0, base, 0], (x, y, z) => Math.max(distance(limbs, x, y, z) + folds(x, y, z), -y));
  hoop(solid, [0, base + 2.84, 0.02], [0, 0.94, 0.34], 0.155, 0.032, 26, 6, 0.35);

  const [sx, , sz] = staff, wreath = base + 4.42;
  rod(solid, [sx, base + 0.5, sz], [sx, wreath - 0.3, sz], 0.032, 9);
  turned(solid, [[0.03, 0], [0.07, 0.05], [0.045, 0.1], [0.07, 0.15], [0.03, 0.2]], 12, [sx, wreath - 0.38, sz]);
  hoop(solid, [sx, wreath, sz], [0, 0, 1], 0.27, 0.05, 32, 7, 0.28);
  box(solid, [sx, wreath, sz], [0.05, 0.23, 0.025]);
  box(solid, [sx, wreath, sz], [0.23, 0.05, 0.024]);
  const perch = 4.7, eagle = [
    limb([0, perch + 0.06, 0], 0.07, [0, perch + 0.28, 0.03], 0.085, 0.05),
    limb([0, perch + 0.34, 0.05], 0.05, [0.0, perch + 0.42, 0.09], 0.045, 0.04),
    limb([0, perch + 0.08, -0.04], 0.05, [0, perch - 0.06, -0.12], 0.04, 0.04),
    ...both([0, 1, 2, 3].map((i) => limb([0.07, perch + 0.24, -0.01], 0.05, [0.4 - i * 0.055, perch + 0.55 - i * 0.12, -0.05], 0.028, 0.03))),
  ];
  skin(solid, eagle, 0.032, [sx, base, sz]);
  return solid.build();
}

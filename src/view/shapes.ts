import type * as THREE from 'three';
import { chariot, horse, victory } from './sculpt';
import { IRONWORK } from './ironwork';
import { box, cutout, facets, Solid, turned, type Point, type V3 } from './solid';

/** Profil rund um einen Quader, mit Gehrung an den Ecken. Hoehe in Metern, Breite und Tiefe je Instanz. */
function ring(solid: Solid, profile: readonly Point[]) {
  const height = profile[profile.length - 1][1], face = facets(profile);
  const turn = ([x, y, z]: V3, k: number): V3 => (k === 0 ? [x, y, z] : k === 1 ? [z, y, -x] : k === 2 ? [-x, y, -z] : [-z, y, x]);
  for (let k = 0; k < 4; k++) for (let i = 0; i < face.length; i++) {
    const at = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, up]) => {
      const [o, y] = profile[i + up], n = face[i][up];
      return solid.add(turn([s / 2, y / height - 0.5, 0.5], k), turn([0, n[1], n[0]], k), turn([s * o, 0, o], k));
    });
    solid.quad(at[0], at[1], at[2], at[3]);
  }
  for (const [[o], y] of [[profile[0], -1], [profile[profile.length - 1], 1]] as const) {
    const at = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => solid.add([a / 2, y / 2, b / 2], [0, y, 0], [a * o, 0, b * o]));
    if (y > 0) solid.quad(at[0], at[1], at[2], at[3]); else solid.quad(at[3], at[2], at[1], at[0]);
  }
}

/** Geschwungene Leiste: unten hohl, oben gewoelbt */
const cyma = (o0: number, y0: number, o1: number, y1: number, n = 7): Point[] =>
  Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [o0 + (o1 - o0) * (t - Math.sin(t * Math.PI * 2) * 0.11), y0 + (y1 - y0) * t]; });
/** Halbrunder Wulst */
const bead = (r: number, y0: number, y1: number, bulge: number, n = 9): Point[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / (n - 1) - 0.5) * Math.PI; return [r + bulge * Math.cos(a), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a)]; });

/** Triglyph mit Kopfleiste, Regula und sechs Tropfen; steht 9 cm vor dem Fries */
function triglyph(solid: Solid) {
  const deep = 0.055, front = 0.045, back = -0.055, low = -0.45, high = 0.37;
  const line: Point[] = [[-0.42, front - deep], [-0.36, front], [-0.21, front], [-0.14, front - deep], [-0.07, front], [0.07, front], [0.14, front - deep], [0.21, front], [0.36, front], [0.42, front - deep]];
  line.slice(1).forEach(([x1, z1], i) => {
    const [x0, z0] = line[i];
    solid.flat([[x0, low, z0], [x1, low, z1], [x1, high, z1], [x0, high, z0]]);
    solid.flat([[x1, low, back], [x0, low, back], [x0, high, back], [x1, high, back]]);
    solid.flat([[x0, high, z0], [x1, high, z1], [x1, high, back], [x0, high, back]]);
    solid.flat([[x0, low, back], [x1, low, back], [x1, low, z1], [x0, low, z0]]);
  });
  for (const s of [-1, 1]) {
    const z = front - deep, x = 0.42 * s, a: V3[] = [[x, low, z], [x, low, back], [x, high, back], [x, high, z]];
    solid.flat(s > 0 ? a : a.reverse());
  }
  box(solid, [0, 0.41, 0], [0.435, 0.04, 0.058]);
  box(solid, [0, -0.59, -0.005], [0.42, 0.03, 0.045]);
  for (let i = 0; i < 6; i++) turned(solid, [[0.036, 0], [0.026, 0.06]], 8, [-0.35 + i * 0.14, -0.65, 0]);
}

/** Trommel mit 24 Kannelueren und schmalen Stegen dazwischen, Durchmesser und Hoehe 1 */
function drum(solid: Solid) {
  const FLUTES = 24, STEG = 0.2, DEPTH = 0.026, STEPS = 5, rim: { x: number; z: number; from: Point; to: Point }[] = [];
  const at = (f: number, u: number) => {
    const a = ((f + u) / FLUTES) * Math.PI * 2, v = u / (1 - STEG), r = 0.5 - (u < 1 - STEG ? DEPTH * Math.sin(v * Math.PI) : 0);
    const slope = ((-DEPTH * Math.PI * Math.cos(v * Math.PI)) / (1 - STEG)) * (FLUTES / (Math.PI * 2)), c = Math.cos(a), s = Math.sin(a);
    const curve: Point = [r * c + slope * s, r * s - slope * c], l = Math.hypot(...curve);
    return { x: r * c, z: r * s, hollow: [curve[0] / l, curve[1] / l] as Point, plain: [c, s] as Point };
  };
  for (let f = 0; f < FLUTES; f++) {
    const p = Array.from({ length: STEPS + 1 }, (_, k) => at(f, (k / STEPS) * (1 - STEG))), next = at(f + 1, 0);
    p.forEach((v, k) => rim.push({ x: v.x, z: v.z, from: k < STEPS ? v.hollow : v.plain, to: k < STEPS - 1 ? p[k + 1].hollow : k < STEPS ? v.hollow : next.plain }));
    rim[rim.length - 2].to = at(f, 1 - STEG - 1e-6).hollow;
  }
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length];
    solid.quad(solid.add([a.x, -0.5, a.z], [a.from[0], 0, a.from[1]]), solid.add([a.x, 0.5, a.z], [a.from[0], 0, a.from[1]]),
      solid.add([b.x, 0.5, b.z], [a.to[0], 0, a.to[1]]), solid.add([b.x, -0.5, b.z], [a.to[0], 0, a.to[1]]));
  });
  for (const y of [-1, 1]) {
    const c = solid.add([0, y / 2, 0], [0, y, 0]), v = rim.map((r) => solid.add([r.x, y / 2, r.z], [0, y, 0]));
    v.forEach((a, i) => { const b = v[(i + 1) % v.length]; if (y > 0) solid.tri(c, b, a); else solid.tri(c, a, b); });
  }
}

const rings = {
  architrav: [[0, 0], [0, 0.17], [0.03, 0.17], [0.03, 0.39], [0.1, 0.39], [0.1, 0.5]],
  fries: [[0, 0], [0, 0.9], [0.05, 0.9], [0.05, 1]],
  gesims: [[0.02, 0], [0.02, 0.1], ...cyma(0.03, 0.12, 0.17, 0.29), [0.2, 0.3], [0.2, 0.42], [0.66, 0.46], [0.66, 0.8], [0.7, 0.82], ...cyma(0.72, 0.84, 0.88, 1.12), [0.92, 1.13], [0.92, 1.2]],
  attika: [[0.14, 0], [0.14, 0.2], ...cyma(0.13, 0.22, 0.01, 0.36), [0, 1.52], [0.05, 1.53], [0.05, 1.6], ...cyma(0.06, 1.62, 0.2, 1.8), [0.25, 1.81], [0.25, 2]],
  podest: [[0.16, 0], [0.16, 0.2], ...cyma(0.15, 0.22, 0.01, 0.36), [0, 1.6], [0.05, 1.61], [0.05, 1.68], ...cyma(0.06, 1.7, 0.2, 1.88), [0.25, 1.89], [0.25, 2.1]],
  hausbalken: [[0, 0], [0, 0.3], [0.03, 0.3], [0.03, 0.7], [0.1, 0.71], [0.1, 0.9]],
  hausgesims: [[0.02, 0], [0.02, 0.08], ...cyma(0.03, 0.09, 0.14, 0.2), [0.42, 0.23], [0.42, 0.4], ...cyma(0.44, 0.41, 0.55, 0.54), [0.57, 0.55], [0.57, 0.6]],
  abakus: [[0, 0], [0, 0.19], [0.015, 0.2], ...cyma(0.015, 0.21, 0.045, 0.255, 5), [0.05, 0.26], [0.05, 0.3]],
  platte: [[0, 0], [0, 1]],
  sockel: [[0.05, 0], [0.05, 0.17], ...cyma(0.048, 0.175, 0.005, 0.225, 5), [0, 0.24]],
  kaempfer: [[0, 0], [0.012, 0.004], [0.012, 0.03], ...cyma(0.015, 0.035, 0.07, 0.11, 6), [0.08, 0.115], [0.08, 0.2]],
  abdeckung: [[0.02, 0], [0.04, 0.012], [0.04, 0.055], [0.025, 0.07]],
} satisfies Record<string, Point[]>;
/** Kupferne Dachkante, nur an den Aussenseiten des Dachs */
const eaves: Point[] = [[0, 0], [0, 0.02], [0.035, 0.025], [0.035, 0.15], [0.06, 0.16], [0.07, 0.175], [0.06, 0.19], [0.03, 0.2]];

const lathes = {
  /** Attische Basis: Wulst, Kehle, schmaler Wulst. Passt unter eine Trommel von 1,73 m. */
  basis: [...bead(0.9, 0, 0.17, 0.1, 7), [0.925, 0.171], [0.925, 0.19], [0.895, 0.2], [0.88, 0.218], [0.885, 0.236], [0.905, 0.244], [0.905, 0.25], ...bead(0.885, 0.251, 0.312, 0.035, 4), [0.865, 0.314], [0.865, 0.33]],
  /** Dorischer Wulst mit drei Ringen, sitzt auf einem Hals von 1,47 m */
  echinus: [[0.755, 0], [0.755, 0.025], [0.742, 0.03], [0.742, 0.05], [0.77, 0.052], [0.77, 0.077], [0.757, 0.082], [0.757, 0.1], [0.785, 0.102], [0.785, 0.125],
    ...Array.from({ length: 5 }, (_, i) => { const t = (i + 1) / 5; return [0.79 + 0.165 * Math.pow(t, 0.85), 0.13 + 0.2 * t] as Point; }), [0.962, 0.345], [0.958, 0.362], [0.935, 0.38]],
} satisfies Record<string, Point[]>;

/** Schalterklingel, 7 cm hoch */
const bell: Point[] = [[0.05, 0], [0.05, 0.008], [0.043, 0.012], [0.042, 0.022], [0.037, 0.038], [0.026, 0.05], [0.01, 0.056], [0.006, 0.057], [0.006, 0.064], [0.009, 0.066], [0.007, 0.07]];

/** Serifenlose Buchstaben, 72 cm hoch */
const LETTERS: Record<'k' | 'a' | 's' | 'e', { outline: Point[]; holes?: Point[][] }> = {
  k: { outline: [[-0.25, -0.36], [-0.1, -0.36], [-0.1, -0.1], [-0.03, -0.01], [0.1, -0.36], [0.28, -0.36], [0.0935, 0.142], [0.27, 0.36], [0.08, 0.36], [-0.1, 0.1], [-0.1, 0.36], [-0.25, 0.36]] },
  a: { outline: [[-0.3, -0.36], [-0.135, -0.36], [-0.09, -0.21], [0.09, -0.21], [0.135, -0.36], [0.3, -0.36], [0.085, 0.36], [-0.085, 0.36]], holes: [[[-0.052, -0.085], [0.052, -0.085], [0, 0.13]]] },
  e: { outline: [[-0.22, -0.36], [0.24, -0.36], [0.24, -0.22], [-0.07, -0.22], [-0.07, -0.075], [0.18, -0.075], [0.18, 0.065], [-0.07, 0.065], [-0.07, 0.22], [0.24, 0.22], [0.24, 0.36], [-0.22, 0.36]] },
  s: { outline: snake() },
};
/** Zwei Boegen, die in der Mitte ineinander uebergehen, als Band mit 15 cm Breite */
function snake(): Point[] {
  const N = 14, r = 0.142, wide = 0.076, stretch = 1.14, one: Point[] = [], two: Point[] = [];
  const add = (cy: number, a: number, turn: number) => { for (const [list, side] of [[one, 1], [two, -1]] as const) list.push([Math.cos(a) * (r + side * turn * wide) * stretch, cy + Math.sin(a) * (r + side * turn * wide)]); };
  for (let i = 0; i <= N; i++) add(r, ((28 + (242 * i) / N) * Math.PI) / 180, 1);
  for (let i = 1; i <= N; i++) add(-r, ((90 - (242 * i) / N) * Math.PI) / 180, -1);
  // Aussen herum und innen zurueck ergibt einen Umriss gegen den Uhrzeigersinn
  return [...one, ...two.reverse()];
}

/** `stein` und `metall` stehen in Metern, die anderen sind Einheitskoerper: Sandstein, Putz, Ziegel, rohes und gestrichenes Holz, bemaltes Eisen, Fensterglas und geschliffenes Glas */
export type Fabric = 'stein' | 'metall' | 'quader' | 'trommel' | 'putz' | 'ziegel' | 'holz' | 'lack' | 'anstrich' | 'glas' | 'kristall';
type Cube = 'wand' | 'pfeiler' | 'bohle' | 'tafel';
export type ShapeId = keyof typeof IRONWORK | keyof typeof rings | Cube | `buchstabe_${keyof typeof LETTERS}` | 'traufe' | 'falz' | 'klingel' | keyof typeof lathes | 'triglyph' | 'trommel' | 'keil' | 'pferd' | 'wagen' | 'viktoria';

const stone = (size: V3, fill: (s: Solid) => void, fabric: Fabric = 'stein') => ({ size, fabric, build: () => { const s = new Solid(); fill(s); return s.build(); } });

const cube = (fabric: Fabric) => stone([4, 1, 3], (s) => box(s, [0, 0, 0], [0.5, 0.5, 0.5]), fabric);

/** Alle Bauteile. `size` ist eine uebliche Groesse und dient den Tests. */
export const SHAPES = {
  ...IRONWORK,
  ...(Object.fromEntries(Object.entries(rings).map(([id, p]) => [id, stone([4, p[p.length - 1][1], 3], (s) => ring(s, p))])) as Record<keyof typeof rings, ReturnType<typeof stone>>),
  ...(Object.fromEntries(Object.entries(lathes).map(([id, p]) => [id, stone([1, 1, 1], (s) => turned(s, p, 28))])) as Record<keyof typeof lathes, ReturnType<typeof stone>>),
  triglyph: stone([1, 1, 1], triglyph),
  trommel: stone([1.73, 1.5, 1.73], drum, 'trommel'),
  keil: cube('quader'), wand: cube('putz'), pfeiler: cube('ziegel'), bohle: cube('holz'), tafel: cube('lack'),
  ...(Object.fromEntries(Object.entries(LETTERS).map(([id, l]) => [`buchstabe_${id}`, stone([1, 1, 1], (s) => cutout(s, l.outline, 0, 0.06, l.holes))])) as Record<`buchstabe_${keyof typeof LETTERS}`, ReturnType<typeof stone>>),
  traufe: stone([3, 0.2, 2], (s) => ring(s, eaves), 'metall'),
  falz: stone([0.02, 0.04, 2], (s) => box(s, [0, 0, 0], [0.5, 0.5, 0.5]), 'metall'),
  klingel: stone([1, 1, 1], (s) => turned(s, bell, 16), 'metall'),
  pferd: { size: [1, 1, 1] as V3, fabric: 'metall' as Fabric, build: horse },
  wagen: { size: [1, 1, 1] as V3, fabric: 'metall' as Fabric, build: chariot },
  viktoria: { size: [1, 1, 1] as V3, fabric: 'metall' as Fabric, build: victory },
} satisfies Record<ShapeId, { size: V3; fabric: Fabric; build(): THREE.BufferGeometry }>;

const cache = new Map<ShapeId, THREE.BufferGeometry>();
/** Jede Form entsteht einmal, danach teilen sich alle Netze ihre Ecken */
export function shapeGeometry(id: ShapeId) {
  let geo = cache.get(id);
  if (!geo) cache.set(id, (geo = SHAPES[id].build()));
  return geo;
}

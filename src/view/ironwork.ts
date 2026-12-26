import * as THREE from 'three';
import { FOOT, PALAST } from '../sim/buildings/kristallpalast';
import { box, cutout, facets, Solid, turned, type Point, type V3 } from './solid';

/**
 * Anstrich je Flaeche nach Owen Jones, 1851: Gelb auf Rundungen, Blau in Vertiefungen, Rot auf Unterseiten, Weiss auf Senkrechten
 * und als Linie dazwischen. `eigen` nimmt die Farbe des Blocks. Die Zahlen liest der Shader in `sandstone.ts`.
 */
export const COAT = { eigen: 0, weiss: 1, blau: 2, gelb: 3, rot: 4, blei: 5 } as const;
type Coat = (typeof COAT)[keyof typeof COAT];
const { eigen, weiss, blau, gelb, rot, blei } = COAT;

/** Koerper, der sich zu jeder Ecke merkt, wie sie gestrichen ist und wie weit es bis zum Rand der Flaeche ist: Dort zieht der Shader die weisse Linie */
class Painted extends Solid {
  private marks: number[] = [];
  coat: Coat = weiss;
  /** Abstand zur Mittellinie der Flaeche und ihre halbe Breite, ohne Angabe keine Linie */
  stripe: ((p: V3) => readonly [number, number]) | null = null;
  override add(p: V3, n: V3, o?: V3) { this.marks.push(this.coat, ...(this.stripe ? this.stripe(p) : [0, 0])); return super.add(p, n, o); }
  face(coat: Coat, ps: V3[], stripe: Painted['stripe'] = null) { this.coat = coat; this.stripe = stripe; this.flat(ps); this.stripe = null; }
  /** Rechnet den in Metern gebauten Koerper auf Einheitsmasse um. Der Block streckt ihn beim Zeichnen wieder auf seine Groesse. */
  fit(size: V3) {
    const geo = this.build(), p = geo.getAttribute('position'), n = geo.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) / size[0], p.getY(i) / size[1], p.getZ(i) / size[2]);
      const v = [n.getX(i) * size[0], n.getY(i) * size[1], n.getZ(i) * size[2]], l = Math.hypot(...v);
      n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l);
    }
    geo.setAttribute('aCoat', new THREE.Float32BufferAttribute(this.marks, 3));
    return geo;
  }
}

/** Stab in der Ebene von `a` nach `b`, `w` breit und `d` tief. Nach unten zeigende Schmalseiten sind rot. */
function stick(s: Painted, a: Point, b: Point, w: number, d: number, front: Coat, z = 0, edge: Coat = weiss) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-t[1], t[0]], h = w / 2;
  const at = (end: Point, k: number, side: number): V3 => [end[0] + n[0] * h * k, end[1] + n[1] * h * k, z + (side * d) / 2];
  const across = (p: V3): readonly [number, number] => [(p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1], h];
  s.face(front, [at(a, -1, 1), at(b, -1, 1), at(b, 1, 1), at(a, 1, 1)], across);
  s.face(front, [at(b, -1, -1), at(a, -1, -1), at(a, 1, -1), at(b, 1, -1)], across);
  s.face(n[1] > 0.95 ? edge : n[1] < -0.95 ? rot : edge, [at(a, 1, 1), at(b, 1, 1), at(b, 1, -1), at(a, 1, -1)]);
  s.face(n[1] > 0.95 ? rot : edge, [at(b, -1, 1), at(a, -1, 1), at(a, -1, -1), at(b, -1, -1)]);
  s.face(edge, [at(b, -1, 1), at(b, -1, -1), at(b, 1, -1), at(b, 1, 1)]);
  s.face(edge, [at(a, -1, -1), at(a, -1, 1), at(a, 1, 1), at(a, 1, -1)]);
}

/** Gedrehter Koerper, dessen Ringe je ihren Anstrich haben: [Radius, Hoehe, Anstrich des Rings darueber] */
function lathe(s: Painted, profile: readonly (readonly [number, number, Coat])[], steps: number) {
  const line = profile.map(([r, y]) => [r, y] as Point), face = facets(line), mid = (line[0][1] + line[line.length - 1][1]) / 2;
  const at = (i: number, k: number): V3 => { const a = ((k % steps) / steps) * Math.PI * 2; return [line[i][0] * Math.cos(a), line[i][1] - mid, line[i][0] * Math.sin(a)]; };
  face.forEach((f, i) => {
    s.coat = profile[i][2];
    for (let k = 0; k < steps; k++) {
      const v = ([[0, k], [1, k], [1, k + 1], [0, k + 1]] as const).map(([up, j]) => { const a = ((j % steps) / steps) * Math.PI * 2, n = f[up]; return s.add(at(i + up, j), [n[0] * Math.cos(a), n[1], n[0] * Math.sin(a)]); });
      s.quad(v[0], v[1], v[2], v[3]);
    }
  });
  s.coat = weiss;
  s.flat(Array.from({ length: steps }, (_, k) => at(0, k)));
  s.flat(Array.from({ length: steps }, (_, k) => at(line.length - 1, steps - k)));
}

/** Geschliffenes Glas: dieselben Ringe, aber jede Facette eben */
function facetted(s: Solid, profile: readonly Point[], steps: number) {
  const mid = (profile[0][1] + profile[profile.length - 1][1]) / 2;
  const at = (i: number, k: number): V3 => { const a = ((k % steps) / steps) * Math.PI * 2; return [profile[i][0] * Math.cos(a), profile[i][1] - mid, profile[i][0] * Math.sin(a)]; };
  for (let i = 1; i < profile.length; i++) for (let k = 0; k < steps; k++) s.flat([at(i - 1, k), at(i, k), at(i, k + 1), at(i - 1, k + 1)]);
  s.flat(Array.from({ length: steps }, (_, k) => at(0, k)));
  s.flat(Array.from({ length: steps }, (_, k) => at(profile.length - 1, steps - k)));
}

/** Leiste laengs x aus einem Querschnitt [z, y, Anstrich der Flaeche bis zur naechsten Ecke], gegen den Uhrzeigersinn von rechts gesehen */
function moulding(s: Painted, profile: readonly (readonly [number, number, Coat])[], half: number) {
  profile.forEach(([z, y, coat], i) => {
    const [z1, y1] = profile[(i + 1) % profile.length], h = Math.hypot(z1 - z, y1 - y) / 2, zm = (z + z1) / 2, ym = (y + y1) / 2;
    s.face(coat, [[half, y, z], [half, y1, z1], [-half, y1, z1], [-half, y, z]], h > 0.05 ? (p) => [((p[2] - zm) * (z1 - z) + (p[1] - ym) * (y1 - y)) / (2 * h), h] : null);
  });
  s.coat = weiss;
  const flat = profile.map(([z, y]) => new THREE.Vector2(z, y));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) for (const x of [half, -half]) {
    const [p, q, r] = [a, b, c].map((k): V3 => [x, profile[k][1], profile[k][0]]), area = (q[2] - p[2]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[2] - p[2]);
    // Von rechts gesehen laeuft z nach links
    s.flat(area * x < 0 ? [p, q, r] : [p, r, q]);
  }
}

const M = PALAST.module, PANEL = M / 3, DEEP = 3 * FOOT, R = PALAST.span, STEP = Math.PI / 6;

/** Gitterfeld eines Traegers, 8 Fuss lang: Ober- und Untergurt, Pfosten und gekreuzte Streben */
function trellis(s: Painted) {
  const a = PANEL / 2, b = DEEP / 2;
  stick(s, [-a, b - 0.055], [a, b - 0.055], 0.11, 0.2, blau);
  stick(s, [-a, 0.05 - b], [a, 0.05 - b], 0.1, 0.2, blau);
  stick(s, [0.045 - a, 0.1 - b], [0.045 - a, b - 0.11], 0.09, 0.15, gelb, 0, gelb);
  stick(s, [0.09 - a, 0.13 - b], [a, b - 0.14], 0.08, 0.07, blau);
  stick(s, [0.09 - a, b - 0.14], [a, 0.13 - b], 0.08, 0.05, weiss, 0, blau);
}

/** Saeulenschaft: vier gelbe Rundungen und vier blaue Kehlen, dazwischen weisse Stege */
function shaft(s: Painted) {
  const rim: { x: number; z: number; coat: Coat; u: number; half: number }[] = [], N = 3;
  for (let q = 0; q < 8; q++) for (let i = 0; i < N; i++) {
    const t = i / N, a = ((q + t) / 8) * Math.PI * 2, hollow = q % 2, r = 0.15 - (hollow ? 0.016 * Math.sin(t * Math.PI) : 0), half = 0.15 * Math.PI / 8;
    rim.push({ x: r * Math.cos(a), z: r * Math.sin(a), coat: hollow ? blau : gelb, u: (2 * t - 1) * half, half });
  }
  rim.forEach((p, i) => {
    const n = rim[(i + 1) % rim.length], end = p.u + (2 * p.half) / N;
    s.face(p.coat, [[p.x, -0.5, p.z], [p.x, 0.5, p.z], [n.x, 0.5, n.z], [n.x, -0.5, n.z]], ([x, , z]) => [Math.hypot(x - p.x, z - p.z) < 1e-6 ? p.u : end, p.half]);
  });
  s.coat = weiss;
  rim.forEach((p, i) => { const n = rim[(i + 1) % rim.length]; s.flat([[0, -0.5, 0], [p.x, -0.5, p.z], [n.x, -0.5, n.z]]); s.flat([[0, 0.5, 0], [n.x, 0.5, n.z], [p.x, 0.5, p.z]]); });
}

/** Zwoelftel des Bogenbinders, in der Mitte seiner Sehne. Seiten blau, Untersicht rot. */
function arch(s: Painted) {
  const low = R - 0.48, high = R - 0.02, down = R * Math.cos(STEP / 2), n = 5, at = (i: number, r: number, z: number): V3 => { const t = (i / n - 0.5) * STEP; return [r * Math.sin(t), r * Math.cos(t) - down, z]; };
  const across = (p: V3): readonly [number, number] => [Math.hypot(p[0], p[1] + down) - (low + high) / 2, (high - low) / 2];
  for (let i = 0; i < n; i++) {
    s.face(blau, [at(i, low, 0.1), at(i + 1, low, 0.1), at(i + 1, high, 0.1), at(i, high, 0.1)], across);
    s.face(blau, [at(i + 1, low, -0.1), at(i, low, -0.1), at(i, high, -0.1), at(i + 1, high, -0.1)], across);
    s.face(rot, [at(i + 1, low, 0.1), at(i, low, 0.1), at(i, low, -0.1), at(i + 1, low, -0.1)], (p) => [p[2], 0.1]);
    s.face(blei, [at(i, high, 0.1), at(i + 1, high, 0.1), at(i + 1, high, -0.1), at(i, high, -0.1)]);
  }
  s.face(weiss, [at(0, low, -0.1), at(0, low, 0.1), at(0, high, 0.1), at(0, high, -0.1)]);
  s.face(weiss, [at(n, low, 0.1), at(n, low, -0.1), at(n, high, -0.1), at(n, high, 0.1)]);
}

const FRONT = M - 0.32, TALL = 17 * FOOT - 0.05;
/** Aussenfeld von 24 Fuss: zwei hoelzerne Halbsaeulen teilen es in drei, darin leichte Boegen, oben ein Streifen Lueftungslamellen */
function facade(s: Painted) {
  const a = FRONT / 2, b = TALL / 2, vent = b - DEEP, bay = M / 3;
  stick(s, [-a, 0.07 - b], [a, 0.07 - b], 0.14, 0.14, blau);
  stick(s, [-a, b - 0.05], [a, b - 0.05], 0.1, 0.14, blau);
  stick(s, [-a, vent], [a, vent], 0.12, 0.13, blau);
  for (const k of [-1, 1]) { stick(s, [(k * bay) / 2, 0.14 - b], [(k * bay) / 2, vent - 0.06], 0.12, 0.16, gelb); stick(s, [k * (a - 0.04), 0.14 - b], [k * (a - 0.04), vent - 0.06], 0.08, 0.12, weiss); }
  for (let i = 0; i < 4; i++) slat(s, 0, vent + 0.16 + i * 0.18, 2 * a, 0.17, i % 2 ? blau : weiss);
  const r = bay / 2 - 0.11, foot = vent - 0.1 - r;
  for (const k of [-1, 0, 1]) for (let i = 0; i < 6; i++) {
    const p = (j: number): Point => [k * bay + Math.cos((j / 6) * Math.PI) * r, foot + Math.sin((j / 6) * Math.PI) * r];
    stick(s, p(i), p(i + 1), 0.07, 0.09, weiss, 0, blau);
  }
}

/** Schraeg gestellte Lamelle, `w` lang und `h` hoch */
function slat(s: Painted, x: number, y: number, w: number, h: number, coat: Coat) {
  const a = w / 2, d = 0.045, t = 0.008, at = (sx: number, up: number, out: number): V3 => [x + sx * a, y + (up * h) / 2, -up * d + out * t];
  const v = (sx: number, up: number, out: number) => at(sx, up, out);
  s.face(coat, [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)]);
  s.face(coat, [v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1)]);
  s.face(weiss, [v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1)]);
  s.face(rot, [v(1, -1, 1), v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1)]);
  s.face(weiss, [v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1)]);
  s.face(weiss, [v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1)]);
}

function louvre(s: Painted) {
  const a = M / 2, b = 0.61, n = 6;
  for (const k of [-1, 1]) stick(s, [-a, k * (b - 0.04)], [a, k * (b - 0.04)], 0.08, 0.12, blau);
  for (const k of [-1, -1 / 3, 1 / 3, 1]) { const x = k * (a - 0.04); stick(s, [x, 0.08 - b], [x, b - 0.08], 0.08, 0.13, gelb); }
  for (let i = 0; i < n; i++) slat(s, 0, 0.08 - b + ((i + 0.5) * (2 * b - 0.16)) / n, 2 * a - 0.1, ((2 * b - 0.16) / n) * 1.05, weiss);
}

/** Gesims mit Zinnenkranz, die Aussenseite zeigt nach vorn. Hoehe 0 ist die Oberkante des Traegers. */
function cornice(s: Painted) {
  moulding(s, [[0.06, -0.34, rot], [0.16, -0.34, weiss], [0.16, -0.2, blau], [0.3, -0.06, gelb], [0.34, -0.02, gelb], [0.34, 0.05, blei], [0.06, 0.1, weiss]], M / 2);
  const leaf: Point[] = [[-0.24, 0], [0.24, 0], [0.25, 0.14], [0.12, 0.3], [0, 0.52], [-0.12, 0.3], [-0.25, 0.14]];
  s.coat = weiss;
  for (let i = 0; i < 12; i++) cutout(s, leaf.map(([x, y]) => [x + ((i + 0.5) / 12 - 0.5) * M, y + 0.05] as Point), 0.17, 0.2);
}

/** Gelaender der Galerie: gusseisernes Gitter unter einem runden Handlauf aus Mahagoni */
function railing(s: Painted) {
  const a = M / 2, n = 9;
  s.coat = eigen;
  box(s, [0, 0.47, 0], [a, 0.03, 0.035]);
  stick(s, [-a, 0.4], [a, 0.4], 0.05, 0.04, blau);
  stick(s, [-a, -0.42], [a, -0.42], 0.06, 0.05, blau);
  for (let i = 0; i <= 3; i++) stick(s, [(i / 3 - 0.5) * (M - 0.08), -0.5], [(i / 3 - 0.5) * (M - 0.08), 0.44], 0.06, 0.06, gelb);
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) {
    const x = (i / n - 0.5) * M + 0.03, w = M / n - 0.06;
    stick(s, [x, -0.38 * k], [x + w, 0.37 * k], 0.03, k > 0 ? 0.03 : 0.022, weiss);
  }
}

/** Fahnenmast mit Wimpel. Der Wimpel hat die Farbe des Blocks und steht im Wind. */
function flag(s: Painted) {
  stick(s, [0, -2.4], [0, 2.3], 0.06, 0.06, weiss);
  s.coat = gelb;
  box(s, [0, 2.37, 0], [0.07, 0.07, 0.07]);
  const n = 7, long = 1.9, at = (i: number, up: number, side: number): V3 => { const t = i / n, x = 0.03 + t * long; return [x, 1.75 + up * (0.42 - 0.3 * t) - 0.12 * t, 0.13 * t * Math.sin(t * 7.5) + side * 0.008]; };
  for (let i = 0; i < n; i++) {
    s.face(eigen, [at(i, -1, 1), at(i + 1, -1, 1), at(i + 1, 1, 1), at(i, 1, 1)]);
    s.face(eigen, [at(i + 1, -1, -1), at(i, -1, -1), at(i, 1, -1), at(i + 1, 1, -1)]);
    s.face(eigen, [at(i, 1, 1), at(i + 1, 1, 1), at(i + 1, 1, -1), at(i, 1, -1)]);
    s.face(eigen, [at(i + 1, -1, 1), at(i, -1, 1), at(i, -1, -1), at(i + 1, -1, -1)]);
  }
  s.face(eigen, [at(0, -1, -1), at(0, -1, 1), at(0, 1, 1), at(0, 1, -1)]);
  s.face(eigen, [at(n, -1, 1), at(n, -1, -1), at(n, 1, -1), at(n, 1, 1)]);
}

/** Bleidach ueber den Seitengaengen mit Stehwuelsten */
function leads(s: Painted) {
  const slab = (x: number, y: number, z: number, a: number, b: number, c: number) => { s.coat = blei; box(s, [x, y, z], [a, b, c]); };
  slab(0, -0.02, 0, 3.75, 0.04, M / 2);
  for (let i = 0; i < 6; i++) slab(0, 0.04, ((i + 0.5) / 6 - 0.5) * M, 3.7, 0.02, 0.035);
}

const FAN = [R - 0.04, R - 0.6] as const;
/** Punkt auf dem Viertelbogen des rechten Giebelfelds, gegen die Mitte seines Koerpers */
const fan = (t: number, r: number): Point => [Math.cos(t) * r * FAN[0] - FAN[0] / 2, Math.sin(t) * r * FAN[1] - FAN[1] / 2];
/** Masswerk im Giebel: Speichen, drei Boegen und dazwischen kleine Rundboegen am Rand */
function tracery(s: Painted) {
  const quarter = Math.PI / 2, rays = 6;
  for (let i = 0; i <= rays; i++) { const t = (i / rays) * quarter * 0.985 + 0.008; stick(s, fan(t, 0.26), fan(t, 0.98), 0.13, 0.17, i % 2 ? gelb : blau); }
  for (const [r, w, coat] of [[0.26, 0.2, blau], [0.62, 0.16, blau], [0.985, 0.24, weiss]] as const) for (let i = 0; i < 12; i++) stick(s, fan((i / 12) * quarter, r), fan(((i + 1) / 12) * quarter, r), w, 0.2, coat);
  for (let i = 0; i < rays; i++) for (let k = 0; k < 5; k++) {
    const p = (j: number) => { const u = j / 5, t = ((i + 0.04 + 0.92 * u) / rays) * quarter; return fan(t, 0.8 + 0.14 * Math.sin(u * Math.PI)); };
    stick(s, p(k), p(k + 1), 0.07, 0.12, weiss, 0, blau);
  }
}
/** Die Scheibe dazu */
function fanlight(s: Solid) {
  const n = 14, hub: Point = [-FAN[0] / 2, -FAN[1] / 2], rim = Array.from({ length: n + 1 }, (_, i) => fan((i / n) * (Math.PI / 2), 0.98));
  cutout(s, [hub, ...rim], -0.03, 0.03);
}

const painted = (size: V3, fill: (s: Painted) => void) => ({ size, fabric: 'anstrich' as const, build: () => { const s = new Painted(); fill(s); return s.fit(size); } });
const clear = (size: V3, fabric: 'glas' | 'kristall', fill: (s: Solid) => void) => ({ size, fabric, build: () => { const s = new Painted(); fill(s); return s.fit(size); } });
const slab = (across: 0 | 1): V3 => (across ? [2, 0.2, 0.2] : [0.2, 2, 0.2]);

/** Bauteile des Kristallpalasts. Alle liegen laengs x, `size` ist die Groesse, in der sie gezeichnet sind. */
export const IRONWORK = {
  feld: painted([PANEL, DEEP, 0.2], trellis),
  saeule: painted([0.3, 1, 0.3], shaft),
  kapitell: painted([0.5, 0.42, 0.5], (s) => lathe(s, [[0.17, 0, gelb], [0.175, 0.06, weiss], [0.158, 0.09, blau], [0.18, 0.23, blau], [0.24, 0.32, weiss], [0.25, 0.35, gelb], [0.25, 0.4, weiss], [0.21, 0.42, weiss]], 12)),
  saeulenfuss: painted([0.5, 0.3, 0.5], (s) => lathe(s, [[0.25, 0, blau], [0.25, 0.08, weiss], [0.235, 0.1, gelb], [0.215, 0.15, blau], [0.18, 0.24, weiss], [0.155, 0.3, weiss]], 12)),
  bogen: painted([2 * R * Math.sin(STEP / 2), 0.6, 0.2], arch),
  pfosten: painted(slab(0), (s) => stick(s, [0, -1], [0, 1], 0.2, 0.2, blau)),
  leiste: painted(slab(1), (s) => stick(s, [-1, 0], [1, 0], 0.2, 0.2, blau)),
  fassade: painted([FRONT, TALL, 0.1], facade),
  jalousie: painted([M, 1.22, 0.1], louvre),
  kranz: painted([M, 1, 0.4], cornice),
  gelaender: painted([M, 1, 0.07], railing),
  fahne: painted([1, 4.8, 1], flag),
  bleidach: painted([7.5, 0.12, M], leads),
  masswerk: painted([FAN[0], FAN[1], 0.1], tracery),
  faecherglas: clear([FAN[0], FAN[1], 0.1], 'glas', fanlight),
  becken: { size: [7.3, 0.6, 7.3] as V3, fabric: 'stein' as const, build: () => { const s = new Solid(); turned(s, [[3.55, 0], [3.55, 0.1], [3.45, 0.14], [3.45, 0.42], [3.6, 0.48], [3.65, 0.54], [3.6, 0.6], [3.3, 0.6], [3.22, 0.5], [3.2, 0.3], [0.01, 0.3]], 40); return s.build(); } },
  wasser: clear([6.4, 0.04, 6.4], 'kristall', (s) => facetted(s, [[3.2, 0], [3.2, 0.04]], 40)),
  kristallschaft: clear([1, 1, 1], 'kristall', (s) => facetted(s, [[0.46, 0], [0.5, 0.05], [0.42, 0.1], [0.3, 0.2], [0.24, 0.42], [0.22, 0.62], [0.27, 0.78], [0.36, 0.86], [0.3, 0.92], [0.4, 1]], 14)),
  kristallschale: clear([1, 1, 1], 'kristall', (s) => facetted(s, [[0.14, 0], [0.24, 0.12], [0.4, 0.45], [0.48, 0.85], [0.5, 1], [0.46, 0.98], [0.3, 0.72], [0.02, 0.6]], 22)),
  kristallspitze: clear([1, 1, 1], 'kristall', (s) => facetted(s, [[0.42, 0], [0.5, 0.06], [0.34, 0.14], [0.2, 0.3], [0.26, 0.42], [0.16, 0.5], [0.11, 0.72], [0.17, 0.8], [0.08, 0.86], [0.015, 1]], 12)),
};

import * as THREE from 'three';
import type { Look } from './looks';
import { surfaceUniforms } from './photos';
import { hoop, rod } from './sculpt';
import { box, facets, Solid, turned, type Point, type V3 } from './solid';

/** Laterne und Bank fuer das Aussehen mit Aufnahmen. Standmasse wie in `site.props`: Schaft 0,09 m, Bank 1,8 mal 0,6 m. */

/** Schaft mit senkrechten Kanneluren */
function fluted(solid: Solid, y0: number, y1: number, r0: number, r1: number, flutes: number, deep: number) {
  const n = flutes * 4, ring = (y: number, r: number) => Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2, wave = Math.cos(a * flutes), slope = Math.sin(a * flutes) * flutes * deep / r, rr = r - deep * (0.5 + 0.5 * wave), l = Math.hypot(1, slope * 0.5);
    const nx = (Math.cos(a) + Math.sin(a) * slope * 0.5) / l, nz = (Math.sin(a) - Math.cos(a) * slope * 0.5) / l;
    return solid.add([Math.cos(a) * rr, y, Math.sin(a) * rr], [nx, 0, nz]);
  });
  const low = ring(y0, r0), high = ring(y1, r1);
  low.forEach((v, k) => { const m = (k + 1) % n; solid.quad(v, high[k], high[m], low[m]); });
}
const stacked = (solid: Solid, profile: readonly Point[], steps: number) => turned(solid, profile, steps, [0, (profile[0][1] + profile[profile.length - 1][1]) / 2, 0]);

/** Gusseiserner Kandelaber mit sechseckiger Laterne: Eisen, Scheiben und der Gluehkoerper darin */
export function lantern() {
  const post = new Solid(), glass = new Solid(), mantle = new Solid();
  // Achteckiger Sockel auf runder Platte, darueber Wulste
  stacked(post, [[0.24, 0], [0.24, 0.05], [0.225, 0.065], [0.215, 0.07], [0.215, 0.1]], 16);
  stacked(post, [[0.2, 0.1], [0.19, 0.14], [0.165, 0.17], [0.155, 0.2], [0.15, 0.62], [0.16, 0.64], [0.175, 0.66], [0.175, 0.7], [0.15, 0.73]], 8);
  stacked(post, [[0.13, 0.73], [0.135, 0.76], [0.12, 0.8], [0.095, 0.84], [0.09, 0.9], [0.105, 0.92], [0.105, 0.95], [0.085, 0.97]], 16);
  fluted(post, 0.97, 1.55, 0.082, 0.074, 12, 0.012);
  stacked(post, [[0.078, 1.55], [0.092, 1.57], [0.092, 1.6], [0.07, 1.63], [0.062, 1.66]], 16);
  fluted(post, 1.66, 3.02, 0.06, 0.043, 12, 0.007);
  stacked(post, [[0.045, 3.02], [0.062, 3.04], [0.066, 3.06], [0.05, 3.09], [0.045, 3.15], [0.06, 3.22], [0.085, 3.26], [0.09, 3.28], [0.05, 3.31], [0.04, 3.36], [0.11, 3.44], [0.13, 3.455], [0.13, 3.475]], 16);
  // Leiterstange mit Kugeln und Voluten als Stuetzen
  rod(post, [-0.36, 3.12, 0], [0.36, 3.12, 0], 0.014, 10);
  for (const s of [-1, 1]) {
    const ball = Array.from({ length: 6 }, (_, i) => { const a = (i / 5) * Math.PI; return [0.027 * Math.sin(a) + 0.001, 3.12 - 0.027 * Math.cos(a)] as Point; });
    turned(post, ball, 8, [s * 0.375, 3.12, 0]);
    const curl: V3[] = Array.from({ length: 12 }, (_, i) => { const t = i / 11, a = t * Math.PI * 2.1, r = 0.085 * (1 - 0.72 * t); return [s * (0.055 + 0.085 + r * -Math.cos(a)), 3.03 - r * Math.sin(a) + 0.02, 0]; });
    for (let i = 1; i < curl.length; i++) rod(post, curl[i - 1], curl[i], 0.0085, 6, 0.0085, false);
  }
  // Laternenkoerper: Rahmen aus sechs Holmen, unten schmal, oben breit
  const y0 = 3.475, y1 = 4.02, r0 = 0.125, r1 = 0.215, corner = (k: number, y: number, r: number): V3 => { const a = ((k + 0.5) / 6) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let k = 0; k < 6; k++) {
    rod(post, corner(k, y0, r0), corner(k, y1, r1), 0.0095, 6, 0.0095, false);
    rod(post, corner(k, y0 + 0.01, r0), corner(k + 1, y0 + 0.01, r0), 0.0095, 6, 0.0095, false);
    rod(post, corner(k, y1, r1), corner(k + 1, y1, r1), 0.0125, 6, 0.0125, false);
    const cross = 0.72, y = y0 + (y1 - y0) * cross, r = r0 + (r1 - r0) * cross;
    rod(post, corner(k, y, r), corner(k + 1, y, r), 0.005, 5, 0.005, false);
    glass.flat([corner(k + 1, y0, r0 * 0.99), corner(k, y0, r0 * 0.99), corner(k, y1, r1 * 0.99), corner(k + 1, y1, r1 * 0.99)]);
  }
  // Dach: ausgestelltes Blech, Entluefter und Knauf
  stacked(post, [[0.2, 4.02], [0.265, 4.035], [0.268, 4.05], [0.2, 4.085], [0.14, 4.15], [0.105, 4.21], [0.1, 4.23]], 6);
  stacked(post, [[0.075, 4.23], [0.075, 4.3], [0.115, 4.31], [0.11, 4.33], [0.06, 4.37], [0.025, 4.39], [0.02, 4.42], [0.034, 4.44], [0.034, 4.46], [0.016, 4.49], [0.006, 4.56]], 12);
  // Gluehstrumpf unter einem Schirm aus weissem Email
  stacked(mantle, [[0.012, 3.64], [0.036, 3.67], [0.045, 3.73], [0.04, 3.8], [0.02, 3.85], [0.012, 3.86]], 16);
  stacked(post, [[0.02, 3.86], [0.15, 3.965], [0.155, 3.97], [0.02, 3.985]], 16);
  rod(post, [0, 3.475, 0], [0, 3.65, 0], 0.012, 8);
  return { post: post.build(), glass: glass.build(), mantle: mantle.build() };
}

/** Leiste mit gerundeten Kanten laengs der x-Achse. Querschnitt `w` mal `h`, um `lean` gekippt. */
function slat(solid: Solid, at: V3, long: number, w: number, h: number, lean: number) {
  const r = Math.min(w, h) * 0.32, ring: Point[] = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) for (const t of [0, 0.5, 1]) {
    const a = (from + t) * Math.PI / 2;
    ring.push([sx * (w - r) + Math.cos(a) * r, sy * (h - r) + Math.sin(a) * r]);
  }
  const c = Math.cos(lean), s = Math.sin(lean), face = facets([...ring, ring[0]]), n = ring.length;
  const put = (x: number, k: number, nz: number, ny: number) => { const [z, y] = ring[k % n]; return solid.add([at[0] + x, at[1] + y * c - z * s, at[2] + z * c + y * s], [0, ny * c - nz * s, nz * c + ny * s]); };
  for (let k = 0; k < n; k++) {
    const [p, q] = face[k];
    const a = put(-long, k, p[0], p[1]), b = put(long, k, p[0], p[1]), d = put(long, k + 1, q[0], q[1]), e = put(-long, k + 1, q[0], q[1]);
    solid.quad(a, e, d, b);
  }
  for (const e of [-1, 1]) {
    const ids = ring.map(([z, y]) => solid.add([at[0] + e * long, at[1] + y * c - z * s, at[2] + z * c + y * s], [e, 0, 0]));
    for (let k = 1; k < n - 1; k++) if (e > 0) solid.tri(ids[0], ids[k + 1], ids[k]); else solid.tri(ids[0], ids[k], ids[k + 1]);
  }
}

/** Parkbank mit gerundeten Latten und geschwungenen Gusswangen, Lehne hinten */
export function parkBench() {
  const wood = new Solid(), iron = new Solid();
  // Sitz faellt nach hinten leicht ab, die Lehne schwingt zurueck
  for (let i = 0; i < 6; i++) { const t = i / 5, z = 0.24 - t * 0.46; slat(wood, [0, 0.452 - 0.035 * t + 0.012 * (1 - t) ** 4 * -1, z], 0.89, 0.036, 0.016, 0.06 + (i ? 0 : -0.25)); }
  for (let i = 0; i < 5; i++) { const t = i / 4; slat(wood, [0, 0.53 + t * 0.36, -0.275 - 0.09 * t - 0.03 * t * t], 0.89, 0.034, 0.015, Math.PI / 2 + 0.2 + 0.12 * t); }
  const line = (ps: V3[], r: number) => { for (let i = 1; i < ps.length; i++) rod(iron, ps[i - 1], ps[i], r, 7, r, false); };
  const curve = (a: V3, b: V3, c: V3, n = 8): V3[] => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), u = 1 - t; return [0, 1, 2].map((k) => u * u * a[k] + 2 * u * t * b[k] + t * t * c[k]) as unknown as V3; });
  for (const x of [-0.74, 0.74]) {
    line(curve([x, 0.03, 0.29], [x, 0.24, 0.13], [x, 0.425, 0.25]), 0.02);
    line(curve([x, 0.03, -0.36], [x, 0.2, -0.17], [x, 0.4, -0.24]), 0.02);
    line(curve([x, 0.4, -0.24], [x, 0.62, -0.29], [x, 0.94, -0.42], 11), 0.018);
    line([[x, 0.425, 0.26], [x, 0.4, 0], [x, 0.385, -0.26]], 0.018);
    line(curve([x, 0.27, 0.2], [x, 0.19, -0.02], [x, 0.27, -0.23]), 0.013);
    // Armlehne mit eingerolltem Ende
    line(curve([x, 0.67, -0.32], [x, 0.72, -0.02], [x, 0.655, 0.2]), 0.02);
    line(curve([x, 0.655, 0.2], [x, 0.6, 0.31], [x, 0.43, 0.24]), 0.016);
    hoop(iron, [x, 0.62, 0.2], [1, 0, 0], 0.032, 0.011, 12, 5);
    hoop(iron, [x, 0.55, -0.02], [1, 0, 0], 0.075, 0.009, 16, 5);
    hoop(iron, [x, 0.33, 0.01], [1, 0, 0], 0.045, 0.008, 12, 5);
    for (const z of [0.29, -0.36]) { box(iron, [x, 0.012, z], [0.045, 0.012, 0.055]); turned(iron, [[0.028, 0], [0.028, 0.012], [0.012, 0.02]], 10, [x, 0.034, z]); }
    // Schrauben auf den Latten
    for (let i = 0; i < 6; i++) { const t = i / 5; turned(iron, [[0.009, 0], [0.004, 0.006]], 6, [x, 0.471 - 0.035 * t, 0.24 - t * 0.46]); }
  }
  rod(iron, [-0.74, 0.24, -0.02], [0.74, 0.24, -0.02], 0.011, 8);
  return { wood: wood.build(), iron: iron.build() };
}

/** Lackiertes Gusseisen: leicht wellig, oben und in den Ecken stumpf vom Staub */
export function castIron(look: Look) {
  const mat = new THREE.MeshStandardMaterial({ color: look.colors.iron, roughness: 0.42, metalness: 0.25 });
  mat.defines = { ...mat.defines, CAST: '' };
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCast; varying float vTop;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCast = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vTop = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vCast; varying float vTop;
        float ch(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float cn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(ch(i), ch(i + vec3(1, 0, 0)), f.x), mix(ch(i + vec3(0, 1, 0)), ch(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(ch(i + vec3(0, 0, 1)), ch(i + vec3(1, 0, 1)), f.x), mix(ch(i + vec3(0, 1, 1)), ch(i + vec3(1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lumps = cn(vCast * 34.0), fleck = cn(vCast * 90.0) * 0.5 + lumps * 0.5;
        float dusty = clamp(0.42 * max(vTop, 0.0) + 0.5 * smoothstep(0.55, 0.0, vCast.y) * fleck + 0.1 * fleck, 0.0, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.88 + 0.24 * lumps), vec3(0.42, 0.37, 0.30), dusty * 0.5);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + (lumps - 0.5) * 0.24 + dusty * 0.6, 0.1, 1.0);');
  };
  return mat;
}

/** Bankholz aus der Aufnahme der Bretter, Maserung laengs der Latten */
export function benchWood(look: Look) {
  const mat = new THREE.MeshStandardMaterial({ color: look.colors.wood, roughness: 0.72 });
  mat.defines = { ...mat.defines, SLATS: '' };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, surfaceUniforms('bretter'));
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSlat; varying vec3 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlat = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMap; uniform vec4 uMean; varying vec3 vSlat; varying vec3 vOut;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Jede Latte liest einen eigenen Streifen
        float own = floor(vSlat.z * 11.0) * 0.37 + floor(vSlat.y * 11.0) * 0.61;
        vec2 grain = vec2(vSlat.y + vSlat.z + own, vSlat.x * 0.7 + own * 1.7) * uMean.w;
        vec3 ply = texture2D(uMap, grain).rgb * uMean.rgb;
        diffuseColor.rgb *= mix(vec3(dot(ply, vec3(0.333))), ply, 0.55) * (0.82 + 0.3 * fract(own * 7.7));
        // Hirnholz ist dunkler, die Sitzflaeche von vielen Gaesten blank
        diffuseColor.rgb *= 1.0 - 0.45 * step(0.9, abs(vOut.x));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness + 0.25 * (dot(ply, vec3(0.333)) - 1.0) - 0.16 * smoothstep(0.6, 0.0, abs(vSlat.x)) * max(vOut.y, 0.0), 0.3, 1.0);');
  };
  return mat;
}

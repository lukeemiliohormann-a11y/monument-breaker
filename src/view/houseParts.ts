import * as THREE from 'three';
import { hash } from './Blocks';
import { HOUSES, type House } from './cityPlan';
import { stoneNoise } from './stoneNoise';

/** Raster einer Fassade. `facade.ts` rechnet dieselben Formeln im Shader, sonst saessen die Rahmen neben den Fenstern. */
export function raster(h: House, width: number) {
  const ground = h.front === 'arkaden' ? 5.4 : h.front === 'glas' ? 0 : 4.6;
  const floors = Math.max(1, Math.floor((h.h - ground - 0.9) / h.floor)), rise = (h.h - ground - 0.9) / floors;
  const bays = Math.max(1, Math.floor((width - 1.4) / h.bay)), bay = (width - 1.4) / bays;
  return { ground, floors, rise, bays, bay, open: [bay * 0.27, rise * 0.31] as const, low: [bay * 0.33, ground * 0.36] as const };
}

/** Eine sichtbare Hauswand: Achse und Seite, dazu ihre Breite */
export interface Face { axis: 'x' | 'z'; side: 1 | -1; width: number }
/** Die Platzseite und jeder Giebel, vor dem kein Nachbar steht */
export function faces(h: House): Face[] {
  const list: Face[] = [{ axis: 'x', side: h.x > 0 ? -1 : 1, width: h.d }];
  for (const side of [-1, 1] as const) {
    const edge = h.z + (side * h.d) / 2, hidden = HOUSES.some((o) => o !== h && Math.abs(o.x - h.x) < (o.w + h.w) / 2 - 2 && Math.abs(o.z - (side * o.d) / 2 - edge) < 2.5);
    if (!hidden) list.push({ axis: 'z', side, width: h.w });
  }
  return list;
}

/** Sammelt achsparallele Kaesten und schraege Flaechen mit Farbe, Rauheit und Metall je Ecke */
class Pile {
  private pos: number[] = [];
  private nor: number[] = [];
  private tone: number[] = [];
  private stuff: number[] = [];
  private index: number[] = [];
  private c = new THREE.Color();

  plane(ps: readonly (readonly number[])[], color: THREE.Color, rough: number, metal = 0) {
    const [a, b, d] = ps, u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), first = this.pos.length / 3;
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    for (const p of ps) { this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.tone.push(color.r, color.g, color.b); this.stuff.push(rough, metal); }
    for (let i = 2; i < ps.length; i++) this.index.push(first, first + i - 1, first + i);
  }
  /** `hidden` nennt Seiten, die niemand sieht, etwa die zur Wand */
  box(x: number, y: number, z: number, a: number, b: number, c: number, color: THREE.Color, rough = 0.9, metal = 0, hidden = '') {
    const p = (i: number, j: number, k: number) => [x + i * a, y + j * b, z + k * c];
    const side = (name: string, ps: number[][], tone = color) => { if (!hidden.includes(name)) this.plane(ps, tone, rough, metal); };
    side('+z', [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)]);
    side('-z', [p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)]);
    side('+x', [p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)]);
    side('-x', [p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)]);
    side('+y', [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)]);
    // Von unten faellt kaum Licht auf Gesimse und Balkone
    side('-y', [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)], this.c.copy(color).multiplyScalar(0.55));
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.tone, 3));
    geo.setAttribute('aStuff', new THREE.Float32BufferAttribute(this.stuff, 2));
    geo.setIndex(this.index);
    return geo;
  }
}

/** Zeichnet auf einer Wand: `u` laeuft an ihr entlang, `out` steht vor ihr */
class Wall {
  constructor(private pile: Pile, private h: House, private f: Face) {}
  /** Kasten mit halben Massen, `out` ist seine Mitte vor der Wand */
  box(u: number, y: number, out: number, a: number, b: number, deep: number, color: THREE.Color, rough = 0.9, metal = 0, hidden = '') {
    const { h, f } = this, back = `${f.side > 0 ? '-' : '+'}${f.axis}${hidden}`;
    if (f.axis === 'x') this.pile.box(h.x + f.side * (h.w / 2 + out), y, h.z + u, deep, b, a, color, rough, metal, back);
    else this.pile.box(h.x + u, y, h.z + f.side * (h.d / 2 + out), a, b, deep, color, rough, metal, back);
  }
  /** Viereck aus Punkten [u, y, out], beide Seiten sichtbar */
  sheet(ps: readonly (readonly [number, number, number])[], color: THREE.Color, rough = 0.95) {
    const { h, f } = this, at = ps.map(([u, y, out]) => (f.axis === 'x' ? [h.x + f.side * (h.w / 2 + out), y, h.z + u] : [h.x + u, y, h.z + f.side * (h.d / 2 + out)]));
    this.pile.plane(at, color, rough);
    this.pile.plane([...at].reverse(), color, rough);
  }
}

const NEAR = 170;
/** Haeuser, die vom Platz aus gross zu sehen sind */
export const detailed = (h: House) => Math.abs(h.x) < 80 && h.z < NEAR;

/**
 * Alles, was an den Haeusern vor der Wand steht: Gewaende, Sohlbaenke, Gurtgesimse, Ecksteine, Portale, Balkone, Markisen, Gauben, Schornsteine.
 * Ein Netz fuer alle Haeuser. Die Fenster selbst rechnet weiter der Shader.
 */
export function houseParts(side: -1 | 0 | 1 = 0) {
  const pile = new Pile(), tone = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
  const iron = tone(0x23272a), steel = tone(0x8d9396), oak = tone(0x4a3527), pane = tone(0x101316), lead = tone(0x6d7274);
  HOUSES.forEach((h, i) => {
    if (h.name === 'Reichstag' || (side && (h.x > 0 ? 1 : -1) !== side)) return;
    const wall = tone(h.wall), trim = tone(h.wall, 1.12), dark = tone(h.wall, 0.8), near = detailed(h);
    if (near) for (const f of faces(h)) {
      const w = new Wall(pile, h, f), g = raster(h, f.width), half = f.width / 2, front = f.axis === 'x', at = (k: number) => -half + 0.7 + (k + 0.5) * g.bay;
      const middle = Math.floor(g.bays / 2);
      if (h.front === 'glas') {
        // Stahl und Glas: schlanke Pfosten, Deckenkanten und ein Vordach
        for (let k = 0; k <= g.bays; k++) w.box(-half + 0.7 + k * g.bay, h.h / 2, 0.09, 0.035, h.h / 2 - 0.4, 0.09, steel, 0.35, 0.8);
        for (let k = 0; k <= g.floors; k++) w.box(0, k * g.rise + 0.05, 0.07, half - 0.6, 0.12, 0.07, lead, 0.5, 0.4);
        if (front) w.box(0, 3.7, 1.2, 4.2, 0.1, 1.2, steel, 0.4, 0.7);
        continue;
      }
      // Sockel, Gurtgesims ueber dem Erdgeschoss, schmale Baender je Geschoss
      w.box(0, 0.42, 0.06, half + 0.06, 0.42, 0.06, dark, 0.85);
      w.box(0, g.ground - 0.2, 0.13, half + 0.13, 0.09, 0.13, trim);
      w.box(0, g.ground - 0.36, 0.07, half + 0.07, 0.07, 0.07, wall);
      w.box(0, h.h - 0.72, 0.08, half + 0.08, 0.06, 0.08, trim);
      if (h.floor > 4.2) for (let r = 1; r < g.floors; r++) w.box(0, g.ground + r * g.rise, 0.045, half + 0.045, 0.06, 0.045, trim);
      // Ecksteine im Wechsel lang und kurz
      for (const s of [-1, 1]) for (let y = 0.9, k = 0; y < h.h - 1.1; y += 0.62, k++) {
        if (Math.abs(y + 0.3 - g.ground + 0.2) < 0.5) continue;
        const long = k % 2 ? 0.3 : 0.21;
        w.box(s * (half - long + 0.05), y + 0.3, 0.025, long, 0.285, 0.025, wall);
      }
      const [a, b] = g.open;
      for (let r = 0; r < g.floors; r++) for (let k = 0; k < g.bays; k++) {
        const u = at(k), y = g.ground + (r + 0.5) * g.rise - 0.05, main = r === 0;
        w.box(u - a - 0.08, y, 0.045, 0.08, b + 0.16, 0.045, trim, 0.9, 0, '+y-y');
        w.box(u + a + 0.08, y, 0.045, 0.08, b + 0.16, 0.045, trim, 0.9, 0, '+y-y');
        w.box(u, y + b + 0.08, 0.05, a + 0.16, 0.08, 0.05, trim);
        w.box(u, y - b - 0.07, 0.11, a + 0.22, 0.05, 0.11, trim);
        // Das erste Obergeschoss traegt Verdachungen, abwechselnd gerade und als Giebel
        if (main) {
          w.box(u, y + b + 0.27, 0.14, a + 0.28, 0.05, 0.14, trim);
          if (h.floor < 4.4 && k % 2 === 0) {
            const top = y + b + 0.32, l = a + 0.28;
            w.sheet([[u - l, top, 0.2], [u + l, top, 0.2], [u, top + 0.42, 0.2]], wall);
            w.sheet([[u - l, top, 0.28], [u, top + 0.46, 0.28], [u, top + 0.46, 0], [u - l, top, 0]], trim);
            w.sheet([[u, top + 0.46, 0.28], [u + l, top, 0.28], [u + l, top, 0], [u, top + 0.46, 0]], trim);
          }
        }
        // Balkone aus Schmiedeeisen in der Mittelachse und an einzelnen Fenstern
        const balcony = front && r < g.floors - 1 && (h.front === 'arkaden' ? main && k % 3 === 1 : (k === middle && r < 2) || hash(i * 31 + k * 7 + r) > 0.93);
        if (balcony) {
          const floor = y - b - 0.12, l = a + 0.42, out = 0.95;
          w.box(u, floor, out / 2, l, 0.08, out / 2, trim);
          for (const s of [-1, 1]) w.box(u + s * (l - 0.2), floor - 0.28, 0.2, 0.09, 0.2, 0.2, trim);
          for (const y1 of [0.16, 0.98]) { w.box(u, floor + y1, out - 0.05, l - 0.03, 0.02, 0.02, iron, 0.5, 0.5); for (const s of [-1, 1]) w.box(u + s * (l - 0.05), floor + y1, out / 2, 0.02, 0.02, out / 2 - 0.05, iron, 0.5, 0.5); }
          const n = Math.round((2 * l) / 0.16);
          for (let q = 0; q <= n; q++) w.box(u - l + 0.05 + (q / n) * (2 * l - 0.1), floor + 0.57, out - 0.05, 0.009, 0.41, 0.009, iron, 0.5, 0.5, '+y-y');
          for (const s of [-1, 1]) for (let q = 1; q < 6; q++) w.box(u + s * (l - 0.05), floor + 0.57, (q / 6) * (out - 0.05), 0.009, 0.41, 0.009, iron, 0.5, 0.5, '+y-y');
        }
      }
      // Erdgeschoss: Portal in der Mitte, Markisen vor den Laeden
      const [c, d] = g.low, sill = g.ground / 2 - 0.55;
      for (let k = 0; k < g.bays; k++) {
        const u = at(k), door = k === middle;
        if (h.front === 'fenster') {
          for (const s of [-1, 1]) w.box(u + s * (c + 0.1), sill, 0.04, 0.1, d + 0.1, 0.04, trim);
          w.box(u, sill + d + 0.14, 0.06, c + 0.2, 0.14, 0.06, trim);
          w.box(u, sill + d + 0.16, 0.09, 0.13, 0.2, 0.09, trim);
        } else w.box(u, sill + d + 0.05, 0.08, 0.15, 0.24, 0.08, trim);
        if (!front) continue;
        if (door) {
          for (const s of [-1, 1]) { w.box(u + s * (c + 0.42), sill - 0.2, 0.2, 0.2, d + 0.25, 0.2, trim); w.box(u + s * (c + 0.42), sill + d + 0.1, 0.24, 0.26, 0.08, 0.24, trim); }
          w.box(u, sill + d + 0.32, 0.3, c + 0.78, 0.14, 0.3, trim);
          w.box(u, 1.25, 0.02, c, 1.25, 0.03, oak, 0.6);
          for (const s of [-1, 1]) for (const y of [0.55, 1.6]) w.box(u + s * c * 0.5, y, 0.06, c * 0.36, y > 1 ? 0.55 : 0.36, 0.015, y > 1 ? pane : tone(0x5b4230), y > 1 ? 0.12 : 0.6);
          w.box(u, 0.08, 0.6, c + 0.7, 0.08, 0.6, tone(0x9a9388));
          w.box(u, 0.22, 0.4, c + 0.5, 0.07, 0.4, tone(0x9a9388));
        } else if (h.front === 'arkaden' ? Math.abs(k - middle) > 1 && k % 4 !== 3 : hash(i * 13 + k) > 0.55) {
          const cloth = tone(h.name === 'Hotel Adlon' ? 0x5c1f27 : i % 2 ? 0x2f4438 : 0x4c4a45), top = sill + d * 0.62, low = top - 0.85, l = c + 0.08, out = 1.35;
          w.sheet([[u - l, low, out], [u + l, low, out], [u + l, top, 0.02], [u - l, top, 0.02]], cloth);
          w.sheet([[u - l, low - 0.22, out], [u + l, low - 0.22, out], [u + l, low, out], [u - l, low, out]], cloth.clone().multiplyScalar(0.85));
          for (const s of [-1, 1]) w.sheet([[u + s * l, low, out], [u + s * l, top, 0.02], [u + s * l, low, 0.02]], cloth.clone().multiplyScalar(0.8));
        }
      }
      // Regenrohre an den Hausecken
      for (const s of [-1, 1]) { w.box(s * (half - 0.75), h.h / 2 - 0.2, 0.09, 0.05, h.h / 2 - 0.4, 0.05, lead, 0.6, 0.4); w.box(s * (half - 0.75), h.h - 0.62, 0.12, 0.12, 0.14, 0.1, lead, 0.6, 0.4); }
    }
    roofs(pile, h, i, near, { wall, trim, iron, lead, pane });
  });
  return pile.build();
}

/** Was ueber der Traufe steht. Bei Mansarddaechern Gauben mit Fenster, sonst Gelaender und Technik. */
function roofs(pile: Pile, h: House, i: number, near: boolean, c: Record<'wall' | 'trim' | 'iron' | 'lead' | 'pane', THREE.Color>) {
  const top = h.h + (h.front === 'glas' ? 0.25 : 0.9) - 0.3, side = -Math.sign(h.x), g = raster(h, h.d), brick = new THREE.Color(0x6d5348), r = (k: number) => hash(i * 17 + k);
  if (h.roof === undefined) {
    if (!near) return;
    // Zurueckgesetztes Gelaender vor dem Staffelgeschoss, dahinter Fenster
    const x = h.x + side * (h.w / 2 - 0.5), n = Math.floor(h.d / 1.4);
    for (const y of [0.55, 1.05]) pile.box(x, top + y, h.z, 0.018, 0.018, h.d / 2 - 0.4, c.iron, 0.5, 0.5);
    for (let k = 0; k <= n; k++) pile.box(x, top + 0.52, h.z - h.d / 2 + 0.4 + (k / n) * (h.d - 0.8), 0.018, 0.52, 0.018, c.iron, 0.5, 0.5, '+y-y');
    for (let k = 0; k < g.bays; k++) {
      const z = h.z - h.d / 2 + 0.7 + (k + 0.5) * g.bay;
      if (Math.abs(z - h.z) > h.d / 2 - 3.6) continue;
      pile.box(h.x + side * (h.w / 2 - 2.47), top + 1.35, z, 0.04, 0.95, 0.85, c.pane, 0.1);
      for (const s of [-1, 0, 1]) pile.box(h.x + side * (h.w / 2 - 2.43), top + 1.35, z + s * 0.85, 0.05, 0.98, 0.05, c.trim);
    }
    for (let k = 0; k < 3; k++) pile.box(h.x + (r(k) - 0.5) * (h.w - 10), top + 3.6, h.z + (r(k + 5) - 0.5) * (h.d - 10), 0.35 + r(k + 9) * 0.5, 0.9, 0.35 + r(k + 3) * 0.7, k ? c.lead : brick, 0.8, k ? 0.3 : 0);
    return;
  }
  const slate = new THREE.Color(h.roof), count = Math.min(24, g.bays - 1);
  for (let k = 0; k < count; k++) {
    const z = h.z + (k - (count - 1) / 2) * g.bay, x = h.x + side * (h.w / 2 - 1.15), face = x + side * 0.62;
    pile.box(x, top + 1.25, z, 0.6, 0.95, 0.72, slate.clone().multiplyScalar(0.82), 0.7);
    pile.box(face, top + 1.2, z, 0.03, 0.72, 0.5, c.pane, 0.1);
    if (!near) continue;
    for (const s of [-1, 0, 1]) pile.box(face + side * 0.02, top + 1.2, z + s * 0.5, 0.045, 0.78, s ? 0.07 : 0.03, c.trim);
    for (const y of [0.46, 1.94]) pile.box(face + side * 0.03, top + y, z, 0.07, 0.06, 0.62, c.trim);
    // Kleiner Giebel ueber jeder Gaube
    const a = 0.84, y = top + 2.2, front = face + side * 0.14, back = x - side * 1.1;
    const tri = [[front, y, z - side * a], [front, y, z + side * a], [front, y + 0.5, z]];
    pile.plane(side > 0 ? [tri[1], tri[0], tri[2]] : [tri[1], tri[0], tri[2]], c.trim, 0.9);
    for (const s of [-1, 1]) {
      const slope = [[front, y, z + s * a], [back, y, z + s * a], [back, y + 0.52, z], [front, y + 0.52, z]];
      pile.plane(s * side > 0 ? slope : [...slope].reverse(), slate, 0.7);
      pile.plane(s * side > 0 ? [...slope].reverse() : slope, slate, 0.7);
    }
  }
  for (let k = 0; k < Math.max(2, Math.round(h.d / 14)); k++) {
    const z = h.z + ((k + 0.5) / Math.max(2, Math.round(h.d / 14)) - 0.5) * (h.d - 6), x = h.x + (r(k) - 0.5) * (h.w - 13);
    pile.box(x, top + 6, z, 0.42, 1.5, 0.95, brick, 0.95);
    pile.box(x, top + 7.55, z, 0.52, 0.07, 1.05, c.wall);
    for (const s of [-1, 0, 1]) pile.box(x, top + 7.85, z + s * 0.55, 0.11, 0.24, 0.11, new THREE.Color(0x7c4f3e), 0.9);
  }
}

/** Farbe, Rauheit und Metall je Ecke, dazu Schmutz in Schlieren und das Korn des Putzes */
export function houseMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  mat.defines = { ...mat.defines, HOUSEPARTS: '' };
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: stoneNoise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aStuff; varying vec2 vStuff; varying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStuff = aStuff; vSpot = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; uniform sampler3D uNoise; varying vec2 vStuff; varying vec3 vSpot;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float soot = texture(uNoise, vSpot * vec3(0.35, 0.05, 0.35)).a, patchy = texture(uNoise, vSpot * 0.4).a;
        diffuseColor.rgb *= (1.0 - 0.26 * smoothstep(0.45, 0.85, soot)) * (0.88 + 0.24 * patchy);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vStuff.x + 0.1 * (patchy - 0.5), 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vStuff.y;');
  };
  return mat;
}

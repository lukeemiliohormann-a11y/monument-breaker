import * as THREE from 'three';
import { FOOT, PALAST } from '../sim/buildings/kristallpalast';
import type { Site } from '../world/site';
import { BlockMesh, createBlockMaterial } from './blockMaterial';
import type { Look } from './looks';
import { veil } from './veil';

const M = PALAST.module;
/** Halbe Breite und Hoehe der drei Stufen in Fuss. Hoehen nach dem Plan von 1851, die Breiten sind geschaetzt. */
const TIERS = [[204, 23], [132, 43], [60, 63]] as const;

/** Zinnen und Wimpel, als ein Netz mit Farbe je Ecke */
class Trim {
  private pos: number[] = [];
  private tone: number[] = [];
  constructor(private color: THREE.Color) {}
  private tri(...p: number[]) { this.pos.push(...p); for (let i = 0; i < 3; i++) this.tone.push(this.color.r, this.color.g, this.color.b); }
  /** Zwoelf Zinnen auf einem Feld von 24 Fuss */
  crest(at: (t: number) => [number, number], y: number) {
    for (let i = 0; i < 12; i++) { const [a, c] = at(i / 12), [b, d] = at((i + 1) / 12); this.tri(a, y, c, b, y, d, (a + b) / 2, y + 0.52, (c + d) / 2); }
  }
  flag([x, z]: [number, number], y: number, tone: number) {
    const top = y + 4.7, keep = this.color;
    for (const [dx, dz] of [[0.035, 0], [0, 0.035]]) { this.tri(x - dx, y, z - dz, x + dx, y, z + dz, x + dx, top, z + dz); this.tri(x - dx, y, z - dz, x + dx, top, z + dz, x - dx, top, z - dz); }
    this.color = new THREE.Color(tone);
    // Alle Wimpel wehen in dieselbe Richtung
    this.tri(x, top, z, x, top - 0.85, z, x + 0.95, top - 0.42, z - 0.5);
    this.tri(x + 0.0, top - 0.02, z, x + 0.95, top - 0.42, z - 0.5, x + 1.7, top - 0.5, z - 0.75);
    this.color = keep;
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.tone, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

const f = (n: number) => n.toFixed(4);
/** Aussenwand aus Glas: Lamellen, Boegen und Sprossen gezeichnet, dahinter die helle Tiefe der Halle */
function facade(colors: Look['colors'], from: number) {
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: 1.1 }), paint = (hex: number) => ({ value: new THREE.Color(hex) });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWhite: paint(colors.weiss), uBlue: paint(colors.blau), uLead: paint(colors.blei), uFrom: { value: from } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying vec3 vSide;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSpot = (instanceMatrix * vec4(position, 1.0)).xyz; vSide = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot; varying vec3 vSide; uniform vec3 uWhite; uniform vec3 uBlue; uniform vec3 uLead; uniform float uFrom;
      float glossy; vec2 askew;
      float rnd(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      // Deckung einer Linie der halben Breite w im Abstand d, geglaettet und aus der Ferne ausgeduennt
      float mark(float d, float w) { float s = max(fwidth(d), 1e-4); return (1.0 - smoothstep(w - 0.5 * s, w + 0.5 * s, d)) * min(1.0, 2.0 * w / s); }`)
      .replace('#include <map_fragment>', `
        {
          bool roof = abs(vSide.y) > 0.5;
          float along = abs(vSide.z) > 0.5 ? abs(vSpot.x) - uFrom : vSpot.z, y = vSpot.y;
          float base = y < ${f(23 * FOOT)} ? 0.0 : y < ${f(43 * FOOT)} ? ${f(23 * FOOT)} : ${f(43 * FOOT)}, tall = base > 0.0 ? ${f(20 * FOOT)} : ${f(23 * FOOT)}, up = y - base;
          float third = along / ${f(M / 3)}, in3 = (fract(third) - 0.5) * ${f(M / 3)}, vent = tall - 1.83;
          // Hinter dem Glas: oben hell vom Dach, unten der Schatten der Galerien, dazu ferne Saeulen
          vec3 c = mix(vec3(0.20, 0.25, 0.26), vec3(0.42, 0.50, 0.52), smoothstep(0.0, tall, up));
          c *= 0.9 + 0.2 * rnd(vec2(floor(third * 1.5 + 0.4), base));
          vec2 lie = vec2(in3 / 0.254, up / 1.245);
          askew = vec2(rnd(floor(vec2(along / 0.254, lie.y))), rnd(floor(vec2(along / 0.254, lie.y)) + 7.0)) - 0.5;
          float sash = max(mark(abs(fract(along / 0.254) - 0.5) * -1.0 + 0.5, 0.043), mark(0.5 - abs(fract(lie.y) - 0.5), 0.008));
          c = mix(c, uWhite, sash);
          glossy = 1.0 - sash;
          // Rundbogen im oberen Teil jedes Drittels
          float r = ${f(M / 6 - 0.11)}, high = up - (vent - 0.1 - r), arch = high > 0.0 ? mark(abs(length(vec2(in3, high)) - r), 0.05) : 0.0;
          c = mix(c, uWhite, arch); glossy *= 1.0 - arch;
          // Unten Bretter ueber einem Sockel aus Lamellen
          if (base == 0.0 && up < vent) {
            c = uWhite * (1.0 - 0.45 * mark(0.5 - abs(fract(along / 0.23) - 0.5), 0.03)) * (0.93 + 0.1 * rnd(vec2(floor(along / 0.23), 3.0)));
            c = mix(c, uBlue, arch);
            glossy = 0.0;
          }
          if (up > vent || (base == 0.0 && up < 1.22)) {
            float slat = fract(up / 0.2);
            c = mix(uWhite, uWhite * 0.45, smoothstep(0.0, 0.9, slat) * (1.0 - smoothstep(0.25, 0.9, fwidth(up / 0.2)))); glossy = 0.0;
          }
          c = mix(c, uBlue, mark(abs(up - vent), 0.06)); 
          if (roof) {
            // First-und-Kehl-Dach: 8 Fuss breite Glasfalten zwischen Bleirinnen
            float fold = fract(vSpot.x / ${f(M / 3)});
            c = mix(vec3(0.48, 0.56, 0.58), uWhite, 0.35 * step(0.5, fold)); glossy = 0.6; askew = vec2((fold > 0.5 ? 1.0 : -1.0) * 6.0, 0.0);
            c = mix(c, uLead, mark(0.5 - abs(fold - 0.5), 0.05));
          }
          diffuseColor.rgb = c;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.6, 0.07, glossy);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.42 * glossy;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + 0.03 * glossy * vec3(askew, 0.0));');
  };
  mat.customProgramCacheKey = () => 'fluegel';
  return mat;
}

/** Die beiden Laengsfluegel des Kristallpalasts als Kulisse. Sie sind schon vom Querschiff getrennt und haben keine Statik. */
export class Wings {
  readonly group = new THREE.Group();
  private mats: THREE.Material[] = [];
  private meshes: BlockMesh[] = [];
  private shapes: THREE.BufferGeometry[] = [];

  constructor(site: Site, look: Look) { if (look.finished) this.dress(site, look); else this.plain(site); }

  private plain({ wings }: Site) {
    const { from, to } = wings!, bays = Math.floor((to - from) / M), m = new THREE.Matrix4();
    const mat = createBlockMaterial(), frame = new BlockMesh(4200, mat, false), body = new BlockMesh(40, mat, false);
    this.mats.push(mat);
    this.meshes.push(frame, body);
    frame.begin(); body.begin();
    const put = (to: BlockMesh, x: number, y: number, z: number, w: number, h: number, d: number, tone: number) => to.push(m.makeScale(w, h, d).setPosition(x, y, z), tone, 0, 0, 0);
    for (const s of [-1, 1]) {
      const long = bays * M, mid = s * (from + long / 2);
      TIERS.forEach(([half, high], i) => {
        const z = half * FOOT, h = high * FOOT, low = i ? TIERS[i - 1][1] * FOOT : 0;
        put(body, mid, h / 2, 0, long - 0.4, h - 0.2, 2 * z - 0.4, 0.87);
        for (const e of [-1, 1]) {
          put(frame, mid, h - 0.45, e * z, long, 0.9, 0.3, 0.7);
          for (let b = 0; b <= bays * 3; b++) put(frame, s * (from + (b * M) / 3), (low + h) / 2, e * z, b % 3 ? 0.12 : 0.32, h - low, b % 3 ? 0.16 : 0.32, 0.7);
          put(frame, s * (from + (e > 0 ? 0 : long)), h - 0.45, 0, 0.3, 0.9, 2 * z, 0.7);
          for (let c = 0; c <= Math.round((2 * z) / M) * 3; c++) put(frame, s * (from + (e > 0 ? 0 : long)), (low + h) / 2, -z + (c * M) / 3, c % 3 ? 0.16 : 0.32, h - low, c % 3 ? 0.12 : 0.32, 0.7);
        }
      });
    }
    frame.end(); body.end();
    this.group.add(frame.mesh, body.mesh);
  }

  /** Gestrichenes Fachwerk vor spiegelndem Glas. Boegen, Sprossen und Lamellen malt der Shader, davor stehen nur Saeulen und Traeger. */
  private dress({ wings }: Site, { colors }: Look) {
    const { from, to } = wings!, bays = Math.floor((to - from) / M), long = bays * M, m = new THREE.Matrix4();
    const tint = (hex: number) => new THREE.Color(hex), white = tint(colors.weiss), blue = tint(colors.blau), yellow = tint(colors.gelb), red = tint(colors.rot);
    const paint = veil(createBlockMaterial()), pane = veil(facade(colors, from)), frame = new BlockMesh(5200, paint, false), trim = new Trim(white);
    const hull = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), pane, 6);
    this.mats.push(paint, pane);
    this.meshes.push(frame);
    this.shapes.push(hull.geometry);
    frame.begin();
    const put = (x: number, y: number, z: number, w: number, h: number, d: number, tone: THREE.Color) => frame.push(m.makeScale(w, h, d).setPosition(x, y, z), tone, 0, 0, 0);
    let k = 0;
    for (const s of [-1, 1]) TIERS.forEach(([half, high], i) => {
      const z = half * FOOT, h = high * FOOT, low = i ? TIERS[i - 1][1] * FOOT : 0, mid = s * (from + long / 2);
      hull.setMatrixAt(k++, m.makeScale(long, h, 2 * z).setPosition(mid, h / 2, 0));
      /** Eine Wand von `a` aus: `at` rechnet Laenge und Abstand zur Flaeche in den Raum um */
      const wall = (n: number, at: (along: number, off: number) => [number, number], across: boolean) => {
        const size = (l: number, d: number) => (across ? [d, l] : [l, d]) as [number, number], bar = (along: number, off: number, y: number, l: number, tall: number, d: number, tone: THREE.Color) => { const [x, zz] = at(along, off), [w, dd] = size(l, d); put(x, y, zz, w, tall, dd, tone); };
        const full = n * M;
        bar(full / 2, 0.1, h - 0.45, full, 0.72, 0.16, blue);
        bar(full / 2, 0.14, h - 0.86, full, 0.1, 0.26, red);
        bar(full / 2, 0.2, h - 0.04, full, 0.14, 0.4, white);
        for (let b = 0; b <= n; b++) {
          bar(b * M, 0.08, (low + h) / 2, 0.3, h - low, 0.3, white);
          bar(b * M, 0.25, (low + h) / 2, 0.14, h - low, 0.06, yellow);
          if (b === n) break;
          for (const t of [1, 2]) bar((b + t / 3) * M, 0.05, (low + h - 0.9) / 2, 0.13, h - low - 0.9, 0.16, white);
          trim.crest((j) => at((b + j) * M, 0.36), h + 0.03);
          if (b % 2 === 0) trim.flag(at(b * M, 0.1), h, [colors.blau, colors.weiss, colors.rot, colors.gelb][(b / 2 + i) % 4]);
        }
      };
      for (const e of [-1, 1]) wall(bays, (along, off) => [s * (from + along), e * (z + off)], false);
      const n = Math.round((2 * z) / M);
      wall(n, (along, off) => [s * (from - off), (along / (n * M) - 0.5) * 2 * z], true);
    });
    frame.end();
    const geo = trim.build(), mat = veil(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    this.shapes.push(geo);
    this.mats.push(mat);
    hull.frustumCulled = false;
    this.hull = hull;
    this.group.add(hull, frame.mesh, new THREE.Mesh(geo, mat));
  }

  private hull: THREE.InstancedMesh | null = null;

  dispose() { this.hull?.dispose(); for (const list of [this.meshes, this.mats, this.shapes]) for (const x of list) x.dispose(); }
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from './solid';

/** Lack und Stoffe der Geraete. Bewusst weit weg von Orange, das bleibt Schwachstellen und Verkaufspunkten. */
export const PAINT = { green: 0x2f5a4a, deep: 0x20382f, cream: 0xded6c2, rubber: 0x1d1f21, dark: 0x2b2e31, steel: 0x8f969a, bright: 0xc4cacd, olive: 0x4a5239, war: 0x363c2b, red: 0x8e1f22, tape: 0x23211f, wire: 0x3b5f8f };

/** Fuegt Einzelteile zu einem Netz mit Farbe, Rauheit und Metall je Ecke, damit jedes Geraet nur einen Draw Call braucht */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();

  add(geo: THREE.BufferGeometry, hex: number, rough = 0.6, metal = 0, at?: THREE.Matrix4) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    if (at) g.applyMatrix4(at);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const n = g.getAttribute('position').count, c = new THREE.Color(hex), color = new Float32Array(n * 3), stuff = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { color.set([c.r, c.g, c.b], i * 3); stuff.set([rough, metal], i * 2); }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 2));
    this.parts.push(g);
    return this;
  }
  box(hex: number, at: V3, size: V3, round = 0.012, rough = 0.6, metal = 0, turn: V3 = [0, 0, 0]) {
    const r = Math.min(round, Math.min(...size) * 0.49);
    this.q.setFromEuler(new THREE.Euler(...turn));
    return this.add(r > 0 ? new RoundedBoxGeometry(...size, 2, r) : new THREE.BoxGeometry(...size), hex, rough, metal, this.m.compose(new THREE.Vector3(...at), this.q, new THREE.Vector3(1, 1, 1)));
  }
  /** Rundstab von `a` nach `b`, auf Wunsch verjuengt oder als offenes Rohr */
  rod(hex: number, a: V3, b: V3, r: number, r2 = r, rough = 0.6, metal = 0, steps = 16, open = false) {
    const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), l = way.length();
    this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().divideScalar(l));
    return this.add(new THREE.CylinderGeometry(r2, r, l, steps, 1, open), hex, rough, metal, this.m.compose(from.addScaledVector(way, 0.5), this.q, new THREE.Vector3(1, 1, 1)));
  }
  /** Gedrehtes Profil aus [Radius, Laenge] entlang -z, also in Blickrichtung */
  lathe(hex: number, profile: readonly (readonly [number, number])[], at: V3, rough = 0.6, metal = 0, steps = 28) {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), steps);
    this.q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    return this.add(g, hex, rough, metal, this.m.compose(new THREE.Vector3(...at), this.q, new THREE.Vector3(1, 1, 1)));
  }
  tube(hex: number, points: readonly V3[], r: number, rough = 0.6, metal = 0, steps = 28, around = 10) {
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, around), hex, rough, metal);
  }
  build() {
    const geo = mergeGeometries(this.parts);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return geo;
  }
}

/** Liest Farbe, Rauheit und Metall je Ecke. `worn` legt Kratzer und Staub darueber, unten am meisten. */
export function kitMaterial(dust = 0xb9ab95) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uGrime = { value: new THREE.Color(dust) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aStuff; varying vec2 vStuff; varying vec3 vPart; varying float vUp;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp = normal.y;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStuff = aStuff; vPart = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 uGrime; varying vec2 vStuff; varying vec3 vPart; varying float vUp;
        float kh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float kn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(kh(i), kh(i + vec3(1, 0, 0)), f.x), mix(kh(i + vec3(0, 1, 0)), kh(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(kh(i + vec3(0, 0, 1)), kh(i + vec3(1, 0, 1)), f.x), mix(kh(i + vec3(0, 1, 1)), kh(i + vec3(1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rubs = kn(vPart * vec3(38.0, 9.0, 38.0)) * 0.6 + kn(vPart * 90.0) * 0.4;
        // Staub sammelt sich oben und in Bodennaehe, fein gesprenkelt statt in Flecken
        float speck = kn(vPart * 46.0) * 0.5 + kn(vPart * 130.0) * 0.5;
        float grime = clamp((0.1 + 0.34 * max(vUp, 0.0)) * (0.35 + 1.3 * speck) + 0.25 * smoothstep(0.72, 0.9, speck), 0.0, 0.7);
        diffuseColor.rgb *= 0.93 + 0.14 * rubs;
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrime, grime * 0.55);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vStuff.x + (rubs - 0.5) * 0.25 + grime * 0.4, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vStuff.y * (1.0 - grime * 0.7);');
  };
  return mat;
}

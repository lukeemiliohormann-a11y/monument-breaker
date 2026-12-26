import * as THREE from 'three';
import { ORANGE } from './palette';

/**
 * Ein Material fuer alle Quader. Fugen, Korn und Risse rechnet der Shader aus der Lage auf dem Block,
 * deshalb braucht es keine Texturen und nur einen Draw Call je Netz.
 */
export function createBlockMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uOrange = { value: new THREE.Color(ORANGE) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aMark;
        varying vec3 vBlock; varying vec3 vHalf; varying vec3 vFace; varying vec4 vMark;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vBlock = position * size; vHalf = size * 0.5; vFace = normal; vMark = aMark;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uOrange;
        varying vec3 vBlock; varying vec3 vHalf; varying vec3 vFace; varying vec4 vMark;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n)); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }
        float seam(vec2 p) {
          vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y); float d = length(g + h22(i + g) - f);
            if (d < a) { b = a; a = d; } else if (d < b) b = d;
          }
          return b - a;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vFace);
        vec2 uv2 = an.x > 0.5 ? vBlock.zy : an.y > 0.5 ? vBlock.xz : vBlock.xy;
        vec2 hs = an.x > 0.5 ? vHalf.zy : an.y > 0.5 ? vHalf.xz : vHalf.xy;
        vec2 toEdge = hs - abs(uv2);
        float edge = min(toEdge.x, toEdge.y);
        float px = max(fwidth(edge), 0.0005);
        diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.004, 0.012 + px, edge));
        diffuseColor.rgb *= 1.0 + 0.10 * (1.0 - smoothstep(0.012, 0.03 + px, edge)) * step(0.012, edge);
        vec2 sp = uv2 + vMark.z * 17.0;
        diffuseColor.rgb *= 0.93 + 0.10 * vnoise(sp * 9.0) + 0.05 * vnoise(sp * 47.0);
        // Statikblick: tragende Teile orange, dazu immer das Dreieck als Zeichen
        if (vMark.w > 0.01) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uOrange, vMark.w * 0.13);
          vec2 t = uv2 / min(0.16, 0.6 * min(hs.x, hs.y));
          float tri = max(abs(t.x) * 1.732 + t.y, -t.y * 2.0) - 1.0;
          float line = (1.0 - smoothstep(0.1, 0.1 + fwidth(tri) * 1.5, abs(tri + 0.1))) * step(an.y, 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, uOrange * 1.15, line * min(1.0, 0.3 + vMark.w * 1.2));
        }
        float wound = vMark.x;
        if (wound > 0.01) {
          vec2 w = sp * 3.4 + 0.35 * vec2(vnoise(sp * 11.0), vnoise(sp * 11.0 + 7.0));
          float open = smoothstep(0.0, 0.18, wound * 1.25 - vnoise(sp * 2.3 + 3.0) * 0.85);
          float width = 0.02 + 0.075 * wound;
          float crack = (1.0 - smoothstep(width * 0.45, width + px * 3.0, seam(w))) * open;
          float fine = (1.0 - smoothstep(0.02, 0.05 + px * 6.0, seam(w * 2.7))) * open * step(0.45, wound) * 0.5;
          vec3 inside = mix(vec3(0.03), uOrange * 1.6, vMark.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, inside, clamp(max(crack, fine), 0.0, 1.0));
        }`);
  };
  return mat;
}

/** Trommel mit 20 Kannelueren, Durchmesser und Hoehe 1 */
export function columnGeometry() {
  const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 80, 1);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const k = 1 - 0.07 * Math.abs(Math.sin(Math.atan2(z, x) * 10));
    p.setXYZ(i, x * k, p.getY(i), z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

const STRAIGHT = [1, 1] as const, WHOLE: readonly (readonly number[])[] = [[-1e3, -1e3, -1e3], [1e3, 1e3, 1e3]];

/** InstancedMesh aus Einheitskoerpern mit Risswert, Alarm und Zufallszahl je Block */
export class BlockMesh {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private mark: THREE.InstancedBufferAttribute;
  /** Bruch (0 heil, 1 abgebrochen, 2 ringsum), Verjuengung nach oben und offene Seiten; nur der Sandstein liest das */
  private shape: THREE.InstancedBufferAttribute;
  private color = new THREE.Color();
  private n = 0;
  private clip: THREE.InstancedBufferAttribute[] | null = null;
  private root: THREE.InstancedBufferAttribute | null = null;
  /** Lage im Bauwerk fuer den naechsten Block, siehe `rooted` */
  home: readonly number[] = [0, 0, 0];
  private changed = new Set<THREE.InstancedBufferAttribute>();
  private first: THREE.InstancedMesh | null = null;
  private casting = Infinity;
  constructor(capacity: number, material: THREE.Material, shadow = true, geo: THREE.BufferGeometry = new THREE.BoxGeometry(1, 1, 1)) {
    this.capacity = Math.max(1, capacity);
    this.mark = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4);
    geo.setAttribute('aMark', this.mark);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4);
    geo.setAttribute('aShape', this.shape);
    this.mesh = new THREE.InstancedMesh(geo, material, this.capacity);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, this.color);
    this.mesh.onBeforeShadow = () => { this.mesh.count = Math.min(this.casting, this.n); };
    this.mesh.onAfterShadow = () => { this.mesh.count = this.n; };
  }
  /** Was ab hier kommt, wirft nur Schatten, solange insgesamt hoechstens `few` Bloecke es tun */
  shadeless(few: number) { this.casting = Math.max(this.n, few); }
  /** Schreibt nur, was sich geaendert hat: Ein stehendes Bauwerk laedt sonst jedes Bild alles neu zur Grafikkarte */
  private put(a: THREE.InstancedBufferAttribute, values: ArrayLike<number>) {
    const to = a.array, from = this.n * a.itemSize;
    let same = true;
    for (let i = 0; i < a.itemSize; i++) {
      const v = Math.fround(values[i]);
      if (to[from + i] !== v) { to[from + i] = v; same = false; }
    }
    if (!same) this.changed.add(a);
  }
  /** Zeichnet dieselben Bloecke vorab nur in die Tiefe */
  ahead(material: THREE.Material) {
    const first = new THREE.InstancedMesh(this.mesh.geometry, material, 0);
    first.instanceMatrix = this.mesh.instanceMatrix;
    first.frustumCulled = false;
    first.renderOrder = -1;
    this.mesh.add(first);
    this.first = first;
  }
  /** Laesst Bruchstuecke nur einen Ausschnitt der Form zeigen, siehe CLIPPED im Sandstein */
  clippable() {
    const make = (name: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3); this.mesh.geometry.setAttribute(name, a); return a; };
    this.clip = [make('aLow'), make('aHigh')];
  }
  /** Gibt jedem Block seine Lage im Bauwerk mit, damit Ziegelverband und Flecken ueber die Fugen weiterlaufen */
  rooted() {
    this.root = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.mesh.geometry.setAttribute('aHome', this.root);
  }
  begin() { this.n = 0; this.casting = Infinity; }
  /** Wie viele Bloecke schon da sind, und ab hier weiterschreiben: Was davor liegt, bleibt wie im letzten Bild */
  get size() { return this.n; }
  resume(at: number) { this.n = at; }
  /** Haelt am Ende `spare` Plaetze frei */
  full(spare: number) { return this.n >= this.capacity - spare; }
  push(m: THREE.Matrix4, tone: number | THREE.Color, wound: number, alarm: number, seed: number, tint = 0, cut = 0, taper: readonly [number, number] = STRAIGHT, sides = 15, clip = WHOLE) {
    if (this.n >= this.capacity) return;
    const c = typeof tone === 'number' ? this.color.setScalar(tone * tone) : tone;
    this.put(this.mesh.instanceMatrix, m.elements);
    this.put(this.mesh.instanceColor!, [c.r, c.g, c.b]);
    this.put(this.mark, [wound, alarm, seed, tint]);
    this.put(this.shape, [cut, taper[0], taper[1], sides]);
    this.clip?.forEach((a, i) => this.put(a, clip[i]));
    if (this.root) this.put(this.root, this.home);
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    if (this.first) this.first.count = this.n;
    for (const a of this.changed) {
      if (a.updateRanges.length > 8) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); } else a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.changed.clear();
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

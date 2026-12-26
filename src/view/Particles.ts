import * as THREE from 'three';
import { splinter } from './boulder';
import type { Material, Vec3 } from '../sim/part';
import { debris, type Grit } from './Blocks';
import { BlockMesh, createBlockMaterial } from './blockMaterial';
import { DustFront, type FrontPuff } from './DustFront';
import type { Look } from './looks';
import { createSandstone, rock } from './sandstone';
import { stoneNoise } from './stoneNoise';

const SPLINTERS = 420, PUFFS = 460;

/** Beleuchteter Staub: Das Rauschen liefert mit einem Zugriff Dichte und Woelbung, die Sonne macht daraus Koerper */
const LIT_VERTEX = `
  attribute vec4 aPos; attribute vec3 aLook; attribute float aErode;
  varying vec2 vUv; varying vec3 vLook; varying float vDist; varying float vErode; varying float vHigh; varying vec3 vToSun; varying float vAgainst;
  uniform vec3 uSun; uniform vec2 uFog;
  void main() {
    vec4 c = viewMatrix * vec4(aPos.xyz, 1.0);
    vDist = -c.z;
    // Was die Kamera beruehrt, uebernimmt der Nebel. Solche Wolken zu zeichnen kostete am meisten.
    float room = smoothstep(0.3, 1.0, vDist / (0.45 * aPos.w + 0.6));
    // Weit hinten im Dunst ist eine Wolke vom Nebel nicht mehr zu unterscheiden
    room *= 1.0 - smoothstep(0.8, 1.05, (vDist - 0.5 * aPos.w) / uFog.y);
    // Gedreht wird nur das Muster, nicht das Licht
    vUv = position.xy * 2.0; vLook = vec3(aLook.x * room, aLook.yz); vErode = aErode;
    vec2 at = position.xy * aPos.w * step(0.01, vLook.x);
    vec3 up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
    vHigh = aPos.y + at.y * up.y;
    c.xy += at;
    vec3 sun = mat3(viewMatrix) * uSun;
    vToSun = sun; vAgainst = max(dot(normalize(c.xyz), sun), 0.0);
    gl_Position = projectionMatrix * c;
  }`;
const LIT_FRAGMENT = `
  precision highp sampler3D;
  uniform sampler3D uNoise; uniform vec3 uHaze; uniform vec3 uDust; uniform vec3 uShade; uniform vec2 uFog;
  varying vec2 vUv; varying vec3 vLook; varying float vDist; varying float vErode; varying float vHigh; varying vec3 vToSun; varying float vAgainst;
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float s = sin(vLook.y), k = cos(vLook.y);
    vec2 q = mat2(k, s, -s, k) * vUv;
    float bulge = sqrt(1.0 - r2);
    vec3 p = vec3(q * 0.17 + vLook.y * 0.37, vLook.y * 0.53 + bulge * 0.05);
    vec4 n = texture(uNoise, p) * 2.0 - 1.0;
    float body = (1.0 - sqrt(r2)) * 1.55 + n.a * 0.62 - vErode * 1.25;
    float a = smoothstep(0.02, 0.62, body) * (1.0 - smoothstep(0.55, 1.0, r2)) * vLook.x * smoothstep(-0.15, 0.9, vHigh);
    if (a < 0.006) discard;
    vec2 g = vec2(k * n.x - s * n.y, s * n.x + k * n.y);
    vec3 normal = normalize(vec3(vUv, bulge) - vec3(g, 0.0) * 0.85);
    float light = 0.5 + 0.5 * dot(normal, vToSun);
    vec3 c = mix(uShade, uDust, light * light * (0.72 + 0.4 * n.a)) * vLook.z;
    // Gegen die Sonne leuchten die duennen Raender
    c += uDust * pow(vAgainst, 6.0) * (1.0 - a) * 0.6;
    gl_FragColor = vec4(mix(c, uHaze, smoothstep(uFog.x, uFog.y, vDist)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

interface Splinter { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; size: THREE.Vector3; life: number; tone: number; floor: number; hue?: THREE.Color }
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; span: number; alpha: number; rot: number; shade: number }

/** Rein optische Splitter und Staub. Substanz steckt nur in den Haufen. */
export class Particles {
  readonly group = new THREE.Group();
  private splinters: Splinter[] = [];
  private puffs: Puff[] = [];
  private material: THREE.Material;
  private blocks: BlockMesh;
  private dust: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private aPos = new THREE.InstancedBufferAttribute(new Float32Array((PUFFS + DustFront.MAX) * 4), 4);
  private aLook = new THREE.InstancedBufferAttribute(new Float32Array((PUFFS + DustFront.MAX) * 3), 3);
  private aErode = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS + DustFront.MAX), 1);
  /** Nur im fertigen Aussehen */
  readonly front: DustFront | null;
  /** Farben der Splitter im Park, je Material */
  private grit: Record<Material, Grit[]> | null = null;
  private m = new THREE.Matrix4();
  private spin = new THREE.Quaternion();

  constructor(look: Look) {
    const park = look.finished && look.place !== 'platz';
    if (park) this.grit = debris(look);
    this.material = look.finished ? createSandstone(look, park ? 'schutt' : 'quader') : createBlockMaterial();
    this.blocks = new BlockMesh(SPLINTERS, this.material, false, look.finished ? (look.place === 'hyde' ? splinter() : rock()) : undefined);
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aLook', this.aLook);
    this.front = look.finished ? new DustFront() : null;
    if (look.finished) geo.setAttribute('aErode', this.aErode);
    const { colors } = look, dusty = new THREE.Color(colors.dust), sunlit = dusty.clone().multiply(new THREE.Color(colors.sun)).multiplyScalar(look.dustlight);
    this.dust = new THREE.Mesh(geo, look.finished ? new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: LIT_VERTEX, fragmentShader: LIT_FRAGMENT,
      uniforms: {
        uNoise: { value: stoneNoise() }, uSun: { value: new THREE.Vector3(...look.sun.dir).normalize() }, uFog: { value: new THREE.Vector2(...look.fog) }, uHaze: { value: new THREE.Color(colors.haze) },
        uDust: { value: sunlit }, uShade: { value: dusty.clone().multiply(new THREE.Color(colors.above)).multiplyScalar(0.36) },
      },
    }) : new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uHaze: { value: new THREE.Color(look.colors.haze) }, uDust: { value: new THREE.Color(look.colors.dust).multiplyScalar(look.dustlight) } },
      vertexShader: `
        attribute vec4 aPos; attribute vec3 aLook;
        varying vec2 vUv; varying vec3 vLook; varying float vDist;
        void main() {
          vUv = position.xy * 2.0; vLook = aLook;
          vec4 c = viewMatrix * vec4(aPos.xyz, 1.0);
          float s = sin(aLook.y), k = cos(aLook.y);
          c.xy += mat2(k, s, -s, k) * position.xy * aPos.w;
          vDist = -c.z;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec3 vLook; varying float vDist; uniform vec3 uHaze; uniform vec3 uDust;
        float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float r = length(vUv);
          vec2 q = vUv * 1.6 + vLook.y * 9.0;
          float cloud = n(q) * 0.6 + n(q * 2.3) * 0.3 + n(q * 5.1) * 0.1;
          float a = smoothstep(1.0, 0.15, r + (0.5 - cloud) * 0.7) * vLook.x * smoothstep(0.25, 1.4, vDist);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uDust * vLook.z * (0.86 + cloud * 0.22), uHaze, smoothstep(20.0, 160.0, vDist)), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.group.add(this.blocks.mesh, this.dust);
  }

  chips(pos: Vec3, normal: Vec3, count: number, speed: number, size: number, tone: number, floor = 0, hue?: THREE.Color, wood = false) {
    const grit = this.grit?.[wood ? 'holz' : 'stein'];
    for (let i = 0; i < count; i++) {
      if (this.splinters.length >= SPLINTERS) this.splinters.shift();
      const s = size * (0.4 + Math.random());
      this.splinters.push({
        p: new THREE.Vector3(pos[0] + rnd(0.04), pos[1] + rnd(0.04), pos[2] + rnd(0.04)),
        v: new THREE.Vector3(normal[0], normal[1] * 0.6 + 0.55, normal[2]).multiplyScalar(speed * (0.35 + Math.random() * 0.8))
          .add(new THREE.Vector3(rnd(speed * 0.5), rnd(speed * 0.35), rnd(speed * 0.5))),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(3), rnd(3), rnd(3))),
        w: new THREE.Vector3(rnd(14), rnd(14), rnd(14)),
        size: new THREE.Vector3(s, s * (0.35 + Math.random() * 0.5), s * (0.5 + Math.random() * 0.7)),
        life: 1.1 + Math.random() * 1.2, tone: tone * (0.85 + Math.random() * 0.3), floor, hue: hue ?? grit?.[Math.floor(Math.random() * grit.length)].color,
      });
    }
  }

  puff(pos: Vec3, count: number, spread: number, size: number, span: number, alpha: number, push: Vec3 = [0, 0.3, 0], shade = 0.62) {
    for (let i = 0; i < count; i++) {
      if (this.puffs.length >= PUFFS) this.puffs.shift();
      this.puffs.push({
        x: pos[0] + rnd(spread), y: Math.max(0.05, pos[1] + rnd(spread * 0.5)), z: pos[2] + rnd(spread),
        vx: push[0] + rnd(0.35 + spread * 0.5), vy: push[1] * (0.5 + Math.random()), vz: push[2] + rnd(0.35 + spread * 0.5),
        size: size * (0.6 + Math.random() * 0.7), grow: size * (0.8 + Math.random() * 0.8), life: 0, span: span * (0.6 + Math.random() * 0.7),
        alpha: alpha * (0.6 + Math.random() * 0.5), rot: Math.random() * 6.3, shade: shade * (0.92 + Math.random() * 0.16),
      });
    }
  }

  /** Staubwand: rollt vom Einschlag als Ring nach aussen */
  wall(pos: Vec3, half: readonly [number, number], strength: number) {
    if (this.front) { this.front.raise(pos, half, strength); return; }
    // Grosse Bauwerke bekommen groessere Wolken statt mehr davon
    const big = Math.max(1, Math.min(3.2, Math.max(...half) / 4.5));
    const n = Math.round(110 * strength);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(0.1), v = (4.2 + Math.random() * 3.6) * strength * Math.sqrt(big);
      const c = Math.cos(a), s = Math.sin(a), r = 0.55 + Math.random() * 0.5;
      this.puff([pos[0] + c * r * half[0], (0.3 + Math.random() * 0.9) * big, pos[2] + s * r * half[1]], 1, 0.25, 2.1 * big, 3.8 * Math.sqrt(big), 0.8, [c * v, 0.7, s * v], 0.6);
    }
    for (let i = 0; i < 46 * strength; i++) {
      this.puff([pos[0] + rnd(half[0] * 0.7), 0.9 * big, pos[2] + rnd(half[1] * 0.7)], 1, 0.4, 2.6 * big, 4.4 * Math.sqrt(big), 0.72, [0, 1.5 * big, 0], 0.56);
    }
  }

  /** Sicht im Staub: Nebelgrenzen und Dunstfarbe der Buehne gelten auch fuer die Wolken */
  fog(near: number, far: number, haze: THREE.Color) {
    const { uFog, uHaze } = this.dust.material.uniforms;
    uFog?.value.set(near, far);
    uHaze.value.copy(haze);
  }

  update(dt: number, eye?: THREE.Vector3) {
    const floorDrag = Math.exp(-dt * 7);
    this.blocks.begin();
    for (let i = this.splinters.length - 1; i >= 0; i--) {
      const s = this.splinters[i];
      s.life -= dt;
      if (s.life <= 0) { this.splinters.splice(i, 1); continue; }
      s.v.y -= 9.8 * dt;
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < s.floor + s.size.y / 2) {
        s.p.y = s.floor + s.size.y / 2;
        if (s.v.y < -0.5) { s.v.y *= -0.32; s.w.multiplyScalar(0.6); } else s.v.y = 0;
        s.v.x *= floorDrag; s.v.z *= floorDrag; s.w.multiplyScalar(floorDrag);
      }
      const w = s.w.length();
      if (w > 0.1) s.q.premultiply(this.spin.setFromAxisAngle(s.w.clone().divideScalar(w), w * dt));
      const k = Math.min(1, s.life * 4);
      this.blocks.push(this.m.compose(s.p, s.q, s.size.clone().multiplyScalar(k)), s.hue ?? s.tone, 0, 0, i * 0.013, 0, 2);
    }
    this.blocks.end();

    const drag = Math.exp(-dt * 1.7);
    let n = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.life += dt;
      if (p.life >= p.span) { this.puffs.splice(i, 1); continue; }
      p.vx *= drag; p.vz *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt * Math.exp(-p.life * 1.2);
      p.rot += dt * 0.12;
    }
    if (this.front && eye) { this.lit(this.front, dt, eye); return; }
    for (const p of this.puffs) {
      const k = p.life / p.span;
      this.aPos.setXYZW(n, p.x, p.y, p.z, p.size);
      this.aLook.setXYZ(n, p.alpha * Math.min(1, p.life * 14) * (1 - k) * (1 - k), p.rot, p.shade);
      n++;
    }
    this.dust.geometry.instanceCount = n;
    this.aPos.needsUpdate = this.aLook.needsUpdate = true;
  }

  /** Von hinten nach vorn, sonst schiene die Schattenseite einer fernen Wolke durch die nahe */
  private lit(front: DustFront, dt: number, eye: THREE.Vector3) {
    front.update(dt);
    const all: FrontPuff[] = front.puffs();
    for (const p of this.puffs) {
      const k = p.life / p.span;
      all.push({ x: p.x, y: p.y, z: p.z, size: p.size * 1.25, alpha: p.alpha * Math.min(1, p.life * 14) * (1 - k) * 1.1, erode: 0.12 + 0.75 * k, rot: p.rot, shade: 0.8 + 0.35 * p.shade });
    }
    const far = (p: FrontPuff) => (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
    const order = all.map((p) => ({ p, d: far(p) })).sort((a, b) => b.d - a.d);
    order.forEach(({ p }, i) => {
      this.aPos.setXYZW(i, p.x, p.y, p.z, p.size);
      this.aLook.setXYZ(i, Math.min(1, p.alpha), p.rot, p.shade);
      this.aErode.setX(i, p.erode);
    });
    this.dust.geometry.instanceCount = order.length;
    this.aPos.needsUpdate = this.aLook.needsUpdate = this.aErode.needsUpdate = true;
  }

  dispose() { this.blocks.dispose(); this.material.dispose(); this.dust.geometry.dispose(); this.dust.material.dispose(); }
}

import * as THREE from 'three';
import type { Vec3 } from '../sim/part';
import type { Look } from './looks';
import { stoneNoise } from './stoneNoise';

const MAX = 260;
const FIRE = 0, SPARK = 1, WAVE = 2;
interface Flame { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; life: number; span: number; kind: number; seed: number; heat: number }
const rnd = (k: number) => (Math.random() - 0.5) * 2 * k;

/** Feuerball, Funken und Druckwelle. Gluehendes strahlt, Erkaltetes deckt als Russ: beides in einem Durchgang mit vormultipliziertem Alpha. */
export class Flames {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  /** Leuchtet nur waehrend einer Sprengung. Unsichtbar kostet es nichts, beide Shaderfassungen waermt die Ansicht vor. */
  readonly light = new THREE.PointLight(0xffc48a, 0, 60, 1.7);
  private list: Flame[] = [];
  private glow = 0;
  private aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private aLife = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);

  constructor(look: Look) {
    const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aLife', this.aLife);
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uNoise: { value: stoneNoise() }, uSoot: { value: new THREE.Color(0x6b6259).lerp(new THREE.Color(look.colors.dust), 0.25).multiplyScalar(0.42) } },
      vertexShader: `
        attribute vec4 aPos; attribute vec4 aLife; varying vec2 vUv; varying vec4 vLife;
        void main() {
          vUv = position.xy * 2.0; vLife = aLife;
          vec4 c = viewMatrix * vec4(aPos.xyz, 1.0);
          float s = sin(aLife.z * 6.3), k = cos(aLife.z * 6.3);
          c.xy += (aLife.y < 0.5 ? mat2(k, s, -s, k) : mat2(1.0)) * position.xy * aPos.w;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `
        precision highp sampler3D; uniform sampler3D uNoise; uniform vec3 uSoot; varying vec2 vUv; varying vec4 vLife;
        // Schwarzer Strahler, grob: dunkelrot, orange, gelb, weiss
        vec3 heat(float t) { t = clamp(t, 0.0, 1.1); return vec3(1.0, 0.1 + 0.78 * t * t, 0.012 + 0.42 * t * t * t * t) * (4.6 * t * t * (0.35 + 0.65 * smoothstep(0.1, 0.6, t))); }
        void main() {
          float k = vLife.x, r = length(vUv); vec4 c;
          if (vLife.y > 1.5) {
            // Druckwelle: ein duenner heller Saum, der nach aussen laeuft und verblasst
            float rim = smoothstep(0.12, 0.0, abs(r - 0.86)) * (1.0 - k) * (1.0 - k);
            c = vec4(vec3(0.6, 0.57, 0.52) * rim * 0.3, rim * 0.1);
          } else if (vLife.y > 0.5) {
            float dot1 = smoothstep(1.0, 0.0, r);
            c = vec4(heat(1.05 - 0.75 * k) * dot1 * dot1 * 2.2, 0.0);
          } else {
            vec3 at = vec3(vUv * 0.16 + vLife.z * 3.1, vLife.z + k * 0.32);
            float n = texture(uNoise, at).a * 0.55 + texture(uNoise, at * 2.3 + 0.4).a * 0.3 + texture(uNoise, at * 5.1).a * 0.15;
            float body = smoothstep(1.0, 0.35, r + (0.5 - n) * 1.5 + k * 0.32);
            // Kontrast im Rauschen: helle Adern zwischen dunklem Russ
            float vein = smoothstep(0.3, 0.72, n);
            float t = (0.2 + 0.95 * vein) * (1.15 - r * 0.6) * (1.0 - smoothstep(0.02, 0.62, k)) * vLife.w;
            float a = body * (1.0 - smoothstep(0.45, 1.0, k));
            c = vec4((uSoot * (0.35 + 1.1 * n) + heat(t)) * a, a * 0.94);
          }
          if (c.a + c.r < 0.004) discard;
          gl_FragColor = c;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.light.visible = false;
  }

  private add(kind: number, x: number, y: number, z: number, v: Vec3, size: number, grow: number, span: number, heat = 1) {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push({ x, y, z, vx: v[0], vy: v[1], vz: v[2], size, grow, life: 0, span, kind, seed: Math.random(), heat });
  }

  explode([x, y, z]: Vec3, radius: number) {
    const r = radius * 0.62;
    this.add(WAVE, x, y, z, [0, 0, 0], radius * 0.4, radius * 26, 0.16);
    for (let i = 0; i < 16; i++) {
      const v: Vec3 = [rnd(r * 3.4), Math.random() * r * 3.2, rnd(r * 3.4)], s = r * (0.75 + Math.random() * 0.7);
      this.add(FIRE, x + rnd(r * 0.25), Math.max(0.1, y + rnd(r * 0.25)), z + rnd(r * 0.25), v, s, s * 3.6, 0.55 + Math.random() * 0.75, 0.85 + Math.random() * 0.4);
    }
    for (let i = 0; i < 34; i++) this.add(SPARK, x, y, z, [rnd(1) * 11, Math.random() * 10 - 1, rnd(1) * 11], 0.035 + Math.random() * 0.05, 0, 0.35 + Math.random() * 0.8);
    this.glow = Math.max(this.glow, radius);
    this.light.position.set(x, Math.max(0.6, y + 0.25), z);
  }
  /** Muendungsfeuer und Raketenschweif */
  jet([x, y, z]: Vec3, size: number, push: Vec3 = [0, 0, 0]) { this.add(FIRE, x, y, z, push, size, size * 5, 0.13 + Math.random() * 0.08, 1.3); }
  spark([x, y, z]: Vec3, count: number, speed: number) { for (let i = 0; i < count; i++) this.add(SPARK, x, y, z, [rnd(speed), rnd(speed) + speed * 0.4, rnd(speed)], 0.012 + Math.random() * 0.012, 0, 0.12 + Math.random() * 0.2); }

  update(dt: number, bright: boolean) {
    const drag = Math.exp(-dt * 4.5);
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      if ((f.life += dt) >= f.span) { this.list.splice(i, 1); continue; }
      if (f.kind === SPARK) { f.vy -= 9.8 * dt; if (f.y < 0.02 && f.vy < 0) f.vy *= -0.4; } else { f.vx *= drag; f.vy = f.vy * drag + 1.6 * dt; f.vz *= drag; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
      f.size += f.grow * dt * (f.kind === FIRE ? Math.exp(-f.life * 7) : 1);
    }
    // Aelteres zuerst, das Gluehende liegt obenauf
    for (const f of this.list) {
      this.aPos.setXYZW(n, f.x, f.y, f.z, f.size);
      this.aLife.setXYZW(n++, f.life / f.span, f.kind, f.seed, f.heat);
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) this.aPos.needsUpdate = this.aLife.needsUpdate = true;
    this.glow *= Math.exp(-dt * 13);
    if (this.glow < 0.02) this.glow = 0;
    this.light.visible = bright && this.glow > 0;
    this.light.intensity = this.glow * 52;
  }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

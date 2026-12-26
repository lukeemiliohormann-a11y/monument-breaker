import * as THREE from 'three';
import type { Site } from '../world/site';
import { hash } from './Blocks';
import { Grounds } from './Grounds';
import type { Look } from './looks';
import { plantBushes, plantPark, sowGrass, type Tuft } from './parkPlan';
import { linden, shrub } from './plants';
import { bush, tuft } from './street';

/** Park rund ums Kassenhaus: Wiese, Hecke, Wald und der Weg zum naechsten Bauwerk. Reine Kulisse. */
export class Park extends Grounds {
  constructor(site: Site, look: Look) {
    super(look);
    this.trees(site, plantPark(site));
    // Der Weg hinter dem Parktor bleibt beleuchtet
    this.furniture(site, [-1, 1].flatMap((s) => Array.from({ length: 4 }, (_, k) => [s * 3.4, -30 - k * 15] as const)));
    this.hedge(site);
    this.horizon();
    this.meadow(sowGrass(site));
    this.turf(site);
  }

  /** Ferner Waldrand als zwei gezackte Baender, damit zwischen den Staemmen nicht der leere Horizont steht */
  private horizon() {
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: this.look.colors.leaves, roughness: 1, side: THREE.DoubleSide }));
    if (this.look.photo) {
      // Mit Aufnahmen steht dort ein Ring aus Kronen, die Baender fuellen nur noch die Luecken dahinter
      mat.color.multiplyScalar(0.45);
      for (const k of [0, 1]) {
        const ring = Array.from({ length: 120 }, (_, i) => { const a = ((i + hash(i + k * 200)) / 120) * Math.PI * 2, r = 114 + 22 * hash(i * 3 + k); return { x: Math.sin(a) * r, z: Math.cos(a) * r, size: 1.25 + 0.7 * hash(i * 7 + k), yaw: hash(i) * 6.3, tint: 0.8 + 0.3 * hash(i * 5 + k) }; });
        this.plant(ring, linden(11 + k, true, true).leaves, this.foliage(), true);
      }
    }
    for (const [radius, high, k] of this.look.photo ? [[140, 7, 0]] : [[128, 8, 0], [175, 12, 1]]) {
      const n = 260, pos: number[] = [], nor: number[] = [], index: number[] = [];
      for (let i = 0; i <= n; i++) {
        const j = i % n, a = (i / n) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a), h = high * (0.72 + 0.2 * Math.sin(j * 0.83 + k) * Math.sin(j * 0.31) + 0.3 * hash(j + k * 500));
        pos.push(x * radius, 0, z * radius, x * radius, h, z * radius);
        nor.push(-x * 0.8, 0.6, -z * 0.8, -x * 0.5, 0.85, -z * 0.5);
        if (i < n) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
      }
      const geo = this.keep(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setIndex(index);
      this.group.add(new THREE.Mesh(geo, mat));
    }
  }

  private hedge(site: Site) {
    const all = plantBushes(site), mat = this.foliage(true);
    for (const k of [0, 1]) this.scatter(this.keep(this.look.photo ? shrub(1 + k) : bush(1 + k)), mat, all.filter((_, i) => i % 2 === k)).castShadow = true;
  }

  private scatter(geo: THREE.BufferGeometry, mat: THREE.Material, list: readonly Tuft[]) {
    const mesh = this.keep(new THREE.InstancedMesh(geo, mat, list.length)), m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(), tint = new THREE.Color();
    list.forEach((t, i) => {
      mesh.setMatrixAt(i, m.compose(at.set(t.x, 0, t.z), q.setFromAxisAngle(up, t.yaw), size.setScalar(t.size)));
      mesh.setColorAt(i, tint.setRGB(t.tint * (0.9 + hash(i) * 0.3), t.tint, t.tint * 0.9));
    });
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** Halme und Gaensebluemchen. Beide wiegen sich, aber nur an der Spitze. */
  private meadow(grass: readonly Tuft[]) {
    // Mit Aufnahmen stehen dort die Halme aus `turf.ts`
    if (!this.look.photo) {
      const { look, wind } = this, blade = this.keep(new THREE.MeshStandardMaterial({ color: look.colors.meadow, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
      blade.defines = { ...blade.defines, GRASS: '' };
      blade.onBeforeCompile = (s) => {
        s.uniforms.uWind = wind;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 root = instanceMatrix[3].xyz;
          transformed.xz += position.y * vec2(sin(uWind * 1.7 + root.x * 0.9 + root.z * 0.4), cos(uWind * 1.3 + root.z * 0.8)) * 0.22;`);
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
      };
      this.scatter(this.keep(tuft()), blade, grass);
    }

    const daisy = this.keep(new THREE.CircleGeometry(0.016, 6));
    daisy.rotateX(-Math.PI / 2);
    daisy.translate(0, 0.07, 0);
    const petals = this.keep(new THREE.MeshStandardMaterial({ color: 0xf1f0e6, roughness: 0.8, side: THREE.DoubleSide }));
    // Sie stehen in Gruppen beieinander
    const patches = grass.filter((_, i) => i % 260 === 7), flowers = patches.flatMap((p, k) => Array.from({ length: 16 }, (_, i) => {
      const a = i * 2.4 + k, d = 0.16 * Math.sqrt(i) * (0.7 + hash(k * 31 + i) * 0.6);
      return { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, size: 0.8 + hash(k + i * 3) * 0.6, yaw: 0, tint: 1 };
    })).filter((f) => grass.some((g) => Math.abs(g.x - f.x) < 0.25 && Math.abs(g.z - f.z) < 0.25));
    this.scatter(daisy, petals, flowers);
  }
}

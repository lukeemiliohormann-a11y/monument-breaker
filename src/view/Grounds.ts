import * as THREE from 'three';
import type { Site } from '../world/site';
import { hash } from './Blocks';
import type { Planted } from './cityPlan';
import type { Look } from './looks';
import { sheet, sheetTint, surfaceUniforms } from './photos';
import { linden } from './plants';
import { benchWood, castIron, lantern, parkBench } from './furniture';
import { bench, lamp, tree } from './street';
import { createTurf } from './turf';

/** Was jede Kulisse braucht: Baeume im Wind, Laternen, Baenke, Zaun. Hindernisse kommen weiter allein aus `site.props`. */
export abstract class Grounds {
  readonly group = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  protected wind = { value: 0 };
  private leaf: Partial<Record<'high' | 'low', THREE.MeshStandardMaterial>> = {};

  constructor(protected look: Look) {}

  protected keep<T extends { dispose(): void }>(x: T) { this.trash.push(x); return x; }

  /** Farbe fuer ein Netz, dessen Material schon eine Grundfarbe traegt */
  protected over(base: number, hex: number) {
    const a = new THREE.Color(hex), b = new THREE.Color(base);
    return new THREE.Color(a.r / b.r, a.g / b.g, a.b / b.b);
  }

  /** Laub, das sich im Wind regt und gegen die Sonne leuchtet. Bei Baeumen beginnt es ueber dem Stamm, bei Straeuchern (`low`) am Boden. */
  protected foliage(low = false) {
    const known = this.leaf[low ? 'low' : 'high'];
    if (known) return known;
    const { look, wind } = this, mat = this.keep(new THREE.MeshStandardMaterial({ color: look.colors.leaves, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    if (look.photo) {
      mat.map = sheet('zweige');
      mat.color.copy(sheetTint('zweige', look.colors.leaves));
      mat.roughness = 1;
      mat.envMapIntensity = 0.7;
      mat.alphaTest = 0.42;
      mat.alphaToCoverage = true;
    }
    mat.defines = { ...mat.defines, FOLIAGE: '', ...(low && { LOW: '' }), ...(look.photo && { PHOTO: '' }) };
    const sun = new THREE.Vector3(...look.sun.dir).normalize();
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWind: wind, uSun: { value: sun }, uGlow: { value: new THREE.Color(look.colors.sun) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind; varying vec3 vWorld; varying float vLeaf;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 root = instanceMatrix[3].xyz;
          #ifdef LOW
            vLeaf = smoothstep(0.1, 1.0, position.y);
          #else
            vLeaf = smoothstep(2.2, 3.4, position.y);
          #endif
          float gust = sin(uWind * 0.7 + root.x * 0.11 + root.z * 0.07) * 0.6 + 0.8;
          transformed += vLeaf * gust * vec3(sin(uWind * 1.9 + position.y * 1.7 + root.x), 0.4 * sin(uWind * 2.7 + position.x * 2.3 + root.z), cos(uWind * 1.6 + position.x * 1.9)) * 0.035;
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun; uniform vec3 uGlow; varying vec3 vWorld; varying float vLeaf;')
        // Kleine Stufen der Aufnahme mitteln die Luecken zwischen den Blaettern weg, ferne Kronen wuerden sonst durchsichtig
        .replace('#include <map_fragment>', `#include <map_fragment>
          #ifdef PHOTO
            vec2 step1 = dFdx(vMapUv * 1536.0), step2 = dFdy(vMapUv * 1536.0);
            diffuseColor.a *= 1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(step1, step1), dot(step2, step2))));
          #endif`)
        // Die weichen Normalen gelten fuer beide Blattseiten
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float against = pow(max(dot(normalize(vWorld - cameraPosition), uSun), 0.0), 3.0);
          totalEmissiveRadiance += diffuseColor.rgb * uGlow * vec3(1.1, 1.15, 0.55) * vLeaf * (0.10 + 0.9 * against);`);
    };
    return (this.leaf[low ? 'low' : 'high'] = mat);
  }

  protected bark() {
    if (this.rind) return this.rind;
    const mat = this.rind = this.keep(new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 0.95 }));
    mat.defines = { ...mat.defines, BARK: '' };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, surfaceUniforms('rinde'));
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBark; varying vec3 vRound;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vBark = position; vRound = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMap; uniform vec4 uMean; varying vec3 vBark; varying vec3 vRound;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 around = (abs(vRound.x) > abs(vRound.z) ? vBark.zy : vBark.xy) * uMean.w * vec2(1.6, 1.0);
          vec3 rind = textureGrad(uMap, around, dFdx(vBark.zy) * uMean.w, dFdy(vBark.zy) * uMean.w).rgb * uMean.rgb;
          diffuseColor.rgb *= mix(vec3(dot(rind, vec3(0.333))), rind, 0.6) * mix(0.55, 1.0, smoothstep(0.0, 0.5, vBark.y));`);
    };
    return mat;
  }
  private rind: THREE.MeshStandardMaterial | null = null;
  private lawns: ((x: number, z: number, dx: number, dz: number) => void)[] = [];
  private ahead = new THREE.Vector3();

  protected stand(list: readonly Planted[], seed: number, far: boolean, sparse = false) {
    if (!list.length) return;
    if (this.look.photo) {
      const { wood, leaves } = linden(seed, far, sparse), crown = this.plant(list, leaves, this.foliage(), far);
      crown.renderOrder = 1;
      this.plant(list, wood, this.bark(), far);
      return;
    }
    this.plant(list, tree(seed, far, sparse), this.foliage(), far);
  }
  protected plant(list: readonly Planted[], geo: THREE.BufferGeometry, mat: THREE.Material, far: boolean) {
    const m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(), tint = new THREE.Color();
    const mesh = new THREE.InstancedMesh(this.keep(geo), mat, list.length);
    this.keep(mesh);
    list.forEach((t, i) => {
      mesh.setMatrixAt(i, m.compose(at.set(t.x, 0, t.z), q.setFromAxisAngle(up, t.yaw), size.setScalar(t.size)));
      mesh.setColorAt(i, tint.setRGB(t.tint * (0.92 + hash(i) * 0.22), t.tint, t.tint * 0.92));
    });
    mesh.castShadow = !far;
    mesh.receiveShadow = !far;
    this.group.add(mesh);
    return mesh;
  }

  /** `away` sagt, wer weit genug weg steht, um mit wenigen Zweigen auszukommen */
  protected trees(site: Site, wood: readonly Planted[], away: (t: { x: number; z: number }) => boolean = (t) => Math.hypot(t.x, t.z) > 75) {
    const near = site.props.filter((p) => p.kind === 'baum').map(({ pos: [x, , z] }) => ({ x, z, size: 0.98 + hash(x + z) * 0.16, yaw: hash(x * 3 + z) * 6.3, tint: 0.9 + hash(z) * 0.2 }));
    for (const k of [0, 1]) {
      this.stand(near.filter((_, i) => i % 2 === k), 1 + k, false);
      for (const sparse of [false, true]) this.stand(wood.filter((t, i) => i % 2 === k && away(t) === sparse), 5 + k, true, sparse);
    }
  }

  /** `more` sind Laternen ausserhalb des Zauns */
  protected furniture(site: Site, more: readonly (readonly [number, number])[] = []) {
    const { colors } = this.look, iron = this.keep(new THREE.MeshStandardMaterial({ color: colors.iron, roughness: 0.55, metalness: 0.35 }));
    const cast = this.look.photo ? this.keep(castIron(this.look)) : null, wood = this.keep(this.look.photo ? benchWood(this.look) : new THREE.MeshStandardMaterial({ color: colors.wood, roughness: 0.8 }));
    const glow = this.keep(new THREE.MeshStandardMaterial({ color: 0x3a3732, emissive: colors.lamp, emissiveIntensity: 1.5, roughness: 0.3 }));
    const m = new THREE.Matrix4(), turn = new THREE.Matrix4();
    const place = (geo: THREE.BufferGeometry, mat: THREE.Material, where: THREE.Matrix4[], shadow = true) => {
      const mesh = this.keep(new THREE.InstancedMesh(this.keep(geo), mat, where.length));
      where.forEach((w, i) => mesh.setMatrixAt(i, w));
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    const of = (kind: string) => site.props.filter((p) => p.kind === kind), lamps = of('laterne').map((p) => new THREE.Matrix4().makeTranslation(p.pos[0], 0, p.pos[2]));
    for (const [x, z] of more) lamps.push(new THREE.Matrix4().makeTranslation(x, 0, z));
    const { post, glass } = lamp(), seat = this.look.photo ? parkBench() : bench(), near = this.look.photo ? of('laterne').length : 0;
    if (near) {
      // Innerhalb des Zauns stehen Kandelaber mit durchsichtigen Scheiben, in der Ferne genuegt die einfache Form
      const fine = lantern(), panes = this.keep(new THREE.MeshStandardMaterial({ color: 0xcfd6d2, roughness: 0.06, transparent: true, opacity: 0.26, depthWrite: false }));
      const light = this.keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: colors.lamp, emissiveIntensity: this.look.place === 'platz' ? 5 : 0.25, roughness: 0.6 }));
      place(fine.post, cast!, lamps.slice(0, near));
      place(fine.mantle, light, lamps.slice(0, near), false);
      place(fine.glass, panes, lamps.slice(0, near), false);
    }
    place(post, iron, lamps.slice(near));
    place(glass, glow, lamps.slice(near), false);
    // Baenke schauen zum Bauwerk
    const benches = of('bank').map(({ pos: [x, , z], half }) => m.makeTranslation(x, 0, z).multiply(turn.makeRotationY(half[0] > half[2] ? (z > 0 ? Math.PI : 0) : x > 0 ? -Math.PI / 2 : Math.PI / 2)).clone());
    place(seat.wood, wood, benches);
    place(seat.iron, cast ?? iron, benches);

    const bars: THREE.Matrix4[] = [], bar = (x: number, y: number, z: number, w: number, h: number, d: number) => bars.push(new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z));
    for (const { pos: [x, , z], half: [a, , c] } of of('zaun')) {
      const long = Math.max(a, c), wide = a > c, n = Math.round((2 * long) / 0.16);
      for (const y of [0.16, 1.08]) bar(x, y, z, wide ? 2 * a : 0.035, 0.04, wide ? 0.035 : 2 * c);
      for (let i = 0; i <= n; i++) {
        const s = -long + (2 * long * i) / n, thick = i % 15 === 0;
        bar(x + (wide ? s : 0), thick ? 0.66 : 0.6, z + (wide ? 0 : s), thick ? 0.07 : 0.018, thick ? 1.32 : 1.14, thick ? 0.07 : 0.018);
      }
    }
    place(new THREE.BoxGeometry(1, 1, 1), iron, bars);
  }

  /** Einzelne Halme rund um den Spieler, nur mit Aufnahmen */
  protected turf(site: Site) {
    if (!this.look.photo) return;
    for (const ring of ['nah', 'fern'] as const) {
      const { mesh, thin } = createTurf(this.look, site, this.wind, ring);
      this.keep(mesh.geometry);
      this.keep(mesh.material as THREE.Material);
      this.keep(mesh);
      this.group.add(mesh);
      this.lawns.push(thin);
    }
  }

  update(time: number, camera: THREE.Camera) {
    this.wind.value = time;
    if (!this.lawns.length) return;
    const { x, z } = camera.position, d = camera.getWorldDirection(this.ahead), flat = Math.hypot(d.x, d.z) || 1;
    for (const thin of this.lawns) thin(x, z, d.x / flat, d.z / flat);
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}

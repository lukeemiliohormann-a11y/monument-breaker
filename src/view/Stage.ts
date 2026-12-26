import * as THREE from 'three';
import type { BuildingId } from '../sim/Economy';
import type { PartKind, Vec3 } from '../sim/part';
import type { Site } from '../world/site';
import { BUILDERS } from '../sim/Simulation';
import { veil } from './veil';
import { Arches } from './Arches';
import { BlockMesh, columnGeometry, createBlockMaterial } from './blockMaterial';
import { FIGURES } from './decor';
import { hash } from './Blocks';
import { City } from './City';
import { createGround } from './ground';
import type { Grounds } from './Grounds';
import type { Look } from './looks';
import { Hyde } from './Hyde';
import { Park } from './Park';
import { Kit, kitMaterial } from './kit';
import { ORANGE, TONE } from './palette';
import { skyUniforms } from './photos';
import { glazing, lay } from './panes';
import { Wings } from './Wings';
import { stoneNoise } from './stoneNoise';

/** Himmel, Licht, Boden, Kulisse */
export class Stage {
  readonly scene = new THREE.Scene();
  private trash: { dispose(): void }[] = [];
  private arrows: THREE.Group[] = [];
  private leaves: { mesh: THREE.Object3D; side: number }[] = [];
  private way: THREE.Group | null = null;
  private opened = 0;
  /** Nur im fertigen Aussehen: Pariser Platz oder Park statt grauer Kulisse */
  private grounds: Grounds | null = null;
  private sun!: THREE.DirectionalLight;
  private air = { value: new THREE.Vector4() };
  private thick = 0;
  private still = 0;
  /** Silhouetten ohne Nebel, die im Staub trotzdem verschwinden muessen */
  private distant: { material: THREE.MeshBasicMaterial; clear: THREE.Color }[] = [];
  private clear: THREE.Color;
  private dusty: THREE.Color;

  constructor(private site: Site, private look: Look, renderer: THREE.WebGLRenderer) {
    const { scene } = this, { colors } = look;
    this.clear = new THREE.Color(colors.haze);
    this.dusty = new THREE.Color(colors.dust).multiply(new THREE.Color(colors.sun)).multiplyScalar(0.5);
    scene.fog = new THREE.Fog(colors.haze, ...look.fog);
    scene.background = new THREE.Color(colors.haze);

    const sky = this.sky();
    scene.add(sky);
    if (look.skylight) {
      // Der Himmel selbst beleuchtet die Schattenseiten: oben kuehl, zur Sonne hin warm
      if (look.photo) this.air.value.w = 0;
      const pmrem = new THREE.PMREMGenerator(renderer), dome = new THREE.Scene();
      dome.add(sky.clone());
      const light = this.keep(pmrem.fromScene(dome, 0.02, 1, 2000));
      pmrem.dispose();
      scene.environment = light.texture;
      scene.environmentIntensity = look.skylight;
    }
    // Klare Luft von Anfang an: Das erste Zeitrafferbild entsteht vor dem ersten `smog`.
    // Das Himmelslicht oben ist noch mit der dunklen Startluft gerechnet, so sind beide Aussehen abgenommen.
    this.air.value.w = 0;

    scene.add(new THREE.HemisphereLight(colors.above, colors.below, look.fill));
    const sun = this.sun = new THREE.DirectionalLight(colors.sun, look.sun.power), { dir } = look.sun, { shadow } = look;
    const far = Math.max(1, site.half[0] / 15);
    sun.position.set(dir[0] * far, dir[1] * far, dir[2] * far);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -shadow.half * far, right: shadow.half * far, top: shadow.up * far, bottom: -shadow.down * far, near: 1, far: shadow.far * far });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = shadow.bias * far;
    sun.shadow.radius = shadow.radius;
    scene.add(sun, sun.target);

    this.ground();
    if (look.finished) {
      this.grounds = this.keep(look.place === 'platz' ? new City(site, look) : look.place === 'hyde' ? new Hyde(site, look) : new Park(site, look));
      scene.add(this.grounds.group);
    }
    this.scenery(site);
    if (site.wings) scene.add(this.keep(new Wings(site, look)).group);
    scene.add(this.tower());
    if (site.exit) this.outlook(site.exit.next, site.exit.z + Math.sign(site.exit.z) * site.exit.far);
    scene.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (material instanceof THREE.MeshBasicMaterial && !material.fog && material.color.getHex() === colors.tower) this.distant.push({ material, clear: material.color.clone() });
    });
  }

  /** Sicht im Staub: 0 klar, 1 mitten in der Wolke. Nebel kostet nichts und verdeckt auch, was die Wolken frei lassen. */
  smog(k: number) {
    if (Math.abs(k - this.thick) < 0.002 && k > 0) return;
    this.thick = k;
    const fog = this.scene.fog as THREE.Fog, [near, far] = this.look.fog;
    fog.near = near * (1 - k) ** 2;
    fog.far = far * (15 / far) ** k;
    fog.color.copy(this.clear).lerp(this.dusty, Math.min(1, k * 1.6));
    (this.scene.background as THREE.Color).copy(fog.color);
    this.air.value.set(fog.color.r, fog.color.g, fog.color.b, Math.min(1, k * 1.5));
    this.sun.intensity = this.look.sun.power * (1 - 0.6 * k);
    for (const d of this.distant) d.material.color.copy(d.clear).lerp(fog.color, Math.min(1, k * 2.5));
  }
  /** Bewegt sich nichts, genuegt der Schatten jedes dritten Bildes: Dann regt sich nur das Laub. */
  shade(renderer: THREE.WebGLRenderer, stirred: boolean) {
    const { shadowMap } = renderer;
    shadowMap.autoUpdate = !this.look.finished;
    if (stirred || this.still++ % 3 === 0) shadowMap.needsUpdate = true;
  }
  get fog() { return this.scene.fog as THREE.Fog; }

  private keep<T extends { dispose(): void }>(x: T) { this.trash.push(x); return x; }

  private sky() {
    const { colors, finished, sun } = this.look;
    return new THREE.Mesh(this.keep(new THREE.SphereGeometry(1500, 48, 24)), this.keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, defines: { ...(finished && { CLOUDS: '' }), ...(this.look.photo && { PHOTO: '' }) },
      uniforms: {
        uTop: { value: new THREE.Color(colors.sky) }, uLow: { value: new THREE.Color(colors.haze) }, uGlow: { value: new THREE.Color(colors.glow) }, uBelow: { value: new THREE.Color(colors.below) },
        uSun: { value: new THREE.Vector3(...sun.dir).normalize() }, uNoise: { value: finished ? stoneNoise() : null }, uAir: this.air, ...skyUniforms(this.look),
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 uTop; uniform vec3 uLow; uniform vec3 uGlow; uniform vec3 uBelow; uniform vec3 uSun;
        #ifdef CLOUDS
          uniform vec4 uAir; precision highp sampler3D; uniform sampler3D uNoise;
        #endif
        #ifdef PHOTO
          uniform sampler2D uSky; uniform float uTurn; uniform vec3 uGain;
        #endif
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = mix(uLow, uTop, smoothstep(0.0, 0.75, d.y));
          #ifdef CLOUDS
            float s = max(dot(d, uSun), 0.0);
            #ifdef PHOTO
            // Das Bild reicht von 90 Grad bis 6 Grad unter den Horizont, gespeichert ist die Wurzel aus v / (1 + v)
            float round = atan(d.z, d.x) / 6.2831853 + uTurn, high = 1.0 - (1.5707963 - asin(clamp(d.y, -1.0, 1.0))) / 1.6755161;
            vec3 t = textureLod(uSky, vec2(round, clamp(high, 0.004, 0.998)), 0.0).rgb;
            t += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
            t *= t;
            c = t / max(vec3(0.06), 1.0 - t) * uGain;
            // Am Horizont geht das Bild in den Dunst ueber, der auch ferne Haeuser faerbt
            c = mix(uLow, c, smoothstep(-0.01, 0.16, d.y));
            #else
            c = mix(uLow, uTop, 1.0 - exp(-max(d.y, 0.0) * 4.2));
            vec2 p = d.xz / (d.y + 0.16);
            float veil = texture(uNoise, vec3(p.x * 0.05, p.y * 0.17, 0.2)).a * 0.6 + texture(uNoise, vec3(p.x * 0.16 + 0.3, p.y * 0.42, 0.6)).a * 0.28 + texture(uNoise, vec3(p.x * 0.6, p.y * 1.1, 0.9)).a * 0.12;
            c = mix(c, mix(uLow * 1.12, uGlow * 1.25, s), smoothstep(0.5, 0.78, veil) * 0.62 * smoothstep(0.02, 0.2, d.y));
            c += uGlow * (0.55 * pow(s, 7.0) + 1.6 * pow(s, 90.0)) * smoothstep(-0.02, 0.1, d.y);
            #endif
            #ifdef PHOTO
            c = mix(c, uBelow, smoothstep(0.0, -0.12, d.y));
            #else
            c = mix(c, uBelow * 0.55, smoothstep(0.0, -0.12, d.y));
            #endif
            // Im Staub bleibt von der Sonne ein heller Fleck
            // Am Horizont schliesst sich der Dunst zuerst, sonst staenden ferne Haeuser dunkel vor hellem Himmel
            float low = 1.0 - smoothstep(0.08, 0.5, d.y);
            c = mix(c, uAir.rgb * (1.0 + 0.5 * pow(s, 5.0) * (1.0 - low)), min(1.0, uAir.a * mix(0.75, 4.0, low)));
          #endif
          gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    })));
  }

  private ground() {
    const mesh = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(900, 900)), this.keep(createGround(this.look, this.site)));
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private scenery(site: Site) {
    const boxes = this.keep(new BlockMesh(500, this.keep(createBlockMaterial())));
    const crowns: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const put = (x: number, y: number, z: number, w: number, h: number, d: number, tone: number | THREE.Color) =>
      boxes.push(m.makeScale(w, h, d).setPosition(x, y, z), this.grounds && typeof tone === 'number' ? new THREE.Color(this.look.colors.stone).multiplyScalar(tone * 1.5) : tone, 0, 0, hash(x * 3 + z));
    boxes.begin();
    for (const { kind, pos: [x, y, z], half: [a, b, c] } of site.props) {
      if (this.grounds && kind !== 'kiosk' && kind !== 'parktor') continue;
      if (kind === 'bank') {
        const long = a > c;
        put(x, 0.44, z, 2 * a, 0.07, 2 * c, 0.5);
        for (const s of [-1, 1]) put(x + (long ? s * a * 0.75 : 0), 0.2, z + (long ? 0 : s * c * 0.75), long ? 0.08 : 2 * a, 0.4, long ? 2 * c : 0.08, 0.35);
        put(x - (long ? 0 : a), 0.72, z - (long ? c : 0), long ? 2 * a : 0.06, 0.34, long ? 0.06 : 2 * c, 0.5);
      } else if (kind === 'laterne') {
        put(x, y, z, 0.1, 2 * b, 0.1, 0.28);
        put(x, 0.2, z, 0.26, 0.4, 0.26, 0.28);
        put(x, 2 * b + 0.18, z, 0.3, 0.36, 0.3, 0.92);
        put(x, 2 * b + 0.4, z, 0.42, 0.08, 0.42, 0.28);
      } else if (kind === 'baum') {
        put(x, y, z, 2 * a, 2 * b, 2 * c, 0.34);
        for (let i = 0; i < 5; i++) {
          const r = 1.25 + hash(x + i) * 0.7;
          crowns.push(new THREE.Matrix4().compose(
            new THREE.Vector3(x + (hash(z + i) - 0.5) * 2.2, 3.7 + hash(x * 2 + i) * 1.9, z + (hash(x * 5 + i) - 0.5) * 2.2),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, 0)), new THREE.Vector3(r, r * 0.85, r)));
        }
      } else if (kind === 'ulme') {
        // Rund 18 m hoch, die Krone passt unter das Bogendach
        put(x, 4.5, z, 2 * a, 9, 2 * c, 0.34);
        for (let i = 0; i < 16; i++) {
          const r = 1.5 + hash(x + i * 7) * 1.2, turn = i * 2.4, up = i / 15, wide = 3.4 * Math.sin(Math.PI * (0.18 + 0.75 * up));
          crowns.push(new THREE.Matrix4().compose(new THREE.Vector3(x + Math.cos(turn) * wide, 7 + up * 9.6, z + Math.sin(turn) * wide), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, 0)), new THREE.Vector3(r, r * 0.9, r)));
        }
      } else if (kind === 'kiosk' && this.grounds) this.kiosk(x, z, a, b, c, put);
      else if (kind === 'kiosk') {
        put(x, y, z, 2 * a, 2 * b, 2 * c, 0.66);
        put(x, 2 * b + 0.1, z, 2 * a + 0.5, 0.2, 2 * c + 0.5, 0.4);
      } else if (kind === 'parktor') this.parkGate(x, z, a, put);
      else {
        const len = Math.max(a, c), n = Math.round(len / 1.0);
        const { basin } = site, from = basin && a < c ? Math.max(z - c, basin.edge) : z - c;
        if (!basin || z + c > basin.edge) for (const [y, h] of [[1.1, 0.07], [0.55, 0.05]]) put(x, y, (from + z + c) / 2, 2 * a, h, z + c - from, 0.4);
        for (let i = 0; i <= n; i++) {
          const s = -len + (2 * len * i) / n;
          // Im Becken schwimmt statt des Zauns eine Bojenkette
          if (site.basin && z + (a > c ? 0 : s) < site.basin.edge) { if (i % 4 === 0) put(x + (a > c ? s : 0), 0.34, z + (a > c ? 0 : s), 0.5, 0.42, 0.5, 0.92); continue; }
          put(x + (a > c ? s : 0), 0.62, z + (a > c ? 0 : s), 0.1, 1.24, 0.1, 0.36);
        }
      }
    }
    // Baumreihen ausserhalb des Zauns geben Tiefe
    for (let i = 0; i < 44 && !this.grounds; i++) {
      const a = (i / 44) * Math.PI * 2 + hash(i) * 0.1, r = hash(i * 3) * 26;
      const x = Math.cos(a) * (site.half[0] * 1.2 + 3 + r), z = Math.sin(a) * (site.half[1] * 1.2 + 3 + r), h = 3 + hash(i * 5) * 2;
      // Die Sichtachse durch das Parktor bleibt frei
      if (Math.abs(x) < 13 || (site.basin && z < site.basin.edge + 6) || (site.wings && Math.abs(x) > site.wings.from - 5 && Math.abs(z) < 68)) continue;
      put(x, h / 2, z, 0.4, h, 0.4, 0.34);
      for (let k = 0; k < 3; k++) crowns.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x + (hash(i + k) - 0.5) * 2.4, h + 0.9 + k * 0.8, z + (hash(i * 2 + k) - 0.5) * 2.4),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(k, i, 0)), new THREE.Vector3(2.1, 1.7, 2.1)));
    }
    boxes.end();
    this.scene.add(boxes.mesh);
    if (!crowns.length) return;
    const leaf = this.keep(new THREE.IcosahedronGeometry(1, 1));
    const crown = new THREE.InstancedMesh(leaf, this.keep(new THREE.MeshStandardMaterial({ color: this.look.colors.leaves, roughness: 1, flatShading: true })), crowns.length);
    crowns.forEach((c, i) => crown.setMatrixAt(i, c));
    crown.castShadow = crown.receiveShadow = true;
    this.scene.add(crown);
  }

  /** Zeitungskiosk: gruen gestrichenes Holz, Kupferdach, Verkaufsklappe und Markise zum Bauwerk */
  private kiosk(x: number, z: number, a: number, b: number, c: number, raw: (x: number, y: number, z: number, w: number, h: number, d: number, tone: THREE.Color) => void) {
    const tone = (hex: number) => new THREE.Color(hex), green = tone(0x3f5a4c), trim = tone(0x2f463b), cream = tone(0xd8ccb2), { colors } = this.look;
    // Im Park steht er seitlich vom Kassenhaus, die Klappe zeigt dann nach rechts oder links
    const aside = this.look.place === 'park', front = (aside ? x : z) > 0 ? -1 : 1, wide = aside ? c : a, deep = aside ? a : c;
    /** `u` laengs der Klappe, `v` nach vorn */
    const put = (u: number, y: number, v: number, w: number, h: number, d: number, color: THREE.Color) => (aside ? raw(x + front * v, y, z + u, d, h, w, color) : raw(x + u, y, z + front * v, w, h, d, color));
    put(0, 0.12, 0, 2 * wide + 0.1, 0.24, 2 * deep + 0.1, trim);
    put(0, b + 0.1, 0, 2 * wide - 0.08, 2 * b - 0.2, 2 * deep - 0.08, green);
    for (const s of [-1, 1]) for (const t of [-1, 1]) put(s * (wide - 0.06), b, t * (deep - 0.06), 0.14, 2 * b, 0.14, trim);
    put(0, 2 * b + 0.06, 0, 2 * wide + 0.5, 0.12, 2 * deep + 0.5, trim);
    put(0, 2 * b + 0.24, 0, 2 * wide + 0.1, 0.26, 2 * deep + 0.1, tone(colors.patina));
    put(0, 2 * b + 0.45, 0, 2 * wide - 0.7, 0.2, 2 * deep - 0.7, tone(colors.patina));
    const f = deep - 0.02, papers = Math.floor((2 * wide - 0.6) / 0.62);
    put(0, 1.55, f, 2 * wide - 0.7, 1, 0.06, tone(0x1b1f1f));
    put(0, 1.02, f + 0.12, 2 * wide - 0.5, 0.06, 0.34, cream);
    for (let i = 0; i < papers; i++) for (let k = 0; k < 3; k++) put((i - (papers - 1) / 2) * 0.66, 1.2 + k * 0.28, f + 0.05, 0.44, 0.22, 0.02, tone([0xb9b2a2, 0x7d8d96, 0xc9c3b4, 0x8a7f86][(i + k) % 4]));
    for (let i = 0; i < 8; i++) put((i - 3.5) * (wide / 4), 2.18, f + 0.42, wide / 4, 0.05, 0.84, i % 2 ? cream : green);
    put(0, 2.42, f + 0.06, 1.5, 0.24, 0.05, cream);
  }

  /** Zwei Pfosten und zwei Gitterfluegel, die sich nach getaner Arbeit oeffnen */
  private parkGate(x: number, z: number, half: number, put: (x: number, y: number, z: number, w: number, h: number, d: number, tone: number) => void) {
    const m = new THREE.Matrix4();
    for (const side of [-1, 1]) {
      put(x + side * (half + 0.2), 1.6, z, 0.4, 3.2, 0.4, 0.66);
      put(x + side * (half + 0.2), 3.3, z, 0.56, 0.2, 0.56, 0.8);
      const leaf = this.keep(new BlockMesh(20, this.keep(createBlockMaterial())));
      const bar = (px: number, y: number, w: number, h: number) => leaf.push(m.makeScale(w, h, 0.06).setPosition(-side * px, y, 0), 0.3, 0, 0, 0);
      leaf.begin();
      for (const y of [0.25, 1.4, 2.45]) bar(half / 2, y, half, 0.08);
      for (let i = 0; i <= 9; i++) bar(0.06 + ((half - 0.12) * i) / 9, 1.4 + 0.12 * Math.sin((i / 9) * Math.PI), 0.05, 2.5 + 0.24 * Math.sin((i / 9) * Math.PI));
      leaf.end();
      leaf.mesh.position.set(x + side * half, 0, z);
      this.scene.add(leaf.mesh);
      this.leaves.push({ mesh: leaf.mesh, side });
    }
    if (!this.site.exit) return;
    this.way = this.arrow(this.keep(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })));
    this.way.position.set(x, 4.4, z);
    this.way.scale.setScalar(1.8);
    this.way.visible = false;
  }

  /** Hinter dem Parktor wartet schon das naechste Bauwerk im Dunst */
  private outlook(next: BuildingId, z: number) {
    const parts = BUILDERS[next](), mat = this.keep(createBlockMaterial()), m = new THREE.Matrix4();
    const cubes = this.keep(new BlockMesh(parts.length + 60, mat, false)), drums = this.keep(new BlockMesh(parts.length, mat, false, columnGeometry())), arches = this.keep(new Arches(parts, mat, false));
    const { stone, patina } = this.look.colors, hue = (kind: PartKind) => (this.grounds ? new THREE.Color(kind === 'figur' ? patina : stone).multiplyScalar(kind === 'figur' ? 0.6 : 0.8 + TONE[kind] * 0.3) : TONE[kind]);
    cubes.begin(); drums.begin(); arches.begin();
    const flat = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    parts.forEach((part, i) => {
      const { pos, halfExtents: h, kind, round, label, bend, material, yaw } = part;
      if (yaw !== undefined) {
        (arches.mesh(part) ?? cubes).push(m.compose(new THREE.Vector3(pos[0], pos[1], pos[2] + z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(2 * h[0], 2 * h[1], 2 * h[2])), hue(kind), 0, 0, hash(i));
        return;
      }
      if (bend || material === 'glas') {
        const p = { bend, label, halfExtents: h };
        for (const s of material === 'glas' && !round ? glazing(p).panes : [lay(p)]) cubes.push(m.compose(new THREE.Vector3(pos[0] + s.x, pos[1] + s.y, pos[2] + s.z + z), q.setFromAxisAngle(flat, s.turn), new THREE.Vector3(s.w, s.h, s.d)), material === 'glas' ? 0.9 : hue(kind), 0, 0, hash(i));
        return;
      }
      for (const f of (label && FIGURES[label]) || [{ x: 0, y: 0, z: 0, w: 2 * h[0], h: 2 * h[1], d: 2 * h[2] }]) {
        (round ? drums : cubes).push(m.makeScale(f.w, f.h, f.d).setPosition(pos[0] + f.x, pos[1] + f.y, pos[2] + f.z + z), hue(kind), 0, 0, hash(i));
      }
    });
    cubes.end(); drums.end(); arches.end();
    this.scene.add(cubes.mesh, drums.mesh, ...arches.meshes.map((a) => a.mesh));
  }

  /** Eiffelturm, 330 m hoch, als Silhouette aus Streben im Dunst */
  private tower() {
    const wide = [[0, 62.4], [57.6, 35.3], [115.7, 20.5], [200, 9], [276, 5.4], [300, 2.6], [330, 0.8]];
    const at = (h: number) => {
      const i = Math.max(1, wide.findIndex((w) => w[0] >= h));
      const [h0, w0] = wide[i - 1], [h1, w1] = wide[i];
      return w0 + (w1 - w0) * Math.pow((h - h0) / (h1 - h0), 0.82);
    };
    const leg = (h: number) => (h < 115.7 ? 25 - (h / 115.7) * 14 : at(h));
    const v: number[] = [];
    const bar = (x0: number, y0: number, x1: number, y1: number, t: number) => {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (-(y1 - y0) / l) * t / 2, ny = ((x1 - x0) / l) * t / 2;
      v.push(x0 + nx, y0 + ny, 0, x0 - nx, y0 - ny, 0, x1 - nx, y1 - ny, 0, x0 + nx, y0 + ny, 0, x1 - nx, y1 - ny, 0, x1 + nx, y1 + ny, 0);
    };
    for (let h = 0; h < 276;) {
      const step = h < 116 ? 11.57 : 10, n = Math.min(276, h + step);
      for (const s of [-1, 1]) {
        const o0 = at(h) * s, o1 = at(n) * s;
        const i0 = h < 115 ? o0 - leg(h) * s : 0, i1 = h < 115 ? o1 - leg(n) * s : 0;
        bar(o0, h, o1, n, 3); bar(i0, h, i1, n, 2.4); bar(o0, h, i1, n, 1.6); bar(i0, h, o1, n, 1.6); bar(o1, n, i1, n, 1.4);
      }
      h = n;
    }
    for (const [h, t] of [[57.6, 7], [115.7, 6], [276, 5]]) bar(-at(h) * 1.1, h, at(h) * 1.1, h, t);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI, b = ((i + 1) / 20) * Math.PI;
      bar(Math.cos(a) * 37, 8 + Math.sin(a) * 40, Math.cos(b) * 37, 8 + Math.sin(b) * 40, 3);
    }
    bar(0, 276, 0, 330, 3); bar(-4, 280, 0, 312, 2); bar(4, 280, 0, 312, 2);
    const geo = this.keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const mesh = new THREE.Mesh(geo, this.keep(new THREE.MeshBasicMaterial({ color: this.look.colors.tower, side: THREE.DoubleSide, fog: false })));
    mesh.position.set(-300, 0, -750);
    mesh.rotation.y = Math.atan2(300, 750);
    return mesh;
  }

  /** Stellt fehlende Verkaufspunkte auf */
  stock(chutes: number) { while (this.arrows.length < chutes) this.chute(this.site.chutes[this.arrows.length]); }

  /** Der einzige orange Gegenstand auf dem Platz, immer mit Pfeil als Symbol */
  private chute([x, , z]: Vec3) {
    if (this.look.photo) { this.skip(x, z); return; }
    const mat = this.keep(new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.6, emissive: ORANGE, emissiveIntensity: 0.28 }));
    const dark = this.keep(new THREE.MeshStandardMaterial({ color: 0x2c2d2e, roughness: 0.8 }));
    if (this.look.finished) { veil(mat); veil(dark); }
    const cube = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const g = new THREE.Group();
    const put = (m: THREE.Material, px: number, py: number, pz: number, w: number, h: number, d: number, rx = 0) => {
      const b = new THREE.Mesh(cube, m);
      b.position.set(px, py, pz); b.scale.set(w, h, d); b.rotation.x = rx;
      b.castShadow = b.receiveShadow = true;
      g.add(b);
    };
    for (const s of [-1, 1]) {
      put(mat, s * 0.76, 0.6, 0, 0.08, 1.2, 1.6);
      put(mat, 0, 0.6, s * 0.76, 1.6, 1.2, 0.08);
      put(dark, s * 0.6, 0.06, 0, 0.12, 0.12, 1.7);
    }
    put(dark, 0, 0.75, 0, 1.45, 0.05, 1.45);
    put(mat, 0, 1.55, -0.62, 1.15, 0.06, 1.7, 0.75);
    for (const s of [-1, 1]) put(mat, s * 0.58, 1.68, -0.62, 0.06, 0.32, 1.7, 0.75);
    put(dark, 0, 1.05, -1.18, 0.1, 2.1, 0.1);
    g.position.set(x, 0, z);
    g.rotation.y = Math.PI;
    this.scene.add(g);
    this.point(x, z);
  }

  private point(x: number, z: number) {
    const arrow = this.arrow(this.keep(new THREE.MeshBasicMaterial({ color: ORANGE, fog: false })));
    arrow.position.set(x, 3, z);
    this.arrows.push(arrow);
  }

  /** Dieselben Masse als Schuttmulde aus lackiertem Stahlblech mit Sicken, Randprofil und Kufen */
  private skip(x: number, z: number) {
    const kit = new Kit(), O = ORANGE, D = 0x24272a;
    for (const s of [-1, 1]) {
      kit.box(O, [s * 0.76, 0.62, 0], [0.05, 1.1, 1.5], 0.008, 0.42, 0.1).box(O, [0, 0.62, s * 0.76], [1.5, 1.1, 0.05], 0.008, 0.42, 0.1);
      for (let i = -2; i <= 2; i++) kit.box(O, [s * 0.8, 0.6, i * 0.29], [0.06, 1.02, 0.07], 0.018, 0.42, 0.1).box(O, [i * 0.29, 0.6, s * 0.8], [0.07, 1.02, 0.06], 0.018, 0.42, 0.1);
      kit.box(O, [s * 0.79, 1.17, 0], [0.1, 0.09, 1.68], 0.02, 0.4, 0.1).box(O, [0, 1.17, s * 0.79], [1.68, 0.09, 0.1], 0.02, 0.4, 0.1);
      kit.box(D, [s * 0.6, 0.05, 0], [0.12, 0.1, 1.76], 0.015, 0.7, 0.3);
      for (const t of [-1, 1]) kit.rod(D, [s * 0.83, 0.86, t * 0.52], [s * 0.93, 0.86, t * 0.52], 0.045, 0.045, 0.4, 0.6);
      kit.box(O, [s * 0.58, 1.69, -0.62], [0.035, 0.34, 1.7], 0.008, 0.42, 0.1, [0.75, 0, 0]);
      kit.rod(D, [s * 0.5, 0.0, -1.2], [s * 0.5, 2.05, -1.14], 0.035, 0.035, 0.5, 0.5);
    }
    kit.box(D, [0, 0.75, 0], [1.46, 0.04, 1.46], 0, 0.95, 0.1).box(O, [0, 1.55, -0.62], [1.15, 0.03, 1.7], 0.005, 0.35, 0.2, [0.75, 0, 0]);
    for (let i = -1; i <= 1; i++) kit.box(O, [0, 1.51 - i * 0.36, -0.65 + i * 0.4 ], [1.2, 0.05, 0.07], 0.01, 0.42, 0.1, [0.75, 0, 0]);
    kit.rod(D, [-0.5, 1.2, -1.17], [0.5, 1.2, -1.17], 0.028, 0.028, 0.5, 0.5);
    const mat = veil(this.keep(kitMaterial(0x8d8272)));
    mat.emissive.set(ORANGE);
    mat.emissiveIntensity = 0.1;
    const mesh = new THREE.Mesh(this.keep(kit.build()), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
    mesh.rotation.y = Math.PI;
    this.scene.add(mesh);
    this.point(x, z);
  }

  private arrow(material: THREE.Material) {
    const arrow = new THREE.Group();
    const shape = new THREE.Shape([[-0.11, 0.5], [0.11, 0.5], [0.11, 0.05], [0.32, 0.05], [0, -0.38], [-0.32, 0.05], [-0.11, 0.05]].map(([a, b]) => new THREE.Vector2(a, b)));
    arrow.add(new THREE.Mesh(this.keep(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false })), material));
    this.scene.add(arrow);
    return arrow;
  }

  update(dt: number, time: number, camera: THREE.Camera, urgent: boolean, chutes: number, open: boolean) {
    this.grounds?.update(time, camera);
    this.opened = Math.max(0, Math.min(1, this.opened + (open && this.way ? dt / 2.2 : 0)));
    const swing = this.opened * this.opened * (3 - 2 * this.opened) * 1.75;
    for (const l of this.leaves) l.mesh.rotation.y = l.side * swing;
    if (this.way) {
      this.way.visible = open;
      this.way.position.y = 4.4 + Math.sin(time * 3) * 0.15;
      this.way.rotation.y = Math.atan2(camera.position.x - this.way.position.x, camera.position.z - this.way.position.z);
    }
    this.stock(chutes);
    for (const a of this.arrows) {
      a.position.y = 3 + Math.sin(time * (urgent ? 7 : 2.2)) * (urgent ? 0.22 : 0.08);
      a.rotation.y = Math.atan2(camera.position.x - a.position.x, camera.position.z - a.position.z);
      a.scale.setScalar(urgent ? 1.5 : 1);
    }
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}

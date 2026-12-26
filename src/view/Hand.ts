import * as THREE from 'three';
import { cuff, fist, gloveMaterial } from './glove';
import type { Look } from './looks';
import { TOOL_IDS, type ToolId } from '../sim/Economy';
import { dynamite, warhead } from './gearShapes';
import { Kit, kitMaterial, PAINT } from './kit';
import { stoneNoise } from './stoneNoise';

const ease = (t: number) => 1 - (1 - t) ** 3;

/** Wie sich ein Werkzeug bewegt. Der Treffer zaehlt sofort, darum ist jedes nach `out` Sekunden im Stein. */
const MOVE: Record<ToolId, { out: number; back: number; reach: number; turn: number; lift: number; rest: [number, number, number]; yaw: number; tilt?: number }> = {
  teeloeffel: { out: 0.035, back: 0.24, reach: 1, turn: 0.62, lift: 0, rest: [0.135, -0.128, -0.37], yaw: 0.3 },
  suppenkelle: { out: 0.04, back: 0.3, reach: 1.15, turn: 0.7, lift: 0.1, rest: [0.165, -0.15, -0.37], yaw: 0.18 },
  hammer: { out: 0.045, back: 0.36, reach: 1.1, turn: 1.0, lift: 0.55, rest: [0.18, -0.165, -0.37], yaw: 0.1 },
  vorschlaghammer: { out: 0.055, back: 0.62, reach: 1.25, turn: 1.05, lift: 0.85, rest: [0.26, -0.24, -0.42], yaw: 0.06 },
  presslufthammer: { out: 0.02, back: 0.1, reach: 0.22, turn: 0.1, lift: 0, rest: [0.15, -0.15, -0.36], yaw: 0.13, tilt: 0.1 },
  dynamit: { out: 0.07, back: 0.4, reach: 1.1, turn: 0.15, lift: 0, rest: [0.14, -0.13, -0.36], yaw: 0.25, tilt: 0.12 },
  // Der Rueckstoss schiebt das Rohr nach hinten und oben
  panzerfaust: { out: 0.03, back: 0.75, reach: -0.7, turn: 0.26, lift: 0, rest: [0.155, -0.132, -0.33], yaw: 0.07, tilt: 0.035 },
  schuttsauger: { out: 0.05, back: 0.3, reach: 0, turn: 0, lift: 0, rest: [0.17, -0.16, -0.36], yaw: 0.14, tilt: 0.08 },
};

/** Werkzeug in der Hand, eigene Szene, damit es nie in der Wand steckt */
export class Hand {
  readonly scene = new THREE.Scene();
  private sky = new THREE.HemisphereLight(0xf2f5f7, 0x77736e, 2.2);
  private key = new THREE.DirectionalLight(0xffffff, 3);
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
  private rig = new THREE.Group();
  private models = {} as Record<ToolId, THREE.Group>;
  private trash: { dispose(): void }[] = [];
  /** Unterarme drehen beim Ausholen nur halb mit, sonst schwingen sie ins Bild */
  private arms: THREE.Group[] = [];
  private tool: ToolId = 'teeloeffel';
  /** Was nach dem Schuss fehlt, bis nachgeladen ist */
  /** Links der alte Handschuh aus Quadern, rechts der geformte. Welcher zu sehen ist, sagt das Aussehen. */
  private gloves: [THREE.Object3D[], THREE.Object3D[]] = [[], []];
  private steel!: THREE.MeshStandardMaterial;
  private shaft!: THREE.MeshStandardMaterial;
  private grain = { value: 0 };
  private loaded: Partial<Record<ToolId, THREE.Object3D>> = {};
  private t = 9;
  private hit = 0;
  private side = 1;
  private draw = 1;
  private sway = new THREE.Vector2();
  private bob = 0;

  constructor() {
    const steel = this.keep(new THREE.MeshStandardMaterial({ color: 0xd4d8da, roughness: 0.26, metalness: 0.55, side: THREE.DoubleSide }));
    this.steel = steel;
    const iron = this.keep(new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.42, metalness: 0.6 }));
    const worn = this.keep(new THREE.MeshStandardMaterial({ color: 0x9a9ea1, roughness: 0.3, metalness: 0.7 }));
    const shaft = this.shaft = this.keep(new THREE.MeshStandardMaterial({ color: 0xa3a19d, roughness: 0.8 }));
    // Maserung laengs des Stiels, nur auf Holz sichtbar
    shaft.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: stoneNoise() };
      s.uniforms.uGrain = this.grain;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWood;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; uniform sampler3D uNoise; uniform float uGrain; varying vec3 vWood;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float line = texture(uNoise, vWood * vec3(0.9, 0.12, 0.9)).a * 0.6 + texture(uNoise, vWood * vec3(2.6, 0.3, 2.6) + 0.3).a * 0.4, grime = texture(uNoise, vWood * vec3(0.3, 0.8, 0.3)).a;
          diffuseColor.rgb *= mix(1.0, (0.62 + 0.76 * line) * mix(1.0, 0.6, smoothstep(0.5, 0.85, grime)), uGrain);`);
    };
    const glove = this.keep(new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.95 }));
    const sleeve = this.keep(new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 1 }));
    const cube = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const bowlShape = this.keep(new THREE.SphereGeometry(0.034, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2));
    const rod = this.keep(new THREE.CylinderGeometry(1, 1, 1, 14));

    const box = (to: THREE.Group, m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, rz = 0) => {
      const b = new THREE.Mesh(cube, m);
      b.position.set(x, y, z); b.scale.set(w, h, d); b.rotation.set(rx, 0, rz);
      to.add(b);
    };
    /** Stange entlang der Blickrichtung */
    const pole = (to: THREE.Group, m: THREE.Material, y: number, from: number, to2: number, r: number, squash = 1) => {
      const b = new THREE.Mesh(rod, m);
      b.position.set(0, y, (from + to2) / 2); b.scale.set(r, Math.abs(from - to2), r * squash); b.rotation.x = Math.PI / 2;
      to.add(b);
    };
    /** Kopf quer zum Stiel, die Schlagseite zeigt nach vorn unten */
    const head = (to: THREE.Group, z: number, y: number, r: number, length: number, m: THREE.Material, face: THREE.Material) => {
      const b = new THREE.Mesh(rod, m);
      b.position.set(0, y, z); b.scale.set(r, length, r);
      const f = new THREE.Mesh(rod, face);
      f.position.set(0, y - length / 2, z); f.scale.set(r * 1.12, length * 0.16, r * 1.12);
      to.add(b, f);
    };
    const wire = (points: number[][], r: number) => new THREE.Mesh(this.keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 24, r, 8)), steel);
    const leather = this.keep(gloveMaterial()), hand = this.keep(fist()), wrist = this.keep(cuff());
    const grip = (to: THREE.Group, z: number) => {
      const first = to.children.length;
      box(to, glove, 0.006, -0.024, z + 0.012, 0.066, 0.042, 0.082);
      for (let i = 0; i < 4; i++) box(to, glove, -0.012, 0.004 - i * 0.0035, z - 0.028 + i * 0.021, 0.05, 0.024 - i * 0.001, 0.0212, 0, 0.12);
      box(to, glove, -0.028, 0.006, z - 0.006, 0.02, 0.02, 0.066, 0, 0.3);
      const arm = new THREE.Group();
      arm.position.set(0, -0.02, z + 0.03);
      box(arm, sleeve, 0.01, -0.032, 0.105, 0.07, 0.06, 0.19, 0.3);
      const plain = [...to.children.slice(first), ...arm.children], holds = new THREE.Mesh(hand, leather), sleeved = new THREE.Mesh(wrist, leather);
      holds.position.z = z;
      sleeved.position.set(0, 0.002, 0.018);
      to.add(arm, holds);
      arm.add(sleeved);
      this.gloves[0].push(...plain);
      this.gloves[1].push(holds, sleeved);
      this.arms.push(arm);
    };

    for (const id of TOOL_IDS) { this.models[id] = new THREE.Group(); this.rig.add(this.models[id]); }

    const spoon = this.models.teeloeffel;
    const bowl = new THREE.Mesh(bowlShape, steel);
    bowl.scale.set(0.82, 0.42, 1.32);
    bowl.position.set(0, 0.006, -0.262);
    const stem = wire([[0, 0.002, -0.222], [0, 0.013, -0.18], [0, 0.008, -0.08], [0, -0.02, 0.0]], 0.0056);
    stem.scale.x = 1.35;
    spoon.add(bowl, stem);
    grip(spoon, 0);

    const ladle = this.models.suppenkelle;
    const cup = new THREE.Mesh(bowlShape, steel);
    cup.scale.set(2.1, 1.75, 2.1);
    cup.position.set(0, 0.03, -0.32);
    const neck = wire([[0, 0.028, -0.252], [0, 0.075, -0.225], [0, 0.05, -0.14], [0, 0.0, 0.05]], 0.0085);
    ladle.add(cup, neck);
    grip(ladle, 0.02);

    const hammer = this.models.hammer;
    pole(hammer, shaft, 0, 0.06, -0.3, 0.0135, 1.25);
    head(hammer, -0.29, -0.012, 0.03, 0.13, iron, worn);
    box(hammer, iron, 0, 0.062, -0.29, 0.05, 0.03, 0.02, 0.35);
    grip(hammer, 0.02);

    const sledge = this.models.vorschlaghammer;
    pole(sledge, shaft, 0, 0.14, -0.42, 0.0165, 1.2);
    head(sledge, -0.42, -0.02, 0.058, 0.21, iron, worn);
    head(sledge, -0.42, 0.05, 0.057, 0.12, iron, iron);
    grip(sledge, 0.05);
    grip(sledge, -0.13);

    this.machines(grip);
    this.scene.add(this.rig, this.camera);
    const { sky, key } = this;
    this.scene.add(sky);
    key.position.set(-1, 2, 1.2);
    const rim = new THREE.DirectionalLight(0xffffff, 1.4);
    rim.position.set(2, 0.6, -1);
    this.scene.add(key, rim);
    this.show();
  }

  /** Geraete aus lackiertem Blech, je eines ein Netz */
  private machines(grip: (to: THREE.Group, z: number) => void) {
    const mat = this.keep(kitMaterial(0x9a9184)), C = PAINT;
    const part = (id: ToolId, k: Kit) => { const m = new THREE.Mesh(this.keep(k.build()), mat); this.models[id].add(m); return m; };

    // Presslufthammer: Motorblock, Handgriff hinten, Meissel vorn
    const drill = new Kit();
    drill.box(C.green, [0, 0.03, -0.1], [0.085, 0.1, 0.2], 0.022, 0.4, 0.1).box(C.dark, [0, 0.03, -0.015], [0.07, 0.085, 0.06], 0.018, 0.6);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) drill.box(C.rubber, [s * 0.0425, 0.045, -0.055 - i * 0.017], [0.003, 0.045, 0.007], 0.001, 0.9);
    drill.box(C.cream, [0, 0.0815, -0.1], [0.05, 0.002, 0.11], 0, 0.5);
    drill.lathe(C.dark, [[0, 0.17], [0.022, 0.17], [0.026, 0.15], [0.026, 0.1], [0.034, 0.085], [0.036, 0.02], [0.04, 0]], [0, 0.03, -0.195], 0.45, 0.4);
    for (const y of [0.105, 0.125, 0.145]) drill.lathe(C.rubber, [[0.0262, y - 0.004], [0.0285, y], [0.0262, y + 0.004]], [0, 0.03, -0.195], 0.9);
    drill.lathe(C.bright, [[0, 0.215], [0.002, 0.215], [0.0095, 0.17], [0.0095, 0], [0, 0]], [0, 0.03, -0.35], 0.28, 0.55, 8);
    drill.rod(C.dark, [0, 0.075, 0.015], [0, -0.06, 0.03], 0.016, 0.016, 0.8).tube(C.rubber, [[0, -0.06, 0.03], [0.01, -0.12, 0.07], [0.05, -0.2, 0.16], [0.12, -0.34, 0.3]], 0.009, 0.75);
    part('presslufthammer', drill);
    grip(this.models.presslufthammer, 0.02);
    grip(this.models.presslufthammer, -0.17);

    this.loaded.dynamit = part('dynamit', dynamite(new Kit(), 0.62));
    this.loaded.dynamit.position.set(-0.012, 0.052, -0.045);
    this.loaded.dynamit.rotation.set(-0.35, 0.35, 0.2);
    grip(this.models.dynamit, 0);

    // Panzerfaust: Rohr mit Holzschutz, Visier und Griffstueck
    const tube = new Kit();
    tube.lathe(C.olive, [[0.0225, 0], [0.0255, 0.004], [0.0255, 0.62], [0.029, 0.626], [0.029, 0.65], [0.0225, 0.65], [0.0225, 0]], [0, 0.062, 0.36], 0.5, 0.15);
    tube.lathe(0x5d4632, [[0.0258, 0.2], [0.033, 0.212], [0.0335, 0.34], [0.0258, 0.352]], [0, 0.062, 0.36], 0.65);
    for (const y of [0.225, 0.327]) tube.lathe(C.dark, [[0.0334, y - 0.005], [0.0346, y], [0.0334, y + 0.005]], [0, 0.062, 0.36], 0.4, 0.5);
    tube.box(C.dark, [0, 0.022, -0.045], [0.02, 0.03, 0.1], 0.005, 0.5, 0.3).box(C.dark, [0, -0.012, -0.002], [0.026, 0.075, 0.034], 0.008, 0.75, 0, [0.22, 0, 0]);
    tube.box(C.dark, [0, 0.1, -0.13], [0.004, 0.034, 0.016], 0.001, 0.5, 0.4).box(C.dark, [0, 0.102, -0.19], [0.026, 0.004, 0.004], 0, 0.5, 0.4);
    for (const s of [-1, 1]) tube.box(C.dark, [s * 0.012, 0.108, -0.19], [0.003, 0.03, 0.004], 0, 0.5, 0.4);
    part('panzerfaust', tube);
    this.loaded.panzerfaust = part('panzerfaust', warhead());
    this.loaded.panzerfaust.position.set(0, 0.062, -0.3);
    this.loaded.panzerfaust.scale.setScalar(0.92);
    grip(this.models.panzerfaust, 0);
    grip(this.models.panzerfaust, -0.2);

    // Sauger: Rohr mit Trichter, dahinter der gerippte Schlauch
    const hose = new Kit();
    hose.lathe(C.dark, [[0.03, 0], [0.034, 0.002], [0.034, 0.24], [0.038, 0.25], [0.058, 0.33], [0.062, 0.335], [0.062, 0.35], [0.056, 0.35], [0.034, 0.25], [0.03, 0]], [0, 0.03, -0.03], 0.5, 0.15);
    for (const y of [0.05, 0.205]) hose.lathe(C.green, [[0.0342, y - 0.013], [0.0385, y - 0.01], [0.0385, y + 0.01], [0.0342, y + 0.013]], [0, 0.03, -0.03], 0.38, 0.1);
    hose.lathe(C.cream, [[0.0622, 0.336], [0.0632, 0.338], [0.0632, 0.347], [0.0622, 0.349]], [0, 0.03, -0.03], 0.5);
    const way = new THREE.CatmullRomCurve3([[0, 0.03, -0.035], [0.002, 0.03, 0.05], [0.03, 0.0, 0.14], [0.09, -0.09, 0.22], [0.15, -0.26, 0.28]].map((p) => new THREE.Vector3(...p)));
    hose.add(new THREE.TubeGeometry(way, 40, 0.029, 14), C.rubber, 0.85);
    for (let i = 1; i < 34; i++) {
      const u = i / 34, ring = new THREE.TorusGeometry(0.0305, 0.0038, 6, 18);
      hose.add(ring, C.dark, 0.7, 0, new THREE.Matrix4().compose(way.getPointAt(u), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.getTangentAt(u)), new THREE.Vector3(1, 1, 1)));
    }
    part('schuttsauger', hose);
    grip(this.models.schuttsauger, -0.02);
    grip(this.models.schuttsauger, -0.16);
  }

  /** Zeigt einmal alle Werkzeuge, damit der erste Griff danach nicht ruckelt. `begin` stoesst das Uebersetzen nur an. */
  warm(renderer: THREE.WebGLRenderer, begin = false) {
    const models = Object.values(this.models), shown = models.map((m) => m.visible);
    for (const m of models) m.visible = true;
    if (begin) renderer.compile(this.scene, this.camera);
    else renderer.render(this.scene, this.camera);
    models.forEach((m, i) => { m.visible = shown[i]; });
  }

  private keep<T extends { dispose(): void }>(x: T) { this.trash.push(x); return x; }
  private show() { for (const id of TOOL_IDS) this.models[id].visible = id === this.tool; }

  /** Werkzeug und Handschuh stehen im selben Licht wie das Bauwerk */
  light({ finished, colors, photo }: Look, air: THREE.Texture | null = null) {
    this.gloves.forEach((list, i) => { for (const m of list) m.visible = i === (photo ? 1 : 0); });
    this.scene.environment = photo ? air : null;
    this.scene.environmentIntensity = 0.9;
    this.shaft.color.set(photo ? 0x8c7252 : 0xa3a19d);
    this.grain.value = photo ? 1 : 0;
    this.steel.metalness = photo ? 1 : 0.55;
    this.steel.roughness = photo ? 0.16 : 0.26;
    this.sky.intensity = photo ? 0.5 : 2.2;
    this.key.color.set(finished ? colors.sun : 0xffffff);
    this.sky.color.set(finished ? colors.above : 0xf2f5f7);
    this.sky.groundColor.set(finished ? colors.below : 0x77736e);
  }

  swing() { this.t = 0; this.hit = 0; this.side = -this.side; }
  strike() { this.hit = 1; }

  update(dt: number, aspect: number, turnX: number, turnY: number, stride: number, moving: number, tool: ToolId, charge: number, ready = true, busy = false) {
    if (tool !== this.tool && this.draw >= 1) this.draw = 0;
    // Wechsel: altes Werkzeug sinkt weg, das neue kommt hoch
    this.draw = Math.min(1, this.draw + dt * 5);
    if (tool !== this.tool && this.draw > 0.5) { this.tool = tool; this.show(); }
    const round = this.loaded[this.tool];
    if (round) round.visible = ready || this.t < 0.12 * Number(this.tool === 'dynamit');
    const away = Math.sin(this.draw * Math.PI);

    this.t += dt;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.sway.x += (Math.max(-0.04, Math.min(0.04, turnX * 0.35)) - this.sway.x) * Math.min(1, dt * 12);
    this.sway.y += (Math.max(-0.03, Math.min(0.03, turnY * 0.35)) - this.sway.y) * Math.min(1, dt * 12);
    this.bob += (moving - this.bob) * Math.min(1, dt * 8);
    const m = MOVE[this.tool];
    const out = Math.min(1, this.t / m.out);
    const back = this.t < m.out ? 0 : ease(Math.min(1, (this.t - m.out) / m.back));
    const reach = out * (1 - back) * m.reach;
    const lift = this.t > m.out ? charge * (1 + Math.sin(this.t * 60) * 0.03 * charge) + m.lift * 0.18 * back : 0;
    const shiver = this.hit * Math.exp(-this.t * 22) * Math.sin(this.t * 210) * 0.05;
    const b = this.bob, hum = busy ? 0.0016 : 0;
    this.rig.position.set(
      m.rest[0] - reach * (m.rest[0] - 0.05) + this.sway.x + Math.sin(this.t * 131) * hum + Math.cos(stride * 1.65) * 0.006 * b,
      m.rest[1] + reach * (-0.073 - m.rest[1]) + lift * 0.07 - away * 0.2 + this.sway.y + Math.sin(this.t * 173) * hum + Math.abs(Math.sin(stride * 1.65)) * 0.008 * b,
      m.rest[2] - reach * 0.13 + lift * 0.05);
    const pitch = -reach * m.turn + lift * 0.85;
    for (const a of this.arms) a.rotation.x = pitch < 0 ? -pitch * 0.9 : -pitch * 0.5;
    this.rig.rotation.set((m.tilt ?? 0.32) + pitch + shiver, m.yaw + reach * (0.18 - m.yaw), this.side * reach * 0.35 * (1 - m.lift) + shiver * 0.6);
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}

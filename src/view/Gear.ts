import * as THREE from 'three';
import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Belt } from '../world/belts';
import type { Session } from '../world/Session';
import type { Look } from './looks';
import { ARM, dynamite, LED, LUGS, lugStep, robotArm, robotBody, robotLamps, robotLoad, rocket, TRACK, trackSpot } from './gearShapes';
import { kitMaterial, PAINT } from './kit';
import { BOOM, loaderBoom, loaderBucket, loaderLamps, loaderNose, loaderRear, loaderWheel, PIN, TUB, WHEEL } from './loaderShapes';

const CHARGES = 24, ROCKETS = 6, FRAME = 900, CLEATS = 520, ROLLERS = 420;
const UP = new THREE.Vector3(0, 1, 0), FRONT = new THREE.Vector3(0, 0, 1);
const { climb: CLIMB, rise: RISE } = balance.belt;

/** Raeumroboter, Foerderbaender, geklebtes Dynamit und fliegende Raketen. Liest nur aus der Welt. */
export class Gear {
  readonly group = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private body: THREE.InstancedMesh;
  private arm: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private load: THREE.InstancedMesh;
  private lugs: THREE.InstancedMesh;
  private charges: THREE.InstancedMesh;
  private leds: THREE.InstancedMesh;
  private rockets: THREE.InstancedMesh;
  private frame: THREE.InstancedMesh;
  private cleats: THREE.InstancedMesh;
  private rollers: THREE.InstancedMesh;
  /** Radlader: Heck, Vorderwagen, Lampen, Hubarm, Schaufel, Ladung und vier Raeder */
  private truck: Record<'rear' | 'nose' | 'lamp' | 'boom' | 'tub' | 'pile' | 'wheels', THREE.InstancedMesh>;
  /** Gefahrene Strecke je Roboter fuer den Kettenlauf */
  private driven: number[] = [];
  private seen: Vec3[] = [];
  private built = '';
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private e = new THREE.Euler();
  private c = new THREE.Color();

  constructor(look: Look) {
    const paint = this.keep(kitMaterial(look.finished ? look.colors.dust : 0xb5b5b3)), { colors } = look;
    const max = balance.nodes.raeumroboter.max;
    this.body = this.many(robotBody(), paint, max);
    this.arm = this.many(robotArm(), paint, max);
    const rubble = look.finished ? (look.place === 'park' ? [colors.plaster, colors.brick, colors.brick, colors.stone] : look.place === 'hyde' ? [0xb9cfc8, colors.blau, colors.wood, colors.weiss, colors.blei] : [colors.stone, colors.fresh]) : [0x9a9a98];
    this.load = this.many(robotLoad(rubble), paint, max);
    const glow = this.keep(new THREE.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0xcfe9ff, emissiveIntensity: 2.4, roughness: 0.3 }));
    this.lamps = this.many(robotLamps(), glow, max, false);
    this.truck = {
      rear: this.many(loaderRear(), paint, 1), nose: this.many(loaderNose(), paint, 1), lamp: this.many(loaderLamps(), glow, 1, false), boom: this.many(loaderBoom(), paint, 1),
      tub: this.many(loaderBucket(), paint, 1), pile: this.many(robotLoad(rubble, [2.05, 1.2, 0.56, 0.085], 90), paint, 1), wheels: this.many(loaderWheel(), paint, 4),
    };
    this.lugs = this.many(new THREE.BoxGeometry(TRACK.wide + 0.006, 0.022, 0.045), this.keep(new THREE.MeshStandardMaterial({ color: PAINT.rubber, roughness: 0.95 })), max * 2 * LUGS);
    this.charges = this.many(dynamite().build(), paint, CHARGES);
    this.leds = this.many(new THREE.SphereGeometry(0.0055, 8, 6), this.keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), CHARGES, false);
    this.tint(this.leds);
    this.rockets = this.many(rocket(), paint, ROCKETS);
    const metal = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.35 }));
    this.frame = this.many(new THREE.BoxGeometry(1, 1, 1), metal, FRAME);
    this.tint(this.frame);
    this.cleats = this.many(new THREE.BoxGeometry(0.44, 0.016, 0.03), this.keep(new THREE.MeshStandardMaterial({ color: 0x34373a, roughness: 0.9 })), CLEATS, false);
    this.rollers = this.many(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10).rotateZ(Math.PI / 2), this.keep(new THREE.MeshStandardMaterial({ color: PAINT.steel, roughness: 0.35, metalness: 0.8 })), ROLLERS);
  }

  private keep<T extends { dispose(): void }>(x: T) { this.trash.push(x); return x; }
  private many(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, shadow = true) {
    const mesh = this.keep(new THREE.InstancedMesh(this.keep(geo), mat, max));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.group.add(mesh);
    return mesh;
  }
  /** Farbe je Stueck von Anfang an, sonst entsteht beim ersten Gebrauch ein neuer Shader */
  private tint(mesh: THREE.InstancedMesh) { mesh.setColorAt(0, this.c.set(0xffffff)); }
  /** Nach dem Vorwaermen steht nichts mehr da, was es noch nicht gibt */
  warm(on: boolean) { for (const o of this.group.children) (o as THREE.InstancedMesh).count = on ? 1 : 0; if (!on) this.built = ''; }

  private put(mesh: THREE.InstancedMesh, i: number, m: THREE.Matrix4) { mesh.setMatrixAt(i, m); }
  private end(mesh: THREE.InstancedMesh, n: number) { mesh.visible = n > 0; mesh.count = n; if (n) mesh.instanceMatrix.needsUpdate = true; }

  update(alpha: number, time: number, session: Session) {
    this.robots(alpha, session);
    this.drive(alpha, session);
    this.explosives(alpha, time, session);
    const belts = session.belts(), key = belts.map((b) => `${b.chute}|${b.to}`).join();
    if (key !== this.built) { this.built = key; this.raise(belts); }
    this.run(belts, time);
  }

  private robots(alpha: number, { fleet: { list } }: Session) {
    let lugs = 0;
    list.forEach((r, i) => {
      const off = Math.atan2(Math.sin(r.yaw - r.yawFrom), Math.cos(r.yaw - r.yawFrom)), yaw = r.yawFrom + off * alpha;
      this.p.set(r.from[0] + (r.pos[0] - r.from[0]) * alpha, 0, r.from[2] + (r.pos[2] - r.from[2]) * alpha);
      const before = this.seen[i] ?? this.p.toArray(), step = Math.hypot(this.p.x - before[0], this.p.z - before[2]);
      this.driven[i] = (this.driven[i] ?? 0) + step;
      this.seen[i] = this.p.toArray() as Vec3;
      // Beim Anfahren und auf Schutt nickt der Rumpf ein wenig
      const nod = Math.sin(this.driven[i] * 9 + i) * 0.012 * Math.min(1, step * 40);
      this.m.compose(this.p, this.q.setFromEuler(this.e.set(nod, yaw, 0, 'YXZ')), this.s.set(1, 1, 1));
      this.put(this.body, i, this.m);
      this.put(this.lamps, i, this.m);
      const lift = r.lift * r.lift * (3 - 2 * r.lift);
      this.n.makeRotationX(-lift * 1.12).setPosition(...ARM);
      this.n.premultiply(this.m);
      this.put(this.arm, i, this.n);
      const fill = r.load > 0 ? 0.35 + 0.65 * r.fill : 0;
      this.n.multiply(new THREE.Matrix4().makeScale(Math.max(1e-4, 0.7 + 0.3 * fill), Math.max(1e-4, fill), Math.max(1e-4, 0.7 + 0.3 * fill)).setPosition(0, fill > 0 ? -0.44 : -50, 0.73));
      this.put(this.load, i, this.n);
      for (const side of [-1, 1]) for (let k = 0; k < LUGS; k++) {
        const [z, y, a] = trackSpot(k * lugStep - this.driven[i]);
        this.n.makeRotationX(a).setPosition(side * TRACK.x, y, z).premultiply(this.m);
        this.put(this.lugs, lugs++, this.n);
      }
    });
    for (const mesh of [this.body, this.lamps, this.arm, this.load]) this.end(mesh, list.length);
    this.end(this.lugs, lugs);
  }

  /** Sitz, Schaufel und Raeder des Radladers. Beim Lenken knickt der Vorderwagen ein. */
  private drive(alpha: number, { loader: l }: Session) {
    const { truck } = this;
    for (const mesh of Object.values(truck)) this.end(mesh, l ? (mesh === truck.wheels ? 4 : 1) : 0);
    if (!l) return;
    const off = Math.atan2(Math.sin(l.yaw - l.yawFrom), Math.cos(l.yaw - l.yawFrom)), roll = (l.way - l.speed * (1 - alpha) / 60) / WHEEL.r;
    // Im Leerlauf zittert der Motor, beim Fahren nickt der Rumpf
    const nod = Math.sin(l.way * 2.1) * 0.006 * Math.min(1, Math.abs(l.speed));
    this.p.set(l.from[0] + (l.pos[0] - l.from[0]) * alpha, 0, l.from[2] + (l.pos[2] - l.from[2]) * alpha);
    this.m.compose(this.p, this.q.setFromEuler(this.e.set(nod, l.yawFrom + off * alpha, 0, 'YXZ')), this.s.set(1, 1, 1));
    this.put(truck.rear, 0, this.m);
    const nose = new THREE.Matrix4().makeRotationY(-l.steer * 0.32).premultiply(this.m);
    this.put(truck.nose, 0, nose);
    this.put(truck.lamp, 0, nose);
    [WHEEL.back, WHEEL.front].forEach((z, i) => [-1, 1].forEach((s, k) => {
      this.n.makeRotationX(roll).setPosition(s * WHEEL.x, WHEEL.r, z).premultiply(i ? nose : this.m);
      this.put(truck.wheels, i * 2 + k, this.n);
    }));
    // Erst heben, dann kippen. Beladen haengt die Schaufel ein Stueck ueber dem Boden und nach hinten geneigt.
    const up = l.lift * l.lift * (3 - 2 * l.lift), carry = Math.min(1, l.fill * 3) * (1 - up), swing = -0.95 * up - 0.12 * carry;
    const boom = this.n.makeRotationX(swing).setPosition(...BOOM).premultiply(nose).clone();
    this.put(truck.boom, 0, boom);
    const tilt = -swing - 0.24 * carry + 1.05 * Math.max(0, (up - 0.55) / 0.45);
    const tub = this.n.makeRotationX(tilt).setPosition(...PIN).premultiply(boom).clone();
    this.put(truck.tub, 0, tub);
    const full = l.load > 0 ? 0.3 + 0.7 * l.fill : 0;
    this.put(truck.pile, 0, this.n.makeScale(0.8 + 0.2 * full, Math.max(1e-4, full), 0.8 + 0.2 * full).setPosition(0, full > 0 ? TUB.floor + 0.02 : -50, 0.44).premultiply(tub));
  }

  private explosives(alpha: number, time: number, { charges, rockets }: Session) {
    const n = Math.min(CHARGES, charges.length);
    for (let i = 0; i < n; i++) {
      // Mehrere an derselben Stelle ruecken nebeneinander
      let row = 0;
      for (let k = 0; k < i; k++) if (Math.hypot(...charges[k].pos.map((v, a) => v - charges[i].pos[a])) < 0.09) row++;
      const side = Math.ceil(row / 2) * (row % 2 ? 0.125 : -0.125);
      const c = charges[i], flat = Math.abs(c.normal[1]) > 0.7;
      this.q.setFromUnitVectors(FRONT, this.p.set(...c.normal));
      this.q.multiply(new THREE.Quaternion().setFromAxisAngle(FRONT, (((c.id * 37) % 11) - 5) * (flat ? 0.3 : 0.05)));
      this.m.compose(this.p.set(...c.pos), this.q, this.s.set(1, 1, 1));
      if (row) this.m.multiply(this.n.makeTranslation(side, 0.03 * (row % 2), 0));
      this.put(this.charges, i, this.m);
      this.n.makeTranslation(...LED).premultiply(this.m);
      this.put(this.leds, i, this.n);
      const lit = c.fuse === null ? (time * 1.4 + c.id * 0.2) % 1 < 0.18 : (time * 14) % 1 < 0.6;
      this.leds.setColorAt(i, lit ? this.c.setRGB(6, 0.25, 0.2) : this.c.setRGB(0.12, 0.01, 0.01));
    }
    this.end(this.charges, n);
    this.end(this.leds, n);
    if (this.leds.instanceColor) this.leds.instanceColor.needsUpdate = true;
    const flying = rockets.slice(0, ROCKETS);
    flying.forEach((r, i) => {
      this.q.setFromUnitVectors(this.p.set(0, 0, -1), new THREE.Vector3(...r.velocity).normalize());
      this.m.compose(this.p.set(...r.from).lerp(new THREE.Vector3(...r.pos), alpha), this.q, this.s.set(1, 1, 1));
      this.put(this.rockets, i, this.m);
    });
    this.end(this.rockets, flying.length);
  }

  /** Lage auf dem Band, `s` Meter von der Rutsche: Punkt und Steigung */
  private on(b: Belt, s: number, lift: number) {
    const up = Math.max(0, 1 - (s - b.from) / CLIMB), y = balance.belt.height - 0.06 + up * RISE + lift;
    this.p.set(b.chute[0] + b.dir[0] * s, y, b.chute[2] + b.dir[1] * s);
    this.q.setFromAxisAngle(UP, Math.atan2(b.dir[0], b.dir[1]));
    if (up > 0) this.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan2(RISE, CLIMB)));
    return this.m.compose(this.p, this.q, this.s.set(1, 1, 1));
  }

  private raise(belts: Belt[]) {
    let n = 0, rolls = 0;
    const part = (at: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number, hex: number) => {
      if (n >= FRAME) return;
      this.n.makeScale(w, h, d).setPosition(x, y, z).premultiply(at);
      this.frame.setMatrixAt(n, this.n);
      this.frame.setColorAt(n++, this.c.set(hex));
    };
    for (const b of belts) {
      const foot = b.from + CLIMB, slope = Math.hypot(CLIMB, RISE);
      for (const [mid, long] of [[b.from + CLIMB / 2, slope], [(foot + b.to) / 2, b.to - foot]]) {
        const at = this.on(b, mid, 0).clone();
        part(at, 0, 0, 0, 0.46, 0.014, long, PAINT.rubber);
        part(at, 0, -0.1, 0, 0.44, 0.01, long, PAINT.rubber);
        for (const s of [-1, 1]) { part(at, s * 0.262, -0.035, 0, 0.034, 0.13, long + 0.04, PAINT.green); part(at, s * 0.281, 0.012, 0, 0.012, 0.03, long, PAINT.cream); }
      }
      for (let s = b.from + 0.08; s <= b.to; s += 0.42) if (rolls >= ROLLERS) break; else this.rollers.setMatrixAt(rolls++, this.on(b, s, -0.048));
      for (let s = foot; s <= b.to + 0.01; s += 1.27) {
        const at = this.on(b, Math.min(b.to - 0.1, s), 0).clone(), high = balance.belt.height - 0.06;
        for (const side of [-1, 1]) { part(at, side * 0.262, -high / 2 - 0.04, 0, 0.04, high - 0.08, 0.05, PAINT.dark); part(at, side * 0.262, -high + 0.012, 0, 0.11, 0.024, 0.13, PAINT.dark); }
        part(at, 0, -high * 0.62, 0, 0.5, 0.03, 0.03, PAINT.dark);
      }
      // Antrieb und Stuetzen am oberen Ende
      const top = this.on(b, b.from + 0.42, 0).elements, high = top[13];
      const stand = new THREE.Matrix4().makeRotationY(Math.atan2(b.dir[0], b.dir[1])).setPosition(top[12], 0, top[14]);
      for (const side of [-1, 1]) part(stand, side * 0.262, high / 2 - 0.05, 0, 0.045, high - 0.06, 0.055, PAINT.dark);
      part(stand, 0, high * 0.45, 0, 0.5, 0.035, 0.035, PAINT.dark);
      part(stand, 0.36, high - 0.1, 0, 0.17, 0.19, 0.3, PAINT.green);
      part(stand, 0.36, high - 0.1, 0.16, 0.13, 0.14, 0.03, PAINT.dark);
    }
    this.end(this.frame, n);
    this.end(this.rollers, rolls);
    if (this.frame.instanceColor) this.frame.instanceColor.needsUpdate = true;
  }

  /** Mitnehmer laufen auf die Rutsche zu */
  private run(belts: Belt[], time: number) {
    let n = 0;
    const gap = 0.33, shift = (time * balance.belt.speed) % gap;
    for (const b of belts) for (let s = b.to - shift; s > b.from && n < CLEATS; s -= gap) this.put(this.cleats, n++, this.on(b, s, 0.014));
    this.end(this.cleats, n);
  }

  dispose() { for (const t of this.trash) t.dispose(); }
}

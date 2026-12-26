import RAPIER from '@dimforge/rapier3d-compat';
import balance from '../data/balance.json';
import type { Material, Vec3 } from '../sim/part';
import type { Rng } from '../sim/rng';
import type { CollapseClusterEvent, StructuralPart } from '../sim/statics/StructuralGraph';
import type { WorldEvent } from './events';
import { add, axisAngle, cross, rotate, scale, sub, turn, upright, type Quat } from './math';
import type { Site } from './site';

const P = balance.physics;
const DENSITY = P.density;
/** Spalt zwischen Nachbarn, damit frisch geloeste Koerper nicht im Kontakt starten */
const GAP = 0.012;

const DISC = Math.sqrt(Math.PI) / 2;

const GROUND = 1, PART = 2, PIECE = 4, CLUSTER = 8, PLAYER = 16, VEHICLE = 32;
const groups = (is: number, meets: number) => (is << 16) | meets;
export const SOLID = groups(PLAYER, GROUND | PART);
/** Der Spieler laeuft auch nicht durch den Radlader */
export const WALLS = groups(PLAYER, GROUND | PART | VEHICLE);
const SHOT = groups(PLAYER | PART, GROUND | PART | PIECE);

export interface Piece { offset: Vec3; half: Vec3; substance: number; material: Material; part: number; round?: boolean;
  /** Anteil des Quaders, der wirklich aus Material besteht */
  fill?: number;
  /** Drehung um die Hochachse im Verband. Lose Brocken tragen sie schon in ihrer Lage. */
  yaw?: number;
  /** Mitte des Brockens im heilen Bauteil, nur fuer die Anzeige */
  within?: Vec3 }

export interface Debris {
  readonly id: number;
  readonly kind: 'cluster' | 'piece';
  readonly body: RAPIER.RigidBody;
  pieces: Piece[];
  /** Nur bei Verbaenden: ein Kollisionskoerper je Teil, gleiche Reihenfolge wie `pieces` */
  colliders: RAPIER.Collider[];
  substance: number;
  mass: number;
  readonly chain: number;
  readonly roof: boolean;
  /** Viel hoeher als breit: legt sich um wie ein gefaellter Baum */
  readonly tall: boolean;
  age: number;
  still: number;
  struck: number;
  speed: number;
  velocity: Vec3;
  spin: Vec3;
  /** Lage im vorigen und aktuellen Schritt, damit das Bild dazwischen glaetten kann */
  from: { pos: Vec3; rot: Quat };
  to: { pos: Vec3; rot: Quat };
}

export interface PhysicsOutput {
  events: WorldEvent[];
  heaps: { pos: Vec3; amount: number; chain: number; copper: boolean }[];
  /** Stehende Teile, die ein Verband im Fall zermalmt */
  crushed: { part: number; chain: number }[];
}

export const initPhysics = () => RAPIER.init();

const shape = (half: Vec3, round = false) => (round ? RAPIER.ColliderDesc.cylinder(half[1], half[0]) : RAPIER.ColliderDesc.cuboid(...half));
const vec = (v: Vec3) => ({ x: v[0], y: v[1], z: v[2] });
const quat = (q: Quat) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });
const arr = (v: { x: number; y: number; z: number }): Vec3 => [v.x, v.y, v.z];

export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly debris: Debris[] = [];
  private queue = new RAPIER.EventQueue(true);
  private partColliders = new Map<number, RAPIER.Collider>();
  private partOf = new Map<number, number>();
  private debrisOf = new Map<number, Debris>();
  private nextId = 1;
  private parts: readonly StructuralPart[];
  private crushable = new Set<number>();
  /** Figuren, die noch oben stehen. Fuer sie bleiben Plaetze unter dem Koerperlimit frei. */
  private aloft = new Set<number>();
  private doors: RAPIER.Collider[] = [];
  private tall = new Set<number>();
  private vehicle: RAPIER.Collider | null = null;

  /** Fester Klotz, der nicht zum Bauwerk gehoert */
  readonly addSolid: (pos: Vec3, half: Vec3) => void;

  constructor(parts: readonly StructuralPart[], site: Site, private rng: Rng, dt: number) {
    this.parts = parts;
    this.world = new RAPIER.World({ x: 0, y: -P.gravity, z: 0 });
    this.world.timestep = dt;
    const fixed = (pos: Vec3, half: Vec3, group: number, round = false, yaw = 0) => this.world.createCollider(
      shape(half, round).setTranslation(...pos).setRotation(quat(upright(yaw))).setFriction(0.9).setCollisionGroups(group));
    const ground = groups(GROUND, PIECE | CLUSTER | PLAYER);
    this.addSolid = (pos, half) => { fixed(pos, half, ground); };
    fixed([0, -1, 0], [400, 1, 400], ground);
    for (const p of site.props) {
      const tall: Vec3 = p.kind === 'zaun' || p.kind === 'parktor' ? [0, 3, 0] : [0, 0, 0];
      const c = fixed(add(p.pos, tall), add(p.half, tall), ground);
      if (tall[1]) this.tall.add(c.handle);
      if (p.kind === 'parktor') this.doors.push(c);
    }
    for (const p of parts) {
      if (p.state === 'destroyed') continue;
      if (this.isFigure(p.id)) this.aloft.add(p.id);
      const c = fixed(p.pos, sub(p.halfExtents, [GAP / 2, GAP / 2, GAP / 2]), groups(PART, PIECE | CLUSTER | PLAYER), p.round, p.yaw);
      this.partColliders.set(p.id, c);
      this.partOf.set(c.handle, p.id);
      if (!p.row) this.crushable.add(p.id);
    }
  }

  /** Fahrzeug, das nur dem Spieler im Weg steht. `null` nimmt es heraus. */
  parkVehicle(at: { pos: Vec3; yaw: number; half: Vec3 } | null) {
    if (this.vehicle) this.world.removeCollider(this.vehicle, false);
    this.vehicle = at && this.world.createCollider(shape(at.half).setTranslation(at.pos[0], at.half[1], at.pos[2])
      .setRotation({ x: 0, y: Math.sin(at.yaw / 2), z: 0, w: Math.cos(at.yaw / 2) }).setCollisionGroups(groups(VEHICLE, PLAYER)));
  }

  dispose() {
    this.queue.free();
    this.world.free();
    this.debris.length = 0;
  }

  openDoors() { for (const c of this.doors.splice(0)) this.world.removeCollider(c, false); }

  private isFigure(part: number) { return this.parts[part].kind === 'figur'; }
  private full() { return this.debris.length >= P.maxBodies - this.aloft.size; }

  dynamicCount() { return this.debris.length; }
  speed(d: Debris) { return Math.hypot(...arr(d.body.linvel())); }

  removePart(id: number) {
    const c = this.partColliders.get(id);
    if (!c) return;
    this.partOf.delete(c.handle);
    this.partColliders.delete(id);
    const p = this.parts[id];
    this.world.removeCollider(c, true);
    this.wakeNear(p.pos, Math.hypot(...p.halfExtents) + 0.5);
  }

  private wakeNear(pos: Vec3, radius: number) {
    for (const d of this.debris) {
      const t = d.body.translation();
      const reach = radius + Math.hypot(...d.pieces[0].half) + (d.kind === 'cluster' ? 10 : 0);
      if (Math.hypot(t.x - pos[0], t.y - pos[1], t.z - pos[2]) < reach) d.body.wakeUp();
    }
  }

  // Koerper erzeugen

  private spawn(kind: Debris['kind'], pos: Vec3, rot: Quat, pieces: Piece[], velocity: Vec3, spin: Vec3, chain: number, roof: boolean) {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...pos).setRotation({ x: rot[0], y: rot[1], z: rot[2], w: rot[3] })
      .setLinvel(...velocity).setAngvel(vec(spin)).setAngularDamping(kind === 'piece' ? 0.6 : 0.05).setCcdEnabled(kind === 'piece'));
    const cluster = kind === 'cluster';
    // Verbaende schieben lose Brocken beiseite, statt auf ihnen liegen zu bleiben
    if (cluster) body.setDominanceGroup(1);
    let mass = 0;
    const colliders: RAPIER.Collider[] = [];
    for (const p of pieces) {
      // Lose Scheiben rechnen als flaechengleiche Quader, echte Zylinder kosten zu viel
      const slim = p.round && !cluster ? DISC : 1;
      const half = p.half.map((h, k) => Math.max(0.02, h * (k === 1 ? 1 : slim) - GAP / 2)) as unknown as Vec3;
      mass += 8 * p.half[0] * p.half[1] * p.half[2] * DENSITY[p.material] * (p.fill ?? 1);
      const desc = shape(half, cluster && p.round).setTranslation(...p.offset).setRotation(quat(upright(p.yaw))).setDensity(DENSITY[p.material] * (p.fill ?? 1))
        .setFriction(0.75).setRestitution(cluster ? 0 : 0.12)
        .setCollisionGroups(cluster ? groups(CLUSTER, GROUND | PART | PIECE) : groups(PIECE, GROUND | PART | PIECE | CLUSTER | PLAYER));
      if (cluster) desc.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS);
      const c = this.world.createCollider(desc, body);
      if (cluster) colliders.push(c);
    }
    const lage = { pos, rot };
    const d: Debris = {
      id: this.nextId++, kind, body, pieces, colliders, mass, chain, roof, tall: cluster && this.slender(pieces), substance: pieces.reduce((a, p) => a + p.substance, 0),
      age: 0, still: 0, struck: 0, speed: 0, velocity, spin, from: lage, to: lage,
    };
    for (let i = 0; i < body.numColliders(); i++) {
      const c = body.collider(i);
      if (cluster) c.setContactForceEventThreshold(mass * P.gravity * 0.02);
      this.debrisOf.set(c.handle, d);
    }
    this.debris.push(d);
    return d;
  }

  private slender(pieces: Piece[]) {
    const size = [0, 1, 2].map((k) => Math.max(...pieces.map((p) => p.offset[k] + p.half[k])) - Math.min(...pieces.map((p) => p.offset[k] - p.half[k])));
    return size[1] > P.fellHeight && size[1] > P.fellRatio * Math.max(size[0], size[2]);
  }
  /** Der Fuss eines fallenden Turms setzt lange vor der Spitze auf. Solange er sich noch neigt, ist das kein Aufschlag. */
  private falling(d: Debris) {
    const [x, , z] = d.to.rot;
    return d.tall && d.age < P.fellAge && 1 - 2 * (x * x + z * z) > P.fellCos && (d.age < 2 || Math.hypot(d.spin[0], d.spin[2]) > P.fellSpin);
  }

  private remove(d: Debris) {
    for (let i = 0; i < d.body.numColliders(); i++) this.debrisOf.delete(d.body.collider(i).handle);
    this.world.removeRigidBody(d.body);
    this.debris.splice(this.debris.indexOf(d), 1);
  }

  /** Ein geloester Verband wird genau ein Koerper und uebernimmt die sichtbare Schieflage */
  addCluster(event: CollapseClusterEvent, substanceOf: (id: number) => number, chain: number, out: PhysicsOutput) {
    const parts = event.parts.map((id) => this.parts[id]);
    for (const p of parts) this.removePart(p.id);
    const mass = parts.reduce((a, p) => a + p.mass, 0);
    const centre = parts.reduce<Vec3>((a, p) => add(a, scale(p.pos, p.mass / mass)), [0, 0, 0]);
    const pieces = parts.map((p) => ({
      offset: sub(p.pos, centre), half: p.halfExtents, substance: substanceOf(p.id), material: p.material, part: p.id, round: p.round, fill: p.fill, yaw: p.yaw,
    }));
    const { sag } = event;
    const rot = sag ? axisAngle(sag.axis, sag.angle) : ([0, 0, 0, 1] as Quat);
    const pos = sag ? add(sag.pivot, rotate(rot, sub(centre, sag.pivot))) : centre;
    const spin = sag ? scale(sag.axis, sag.rate) : ([0, 0, 0] as Vec3);
    const velocity = sag ? cross(spin, sub(pos, sag.pivot)) : ([0, 0, 0] as Vec3);
    if (parts.length === 1 && this.isFigure(parts[0].id)) { this.drop(pieces[0], pos, rot, velocity, spin, chain); return null; }
    if (this.full() && (parts.length === 1 || !this.makeRoom(out))) { this.pulverise(pieces, pos, rot, chain, out); return null; }
    const roof = parts.some((p) => p.unit !== null);
    // Einzelteile fallen gleich als Truemmer
    if (parts.length === 1) { this.scatter(pieces, pos, rot, velocity, spin, chain, 0.25, out); return null; }
    return this.spawn('cluster', pos, rot, pieces, velocity, spin, chain, roof);
  }

  /** Ein ganzer Verband ist wichtiger als ein Splitter: Der kleinste lose Brocken wird dafuer gleich zum Haufen */
  private makeRoom(out: PhysicsOutput) {
    let least: Debris | null = null;
    for (const d of this.debris) if (d.kind === 'piece' && !this.isFigure(d.pieces[0].part) && (!least || d.substance < least.substance)) least = d;
    if (!least) return false;
    const { pieces, to, chain } = least;
    this.remove(least);
    this.pulverise(pieces, to.pos, to.rot, chain, out);
    return true;
  }

  /** Zerlegt Bauteile in handliche Brocken. Was ueber dem Limit liegt, wird sofort Staub und Haufen. */
  scatter(pieces: Piece[], pos: Vec3, rot: Quat, velocity: Vec3, spin: Vec3, chain: number, burst: number, out: PhysicsOutput) {
    for (const piece of pieces) {
      this.aloft.delete(piece.part);
      if (piece.material === 'glas') { this.pulverise([piece], pos, rot, chain, out); continue; }
      const n = piece.half.map((h) => Math.max(1, Math.round((2 * h) / P.fragmentSize)));
      // Saeulentrommeln brechen in runde Scheiben
      if (piece.round) n[0] = n[2] = 1;
      // Eisen verbiegt sich eher, als dass es zersplittert
      const most = piece.material === 'eisen' ? P.ironFragments : Math.max(P.fragmentsPerPart, Math.ceil(Math.max(...piece.half) / P.fragmentLength));
      while (n[0] * n[1] * n[2] > most) n[n.indexOf(Math.max(...n))]--;
      const cuts = n.map((count, k) => {
        const at = [-piece.half[k]];
        for (let i = 1; i < count; i++) at.push(piece.half[k] * ((2 * (i + (this.rng() - 0.5) * 0.45)) / count - 1));
        return [...at, piece.half[k]];
      });
      const volume = 8 * piece.half[0] * piece.half[1] * piece.half[2], own = upright(piece.yaw), lie = piece.yaw ? turn(rot, own) : rot;
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
        const lo = [cuts[0][i], cuts[1][j], cuts[2][k]], hi = [cuts[0][i + 1], cuts[1][j + 1], cuts[2][k + 1]];
        const half = lo.map((v, a) => (hi[a] - v) / 2) as unknown as Vec3;
        const within = lo.map((v, a) => (hi[a] + v) / 2) as unknown as Vec3;
        const local = add(piece.offset, piece.yaw ? rotate(own, within) : within);
        const world = rotate(rot, local);
        const substance = (piece.substance * 8 * half[0] * half[1] * half[2]) / volume;
        const at = add(pos, world);
        const small: Piece = { ...piece, offset: [0, 0, 0], half, substance, within, yaw: undefined };
        if (this.full()) { this.pulverise([small], at, rot, chain, out); continue; }
        const kick: Vec3 = [(this.rng() - 0.5) * burst * 2, this.rng() * burst, (this.rng() - 0.5) * burst * 2];
        const turn: Vec3 = [(this.rng() - 0.5) * burst * 2, (this.rng() - 0.5) * burst * 2, (this.rng() - 0.5) * burst * 2];
        this.spawn('piece', at, lie, [small], add(add(velocity, cross(spin, world)), kick), add(spin, turn), chain, false);
      }
    }
  }

  /** Eine Figur faellt im Ganzen und zerbricht erst, wenn sie eine Weile gelegen hat */
  private drop(piece: Piece, pos: Vec3, rot: Quat, velocity: Vec3, spin: Vec3, chain: number) {
    this.aloft.delete(piece.part);
    const within: Vec3 = [0, 0, 0];
    this.spawn('piece', pos, rot, [{ ...piece, offset: [0, 0, 0], within }], velocity, spin, chain, false);
  }

  /** Loest die Figuren aus einem fallenden Verband, der ohne sie weiterfaellt */
  private tear(d: Debris, out: PhysicsOutput) {
    const { pos, rot } = d.to, torn = d.pieces.filter((p) => this.isFigure(p.part));
    if (!torn.length) return;
    for (const p of torn) {
      const i = d.pieces.indexOf(p), arm = rotate(rot, p.offset);
      this.debrisOf.delete(d.colliders[i].handle);
      this.world.removeCollider(d.colliders[i], true);
      d.colliders.splice(i, 1);
      d.pieces.splice(i, 1);
      d.substance -= p.substance;
      d.mass -= this.parts[p.part].mass;
      const turn: Vec3 = [(this.rng() - 0.5) * 1.6, (this.rng() - 0.5) * 1.2, (this.rng() - 0.5) * 1.6];
      this.drop(p, add(pos, arm), rot, add(d.velocity, cross(d.spin, arm)), add(d.spin, turn), d.chain);
    }
    out.events.push({ type: 'torn', pos: add(pos, rotate(rot, torn[0].offset)), figures: torn.length });
  }

  private pulverise(pieces: Piece[], pos: Vec3, rot: Quat, chain: number, out: PhysicsOutput) {
    for (const p of pieces) {
      const at = add(pos, rotate(rot, p.offset));
      this.aloft.delete(p.part);
      out.heaps.push({ pos: at, amount: p.substance, chain, copper: this.isFigure(p.part) });
      out.events.push({ type: 'settle', pos: at, size: Math.max(...p.half), copper: this.isFigure(p.part) });
    }
  }

  // Schritt

  step(dt: number, out: PhysicsOutput) {
    for (const d of this.debris) {
      d.velocity = arr(d.body.linvel());
      d.spin = arr(d.body.angvel());
    }
    this.world.step(this.queue);

    // Erst nur einsammeln, erst danach Koerper aendern
    const contacts = new Map<Debris, { ground: number; parts: Map<number, number> }>();
    this.queue.drainContactForceEvents((e) => {
      const a = this.debrisOf.get(e.collider1()), b = this.debrisOf.get(e.collider2());
      for (const [d, other] of [[a, e.collider2()], [b, e.collider1()]] as const) {
        if (d?.kind !== 'cluster') continue;
        const c = contacts.get(d) ?? { ground: 0, parts: new Map() };
        contacts.set(d, c);
        const force = e.totalForceMagnitude();
        const part = this.partOf.get(other);
        if (part !== undefined) c.parts.set(part, (c.parts.get(part) ?? 0) + force);
        else if (!this.debrisOf.has(other)) c.ground += force;
      }
    });
    this.queue.drainCollisionEvents(() => {});

    for (const d of [...this.debris]) {
      d.age += dt;
      const t = d.body.translation(), r = d.body.rotation();
      d.from = d.to;
      d.to = { pos: arr(t), rot: [r.x, r.y, r.z, r.w] };
      const before = Math.hypot(...d.velocity);
      d.speed = Math.hypot(...arr(d.body.linvel()));
      if (d.kind === 'cluster') this.updateCluster(d, contacts.get(d), before, dt, out);
      else {
        const copper = this.isFigure(d.pieces[0].part), top = copper ? P.figureSpeed : P.maxPieceSpeed;
        if (d.speed > top) d.body.setLinvel(vec(scale(arr(d.body.linvel()), top / d.speed)), true);
        if (before - d.speed > 1.6 && before > 2.2) {
          out.events.push({ type: 'land', pos: d.to.pos, speed: before, size: Math.max(...d.pieces[0].half), material: d.pieces[0].material, copper });
        }
        this.settle(d, dt, out);
      }
    }
  }

  private updateCluster(d: Debris, contact: { ground: number; parts: Map<number, number> } | undefined,
    before: number, dt: number, out: PhysicsOutput) {
    if (d.struck > 0) d.struck += dt;
    const limit = P.impactFactor * d.mass * P.gravity;
    let desk = false;
    if (contact && d.age > P.impactGrace) {
      let plough = false;
      for (const [id, force] of contact.parts) {
        const p = this.parts[id];
        // Stuetzen halten, bis der Verband ueber sie abgekippt und unten aufgeschlagen ist
        const gives = this.crushable.has(id) ? p.mass < d.mass * P.crushMassRatio : d.struck > 0 && force > limit * P.crushForce;
        // Nach dem Aufschlag tragen duenne Mauern auch das ruhende Gewicht nicht mehr
        if (!gives || (before < P.crushMinSpeed && force < limit * (d.struck > 0 ? P.crushForce : 1))) continue;
        out.crushed.push({ part: id, chain: d.chain });
        plough = true;
        d.still = 0;
        if (p.kind === 'moebel') desk = true;
      }
      if (contact.ground > limit && d.struck === 0 && !this.falling(d)) {
        d.struck = dt;
        out.events.push({ type: 'impact', pos: this.lowest(d), half: this.extent(d), mass: d.mass, speed: before, roof: d.roof, first: true, substance: d.substance });
        this.tear(d, out);
        if (this.shedLegs(d, out)) return;
      } else if (plough && !desk) {
        d.body.setLinvel(vec(scale(d.velocity, P.crushSlowdown)), true);
        d.body.setAngvel(vec(scale(d.spin, P.crushSlowdown)), true);
      }
    }
    const resting = d.speed < P.clusterRestSpeed ? (d.still += dt) > P.clusterRestSeconds : ((d.still = 0), false);
    if (desk || d.struck > P.clusterHold || (!this.falling(d) && (resting || d.age > (d.tall ? P.fellAge : P.maxAge)))) this.shatter(d, before, out);
  }

  /** Setzt ein Haus samt Stuetzen auf, zerbrechen die Stuetzen und das starre Dach faellt im Ganzen weiter */
  private shedLegs(d: Debris, out: PhysicsOutput) {
    const rigid = d.pieces.filter((p) => this.parts[p.part].unit !== null);
    if (!rigid.length || rigid.length === d.pieces.length) return false;
    const weight = (p: Piece) => this.parts[p.part].mass;
    const total = rigid.reduce((a, p) => a + weight(p), 0);
    const centre = rigid.reduce<Vec3>((a, p) => add(a, scale(p.offset, weight(p) / total)), [0, 0, 0]);
    const legs = d.pieces.filter((p) => !rigid.includes(p));
    const arm = rotate(d.to.rot, centre);
    const { pos, rot } = d.to;
    this.remove(d);
    this.spawn('cluster', add(pos, arm), rot, rigid.map((p) => ({ ...p, offset: sub(p.offset, centre) })), add(d.velocity, cross(d.spin, arm)), d.spin, d.chain, true);
    this.scatter(legs, pos, rot, d.velocity, d.spin, d.chain, 1.4, out);
    return true;
  }

  private shatter(d: Debris, speed: number, out: PhysicsOutput) {
    this.tear(d, out);
    const half = this.extent(d);
    out.events.push({ type: 'impact', pos: this.lowest(d), half, mass: d.mass, speed: Math.max(speed, 2), roof: d.roof, first: false, substance: d.substance });
    const v = arr(d.body.linvel()), w = arr(d.body.angvel());
    this.remove(d);
    this.scatter(d.pieces, d.to.pos, d.to.rot, v, w, d.chain, 1.1, out);
  }

  private extent(d: Debris): Vec3 {
    const half = [0, 0, 0];
    for (const p of d.pieces) {
      const c = rotate(d.to.rot, p.offset);
      for (let k = 0; k < 3; k++) half[k] = Math.max(half[k], Math.abs(c[k]) + Math.max(...p.half) * 0.7);
    }
    return half as unknown as Vec3;
  }
  private lowest(d: Debris): Vec3 {
    let low: Vec3 = d.to.pos;
    for (const p of d.pieces) {
      const c = add(d.to.pos, rotate(d.to.rot, p.offset));
      if (c[1] < low[1]) low = c;
    }
    return [low[0], Math.max(0.05, low[1] - 0.3), low[2]];
  }

  private settle(d: Debris, dt: number, out: PhysicsOutput) {
    const calm = d.speed < P.settleSpeed;
    d.still = calm ? d.still + dt : 0;
    const lost = d.to.pos[1] < -3, [piece] = d.pieces, copper = this.isFigure(piece.part);
    const whole = copper && piece.half.every((h, k) => h === this.parts[piece.part].halfExtents[k]);
    if (d.still < (whole ? P.figureRestSeconds : P.settleSeconds) && !lost && !(d.age > (whole ? P.figureMaxAge : P.maxAge) && d.speed < 0.6)) return;
    if (whole && !lost) {
      // Ein Wrack zerfaellt laengs in drei Haufen
      const long = piece.half.indexOf(Math.max(...piece.half)), half = piece.half.map((h, k) => (k === long ? h / 3 : h)) as unknown as Vec3;
      this.remove(d);
      this.pulverise([-1, 0, 1].map((i) => ({ ...piece, half, substance: piece.substance / 3, offset: half.map((h, k) => (k === long ? 2 * i * h : 0)) as unknown as Vec3 })), d.to.pos, d.to.rot, d.chain, out);
      this.wakeNear(d.to.pos, Math.hypot(...piece.half) + 0.3);
      return;
    }
    const { half } = piece;
    const pos: Vec3 = [d.to.pos[0], Math.max(0.05, d.to.pos[1]), d.to.pos[2]];
    out.heaps.push({ pos, amount: d.substance, chain: d.chain, copper });
    out.events.push({ type: 'settle', pos, size: Math.max(...half), copper });
    this.remove(d);
    this.wakeNear(pos, Math.hypot(...half) + 0.3);
  }

  /** Der Vorschlaghammer schleudert geloeste Brocken weg */
  shove(at: Vec3, dir: Vec3, radius: number, speed: number) {
    for (const d of this.debris) {
      if (d.kind !== 'piece' || Math.hypot(...sub(d.to.pos, at)) > radius) continue;
      d.body.setLinvel(vec(add(arr(d.body.linvel()), [dir[0] * speed, Math.max(0.25, dir[1]) * speed * 0.6, dir[2] * speed])), true);
      d.still = 0;
    }
  }

  /** Druckwelle: Lose Brocken fliegen vom Mittelpunkt weg, nah staerker als am Rand */
  burst(at: Vec3, radius: number, speed: number) {
    for (const d of this.debris) {
      if (d.kind !== 'piece') continue;
      const away = sub(d.to.pos, at), far = Math.hypot(...away);
      if (far > radius) continue;
      const push = speed * (1 - far / radius), k = push / Math.max(0.3, far);
      d.body.setLinvel(vec(add(arr(d.body.linvel()), [away[0] * k, Math.abs(away[1]) * k + push * 0.45, away[2] * k])), true);
      d.still = 0;
    }
  }

  // Abfragen

  /** Flugbahn eines Geschosses: erster Treffer auf Boden, Bauteil oder Brocken. Den unsichtbaren Teil des Zauns gibt es fuer Geschosse nicht. */
  trace(from: Vec3, dir: Vec3, way: number): Vec3 | null {
    const hit = this.world.castRay(new RAPIER.Ray(vec(from), vec(dir)), way, true, undefined, SHOT, undefined, undefined, (c) => !this.tall.has(c.handle));
    return hit ? add(from, scale(dir, hit.timeOfImpact)) : null;
  }

  /** Hoehe der naechsten festen Flaeche unter einem Punkt */
  surfaceBelow(pos: Vec3) {
    const hit = this.world.castRay(new RAPIER.Ray(vec(add(pos, [0, 0.12, 0])), { x: 0, y: -1, z: 0 }), 60, true, undefined, SOLID);
    return hit ? pos[1] + 0.12 - hit.timeOfImpact : 0;
  }
  /** Auf duennen Stuetzen, Traegern und Scheiben bleibt nichts liegen: wohin der Schutt daneben faellt, sonst `null` */
  slipOff(pos: Vec3): Vec3 | null {
    const hit = this.world.castRay(new RAPIER.Ray(vec(add(pos, [0, 0.12, 0])), { x: 0, y: -1, z: 0 }), 0.5, true, undefined, SOLID);
    const id = hit ? this.partOf.get(hit.collider.handle) : undefined, p = id === undefined ? null : this.parts[id];
    if (!p || p.material === 'stein') return null;
    const [w, , d] = p.halfExtents, axis = w < d ? 0 : 2, half = p.halfExtents[axis];
    if (half > balance.physics.ledge) return null;
    const side = pos[axis] < p.pos[axis] ? -1 : 1, to: [number, number, number] = [pos[0], pos[1], pos[2]];
    to[axis] = p.pos[axis] + side * (half + 0.2);
    return to;
  }
  /** Erstes stehendes Teil im Blick */
  aim(eye: Vec3, dir: Vec3, reach: number) {
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(vec(eye), vec(dir)), reach, true, undefined, SOLID);
    if (!hit) return null;
    const part = this.partOf.get(hit.collider.handle);
    return part === undefined ? null : { part, pos: add(eye, scale(dir, hit.timeOfImpact)), normal: arr(hit.normal) };
  }
  /** Koerper mit Kontaktkette zum Boden oder zu etwas Stehendem */
  anchoredBodies() {
    const near = new Map<Debris, Debris[]>();
    const anchored = new Set<number>();
    const open: Debris[] = [];
    for (const d of this.debris) {
      const list: Debris[] = [];
      let fixed = false;
      for (let i = 0; i < d.body.numColliders(); i++) {
        const c = d.body.collider(i);
        this.world.contactPairsWith(c, (o) => {
          const other = this.debrisOf.get(o.handle);
          let touching = false;
          this.world.contactPair(c, o, (m) => { touching ||= m.numContacts() > 0; });
          if (!touching) return;
          if (other) list.push(other); else fixed = true;
        });
      }
      near.set(d, list);
      if (fixed) { anchored.add(d.id); open.push(d); }
    }
    for (let i = 0; i < open.length; i++) for (const [d, list] of near) {
      if (!anchored.has(d.id) && list.includes(open[i])) { anchored.add(d.id); open.push(d); }
    }
    return anchored;
  }
}

import * as THREE from 'three';
import balance from '../data/balance.json';
import type { Material } from '../sim/part';
import type { StructuralPart } from '../sim/statics/StructuralGraph';
import type { Piece as DebrisPiece } from '../world/PhysicsWorld';
import type { Session } from '../world/Session';
import { Arches } from './Arches';
import { BlockMesh, columnGeometry, createBlockMaterial } from './blockMaterial';
import { crystal, signed, TRIFLES } from './conservatory';
import { createCrystal, createGlass, glazing, lay, type Slat } from './panes';
import { FIGURES, glyph, type Decor } from './decor';
import type { Look } from './looks';
import { SHAFT } from './ornament';
import { core, outfit } from './pavilion';
import { boulder, splinter } from './boulder';
import { Carpet } from './Carpet';
import { BUILT_SURFACES, createCaster, createSandstone, rock, type Surface } from './sandstone';
import { shapeGeometry, SHAPES, type Fabric, type ShapeId } from './shapes';

/** Raumbedarf von liegendem Schutt je Substanz */
const BULK = 0.0105;
/** Bis zu diesem Verhaeltnis von Mauerwerk zu Substanz gilt `BULK` unveraendert */
const DENSE = 0.005;
/** Groesser wird kein Brocken, auch nicht im groessten Haufen */
const HUGE = 3.5;
/** Mit Aufnahmen ist kein Brocken groesser, und kein Haufen reicht dem Spieler ueber die Brust. Grosse Haufen werden breiter statt hoeher. */
const STONE = 0.8, CHEST = 0.95;
/** Laenge eines einzelnen Ziegels im Schutt */
const BRICK = 0.3;

export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Ein Element der Verkleidung, fertig gerechnet gegen die Mitte seines Bauteils */
interface Piece { mesh: BlockMesh; at: THREE.Matrix4; taper: readonly [number, number]; sides: number; paint: THREE.Color | null; signed: boolean; from: readonly [number, number, number] }
/** Ein fertig gerechneter Schuttkegel auf Hoehe null */
interface Rock { at: THREE.Matrix4; tone: number | THREE.Color; seed: number; scrap: boolean; cut: number;
  /** Einzelner Ziegel, vierkantig statt Bruchstein */
  brick?: boolean;
  /** Rollt ueber die Kante: Versatz bis zu der Stelle, wo er liegen bleibt */
  roll?: readonly [number, number, number];
  /** Krume: kommt zuletzt und wirft im grossen Schutt keinen Schatten */
  crumb?: boolean;
  /** Flacher Kern unter einem grossen Haufen, nur am Boden */
  core?: boolean }
interface Cone { ration: number; amount: number; copper: number; rocks: Rock[]; seen: number; foot: number;
  /** Auf welcher Hoehe und bei wie vielen stehenden Teilen der Halt geprueft wurde, und wie weit die Brocken schon gerollt sind */
  laid: string; slid: number }
/** So viele Haufen je Bild pruefen, ob ihre Brocken noch aufliegen */
const RELAY = 3;
/** Liegen mehr als `CASTING` Brocken da, werfen die unter `CRUMB` Metern keinen Schatten mehr. Sonst sprengt ein Einsturz das Dreiecksbudget. */
const CRUMB = 0.4, CASTING = 2600;
/** So viele Plaetze bleiben fuer Schutt im Flug, auch wenn sonst alles voll liegt */
const AIRBORNE = 300;
/** Brocken je grossem Haufen: Je mehr Haufen liegen, desto weniger bekommt jeder, zusammen hoechstens `LYING` */
const RATIONS = [60, 44, 32, 24, 18], LYING = 5200;
/** Platz fuer die Bruchstuecke je Figur */
const SPLIT = 1 + balance.physics.fragmentsPerPart;
const SURFACES: Record<Fabric, Surface> = { stein: 'profil', metall: 'bronze', quader: 'quader', trommel: 'trommel', putz: 'putz', ziegel: 'ziegel', holz: 'holz', lack: 'lack', anstrich: 'anstrich', glas: 'anstrich', kristall: 'anstrich' };
/** Diese Stoffe zeichnet `createCrystal`, ohne Vorlauf in die Tiefe */
const SEE_THROUGH: ReadonlySet<Fabric> = new Set(['glas', 'kristall']);

/** Ein Brocken im gemischten Schutt. `cut` waehlt die Bruchflaeche im Shader: 2 Stein und Putz, 3 Mauerwerk mit Fugen, 4 Holz, 5 bemaltes Eisen, 6 Glas. */
export interface Grit { color: THREE.Color; cut: 2 | 3 | 4 | 5 | 6; form: readonly [number, number, number]; brick?: boolean }
/** Was vom Kassenhaus uebrig bleibt: Ziegel, Putzplatten, Moertel und etwas Holz. Vom Kristallpalast: Scherben, bemaltes Eisen, Latten und Blei. */
export function debris({ colors, place }: Look): Record<Material, Grit[]> {
  const some = (n: number, hex: number, cut: Grit['cut'], form: Grit['form']) => Array.from({ length: n }, (_, i): Grit => ({ color: new THREE.Color(hex).multiplyScalar(0.78 + (0.44 * (i + 0.5)) / n), cut, form }));
  if (place === 'hyde') {
    const shards = [...some(9, 0xa9c2bb, 6, [1.35, 0.045, 1.05]), ...some(4, 0x7fa39a, 6, [1.1, 0.045, 0.7])], bar = [2.6, 0.2, 0.26] as const;
    const iron = [...some(4, colors.blau, 5, bar), ...some(2, colors.gelb, 5, bar), ...some(2, colors.rot, 5, bar), ...some(4, colors.weiss, 5, bar), ...some(2, colors.blei, 5, [1.4, 0.2, 1])];
    const timber = [...some(3, colors.wood, 4, [2.5, 0.12, 0.42]), ...some(2, colors.weiss, 4, [2.2, 0.1, 0.5])];
    return { eisen: iron, glas: shards, stein: [...shards, ...iron], holz: timber };
  }
  const stein = some(3, colors.stone, 2, [0.8, 0.7, 0.75]);
  return {
    eisen: stein, glas: stein,
    stein: [...some(12, colors.brick, 2, [1, 0.34, 0.5]).map((g) => ({ ...g, brick: true })), ...some(4, colors.brick, 3, [1.2, 0.8, 0.85]), ...some(3, colors.plaster, 2, [1, 0.3, 0.85]), ...stein],
    holz: some(3, colors.wood, 4, [2, 0.3, 0.42]),
  };
}

/** Zeichnet stehende Teile, fallende Koerper und Schutthaufen */
export class Blocks {
  readonly group = new THREE.Group();
  private materials: THREE.Material[] = [];
  private standing: BlockMesh;
  /** Vorrat fuer die Krumen eines Bildes */
  private crumbs: { at: THREE.Matrix4; rock: Rock }[] = [];
  private crumbled = 0;
  private ration = RATIONS[0];
  private moving: BlockMesh;
  /** Saeulentrommeln, stehend und im Fall */
  private columns: BlockMesh;
  private rubble: BlockMesh;
  private arches: Arches;
  /** Durchsichtige Scheiben, nur an Bauwerken mit Glas */
  private glass: BlockMesh | null = null;
  private glazed = new Map<number, ReturnType<typeof glazing>>();
  /** Feiner Schutt rund um jeden Haufen, nur mit Aufnahmen */
  /** Kubikmeter Schutt je Substanz. Spaetere Bauwerke stecken mehr Substanz in denselben Stein, ihr Schutt soll trotzdem so gross sein wie sie. */
  private bulk = BULK;
  private carpet: Carpet | null = null;
  /** Lose Ziegel, nur im Park mit Aufnahmen */
  private bricks: BlockMesh | null = null;
  /** Kupferschutt der Quadriga, nur im fertigen Aussehen */
  private scrap: BlockMesh | null = null;
  /** Nur im fertigen Aussehen: je Form ein Netz */
  private shapes = new Map<ShapeId, BlockMesh>();
  private dressed = new Map<number, Piece[]>();
  /** Woraus ein Bruchstueck besteht, wenn nicht aus Sandstein */
  private cores = new Map<number, { mesh: BlockMesh; paint: THREE.Color | null; roofed: boolean;
    /** Laengs x gezeichnet: Liegt das Stueck laengs z, dreht es sich mit */
    along: boolean }>();
  /** Farben des Schutts im Park, leer am Tor */
  private mix: Grit[] = [];
  private decor = new Map<number, Decor[]>();
  private cones = new Map<number, Cone>();
  private round = 0;
  private clock = 0;
  private upright = 0;
  private relay = 0;
  /** Was die liegenden Haufen beim letzten Aufbau ausmachte, und wie viele Brocken dabei herauskamen */
  private laidOut: number[] = [];
  private lying = { rubble: 0, scrap: 0, bricks: 0 };
  /** Es rollt noch etwas oder ein Halt ist noch zu pruefen */
  private restless = true;
  /** Hat sich seit dem letzten Bild etwas bewegt, das einen Schatten wirft? */
  stirred = true;
  private m = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private base = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private turn = new THREE.Matrix4();
  private body = new THREE.Matrix4();
  private pivot = new THREE.Vector3();

  constructor(private session: Session, private look: Look) {
    const { parts } = session.sim.graph;
    const plain = this.keep(look.finished ? createSandstone(look) : createBlockMaterial()), drums = parts.filter((p) => p.round).length * 3;
    const { def, graph } = session.sim, solid = graph.parts.reduce((a, { halfExtents: [x, y, z], fill }) => a + 8 * x * y * z * (fill ?? 1), 0);
    this.bulk = BULK * Math.min(1, solid / def.substance / DENSE);
    const panes = parts.filter((p) => p.material === 'glas' && !p.round);
    // Im fertigen Aussehen stecken Sprossen und Masswerk in der Verkleidung
    for (const p of panes) this.glazed.set(p.id, look.finished ? { panes: crystal(p), bars: [] } : glazing(p));
    const all = [...this.glazed.values()], count = (k: 'panes' | 'bars') => all.reduce((a, g) => a + g[k].length, 0), bars = count('bars');
    if (panes.length) this.glass = new BlockMesh(count('panes'), this.keep(look.finished ? createCrystal(look) : createGlass()), false);
    if (this.glass) { this.glass.mesh.renderOrder = 1; this.group.add(this.glass.mesh); }
    this.moving = new BlockMesh(720 + bars, plain);
    const park = look.finished && look.place !== 'platz';
    if (park) { const { stein, holz } = debris(look); this.mix = [...stein, ...(look.place === 'park' ? holz.slice(1) : holz)]; }
    this.rubble = new BlockMesh(look.photo ? 7000 : look.finished ? 4000 : 1500, park ? this.keep(createSandstone(look, 'schutt')) : plain, true, look.place === 'hyde' ? splinter() : look.photo ? boulder() : look.finished ? rock() : undefined);
    if (look.photo && look.place === 'park') { this.bricks = new BlockMesh(4000, this.rubble.mesh.material as THREE.Material, true, splinter()); this.group.add(this.bricks.mesh); }
    if (look.photo) this.group.add((this.carpet = new Carpet(look)).mesh);
    this.standing = new BlockMesh(parts.length + 120 + bars, plain);
    if (look.finished) {
      this.scrap = new BlockMesh(420, this.keep(createSandstone(look, 'bronze')), true, rock());
      this.scrap.clippable();
      this.group.add(this.scrap.mesh);
    }
    this.arches = new Arches(parts, plain);
    this.columns = look.finished ? this.clothe(parts, plain, drums) : new BlockMesh(drums, plain, true, columnGeometry());
    for (const p of parts) if (p.label && !FIGURES[p.label] && !this.dressed.has(p.id)) this.decor.set(p.id, glyph(p));
    this.group.add(this.standing.mesh, this.columns.mesh, this.moving.mesh, this.rubble.mesh, ...[...this.shapes.values(), ...this.arches.meshes].map((m) => m.mesh));
  }

  private keep<T extends THREE.Material>(m: T) { this.materials.push(m); return m; }

  /** Rechnet die Verkleidung aller Bauteile vor und legt je Form ein Netz an. Gibt das Netz der Trommeln zurueck. */
  private clothe(parts: readonly StructuralPart[], plain: THREE.Material, discs: number) {
    const { building } = this.session.sim, { colors } = this.look, plans = parts.map((p) => outfit(building, p) ?? []), cores = parts.map((p) => core(building, p));
    const count = new Map<ShapeId, number>([['trommel', discs]]);
    for (const e of plans.flat()) count.set(e.shape, (count.get(e.shape) ?? 0) + 1);
    const broken = new Set(cores);
    const once = <T>(make: (k: Fabric) => T) => { const known = new Map<Fabric, T>(); return (k: Fabric) => { if (!known.has(k)) known.set(k, make(k)); return known.get(k)!; }; };
    const cloth = once((k) => (k === 'quader' ? plain : this.keep(createSandstone(this.look, SURFACES[k])))), caster = once((k) => this.keep(createCaster(SURFACES[k]))), ahead = once((k) => this.keep(createCaster(SURFACES[k], true)));
    for (const m of [this.standing, this.moving]) m.ahead(ahead('quader'));
    const sheer = once((k) => this.keep(createCrystal(this.look, k === 'kristall')));
    for (const [id, n] of count) {
      const shared = shapeGeometry(id), geo = new THREE.BufferGeometry(), kind = SHAPES[id].fabric, clear = SEE_THROUGH.has(kind), trifle = TRIFLES.has(id);
      for (const [name, a] of Object.entries(shared.attributes)) geo.setAttribute(name, a);
      geo.setIndex(shared.getIndex());
      const metal = kind === 'metall', mesh = new BlockMesh(metal ? n * SPLIT : broken.has(id) ? n + 320 : n, clear ? sheer(kind) : cloth(kind), !clear && !trifle, geo);
      this.shapes.set(id, mesh);
      if (clear) mesh.mesh.renderOrder = 1;
      if (clear || trifle) continue;
      if (metal) mesh.clippable();
      if (BUILT_SURFACES.has(SURFACES[kind])) mesh.rooted();
      mesh.mesh.customDepthMaterial = caster(kind);
      mesh.ahead(ahead(kind));
    }
    plans.forEach((plan, i) => {
      if (!plan.length) return;
      const inside = cores[i];
      if (inside) this.cores.set(parts[i].id, { mesh: this.shapes.get(inside)!, paint: inside === 'tafel' ? this.tint(colors.paint, 'lack') : inside === 'kristallschaft' ? this.tint(colors.kristall, 'kristall') : null, roofed: plan.some((e) => e.shape === 'traufe'), along: inside === 'feld' });
      this.dressed.set(parts[i].id, plan.map((e) => ({
        mesh: this.shapes.get(e.shape)!, taper: e.taper ?? [1, 1], sides: e.sides ?? 15, signed: signed(e), from: [e.x, e.y, e.z],
        // Putz ist eine durchgehende Flaeche, sein Ton springt nicht von Block zu Block
        paint: e.paint === undefined ? (SHAPES[e.shape].fabric === 'putz' ? new THREE.Color().setScalar(0.95) : null) : this.tint(typeof e.paint === 'number' ? e.paint : colors[e.paint], SHAPES[e.shape].fabric),
        at: new THREE.Matrix4().compose(this.p.set(e.x, e.y, e.z), this.q.setFromAxisAngle(this.axis.set(0, 1, 0), e.yaw ?? 0).multiply(this.q2.setFromAxisAngle(this.axis.set(0, 0, 1), e.turn ?? 0)), this.s.set(e.w, e.h, e.d)),
      })));
    });
    return this.shapes.get('trommel')!;
  }

  /** Anstrich gegen die Grundfarbe des Stoffs */
  private tint(hex: number, fabric: Fabric) {
    const c = new THREE.Color(hex), base = new THREE.Color(fabric === 'stein' ? this.look.colors.stone : 0xffffff);
    return c.setRGB(c.r / base.r, c.g / base.g, c.b / base.b);
  }

  private tone(p: StructuralPart) { return (p.material === 'eisen' ? 0.42 : p.material === 'glas' ? 0.93 : this.look.tone[p.kind]) * (0.95 + hash(p.id) * 0.1); }

  private block(target: BlockMesh, base: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number,
    tone: number, wound: number, alarm: number, seed: number, tint = 0, cut = 0) {
    this.local.makeScale(w, h, d).setPosition(x, y, z);
    target.push(this.m.multiplyMatrices(base, this.local), tone, wound, alarm, seed, tint, cut);
  }

  /** Ein ganzes Bauteil: verkleidet, sonst Quader, Trommel oder Figur */
  private part(target: BlockMesh, p: StructuralPart, x: number, y: number, z: number, half: readonly [number, number, number], wound: number, alarm: number, seed: number, tint = 0) {
    const tone = this.tone(p), figure = p.label && FIGURES[p.label], dressed = this.dressed.get(p.id);
    const glazed = this.glazed.get(p.id);
    if (dressed) {
      for (const e of dressed) {
        const at = this.local.copy(e.at).elements;
        at[12] += x; at[13] += y; at[14] += z;
        e.mesh.home = [p.pos[0] + e.from[0], p.pos[1] + e.from[1], p.pos[2] + e.from[2]];
        e.mesh.push(this.m.multiplyMatrices(this.base, this.local), e.paint ?? tone, wound, alarm, seed, e.signed ? tint : 0, 0, e.taper, e.sides);
      }
      if (!glazed) return;
    }
    if (glazed) {
      // Schwingt die Scheibe, zittert sie aus ihrer Ebene heraus
      const ring = this.session.resonance.of(p.id), k = ring > 0.05 ? Math.sin(this.clock * 90 + p.id) * 0.05 * Math.min(1, ring) : 0;
      for (const s of glazed.panes) this.slat(this.glass!, s, x, y + k * 0.5, z + k, tone, wound, alarm, seed);
      for (const s of glazed.bars) this.slat(target, s, x, y, z, 0.62, 0, 0, seed);
      return;
    }
    if (p.bend) { this.slat(target, lay(p), x, y, z, tone, wound, alarm, seed); return; }
    if (figure) { for (const f of figure) this.block(target, this.base, x + f.x, y + f.y, z + f.z, f.w, f.h, f.d, tone, wound, alarm, seed, tint); return; }
    this.block(p.round ? this.columns : this.arches.mesh(p) ?? target, this.base, x, y, z, 2 * half[0], 2 * half[1], 2 * half[2], tone, wound, alarm, seed, tint);
  }

  /** Ein schraeg liegendes Stueck */
  private slat(target: BlockMesh, s: Slat, x: number, y: number, z: number, tone: number, wound: number, alarm: number, seed: number) {
    this.local.makeRotationZ(s.turn).scale(this.s.set(s.w, s.h, s.d)).setPosition(x + s.x, y + s.y, z + s.z);
    target.push(this.m.multiplyMatrices(this.base, this.local), tone, wound, alarm, seed);
  }

  update(alpha: number, time: number) {
    this.clock = time;
    const { sim, physics, heaps } = this.session;
    const { graph } = sim;
    const insight = sim.economy.levels.statikblick;
    this.stirred = physics.debris.length > 0 || this.session.crew.list.length > 0 || heaps.list.some((h) => !h.resting);
    this.standing.begin();
    this.columns.begin();
    this.glass?.begin();
    for (const m of this.shapes.values()) m.begin();
    this.arches.begin();
    this.upright = 0;
    this.relay = RELAY;
    for (const p of graph.parts) {
      if (!graph.isStanding(p.id)) continue;
      this.upright++;
      const cracking = p.state === 'cracking';
      const sag = graph.sagOf(p.id);
      this.base.makeTranslation(p.pos[0], p.pos[1], p.pos[2]);
      if (sag || cracking) this.stirred = true;
      if (sag) {
        const angle = sag.angle + sag.rate * (alpha - 1) / 60;
        this.q.setFromAxisAngle(this.axis.set(...sag.axis), angle);
        this.p.set(...p.pos).sub(this.pivot.set(...sag.pivot)).applyQuaternion(this.q).add(this.pivot);
        this.base.compose(this.p, this.q, this.s.set(1, 1, 1));
      }
      if (p.yaw) this.base.multiply(this.turn.makeRotationY(p.yaw));
      if (cracking) {
        const k = 0.004 + 0.008 * (1 - p.crackTimer / balance.statics.crackSeconds);
        this.base.elements[12] += Math.sin(time * 91 + p.id) * k;
        this.base.elements[14] += Math.cos(time * 83 + p.id * 2) * k;
      }
      const lost = (1 - p.hp / p.maxHp) / (1 - balance.statics.breakAt);
      const wound = cracking ? 1 : lost < 0.04 ? 0 : 0.18 + 0.72 * lost;
      const alarm = cracking ? 1 : graph.stress(p.id) >= balance.statics.alarmAt && p.row ? 0.75 : 0;
      this.part(this.standing, p, 0, 0, 0, p.halfExtents, Math.max(wound, alarm * 0.55), alarm, hash(p.id + 0.5),
        insight && p.row ? Math.min(1, (0.3 + 0.12 * insight) * (0.35 + graph.stress(p.id))) : 0);
      for (const d of this.decor.get(p.id) ?? []) this.block(this.standing, this.base, d.x, d.y, d.z, d.w, d.h, d.d, 0.2, 0, 0, 0);
    }
    this.standing.end();

    this.moving.begin();
    for (const b of physics.debris) {
      this.q.set(...b.from.rot).slerp(this.q2.set(...b.to.rot), alpha);
      this.p.set(...b.from.pos).lerp(this.pivot.set(...b.to.pos), alpha);
      this.base.compose(this.p, this.q, this.s.set(1, 1, 1));
      for (const c of b.pieces) {
        const part = graph.parts[c.part];
        if (b.kind !== 'cluster') {
          this.loose(c, part, hash(b.id + c.part));
          continue;
        }
        if (c.yaw) {
          this.body.copy(this.base);
          this.base.multiply(this.turn.makeRotationY(c.yaw).setPosition(...c.offset));
          this.part(this.moving, part, 0, 0, 0, c.half, 0, 0, hash(b.id + c.part));
          this.base.copy(this.body);
          continue;
        }
        this.part(this.moving, part, c.offset[0], c.offset[1], c.offset[2], c.half, 0, 0, hash(b.id + c.part));
        for (const d of this.decor.get(c.part) ?? []) {
          this.block(this.moving, this.base, c.offset[0] + d.x, c.offset[1] + d.y, c.offset[2] + d.z, d.w, d.h, d.d, 0.2, 0, 0, 0);
        }
      }
    }
    this.people(alpha);
    this.moving.end();
    this.columns.end();
    this.glass?.end();
    for (const m of this.shapes.values()) m.end();
    this.arches.end();

    if (this.lies(alpha) && !this.restless) {
      this.rubble.resume(this.lying.rubble);
      this.scrap?.resume(this.lying.scrap);
      this.bricks?.resume(this.lying.bricks);
    } else this.layOut(alpha);
    for (const c of heaps.flying) {
      // Die Ladung der Roboter zeichnet `Gear`
      if (c.way === 'schaufel') continue;
      // Was ein Band oder ein Greifer traegt, soll man von weitem sehen
      const heavy = c.way === 'band' || c.way === 'kipper' || c.way === 'kahn', size = Math.min(heavy ? 0.34 : 0.085, Math.cbrt(c.amount * this.bulk) * (heavy ? 0.9 : 0.4));
      const spin = c.way === 'band' && c.t > c.duration ? c.id : c.t * 14 + c.id;
      this.q.setFromAxisAngle(this.axis.set(hash(c.id) - 0.5, 1, hash(c.id + 1) - 0.5).normalize(), spin);
      this.p.set(...c.from).lerp(this.pivot.set(...c.pos), alpha);
      const copper = this.scrap && hash(c.id * 3) < c.copper;
      (copper ? this.scrap! : this.rubble).push(this.m.compose(this.p, this.q, this.s.set(size, size * 0.8, size * 1.1)), this.grit(c.id)?.color ?? (this.look.finished ? 1 : 0.7), 0, 0, hash(c.id), 0, 2);
    }
    this.rubble.end();
    this.scrap?.end();
    this.bricks?.end();
  }

  /** Liegt der Schutt noch genau so da wie beim letzten Aufbau? */
  private lies(alpha: number) {
    const { list } = this.session.heaps, was = this.laidOut;
    let k = 0, same = true;
    const note = (v: number) => { if (was[k] !== v) { was[k] = v; same = false; } k++; };
    note(this.upright);
    for (const h of list) { note(h.id); note(h.pos[0]); note(h.pos[1]); note(h.pos[2]); note(h.from[1] + (h.pos[1] - h.from[1]) * alpha); note(h.amount); note(h.copper); note(h.drop); }
    if (was.length !== k) { was.length = k; same = false; }
    return same;
  }

  private meshOf(r: Rock) { return r.scrap ? this.scrap! : (r.brick && this.bricks) || this.rubble; }

  /** Baut alle Haufen neu auf. Grosse Brocken zuerst, dann die Krumen, die im grossen Schutt keinen Schatten werfen. */
  private layOut(alpha: number) {
    this.restless = false;
    const { list } = this.session.heaps;
    this.ration = RATIONS.find((k) => k * list.length <= LYING) ?? RATIONS.at(-1)!;
    this.rubble.begin();
    this.scrap?.begin();
    this.bricks?.begin();
    this.carpet?.begin();
    for (const h of list) this.pile(h.id, h.from, h.pos, h.amount, alpha, h.copper, h.drop);
    this.rubble.shadeless(CASTING);
    this.bricks?.shadeless(CASTING / 2);
    for (let i = 0; i < this.crumbled && !this.rubble.full(AIRBORNE); i++) { const { at, rock } = this.crumbs[i]; this.meshOf(rock).push(at, rock.tone, 0, 0, rock.seed, 0, rock.cut); }
    this.crumbled = 0;
    this.carpet?.end();
    this.lying = { rubble: this.rubble.size, scrap: this.scrap?.size ?? 0, bricks: this.bricks?.size ?? 0 };
    for (const [id, c] of this.cones) if (c.seen !== this.round) this.cones.delete(id);
    this.round++;
  }

  /** Ein Brocken. Scheiben sind so dick wie ihre Saeule an dieser Stelle, Stuecke der Quadriga zeigen ihren Ausschnitt. */
  private loose(c: DebrisPiece, part: StructuralPart, seed: number) {
    const [x, y, z] = c.offset, [a, b, d] = c.half, { finished } = this.look, { within } = c;
    if (part.kind === 'figur' && c.half.every((h, k) => h === part.halfExtents[k])) { this.part(this.moving, part, x, y, z, c.half, 0, 0, hash(part.id)); return; }
    if (finished && within && part.kind === 'figur') {
      // Was ueber den Quader der Statik hinausragt, behaelt der aeusserste Brocken
      const edge = (side: number) => within.map((v, k) => { const at = v + side * c.half[k]; return Math.abs(at) > part.halfExtents[k] - 1e-4 ? side * 1e3 : at; });
      const clip = [edge(-1), edge(1)];
      for (const e of this.dressed.get(part.id) ?? []) {
        const at = this.local.copy(e.at).elements;
        at[12] += x - within[0]; at[13] += y - within[1]; at[14] += z - within[2];
        e.mesh.push(this.m.multiplyMatrices(this.base, this.local), this.tone(part), 0, 0, seed, 0, 1, e.taper, e.sides, clip);
      }
      return;
    }
    const inside = this.cores.get(part.id);
    if (inside) {
      const { mesh, paint, roofed, along } = inside, tone = this.tone(part);
      mesh.home = within ? part.pos.map((v, k) => v + within[k]) : part.pos;
      if (along && d > a) this.local.makeRotationY(Math.PI / 2).scale(this.s.set(2 * d, 2 * b, 2 * a)).setPosition(x, y, z);
      else this.local.makeScale(2 * a, 2 * b, 2 * d).setPosition(x, y, z);
      mesh.push(this.m.multiplyMatrices(this.base, this.local), paint ?? tone, 0, 0, seed, 0, 1);
      // Auf den Resten des Dachs klebt noch das Blech
      if (roofed && (!within || within[1] + b > part.halfExtents[1] - 0.01)) this.block(this.shapes.get('falz')!, this.base, x, y + b + 0.008, z, 2 * a + 0.03, 0.022, 2 * d + 0.03, tone, 0, 0, seed);
      return;
    }
    const slim = finished && c.round ? SHAFT(part.pos[1]) / SHAFT(0.5) : 1;
    this.block(c.round ? this.columns : this.moving, this.base, x, y, z, 2 * a * slim, 2 * b, 2 * d * slim, this.tone(part), finished ? 0 : 0.35, 0, seed, 0, 1);
  }

  /** Welcher Stoff an dieser Stelle im gemischten Schutt liegt */
  private grit(n: number) { return this.mix.length ? this.mix[Math.floor(hash(n) * this.mix.length)] : null; }

  /** Lehrlinge als graue Gliederpuppen mit Helm und Hammer */
  private people(alpha: number) {
    for (const a of this.session.crew.list) {
      this.p.set(...a.from).lerp(this.pivot.set(...a.pos), alpha);
      this.base.compose(this.p, this.q.setFromAxisAngle(this.axis.set(0, 1, 0), a.yaw), this.s.set(1, 1, 1));
      const step = Math.sin(this.p.x * 5 + this.p.z * 5) * 0.08, down = Math.max(0, 1 - (balance.crew.interval - a.wait) * 5);
      const put = (x: number, y: number, z: number, w: number, h: number, d: number, tone: number) => this.block(this.moving, this.base, x, y, z, w, h, d, tone, 0, 0, 0.5);
      put(-0.1, 0.36, step, 0.14, 0.72, 0.17, 0.3);
      put(0.1, 0.36, -step, 0.14, 0.72, 0.17, 0.3);
      put(0, 0.98, 0, 0.42, 0.55, 0.25, 0.42);
      put(-0.27, 1, 0.05, 0.11, 0.5, 0.13, 0.42);
      put(0.27, 1.1 - down * 0.2, 0.2, 0.11, 0.13, 0.46, 0.42);
      put(0.27, 1.25 - down * 0.55, 0.42, 0.04, 0.42, 0.04, 0.26);
      put(0.27, 1.46 - down * 0.72, 0.42, 0.09, 0.09, 0.22, 0.2);
      put(0, 1.4, 0, 0.22, 0.24, 0.22, 0.66);
      put(0, 1.54, 0, 0.3, 0.1, 0.32, 0.93);
    }
  }

  /** Ein Haufen aus wenigen Brocken; Zahl und Groesse folgen der Substanz */
  private pile(id: number, from: readonly number[], pos: readonly number[], amount: number, alpha: number, copper: number, drop: number) {
    if (this.look.finished) { this.cone(id, from, pos, amount, alpha, copper, drop); return; }
    const n = Math.max(2, Math.min(8, Math.round(2 + Math.log2(1 + amount) * 0.95)));
    // Einzelne Loeffelsplitter bleiben klein, erst ein Haufen zeigt sein volles Volumen
    const size = Math.cbrt((amount * this.bulk) / n) * Math.min(1, 0.42 + amount * 0.06);
    const spread = size * (0.35 + 0.42 * Math.sqrt(n));
    const y = from[1] + (pos[1] - from[1]) * alpha;
    for (let i = 0; i < n; i++) {
      const r = i === 0 ? 0 : spread * Math.sqrt(i / n) * (0.8 + hash(id * 7 + i) * 0.5);
      const a = i * 2.4 + hash(id) * 6.3;
      const w = size * (0.75 + hash(id * 3 + i) * 0.55), h = size * (0.6 + hash(id * 5 + i) * 0.4);
      this.axis.set(hash(id + i * 3) - 0.5, 1.2, hash(id + i * 5) - 0.5).normalize();
      this.q.setFromAxisAngle(this.axis, hash(id * 11 + i) * 6.3);
      this.p.set(pos[0] + Math.cos(a) * r, y + h * (i === 0 ? 0.85 : 0.42), pos[2] + Math.sin(a) * r);
      this.rubble.push(this.m.compose(this.p, this.q, this.s.set(w, h, size * 1.2)), (this.look.finished ? 0.86 : 0.52) + hash(id + i) * 0.2, 0, 0, hash(id * 13 + i), 0, 2);
    }
  }

  /** Schuttkegel aus Brocken verschiedener Groesse: die dicken innen, Kleinzeug am Rand. Gerechnet wird nur, wenn sich die Menge aendert. */
  private cone(id: number, from: readonly number[], pos: readonly number[], amount: number, alpha: number, copper: number, drop: number) {
    let c = this.cones.get(id);
    const known = c;
    if (!c || c.amount !== amount || c.copper !== copper || c.ration !== this.ration) {
      this.cones.set(id, c = this.stack(id, pos[0], pos[2], amount, copper));
      c.slid = known ? known.slid : drop > 0 ? 0 : 1;
    }
    c.seen = this.round;
    if (this.look.photo && pos[1] > 0.05 && drop < 0.02) this.settle(c, pos, !known || known !== c);
    const y = from[1] + (pos[1] - from[1]) * alpha;
    const rolled = c.slid * c.slid * (3 - 2 * c.slid), spilt = c.rocks.reduce((low, r) => Math.min(low, r.roll?.[1] ?? 0), 0);
    if (this.carpet && drop < 0.02 && y + spilt < 0.5) this.carpet.push(pos[0], Math.max(0, y + spilt * rolled), pos[2], c.foot * (spilt ? 1.35 : 1), hash(id));
    for (const r of c.rocks) {
      if (r.core && (y > 0.05 || drop > 0.02)) continue;
      this.m.copy(r.at);
      const e = this.m.elements;
      if (drop > 0.3) {
        // Im Fall eilen manche Brocken voraus und drehen sich, erst am Boden finden sie zum Kegel zusammen
        const wide = 1 + Math.min(0.5, drop * 0.08), px = e[12] - pos[0], py = e[13], pz = e[14] - pos[2];
        e[12] = e[13] = e[14] = 0;
        this.m.premultiply(this.turn.makeRotationAxis(this.axis.set(r.seed - 0.5, 0.3, hash(r.seed * 91) - 0.5).normalize(), (drop - 0.3) * (0.4 + r.seed)));
        e[12] = pos[0] + px * wide; e[13] = py + (drop - 0.3) * (hash(r.seed * 57) * 0.95 - 0.8); e[14] = pos[2] + pz * wide;
      }
      e[13] += y;
      if (r.roll && drop < 0.02) { e[12] += r.roll[0] * Math.sqrt(rolled); e[13] += r.roll[1] * rolled; e[14] += r.roll[2] * Math.sqrt(rolled); }
      if (r.crumb) {
        const spare = this.crumbs[this.crumbled] ??= { at: new THREE.Matrix4(), rock: r };
        spare.at.copy(this.m);
        spare.rock = r;
        this.crumbled++;
      } else this.meshOf(r).push(this.m, r.tone, 0, 0, r.seed, 0, r.cut);
    }
  }

  /** Was ueber den Rand eines Saeulenstumpfs haengt, rollt hinunter und bleibt an seinem Fuss liegen. Die Menge des Haufens aendert das nicht. */
  private settle(c: Cone, pos: readonly number[], fresh: boolean) {
    const key = `${pos[1].toFixed(2)} ${this.upright}`;
    if (c.laid !== key && !fresh && this.relay <= 0) this.restless = true;
    else if (c.laid !== key) {
      if (!fresh) this.relay--;
      c.laid = key;
      const { physics } = this.session, top = pos[1], under = (x: number, z: number) => physics.surfaceBelow([x, top, z]) - top;
      // Beginnt die Messung mitten in einer Wand, traegt dort nichts: Der Brocken laege in ihr
      const inWall = (gap: number) => gap > 0.119, holds = (gap: number) => gap > -0.25 && !inWall(gap);
      for (const r of c.rocks) {
        if (r.core) continue;
        const e = r.at.elements, dx = e[12] - pos[0], dz = e[14] - pos[2], far = Math.hypot(dx, dz);
        const size = Math.hypot(e[4], e[5], e[6]), lean = 1 + (0.3 * size) / (far || 1);
        r.roll = undefined;
        // Oben bleibt, was unter sich und auf mindestens drei Seiten Halt hat. Was breiter ist als die Mauer, kippt hinunter.
        const wide = 0.35 * size, sides = [[wide, 0], [-wide, 0], [0, wide], [0, -wide]].filter(([a, b]) => holds(under(e[12] + a, e[14] + b))).length;
        if (sides > 2 && holds(under(e[12], e[14])) && holds(under(pos[0] + dx * lean, pos[2] + dz * lean))) continue;
        // Weg vom Stumpf, je nach Brocken verschieden weit
        const way = 0.25 + size * 0.5 + 0.7 * hash(r.seed * 77) * Math.min(1, c.foot), home = Math.atan2(dz, dx), out = far + way;
        let ox = 0, oz = 0, fall = 0;
        // Steht dort eine Wand, rollt er seitlich an ihr vorbei
        for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) {
          ox = pos[0] + Math.cos(home + turn) * out - e[12];
          oz = pos[2] + Math.sin(home + turn) * out - e[14];
          fall = under(e[12] + ox, e[14] + oz);
          if (!inWall(fall) && !holds(fall)) break;
        }
        fall = Math.min(0, fall);
        r.roll = [ox, fall + Math.min(0, size * (0.3 + 0.25 * hash(r.seed * 31)) - e[13]), oz];
      }
      // Ohne den Rand traegt der Rest keinen hohen Kegel mehr: Er sackt zusammen, bis jeder Brocken auf dem Stumpf oder einem anderen liegt
      if (c.rocks.some((r) => r.roll)) {
        const laid: number[][] = [];
        for (const r of c.rocks.filter((k) => !k.roll && !k.core).sort((a, b) => a.at.elements[13] - b.at.elements[13])) {
          const e = r.at.elements, size = Math.hypot(e[4], e[5], e[6]);
          let y = size * 0.38;
          for (const [qx, qy, qz, q] of laid) { const near = Math.hypot(e[12] - qx, e[14] - qz) / (0.45 * (size + q)); if (near < 1) y = Math.max(y, qy + 0.38 * (size + q) * Math.sqrt(1 - near * near)); }
          y = Math.min(y, e[13]);
          laid.push([e[12], y, e[14], size]);
          r.roll = [0, y - e[13], 0];
        }
      }
    }
    if (c.slid < 1) { c.slid = Math.min(1, c.slid + 1 / 30); this.stirred = this.restless = true; }
  }

  private stack(id: number, x: number, z: number, amount: number, copper: number): Cone {
    // Mit Aufnahmen zerfaellt ein grosser Haufen in mehr und kleinere Brocken
    const n = Math.max(3, Math.min(this.look.photo ? 38 : 26, Math.round(2 + Math.log2(1 + amount) * (this.look.photo ? 4.2 : 3))));
    const plain = Math.cbrt((amount * this.bulk) / n) * Math.min(1, 0.42 + amount * 0.06), great = !!this.look.photo && plain * 1.5 > STONE;
    const size = great ? STONE / 1.5 : plain, foot = great ? Math.max(plain * 0.62 * Math.sqrt(n), Math.sqrt((3 * amount * this.bulk) / (Math.PI * CHEST))) : plain * 0.62 * Math.sqrt(n);
    const high = this.look.photo ? Math.min(foot * 0.42, CHEST - STONE * 0.4) : foot * 0.42;
    const many = great ? Math.min(this.ration, Math.round(n * Math.max(1, (foot / (size * 0.62 * Math.sqrt(n))) ** 2))) : n;
    const rocks: Rock[] = Array.from({ length: many }, (_, i) => {
      const t = Math.sqrt((i + 0.3) / many), r = foot * t * (0.85 + hash(id * 7 + i) * 0.3), a = i * 2.4 + hash(id) * 6.3;
      const s = Math.min(size * (great ? 1.5 - 0.6 * t : 1.5 - 0.95 * t) * (0.75 + hash(id * 3 + i) * 0.5), this.look.photo ? STONE : HUGE), h = s * (0.65 + hash(id * 5 + i) * 0.35);
      this.axis.set(hash(id + i * 3) - 0.5, 1.2, hash(id + i * 5) - 0.5).normalize();
      this.q.setFromAxisAngle(this.axis, hash(id * 11 + i) * 6.3);
      this.p.set(x + Math.cos(a) * r, h * 0.38 + high * (1 - t), z + Math.sin(a) * r);
      // Kupfer liegt als verbeultes Blech im Schutt, breiter und flacher als Stein
      const scrap = !!this.scrap && hash(id * 17 + i) < copper;
      if (scrap) this.s.set(Math.min(s, 0.8) * 1.35, h * 0.42, Math.min(s, 0.8) * 1.5); else this.s.set(s, h, s * 1.15);
      const grit = scrap ? null : this.grit(id * 19 + i), brick = !!grit?.brick, long = brick ? Math.min(s, BRICK * (0.7 + 0.4 * hash(id * 29 + i))) : s, crumb = !!this.look.photo && !scrap && s < CRUMB;
      if (grit) this.s.set(long * grit.form[0], long * grit.form[1], long * grit.form[2]);
      return { at: new THREE.Matrix4().compose(this.p, this.q, this.s), tone: scrap ? 0.9 + hash(id + i) * 0.2 : grit?.color ?? 0.88 + hash(id + i) * 0.17, seed: hash(id * 13 + i), scrap, crumb, cut: scrap ? (i % 3 ? 0 : 1) : grit?.cut ?? 2, brick };
    });
    if (this.look.photo) {
      // Kleinzeug zwischen und neben den Brocken. Es zeigt keine Substanz, nur die Unordnung eines Bruchs.
      for (let i = 0; i < Math.max(6, 24 - n * 0.4); i++) {
        const k = id * 23 + i, r = foot * (0.5 + 0.95 * Math.sqrt(hash(k))), a = hash(k + 7) * 6.3;
        let s = size * (0.1 + 0.28 * hash(k + 3) ** 2);
        this.q.setFromAxisAngle(this.axis.set(hash(k) - 0.5, hash(k + 1) - 0.5, hash(k + 2) - 0.5).normalize(), hash(k + 5) * 6.3);
        const grit = this.grit(k);
        if (grit?.brick) s = BRICK * (0.35 + 0.6 * hash(k + 3));
        const form = grit?.form ?? [1, 0.8, 1.2];
        this.p.set(x + Math.cos(a) * r, s * 0.3 * form[1], z + Math.sin(a) * r);
        rocks.push({ at: new THREE.Matrix4().compose(this.p, this.q, this.s.set(s * form[0], s * form[1], s * form[2])), tone: grit?.color ?? 0.8 + hash(k) * 0.2, seed: hash(k + 11), scrap: false, crumb: s < CRUMB, cut: grit?.cut ?? 2, brick: !!grit?.brick });
      }
    }
    // Unter den Brocken liegt ein flacher Kern, sonst sieht man zwischen ihnen den Boden
    if (great) rocks.push({ at: new THREE.Matrix4().compose(this.p.set(x, 0, z), this.q.setFromAxisAngle(this.axis.set(0, 1, 0), hash(id) * 6.3), this.s.set(foot * 1.5, high * 0.55, foot * 1.5)), tone: this.mix.length ? this.mix.at(-1)!.color : 0.85, seed: hash(id * 41), scrap: false, cut: 2, core: true });
    return { ration: this.ration, amount, copper, rocks, seen: this.round, foot, laid: '', slid: 1 };
  }

  dispose() { this.standing.dispose(); this.columns.dispose(); this.moving.dispose(); this.rubble.dispose(); this.scrap?.dispose(); this.bricks?.dispose(); this.carpet?.dispose(); for (const m of [...this.shapes.values(), ...this.materials]) m.dispose(); }
}

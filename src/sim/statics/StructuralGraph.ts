import balance from '../../data/balance.json';
import { volume, type PartDef } from '../part';
import { outsideDistance, type Point2 } from './hull';

const S = balance.statics;
const TOUCH = 0.02;
const MIN_OVERLAP = 0.03;
/** Tonnen je Kubikmeter */
const DENSITY = balance.physics.density;

export type PartState = 'intact' | 'cracked' | 'cracking' | 'detached' | 'destroyed';

export interface StructuralPart extends PartDef {
  readonly id: number;
  readonly isGrounded: boolean;
  readonly mass: number;
  readonly maxHp: number;
  hp: number;
  maxLoad: number;
  load: number;
  state: PartState;
  /** Sekunden bis zum Bruch, nur waehrend `cracking` */
  crackTimer: number;
}

interface SupportLink { lower: number; upper: number; x0: number; x1: number; z0: number; z1: number; area: number; force: number;
  /** Ecken der Auflage, wenn die Teile schraeg zu den Weltachsen liegen */
  corners?: Point2[] }

/** Optische Schieflage: Drehung um `axis` durch `pivot` */
export interface Sag { pivot: [number, number, number]; axis: [number, number, number]; angle: number; rate: number }

export interface CollapseClusterEvent { parts: number[]; cause: 'ground' | 'tip'; sag: Sag | null }

export interface StaticsResult {
  clusters: CollapseClusterEvent[];
  crackStarted: number[];
  broken: { id: number; rest: number }[];
}

/**
 * Tragwerk als Graph. `support_below` traegt Gewicht und ist der einzige Weg zum Boden,
 * `lateral_tie` haelt nur seitlich. Neu gerechnet wird nur, was ueber oder unter einer Aenderung liegt.
 */
export class StructuralGraph {
  readonly parts: StructuralPart[];
  readonly supports: SupportLink[] = [];
  readonly ties: [number, number][] = [];

  private below: number[][];
  private above: number[][];
  private tied: number[][];
  private unitOf: number[];
  private units: number[][] = [];
  private dirty = new Set<number>();
  private recheck = new Set<number>();
  private sags = new Map<number, Sag>();
  private shafts = new Map<string, number[]>();
  /** Ueberlastete Saeulen einer Reihe geben nacheinander nach, nicht im selben Augenblick */
  private overloaded = new Set<string>();
  private lastCrack = new Map<string, number>();
  private clock = 0;

  constructor(defs: PartDef[], substance: number, readonly hardness: number) {
    const share = defs.map((d) => d.toughness * volume(d));
    const sum = share.reduce((a, b) => a + b, 0);
    this.parts = defs.map((d, id) => {
      const maxHp = (share[id] / sum) * substance * hardness;
      return {
        ...d, id, maxHp, hp: maxHp, isGrounded: d.pos[1] - d.halfExtents[1] < TOUCH,
        mass: volume(d) * DENSITY[d.material] * (d.fill ?? 1), maxLoad: Infinity, load: 0, state: 'intact', crackTimer: 0,
      };
    });
    this.below = defs.map(() => []);
    this.above = defs.map(() => []);
    this.tied = defs.map(() => []);
    const names = new Map<string, number>();
    this.unitOf = defs.map((d, id) => {
      const key = d.unit ?? `#${id}`;
      if (!names.has(key)) { names.set(key, this.units.length); this.units.push([]); }
      const u = names.get(key)!;
      this.units[u].push(id);
      return u;
    });
    for (const p of this.parts) if (p.shaft) this.shafts.set(p.shaft, [...(this.shafts.get(p.shaft) ?? []), p.id]);
    this.link();

    for (const p of this.parts) this.dirty.add(p.id);
    this.resolve({ clusters: [], crackStarted: [], broken: [] }, S.maxIterations);
    for (const p of this.parts) {
      // Bei Saeulen zaehlt der Sicherheitsfaktor fuer das Gebaelk, ihr Eigengewicht tragen sie immer
      const own = p.shaft ? p.load - Math.min(...this.shafts.get(p.shaft)!.map((id) => this.parts[id].load - this.parts[id].mass)) : 0;
      p.maxLoad = p.row ? (p.load - own) * S.loadFactor + own : Math.max(p.load, p.mass) * S.minLoadFactor;
    }
  }

  private link() {
    const span = (a: StructuralPart, b: StructuralPart, k: number): [number, number] => [
      Math.max(a.pos[k] - a.halfExtents[k], b.pos[k] - b.halfExtents[k]),
      Math.min(a.pos[k] + a.halfExtents[k], b.pos[k] + b.halfExtents[k]),
    ];
    for (const a of this.parts) for (const b of this.parts) {
      if (a.id === b.id) continue;
      if (a.yaw || b.yaw) { this.linkTurned(a, b); continue; }
      const [x0, x1] = span(a, b, 0), [y0, y1] = span(a, b, 1), [z0, z1] = span(a, b, 2);
      const aTop = a.pos[1] + a.halfExtents[1], bBottom = b.pos[1] - b.halfExtents[1];
      if (Math.abs(aTop - bBottom) < TOUCH && x1 - x0 > MIN_OVERLAP && z1 - z0 > MIN_OVERLAP) {
        const i = this.supports.length;
        this.supports.push({ lower: a.id, upper: b.id, x0, x1, z0, z1, area: (x1 - x0) * (z1 - z0), force: 0 });
        this.above[a.id].push(i);
        this.below[b.id].push(i);
      } else if (a.id < b.id && y1 - y0 > MIN_OVERLAP && x1 - x0 > -TOUCH && z1 - z0 > -TOUCH
        && Math.max(x1 - x0, z1 - z0) > MIN_OVERLAP) {
        this.ties.push([a.id, b.id]);
        this.tied[a.id].push(b.id);
        this.tied[b.id].push(a.id);
      }
    }
  }

  /** Wie `link`, aber im Blickwinkel von `a`. Nachbarn im Ring sind fast gleich gedreht, der Rest der Drehung faellt weg. */
  private linkTurned(a: StructuralPart, b: StructuralPart) {
    const dy = b.pos[1] - a.pos[1], high = a.halfExtents[1] + b.halfExtents[1];
    if (Math.abs(dy) > high + TOUCH) return;
    const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2];
    if (Math.hypot(dx, dz) > Math.hypot(a.halfExtents[0], a.halfExtents[2]) + Math.hypot(b.halfExtents[0], b.halfExtents[2]) + TOUCH) return;
    const yaw = a.yaw ?? 0, s = Math.sin(yaw), c = Math.cos(yaw), u = dx * c - dz * s, w = dx * s + dz * c;
    const x0 = Math.max(-a.halfExtents[0], u - b.halfExtents[0]), x1 = Math.min(a.halfExtents[0], u + b.halfExtents[0]);
    const z0 = Math.max(-a.halfExtents[2], w - b.halfExtents[2]), z1 = Math.min(a.halfExtents[2], w + b.halfExtents[2]);
    if (Math.abs(dy - high) < TOUCH && x1 - x0 > MIN_OVERLAP && z1 - z0 > MIN_OVERLAP) {
      const out = (x: number, z: number): Point2 => [a.pos[0] + x * c + z * s, a.pos[2] - x * s + z * c];
      const [mx, mz] = out((x0 + x1) / 2, (z0 + z1) / 2), i = this.supports.length;
      this.supports.push({ lower: a.id, upper: b.id, x0: mx, x1: mx, z0: mz, z1: mz, area: (x1 - x0) * (z1 - z0), force: 0, corners: [out(x0, z0), out(x0, z1), out(x1, z0), out(x1, z1)] });
      this.above[a.id].push(i);
      this.below[b.id].push(i);
    } else if (a.id < b.id && high - Math.abs(dy) > MIN_OVERLAP && x1 - x0 > -TOUCH && z1 - z0 > -TOUCH && Math.max(x1 - x0, z1 - z0) > MIN_OVERLAP) {
      this.ties.push([a.id, b.id]);
      this.tied[a.id].push(b.id);
      this.tied[b.id].push(a.id);
    }
  }

  isStanding(id: number) {
    const s = this.parts[id].state;
    return s !== 'detached' && s !== 'destroyed';
  }
  /** Tragkraft nach Schaden */
  capacity(id: number) {
    const p = this.parts[id];
    const f = Math.max(0, Math.min(1, (p.hp / p.maxHp - S.breakAt) / (1 - S.breakAt)));
    return p.maxLoad * (S.crackedCapacity + (1 - S.crackedCapacity) * f);
  }
  /** Auslastung, ab 1 bricht das Teil */
  stress(id: number) { return this.isStanding(id) ? this.parts[id].load / this.capacity(id) : 0; }
  /** Schwachstelle: traegt eine Einheit und ist spuerbar ausgelastet */
  isWeak(id: number) { return this.parts[id].row !== null && this.stress(id) >= S.weakAt; }
  /** Erzwingt eine Neuberechnung rund um dieses Teil */
  touch(id: number) { this.dirty.add(id); }

  /** Nichts liegt darauf, und kein starres Teil oder keine Stuetze haengt daran */
  isFree(id: number) {
    const p = this.parts[id];
    return this.isStanding(id) && p.row === null && p.unit === null && !this.above[id].some((l) => this.isStanding(this.supports[l].upper))
      && !this.below[id].some((l) => this.parts[this.supports[l].lower].unit !== null);
  }

  /** Nichts Stehendes liegt mehr darauf */
  isBare(id: number) { return !this.above[id].some((l) => this.isStanding(this.supports[l].upper)); }

  /** Setzt einen gespeicherten Zustand ein. Ueberlastung und lose Teile ergeben sich beim naechsten Schritt neu. */
  restore(hp: number[]) {
    for (const p of this.parts) {
      p.hp = Math.min(p.maxHp, hp[p.id]);
      if (p.hp <= 0) this.leave(p.id, 'destroyed');
      else if (p.hp <= p.maxHp * S.crackedAt) p.state = 'cracked';
    }
    for (const p of this.parts) if (this.isStanding(p.id)) { this.dirty.add(p.id); this.recheck.add(p.id); }
  }

  damage(id: number, hp: number): { removed: number; broke: boolean; cracked: boolean; rest: number } {
    const p = this.parts[id];
    if (!this.isStanding(id)) return { removed: 0, broke: false, cracked: false, rest: 0 };
    const removed = Math.min(p.hp, hp);
    p.hp -= removed;
    if (p.hp <= p.maxHp * S.breakAt + 1e-9) return { removed, broke: true, cracked: false, rest: this.break(id) };
    const cracked = p.state === 'intact' && p.hp <= p.maxHp * S.crackedAt;
    if (cracked) p.state = 'cracked';
    this.recheck.add(id);
    return { removed, broke: false, cracked, rest: 0 };
  }

  /** Zerstoert ein Teil und gibt die Lebenspunkte zurueck, die als Truemmer uebrig sind */
  break(id: number): number {
    const p = this.parts[id];
    if (!this.isStanding(id)) return 0;
    const rest = p.hp;
    p.hp = 0;
    this.leave(id, 'destroyed');
    return rest;
  }

  private leave(id: number, state: 'detached' | 'destroyed') {
    const p = this.parts[id];
    p.state = state;
    p.load = 0;
    p.crackTimer = 0;
    this.dirty.delete(id);
    for (const l of this.above[id]) { this.supports[l].force = 0; this.dirty.add(this.supports[l].upper); }
    for (const l of this.below[id]) { this.supports[l].force = 0; this.dirty.add(this.supports[l].lower); }
    // Wer seitlich angelehnt war, verliert Halt
    for (const q of this.tied[id]) if (this.isStanding(q)) this.dirty.add(q);
    // Eine starre Einheit verteilt ihre Last neu, auch wenn das Teil nicht direkt darunter lag
    for (const q of this.units[this.unitOf[id]]) if (this.isStanding(q)) this.dirty.add(q);
  }

  step(dt: number, maxIterations = S.maxIterations): StaticsResult {
    this.clock += dt;
    const out: StaticsResult = { clusters: [], crackStarted: [], broken: [] };
    for (const p of this.parts) {
      if (p.state !== 'cracking') continue;
      p.crackTimer -= dt;
      if (p.crackTimer <= 1e-9) out.broken.push({ id: p.id, rest: this.break(p.id) });
    }
    if (this.dirty.size) this.resolve(out, maxIterations);
    for (const id of this.recheck) this.checkOverload(id, out);
    this.recheck.clear();
    this.crackShafts(out);
    this.updateSags(dt);
    return out;
  }

  private resolve(out: StaticsResult, maxIterations: number) {
    let budget = maxIterations;
    const settled = new Set<number>();
    while (this.dirty.size) {
      if (budget-- <= 0) throw new Error(`Statik wird nach ${maxIterations} Durchgaengen nicht stabil`);
      const seeds = [...this.dirty].filter((id) => this.isStanding(id)).sort((a, b) => a - b);
      this.dirty.clear();
      if (!seeds.length) break;
      const up = this.closure(seeds, this.above, 'upper');
      const lost = this.unsupported(up);
      if (lost.size) {
        // Haengt ein Teil einer starren Einheit in der Luft, faellt sie im Ganzen, sobald sie ohnehin kippt
        const unit = this.tippingUnit(lost);
        if (unit >= 0) this.detach(this.superstructure(unit), 'tip', out);
        else for (const parts of this.components(lost)) this.detach(parts, 'ground', out);
        for (const id of seeds) if (this.isStanding(id)) this.dirty.add(id);
        continue;
      }
      const area = this.closure([...up], this.below, 'lower');
      const tipping = this.loads(area);
      for (const id of area) settled.add(id);
      if (tipping.length) {
        // Die Lasten stehen schon. Neu gerechnet wird nur, was am gefallenen Teil hing, und was ausserdem kippt.
        this.detach(this.superstructure(tipping.pop()!), 'tip', out);
        for (const u of tipping) for (const id of this.units[u]) if (this.isStanding(id)) this.dirty.add(id);
      }
    }
    for (const id of [...settled].sort((a, b) => a - b)) this.checkOverload(id, out);
  }

  private tippingUnit(lost: Set<number>) {
    for (const u of new Set([...lost].map((id) => this.unitOf[id]))) {
      const ids = this.units[u].filter((id) => this.isStanding(id));
      if (ids.length < 2) continue;
      const links = this.outer(u, this.below).filter((l) => !lost.has(l.lower));
      const { W, X, Z } = this.weightOn(u, ids);
      if (links.length && this.tips(ids, links, X / W, Z / W)) return u;
    }
    return -1;
  }

  /** Verbindungen einer Einheit zu anderen stehenden Einheiten */
  private outer(u: number, links: number[][]) {
    const out: SupportLink[] = [];
    for (const id of this.units[u]) {
      if (!this.isStanding(id)) continue;
      for (const i of links[id]) {
        const l = this.supports[i];
        if (this.isStanding(l.lower) && this.isStanding(l.upper) && this.unitOf[l.lower] !== this.unitOf[l.upper]) out.push(l);
      }
    }
    return out;
  }

  /** Eigengewicht plus alles, was die Einheit von oben bekommt, mit Hebelsummen */
  private weightOn(u: number, ids: number[], over = this.outer(u, this.above)) {
    let W = 0, X = 0, Z = 0;
    const own = new Map<number, number>();
    for (const id of ids) {
      const p = this.parts[id];
      W += p.mass; X += p.mass * p.pos[0]; Z += p.mass * p.pos[2];
      own.set(id, p.mass);
    }
    for (const l of over) {
      W += l.force; X += (l.force * (l.x0 + l.x1)) / 2; Z += (l.force * (l.z0 + l.z1)) / 2;
      own.set(l.lower, own.get(l.lower)! + l.force);
    }
    return { W, X, Z, own };
  }

  private closure(seeds: number[], links: number[][], end: 'upper' | 'lower') {
    const set = new Set<number>();
    const queue: number[] = [];
    const add = (id: number) => {
      for (const q of this.units[this.unitOf[id]]) if (this.isStanding(q) && !set.has(q)) { set.add(q); queue.push(q); }
    };
    seeds.forEach(add);
    for (let i = 0; i < queue.length; i++) for (const l of links[queue[i]]) {
      const next = this.supports[l][end];
      if (this.isStanding(next)) add(next);
    }
    return set;
  }

  /** Schritt 1: Teile der Menge ohne Weg ueber support_below zum Boden */
  private unsupported(area: Set<number>, without?: Set<number>) {
    const ok: number[] = [];
    const lost = new Set(area);
    const settle = (id: number) => { if (lost.delete(id)) ok.push(id); };
    for (const id of area) {
      if (without?.has(id)) continue;
      if (this.parts[id].isGrounded || this.below[id].some((l) => {
        const low = this.supports[l].lower;
        return this.isStanding(low) && !area.has(low);
      })) settle(id);
    }
    for (let i = 0; i < ok.length; i++) for (const l of this.above[ok[i]]) {
      const id = this.supports[l].upper;
      if (!without?.has(id)) settle(id);
    }
    return lost;
  }

  private components(ids: Set<number>) {
    const open = new Set(ids);
    const result: number[][] = [];
    for (const start of [...ids].sort((a, b) => a - b)) {
      if (!open.delete(start)) continue;
      const list = [start];
      for (let i = 0; i < list.length; i++) {
        const id = list[i];
        const near = [
          ...this.above[id].map((l) => this.supports[l].upper), ...this.below[id].map((l) => this.supports[l].lower),
          ...this.tied[id], ...this.units[this.unitOf[id]],
        ];
        for (const n of near) if (open.delete(n)) list.push(n);
      }
      result.push(list.sort((a, b) => a - b));
    }
    return result;
  }

  /** Schritt 2: die kippende Einheit samt allem, was nur auf ihr steht */
  private superstructure(unit: number) {
    const own = new Set(this.units[unit].filter((id) => this.isStanding(id)));
    const over = this.closure([...own], this.above, 'upper');
    const lost = this.unsupported(over, own);
    return this.components(lost).find((c) => c.some((id) => own.has(id)))!;
  }

  private detach(parts: number[], cause: CollapseClusterEvent['cause'], out: StaticsResult) {
    const unit = parts.map((id) => this.unitOf[id]).find((u) => this.sags.has(u));
    out.clusters.push({ parts, cause, sag: unit === undefined ? null : this.sags.get(unit)! });
    for (const id of parts) this.leave(id, 'detached');
  }

  /** Schritt 3: Lasten von oben nach unten. Nennt die kippenden Einheiten, die unterste zuletzt. */
  private loads(area: Set<number>): number[] {
    const units = [...new Set([...area].map((id) => this.unitOf[id]))].sort((a, b) => a - b);
    const inArea = new Set(units);
    const waiting = new Map<number, number>(), over = new Map<number, SupportLink[]>();
    for (const u of units) {
      const links = this.outer(u, this.above);
      let n = 0;
      for (const l of links) if (inArea.has(this.unitOf[l.upper])) n++;
      over.set(u, links);
      waiting.set(u, n);
    }
    const order = units.filter((u) => !waiting.get(u));
    const tipping: number[] = [];
    for (let i = 0; i < order.length; i++) {
      const u = order[i];
      const ids = this.units[u].filter((id) => this.isStanding(id));
      const { W, X, Z, own } = this.weightOn(u, ids, over.get(u));
      const links = this.outer(u, this.below);
      const grounded = ids.some((id) => this.parts[id].isGrounded);
      if (!grounded && this.tips(ids, links, X / W, Z / W)) tipping.push(u);
      if (links.length) this.distribute(u, links, W, X / W, Z / W);
      const single = ids.length === 1;
      for (const id of ids) this.parts[id].load = single ? W : own.get(id)!;
      for (const l of links) {
        const lower = this.unitOf[l.lower];
        const left = (waiting.get(lower) ?? 0) - 1;
        waiting.set(lower, left);
        if (left === 0) order.push(lower);
      }
    }
    return tipping;
  }

  /** Wohin ein Turm faellt: vom Rest seiner Pfeiler zum Schwerpunkt. `pull` ist 0 am heilen Bau und 1, sobald er kippt. */
  lean(): { pivot: Point2; dir: Point2; pull: number } | null {
    for (let u = 0; u < this.units.length; u++) {
      const below = this.units[u].flatMap((id) => this.below[id]).map((l) => this.supports[l]);
      if (new Set(below.map((l) => this.parts[l.lower].row).filter(Boolean)).size <= 2) continue;
      const ids = this.units[u].filter((id) => this.isStanding(id)), links = this.outer(u, this.below);
      if (!ids.length || !links.length) return null;
      const { W, X, Z } = this.weightOn(u, ids), area = links.reduce((a, l) => a + l.area, 0);
      const cx = links.reduce((a, l) => a + l.area * (l.x0 + l.x1), 0) / (2 * area), cz = links.reduce((a, l) => a + l.area * (l.z0 + l.z1), 0) / (2 * area);
      const dx = X / W - cx, dz = Z / W - cz, n = Math.hypot(dx, dz);
      const edge = Math.max(...links.map((l) => ((l.x0 + l.x1) / 2 - cx) * dx + ((l.z0 + l.z1) / 2 - cz) * dz)) / (n || 1);
      return { pivot: [X / W, Z / W], dir: n > 1e-6 ? [dx / n, dz / n] : [0, 0], pull: Math.min(1, n / Math.max(edge, 1e-6)) };
    }
    return null;
  }

  private tips(ids: number[], links: SupportLink[], x: number, z: number) {
    // Schwerpunkt ueber einer Auflage: Dann kippt nichts, und die Huelle bleibt ungerechnet
    for (const l of links) if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1) return false;
    const corners: Point2[] = links.flatMap((l) => l.corners ?? [[l.x0, l.z0], [l.x0, l.z1], [l.x1, l.z0], [l.x1, l.z1]] as Point2[]);
    const out = outsideDistance(corners, x, z);
    return out > S.tipTolerance && out > S.tipTolerance + (ids.some((id) => this.tied[id].some((n) => this.isStanding(n) && !ids.includes(n))) ? S.tieTolerance : 0);
  }

  /** Einheiten geben Last nach Hebel an ihre Stuetzenreihen, Einzelteile nach Auflageflaeche */
  private distribute(unit: number, links: SupportLink[], W: number, x: number, z: number) {
    const rowOf = (l: SupportLink) => this.parts[l.lower].row;
    if (!links.every((l) => rowOf(l) !== null)) {
      let area = 0;
      for (const l of links) area += l.area;
      for (const l of links) l.force = (W * l.area) / area;
      return;
    }
    const all = this.units[unit].flatMap((id) => this.below[id]).map((l) => this.supports[l]).filter((l) => rowOf(l) !== null);
    if (new Set(all.map(rowOf)).size > 2) { this.press(links, W, x, z); return; }
    const rows = [...new Set(links.map(rowOf))].map((row) => {
      const alive = links.filter((l) => rowOf(l) === row);
      return { row, alive, z: alive.reduce((a, l) => a + l.z0 + l.z1, 0) / (2 * alive.length) };
    });
    rows.forEach((r, i) => {
      let share = 1 / rows.length;
      if (rows.length === 2) {
        const other = rows[1 - i];
        share = Math.max(0, Math.min(1, (z - other.z) / (r.z - other.z)));
      }
      this.distributeRow(r.alive, all.filter((l) => rowOf(l) === r.row), W * share);
    });
  }

  /** Ein Turm steht wie ein starrer Fuss auf vielen Pfeilern: Der Druck steigt gleichmaessig zu der Seite, auf der etwas fehlt. Zug gibt es nicht. */
  private press(links: SupportLink[], W: number, x: number, z: number) {
    let held = links;
    for (const l of links) l.force = 0;
    for (;;) {
      const area = held.reduce((a, l) => a + l.area, 0);
      const mid = held.map((l) => [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2]);
      const mean = (k: number) => held.reduce((a, l, i) => a + l.area * mid[i][k], 0) / area;
      const cx = mean(0), cz = mean(1), dx = x - cx, dz = z - cz;
      const sum = (f: (a: number, b: number) => number) => held.reduce((a, l, i) => a + l.area * f(mid[i][0] - cx, mid[i][1] - cz), 0);
      const xx = sum((a) => a * a), zz = sum((_, b) => b * b), xz = sum((a, b) => a * b), det = xx * zz - xz * xz;
      // Stehen die Pfeiler in einer Linie, gibt es quer dazu keinen Hebel
      const flat = det < 1e-6 * Math.max(xx, zz) ** 2;
      const bx = flat ? (xx > zz ? dx / xx : 0) : (dx * zz - dz * xz) / det, bz = flat ? (zz >= xx && zz > 0 ? dz / zz : 0) : (dz * xx - dx * xz) / det;
      const force = held.map((l, i) => l.area * W * (1 / area + bx * (mid[i][0] - cx) + bz * (mid[i][1] - cz)));
      const rest = held.filter((_, i) => force[i] > 0);
      if (rest.length === held.length) { held.forEach((l, i) => { l.force = force[i]; }); return; }
      held = rest;
    }
  }

  /** Eine ausgefallene Stuetze belastet ihre Nachbarn staerker als den Rest der Reihe */
  private distributeRow(alive: SupportLink[], all: SupportLink[], W: number) {
    const total = all.reduce((a, l) => a + l.area, 0);
    const left = alive.reduce((a, l) => a + l.area, 0);
    // Am Ring laeuft die Reihe mal laengs der einen, mal laengs der anderen Achse
    const wide = (k: 'x0' | 'z0') => Math.max(...all.map((l) => l[k])) - Math.min(...all.map((l) => l[k]));
    const mid = all[0].corners && wide('z0') > wide('x0') ? (l: SupportLink) => l.z0 + l.z1 : (l: SupportLink) => l.x0 + l.x1;
    for (const l of alive) l.force = (W * l.area) / total;
    for (const gone of all) {
      if (alive.includes(gone)) continue;
      const load = (W * gone.area) / total;
      const lower = alive.filter((l) => mid(l) < mid(gone)).sort((a, b) => mid(b) - mid(a))[0];
      const upper = alive.filter((l) => mid(l) > mid(gone)).sort((a, b) => mid(a) - mid(b))[0];
      const near = [lower, upper].filter(Boolean);
      for (const l of alive) l.force += (load * (1 - S.neighbourShare) * l.area) / left;
      for (const l of near) l.force += (load * S.neighbourShare) / near.length;
    }
  }

  private checkOverload(id: number, out: StaticsResult) {
    const p = this.parts[id];
    if (!this.isStanding(id) || p.unit !== null) return;
    const over = p.load > this.capacity(id) * (1 + 1e-9);
    if (over && p.shaft && p.state !== 'cracking') { this.overloaded.add(p.shaft); return; }
    if (over && p.state !== 'cracking') {
      p.state = 'cracking';
      p.crackTimer = S.crackSeconds;
      out.crackStarted.push(id);
    } else if (!over && p.state === 'cracking') {
      p.state = p.hp <= p.maxHp * S.crackedAt ? 'cracked' : 'intact';
      p.crackTimer = 0;
    }
  }

  private crackShafts(out: StaticsResult) {
    const worst = (ids: number[]) => Math.max(...ids.map((id) => this.stress(id)));
    const open = [...this.overloaded].map((name) => ({ name, ids: this.shafts.get(name)!.filter((id) => this.isStanding(id)) }))
      .sort((a, b) => worst(b.ids) - worst(a.ids) || a.ids[0] - b.ids[0]);
    for (const { name, ids } of open) {
      const over = ids.filter((id) => this.parts[id].load > this.capacity(id) * (1 + 1e-9));
      if (!over.length || ids.some((id) => this.parts[id].state === 'cracking')) { this.overloaded.delete(name); continue; }
      const row = this.parts[ids[0]].row!;
      if (this.clock - (this.lastCrack.get(row) ?? -Infinity) < S.rowStagger - 1e-9) continue;
      // Die am staerksten beschaedigte Trommel, bei Gleichstand die in Augenhoehe
      const p = over.map((id) => this.parts[id]).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp
        || Math.abs(a.pos[1] - S.crackHeight) - Math.abs(b.pos[1] - S.crackHeight))[0];
      p.state = 'cracking';
      p.crackTimer = S.crackSeconds;
      out.crackStarted.push(p.id);
      this.lastCrack.set(row, this.clock);
      this.overloaded.delete(name);
    }
  }

  // Schieflage

  sagOf(id: number): Sag | null { return this.sags.get(this.unitOf[id]) ?? null; }

  private updateSags(dt: number) {
    const active = new Set<number>();
    const failing = (id: number) => (this.parts[id].shaft ? this.shafts.get(this.parts[id].shaft!)! : [id]).some((q) => this.parts[q].state === 'cracking');
    for (const p of this.parts) if (p.row && failing(p.id)) for (const l of this.above[p.id]) {
      const up = this.supports[l].upper;
      if (this.isStanding(up) && !this.parts[up].row) active.add(this.unitOf[up]);
    }
    for (const u of active) {
      const links = this.units[u].flatMap((id) => this.below[id]).map((l) => this.supports[l])
        .filter((l) => this.isStanding(l.lower) && this.unitOf[l.lower] !== u);
      const weak = links.filter((l) => failing(l.lower));
      const firm = links.filter((l) => !failing(l.lower));
      if (!firm.length) continue;
      const centre = (ls: SupportLink[]) => [
        ls.reduce((a, l) => a + l.x0 + l.x1, 0) / (2 * ls.length), ls.reduce((a, l) => a + l.z0 + l.z1, 0) / (2 * ls.length),
      ];
      const [wx, wz] = centre(weak), [fx, fz] = centre(firm);
      const dist = Math.max(0.5, Math.hypot(wx - fx, wz - fz));
      const dx = (wx - fx) / dist, dz = (wz - fz) / dist;
      const progress = 1 - Math.min(...weak.flatMap((l) => (this.parts[l.lower].shaft ? this.shafts.get(this.parts[l.lower].shaft!)! : [l.lower]))
        .filter((id) => this.parts[id].state === 'cracking').map((id) => this.parts[id].crackTimer)) / S.crackSeconds;
      const full = S.sagMetres / dist;
      const top = this.parts[firm[0].lower];
      this.sags.set(u, {
        pivot: [fx, top.pos[1] + top.halfExtents[1], fz], axis: [dz, 0, -dx],
        angle: full * progress * progress, rate: (2 * full * progress) / S.crackSeconds,
      });
    }
    for (const [u, sag] of this.sags) {
      if (active.has(u)) continue;
      const angle = sag.angle - dt * 0.3;
      if (angle <= 0 || !this.units[u].some((id) => this.isStanding(id))) this.sags.delete(u);
      else this.sags.set(u, { ...sag, angle, rate: 0 });
    }
  }
}

import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Simulation } from '../sim/Simulation';
import type { WorldEvent } from './events';
import { beltSpot, type Belt } from './belts';
import type { Chunk, Heap, Heaps } from './Heaps';
import { Roads, type Box } from './Roads';

const R = balance.robot;
type Task = 'frei' | 'hin' | 'laden' | 'zurueck' | 'kippen';

/** Raeumroboter. Die Ladung liegt als Brocken in `Heaps.flying` und zaehlt damit weiter zu den Haufen. */
export interface Robot {
  pos: Vec3; from: Vec3; yaw: number; yawFrom: number; task: Task; heap: Heap | null; wait: number; path: [number, number][]; cargo: Chunk[];
  /** Wohin er kippt: aufs Band oder in die Rutsche */
  drop: { at: Vec3; belt: Belt | null } | null;
  /** Geladene Substanz */
  readonly load: number;
  /** 0 am Boden, 1 zum Kippen gehoben, nur fuer die Anzeige */
  lift: number; fill: number;
}

/** Fahren selbst zu liegendem Schutt, laden ihn und kippen ihn in die naechste Rutsche */
export class Fleet {
  readonly list: Robot[] = [];
  private roads: Roads;
  /** Aendert sich mit jedem Teil, das faellt */
  private stale = true;
  private speed = R.speed;
  private skip = new Map<number, number>();

  constructor(private sim: Simulation, private heaps: Heaps, private solid: () => Iterable<Box>, private chutes: () => Vec3[], half: readonly [number, number], private belts: () => Belt[] = () => []) {
    this.roads = new Roads(half, R.width, 1);
  }

  /** Etwas Stehendes ist weg oder eine Rutsche steht neu */
  changed() { this.stale = true; }

  private hire() {
    const [x, , z] = this.chutes()[0], turn = this.list.length * 1.1;
    this.roads.flood(x + Math.sin(turn) * 2.6, z + Math.cos(turn) * 2.6);
    const spot = this.roads.near(x + Math.sin(turn) * 2.6, z + Math.cos(turn) * 2.6, 3);
    const way = spot ? this.roads.path(spot.cell, x, z).at(-1) : null;
    const pos: Vec3 = way ? [way[0], 0, way[1]] : [x + Math.sin(turn) * 2.6, 0, z + Math.cos(turn) * 2.6];
    const cargo: Chunk[] = [];
    this.list.push({ pos, from: pos, yaw: turn, yawFrom: turn, task: 'frei', heap: null, wait: 0, path: [], cargo, drop: null, lift: 0, fill: 0, get load() { return cargo.reduce((a, c) => a + c.amount, 0); } });
  }

  step(dt: number, player: Vec3, sold: (amount: number, gain: number, at: Vec3) => void, events: WorldEvent[]) {
    const { sim } = this;
    this.speed = R.speed * (sim.economy.levels.nachtschicht ? balance.traits.nachtschicht.speed : 1);
    if (!sim.economy.robots()) return;
    if (this.stale) { this.stale = false; this.roads.build(this.solid()); }
    if (this.list.length < sim.economy.robots()) this.hire();
    const room = sim.economy.robotLoad();
    /** Hoechstens ein Fahrzeug plant je Schritt */
    let planned = false;
    for (const r of this.list) {
      r.from = r.pos;
      r.yawFrom = r.yaw;
      r.wait -= dt;
      if (r.heap && r.heap.amount <= 1e-9 && r.task !== 'laden') { r.heap = null; if (r.task === 'hin') r.task = 'frei'; }
      if (r.task === 'frei' && r.wait <= 0 && !planned) { planned = true; this.plan(r, room); }
      if (r.task === 'hin' || r.task === 'zurueck') this.drive(r, dt, player);
      if (r.task === 'laden' && r.wait <= 0) this.grab(r, room, events);
      if (r.task === 'kippen' && r.wait <= 0) this.dump(r, sold);
      r.lift += ((r.task === 'kippen' ? 1 : 0) - r.lift) * Math.min(1, dt * 6);
      r.fill = Math.min(1, r.load / room);
      const at = this.bucket(r);
      for (const c of r.cargo) { c.from = c.pos; c.pos = at; }
    }
  }

  /** Mitte der Schaufel */
  private bucket(r: Robot): Vec3 { return [r.pos[0] + Math.sin(r.yaw) * 0.62, 0.3 + r.lift * 1.1, r.pos[2] + Math.cos(r.yaw) * 0.62]; }

  private plan(r: Robot, room: number) {
    const { sim } = this, now = sim.time, load = r.load, free = room - load;
    this.roads.flood(r.pos[0], r.pos[2]);
    let best: { heap: Heap; cell: number } | null = null, score = Infinity;
    if (load < room * R.enough) {
      const taken = new Map<Heap, number>();
      for (const o of this.list) if (o !== r && o.heap) taken.set(o.heap, (taken.get(o.heap) ?? 0) + room - o.load);
      for (const h of this.heaps.list) {
        const left = h.amount - (taken.get(h) ?? 0);
        if (!h.resting || h.pos[1] > R.stretchUp || left <= 1e-3 || (this.skip.get(h.id) ?? 0) > now) continue;
        // Was zwischen Sockeln oder auf einem Absatz liegt, holt der lange Arm
        const spot = (h.pos[1] > R.reachUp ? null : this.roads.near(h.pos[0], h.pos[2], R.reach)) ?? this.roads.near(h.pos[0], h.pos[2], R.stretch);
        if (!spot) { this.skip.set(h.id, now + R.skipSeconds); continue; }
        if (load > 0 && spot.way > R.near) continue;
        // Kleine Haufen lohnen nur, wenn sie am Weg liegen
        const cost = (spot.way + 3) / Math.min(1, 0.15 + left / free);
        if (cost < score) { score = cost; best = { heap: h, cell: spot.cell }; }
      }
    }
    if (best) { r.heap = best.heap; r.task = 'hin'; r.path = this.roads.path(best.cell, r.pos[0], r.pos[2]); return; }
    r.wait = R.idleSeconds;
    if (load <= 0) return;
    const goals = [...this.chutes().map((at) => ({ at, belt: null as Belt | null })), ...this.belts().map((belt) => ({ at: beltSpot(belt, r.pos).at, belt }))];
    const home = goals.map((g) => ({ ...g, spot: this.roads.near(g.at[0], g.at[2], R.dumpReach) })).filter((g) => g.spot !== null).sort((a, b) => a.spot!.way - b.spot!.way)[0];
    if (home) { r.task = 'zurueck'; r.drop = home; r.path = this.roads.path(home.spot!.cell, r.pos[0], r.pos[2]); }
  }

  private face(r: Robot, x: number, z: number, dt: number) {
    const want = Math.atan2(x - r.pos[0], z - r.pos[2]);
    const off = Math.atan2(Math.sin(want - r.yaw), Math.cos(want - r.yaw));
    r.yaw += Math.max(-R.turn * dt, Math.min(R.turn * dt, off));
    return Math.abs(off);
  }

  private drive(r: Robot, dt: number, player: Vec3) {
    while (r.path.length && Math.hypot(r.path[0][0] - r.pos[0], r.path[0][1] - r.pos[2]) < 0.06) r.path.shift();
    const next = r.path[0];
    if (!next) {
      const goal = r.task === 'hin' ? r.heap!.pos : r.drop!.at;
      if (Math.hypot(goal[0] - r.pos[0], goal[2] - r.pos[2]) > 0.15 && this.face(r, goal[0], goal[2], dt) > 0.12) return;
      r.task = r.task === 'hin' ? 'laden' : 'kippen';
      r.wait = r.task === 'laden' ? R.loadSeconds : R.unloadSeconds;
      return;
    }
    const off = this.face(r, next[0], next[1], dt);
    if (off > 0.5) return;
    // Wer hinten faehrt, wartet. Vor dem Spieler halten alle an, aber nicht ewig.
    const ahead = (x: number, z: number, gap: number) => { const dx = x - r.pos[0], dz = z - r.pos[2]; return Math.hypot(dx, dz) < gap && dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw) > 0.2; };
    const jam = ahead(player[0], player[2], 1.3) || this.list.some((o) => o !== r && ahead(o.pos[0], o.pos[2], 1.2) && this.list.indexOf(o) < this.list.indexOf(r));
    if (jam && r.wait > -R.patience) return;
    if (!jam) r.wait = 0;
    const d = Math.hypot(next[0] - r.pos[0], next[1] - r.pos[2]), k = Math.min(1, (this.speed * dt * Math.max(0.3, Math.cos(off))) / d);
    r.pos = [r.pos[0] + (next[0] - r.pos[0]) * k, 0, r.pos[2] + (next[1] - r.pos[2]) * k];
  }

  private grab(r: Robot, room: number, events: WorldEvent[]) {
    const h = r.heap;
    r.heap = null;
    r.task = 'frei';
    r.wait = 0;
    if (!h || h.amount <= 0) return;
    const amount = Math.min(h.amount, room - r.load);
    if (amount <= 0) return;
    this.heaps.carry(h, amount, r.cargo, this.bucket(r));
    events.push({ type: 'grab', pos: r.pos });
  }

  private dump(r: Robot, sold: (amount: number, gain: number, at: Vec3) => void) {
    let amount = 0, gain = 0;
    const belt = r.drop?.belt;
    r.drop = null;
    if (belt) {
      for (const c of r.cargo) this.heaps.ride(c, belt);
      r.cargo.length = 0;
      r.task = 'frei';
      r.wait = 0;
      return;
    }
    for (const c of r.cargo) { const s = this.sim.sellLoose(c.amount, c.chain); if (s) { amount += s.amount; gain += s.gain; } this.heaps.drop(c); }
    r.cargo.length = 0;
    r.task = 'frei';
    r.wait = 0;
    if (amount > 0) sold(amount, gain, r.pos);
  }
}

import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Simulation } from '../sim/Simulation';
import type { WorldEvent } from './events';
import type { Chunk, Heaps } from './Heaps';

const L = balance.loader;
/** `part` nennt das Bauteil, das hier steht. Ohne ist es Gelaende. */
export interface Block { pos: Vec3; half: Vec3; round?: boolean; part?: number; yaw?: number }
type Sold = (amount: number, gain: number, at: Vec3) => void;

/** Der Radlader. Der Spieler faehrt ihn selbst: Haufen laden sich beim Ueberfahren auf, an der Rutsche kippt er von allein.
 *  Die Ladung liegt wie beim Roboter als Brocken in `Heaps.flying` und zaehlt weiter zu den Haufen. */
export class Loader {
  pos: Vec3; from: Vec3;
  yaw: number; yawFrom: number;
  speed = 0;
  /** Einschlag von -1 bis 1 und gefahrene Strecke, nur fuer die Anzeige */
  steer = 0; way = 0;
  /** Schaufel: 0 am Boden, 1 zum Kippen gehoben */
  lift = 0; fill = 0;
  readonly cargo: Chunk[] = [];
  private dumping = false;
  private rest = 0;
  private bite = 0;

  constructor(private sim: Simulation, private heaps: Heaps, at: { pos: Vec3; yaw: number }) {
    this.pos = this.from = at.pos;
    this.yaw = this.yawFrom = at.yaw;
  }

  get load() { return this.cargo.reduce((a, c) => a + c.amount, 0); }
  /** Punkt vor (positiv) oder neben der Fahrzeugmitte */
  spot(ahead: number, side = 0, up = 0): Vec3 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return [this.pos[0] + s * ahead + c * side, up, this.pos[2] + c * ahead - s * side];
  }
  bucket(): Vec3 { return this.spot(L.bucket, 0, 0.4 + this.lift * 1.7); }
  seat(): Vec3 { return this.spot(L.seat[1], 0, L.seat[0]); }

  place(pos: Vec3, yaw: number) { this.pos = this.from = pos; this.yaw = this.yawFrom = yaw; this.speed = 0; }

  /** Ein Schritt. Ohne Fahrer rollt er nur aus. */
  step(dt: number, side: number, forward: number, blocks: readonly Block[], chutes: readonly Vec3[], events: WorldEvent[], ram: (part: number, damage: number, at: Vec3) => void, sold: Sold) {
    const { economy } = this.sim;
    this.from = this.pos;
    this.yawFrom = this.yaw;
    this.rest -= dt;
    this.bite -= dt;
    const quick = economy.trait('radlader', 2) ? balance.traits.radlader.speed : 1;
    const want = (forward > 0 ? L.speed * quick : L.reverse) * forward;
    const change = L.accel * (forward === 0 || want * this.speed < 0 ? 1.8 : 1) * dt;
    this.speed += Math.max(-change, Math.min(change, want - this.speed));
    this.steer += (side - this.steer) * Math.min(1, dt * 7);
    // Wer steht, lenkt nicht; schon beim Anrollen wendet die Knicklenkung eng
    this.yaw -= this.steer * L.turn * Math.max(-1, Math.min(1, this.speed / 2)) * dt;
    const d = this.speed * dt;
    this.way += d;
    this.pos = [this.pos[0] + Math.sin(this.yaw) * d, 0, this.pos[2] + Math.cos(this.yaw) * d];
    this.collide(blocks, events, ram);
    this.dump(dt, chutes, sold);
    if (!this.dumping) this.scoop(events);
    this.lift += ((this.dumping ? 1 : 0) - this.lift) * Math.min(1, dt * 7);
    this.fill = Math.min(1, this.load / Math.max(1e-9, economy.loaderLoad()));
    const at = this.bucket();
    for (const c of this.cargo) { c.from = c.pos; c.pos = at; }
  }

  /** Drei Kreise hintereinander: Heck, Vorderwagen, Schaufel */
  private collide(blocks: readonly Block[], events: WorldEvent[], ram: (part: number, damage: number, at: Vec3) => void) {
    const [hx, hz] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    let struck: { part: number; at: Vec3 } | null = null, wall = false;
    for (const [ahead, r] of L.hull) for (const b of blocks) {
      if (b.pos[1] - b.half[1] > L.height || b.pos[1] + b.half[1] < L.step) continue;
      const [x, , z] = this.spot(ahead), ex = x - b.pos[0], ez = z - b.pos[2], s = Math.sin(b.yaw ?? 0), q = Math.cos(b.yaw ?? 0);
      const rx = ex * q - ez * s, rz = ex * s + ez * q;
      let dx: number, dz: number, gap: number;
      if (b.round) { const n = Math.hypot(rx, rz) || 1e-6; gap = n - b.half[0]; dx = rx / n; dz = rz / n; } else {
        const cx = Math.max(-b.half[0], Math.min(b.half[0], rx)), cz = Math.max(-b.half[2], Math.min(b.half[2], rz));
        const n = Math.hypot(rx - cx, rz - cz);
        if (n > 1e-6) { gap = n; dx = (rx - cx) / n; dz = (rz - cz) / n; } else {
          // Mitte steckt im Klotz: auf dem kuerzesten Weg hinaus
          const ox = b.half[0] - Math.abs(rx), oz = b.half[2] - Math.abs(rz);
          [dx, dz, gap] = ox < oz ? [Math.sign(rx) || 1, 0, -ox] : [0, Math.sign(rz) || 1, -oz];
        }
      }
      if (gap >= r) continue;
      [dx, dz] = [dx * q + dz * s, dz * q - dx * s];
      this.pos = [this.pos[0] + dx * (r - gap), 0, this.pos[2] + dz * (r - gap)];
      const into = -(dx * hx + dz * hz) * Math.sign(this.speed);
      if (into < 0.5) continue;
      wall = true;
      if (b.part !== undefined) struck ??= { part: b.part, at: [x - dx * r, 0.8, z - dz * r] };
    }
    if (!wall) return;
    const force = Math.abs(this.speed) / L.speed;
    if (Math.abs(this.speed) > L.ramSpeed && this.rest <= 0) {
      this.rest = L.ramPause;
      const at = struck?.at ?? this.spot(this.speed > 0 ? L.bucket : -L.bucket, 0, 0.6);
      events.push({ type: 'ram', pos: at, force, part: struck?.part ?? -1 });
      if (struck) { ram(struck.part, this.sim.economy.ramDamage() * force, struck.at); this.speed *= -0.25; return; }
    }
    this.speed *= 0.6;
  }

  private scoop(events: WorldEvent[]) {
    let free = this.sim.economy.loaderLoad() - this.load;
    if (free <= 1e-6) return;
    const [x, , z] = this.bucket(), reach = L.reach * (this.sim.economy.levels.schaufelkunde ? balance.traits.schaufelkunde.reach : 1);
    let any = false;
    for (const h of this.heaps.list) {
      if (!h.resting || h.amount <= 0 || h.pos[1] > L.reachUp || Math.hypot(h.pos[0] - x, h.pos[2] - z) > reach) continue;
      const n = Math.min(h.amount, free);
      this.heaps.carry(h, n, this.cargo, this.bucket());
      free -= n;
      any = true;
      if (free <= 1e-6) break;
    }
    if (any && this.bite <= 0) { this.bite = 0.35; events.push({ type: 'grab', pos: this.bucket() }); }
  }

  private dump(dt: number, chutes: readonly Vec3[], sold: Sold) {
    const [x, , z] = this.bucket();
    // Fehlt nur noch der letzte Rest, muss niemand mehr zur Rutsche
    this.dumping = this.cargo.length > 0 && (this.sim.autoCollect() || chutes.some((c) => Math.hypot(c[0] - x, c[2] - z) < L.dumpReach));
    if (!this.dumping || this.lift < 0.55) return;
    let left = (this.sim.economy.loaderLoad() * dt) / L.dumpSeconds, amount = 0, gain = 0;
    for (const c of [...this.cargo]) {
      const n = c.amount - left < 1e-6 ? c.amount : Math.min(c.amount, left);
      const s = this.sim.sellLoose(n, c.chain);
      if (s) { amount += s.amount; gain += s.gain; }
      c.amount -= n;
      left -= n;
      if (c.amount <= 0) { this.heaps.drop(c); this.cargo.splice(this.cargo.indexOf(c), 1); }
      if (left <= 1e-6) break;
    }
    if (amount > 0) sold(amount, gain, this.bucket());
  }
}

import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';
import type { Simulation } from '../sim/Simulation';
import { beltSpot, type Belt } from './belts';
import type { WorldEvent } from './events';
import { add, distance, length, scale, sub } from './math';
import { bulkOf, hitMound, moundOf } from './mound';
import type { PhysicsWorld } from './PhysicsWorld';

const P = balance.physics;
const B = balance.player;
const CRANE = { kahn: balance.barge, kipper: balance.truck };

export interface Heap { readonly id: number; pos: Vec3; from: Vec3; amount: number; readonly chain: number; vy: number; resting: boolean; /** Wie oft er schon von einem schmalen Bauteil gerutscht ist */ slips: number; age: number;
  /** Anteil Kupfer von der Quadriga, nur fuer die Anzeige. Der Spielstand kennt ihn nicht. */
  copper: number;
  /** Wie tief es noch faellt, nur fuer die Anzeige */
  drop: number }
/** Wohin loser Schutt unterwegs ist: in den Rucksack, durch den Schlauch, aufs Band oder in der Schaufel eines Roboters */
export type Way = 'rucksack' | 'schlauch' | 'band' | 'schaufel' | 'kahn' | 'kipper';
export interface Chunk { readonly id: number; amount: number; chain: number; copper: number; start: Vec3; pos: Vec3; from: Vec3; t: number; duration: number; way: Way;
  /** Erst ein Satz aufs Band, dann faehrt es mit zur Rutsche. Alles andere folgt dem Spieler oder dem Roboter. */
  ride: { on: Vec3; to: Vec3; seconds: number } | null }
type Sold = (amount: number, gain: number, by: 'schlauch' | 'band' | 'kahn' | 'kipper', at: Vec3) => void;

/** Liegender Schutt. Haufen sind keine Physikkoerper, sie sacken nur auf die naechste Flaeche. */
export class Heaps {
  readonly list: Heap[] = [];
  readonly flying: Chunk[] = [];
  private nextId = 1;
  private pause = 0;
  private warned = false;
  private hose = { due: 0, wait: 0 };
  private belt = { due: 0, wait: 0 };

  private readonly bulk: number;

  /** `half`: Schutt, der ueber den Zaun faellt, rutscht zurueck. Sonst waere das Bauwerk nie fertig. */
  constructor(private sim: Simulation, private physics: PhysicsWorld, private half: readonly [number, number]) { this.bulk = bulkOf(sim.graph.parts, sim.def.substance); }

  private blend(h: { copper: number; amount: number }, amount: number, copper: number) { h.copper = (h.copper * h.amount + copper * amount) / (h.amount + amount); h.amount += amount; }

  add(pos: Vec3, amount: number, chain: number, copper = 0) {
    if (amount <= 0) return;
    const [w, d] = this.half.map((h) => h - 1.2);
    if (Math.abs(pos[0]) > w || Math.abs(pos[2]) > d) pos = [Math.max(-w, Math.min(w, pos[0])), pos[1], Math.max(-d, Math.min(d, pos[2]))];
    if (this.list.length >= P.maxHeaps) {
      const near = this.nearest(pos, chain);
      // Faellt er weit weg von allem anderen, ruecken dafuer woanders zwei Haufen zusammen
      if (near && (distance(near.pos, pos) < P.heapApart || !this.crowd(amount))) { this.blend(near, amount, copper); return; }
    }
    this.list.push({ id: this.nextId++, pos, from: pos, amount, chain, vy: 0, resting: false, age: 0, copper, drop: 0, slips: 0 });
  }

  private nearest(pos: Vec3, chain: number, not: Heap | null = null) {
    let near: Heap | null = null, best = Infinity;
    for (const h of this.list) {
      if (h.chain !== chain || h === not) continue;
      const d = (h.pos[0] - pos[0]) ** 2 + (h.pos[1] - pos[1]) ** 2 + (h.pos[2] - pos[2]) ** 2;
      if (d < best) { best = d; near = h; }
    }
    return near;
  }
  /** Schlaegt den kleinsten Haufen seinem Nachbarn zu, wenn er kleiner ist als `amount` */
  private crowd(amount: number) {
    const least = this.list.reduce((a, h) => (h.amount < a.amount ? h : a));
    const near = least.amount < amount ? this.nearest(least.pos, least.chain, least) : null;
    if (!near || distance(near.pos, least.pos) > P.heapApart) return false;
    this.blend(near, least.amount, least.copper);
    least.amount = 0;
    this.list.splice(this.list.indexOf(least), 1);
    return true;
  }

  /** Der Haufen, auf den der Blick zuerst trifft */
  aim(eye: Vec3, dir: Vec3, reach: number) {
    let best: { heap: Heap; pos: Vec3; way: number } | null = null;
    for (const heap of this.list) {
      if (!heap.resting || heap.amount <= 1e-6 || distance(heap.pos, eye) > reach + 12) continue;
      const way = hitMound(eye, dir, heap.pos, moundOf(heap.amount, this.bulk));
      if (way < Math.min(reach, best?.way ?? Infinity)) best = { heap, way, pos: add(eye, scale(dir, way)) };
    }
    return best;
  }
  /** Zerschlaegt einen Teil des Haufens. Was zerspringt, ist sofort verkauft. */
  smash(heap: Heap, amount: number) {
    const s = this.sim.shatter(Math.min(heap.amount, amount), heap.chain);
    if (s) heap.amount -= s.amount;
    return s;
  }

  /** Die Suppenkelle schaufelt aus den Haufen am Aufschlagpunkt direkt in den Rucksack */
  scoop(at: Vec3, amount: number, events: WorldEvent[], sold?: (amount: number, gain: number, at: Vec3) => void) {
    for (const h of this.list) {
      if (amount <= 1e-6 || distance(h.pos, at) > B.scoopRadius) continue;
      if (sold) {
        const s = this.sim.sellLoose(Math.min(h.amount, amount), h.chain);
        if (s) { h.amount -= s.amount; amount -= s.amount; sold(s.amount, s.gain, h.pos); }
        continue;
      }
      const taken = this.sim.stow(Math.min(h.amount, amount), h.chain);
      h.amount -= taken;
      amount -= taken;
      if (taken > 0) events.push({ type: 'pickup', amount: taken });
    }
  }

  // Geraete

  private send(h: Heap, amount: number, way: Way, seconds: number, ride: Chunk['ride'] = null) {
    h.amount -= amount;
    const start = add(h.pos, [0, 0.1, 0]);
    this.flying.push({ id: this.nextId++, amount, chain: h.chain, copper: h.copper, start, pos: start, from: start, t: 0, duration: seconds, way, ride });
  }

  /** Schuttsauger: saugt `amount` aus den Haufen vor der Duese. Was sie nicht hergeben, kommt aus dem Rucksack. */
  suck(dt: number, eye: Vec3, dir: Vec3, range: number, amount: number, cone = balance.hose.cone, grabs = 3) {
    const { hose } = this, H = balance.hose;
    hose.due += amount;
    if ((hose.wait -= dt) > 0) return null;
    hose.wait = H.pause;
    const near = this.list.filter((h) => h.resting && h.amount > 0).map((h) => ({ h, d: distance(h.pos, eye), to: sub(h.pos, eye) }))
      .filter(({ d, to }) => d < range && (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / (d || 1) > cone).sort((a, b) => a.d - b.d);
    // Ein grosser Haufen rutscht nach und kommt schneller als einzelne Brocken
    let left = hose.due * (1 + Math.min(H.bulkMost, (near[0]?.h.amount ?? 0) / H.bulk));
    hose.due = 0;
    for (const { h, d } of near.slice(0, grabs)) {
      const n = Math.min(h.amount, left);
      if (n <= 1e-9) break;
      this.send(h, n, 'schlauch', Math.max(0.15, d / H.speed));
      left -= n;
    }
    return left > 1e-9 ? this.sim.sell(left / this.sim.capacity()) : null;
  }

  /** Foerderbaender nehmen Schutt neben der Strecke auf und fahren ihn zur Rutsche */
  convey(dt: number, belts: Belt[], amount: number) {
    const { belt } = this, C = balance.belt;
    belt.due += amount;
    if ((belt.wait -= dt) > 0) return;
    belt.wait = C.pause;
    const near = belts.flatMap((b) => this.list.filter((h) => h.resting && h.amount > 0 && h.pos[1] < 4).map((h) => ({ h, b, spot: beltSpot(b, h.pos) })))
      .filter(({ spot, b }) => spot.off < b.reach).sort((a, b) => a.spot.off - b.spot.off);
    for (const { h, b, spot } of near.slice(0, C.grabs * belts.length)) {
      const n = Math.min(h.amount, belt.due);
      if (n <= 1e-9) break;
      this.send(h, n, 'band', Math.max(0.3, spot.off / C.hop), this.track(b, spot));
      belt.due -= n;
    }
    belt.due = 0;
  }

  private track(b: Belt, spot: { s: number; at: Vec3 }): Chunk['ride'] {
    const C = balance.belt;
    return { on: spot.at, to: [b.chute[0] + b.dir[0] * b.from, C.height + C.rise, b.chute[2] + b.dir[1] * b.from], seconds: spot.s / C.speed };
  }
  /** Ein Roboter kippt seine Schaufel aufs Band */
  ride(c: Chunk, b: Belt) {
    const spot = beltSpot(b, c.pos);
    Object.assign(c, { way: 'band', start: c.pos, from: c.pos, t: 0, duration: Math.max(0.3, spot.off / balance.belt.hop), ride: this.track(b, spot) } satisfies Partial<Chunk>);
  }

  /** Der Greifer eines Lastkahns oder Muldenkippers nimmt einen Teil des Haufens an Bord, dort wird er verkauft */
  hoist(h: Heap, amount: number, deck: Vec3, way: keyof typeof CRANE = 'kahn') { this.send(h, amount, way, Math.max(0.5, distance(h.pos, deck) / CRANE[way].hop), { on: deck, to: deck, seconds: 0 }); }

  /** Laedt einen Teil des Haufens in eine Schaufel. Die Menge zaehlt weiter als Haufen. */
  carry(h: Heap, amount: number, cargo: Chunk[], at: Vec3) {
    const same = cargo.find((c) => c.chain === h.chain);
    if (same) { this.blend(same, amount, h.copper); h.amount -= amount; return; }
    this.send(h, amount, 'schaufel', Infinity);
    const c = this.flying.at(-1)!;
    c.from = c.pos = at;
    cargo.push(c);
  }
  drop(c: Chunk) { const i = this.flying.indexOf(c); if (i >= 0) this.flying.splice(i, 1); }

  /** Nach jeder Aenderung an stehenden Teilen: Liegt noch alles auf? */
  recheck() { for (const h of this.list) if (h.pos[1] > 0.02) h.resting = false; }

  step(dt: number, chest: Vec3, events: WorldEvent[], sold: Sold, pick = true) {
    for (const h of this.list) {
      h.age += dt;
      h.from = h.pos;
      if (h.resting) continue;
      const floor = this.physics.surfaceBelow(h.pos);
      h.vy -= P.gravity * dt;
      let y = h.pos[1] + h.vy * dt;
      if (y <= floor + 0.01) {
        y = floor;
        const beside = floor > 1 && h.slips < P.slips ? this.physics.slipOff([h.pos[0], floor, h.pos[2]]) : null;
        if (beside) { h.pos = [beside[0], floor, beside[2]]; h.slips++; h.vy = -1; continue; }
        h.vy = 0; h.resting = true;
      }
      h.pos = [h.pos[0], y, h.pos[2]];
      h.drop = y - floor;
      if (h.resting) this.merge(h);
    }
    if (pick) this.collect(dt, chest, events);
    this.travel(dt, chest, events, sold);
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].amount <= 1e-9) this.list.splice(i, 1);
  }

  /** Alles, was liegt oder fliegt, fuer den Spielstand */
  snapshot(): [number, number, number, number, number][] {
    return [...this.list, ...this.flying].filter((h) => h.amount > 0).map((h) => [h.pos[0], h.pos[1], h.pos[2], h.amount, h.chain]);
  }

  private merge(h: Heap) {
    for (const o of this.list) {
      if (o === h || !o.resting || o.amount <= 0 || o.chain !== h.chain || distance(o.pos, h.pos) > P.heapMergeRadius) continue;
      this.blend(o, h.amount, h.copper);
      h.amount = 0;
      return;
    }
  }

  private collect(dt: number, chest: Vec3, events: WorldEvent[]) {
    const auto = this.sim.autoCollect();
    const coming = this.flying.filter((c) => c.way === 'rucksack');
    let free = this.sim.free() - coming.reduce((a, c) => a + c.amount, 0);
    this.pause -= dt;
    const near = this.list.filter((h) => h.resting && h.age > B.pickupDelay && (auto || distance(h.pos, chest) < this.sim.economy.magnetRadius()));
    if (near.length && free <= 1e-6 && !coming.length) {
      if (!this.warned) events.push({ type: 'full' });
      this.warned = true;
    } else if (free > this.sim.capacity() * 0.1) this.warned = false;
    if (!near.length || free <= 1e-6 || this.pause > 0) return;
    this.pause = B.pickupPause;
    near.sort((a, b) => distance(a.pos, chest) - distance(b.pos, chest));
    for (const h of near.slice(0, B.pickupHeaps)) {
      if (free <= 1e-6) break;
      const amount = Math.min(h.amount, free, Math.max(B.pickupMin, h.amount * B.pickupHeapShare, this.sim.capacity() * B.pickupLoadShare));
      free -= amount;
      this.send(h, amount, 'rucksack', Math.max(B.pickupFlight, distance(add(h.pos, [0, 0.1, 0]), chest) / B.pickupSpeed));
    }
  }

  private travel(dt: number, chest: Vec3, events: WorldEvent[], sold: Sold) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const c = this.flying[i];
      if (c.way === 'schaufel') continue;
      c.t += dt;
      c.from = c.pos;
      const k = Math.min(1, c.t / c.duration);
      const target: Vec3 = c.ride?.on ?? sub(chest, [0, c.way === 'schlauch' ? 0 : 0.35, 0]);
      const line = add(c.start, scale(sub(target, c.start), k * k));
      const arc = c.way === 'schlauch' ? 0 : c.way === 'kahn' || c.way === 'kipper' ? Math.sin(k * Math.PI) * CRANE[c.way].rise : Math.sin(k * Math.PI) * Math.min(0.7, length(sub(target, c.start)) * 0.25);
      c.pos = add(line, [0, arc, 0]);
      if (k < 1) continue;
      if (c.ride && c.t < c.duration + c.ride.seconds) {
        const { on, to, seconds } = c.ride, s = (c.t - c.duration) / seconds;
        // Die letzten Meter steigt das Band zur Oeffnung der Rutsche an
        c.pos = [on[0] + (to[0] - on[0]) * s, on[1] + (to[1] - on[1]) * Math.max(0, 1 - ((1 - s) * seconds * balance.belt.speed) / balance.belt.climb), on[2] + (to[2] - on[2]) * s];
        continue;
      }
      this.flying.splice(i, 1);
      if (c.way !== 'rucksack') {
        const s = this.sim.sellLoose(c.amount, c.chain);
        if (s) sold(s.amount, s.gain, c.way, c.pos);
        continue;
      }
      const taken = this.sim.stow(c.amount, c.chain);
      if (taken > 0) events.push({ type: 'pickup', amount: taken });
      if (c.amount - taken > 1e-9) this.add(add(chest, [0.4, -0.8, 0]), c.amount - taken, c.chain, c.copper);
    }
  }
}

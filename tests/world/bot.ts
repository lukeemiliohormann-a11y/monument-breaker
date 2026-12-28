import balance from '../../src/data/balance.json';
import { nearestOnPart, type Vec3 } from '../../src/sim/part';
import { distance, sub } from '../../src/world/math';
import type { ItemId, ToolId } from '../../src/sim/Economy';
import { bestPurchase } from '../sim/forecast';
import { Roads } from '../../src/world/Roads';
import { IDLE, STEP, type Input, type Session } from '../../src/world/Session';

/** Am Leuchtturm schlaegt er die Kerbe auf der Hafenseite, am Kolosseum erst alle Pfeiler */
const PLAN = /^(stuetze-v[lm]-1|saeule-v[123]-0|sockel-(z-1[-.\d]+|ecke-?1-1)-0|pfeiler-[abc]-\d+)$/;

/** Spielt nur ueber Eingaben: laufen, zielen, schlagen. Kennt keine Abkuerzung. */
export class Bot {
  goal: 'schlagen' | 'sammeln' | 'verkaufen' | 'fahren' = 'schlagen';
  private roads: Roads;
  private wheel: { path: [number, number][]; until: number; back: number; still: number; idle: number } = { path: [], until: 0, back: 0, still: 0, idle: 0 };
  /** Haufen, an die der Radlader nicht kam */
  private far = new Map<number, number>();
  private route: [number, number][] = [];
  private field: Int32Array | null = null;
  private grid: Uint8Array | null = null;
  private think = 0;
  private target = -1;
  /** Haufen, auf den die Duese zeigt */
  private dirt: Vec3 | null = null;
  private stuck = 0;
  private climb = false;
  /** Ab diesem Verhaeltnis schlaegt er zu, statt zu tragen. Den Radlader zaehlt er dreifach, damit er ihn nicht stehen laesst, sobald er einen Hammer hat. */
  static EAGER = 1;
  /** Haufen, die er nicht trifft, etwa hinter einer Kante, laesst er eine Weile aus */
  private crushing = false;
  private missed = new Map<number, number>();
  private pick = { id: -1, sold: 0, since: 0 };
  private skip = new Map<number, number>();
  /** Gekauft wird wie an der Werkbank, sobald das Geld reicht */
  readonly bought: { id: ItemId; at: number }[] = [];
  private wish: ItemId | null = null;
  /** Kantenlaenge einer Zelle. Weites Gelaende kommt mit groeberen aus. */
  private readonly cell: number;
  private readonly nx: number;
  private readonly nz: number;
  constructor(private s: Session, private shops = true, private pool?: readonly ItemId[]) {
    this.roads = new Roads(s.site.half, 1.15, 2.2);
    this.cell = s.site.half[1] > 90 ? 0.75 : s.site.half[1] > 60 ? 0.5 : 0.25;
    [this.nx, this.nz] = s.site.half.map((h) => Math.ceil((2 * h) / this.cell));
  }
  private ix(x: number) { return Math.max(0, Math.min(this.nx - 1, Math.floor(x / this.cell + this.nx / 2))); }
  private iz(z: number) { return Math.max(0, Math.min(this.nz - 1, Math.floor(z / this.cell + this.nz / 2))); }
  private cx(i: number) { return (i - this.nx / 2 + 0.5) * this.cell; }
  private cz(k: number) { return (k - this.nz / 2 + 0.5) * this.cell; }

  /** Waagerechte Reichweite des Magneten fuer einen Haufen in dieser Hoehe */
  private reachAt(y: number) { return Math.sqrt(Math.max(0, (this.s.sim.economy.magnetRadius() - 0.3) ** 2 - (y - 1.1) ** 2)); }

  private shop() {
    if (!this.shops) return;
    const e = this.s.sim.economy;
    this.wish ??= bestPurchase(e, 1, this.pool);
    while (this.wish && this.s.buy(this.wish)) {
      this.bought.push({ id: this.wish, at: this.s.sim.time });
      this.wish = bestPurchase(e, 1, this.pool);
    }
  }
  private chute() {
    const [x, , z] = this.s.player.pos;
    return this.s.site.chutes.slice(0, this.s.chutes).sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z))[0];
  }

  /** Was gerade in die Hand gehoert: geladenes Sprengzeug zuerst, sonst das staerkste Handwerkzeug, zum Raeumen der Sauger */
  private grip(): ToolId {
    const { economy } = this.s.sim;
    if (this.goal === 'sammeln' && this.crushing) return this.maul();
    if (this.goal !== 'schlagen') return this.sucks() ? 'schuttsauger' : economy.tool;
    if (this.s.charges.length) return 'dynamit';
    for (const id of ['panzerfaust', 'dynamit'] as const) if (economy.tools.includes(id) && this.s.ammo(id).ready >= (id === 'dynamit' ? this.s.ammo(id).shots : 1)) return id;
    const force = (id: ToolId) => balance.tools[id].damage * economy.boost(id);
    return economy.tools.filter((id) => !economy.blast(id)).sort((a, b) => force(b) - force(a))[0];
  }
  /** Der Sauger lohnt sich, sobald er mehr schafft als das Laufen */
  private sucks() { const e = this.s.sim.economy; return e.suction() > e.transport(); }

  /** Zum Zerschlagen das staerkste Handwerkzeug, das nicht schaufelt */
  maul(): ToolId {
    const { economy } = this.s.sim, rate = (id: ToolId) => economy.smashRate(id);
    return economy.tools.filter((id) => !economy.blast(id) && id !== 'suppenkelle' && id !== 'schuttsauger').sort((a, b) => rate(b) - rate(a))[0];
  }
  /** Zerschlagen lohnt sich, sobald es mehr schafft als Tragen, Saugen und Fahren */
  private smashes() { const e = this.s.sim.economy; return e.smashRate(this.maul()) > Bot.EAGER * Math.max(e.transport(), e.suction(), this.s.loader ? (3 * e.loaderLoad()) / balance.loader.cycle : 0); }

  // Radlader

  /** Er lohnt sich, wenn eine Fuhre mehr bringt als dieselbe Zeit mit Rucksack oder Sauger */
  private hauls() {
    const { s } = this, e = s.sim.economy;
    return !!s.loader && e.loaderLoad() / balance.loader.cycle > Math.max(e.suction(), e.transport());
  }
  private low() { const now = this.s.sim.time; return this.s.heaps.list.filter((h) => h.resting && h.amount > 0.05 && h.pos[1] < balance.loader.reachUp && !((this.far.get(h.id) ?? 0) > now)); }

  private plan() {
    const { s, wheel } = this, L = s.loader!, now = s.sim.time, low = this.low();
    const solid = [...s.sim.graph.parts.filter((p) => s.sim.graph.isStanding(p.id)).map((p) => ({ pos: p.pos, half: p.halfExtents, yaw: p.yaw })), ...s.site.props,
      ...s.site.chutes.slice(0, s.chutes).map(([x, , z]) => ({ pos: [x, 0.75, z] as Vec3, half: s.site.chuteHalf }))];
    this.roads.build(solid);
    this.roads.flood(L.pos[0], L.pos[2]);
    wheel.until = now + 1.5;
    const room = s.sim.economy.loaderLoad(), load = L.load;
    if (load < room * 0.7) {
      const open = low.map((h) => ({ h, spot: this.roads.near(h.pos[0], h.pos[2], 2.6) })).filter((o) => { if (!o.spot) this.far.set(o.h.id, now + 6); return o.spot; })
        .sort((a, b) => (a.spot!.way + 4) / Math.min(room, a.h.amount) - (b.spot!.way + 4) / Math.min(room, b.h.amount));
      if (open.length) { wheel.path = [...this.roads.path(open[0].spot!.cell, L.pos[0], L.pos[2]), [open[0].h.pos[0], open[0].h.pos[2]]]; wheel.idle = 0; return; }
    }
    if (load <= 0) { wheel.path = []; wheel.idle += 1.5; return; }
    const home = s.site.chutes.slice(0, s.chutes).map((c) => ({ c, spot: this.roads.near(c[0], c[2], 4) })).filter((o) => o.spot).sort((a, b) => a.spot!.way - b.spot!.way)[0];
    wheel.path = home ? [...this.roads.path(home.spot!.cell, L.pos[0], L.pos[2]), [home.c[0], home.c[2]]] : [];
  }

  private steer(input: Input): Input {
    const { s, wheel } = this, L = s.loader!;
    if (s.sim.time > wheel.until || !wheel.path.length) this.plan();
    if (wheel.idle > 2) { input.enter = true; wheel.idle = 0; this.goal = 'schlagen'; return input; }
    while (wheel.path.length > 1 && Math.hypot(wheel.path[0][0] - L.pos[0], wheel.path[0][1] - L.pos[2]) < 1.4) wheel.path.shift();
    if (!wheel.path.length) return input;
    if (L.lift > 0.3 && L.load > 0) return input;
    const [x, z] = wheel.path[0], want = Math.atan2(x - L.pos[0], z - L.pos[2]), off = Math.atan2(Math.sin(want - L.yaw), Math.cos(want - L.yaw));
    wheel.still = Math.abs(L.speed) < 0.4 ? wheel.still + STEP : 0;
    if (wheel.still > 0.7) { wheel.back = 0.9; wheel.still = 0; }
    // Zu eng zum Einlenken: zuruecksetzen, bis die Schaufel hinzeigt
    if (wheel.back <= 0 && Math.abs(off) > 0.8 && Math.hypot(x - L.pos[0], z - L.pos[2]) < 5.5) wheel.back = 0.5;
    if (wheel.back > 0 || Math.abs(off) > 1.9) { wheel.back -= STEP; input.forward = -1; input.side = Math.sign(off); return input; }
    input.forward = Math.abs(off) > 0.7 ? 0.5 : 1;
    input.side = Math.max(-1, Math.min(1, -off * 2.2));
    return input;
  }

  input(): Input {
    const { s } = this;
    if (s.driving) { this.shop(); this.goal = 'fahren'; return this.steer({ ...IDLE }); }
    this.think -= STEP;
    if (this.think <= 0) { this.think = 0.4; this.decide(); }
    const p = s.player.pos;
    const input: Input = { ...IDLE };
    while (this.route.length && Math.hypot(this.route[0][0] - p[0], this.route[0][1] - p[2]) < 0.2) this.route.shift();
    let look: Vec3 | null = null;
    if (this.goal === 'schlagen' && this.target >= 0) {
      const part = s.sim.graph.parts[this.target];
      look = nearestOnPart({ ...part, halfExtents: part.halfExtents.map((h) => Math.max(h * 0.7, h - 0.6)) as unknown as Vec3 }, s.player.eye());
      input.attack = distance(look, s.player.eye()) < balance.player.reach - 0.1;
    }
    if (this.climb && this.goal === 'fahren') { input.enter = true; this.climb = false; return input; }
    s.selectTool(this.grip());
    if (this.goal === 'sammeln' && this.dirt && this.crushing) {
      look = [this.dirt[0], this.dirt[1] + 0.15, this.dirt[2]];
      input.attack = distance(look, s.player.eye()) < balance.player.reach + 0.3;
      if (s.sim.ledger.sold > this.pick.sold + 1e-6) { this.pick.sold = s.sim.ledger.sold; this.pick.since = s.sim.time; }
      if (input.attack && s.sim.time - this.pick.since > 2.5) { this.missed.set(this.pick.id, s.sim.time + 90); this.pick.since = s.sim.time; this.think = 0; }
    } else if (this.goal === 'sammeln' && this.dirt && this.sucks()) {
      look = this.dirt;
      input.attack = true;
    }
    if (look) {
      const d = sub(look, s.player.eye());
      input.yaw = Math.atan2(-d[0], -d[2]);
      input.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
    }
    if (this.route.length) {
      const wx = this.route[0][0] - p[0], wz = this.route[0][1] - p[2], n = Math.hypot(wx, wz) || 1;
      if (!look) input.yaw = Math.atan2(-wx, -wz);
      const c = Math.cos(input.yaw), q = Math.sin(input.yaw);
      input.side = (wx * c - wz * q) / n;
      input.forward = -(wx * q + wz * c) / n;
      this.stuck = Math.hypot(p[0] - s.player.from[0], p[2] - s.player.from[2]) < 0.01 ? this.stuck + STEP : 0;
      if (this.stuck > 0.6) { input.jump = true; if (this.stuck > 1.5) { this.stuck = 0; input.side = 1; } }
    }
    return input;
  }

  private decide() {
    const { sim, player, heaps } = this.s;
    this.shop();
    this.flood(player.pos);
    const target = this.chute();
    // Holen Kaehne oder Kipper weit mehr, als er tragen kann, schlaegt er weiter, auch mit vollem Rucksack
    const fleet = this.s.barges.length ? sim.economy.bargeRate() : this.s.trucks.length ? sim.economy.truckRate() : 0;
    if (fleet > sim.economy.transport() * 4 && sim.ledger.standing > sim.crumb) { this.goal = 'schlagen'; this.pickPart(); return; }
    const auto = sim.autoCollect();
    const loose = heaps.list.filter((h) => h.resting && h.amount > 0.05);
    const pending = heaps.flying.length > 0;
    // Was hoch oben liegt, trifft er nicht, das holt der Magnet
    const near = !this.smashes() ? [] : loose.filter((h) => h.pos[1] < 1.4 && !((this.missed.get(h.id) ?? 0) > sim.time))
      .map((h) => ({ h, at: this.stand(h.pos[0], h.pos[2], Math.sqrt(Math.max(0.3, (balance.player.reach - 0.2) ** 2 - (h.pos[1] - 1.5) ** 2))) })).filter((r) => r.at).sort((a, b) => a.at!.steps - b.at!.steps);
    this.crushing = near.length > 0;
    const full = sim.free() < sim.capacity() * 0.04 && !this.sucks() && !near.length;
    const chute = Math.hypot(player.pos[0] - target[0], player.pos[2] - target[2]);
    if (this.goal === 'verkaufen' && sim.ledger.backpack > 0.01) { this.go(target[0], target[2], 2); return; }
    const first = sim.ledger.sold === 0 && sim.ledger.backpack >= 13;
    if (full || first || (sim.ledger.backpack > 0 && sim.ledger.standing + sim.ledger.falling < sim.crumb && !loose.length && !pending) || (auto && sim.ledger.backpack > 0 && chute > 2)) {
      this.goal = 'verkaufen';
      this.go(target[0], target[2], 2);
      return;
    }
    if (near.length) {
      const sum = near.reduce((a, r) => a + r.h.amount, 0);
      if (!auto && (sum > sim.economy.smashRate(this.maul()) * 3 || this.goal === 'sammeln' || sim.ledger.standing < sim.crumb)) {
        this.goal = 'sammeln';
        this.dirt = near[0].h.pos;
        if (this.pick.id !== near[0].h.id) this.pick = { id: near[0].h.id, sold: sim.ledger.sold, since: sim.time };
        this.route = distance(this.dirt, player.eye()) < balance.player.reach - 0.1 ? [] : this.path(near[0].at!.cell);
        return;
      }
      this.dirt = null;
    }
    if (this.hauls()) {
      const L = this.s.loader!, sum = this.low().reduce((a, h) => a + h.amount, 0), way = Math.hypot(L.pos[0] - player.pos[0], L.pos[2] - player.pos[2]);
      if (sum > sim.economy.loaderLoad() * 0.8 || this.goal === 'fahren' || (L.load > 0 && sim.ledger.standing < sim.crumb)) {
        this.goal = 'fahren';
        if (way < balance.loader.enter - 0.2) this.route = [];
        else this.go(L.pos[0], L.pos[2], 2.8);
        this.climb = way < balance.loader.enter - 0.2;
        return;
      }
    }
    if (this.sucks()) {
      // Von dort saugen, wo der Haufen in Reichweite liegt. Der Rucksack leert sich dabei von selbst.
      const range = balance.tools.schuttsauger.range - 1;
      const open = loose.map((h) => ({ h, at: this.stand(h.pos[0], h.pos[2], Math.sqrt(Math.max(0.5, range ** 2 - (h.pos[1] - 1.7) ** 2))) })).filter((r) => r.at).sort((a, b) => a.at!.steps - b.at!.steps);
      const sum = open.reduce((a, r) => a + r.h.amount, 0);
      if (open.length && (sum > sim.economy.suction() * 4 || this.goal === 'sammeln' || sim.ledger.standing < sim.crumb)) {
        this.goal = 'sammeln';
        this.dirt = open[0].h.pos;
        this.route = distance(this.dirt, player.eye()) < range ? [] : this.path(open[0].at!.cell);
        return;
      }
      this.dirt = null;
      if (sim.ledger.standing > sim.crumb) { this.goal = 'schlagen'; this.pickPart(); return; }
    }
    const reachable = loose.map((h) => ({ h, at: this.stand(h.pos[0], h.pos[2], this.reachAt(h.pos[1])) })).filter((r) => r.at).sort((a, b) => a.at!.steps - b.at!.steps);
    const lots = reachable.reduce((a, r) => a + r.h.amount, 0);
    if (reachable.length && !auto && (lots > sim.capacity() * 0.3 || this.goal === 'sammeln' || sim.ledger.standing < sim.crumb)) {
      this.goal = 'sammeln';
      const { h, at } = reachable[0];
      if (distance(h.pos, player.chest()) < sim.economy.magnetRadius() - 0.1) this.route = [];
      else this.route = this.path(at!.cell);
      return;
    }
    this.goal = 'schlagen';
    this.pickPart();
  }

  /** Abstand von der Mitte eines Teils, aus dem er es trifft. Dicke Mauern brauchen einen Platz davor. */
  private beside({ halfExtents: [a, , c] }: { halfExtents: Vec3 }) { return Math.min(a, c) > 1.4 ? Math.min(a, c) + 1.6 : 1.2 + Math.max(a, c) * 0.5; }

  /** Erst zwei Stuetzen der vorderen Reihe, danach das Naechstliegende */
  private pickPart() {
    const { sim } = this.s;
    const { graph } = sim;
    const eye = this.s.player.eye();
    const now = sim.time;
    if (this.target >= 0 && (!graph.isStanding(this.target) || (this.skip.get(this.target) ?? 0) > now)) this.target = -1;
    if (this.target < 0) {
      const roof = graph.parts.some((p) => p.unit !== null && graph.isStanding(p.id));
      const plan = roof ? graph.parts.filter((p) => PLAN.test(p.name)) : [];
      const pool = plan.some((p) => graph.isStanding(p.id)) ? plan : graph.parts;
      const open = pool.filter((p) => graph.isStanding(p.id) && p.pos[1] - p.halfExtents[1] < 4 && !((this.skip.get(p.id) ?? 0) > now));
      // Eine Kerbe waechst von der Mitte nach aussen, sonst dreht sich der Turm ueber die Ecke weg
      if (pool === plan && plan.some((p) => p.name.startsWith('sockel'))) open.sort((a, b) => Math.abs(a.pos[0]) - Math.abs(b.pos[0]) || a.pos[0] - b.pos[0]);
      else open.sort((a, b) => distance(a.pos, eye) - distance(b.pos, eye) || a.id - b.id);
      for (const p of open) if (this.stand(p.pos[0], p.pos[2], this.beside(p))) { this.target = p.id; break; }
    }
    if (this.target < 0) { this.route = []; return; }
    const p = graph.parts[this.target];
    const near = nearestOnPart(p, eye);
    if (distance(near, eye) < 1.9) { this.route = []; return; }
    const at = this.stand(p.pos[0], p.pos[2], this.beside(p));
    if (at) this.route = this.path(at.cell);
    else { this.skip.set(this.target, now + 5); this.target = -1; }
  }

  private go(x: number, z: number, radius: number) {
    const at = this.stand(x, z, radius);
    this.route = at ? this.path(at.cell) : [];
  }

  /** 1 = zu dicht an einer Wand, 2 = darin */
  private blocked() {
    const grid = new Uint8Array(this.nx * this.nz);
    const mark = (pos: Vec3, half: Vec3, yaw = 0) => {
      if (pos[1] - half[1] > balance.player.height || pos[1] + half[1] < 0.35) return;
      const r = balance.player.radius + 0.08, c = Math.cos(yaw), s = Math.sin(yaw), wx = Math.abs(half[0] * c) + Math.abs(half[2] * s), wz = Math.abs(half[0] * s) + Math.abs(half[2] * c);
      for (let i = this.ix(pos[0] - wx - r); i <= this.ix(pos[0] + wx + r); i++) {
        for (let k = this.iz(pos[2] - wz - r); k <= this.iz(pos[2] + wz + r); k++) {
          const px = this.cx(i) - pos[0], pz = this.cz(k) - pos[2];
          const dx = Math.max(0, Math.abs(px * c - pz * s) - half[0]), dz = Math.max(0, Math.abs(px * s + pz * c) - half[2]);
          const gap = Math.hypot(dx, dz), at = i * this.nz + k;
          if (gap < r) grid[at] = Math.max(grid[at], gap < balance.player.radius - 0.1 ? 2 : 1);
        }
      }
    };
    const { graph } = this.s.sim;
    for (const p of graph.parts) if (graph.isStanding(p.id)) mark(p.pos, p.halfExtents, p.yaw);
    for (const p of this.s.site.props) mark(p.pos, p.half);
    for (const [x, , z] of this.s.site.chutes.slice(0, this.s.chutes)) mark([x, 0.75, z], this.s.site.chuteHalf);
    // Der abgestellte Radlader steht im Weg wie in `Session.obstacles`
    const { loader } = this.s;
    if (loader && !this.s.driving) mark([loader.pos[0], 1, loader.pos[2]], [1.4, 1, 1.4]);
    return grid;
  }

  /** Schrittzahl von hier zu jeder erreichbaren Zelle. Dicht an einer Wand darf er sich erst einmal loesen. */
  private flood(from: Vec3) {
    const grid = (this.grid = this.blocked());
    const field = new Int32Array(this.nx * this.nz).fill(-1);
    const start = this.ix(from[0]) * this.nz + this.iz(from[2]);
    field[start] = 0;
    const queue = [start];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const d of [1, -1, this.nz, -this.nz]) {
        const n = c + d;
        if (n < 0 || n >= this.nx * this.nz || field[n] >= 0 || grid[n] === 2 || (grid[n] && !(grid[c] && field[c] < 3))) continue;
        field[n] = field[c] + 1;
        queue.push(n);
      }
    }
    this.field = field;
  }

  private stand(x: number, z: number, radius: number) {
    let best: { cell: number; steps: number } | null = null;
    for (let i = this.ix(x - radius); i <= this.ix(x + radius); i++) for (let k = this.iz(z - radius); k <= this.iz(z + radius); k++) {
      const steps = this.field![i * this.nz + k];
      if (steps < 0 || (steps > 0 && this.grid![i * this.nz + k]) || Math.hypot(this.cx(i) - x, this.cz(k) - z) > radius || (best && best.steps <= steps)) continue;
      best = { cell: i * this.nz + k, steps };
    }
    return best;
  }

  private path(cell: number) {
    const f = this.field!;
    const out: [number, number][] = [];
    for (let c = cell; f[c] > 0;) {
      out.push([this.cx(Math.floor(c / this.nz)), this.cz(c % this.nz)]);
      c = [1, -1, this.nz, -this.nz, this.nz + 1, this.nz - 1, 1 - this.nz, -1 - this.nz].map((d) => c + d)
        .filter((n) => n >= 0 && n < f.length && f[n] >= 0 && f[n] < f[c]
          && f[Math.floor(n / this.nz) * this.nz + (c % this.nz)] >= 0 && f[Math.floor(c / this.nz) * this.nz + (n % this.nz)] >= 0)
        .sort((a, b) => f[a] - f[b])[0];
    }
    return out.reverse();
  }
}

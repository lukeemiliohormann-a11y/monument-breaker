import balance from '../data/balance.json';
import { Economy, type BuildingId, type ItemId, type ToolId } from '../sim/Economy';
import { nearestOnPart, within, type Vec3 } from '../sim/part';
import { SAVE_VERSION, type SaveGame } from '../sim/save';
import { Resonance } from '../sim/Resonance';
import { Simulation } from '../sim/Simulation';
import { Thrust } from '../sim/Thrust';
import { Crew } from './Crew';
import { Arsenal } from './Arsenal';
import { Barges } from './Barges';
import { Diggers } from './Diggers';
import { Trucks } from './Trucks';
import { beltOf } from './belts';
import type { WorldEvent } from './events';
import { Loader, type Block } from './Loader';
import { Fleet } from './Fleet';
import { Heaps } from './Heaps';
import { add, distance, rotate, scale, sub } from './math';
import { PhysicsWorld, type PhysicsOutput } from './PhysicsWorld';
import { Player } from './Player';
import { SITES, type Site } from './site';

export const STEP = 1 / 60;

export interface Input { side: number; forward: number; yaw: number; pitch: number; jump: boolean; attack: boolean;
  /** Zuendet angeklebtes Dynamit */
  trigger: boolean;
  /** In den Radlader ein- oder aussteigen. Zaehlt beim Druecken, nicht beim Halten. */
  enter?: boolean }
export const IDLE: Input = { side: 0, forward: 0, yaw: 0, pitch: 0, jump: false, attack: false, trigger: false, enter: false };

const T = balance.traits, R = balance.resonance;

type Seller = Extract<WorldEvent, { type: 'sell' }>['by'];

/** Ein Bauwerk von der ersten Minute bis zum leeren Platz. Laeuft in festen Schritten und ohne Bild. */
export class Session {
  readonly sim: Simulation;
  readonly physics: PhysicsWorld;
  readonly player: Player;
  readonly heaps: Heaps;
  readonly crew: Crew;
  readonly fleet: Fleet;
  readonly arsenal: Arsenal;
  private readonly fleetAtSea: Barges;
  private readonly haulers: Trucks;
  private readonly chisels: Diggers;
  /** Wie stark das Glas gerade schwingt */
  readonly resonance: Resonance;
  /** Schub der Boegen auf die Nachbarn eines gefallenen Streifens */
  readonly thrust: Thrust;
  readonly site: Site;
  /** Steht da, sobald er gekauft ist */
  loader: Loader | null = null;
  /** Der Spieler sitzt im Radlader */
  driving = false;
  /** Worauf der Spieler gerade zielt */
  target: { part: number; weak: boolean } | null = null;
  /** Schutt statt Bauwerk vor dem Fadenkreuz */
  rubbleAhead = false;
  /** Ladung des Hammers von 0 bis 1 */
  charge = 0;
  /** Aufgestellte Schuttrutschen */
  chutes = 0;
  /** Der Schuttsauger laeuft */
  sucking = false;
  view = { yaw: 0, pitch: 0 };
  private events: WorldEvent[] = [];
  /** Sekunden seit dem letzten Schlag */
  /** Was der Spieler zuletzt mit der Hand getroffen hat */
  private work: { part: number; time: number; from: Vec3 } | null = null;
  private ready = 9;
  /** Verkaeufe je Weg, zu einzelnen Meldungen gebuendelt */
  private sales = new Map<Seller, { amount: number; gain: number; wait: number; pos: Vec3 }>();
  finished = false;
  private left = false;
  private lastStride = 0;
  private enterHeld = false;
  /** Schlaege mit dem Teeloeffel, jeder achte wird zur Welle */
  private taps = 0;
  /** Wie lange der Presslufthammer schon laeuft, 0 bis 1 */
  heat = 0;
  private toss = 0;
  /** Sprengungen, die gleich noch folgen */
  private echoes: { at: Vec3; tool: ToolId; dir: Vec3; share: number; radius: number; wait: number }[] = [];
  private shocks: { pos: Vec3; substance: number; skip: number }[] = [];

  constructor(building: BuildingId, seed: number, economy = new Economy(), save?: SaveGame) {
    if (save) Object.assign(economy, { stones: 0, records: {}, ...structuredClone(save.economy) });
    this.site = SITES[building];
    this.sim = new Simulation(building, seed, economy, save);
    this.physics = new PhysicsWorld(this.sim.graph.parts, this.site, this.sim.rng, STEP);
    this.player = new Player(this.physics, this.site.spawn);
    this.heaps = new Heaps(this.sim, this.physics, this.site.half);
    this.fleetAtSea = new Barges(this.heaps, this.site);
    this.haulers = new Trucks(this.heaps, this.site);
    this.chisels = new Diggers(this.sim.graph);
    this.resonance = new Resonance(this.sim.graph);
    this.thrust = new Thrust(this.sim.graph);
    this.view.yaw = this.site.yaw ?? 0;
    this.crew = new Crew(this.sim, this.site.crew);
    this.arsenal = new Arsenal(this.sim.economy, this.physics);
    this.fleet = new Fleet(this.sim, this.heaps, () => this.obstacles(), () => this.raised(), this.site.half, () => this.belts());
    this.raiseChutes();
    this.physics.step(STEP, { events: [], heaps: [], crushed: [] });
    if (!save) return;
    for (const [x, y, z, amount, chain] of save.heaps) this.heaps.add([x, y, z], amount, chain);
    this.player.teleport(save.player.pos);
    this.view = { yaw: save.player.yaw, pitch: save.player.pitch };
    this.finished = this.sim.isDone();
    if (this.finished) this.physics.openDoors();
  }

  /** Ladungen, Geschosse und Vorrat fuer Anzeige und Tests */
  get charges() { return this.arsenal.charges; }
  get rockets() { return this.arsenal.rockets; }
  ammo(tool: ToolId) { return this.arsenal.ammo(tool); }

  get barges() { return this.fleetAtSea.list; }
  get trucks() { return this.haulers.list; }
  get diggers() { return this.chisels.list; }

  private raised() { return this.site.chutes.slice(0, this.chutes); }
  belts() { const level = this.sim.economy.levels.foerderband; return level ? this.raised().map((c) => beltOf(c, level)) : []; }
  /** Alles, woran ein Roboter nicht vorbeikommt */
  private *obstacles(loader = true): Generator<Block> {
    if (loader && this.loader && !this.driving) yield { pos: add(this.loader.pos, [0, 1, 0]), half: [1.4, 1, 1.4] };
    for (const p of this.sim.graph.parts) if (this.sim.graph.isStanding(p.id)) yield { pos: p.pos, half: p.halfExtents, round: p.round, part: p.id, yaw: p.yaw };
    yield* this.site.props;
    for (const c of this.raised()) yield { pos: add(c, [0, this.site.chuteHalf[1], 0]), half: this.site.chuteHalf };
  }

  dispose() { this.physics.dispose(); }

  /** Holt alle Ereignisse seit dem letzten Aufruf ab */
  drain() { const e = this.events; this.events = []; return e; }

  buy(id: ItemId) {
    if (!this.sim.economy.buy(id)) return false;
    this.events.push({ type: 'buy', id });
    return true;
  }
  selectTool(id: ToolId) {
    if (this.sim.economy.tools.includes(id) && this.sim.economy.tool !== id) { this.sim.economy.tool = id; this.charge = 0; }
  }

  /** Spielstand als reines Objekt. Fallende Teile stehen darin schon als Haufen. */
  snapshot(): SaveGame {
    const { sim } = this;
    const { money, levels, tools, tool, building, stones, records } = sim.economy;
    const heaps = this.heaps.snapshot();
    for (const d of this.physics.debris) for (const p of d.pieces) {
      const at = add(d.to.pos, rotate(d.to.rot, p.offset));
      if (p.substance > 0) heaps.push([at[0], Math.max(0.05, at[1]), at[2], p.substance, d.chain]);
    }
    return {
      version: SAVE_VERSION, building: sim.building, seed: sim.seed, time: sim.time,
      economy: { money, levels: { ...levels }, tools: [...tools], tool, building, stones, records: { ...records } },
      hp: sim.graph.parts.map((p) => (sim.graph.isStanding(p.id) ? p.hp : 0)), sold: sim.ledger.sold, heaps,
      bag: [...sim.bag], chains: sim.chains.chains.map((c) => ({ ...c })),
      player: { pos: this.driving ? [...this.exitSpot()] : [...this.player.pos], ...this.view },
    };
  }

  step(input: Input) {
    const { sim, player } = this;
    this.view = { yaw: input.yaw, pitch: input.pitch };
    this.board(input);
    if (this.driving) player.ride(this.loader!.seat());
    else if (player.step(STEP, input.side, input.forward, input.yaw, input.jump, sim.economy.walkSpeed())) this.events.push({ type: 'jump' });
    if (player.stride - this.lastStride > 1.9) { this.lastStride = player.stride; this.events.push({ type: 'step' }); }
    const out: PhysicsOutput = { events: this.events, heaps: [], crushed: [] };

    this.rubbleAhead = false;
    if (this.driving) { this.target = null; this.charge = 0; this.sucking = false; } else this.attack(input, out);
    if (input.trigger) this.arsenal.ignite(this.events);
    this.arsenal.step(STEP, (id) => sim.graph.isStanding(id), (at, tool, dir, share) => this.explode(at, tool, dir, out, share), sim.economy.levels.zielfernrohr ? (at, dir) => this.homing(at, dir) : undefined);
    this.aftershocks(out);
    this.crew.step(STEP, this.crewTempo(), this.helping(), (part, damage) => this.crewHit(part, damage, out));
    this.throwCharges(out);
    this.chisels.step(STEP, sim.economy.diggers(), (part, seconds, from) => this.chisel(part, seconds, from, out));
    this.drive(input, out);
    this.shake(out);
    this.sing(out);
    this.press(out);
    const statics = sim.step(STEP);
    for (const id of statics.crackStarted) this.events.push({ type: 'crack', part: id, pos: sim.graph.parts[id].pos });
    for (const b of statics.broken) this.rubble(b.id, b.rest, out, 0.9, this.fall(b.rest));
    for (const c of statics.clusters) {
      this.thrust.fell(c.parts);
      const substance = c.parts.reduce((a, id) => a + sim.substanceOf(id), 0);
      const chain = this.fall(substance);
      const roof = c.parts.some((id) => sim.graph.parts[id].unit !== null);
      const body = this.physics.addCluster(c, (id) => sim.substanceOf(id), chain, out);
      const parts = c.parts.map((id) => sim.graph.parts[id]);
      const mass = parts.reduce((a, p) => a + p.mass, 0);
      const pos = parts.reduce<Vec3>((a, p) => add(a, scale(p.pos, p.mass / mass)), [0, 0, 0]);
      this.shocks.push({ pos, substance, skip: -1 });
      this.events.push({ type: 'release', body: body?.id ?? -1, pos, mass, parts: parts.length, roof, share: substance / sim.def.substance,
        half: [0, 1, 2].map((k) => Math.max(...parts.map((p) => Math.abs(p.pos[k] - pos[k]) + p.halfExtents[k]))) as unknown as Vec3 });
    }

    const seen = this.events.length;
    this.physics.step(STEP, out);
    this.tremble(this.events.slice(seen), out);
    for (const c of out.crushed) {
      if (!sim.graph.isStanding(c.part)) continue;
      const p = sim.graph.parts[c.part];
      const rest = sim.crush(c.part);
      this.rubble(c.part, rest, out, 1.4, this.fall(rest, false));
      this.events.push({ type: 'crush', part: c.part, name: p.name, pos: p.pos, half: p.halfExtents, material: p.material });
    }
    this.bank(out);
    if (statics.broken.length || statics.clusters.length || out.crushed.length) { this.heaps.recheck(); this.fleet.changed(); }
    const belt = sim.economy.beltRate();
    if (belt) this.heaps.convey(STEP, this.belts(), belt * STEP);
    this.haulers.step(STEP, sim.economy.trucks(), sim.economy.truckRate() * STEP, player.pos);
    this.fleetAtSea.step(STEP, sim.economy.barges(), sim.economy.bargeRate() * STEP);
    this.heaps.step(STEP, player.chest(), this.events, (amount, gain, by, at) => this.book(by, amount, gain, at), !this.driving);
    this.fleet.step(STEP, player.pos, (amount, gain, at) => this.book('roboter', amount, gain, at), this.events);
    this.raiseChutes();
    this.sell();
    const mark = sim.milestone();
    if (mark) this.events.push({ type: 'milestone', ...mark });
    if (!this.finished && sim.isDone()) {
      this.finished = true;
      sim.economy.stones++;
      this.physics.openDoors();
      this.events.push({ type: 'done' });
    }
    if (this.finished && !this.left && this.site.exit && Math.sign(this.site.exit.z) * player.pos[2] > Math.abs(this.site.exit.z)) { this.left = true; this.events.push({ type: 'leave' }); }
  }

  /** Zerstoert ein Teil ohne Werkzeug, fuer Tests */
  breakPart(id: number) {
    const out: PhysicsOutput = { events: this.events, heaps: [], crushed: [] };
    const rest = this.sim.crush(id);
    this.rubble(id, rest, out, 0.4, this.fall(rest, false));
    this.bank(out);
    this.heaps.recheck();
  }

  private bank(out: PhysicsOutput) {
    for (const h of out.heaps) {
      const cash = this.sim.land(h.amount, h.chain);
      if (cash) this.book('einsturz', cash.amount, cash.gain, h.pos);
      this.heaps.add(h.pos, h.amount - (cash?.amount ?? 0), h.chain, h.copper ? 1 : 0);
    }
    out.heaps.length = 0;
  }

  /** `own`: Der Spieler hat es ausgeloest. Lehrlinge, Bagger und springendes Glas halten keine Kette am Leben. */
  private fall(substance: number, own = true) {
    const next = own ? this.sim.extend() : null;
    if (next) this.events.push({ type: 'combo', ...next });
    const r = this.sim.recordFall(substance);
    if (r.extra) this.book('einsturz', 0, r.extra, this.player.pos);
    if (r.raised) this.events.push({ type: 'chain', tier: r.tier, share: r.share });
    return r.chain;
  }

  private rubble(id: number, substance: number, out: PhysicsOutput, burst: number, chain: number, push: Vec3 = [0, 0, 0]) {
    const p = this.sim.graph.parts[id];
    this.fleet.changed();
    this.physics.removePart(id);
    const piece = { offset: [0, 0, 0] as Vec3, half: p.halfExtents, substance, material: p.material, part: id, round: p.round, fill: p.fill, yaw: p.yaw };
    this.physics.scatter([piece], p.pos, [0, 0, 0, 1], push, [0, 0, 0], chain, burst, out);
    this.shocks.push({ pos: p.pos, substance, skip: id });
    if (p.material === 'glas') this.events.push({ type: 'shatter', part: id, pos: p.pos, half: p.halfExtents });
    else this.events.push({ type: 'break', part: id, pos: p.pos, half: p.halfExtents, material: p.material });
  }

  /** Kettenreaktion: Truemmer beschaedigen Nachbarteile. Jede Welle ist schwaecher als die vorige. */
  private shake(out: PhysicsOutput) {
    const waves = this.shocks;
    this.shocks = [];
    const { sim } = this;
    const strength = sim.economy.chainDamage();
    if (!strength) return;
    for (const w of waves) {
      const near = sim.graph.parts.filter((p) => p.id !== w.skip && sim.graph.isStanding(p.id)
        && distance(nearestOnPart(p, w.pos), w.pos) < balance.collapse.chainRadius);
      for (const p of near) {
        const r = sim.hurt(p.id, (strength * w.substance * sim.def.hardness) / near.length);
        if (!r) continue;
        this.heaps.add(p.pos, r.substance, -1);
        this.events.push({ type: 'neighbour', part: p.id, pos: p.pos, material: p.material, substance: r.substance });
        if (r.broke) { this.rubble(p.id, r.rest, out, 0.8, this.fall(r.rest)); this.heaps.recheck(); }
      }
    }
  }

  /** Schwingendes Glas: Was zu laut wird, zerspringt und stoesst seine Nachbarn an */
  private sing(out: PhysicsOutput) {
    const burst = this.resonance.step(STEP, R.carry + R.carryPerLevel * this.sim.economy.levels.resonanz);
    for (const id of burst) { const rest = this.sim.crush(id); this.rubble(id, rest, out, 0, this.fall(rest, false)); }
    if (!burst.length) return;
    this.bank(out);
    this.heaps.recheck();
  }

  /** Bogenschub: Der Nachbar des gefallenen Streifens wird zur Luecke gedrueckt */
  private press(out: PhysicsOutput) {
    const { sim } = this;
    for (const { part, share } of this.thrust.step(STEP, sim.economy.archPush())) {
      const p = sim.graph.parts[part], yaw = p.yaw ?? 0, front = p.halfExtents[2] + 0.3;
      // Vor der Wand, sonst bliebe der Schutt auf dem Pfeiler unter dem Bogen haengen
      const pos: Vec3 = add(p.pos, [Math.sin(yaw) * front, p.halfExtents[1] * 0.4, Math.cos(yaw) * front]);
      this.events.push({ type: 'thrust', part, pos });
      if (this.wound(part, p.maxHp * share, pos, out, 0.6)?.broke) this.heaps.recheck();
    }
  }

  /** Schlaegt ein Verband auf, bebt das Glas. Mit Schwerem Aufprall leiden auch die Stuetzen in der Naehe. */
  private tremble(events: WorldEvent[], out: PhysicsOutput) {
    const { sim } = this, level = sim.economy.levels.schwerer_aufprall;
    for (const e of events) {
      if (e.type !== 'impact' || !e.first) continue;
      this.resonance.ring(e.pos, R.fall);
      if (!level) continue;
      const near = sim.graph.parts.filter((p) => p.row !== null && sim.graph.isStanding(p.id)
        && distance(nearestOnPart(p, e.pos), e.pos) < balance.tremor.radius);
      for (const p of near) this.wound(p.id, (balance.nodes.schwerer_aufprall.effect * level * e.substance * sim.def.hardness) / near.length, nearestOnPart(p, e.pos), out, 0.8);
      if (near.length) this.heaps.recheck();
    }
  }

  // Radlader

  /** Freier Platz neben dem Fahrzeug, links zuerst */
  private exitSpot(): Vec3 {
    const loader = this.loader!, blocks = [...this.obstacles(false)];
    const free = (p: Vec3) => blocks.every((b) => b.pos[1] - b.half[1] > balance.player.height || distance(nearestOnPart({ ...b, halfExtents: b.half }, [p[0], b.pos[1], p[2]]), [p[0], b.pos[1], p[2]]) > balance.player.radius + 0.1);
    const spots = ([[-0.3, 1.8], [-0.3, -1.8], [-3, 0], [1, 1.9], [1, -1.9], [-2.6, 1.6], [-2.6, -1.6]] as const).map(([a, b]) => loader.spot(a, b));
    return spots.find(free) ?? spots[0];
  }

  /** Nah genug zum Einsteigen? */
  canBoard() { const { loader, player } = this; return !!loader && !this.driving && Math.hypot(loader.pos[0] - player.pos[0], loader.pos[2] - player.pos[2]) < balance.loader.enter; }

  private board(input: Input) {
    const { economy } = this.sim;
    if (!this.loader && economy.levels.radlader) { this.loader = new Loader(this.sim, this.heaps, this.site.loader); this.park(); }
    const pressed = !!input.enter && !this.enterHeld;
    this.enterHeld = !!input.enter;
    if (!pressed || !this.loader) return;
    if (this.driving) {
      this.player.teleport(this.exitSpot());
      this.driving = false;
      this.park();
    } else if (this.canBoard()) {
      this.driving = true;
      this.physics.parkVehicle(null);
      this.fleet.changed();
    } else return;
    this.events.push({ type: 'enter', on: this.driving });
  }
  private park() {
    const { pos, yaw } = this.loader!;
    this.physics.parkVehicle({ pos, yaw, half: [0.9, 1.1, 1.9] });
    this.fleet.changed();
  }

  private drive(input: Input, out: PhysicsOutput) {
    const { loader, sim } = this;
    if (!loader) return;
    if (!this.driving && loader.speed === 0 && !loader.cargo.length) { loader.from = loader.pos; loader.yawFrom = loader.yaw; return; }
    const on = this.driving;
    loader.step(STEP, on ? input.side : 0, on ? input.forward : 0, [...this.obstacles(false)], this.raised(), this.events, (id, damage, at) => {
      if (!sim.graph.isStanding(id)) return;
      this.wound(id, damage, at, out, 1, scale([Math.sin(loader.yaw), 0, Math.cos(loader.yaw)], 3));
      this.heaps.recheck();
    }, (amount, gain, at) => this.book('radlader', amount, gain, at));
    if (Math.abs(loader.speed) > 1) this.physics.shove(loader.bucket(), [Math.sin(loader.yaw), 0.2, Math.cos(loader.yaw)], 1.3, 2.4);
    for (const r of this.fleet.list) {
      const dx = r.pos[0] - loader.pos[0], dz = r.pos[2] - loader.pos[2], n = Math.hypot(dx, dz) || 1;
      if (n < 1.6) r.pos = [loader.pos[0] + (dx / n) * 1.6, 0, loader.pos[2] + (dz / n) * 1.6];
    }
  }

  // Eigenschaften der Meisterschaften und Synergien

  /** Schaden an einem Teil samt Schutt und Bruch */
  private wound(id: number, damage: number, at: Vec3, out: PhysicsOutput, burst: number, push: Vec3 = [0, 0, 0], own = true) {
    const { sim } = this, p = sim.graph.parts[id], r = sim.hurt(id, damage);
    if (!r) return null;
    const off = sub(at, p.pos), n = Math.hypot(...off) || 1;
    this.heaps.add(add(at, scale(off, 0.25 / n)), r.substance, -1);
    if (r.cracked) this.events.push({ type: 'cracked', part: id, pos: at, material: p.material });
    if (r.broke) this.rubble(id, r.rest, out, burst, this.fall(r.rest, own), push);
    return r;
  }

  /** Erschuetterung: am Rand halb so stark. `gentle` laesst alles stehen, worauf noch etwas liegt. */
  private wave(at: Vec3, radius: number, damage: number, skip: number, out: PhysicsOutput, gentle = false) {
    const { graph } = this.sim;
    let any = false;
    for (const p of graph.parts) {
      if (p.id === skip || !within(p, at, radius) || !graph.isStanding(p.id) || (gentle && !graph.isFree(p.id))) continue;
      const pos = nearestOnPart(p, at), d = distance(pos, at);
      if (d >= radius) continue;
      const r = this.wound(p.id, damage * (1 - (0.5 * d) / radius), pos, out, 0.8);
      any ||= !!r?.broke;
      if (gentle && r?.broke) this.shocks.pop();
    }
    if (any) this.heaps.recheck();
    this.events.push({ type: 'wave', pos: at, radius });
  }

  /** Sollbruch: rissige Teile geben Vorschlaghammer und Sprengzeug schneller nach */
  private frail(part: number, tool: ToolId) {
    const { graph, economy } = this.sim;
    return economy.levels.sollbruch && (tool === 'vorschlaghammer' || tool === 'dynamit') && graph.parts[part].state === 'cracked' ? T.sollbruch.cracked : 1;
  }

  /** Zielfernrohr: das am staerksten belastete tragende Teil vor der Rakete */
  homing(at: Vec3, dir: Vec3): Vec3 | null {
    const { graph } = this.sim, Z = T.zielfernrohr;
    let best: Vec3 | null = null, most = 0;
    for (const p of graph.parts) {
      if (!graph.isWeak(p.id)) continue;
      const to = sub(p.pos, at), d = Math.hypot(...to) || 1;
      if (d > Z.range || (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / d < Z.cone || graph.stress(p.id) <= most) continue;
      most = graph.stress(p.id);
      best = p.pos;
    }
    return best;
  }

  private aftershocks(out: PhysicsOutput) {
    for (const e of [...this.echoes]) {
      if ((e.wait -= STEP) > 0) continue;
      this.echoes.splice(this.echoes.indexOf(e), 1);
      this.explode(e.at, e.tool, e.dir, out, e.share, e.radius, true);
    }
  }

  /** Womit der Spieler gerade beschaeftigt ist, solange er in der Naehe bleibt */
  private helping() {
    const { work, player: { pos } } = this;
    return work && this.sim.time - work.time < balance.crew.join && distance(nearestOnPart(this.sim.graph.parts[work.part], pos), pos) < balance.crew.near ? { part: work.part, from: work.from } : null;
  }
  private crewTempo() {
    const { economy } = this.sim;
    return (economy.trait('ausbildung', 1) ? T.ausbildung.tempo : 1) * (economy.levels.loeffelgarde && economy.tool === 'teeloeffel' ? T.loeffelgarde.tempo : 1);
  }

  /** Ausgelernte Lehrlinge werfen reihum kleine Ladungen auf das, was obenauf liegt */
  private throwCharges(out: PhysicsOutput) {
    const { economy, graph } = this.sim, A = T.ausbildung;
    if (!economy.trait('ausbildung', 2) || (this.toss += STEP) < A.every) return;
    const busy = this.crew.list.filter((a) => a.target >= 0 && graph.isFree(a.target));
    if (!busy.length) return;
    this.toss = 0;
    const p = graph.parts[busy[Math.floor(this.sim.time) % busy.length].target], at = add(p.pos, [0, p.halfExtents[1], 0]), damage = economy.crewDamage() * economy.crew() * A.every * A.share;
    this.wave(at, A.radius, damage, -1, out, true);
    this.events.push({ type: 'blast', pos: at, radius: A.radius, tool: 'dynamit', hits: 1, damage, crit: false, echo: true });
  }

  /** Sprengung: voller Schaden in der Mitte, `rim` davon am Rand. Was bricht, fliegt vom Mittelpunkt weg. */
  private explode(at: Vec3, tool: ToolId, dir: Vec3, out: PhysicsOutput, share = 1, size = 1, echo = false) {
    const { sim } = this, { graph, economy } = sim, full = economy.blast(tool)!, spec = { ...full, damage: full.damage * share, radius: full.radius * size, push: full.push * Math.min(1, size) };
    if (!echo && tool === 'dynamit' && economy.trait('meister_dynamit', 2)) this.echoes.push({ at, tool, dir, share: T.dynamit.echo, radius: 1, wait: T.dynamit.delay });
    if (!echo && tool === 'panzerfaust' && economy.trait('meister_panzerfaust', 2)) {
      const P = T.panzerfaust, turn = sim.rng() * Math.PI * 2;
      for (let i = 0; i < P.bomblets; i++) {
        const a = turn + (i / P.bomblets) * Math.PI * 2, r = P.scatter * (0.6 + 0.4 * sim.rng());
        this.echoes.push({ at: add(at, [Math.cos(a) * r, Math.max(-at[1] + 0.1, Math.sin(a) * r), 0]), tool, dir, share: P.share * share, radius: 0.7, wait: P.delay * (i + 1) });
      }
    }
    if (!echo && tool === 'panzerfaust' && economy.levels.sprengmeister) this.arsenal.ignite(this.events, { at, radius: T.sprengmeister.radius });
    const { chance, factor } = economy.crit(), crit = chance > 0 && sim.rng() < chance;
    const near = graph.parts.filter((p) => graph.isStanding(p.id)).map((p) => ({ p, pos: nearestOnPart(p, at) }))
      .map((n) => ({ ...n, d: distance(n.pos, at) })).filter((n) => n.d < spec.radius).sort((a, b) => a.d - b.d);
    let most = 0;
    for (const [i, { p, pos, d }] of near.entries()) {
      const damage = spec.damage * (i === 0 ? spec.direct : 1) * (1 - ((1 - spec.rim) * d) / spec.radius) * (p.row !== null ? economy.bearingBonus() : 1) * (crit ? factor : 1) * this.frail(p.id, tool);
      const r = sim.hurt(p.id, damage);
      if (!r) continue;
      most = Math.max(most, damage);
      const out3 = sub(at, p.pos), n = Math.hypot(...out3) || 1;
      this.heaps.add(add(pos, scale(out3, 0.25 / n)), r.substance, -1);
      if (r.cracked) this.events.push({ type: 'cracked', part: p.id, pos, material: p.material });
      if (!r.broke) continue;
      const push = spec.push * (1 - d / spec.radius) * 0.5;
      this.rubble(p.id, r.rest, out, 1.6, this.fall(r.rest), add(scale(out3, -push / n), scale(dir, push * 0.6)));
    }
    this.physics.burst(at, spec.radius * 1.6, spec.push);
    this.resonance.ring(at, R.blast * share);
    this.heaps.recheck();
    this.events.push({ type: 'blast', pos: at, radius: spec.radius, tool, hits: near.length, damage: most, crit, echo });
  }

  private crewHit(id: number, damage: number, out: PhysicsOutput) {
    const helped = !this.sim.graph.isFree(id), p = this.sim.graph.parts[id];
    const r = this.sim.hurt(id, helped ? Math.min(damage, p.hp - p.maxHp * balance.statics.crackedAt * 0.98) : damage);
    if (!r) return;
    const at: Vec3 = helped ? nearestOnPart(p, add(this.work!.from, [0, 1.1, 0])) : add(p.pos, [0, p.halfExtents[1], 0]);
    this.heaps.add(helped ? add(at, scale(sub(this.work!.from, at), 0.2)) : add(p.pos, [0, p.halfExtents[1] + 0.05, p.halfExtents[2] + 0.2]), r.substance, -1);
    this.events.push({ type: 'crew', pos: at, material: p.material });
    if (r.cracked) this.events.push({ type: 'cracked', part: id, pos: at, material: p.material });
    if (r.broke) {
      this.rubble(id, r.rest, out, 0.4, this.fall(r.rest, false));
      this.shocks.pop();
      this.heaps.recheck();
    }
  }

  /** Ein Schlag des Baggers. Wer noch etwas traegt, bekommt hoechstens so viel ab, dass er stehen bleibt. */
  private chisel(id: number, seconds: number, from: Vec3, out: PhysicsOutput) {
    const { graph, economy } = this.sim, p = graph.parts[id], left = graph.isBare(id) || !p.row ? Infinity : p.hp - p.maxHp * balance.digger.chip;
    const at = nearestOnPart(p, [from[0], Math.min(p.pos[1], balance.digger.aim), from[2]]);
    if (this.wound(id, Math.min(left, economy.diggerDamage() * seconds), at, out, 0.6, [0, 0, 0], false)?.broke) this.heaps.recheck();
    this.events.push({ type: 'chisel', part: id, pos: at });
  }

  private attack(input: Input, out: PhysicsOutput) {
    const { sim } = this;
    const { graph, economy } = sim;
    const tool = economy.tool;
    const spec: { seekRadius: number; charge?: number; scoop?: number; push?: number; pushRadius?: number; range?: number; blast?: object } = balance.tools[tool];
    const cp = Math.cos(input.pitch);
    const dir: Vec3 = [-Math.sin(input.yaw) * cp, Math.sin(input.pitch), -Math.cos(input.yaw) * cp];
    const aim = this.physics.aim(this.player.eye(), dir, balance.player.reach);
    // Die Suppenkelle schaufelt, Sprengzeug und Sauger haben ihren eigenen Weg. Alles andere zerschlaegt Brocken.
    const eye = this.player.eye(), pile = spec.blast || spec.range || spec.scoop ? null : this.heaps.aim(eye, dir, balance.player.reach);
    const rubble = pile && (!aim || pile.way < distance(aim.pos, eye) - balance.smash.ahead) ? pile : null;
    this.rubbleAhead = !!rubble;
    let part = rubble ? -1 : aim?.part ?? -1;
    if (aim && !rubble && spec.seekRadius > 0) {
      const near = graph.parts.filter((p) => graph.isStanding(p.id) && distance(nearestOnPart(p, aim.pos), aim.pos) < spec.seekRadius);
      part = sim.pick(aim.part, near.map((p) => p.id));
    }
    this.target = part < 0 ? null : { part, weak: graph.isWeak(part) };

    this.sucking = false;
    if (spec.blast) { if (input.attack) this.arsenal.use(tool, this.player.eye(), dir, this.events); return; }
    if (spec.range) {
      if (!input.attack) return;
      this.sucking = true;
      const S = T.saugkraft, wide = economy.trait('saugkraft', 1), all = economy.trait('saugkraft', 2);
      const s = this.heaps.suck(STEP, this.player.eye(), dir, spec.range * (wide ? S.range : 1), economy.suction() * STEP, all ? -1 : wide ? S.cone : undefined, all ? S.grabs : undefined);
      if (s) this.book('schlauch', s.amount, s.gain, this.player.chest());
      return;
    }

    if (tool === 'presslufthammer') {
      const P = T.presslufthammer;
      this.heat = economy.trait('meister_presslufthammer', 1) ? Math.max(0, Math.min(1, this.heat + (input.attack ? STEP : -STEP * 2) / P.seconds)) : 0;
      if (input.attack && economy.levels.druckluft) this.heaps.suck(STEP, this.player.chest(), dir, T.druckluft.radius, economy.suction() * T.druckluft.suction * STEP, -1);
    }
    const interval = economy.hitInterval() / (tool === 'presslufthammer' ? 1 + this.heat * T.presslufthammer.heat : 1), charging = spec.charge ?? (tool === 'vorschlaghammer' && economy.levels.schmiedefeuer ? balance.tools.hammer.charge : 0);
    this.ready += STEP;
    let power = 1, loaded = false;
    if (charging) {
      // Halten sammelt genau den Schaden, den normale Schlaege in derselben Zeit machen, und entlaedt ihn auf einmal
      const full = interval + charging / (interval ? balance.tools[tool].interval / interval : 1);
      if (input.attack && this.charge === 0) this.ready = Math.min(this.ready, interval);
      if (input.attack) this.charge = Math.min(1, Math.max(1e-6, (this.ready - interval) / (full - interval)));
      if (this.charge === 0 || (input.attack && this.charge < 1) || this.ready < interval) return;
      power = Math.min(this.ready, full) / interval;
      loaded = this.charge >= 1;
      this.charge = 0;
    } else if (!input.attack || this.ready < interval) return;
    this.ready = 0;
    this.events.push({ type: 'swing' });
    if (spec.push) this.physics.shove(aim?.pos ?? add(this.player.eye(), scale(dir, 1.8)), dir, spec.pushRadius!, spec.push);
    if (spec.scoop) this.heaps.scoop(aim?.pos ?? add(this.player.eye(), scale(dir, 1.8)), economy.hitDamage() * spec.scoop * (economy.trait('meister_suppenkelle', 1) ? T.suppenkelle.scoop : 1), this.events,
      economy.trait('meister_suppenkelle', 2) ? (amount, gain, at) => this.book('kelle', amount, gain, at) : undefined);
    if (rubble) {
      const s = this.heaps.smash(rubble.heap, economy.smash(power));
      if (!s) return;
      this.book('brocken', s.amount, s.gain, rubble.pos);
      this.events.push({ type: 'smash', pos: rubble.pos, amount: s.amount, gain: s.gain, left: rubble.heap.amount, power, tool });
      return;
    }
    if (!aim) return;
    const weak = graph.isWeak(part);
    const bearing = graph.parts[part].row !== null, spoon = tool === 'teeloeffel', M = tool === 'hammer' ? 'meister_hammer' : null;
    const r = sim.strike(part, power * this.frail(part, tool) * (spoon && bearing && economy.trait('meister_teeloeffel', 1) ? T.teeloeffel.bearing : 1) * (M && loaded && economy.trait(M, 1) ? T.hammer.charge : 1));
    if (!r) return;
    if (this.work?.part !== part) this.work = { part, time: sim.time, from: [...this.player.pos] };
    this.work.time = sim.time;
    const p = graph.parts[part];
    const pos = nearestOnPart(p, aim.pos);
    this.events.push({ type: 'hit', part, pos, normal: aim.normal, material: p.material, damage: r.damage, substance: r.substance, weak, crit: r.crit, power, tool });
    this.resonance.ring(pos, R.hum * interval * power);
    if (r.cracked) this.events.push({ type: 'cracked', part, pos, material: p.material });
    const direct = spec.scoop && economy.trait('meister_suppenkelle', 2) ? sim.sellLoose(r.substance, -1) : null;
    if (direct) this.book('kelle', direct.amount, direct.gain, pos);
    const kept = direct ? r.substance : spec.scoop ? sim.stow(r.substance, -1) : 0;
    if (kept > 0 && !direct) this.events.push({ type: 'pickup', amount: kept });
    this.heaps.add(add(add(pos, scale(aim.normal, 0.2)), [(sim.rng() - 0.5) * 0.3, 0, (sim.rng() - 0.5) * 0.3]), r.substance - kept, -1);
    if (r.broke) { this.rubble(part, r.rest, out, 0.7, this.fall(r.rest), scale(dir, spec.push ?? 0)); this.heaps.recheck(); }
    this.ripple(tool, part, pos, dir, r.damage, loaded, r.broke, out);
  }

  /** Was ein Treffer ausser dem Schlag selbst noch ausloest */
  private ripple(tool: ToolId, part: number, pos: Vec3, dir: Vec3, damage: number, loaded: boolean, broke: boolean, out: PhysicsOutput) {
    const { economy, graph } = this.sim;
    if (tool === 'teeloeffel' && economy.trait('meister_teeloeffel', 2) && ++this.taps % T.teeloeffel.every === 0) this.wave(pos, T.teeloeffel.radius, damage * T.teeloeffel.share, part, out);
    if (tool === 'hammer' && loaded && economy.trait('meister_hammer', 2)) this.wave(pos, T.hammer.radius, damage * T.hammer.share, part, out);
    if (tool === 'vorschlaghammer') {
      const V = T.vorschlaghammer;
      if (broke && economy.trait('meister_vorschlaghammer', 2)) this.wave(pos, V.dominoRadius, damage * V.domino, part, out);
      else if (economy.trait('meister_vorschlaghammer', 1)) this.wave(pos, V.radius, damage * V.share, part, out);
    }
    if (tool === 'presslufthammer' && economy.trait('meister_presslufthammer', 2)) {
      // Der Meissel kommt hinten wieder heraus und trifft das naechste Teil
      const near = graph.parts.filter((p) => p.id !== part && within(p, pos, T.presslufthammer.depth + 0.1));
      for (let d = 0.3; d <= T.presslufthammer.depth; d += 0.3) {
        const at = add(pos, scale(dir, d)), next = near.find((p) => within(p, at, 0.05) && graph.isStanding(p.id) && distance(nearestOnPart(p, at), at) < 0.05);
        if (!next) continue;
        if (this.wound(next.id, damage * T.presslufthammer.through, at, out, 0.6)?.broke) this.heaps.recheck();
        return;
      }
    }
  }

  /** Stellt gekaufte Rutschen auf, sobald dort niemand steht */
  private raiseChutes() {
    while (this.chutes < Math.min(this.site.chutes.length, this.sim.economy.chutes())) {
      const at = this.site.chutes[this.chutes];
      if (Math.hypot(this.player.pos[0] - at[0], this.player.pos[2] - at[2]) < 1.6 || (this.loader && Math.hypot(this.loader.pos[0] - at[0], this.loader.pos[2] - at[2]) < 3.6)) return;
      this.physics.addSolid(add(at, [0, this.site.chuteHalf[1], 0]), this.site.chuteHalf);
      this.chutes++;
      this.fleet.changed();
    }
  }

  private sell() {
    const [px, , pz] = this.player.pos;
    const near = this.raised().some(([x, , z]) => Math.hypot(px - x, pz - z) < balance.player.sellRadius);
    const sold = near ? this.sim.sell(STEP / balance.economy.sellSeconds) : null;
    if (sold) this.book('spieler', sold.amount, sold.gain, this.player.pos);
    for (const [by, s] of this.sales) {
      s.wait -= STEP;
      // Reines Nachzahlen ohne Substanz wartet auf den naechsten Aufschlag
      if (s.amount > 0 && (s.wait <= 0 || (by === 'spieler' && !sold))) {
        this.events.push({ type: 'sell', amount: s.amount, gain: s.gain, by, pos: s.pos });
        Object.assign(s, { amount: 0, gain: 0, wait: 0.09 });
      }
    }
  }

  private book(by: Seller, amount: number, gain: number, pos: Vec3) {
    const s = this.sales.get(by) ?? { amount: 0, gain: 0, wait: 0, pos };
    this.sales.set(by, s);
    s.amount += amount;
    s.gain += gain;
    s.pos = pos;
  }
}

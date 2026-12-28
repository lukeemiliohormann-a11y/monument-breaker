import balance from '../data/balance.json';
import { buildKassenhaus } from './buildings/kassenhaus';
import { buildKolosseum } from './buildings/kolosseum';
import { buildKristallpalast } from './buildings/kristallpalast';
import { buildLeuchtturm } from './buildings/leuchtturm';
import { buildTor } from './buildings/tor';
import { ChainTracker } from './ChainTracker';
import { Combo } from './Combo';
import { Economy, type BuildingId } from './Economy';
import { Ledger } from './Ledger';
import type { PartDef, Vec3 } from './part';
import { createRng, type Rng } from './rng';
import type { SaveGame } from './save';
import { StructuralGraph, type StaticsResult } from './statics/StructuralGraph';

export const BUILDERS: Record<BuildingId, () => PartDef[]> = { kassenhaus: buildKassenhaus, brandenburger_tor: buildTor, leuchtturm: buildLeuchtturm, kristallpalast: buildKristallpalast, kolosseum: buildKolosseum };

export interface Strike { damage: number; substance: number; broke: boolean; cracked: boolean; rest: number; crit: boolean }

/** Spielregeln eines Bauwerks ohne Bild, Ton und Physik. Bekommt Zeit und Seed von aussen. */
export class Simulation {
  readonly graph: StructuralGraph;
  readonly ledger: Ledger;
  readonly chains: ChainTracker;
  readonly combo = new Combo();
  readonly rng: Rng;
  readonly def;
  time = 0;
  /** Erreichte Zehnerschritte des Fortschritts */
  milestones = 0;
  /** Rucksackinhalt nach Einsturzkette, weil der Bonus erst am Ende der Kette feststeht */
  readonly bag = new Map<number, number>();
  private income: { time: number; money: number }[] = [];

  constructor(readonly building: BuildingId, readonly seed: number, readonly economy = new Economy(), save?: SaveGame) {
    this.def = balance.buildings[building];
    this.graph = new StructuralGraph(BUILDERS[building](), this.def.substance, this.def.hardness);
    this.ledger = new Ledger(this.def.substance);
    this.chains = new ChainTracker(this.def.substance, save?.chains);
    this.rng = createRng(seed + Math.round((save?.time ?? 0) * 60));
    if (!save) return;
    if (save.hp.length !== this.graph.parts.length) throw new Error('Spielstand passt nicht zum Bauwerk');
    this.time = save.time;
    this.graph.restore(save.hp);
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    this.ledger.standing = sum(save.hp) / this.def.hardness;
    this.ledger.heaps = sum(save.heaps.map((h) => h[3]));
    this.ledger.backpack = sum(save.bag.map((b) => b[1]));
    this.ledger.sold = save.sold;
    for (const [chain, n] of save.bag) this.bag.set(chain, n);
    this.milestones = this.reached();
  }

  get money() { return this.economy.money; }
  get tool() { return this.economy.tool; }

  // Schaden

  /** Ein Schlag. `power` ist beim aufgeladenen Hammer groesser als 1. */
  strike(id: number, power = 1): Strike | null {
    if (!this.graph.isStanding(id)) return null;
    const { chance, factor } = this.economy.crit();
    const crit = chance > 0 && this.rng() < chance;
    const bearing = this.graph.parts[id].row !== null ? this.economy.bearingBonus() : 1;
    return { ...this.hurt(id, this.economy.hitDamage() * power * bearing * (crit ? factor : 1))!, crit };
  }

  /** Schaden aus beliebiger Quelle: Substanz platzt sofort ab, der Rest eines gebrochenen Teils faellt */
  hurt(id: number, damage: number): Omit<Strike, 'crit'> | null {
    if (!this.graph.isStanding(id)) return null;
    const r = this.graph.damage(id, damage);
    const substance = r.removed / this.def.hardness, rest = r.rest / this.def.hardness;
    this.ledger.move('standing', 'heaps', substance);
    this.ledger.move('standing', 'falling', rest);
    return { damage, substance, broke: r.broke, cracked: r.cracked, rest };
  }

  /** Der Teeloeffel sucht sich unter den nahen Teilen das am staerksten belastete */
  pick(aimed: number, near: number[]) {
    let best = aimed;
    for (const id of near) if (this.graph.isWeak(id) && this.graph.stress(id) > (this.graph.isWeak(best) ? this.graph.stress(best) : 0)) best = id;
    return best;
  }

  /** Der Lehrling nimmt nur Teile, auf denen nichts liegt und auf denen er nichts zum Einsturz bringt */
  crewTarget(from: Vec3, taken: number[]) {
    let best = -1, near = Infinity;
    for (const p of this.graph.parts) {
      if (!this.graph.isFree(p.id) || taken.filter((id) => id === p.id).length >= balance.crew.team) continue;
      const d = Math.hypot(p.pos[0] - from[0], (p.pos[1] - from[1]) * 2, p.pos[2] - from[2]);
      if (d < near) { near = d; best = p.id; }
    }
    return best;
  }

  /** Am Teil des Spielers schlaegt der Lehrling nur mit, solange es seine Last noch sicher traegt */
  crewMayHelp(id: number) { return this.graph.isStanding(id) && (this.graph.isFree(id) || (this.graph.stress(id) < balance.crew.care && this.graph.parts[id].hp > this.graph.parts[id].maxHp * balance.statics.crackedAt)); }

  // Statik

  step(dt: number): StaticsResult {
    this.time += dt;
    const r = this.graph.step(dt);
    for (const b of r.broken) {
      b.rest /= this.def.hardness;
      this.ledger.move('standing', 'falling', b.rest);
    }
    for (const c of r.clusters) this.ledger.move('standing', 'falling', c.parts.reduce((a, id) => a + this.substanceOf(id), 0));
    return r;
  }
  /** Ein Teil wird von herabfallendem Schutt zermalmt */
  crush(id: number) {
    const rest = this.graph.break(id) / this.def.hardness;
    this.ledger.move('standing', 'falling', rest);
    return rest;
  }
  substanceOf(id: number) { return this.graph.parts[id].hp / this.def.hardness; }
  /** Ein Teil faellt. Steigt die Kette dabei, wird fuer schon Ausgezahltes nachgezahlt. */
  recordFall(substance: number) {
    const r = this.chains.add(substance, this.time);
    return { ...r, extra: r.owed > 0 ? this.pay(0, r.owed * this.def.value).gain : 0 };
  }
  /** Was aufschlaegt, wird zum groesseren Teil sofort zu Geld, der Rest bleibt als Schutt liegen */
  land(amount: number, chain: number) {
    const sold = chain < 0 ? 0 : amount * balance.collapse.cash;
    this.ledger.move('falling', 'heaps', amount - sold);
    if (sold <= 0) return null;
    this.ledger.move('falling', 'sold', sold);
    const c = this.chains.chains[chain];
    c.cashed = (c.cashed ?? 0) + sold;
    return this.streak(sold, sold * this.def.value * this.chains.bonus(chain));
  }
  /** Zerschlagener Schutt ist sofort verkauft */
  shatter(amount: number, chain: number) {
    if (amount <= 0) return null;
    this.ledger.move('heaps', 'sold', amount);
    return this.streak(amount, amount * this.def.value * this.chains.bonus(chain));
  }
  /** Einsturz und Zerschlagen zahlen mit dem Faktor der laufenden Kette */
  private streak(amount: number, gain: number) {
    const r = this.pay(amount, gain * this.combo.factor(this.time));
    this.combo.earn(r.gain);
    return r;
  }
  /** Ein Einsturz des Spielers. Meldet den neuen Stand, wenn er zaehlt. */
  extend() {
    if (!this.combo.hit(this.time)) return null;
    const { count } = this.combo, { records } = this.economy, record = count > (records[this.building] ?? 0);
    if (record) records[this.building] = count;
    return { count, factor: this.combo.factor(this.time), record };
  }

  // Transport und Verkauf

  capacity() { return this.economy.capacity(); }
  free() { return Math.max(0, this.capacity() - this.ledger.backpack); }

  stow(amount: number, chain: number) {
    const taken = Math.min(amount, this.free());
    if (taken <= 0) return 0;
    this.ledger.move('heaps', 'backpack', taken);
    this.bag.set(chain, (this.bag.get(chain) ?? 0) + taken);
    return taken;
  }

  /** Verkauft den Anteil `fraction` einer vollen Ladung */
  sell(fraction: number) {
    const amount = Math.min(this.ledger.backpack, this.capacity() * fraction);
    if (amount <= 0) return null;
    const part = amount / this.ledger.backpack;
    let gain = 0;
    for (const [chain, n] of this.bag) {
      gain += n * part * this.def.value * this.chains.bonus(chain);
      if (part >= 1 - 1e-9) this.bag.delete(chain);
      else this.bag.set(chain, n * (1 - part));
    }
    this.ledger.move('backpack', 'sold', amount);
    return this.pay(amount, gain);
  }

  /** Verkauft Schutt direkt vom Haufen: Sauger, Roboter und Foerderband brauchen keinen Rucksack */
  sellLoose(amount: number, chain: number) {
    if (amount <= 0) return null;
    this.ledger.move('heaps', 'sold', amount);
    return this.pay(amount, amount * this.def.value * this.chains.bonus(chain));
  }
  private pay(amount: number, gain: number) {
    gain *= this.economy.proceeds();
    this.economy.money += gain;
    this.income.push({ time: this.time, money: gain });
    return { amount, gain };
  }

  /** Schnitt der letzten 30 Sekunden */
  incomePerSecond() {
    const from = this.time - balance.economy.incomeWindow;
    while (this.income.length && this.income[0].time < from) this.income.shift();
    return this.income.reduce((a, i) => a + i.money, 0) / balance.economy.incomeWindow;
  }

  // Fortschritt

  /** Anteil, der noch steht */
  private reached() { return Math.floor((1 - this.standingShare()) * balance.economy.milestones + 1e-6); }
  /** Praemie fuer neu erreichte Zehnerschritte. Mehrere auf einmal ergeben eine Meldung. */
  milestone() {
    const steps = this.reached() - this.milestones;
    if (steps <= 0) return null;
    this.milestones += steps;
    const gain = steps * balance.economy.milestoneShare * this.def.substance * this.def.value;
    this.economy.money += gain;
    return { step: this.milestones, gain };
  }
  standingShare() { return this.ledger.standing / this.def.substance; }
  /** Bis zu dieser Menge ist es nur ein Rundungsrest. Grosse Bauwerke runden groeber. */
  get crumb() { return Math.max(1e-6, this.def.substance * 1e-10); }
  autoCollect() {
    const { standing, falling, heaps } = this.ledger;
    return standing < this.crumb && falling < this.crumb && heaps <= this.def.substance * balance.economy.autoCollectShare;
  }
  isDone() { return this.def.substance - this.ledger.sold < this.def.substance * 1e-6; }
}

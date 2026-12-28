import balance from '../data/balance.json';

export type NodeId = keyof typeof balance.nodes;
export type ToolId = keyof typeof balance.tools;
export type ItemId = NodeId | ToolId;
export type BuildingId = keyof typeof balance.buildings;
/** Warum etwas (nicht) kaufbar ist */
export type Status = 'buyable' | 'money' | 'parent' | 'building' | 'max';

export const NODE_IDS = Object.keys(balance.nodes) as NodeId[];
export const TOOL_IDS = Object.keys(balance.tools) as ToolId[];
export const ITEM_IDS: ItemId[] = [...TOOL_IDS, ...NODE_IDS];
export const BUILDING_IDS = Object.keys(balance.buildings) as BuildingId[];

/** Was eine Meisterschaft oder Synergie hebt. `lager` sind Treffer auf tragende Teile. */
export type Lift = ToolId | 'lehrling' | 'roboter' | 'band' | 'radlader' | 'kipper' | 'bagger' | 'lager';
interface NodeDef { max: number | null; price: number; growth: number; building: number; parent: string | null; effect: number;
  /** Stufen, ab denen eine Eigenschaft dazukommt */
  traits?: number[]; lifts?: string[]; needs?: Record<string, number> }
const N = balance.nodes as Record<NodeId, NodeDef>;
/** Steigern ein einzelnes Werkzeug oder Geraet und schalten zwei Eigenschaften frei */
export const MASTERIES = NODE_IDS.filter((id) => N[id].traits);
/** Verbinden zwei oder drei Zweige */
export const SYNERGIES = NODE_IDS.filter((id) => N[id].needs);
/** Die Meisterschaft eines Werkzeugs */
export const masteryOf = (id: ToolId): NodeId => (id === 'schuttsauger' ? 'saugkraft' : `meister_${id}`);
export const isTool = (id: ItemId): id is ToolId => id in balance.tools;

/** Vorgaenger eines Knotens: ein anderer Knoten oder ein Werkzeug */
export const parentOf = (id: ItemId) => (isTool(id) ? null : (N[id].parent as ItemId | null));

/** Alles, was ein Kauf voraussetzt, mit der noetigen Stufe */
export const needsOf = (id: ItemId): { id: ItemId; level: number }[] => {
  const parent = parentOf(id);
  return [...(parent ? [{ id: parent, level: 1 }] : []), ...(isTool(id) ? [] : Object.entries(N[id].needs ?? {}).map(([k, level]) => ({ id: k as ItemId, level })))];
};

const LIFTING = NODE_IDS.filter((id) => N[id].lifts);

interface Blast { shots: number; radius: number; rim: number; direct: number; push: number; pause: number }

/** Geld, Knoten, Werkzeuge. Gilt ueber alle Bauwerke hinweg. */
export class Economy {
  money = 0;
  levels = Object.fromEntries(NODE_IDS.map((id) => [id, 0])) as Record<NodeId, number>;
  tools: ToolId[] = ['teeloeffel'];
  tool: ToolId = 'teeloeffel';
  /** Nummer des hoechsten erreichten Bauwerks */
  building = 0;
  /** Loeffelsteine: einer je abgetragenem Bauwerk */
  stones = 0;
  /** Laengste Kette je Bauwerk */
  records: Partial<Record<BuildingId, number>> = {};

  clone() {
    const e = new Economy();
    return Object.assign(e, { money: this.money, levels: { ...this.levels }, tools: [...this.tools], tool: this.tool, building: this.building, stones: this.stones, records: { ...this.records } });
  }

  /** Weiter zum naechsten Bauwerk; Geld, Knoten und Werkzeuge bleiben */
  next() { const e = this.clone(); e.building = Math.min(BUILDING_IDS.length - 1, e.building + 1); return e; }

  // Kaufen

  owns(id: ItemId) { return isTool(id) ? this.tools.includes(id) : this.levels[id] > 0; }

  meets({ id, level }: { id: ItemId; level: number }) { return isTool(id) ? this.tools.includes(id) : this.levels[id] >= level; }

  price(id: ItemId) { return isTool(id) ? balance.tools[id].price : N[id].price * N[id].growth ** this.levels[id]; }

  status(id: ItemId): Status {
    if (isTool(id) ? this.tools.includes(id) : N[id].max !== null && this.levels[id] >= N[id].max!) return 'max';
    if ((isTool(id) ? balance.tools[id] : N[id]).building > this.building) return 'building';
    if (!needsOf(id).every((n) => this.meets(n))) return 'parent';
    return this.money >= this.price(id) ? 'buyable' : 'money';
  }

  buy(id: ItemId) {
    if (this.status(id) !== 'buyable') return false;
    this.money -= this.price(id);
    if (isTool(id)) { this.tools = TOOL_IDS.filter((t) => t === id || this.tools.includes(t)); this.tool = id; } else this.levels[id]++;
    return true;
  }

  // Meisterschaften und Synergien

  /** Faktor aus allen Knoten, die dieses Ziel heben. Ohne Stufen genau 1. */
  boost(target: Lift) { let k = 1; for (const id of LIFTING) if (this.levels[id] && N[id].lifts!.includes(target)) k *= N[id].effect ** this.levels[id]; return k; }
  /** Ist die erste oder zweite Eigenschaft einer Meisterschaft frei? */
  trait(id: NodeId, step: 1 | 2) { return this.levels[id] >= N[id].traits![step - 1]; }
  /** Mittlerer Mehrwert der Eigenschaften, nur fuer die Prognose */
  private worth(id: NodeId) { return balance.economy.traitWorth ** (Number(this.trait(id, 1)) + Number(this.trait(id, 2))); }

  // Wirkung im Spiel

  private grip() { return 1 + N.fester_griff.effect * this.levels.fester_griff; }
  private tempo() { return N.schnelles_handgelenk.effect ** this.levels.schnelles_handgelenk; }
  private critMean() { return N.blick_fuer_risse.effect ** this.levels.blick_fuer_risse * N.volltreffer.effect ** this.levels.volltreffer; }
  /** Hebt alles, vom Schlag bis zum Transport */
  workshop() { return N.werkstatt_niveau.effect ** this.levels.werkstatt_niveau * N.materialkunde.effect ** this.levels.materialkunde; }

  hitInterval(tool: ToolId = this.tool) { return balance.tools[tool].interval / this.tempo(); }
  hitDamage(tool: ToolId = this.tool) { return balance.tools[tool].damage * balance.tools[tool].interval * this.boost(tool) * this.grip() * this.force(); }
  /** Werkstatt, gemessen an der Zaehigkeit des Bauwerks. Die Prognose laesst sie weg: Wo ein Teil das naechste mitreisst, heben sich beide auf. */
  private force() { return this.workshop() / this.tough(); }
  private tough() { const b = this.site(); return 'tough' in b ? b.tough : 1; }
  /** Haeufigkeit kommt vom Blick, Staerke vom Volltreffer; im Mittel ergeben beide genau die Knotenwirkung */
  crit() {
    const { critBase, critPerLevel } = balance.economy;
    const chance = critBase + critPerLevel * this.levels.blick_fuer_risse;
    return this.critMean() > 1 ? { chance, factor: 1 + (this.critMean() - 1) / chance } : { chance: 0, factor: 1 };
  }
  /** Schutt je Sekunde, wenn der Spieler nur Brocken zerschlaegt. Schlagkraft und Tragkraft zaehlen gleich viel,
   *  sonst machte der staerkste Hammer jeden Kahn und jeden Kipper ueberfluessig. */
  private crushing(force: number) { return balance.smash.yield * Math.sqrt((force / this.site().hardness) * this.transport()); }
  smashRate(tool: ToolId = this.tool) { return this.crushing((this.hitDamage(tool) * this.tough()) / this.hitInterval(tool)); }
  /** Wie viel ein Schlag zerspringen laesst. `power` ist beim aufgeladenen Hammer groesser als 1. */
  smash(power = 1, tool: ToolId = this.tool) { return this.smashRate(tool) * this.hitInterval(tool) * power; }
  bearingBonus() { return (1 + N.statikblick.effect * this.levels.statikblick + N.fallrichtung.effect * this.levels.fallrichtung) * this.boost('lager'); }
  chainDamage() { return N.kettenreaktion.effect * this.levels.kettenreaktion; }

  // Sprengen

  /** Eine Ladung traegt den Schaden ihrer ganzen Nachladezeit. Nachbarn im Umkreis bekommen ihren Teil obendrauf. */
  blast(tool: ToolId = this.tool) {
    const spec = (balance.tools[tool] as { blast?: Blast }).blast;
    if (!spec) return null;
    return {
      ...spec, damage: this.hitDamage(tool) * N.sprengkraft.effect ** this.levels.sprengkraft, radius: spec.radius * N.sprengradius.effect ** this.levels.sprengradius,
      reload: this.hitInterval(tool) / N.schnellladen.effect ** this.levels.schnellladen, shots: spec.shots + this.levels.munitionsgurt,
    };
  }
  /** Sprengzeug laedt nach, waehrend der Spieler mit etwas anderem schlaegt. Ein groesserer Umkreis trifft entsprechend mehr. */
  private blasting() {
    const owned = this.tools.reduce((a, t) => a + ('blast' in balance.tools[t] ? balance.tools[t].damage * this.boost(t) * this.worth(masteryOf(t)) : 0), 0);
    return owned * N.sprengkraft.effect ** this.levels.sprengkraft * N.sprengradius.effect ** this.levels.sprengradius * N.schnellladen.effect ** this.levels.schnellladen;
  }

  // Raeumen, alles in Substanz je Sekunde. Haerteres Gestein ist schwerer und bremst die Geraete wie die Schlaege.

  private site() { return Object.values(balance.buildings)[this.building]; }
  private gear() { return this.workshop() / this.site().hardness; }
  suction() { return this.tools.includes('schuttsauger') ? balance.tools.schuttsauger.suction * N.saugkraft.effect ** this.levels.saugkraft * this.boost('schuttsauger') * this.gear() : 0; }
  robots() { return this.levels.raeumroboter; }
  robotLoad() { return balance.robot.load * N.ladeflaeche.effect ** this.levels.ladeflaeche * this.boost('roboter') * this.gear(); }
  beltRate() { return N.foerderband.effect * this.levels.foerderband * this.boost('band') * this.gear(); }
  /** Abbruchbagger: Schaden je Sekunde und Fahrzeug */
  diggers() { return Math.min(balance.digger.most, Math.ceil(this.levels.bagger / balance.digger.each)); }
  diggerDamage() { return this.levels.bagger ? balance.digger.damage * N.bagger.effect ** (this.levels.bagger - 1) * this.boost('bagger') * this.workshop() : 0; }
  /** Anteil der Lebenspunkte, den der Schub der Boegen einen Pfeiler kostet */
  archPush() { return balance.thrust.push + N.bogenschub.effect * this.levels.bogenschub; }
  /** Lastkaehne laden, was im Hafenbecken liegt */
  bargeRate() { return this.levels.lastkahn ? balance.barge.rate * N.lastkahn.effect ** (this.levels.lastkahn - 1) * this.gear() : 0; }
  /** Muldenkipper fahren am Rand der Baustelle und laden grosse Haufen mit dem Greifer */
  truckRate() { return this.levels.muldenkipper ? balance.truck.rate * N.muldenkipper.effect ** (this.levels.muldenkipper - 1) * this.boost('kipper') * this.gear() : 0; }
  trucks() { return Math.min(balance.truck.most, Math.ceil(this.levels.muldenkipper / balance.truck.every)); }
  barges() { return Math.min(balance.barge.most, Math.ceil(this.levels.lastkahn / balance.barge.every)); }
  /** Sortierter Schutt bringt mehr, ganze Quader zum Wiederverwenden noch mehr */
  proceeds() { return 1 + N.sortieranlage.effect * this.levels.sortieranlage + N.spolien.effect * this.levels.spolien; }
  /** Was in die Schaufel des Radladers passt */
  loaderLoad() { return this.levels.radlader ? balance.loader.load * N.radlader.effect ** (this.levels.radlader - 1) * this.boost('radlader') * this.gear() : 0; }

  /** Schaden, wenn der Radlader mit vollem Tempo gegen ein Bauteil faehrt */
  ramDamage() { return this.levels.radlader ? balance.loader.ram * N.radlader.effect ** (this.levels.radlader - 1) * this.boost('radlader') * this.force() * (this.trait('radlader', 1) ? balance.traits.radlader.ram : 1) : 0; }

  crew() { return this.levels.erster_lehrling; }
  /** Mit Abbruchrobotern schlaegt jeder Helfer haerter zu */
  crewDamage() { return (N.erster_lehrling.effect + N.abbruchroboter.effect * this.levels.abbruchroboter) * this.boost('lehrling') * this.force(); }

  transport() {
    return balance.economy.transportBase * (1 + N.groesserer_rucksack.effect * this.levels.groesserer_rucksack)
      * N.schnelle_schuhe.effect ** this.levels.schnelle_schuhe * N.truemmermagnet.effect ** this.levels.truemmermagnet
      * N.schuttrutsche.effect ** this.levels.schuttrutsche * this.workshop();
  }
  capacity() { return this.transport() * balance.economy.backpackSeconds; }
  walkSpeed() { return balance.player.walkSpeed * N.schnelle_schuhe.effect ** this.levels.schnelle_schuhe; }
  magnetRadius() { return balance.player.magnetRadius * N.truemmermagnet.effect ** this.levels.truemmermagnet; }
  chutes() { return 1 + this.levels.schuttrutsche; }

  /** Was alle Geraete zusammen je Sekunde wegschaffen, solange genug Schutt liegt. `share` ist mit dem Bot gemessen: Baender und Roboter finden nicht immer Schutt. */
  machines() {
    const b = this.site();
    return ((this.robots() * this.robotLoad()) / balance.robot.cycle) * balance.robot.share + this.beltRate() * balance.belt.share + ('basin' in b ? this.bargeRate() * balance.barge.share : 0)
      + ('yard' in b ? this.truckRate() * balance.truck.share : 0);
  }
  /** Dasselbe in Euro, fuer die Anzeige */
  machineIncome() { return this.machines() * this.site().value * this.proceeds(); }

  /** Prognose fuer Balance-Test, Wartezeiten und Engpass. `skill` ist der Anteil der moeglichen Schlaege. */
  forecast(skill = 1) {
    const b = this.site();
    const best = Math.max(...this.tools.map((t) => ('blast' in balance.tools[t] ? 0 : balance.tools[t].damage * this.boost(t) * this.worth(masteryOf(t)))));
    const hand = (best + this.blasting()) * this.grip() * this.tempo() * this.critMean() * skill;
    const crew = (N.erster_lehrling.effect + N.abbruchroboter.effect * this.levels.abbruchroboter) * this.levels.erster_lehrling * this.boost('lehrling') * this.worth('ausbildung');
    const collapse = N.statikblick.effect * this.levels.statikblick + N.kettenreaktion.effect * this.levels.kettenreaktion + N.fallrichtung.effect * this.levels.fallrichtung
      + N.schwerer_aufprall.effect * this.levels.schwerer_aufprall + ('yard' in b && !('arches' in b) ? N.resonanz.effect * this.levels.resonanz : 0) + ('arches' in b ? balance.thrust.worth * this.levels.bogenschub : 0);
    const digging = 'arches' in b ? this.diggers() * this.diggerDamage() * balance.digger.share : 0;
    const power = (((hand + crew) * this.workshop() + digging) * (balance.economy.collapseBase + collapse)) / b.hardness;
    // Der Schlauch braucht beide Haende. Laufen oder fahren: Wer am Steuer sitzt, traegt nichts
    const driven = (this.loaderLoad() / balance.loader.cycle) * balance.loader.share;
    // Oder er zerschlaegt den Schutt gleich an Ort und Stelle
    const smashed = this.crushing(best * this.grip() * this.tempo() * this.workshop() * skill) * balance.smash.share;
    // Was beim Aufschlag sofort zu Geld wird, muss niemand mehr raeumen
    const transport = Math.max(this.transport() + this.suction() * balance.hose.share, driven, smashed) + this.machines();
    const cleared = transport / (1 - balance.collapse.cash * b.fallen);
    return { power, transport, cleared, income: Math.min(power, cleared) * b.value * this.proceeds(), removal: Math.min(power, Math.max(cleared, power / 2)) };
  }
  /** Sekunden, bis das Geld reicht */
  wait(id: ItemId) { return Math.max(0, this.price(id) - this.money) / this.forecast().income; }
}

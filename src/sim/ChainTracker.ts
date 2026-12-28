import balance from '../data/balance.json';

const { windowSeconds, tiers } = balance.collapse;

/** `cashed`: Substanz, die beim Aufschlag schon ausgezahlt wurde. Alte Spielstaende kennen sie nicht. */
export interface Chain { start: number; amount: number; cashed?: number }

/** Buendelt alles, was innerhalb von zehn Sekunden faellt, zu einer Kette. */
export class ChainTracker {
  readonly chains: Chain[];
  constructor(private total: number, saved: Chain[] = []) { this.chains = saved.map((c) => ({ ...c })); }

  add(amount: number, time: number) {
    let chain = this.chains.length - 1;
    if (chain < 0 || time - this.chains[chain].start > windowSeconds) {
      this.chains.push({ start: time, amount: 0 });
      chain++;
    }
    const before = this.tier(chain), worth = this.bonus(chain);
    this.chains[chain].amount += amount;
    const tier = this.tier(chain);
    return { chain, tier, raised: tier > before, share: this.chains[chain].amount / this.total,
      /** Was fuer schon Ausgezahltes nachzuzahlen ist, weil die Kette mehr wert wurde */
      owed: (this.chains[chain].cashed ?? 0) * (this.bonus(chain) - worth) };
  }
  tier(chain: number) {
    const share = (this.chains[chain]?.amount ?? 0) / this.total + 1e-9;
    return tiers.filter((t) => share >= t.share).length;
  }
  /** Wertfaktor; -1 steht fuer Schutt, der nicht aus einem Einsturz stammt */
  bonus(chain: number) { return tiers[this.tier(chain) - 1]?.bonus ?? 1; }
}

import balance from '../data/balance.json';

const { windowSeconds, tiers } = balance.collapse;

/** Buendelt alles, was innerhalb von zehn Sekunden faellt, zu einer Kette. */
export class ChainTracker {
  readonly chains: { start: number; amount: number }[];
  constructor(private total: number, saved: { start: number; amount: number }[] = []) { this.chains = saved.map((c) => ({ ...c })); }

  add(amount: number, time: number) {
    let chain = this.chains.length - 1;
    if (chain < 0 || time - this.chains[chain].start > windowSeconds) {
      this.chains.push({ start: time, amount: 0 });
      chain++;
    }
    const before = this.tier(chain);
    this.chains[chain].amount += amount;
    const tier = this.tier(chain);
    return { chain, tier, raised: tier > before, share: this.chains[chain].amount / this.total };
  }
  tier(chain: number) {
    const share = (this.chains[chain]?.amount ?? 0) / this.total + 1e-9;
    return tiers.filter((t) => share >= t.share).length;
  }
  /** Wertfaktor; -1 steht fuer Schutt, der nicht aus einem Einsturz stammt */
  bonus(chain: number) { return tiers[this.tier(chain) - 1]?.bonus ?? 1; }
}

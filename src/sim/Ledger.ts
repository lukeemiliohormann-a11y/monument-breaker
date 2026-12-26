export type Account = 'standing' | 'falling' | 'heaps' | 'backpack' | 'sold';

/** Substanzbuch: Substanz wird nur umgebucht, nie erzeugt oder vernichtet. */
export class Ledger implements Record<Account, number> {
  standing: number;
  falling = 0;
  heaps = 0;
  backpack = 0;
  sold = 0;
  constructor(total: number) { this.standing = total; }

  move(from: Account, to: Account, amount: number) {
    if (amount < 0 || this[from] < amount - 1e-6 * Math.max(1, amount)) {
      throw new Error(`Buchung ${from} -> ${to} ueber ${amount} ist nicht gedeckt (${this[from]})`);
    }
    this[from] = Math.max(0, this[from] - amount);
    this[to] += amount;
  }
  total() { return this.standing + this.falling + this.heaps + this.backpack + this.sold; }
}

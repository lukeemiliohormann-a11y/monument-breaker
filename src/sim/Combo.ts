import balance from '../data/balance.json';

const K = balance.combo;

/** Kettenzaehler: Einstuerze kurz nacheinander heben, was Einsturz und Zerschlagen einbringen. */
export class Combo {
  count = 0;
  /** Was die laufende Kette schon eingebracht hat */
  gain = 0;
  /** Letzter Sturz, der gezaehlt hat, und letzter ueberhaupt */
  private counted = -Infinity;
  private last = -Infinity;

  private alive(time: number) { return this.count > 0 && time - this.last <= K.window; }

  /** Etwas faellt. Meldet, ob es als neuer Sturz zaehlt. */
  hit(time: number) {
    if (!this.alive(time)) { this.count = 0; this.gain = 0; this.counted = -Infinity; }
    this.last = time;
    if (time - this.counted < K.gap) return false;
    this.counted = time;
    this.count++;
    return true;
  }
  factor(time: number) { return this.alive(time) ? 1 + Math.min(K.most, (this.count - 1) * K.step) : 1; }
  /** Rest der Frist, 1 gleich nach dem Sturz, 0 wenn die Kette gerissen ist */
  left(time: number) { return this.alive(time) ? 1 - (time - this.last) / K.window : 0; }
  earn(money: number) { this.gain += money; }
}

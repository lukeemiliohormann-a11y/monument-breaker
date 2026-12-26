import { RATE, SETS, type Baked, type BankSet } from './banks';

/** Rechnet die Klaenge neben dem Spiel, sonst staende das Bild beim ersten Klick ueber eine Sekunde still */
self.onmessage = (e: MessageEvent<BankSet>) => {
  for (const [name, count, make] of SETS[e.data]) for (let i = 0; i < count; i++) {
    const wave = make(RATE, i);
    self.postMessage({ name, wave } satisfies Baked, { transfer: [wave.buffer] });
  }
  self.close();
};

import { box, type PartDef } from '../part';

const ROW = 0.45;
const THICK = 0.3;

/** Mauer im Laeuferverband. `skip` laesst Oeffnungen frei. */
function wall(name: string, axis: 'x' | 'z', from: number, to: number, fixed: number, rows: number, length: number,
  skip: (at: number, row: number) => boolean = () => false): PartDef[] {
  const out: PartDef[] = [];
  for (let r = 0; r < rows; r++) {
    const cuts = [from];
    for (let c = from + (r % 2 ? length / 2 : length); c < to - 0.05; c += length) cuts.push(c);
    cuts.push(to);
    for (let i = 0; i < cuts.length - 1; i++) {
      const mid = (cuts[i] + cuts[i + 1]) / 2, len = cuts[i + 1] - cuts[i];
      if (skip(mid, r)) continue;
      out.push(axis === 'x'
        ? box(`${name}-${r}-${i}`, mid, r * ROW, fixed, len, ROW, THICK)
        : box(`${name}-${r}-${i}`, fixed, r * ROW, mid, THICK, ROW, len));
    }
  }
  return out;
}

/** Sechs Meter hohes Kassenhaus. Das Dach liegt nur auf den sechs Stuetzen, die Waende enden darunter. */
export function buildKassenhaus(): PartDef[] {
  const p: PartDef[] = [];
  const FRONT = 1.8, BACK = -1.8, SIDE = 2.4;

  for (const [row, z] of [['v', FRONT], ['h', BACK]] as const) for (const [n, x] of [['l', -SIDE], ['m', 0], ['r', SIDE]] as const) {
    for (let i = 0; i < 4; i++) p.push(box(`stuetze-${row}${n}-${i}`, x, i, z, 0.6, 1, 0.6, { kind: 'stuetze', row, toughness: 3.4 }));
  }

  for (const [n, a, b] of [['l', -2.1, -0.3], ['r', 0.3, 2.1]] as const) {
    p.push(...wall(`rueckwand-${n}`, 'x', a, b, BACK, 6, 0.6));
    p.push(...wall(`theke-${n}`, 'x', a, b, FRONT, 2, 0.6));
    p.push(box(`thekenbrett-${n}`, (a + b) / 2, 2 * ROW, FRONT, b - a, 0.1, 0.5, { material: 'holz' }));
  }
  p.push(...wall('seite-l', 'z', -1.5, 1.5, -SIDE, 6, 1));
  p.push(...wall('seite-r', 'z', -1.5, 1.5, SIDE, 6, 1, (at) => at > 0.3));

  const desk = { material: 'holz', kind: 'moebel', toughness: 2 } as const;
  p.push(box('schreibtisch-l', -0.65, 0, -0.1, 0.3, 0.7, 0.7, desk), box('schreibtisch-r', 0.65, 0, -0.1, 0.3, 0.7, 0.7, desk));
  p.push(box('schreibtisch-platte', 0, 0.7, -0.1, 1.9, 0.08, 0.95, desk), box('schreibtisch-akten', 0.5, 0.78, -0.15, 0.35, 0.3, 0.3, desk));

  // Balken auf den Stuetzen, Sparren auf den Balken, Platten auf den Sparren, Schild auf den Platten
  const roof = { unit: 'dach', kind: 'dach' } as const;
  for (const [n, z] of [['v', FRONT], ['h', BACK]] as const) {
    p.push(box(`balken-${n}`, 0, 4, z, 5.4, 0.4, 0.6, roof));
  }
  for (const x of [-SIDE, 0, SIDE]) p.push(box(`sparren${x}`, x, 4.4, 0, 0.5, 0.3, 4.2, roof));
  for (const x of [-1.6, 1.6]) for (const z of [-1.8, 0, 1.8]) p.push(box(`platte${x}/${z}`, x, 4.7, z, 3.2, 0.25, 1.8, roof));
  [...'KASSE'].forEach((label, i) => p.push(box(`schild-${i}`, (i - 2) * 0.95, 4.95, 2.45, 0.95, 1.05, 0.3, { ...roof, kind: 'schild', label })));
  return p;
}

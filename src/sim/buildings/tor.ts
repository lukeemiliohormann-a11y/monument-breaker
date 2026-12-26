import balance from '../../data/balance.json';
import { box, volume, type PartDef } from '../part';

/** Achsen der sechs Saeulenpaare: mittlere Durchfahrt 5,65 m, die aeusseren 3,79 m, Saeulen 1,73 m dick */
const AXES = [-14.73, -9.21, -3.69, 3.69, 9.21, 14.73];
const EDGES = [-15.78, -9.21, -3.69, 3.69, 9.21, 15.78];
const ROW = 4.45, COLUMN = 13.5, DEPTH = 11;

type Group = keyof typeof balance.buildings.brandenburger_tor.shares;

/** Brandenburger Tor, 62,5 m breit, 11 m tief, 26 m hoch mit Quadriga. Masse und Quellen: docs/references/dimensions.md */
export function buildTor(): PartDef[] {
  const groups: Record<Group, PartDef[]> = { saeulen: [], waende: [], gebaelk: [], torhaeuser: [] };

  AXES.forEach((x, i) => {
    for (const [row, z] of [['v', ROW], ['h', -ROW]] as const) {
      const part = { kind: 'stuetze', row, shaft: `${row}${i}` } as const;
      const n = `saeule-${row}${i}`;
      groups.saeulen.push(box(`${n}-fuss`, x, 0, z, 2, 0.5, 2, part));
      for (let t = 0; t < 8; t++) groups.saeulen.push(box(`${n}-${t}`, x, 0.5 + t * 1.5, z, 1.73, 1.5, 1.73, { ...part, round: true }));
      groups.saeulen.push(box(`${n}-kopf`, x, 12.5, z, 2, 1, 2, part));
    }
    // Querwaende enden knapp unter dem Gebaelk und tragen nichts, sonst verhinderten sie das Kippen
    const height = (COLUMN - 0.06) / 9;
    for (let r = 0; r < 9; r++) {
      const cuts = r % 2 ? [-3.4, -1.7, 1.7, 3.4] : [-3.4, 0, 3.4];
      for (let c = 0; c < cuts.length - 1; c++) {
        groups.waende.push(box(`wand${i}-${r}-${c}`, x, r * height, (cuts[c] + cuts[c + 1]) / 2, 1.2, height, cuts[c + 1] - cuts[c]));
      }
    }
  });

  const g = { unit: 'gebaelk', kind: 'dach' } as const;
  // Je Reihe ein durchgehender Balken: Fehlen zwei Nachbarn, traegt ihn der Rest
  for (const [n, side] of [['v', 1], ['h', -1]] as const) groups.gebaelk.push(box(`balken-${n}`, 0, COLUMN, side * ROW, 31.56, 0.5, 2, g));
  for (let i = 0; i < 5; i++) {
    const x = (EDGES[i] + EDGES[i + 1]) / 2, w = EDGES[i + 1] - EDGES[i];
    for (const [n, side] of [['v', 1], ['h', -1]] as const) {
      groups.gebaelk.push(box(`architrav-${n}${i}`, x, COLUMN + 0.5, side * 4.75, w, 1, 1.4, g));
      groups.gebaelk.push(box(`decke-${n}${i}`, x, 15, side * DEPTH / 4, w, 1.2, DEPTH / 2, { ...g, kind: 'mauer' }));
    }
    groups.gebaelk.push(box(`attika-${i}`, x * 0.87, 16.2, 0, w * 0.87, 2, 8, g));
  }
  AXES.forEach((x, i) => groups.gebaelk.push(box(`querbalken-${i}`, x, COLUMN + 0.5, 0, 1.6, 1, 8.1, g)));
  for (const i of [-1, 0, 1]) groups.gebaelk.push(box(`podest-${i}`, i * 4.6, 18.2, 0, 4.6, 2.1, 6, { ...g, kind: 'mauer' }));
  const figure = { unit: 'gebaelk', kind: 'figur' } as const;
  for (let i = 0; i < 4; i++) groups.gebaelk.push(box(`pferd-${i}`, (i - 1.5) * 1.35, 20.3, 1.35, 0.85, 2.5, 2.6, { ...figure, label: 'pferd' }));
  groups.gebaelk.push(box('wagen', 0, 20.3, -1.2, 2, 1.9, 2.2, { ...figure, label: 'wagen' }));
  groups.gebaelk.push(box('viktoria', 0, 22.2, -1.2, 1.2, 3.8, 1, { ...figure, label: 'viktoria' }));

  for (const [n, side] of [['l', -1], ['r', 1]] as const) groups.torhaeuser.push(...wing(n, side * 23.6));

  // Jede Gruppe bekommt ihren Anteil an der Substanz, darin zaehlt das Volumen
  return (Object.keys(groups) as Group[]).flatMap((key) => {
    const total = groups[key].reduce((a, p) => a + volume(p), 0);
    return groups[key].map((p) => ({ ...p, toughness: (balance.buildings.brandenburger_tor.shares[key] / total) * p.toughness }));
  });
}

/** Torhaus neben dem Tor: Dach auf sechs Pfeilern, offene Front */
function wing(n: string, x: number): PartDef[] {
  const p: PartDef[] = [];
  const Z = 4.6, H = 5.85 / 3;
  for (const [row, z] of [['v', Z], ['h', -Z]] as const) for (const i of [-1, 0, 1]) {
    for (let k = 0; k < 3; k++) p.push(box(`haus${n}-${row}${i + 1}-${k}`, x + i * 6.6, k * 2, z, 1.2, 2, 1.2, { kind: 'stuetze', row: `${n}${row}` }));
  }
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) for (const k of [-1, 1]) {
    p.push(box(`haus${n}-rueckwand-${r}-${s}${k}`, x + s * 3.3 + k * 1.35, r * H, -Z, 2.7, H, 0.5));
    p.push(box(`haus${n}-seite-${r}-${s}${k}`, x + s * 6.6, r * H, k * 2, 0.5, H, 4));
  }
  const roof = { unit: `dach-${n}`, kind: 'dach' } as const;
  for (const [row, z] of [['v', Z], ['h', -Z]] as const) p.push(box(`haus${n}-balken-${row}`, x, 6, z, 15.3, 0.9, 1.3, roof));
  for (const i of [-1, 0, 1]) for (const k of [-1, 1]) p.push(box(`haus${n}-platte-${i}${k}`, x + i * 5.1, 6.9, k * 2.75, 5.1, 0.6, 5.5, { ...roof, kind: 'mauer' }));
  [[13, 0.8, 10], [9.6, 0.8, 8.6], [6, 0.7, 7], [2.6, 0.5, 5.4]].reduce((y, [w, h, d], i) => {
    p.push(box(`haus${n}-giebel-${i}`, x, y, 0, w, h, d, roof));
    return y + h;
  }, 7.5);
  return p;
}

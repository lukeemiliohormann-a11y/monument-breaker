import balance from '../../data/balance.json';
import { box, volume, type PartDef } from '../part';

/** Mitte des Turms. Er steht hinten auf der Mole, damit er der Laenge nach ins Becken passt. */
export const TURM = { z: 34, side: 30, base: 6, first: 62, second: 92, third: 100, top: 106 } as const;
const H = TURM.side / 2, WALL = 5, EIGHT = 16.4, LANTERN = 8.7;

type Group = keyof typeof balance.buildings.leuchtturm.shares;

/**
 * Pharos von Alexandria nach der Messung al-Balawis von 1166 am stehenden Turm, die Qama zu 2 m gerechnet:
 * Quader 31, Achteck 15, Zylinder 4 Qama. Masse und Quellen: docs/references/dimensions.md
 */
export function buildLeuchtturm(): PartDef[] {
  const groups: Record<Group, PartDef[]> = { sockel: [], turm: [], rampe: [] };
  const Z = TURM.z;

  // Sockelgeschoss: zwanzig Mauerpfeiler im Ring und vier um den Schacht, jeder aus drei Lagen
  const pier = (n: string, x: number, z: number, w: number, d: number) => {
    for (let k = 0; k < 3; k++) groups.sockel.push(box(`sockel-${n}-${k}`, x, k * 2, Z + z, w, 2, d, { kind: 'stuetze', row: `sockel${z.toFixed(1)}`, shaft: `sockel-${n}` }));
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pier(`ecke${sx}${sz}`, sx * (H - 3), sz * (H - 3), 6, 6);
    pier(`kern${sx}${sz}`, sx * 3.25, sz * 3.25, 3, 3);
  }
  for (const s of [-1, 1]) for (const a of [-6.75, -2.25, 2.25, 6.75]) {
    pier(`z${s}${a}`, a, s * (H - WALL / 2), 4.5, WALL);
    pier(`x${s}${a}`, s * (H - WALL / 2), a, WALL, 4.5);
  }

  const u = { unit: 'turm' } as const;
  // Eine durchgehende Decke bindet die Mauern, sonst fiele nur die Haelfte ueber der Kerbe
  const floor = 0.8, storey = (TURM.first - TURM.base - floor) / 8;
  groups.turm.push(box('geschossdecke', 0, TURM.base, Z, TURM.side, floor, TURM.side, { ...u, kind: 'dach' }));
  for (let f = 0; f < 8; f++) {
    const y = TURM.base + floor + f * storey;
    for (const s of [-1, 1]) for (const a of [-1, 1]) {
      groups.turm.push(box(`mauer-${f}-z${s}${a}`, a * H / 2, y, Z + s * (H - WALL / 2), H, storey, WALL, u));
      groups.turm.push(box(`mauer-${f}-x${s}${a}`, s * (H - WALL / 2), y, Z + a * 5, WALL, storey, 10, u));
    }
    groups.turm.push(box(`schacht-${f}`, 0, y, Z, 9.5, storey, 9.5, u));
  }
  // Achteck aus drei Streifen: in der Mitte volle Breite, vorn und hinten die schraegen Seiten gemittelt
  const edge = EIGHT * (Math.SQRT2 - 1), slant = (EIGHT - edge) / 2;
  for (let f = 0; f < 4; f++) for (const s of [-1, 0, 1]) {
    groups.turm.push(box(`achteck-${f}-${s}`, 0, TURM.first + f * 7.5, Z + s * (edge + slant) / 2, s ? edge + slant : EIGHT, 7.5, s ? slant : edge, u));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4;
    groups.turm.push(box(`laterne-saeule-${i}`, Math.cos(a) * 3.6, TURM.second, Z + Math.sin(a) * 3.6, 1, 6.5, 1, { ...u, round: true }));
  }
  groups.turm.push(box('laterne-dach', 0, TURM.second + 6.5, Z, LANTERN, 1.5, LANTERN, { ...u, kind: 'dach' }));
  const figure = { ...u, kind: 'figur' } as const;
  groups.turm.push(box('zeus', 0, TURM.third, Z, 2.4, TURM.top - TURM.third, 2, { ...figure, label: 'zeus' }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) groups.turm.push(box(`triton${sx}${sz}`, sx * 13.4, TURM.first, Z + sz * 13.4, 1.8, 3.4, 1.8, { ...figure, label: 'triton' }));

  // Das obere Ende der Bogenrampe, die zum Tor sechs Meter ueber dem Boden fuehrt
  for (let i = 0; i < 4; i++) {
    const z = Z + H + 4.1 + i * 8, h = TURM.base - 0.9 - i * 1.4, n = `rampe-${i}`;
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
      groups.rampe.push(box(`${n}-pfeiler${s}-${k}`, s * 3.6, k * h / 2, z, 2.4, h / 2, 2.8, { kind: 'stuetze', row: n, shaft: `${n}${s}` }));
    }
    for (const s of [-1, 1]) groups.rampe.push(box(`${n}-platte${s}`, 0, h, z + s * 1.98, 10, 0.9, 3.96, { unit: n, kind: 'dach' }));
  }

  return (Object.keys(groups) as Group[]).flatMap((key) => {
    const total = groups[key].reduce((a, p) => a + volume(p), 0);
    return groups[key].map((p) => ({ ...p, toughness: balance.buildings.leuchtturm.shares[key] / total }));
  });
}

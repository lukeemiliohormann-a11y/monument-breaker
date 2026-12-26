import type { BuildingId } from '../sim/Economy';
import type { Vec3 } from '../sim/part';

export interface Prop { kind: 'bank' | 'laterne' | 'baum' | 'kiosk' | 'zaun' | 'parktor'; pos: Vec3; half: Vec3 }

export interface Site {
  spawn: Vec3;
  /** Die erste Schuttrutsche steht von Anfang an da, jede Stufe des Knotens stellt eine weitere auf */
  chutes: Vec3[];
  chuteHalf: Vec3;
  crew: Vec3;
  /** Hier steht der Radlader nach dem Kauf */
  loader: { pos: Vec3; yaw: number };
  /** Halbe Breite und Tiefe innerhalb des Zauns */
  half: readonly [number, number];
  /** Halbe Breite und Tiefe des gepflasterten Platzes */
  plaza: readonly [number, number];
  props: Prop[];
  /** Fester Standpunkt fuer den Zeitraffer */
  lapse: { eye: Vec3; look: Vec3 };
  /** Halbe Breite des Hauptbaus, bestimmt den Abstand der Einsturzkamera */
  span: number;
  /** Wer durch das offene Parktor geht, kommt zum naechsten Bauwerk. Es steht schon in `far` Metern Abstand im Dunst. */
  exit: { z: number; next: BuildingId; far: number } | null;
  /** Blickrichtung bei der Ankunft */
  yaw?: number;
  /** Flaches Hafenbecken: alles jenseits dieser Kante */
  basin?: { edge: number };
}

const post = (x: number, z: number): Prop => ({ kind: 'laterne', pos: [x, 2, z], half: [0.09, 2, 0.09] });
const tree = (x: number, z: number): Prop => ({ kind: 'baum', pos: [x, 1.6, z], half: [0.2, 1.6, 0.2] });
const bench = (x: number, z: number, long: 'x' | 'z'): Prop => ({ kind: 'bank', pos: [x, 0.25, z], half: long === 'x' ? [0.9, 0.25, 0.3] : [0.3, 0.25, 0.9] });
/** Zaun rundum, auf der Seite `gateZ` mit dem Parktor in der Mitte */
const fence = (x: number, z: number, gateZ: number): Prop[] => {
  const wing = (x - 2.5) / 2;
  return [
    { kind: 'zaun', pos: [0, 0.6, -gateZ], half: [x, 0.6, 0.08] },
    { kind: 'zaun', pos: [-x, 0.6, 0], half: [0.08, 0.6, z] }, { kind: 'zaun', pos: [x, 0.6, 0], half: [0.08, 0.6, z] },
    { kind: 'zaun', pos: [-2.5 - wing, 0.6, gateZ], half: [wing, 0.6, 0.08] }, { kind: 'zaun', pos: [2.5 + wing, 0.6, gateZ], half: [wing, 0.6, 0.08] },
    { kind: 'parktor', pos: [0, 1.4, gateZ], half: [2.5, 1.4, 0.1] },
  ];
};
const chuteHalf: Vec3 = [0.8, 0.75, 0.8];

/** Gelaende rund um die Bauwerke. Die Kulisse zeigt nur den Massstab. */
export const SITES: Record<BuildingId, Site> = {
  kassenhaus: {
    spawn: [-0.6, 0, 9.6], crew: [3.4, 0, 6.4], loader: { pos: [9.6, 0, 6.6], yaw: -2.2 }, chuteHalf, half: [20, 20], plaza: [9, 9],
    chutes: [[4.6, 0, 4.6], [-4.9, 0, 5.2], [5.4, 0, -4.4], [-5.2, 0, -4.4], [0, 0, -6], [6.4, 0, 0]],
    lapse: { eye: [-3.9, 3.8, 12.2], look: [0.3, 2.8, 0] },
    span: 2.7, exit: { z: -21, next: 'brandenburger_tor', far: 72 },
    props: [
      bench(-6.5, 4.5, 'x'), bench(-6.5, -1, 'z'), post(-5.2, 7), post(7.5, 1), post(-7.5, -7), post(7.5, -8),
      tree(-12, -4), tree(12, -5), tree(-13, 8), tree(13, 9), tree(6, -14),
      { kind: 'kiosk', pos: [-14, 1.3, 1.5], half: [1.6, 1.3, 1.3] }, ...fence(20, 20, -20),
    ],
  },
  brandenburger_tor: {
    spawn: [0, 0, 26], crew: [9, 0, 12], loader: { pos: [6.5, 0, 21.5], yaw: Math.PI }, chuteHalf, half: [44, 31], plaza: [36, 24],
    chutes: [[6.4, 0, 10.4], [-6.4, 0, 10.4], [19, 0, 9.6], [-19, 0, 9.6], [6.4, 0, -10.4], [-6.4, 0, -10.4]],
    lapse: { eye: [-25, 11, 30], look: [0, 8, 0] },
    span: 15.8, exit: { z: 32, next: 'leuchtturm', far: 230 },
    props: [
      ...[-30, -18, 18, 30].flatMap((x) => [post(x, 16), post(x, -16)]), ...[-24, -12, 12, 24].flatMap((x) => [bench(x, 18, 'x'), bench(x, -18, 'x')]),
      ...[-38, 38].map((x) => tree(x, 27)), ...[-38, -30, -22, -14, 14, 22, 30, 38].map((x) => tree(x, -26)), tree(-40, 10), tree(40, 10), tree(-40, -8), tree(40, -8),
      { kind: 'kiosk', pos: [-33, 1.3, 21], half: [1.6, 1.3, 1.3] }, ...fence(44, 31, 31),
    ],
  },
  // Die Mole liegt vorn, das Becken dahinter: Der Turm steht bei z = 34 und passt der Laenge nach hinein
  leuchtturm: {
    spawn: [-44, 0, 76], yaw: -0.8, crew: [-24, 0, 60], loader: { pos: [-30, 0, 68], yaw: Math.PI }, chuteHalf, half: [56, 84], plaza: [50, 74],
    chutes: [[-22, 0, 14], [22, 0, 14], [-24, 0, -20], [24, 0, -20], [0, 0, -46], [-24, 0, 50]],
    lapse: { eye: [-54, 30, 82], look: [0, 40, 20] },
    span: 15, exit: null, basin: { edge: 17 },
    props: [post(-30, 72), post(-30, 52), post(30, 72), post(30, 52), bench(-36, 66, 'x'), bench(36, 66, 'x'), ...fence(56, 84, 84)],
  },
};

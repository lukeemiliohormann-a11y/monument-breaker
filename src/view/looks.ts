import type { BuildingId } from '../sim/Economy';
import { HAZE, SKY_TOP, TONE } from './palette';
import type { SkyPhoto } from './photos';

/** Umgebung und Klang: der Pariser Platz, der Park ums Kassenhaus oder der Hyde Park */
export type Place = 'platz' | 'park' | 'hyde';

export interface Look {
  /** Wolken, Sonnenschein am Himmel und Sandstein statt Grau */
  finished: boolean;
  place: Place;
  colors: { sky: number; haze: number; glow: number; sun: number; above: number; below: number; ground: number; meadow: number; leaves: number; tower: number; stone: number; fresh: number; dust: number;
    /** Quadriga: dunkles Kupfer, Gruenspan und frisch gerissenes Blech */
    copper: number; patina: number; scrap: number;
    /** Licht in Fenstern und Laternen, Gusseisen und Holz */
    lamp: number; iron: number; wood: number;
    /** Kassenhaus: Kalkputz, Ziegel darunter, gestrichenes Schild und seine Buchstaben */
    plaster: number; brick: number; paint: number; letter: number;
    /** Kristallpalast: Anstrich nach Owen Jones, Bleidach, geschliffenes Glas und Wasser */
    weiss: number; blau: number; gelb: number; rot: number; blei: number; kristall: number; wasser: number };
  /** Richtung zur Sonne, je 15 m halbe Platzbreite */
  sun: { dir: readonly [number, number, number]; power: number };
  /** Ausschnitt der Schattenkarte im selben Mass: Breite, unten, oben, Tiefe */
  shadow: { half: number; down: number; up: number; far: number; bias: number; radius: number };
  fill: number;
  /** Anteil des Himmels am Streulicht */
  skylight: number;
  fog: readonly [number, number];
  exposure: number;
  /** Wie hell die Sonne den Staub macht */
  dustlight: number;
  tone: Record<keyof typeof TONE, number>;
  /** Fotografierte Oberflaechen und Himmel; `gain` hebt das Himmelsbild auf die Helligkeit der Sonne. Null heisst alles aus dem Shader. */
  photo: { sky: SkyPhoto; gain: readonly [number, number, number] } | null;
}

/** Nur der Kristallpalast ist bunt gestrichen */
const UNPAINTED = { weiss: 0xffffff, blau: 0xffffff, gelb: 0xffffff, rot: 0xffffff, blei: 0xffffff, kristall: 0xffffff, wasser: 0xffffff };

/** Phase 1: alles grau, Mittagslicht */
export const GREY: Look = {
  finished: false, place: 'park',
  colors: {
    sky: SKY_TOP, haze: HAZE, glow: HAZE, sun: 0xfffaf2, above: 0xe6ebee, below: 0x9a9793, ground: 0x9b9c9c, meadow: 0x838484, leaves: 0x7c8080,
    tower: 0x9a9fa3, stone: 0xffffff, fresh: 0xffffff, dust: 0xffffff, copper: 0xffffff, patina: 0xffffff, scrap: 0xffffff, lamp: 0xffffff, iron: 0xffffff, wood: 0xffffff,
    plaster: 0xffffff, brick: 0xffffff, paint: 0xffffff, letter: 0xffffff, ...UNPAINTED,
  },
  sun: { dir: [-9, 15, 10], power: 2.7 },
  shadow: { half: 15, down: 15, up: 15, far: 45, bias: 0.03, radius: 1.4 },
  fill: 1.75, skylight: 0, fog: [24, 190], exposure: 0.98, dustlight: 1, tone: TONE, photo: null,
};

/** Phase 2, Brandenburger Tor: tiefe Sonne, leichter Dunst, Sandstein */
export const EVENING: Look = {
  finished: true, place: 'platz',
  colors: {
    sky: 0x6684a6, haze: 0xe0ccb1, glow: 0xffdcaa, sun: 0xffd2a0, above: 0xb9cbe2, below: 0xa8957c, ground: 0xa39a8c, meadow: 0x6f7358, leaves: 0x68704e,
    tower: 0xb9b0a8, stone: 0xbcb2a1, fresh: 0xd0c0a4, dust: 0xf0dcbd, copper: 0x403a35, patina: 0x86b3a5, scrap: 0x85766a, lamp: 0xffe2b4, iron: 0x2b302e, wood: 0x6f5c49,
    plaster: 0xd8cdb6, brick: 0x86594b, paint: 0x2f4a3d, letter: 0xe6dcc4, ...UNPAINTED,
  },
  sun: { dir: [-25, 13.5, 21], power: 4.4 },
  shadow: { half: 15, down: 7, up: 11, far: 70, bias: 0.012, radius: 1.6 },
  fill: 0.35, skylight: 0.75, fog: [40, 420], exposure: 0.92, dustlight: 1.35,
  tone: { stuetze: 1, mauer: 0.97, dach: 0.98, schild: 1, moebel: 0.6, figur: 1 }, photo: null,
};

/** Kassenhaus: klarer Vormittag im Park, Putz ueber Ziegeln, noch ohne Aufnahmen. Zu sehen unter `?probe=alt-kassenhaus`. */
export const MORNING: Look = {
  finished: true, place: 'park',
  colors: {
    sky: 0x5c8fc0, haze: 0xd6e0e1, glow: 0xfff1d2, sun: 0xffeed4, above: 0xb7d0ea, below: 0x99a083, ground: 0xbdae93, meadow: 0x6b8542, leaves: 0x728f49,
    tower: 0xb3bfc6, stone: 0xc3bdae, fresh: 0xc9bfae, dust: 0xe7d8c5, copper: 0x403a35, patina: 0x7dab9c, scrap: 0x85766a, lamp: 0x6d6a60, iron: 0x24322b, wood: 0x7d6249,
    plaster: 0xe2dac3, brick: 0x8d5b4a, paint: 0x2c4a3d, letter: 0xeae1c9, ...UNPAINTED,
  },
  sun: { dir: [-15, 14, 18], power: 4.1 },
  shadow: { half: 15, down: 9, up: 11, far: 62, bias: 0.012, radius: 1.5 },
  fill: 0.75, skylight: 1.25, fog: [45, 330], exposure: 0.9, dustlight: 1.3,
  tone: { stuetze: 1, mauer: 1, dach: 1, schild: 1, moebel: 0.95, figur: 1 }, photo: null,
};

/** Tor mit fotografierten Oberflaechen, freigegeben am 25.12.2026 */
export const EVENING_PHOTO: Look = {
  ...EVENING,
  colors: { ...EVENING.colors, haze: 0xdcc3a2, sun: 0xffd2a0, stone: 0xb7ad9b, fresh: 0xb3a792, meadow: 0x5a6638, leaves: 0x5a6636 },
  sun: { dir: EVENING.sun.dir, power: 5.4 },
  fill: 0.1, skylight: 0.62, exposure: 0.88, photo: { sky: 'abend', gain: [0.6, 0.48, 0.37] },
};

/** Kassenhaus mit fotografierten Oberflaechen, freigegeben am 25.12.2026 */
export const MORNING_PHOTO: Look = {
  ...MORNING,
  colors: { ...MORNING.colors, haze: 0xb9c6d6, sun: 0xfff0dc, ground: 0xa39680, meadow: 0x5f7338, leaves: 0x50662f, brick: 0x96583f },
  sun: { dir: [-12.6, 21, 14.2], power: 4.6 },
  shadow: { ...MORNING.shadow, far: 64 },
  fill: 0.15, skylight: 1.1, photo: { sky: 'vormittag', gain: [1.35, 1.3, 1.2] },
};

/** Kristallpalast an einem klaren Maivormittag im Hyde Park, noch nicht freigegeben: zu sehen unter `?probe=kristall` */
export const MAYDAY: Look = {
  ...MORNING_PHOTO, place: 'hyde',
  colors: {
    ...MORNING_PHOTO.colors, haze: 0xbccbdb, dust: 0xe6e2da, stone: 0xb9b4a6, fresh: 0x8c867c, wood: 0x8b7358, iron: 0x26364a, tower: 0xb3bfc6, below: 0xa39a8e, paint: 0xe9e6da,
    weiss: 0xe9e6da, blau: 0x4d7ba8, gelb: 0xd9c766, rot: 0x9c2f3f, blei: 0x7d858b, kristall: 0xe6d3d6, wasser: 0x7fa3a4,
  },
  sun: { dir: [-13, 19, 15], power: 4.6 },
  shadow: { half: 21, down: 16, up: 27, far: 62, bias: 0.012, radius: 1.5 },
  fog: [90, 620],
};

/** Weitere Sicht und Schatten fuer sehr hohe und sehr lange Bauwerke, sonst dasselbe Aussehen */
export const wide = (look: Look): Look => ({ ...look, fog: [60, 440], shadow: { ...look.shadow, half: 21, down: 16, up: 27, far: 62 } });

/** Ein neues Aussehen kommt erst nach der Freigabe hier hinein. Bis dahin zeigt es nur eine Vorschau in `src/probe.ts`. */
export const LOOKS: Record<BuildingId, Look> = { kassenhaus: MORNING_PHOTO, brandenburger_tor: EVENING_PHOTO, leuchtturm: GREY, kristallpalast: GREY };

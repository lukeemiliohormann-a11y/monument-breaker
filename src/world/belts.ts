import balance from '../data/balance.json';
import type { Vec3 } from '../sim/part';

/** Ein Band laeuft von der Rutsche am Boden unter dem Bauwerk hindurch zur anderen Seite, je Stufe ein Stueck weiter */
export interface Belt { chute: Vec3; dir: readonly [number, number]; from: number; to: number;
  /** So weit neben der Strecke nimmt es Schutt auf */
  reach: number }

export const beltOf = (chute: Vec3, level: number): Belt => {
  const [x, , z] = chute, along = z !== 0;
  return { chute, dir: along ? [0, -Math.sign(z)] : [-Math.sign(x), 0], from: balance.belt.gap, to: balance.belt.gap + balance.belt.length * level, reach: balance.belt.reach + balance.belt.reachPerLevel * level };
};
/** Naechster Punkt auf dem Band als Strecke ab der Rutsche */
export const beltSpot = (b: Belt, pos: Vec3) => {
  const s = Math.max(b.from, Math.min(b.to, (pos[0] - b.chute[0]) * b.dir[0] + (pos[2] - b.chute[2]) * b.dir[1]));
  const at: Vec3 = [b.chute[0] + b.dir[0] * s, balance.belt.height, b.chute[2] + b.dir[1] * s];
  return { s, at, off: Math.hypot(pos[0] - at[0], pos[2] - at[2]) };
};

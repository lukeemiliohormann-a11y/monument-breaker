import balance from '../data/balance.json';
import type { PartDef, Vec3 } from '../sim/part';

const M = balance.mound;

/** Raumbedarf von liegendem Schutt je Substanz. Bei grossen Bauwerken steht eine Einheit fuer weniger Stoff. */
export const bulkOf = (parts: readonly PartDef[], substance: number) =>
  M.bulk * Math.min(1, parts.reduce((a, { halfExtents: [x, y, z], fill }) => a + 8 * x * y * z * (fill ?? 1), 0) / substance / M.dense);

/** Umriss eines Haufens als halbes Ellipsoid, so gross wie das, was die Ansicht zeigt */
export function moundOf(amount: number, bulk: number) {
  const foot = Math.max(M.least, Math.sqrt((3 * amount * bulk) / (Math.PI * M.chest)));
  return { foot, high: Math.min(M.chest, Math.max(M.least, foot * 0.5)) };
}

/** Weg des Blicks bis zur Oberflaeche des Haufens, oder unendlich, wenn er vorbeigeht */
export function hitMound(eye: Vec3, dir: Vec3, pos: Vec3, { foot, high }: { foot: number; high: number }) {
  const o = [(eye[0] - pos[0]) / foot, (eye[1] - pos[1]) / high, (eye[2] - pos[2]) / foot], d = [dir[0] / foot, dir[1] / high, dir[2] / foot];
  const a = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1, root = b * b - a * c;
  if (root < 0) return Infinity;
  const near = (-b - Math.sqrt(root)) / a, t = near > 0 ? near : (-b + Math.sqrt(root)) / a;
  return t > 0 ? t : Infinity;
}

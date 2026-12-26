import type { Vec3 } from '../sim/part';

/** Ringstrecke um das Bauwerk: ein Rechteck oder eine Ellipse. Gezaehlt wird in Metern ab der Mitte der Suedseite nach Osten. */
export class Track {
  readonly length: number;
  private sums: number[] = [];

  constructor(private readonly shape: { x: number; z: number; round?: boolean }) {
    const { x, z, round } = shape;
    if (round) {
      const n = 720, at = (i: number) => [x * Math.sin((i / n) * 2 * Math.PI), z * Math.cos((i / n) * 2 * Math.PI)];
      this.sums.push(0);
      for (let i = 1; i <= n; i++) this.sums.push(this.sums[i - 1] + Math.hypot(at(i)[0] - at(i - 1)[0], at(i)[1] - at(i - 1)[1]));
    }
    this.length = round ? this.sums.at(-1)! : 4 * (x + z);
  }

  private wrap(s: number) { return ((s % this.length) + this.length) % this.length; }

  /** Punkt und Fahrtrichtung zu einer Strecke */
  spot(s: number): { pos: Vec3; yaw: number } {
    const { x, z, round } = this.shape, u = this.wrap(s);
    if (round) {
      let lo = 0, hi = this.sums.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.sums[m] <= u) lo = m; else hi = m; }
      const t = ((lo + (u - this.sums[lo]) / (this.sums[hi] - this.sums[lo])) / (this.sums.length - 1)) * 2 * Math.PI;
      return { pos: [x * Math.sin(t), 0, z * Math.cos(t)], yaw: Math.atan2(x * Math.cos(t), -z * Math.sin(t)) };
    }
    if (u < x) return { pos: [u, 0, z], yaw: Math.PI / 2 };
    if (u < x + 2 * z) return { pos: [x, 0, z - (u - x)], yaw: Math.PI };
    if (u < 3 * x + 2 * z) return { pos: [x - (u - x - 2 * z), 0, -z], yaw: -Math.PI / 2 };
    if (u < 3 * x + 4 * z) return { pos: [-x, 0, -z + (u - 3 * x - 2 * z)], yaw: 0 };
    return { pos: [-x + (u - 3 * x - 4 * z), 0, z], yaw: Math.PI / 2 };
  }

  /** Die Stelle auf dem Ring, die einem Punkt am naechsten liegt. Auf der Ellipse zaehlt die Richtung von der Mitte aus. */
  stop(p: Vec3) {
    const { x, z, round } = this.shape;
    if (round) {
      const n = this.sums.length - 1, t = (((Math.atan2(p[0] / x, p[2] / z) / (2 * Math.PI)) % 1) + 1) % 1 * n, i = Math.min(n - 1, Math.floor(t));
      return this.sums[i] + (this.sums[i + 1] - this.sums[i]) * (t - i);
    }
    const a = Math.max(-x, Math.min(x, p[0])), b = Math.max(-z, Math.min(z, p[2]));
    const sides = [
      { d: Math.abs(p[2] - z), s: a }, { d: Math.abs(p[0] - x), s: x + z - b },
      { d: Math.abs(p[2] + z), s: 2 * x + 2 * z - a }, { d: Math.abs(p[0] + x), s: 3 * x + 3 * z + b },
    ];
    return sides.reduce((m, o) => (o.d < m.d ? o : m)).s;
  }

  /** Kuerzester Weg mit Vorzeichen */
  way(from: number, to: number) { const n = this.length, d = (((to - from) % n) + n) % n; return d > n / 2 ? d - n : d; }
}

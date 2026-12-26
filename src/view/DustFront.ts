import type { Vec3 } from '../sim/part';

export interface FrontPuff { x: number; y: number; z: number; size: number; alpha: number;
  /** 0 voll, 1 vom Rand her ganz zerfressen */
  erode: number; rot: number; shade: number }

interface Seed { ex: number; ez: number; dx: number; dz: number; lag: number; lift: number; size: number; rot: number; late: number; shade: number; up: boolean }
interface Cloud { x: number; z: number; hx: number; hz: number; strength: number; age: number; seeds: Seed[] }

/** Wie lange die Front ausrollt und wann sie sich legt, in Sekunden */
const ROLL = 2.5, THICK = 3, THIN = 1.9;
const LIFE = 14;

/**
 * Staubwand eines Einsturzes. Die Front folgt einer festen Kurve statt einzelner Teilchen, deshalb weiss das Spiel an jedem
 * Ort, wie dicht es dort gerade staubt: Danach richten sich Sicht, Licht und Ton.
 */
export class DustFront {
  static readonly MAX = 240;
  private clouds: Cloud[] = [];

  raise(pos: Vec3, half: readonly [number, number], strength: number) {
    const [hx, hz] = half, seeds: Seed[] = [], n = Math.round(24 + 92 * strength), around = 2 * Math.PI, wide = hx > 6;
    for (let i = 0; i < n; i++) {
      const up = i % 5 === 0, a = (i / n) * around * (up ? 7 : 1) + Math.random() * 0.12, dx = Math.sin(a), dz = Math.cos(a);
      // Austritt am Rand der Grundflaeche, die Saeulen aus der Mitte steigen auf
      const k = up ? Math.random() * 0.8 : 1 / Math.max(Math.abs(dx) / hx, Math.abs(dz) / hz, 1 / Math.hypot(hx, hz));
      seeds.push({
        ex: up ? (Math.random() - 0.5) * 1.6 * hx : dx * k, ez: up ? (Math.random() - 0.5) * 1.2 * hz : dz * k, dx, dz, up,
        lag: up ? 0.05 + Math.random() * 0.2 : i % 2 ? 0.9 + Math.random() * 0.12 : 0.35 + Math.random() * 0.5,
        lift: up ? (wide ? 13 : 6) * (0.4 + Math.random() * 0.8) : 0.15 + Math.random() * 0.35, size: (wide ? 1 : 0.55) * (0.8 + Math.random() * 0.45),
        rot: Math.random() * around, late: Math.random() * (up ? 0.7 : 0.25), shade: 0.9 + Math.random() * 0.2,
      });
    }
    this.clouds.push({ x: pos[0], z: pos[2], hx, hz, strength, age: 0, seeds });
    while (this.clouds.length > 1 && this.clouds.reduce((s, c) => s + c.seeds.length, 0) > DustFront.MAX) this.clouds.shift();
  }

  update(dt: number) {
    for (const c of this.clouds) c.age += dt;
    this.clouds = this.clouds.filter((c) => c.age < LIFE);
  }

  /** Wie weit die Front gerollt ist, vom Rand der Grundflaeche aus */
  private reach(c: Cloud, age = c.age) { return 40 * c.strength ** 1.3 * (1 - Math.exp(-Math.max(0, age) / ROLL)); }
  private thickness(c: Cloud, age = c.age) { return Math.min(1, Math.max(0, age) / 0.25) * Math.exp(-Math.max(0, age - THICK) / THIN) * Math.max(0, Math.min(1, (LIFE - age) / 3)); }

  /** Dichte an einem Ort: 0 klare Luft, 1 kaum noch Sicht */
  at(x: number, y: number, z: number) {
    let clear = 1;
    for (const c of this.clouds) {
      const d = Math.hypot(Math.max(0, Math.abs(x - c.x) - c.hx), Math.max(0, Math.abs(z - c.z) - c.hz)), r = this.reach(c);
      const inside = Math.max(0, Math.min(1, (r - d) / (1 + r * 0.22)));
      clear *= 1 - Math.min(1, c.strength * 1.1) * this.thickness(c) * inside * inside * (3 - 2 * inside) * Math.exp(-Math.max(0, y - 2) / 6);
    }
    return clear > 0.999 ? 0 : 1 - clear;
  }

  puffs(): FrontPuff[] {
    const list: FrontPuff[] = [];
    for (const c of this.clouds) for (const s of c.seeds) {
      const age = c.age - s.late;
      if (age <= 0) continue;
      const r = this.reach(c, age), t = age / LIFE, grown = 1 - Math.exp(-age / 1.7), span = Math.sqrt(c.strength);
      const size = (2.4 + (s.up ? 9.5 : 8.5) * grown) * s.size * span + age * 0.25, erode = Math.max(0, Math.min(1, (age - 1.6) / 9.5));
      if (erode >= 1) continue;
      list.push({
        x: c.x + s.ex + s.dx * r * s.lag, z: c.z + s.ez + s.dz * r * s.lag,
        // Unten waelzt sich die Wand, die Mitte steigt auf und sinkt langsam zurueck
        y: s.up ? size * 0.3 + s.lift * (1 - Math.exp(-age / 1.1)) * Math.exp(-age / 9) : size * s.lift + 0.25 * Math.sin(age * 2 + s.rot),
        size, erode, alpha: Math.min(1, age * 7) * (1 - t) * Math.min(1, 0.55 + 0.5 * c.strength), rot: s.rot + age * (s.dx > 0 ? 0.16 : -0.16), shade: s.shade,
      });
    }
    return list;
  }
}

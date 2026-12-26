import { describe, expect, it } from 'vitest';
import * as synth from '../../src/view/synth';

const RATE = 44100;
const peakAt = (w: Float32Array) => w.reduce((best, v, i) => (Math.abs(v) > Math.abs(w[best]) ? i : best), 0) / RATE;

describe('Klaenge', () => {
  it.each([['Stein', synth.stoneHit], ['Holz', synth.woodHit]] as const)('%s hat mindestens 6 verschiedene Varianten, die sofort knallen', (_, make) => {
    const waves = Array.from({ length: 7 }, (_, i) => make(RATE, i));
    const prints = new Set(waves.map((w) => Array.from(w.slice(0, 2000)).map((v) => v.toFixed(2)).join()));
    expect(prints.size).toBeGreaterThanOrEqual(6);
    for (const w of waves) expect(peakAt(w)).toBeLessThan(0.02);
  });
  it('kein Klang uebersteuert oder enthaelt ungueltige Werte', () => {
    const all = [synth.stoneHit(RATE, 1), synth.woodHit(RATE, 1), synth.spoonTing(RATE, 0), synth.snap(RATE, 0), synth.creak(RATE, 0, 0.7), synth.breakStone(RATE, 0),
      synth.boom(RATE, 0), synth.thud(RATE, 0), synth.chime(RATE), synth.coin(RATE), synth.step(RATE, 0), synth.wind(RATE), synth.space(RATE),
      synth.ladleClang(RATE, 0), synth.hammerBlow(RATE, 0), synth.sledgeBlow(RATE, 0), synth.chalk(RATE, 0),
      synth.rumble(RATE, 0), synth.gust(RATE), synth.patter(RATE, 0), synth.bronze(RATE, 0), synth.birds(RATE), synth.city(RATE), synth.groan(RATE, 0),
      ...[0, 1, 2, 3].map((v) => synth.blast(RATE, v)), synth.launch(RATE, 0), synth.stick(RATE, 0), synth.beep(RATE), synth.drill(RATE, 0), synth.vacuum(RATE), synth.motor(RATE), synth.conveyor(RATE), synth.diesel(RATE)];
    for (const w of all) {
      let max = 0;
      for (const v of w) max = Math.max(max, Math.abs(v));
      expect(max).toBeGreaterThan(0.1);
      expect(max).toBeLessThanOrEqual(1);
    }
  });
  it('der Einsturz hat sein Gewicht im Bass', () => {
    const energy = (w: Float32Array, f: number) => {
      let c = 0, s = 0;
      for (let i = 0; i < RATE / 2; i++) { c += w[i] * Math.cos((2 * Math.PI * f * i) / RATE); s += w[i] * Math.sin((2 * Math.PI * f * i) / RATE); }
      return Math.hypot(c, s);
    };
    const w = synth.boom(RATE, 0);
    expect(energy(w, 32)).toBeGreaterThan(5 * energy(w, 800));
  });
  it('das Poltern nach dem Einsturz traegt lange, die Quadriga klingt nach und nicht wie Stein', () => {
    const loud = (w: Float32Array, from: number, to: number) => Math.sqrt(w.slice(from * RATE, to * RATE).reduce((a, v) => a + v * v, 0) / ((to - from) * RATE));
    const rumble = synth.rumble(RATE, 0), bronze = synth.bronze(RATE, 0), stone = synth.stoneHit(RATE, 0);
    expect(loud(rumble, 2, 3)).toBeGreaterThan(0.25 * loud(rumble, 0, 1));
    expect(loud(rumble, 6, 6.5)).toBeLessThan(0.1 * loud(rumble, 0, 1));
    expect(loud(bronze, 0.5, 0.8) / loud(bronze, 0, 0.1)).toBeGreaterThan(0.08);
    expect(loud(stone, 0.3, 0.4) / loud(stone, 0, 0.1)).toBeLessThan(0.05);
  });
  it('das kippende Dach aechzt immer lauter und bleibt tief', () => {
    const w = synth.groan(RATE, 0), rms = (a: number, b: number) => Math.sqrt(w.slice(a * RATE, b * RATE).reduce((s, v) => s + v * v, 0) / ((b - a) * RATE));
    expect(rms(2.4, 3.4)).toBeGreaterThan(1.8 * rms(0.2, 1.2));
    let turns = 0;
    for (let i = 1; i < w.length; i++) if (w[i] * w[i - 1] < 0) turns++;
    expect(turns / 2 / (w.length / RATE)).toBeLessThan(500);
  });
  it('die Maschinen laufen ohne Knacken in der Schleife', () => {
    for (const w of [synth.vacuum(RATE), synth.motor(RATE), synth.conveyor(RATE), synth.diesel(RATE)]) {
      let step = 0;
      for (let i = 1; i < w.length; i++) step = Math.max(step, Math.abs(w[i] - w[i - 1]));
      expect(Math.abs(w[0] - w[w.length - 1])).toBeLessThanOrEqual(step);
    }
  });
  it('Voegel und Stadt laufen ohne Knacken in der Schleife', () => {
    for (const w of [synth.birds(RATE), synth.city(RATE)]) {
      let step = 0;
      for (let i = 1; i < w.length; i++) step = Math.max(step, Math.abs(w[i] - w[i - 1]));
      expect(Math.abs(w[0] - w[w.length - 1])).toBeLessThanOrEqual(step);
      expect(w.length / RATE).toBeGreaterThan(8);
    }
  });
});

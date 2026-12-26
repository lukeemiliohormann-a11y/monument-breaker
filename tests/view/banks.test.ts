import { describe, expect, it } from 'vitest';
import { BASE, FALL, GEAR, HALL, PARK, PLAZA, RATE } from '../../src/view/banks';
import { leaves } from '../../src/view/synth';

describe('Klangbaenke', () => {
  it('haben mindestens sechs Varianten fuer Stein, Holz, Eisen und Glas, die sich hoerbar unterscheiden', () => {
    for (const name of ['stein', 'holz', 'iron', 'glass', 'shatter']) {
      const [, count, make] = [...BASE, ...HALL].find(([n]) => n === name)!;
      expect(count).toBeGreaterThanOrEqual(6);
      const waves = Array.from({ length: count }, (_, i) => make(RATE, i));
      for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
        let gap = 0, loud = 0;
        for (let i = 0; i < 4800; i++) { gap += (waves[a][i] - waves[b][i]) ** 2; loud += waves[a][i] ** 2; }
        expect(gap / loud, `${name} ${a} und ${b}`).toBeGreaterThan(0.1);
      }
    }
  });
  it('nennen jeden Klang nur einmal und liefern gueltige Wellen', () => {
    const all = [...BASE, ...GEAR, ...FALL, ...PLAZA, ...PARK, ...HALL], names = all.map(([n]) => n);
    expect(new Set(names).size).toBe(names.length);
    for (const [name, , make] of all) {
      const wave = make(8000, 0);
      expect(wave.length, name).toBeGreaterThan(80);
      expect(wave.every((v) => Number.isFinite(v)), name).toBe(true);
    }
  });
  it('das Laub rauscht als Schleife ohne Knacken am Uebergang', () => {
    const w = leaves(8000);
    let step = 0;
    for (let i = 1; i < w.length; i++) step = Math.max(step, Math.abs(w[i] - w[i - 1]));
    expect(Math.abs(w[0] - w[w.length - 1])).toBeLessThanOrEqual(step);
  });
  it('Gebaelk und Bretter klingen in jeder Variante anders', () => {
    for (const name of ['timber', 'planks']) {
      const [, count, make] = PARK.find(([n]) => n === name)!;
      expect(count).toBeGreaterThanOrEqual(2);
      expect(Array.from(make(8000, 0))).not.toEqual(Array.from(make(8000, 1)));
    }
  });
});

import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boulder } from '../../src/view/boulder';
import { EVENING_PHOTO, LOOKS, MORNING_PHOTO } from '../../src/view/looks';
import { NEEDS } from '../../src/view/photos';
import info from '../../src/view/photo/photos.json';

const folder = 'src/view/photo', has = (f: string) => existsSync(`${folder}/${f}`);

describe('Aufnahmen', () => {
  it('jede gebrauchte Aufnahme liegt bei, Flaechen samt Relief', () => {
    for (const n of [...NEEDS.platz, ...NEEDS.park]) {
      expect(has(`${n}.webp`), n).toBe(true);
      if (n in info) expect(has(`${n}-relief.jpg`), `${n}-relief`).toBe(true);
    }
    for (const l of [EVENING_PHOTO, MORNING_PHOTO]) expect(has(`${l.photo!.sky}.webp`)).toBe(true);
  });

  it('zusammen bleiben sie unter 15 MB', () => {
    expect(readdirSync(folder).reduce((s, f) => s + statSync(`${folder}/${f}`).size, 0)).toBeLessThan(15_000_000);
  });

  it('seit der Freigabe zeigt das normale Spiel beide Bauwerke mit Aufnahmen', () => {
    expect(LOOKS.kassenhaus.photo).not.toBeNull();
    expect(LOOKS.brandenburger_tor.photo).not.toBeNull();
  });
  it('was noch nicht freigegeben ist, bleibt grau', () => {
    expect(LOOKS.leuchtturm).toMatchObject({ finished: false, photo: null });
    expect(LOOKS.kristallpalast).toMatchObject({ finished: false, photo: null });
  });
});

describe('Bruchstein', () => {
  it('ist geschlossen, etwa einen Meter gross und billig', () => {
    const p = boulder().getAttribute('position'), n = p.count / 3;
    expect(n).toBeGreaterThan(24);
    expect(n).toBeLessThanOrEqual(48);
    let volume = 0;
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    // Zeigten Flaechen nach innen, waere das Volumen kleiner oder negativ
    expect(volume).toBeGreaterThan(0.4);
    expect(volume).toBeLessThan(1.2);
  });
});

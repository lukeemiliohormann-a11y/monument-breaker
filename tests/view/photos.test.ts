import * as THREE from 'three';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boulder, splinter } from '../../src/view/boulder';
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

  it('seit der Freigabe zeigt das normale Spiel drei Bauwerke mit Aufnahmen', () => {
    expect(LOOKS.kassenhaus.photo).not.toBeNull();
    expect(LOOKS.brandenburger_tor.photo).not.toBeNull();
    expect(LOOKS.kristallpalast.photo).not.toBeNull();
  });
  it('was noch nicht freigegeben ist, bleibt grau', () => {
    expect(LOOKS.leuchtturm).toMatchObject({ finished: false, photo: null });
    expect(LOOKS.kolosseum).toMatchObject({ finished: false, photo: null });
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

describe('Bruchstueck von Eisen, Latten und Glas', () => {
  it('ist eine kantige Leiste mit schraegen Enden, geschlossen und aus zwoelf Dreiecken', () => {
    const geo = splinter(), p = geo.getAttribute('position'), n = geo.getAttribute('normal');
    expect(p.count / 3).toBe(12);
    let volume = 0;
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k)), face = b.clone().sub(a).cross(c.clone().sub(a));
      volume += a.dot(b.clone().cross(c)) / 6;
      expect(face.normalize().dot(new THREE.Vector3().fromBufferAttribute(n, i))).toBeGreaterThan(0.99);
    }
    expect(volume).toBeGreaterThan(0.6);
    expect(volume).toBeLessThan(1);
    geo.computeBoundingBox();
    // Die Enden sind schraeg abgerissen, die Oberseite bleibt eben
    const xs = Array.from({ length: p.count }, (_, i) => p.getX(i)).filter((x) => x > 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.08);
    expect(new Set(Array.from({ length: p.count }, (_, i) => p.getY(i).toFixed(3))).size).toBe(2);
  });
});

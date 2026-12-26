import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILDING_IDS, type BuildingId } from '../../src/sim/Economy';
import { EVENING, EVENING_PHOTO, GREY, LOOKS, MAYDAY, MORNING, MORNING_PHOTO, type Look } from '../../src/view/looks';
import { noiseVolume } from '../../src/view/stoneNoise';
import { ORANGE } from '../../src/view/palette';

const colors = (look: Look) => Object.entries(look.colors).map(([name, hex]) => ({ name, hsl: new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace) }));

/** Sehr helle Farben wirken trotz hoher HSL-Saettigung blass, deshalb zaehlt die Buntheit */
const chroma = ({ s, l }: { s: number; l: number }) => s * (1 - Math.abs(2 * l - 1));

describe('Aussehen', () => {
  it('freigegeben sind das Kassenhaus am Morgen, das Tor am Abend und der Kristallpalast im Mai, alles andere bleibt grau', () => {
    const released: Partial<Record<BuildingId, Look>> = { kassenhaus: MORNING_PHOTO, brandenburger_tor: EVENING_PHOTO, kristallpalast: MAYDAY };
    for (const id of BUILDING_IDS) expect(LOOKS[id]).toBe(released[id] ?? GREY);
    for (const { name, hsl } of colors(GREY)) expect(chroma(hsl), name).toBeLessThan(0.06);
  });

  it.each([['Abendlicht', EVENING], ['Morgenlicht', MORNING], ['Abendlicht mit Aufnahmen', EVENING_PHOTO], ['Morgenlicht mit Aufnahmen', MORNING_PHOTO], ['Kristallpalast im Mai', MAYDAY]])('im %s bleibt Orange allein das Zeichen fuer Schwachstellen und Verkaufspunkte', (_, look) => {
    const signal = new THREE.Color(ORANGE).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    for (const { name, hsl } of colors(look)) {
      const hue = Math.abs(((hsl.h - signal.h + 1.5) % 1) - 0.5) * 360;
      // Blasse Toene duerfen warm sein, kraeftige nicht
      expect(hue > 25 || chroma(hsl) < 0.45, `${name}: Farbton ${hue.toFixed(0)} Grad neben Orange, Buntheit ${chroma(hsl).toFixed(2)}`).toBe(true);
    }
  });

  it('morgens steht die Sonne hoeher als abends und scheint auf die Schalterseite', () => {
    const height = ({ sun: { dir: [x, y, z] } }: Look) => Math.atan2(y, Math.hypot(x, z));
    expect(height(MORNING)).toBeGreaterThan(height(EVENING));
    expect(MORNING.sun.dir[2]).toBeGreaterThan(0);
    expect(MORNING.place).toBe('park');
  });

  it('die Sonne steht abends tief, aber hoch genug fuer saubere Schatten', () => {
    const [x, y, z] = EVENING.sun.dir, height = (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI;
    expect(height).toBeGreaterThanOrEqual(18);
    expect(height).toBeLessThanOrEqual(26);
  });
});

describe('Steinrauschen', () => {
  const size = 32, data = noiseVolume(size), at = (x: number, y: number, z: number, c: number) => data[(((z + size) % size) * size * size + ((y + size) % size) * size + ((x + size) % size)) * 4 + c] / 127.5 - 1;

  it('ist bei jedem Aufruf gleich und nutzt den Wertebereich', () => {
    expect(noiseVolume(size)).toEqual(data);
    let sum = 0, low = 1, high = -1;
    for (let i = 3; i < data.length; i += 4) { const v = data[i] / 127.5 - 1; sum += v; low = Math.min(low, v); high = Math.max(high, v); }
    expect(Math.abs(sum / (data.length / 4))).toBeLessThan(0.1);
    expect(low).toBeLessThan(-0.7);
    expect(high).toBeGreaterThan(0.7);
  });

  it('laesst sich ohne Naht kacheln', () => {
    let inside = 0, across = 0;
    for (let y = 0; y < size; y++) for (let z = 0; z < size; z++) {
      inside = Math.max(inside, Math.abs(at(15, y, z, 3) - at(16, y, z, 3)));
      across = Math.max(across, Math.abs(at(size - 1, y, z, 3) - at(0, y, z, 3)));
    }
    expect(across).toBeLessThan(inside * 1.8);
  });
});

import { describe, expect, it } from 'vitest';
import { crop, Pace } from '../../src/view/Pace';

/** Spielt `seconds` lang Bilder der Dauer `ms(scale)` ab und merkt sich jede Aenderung */
function play(pace: Pace, seconds: number, ms: (scale: number, i: number) => number, cpu = 4) {
  const changes: number[] = [];
  for (let t = 0, i = 0; t < seconds * 1000; i++) {
    const d = ms(pace.scale, i), before = pace.scale;
    pace.tick(d, cpu);
    if (pace.scale !== before) changes.push(pace.scale);
    t += d;
  }
  return changes;
}

describe('Automatische Aufloesung', () => {
  it('bleibt voll scharf, solange die Bilder rechtzeitig kommen, auch bei einzelnen Rucklern', () => {
    const pace = new Pace();
    expect(play(pace, 60, (_, i) => (i % 40 === 0 ? 33.4 : 16.7))).toEqual([]);
    expect(pace.scale).toBe(1);
  });
  it('senkt bei Ueberlast binnen zwei Sekunden und nie unter zwei Drittel', () => {
    const pace = new Pace();
    expect(play(pace, 2, () => 33.4).length).toBeGreaterThan(0);
    play(pace, 20, () => 50);
    expect(pace.scale).toBeGreaterThanOrEqual(0.65);
    expect(pace.scale).toBeLessThan(0.75);
  });
  it('kehrt nach der Last zur vollen Schaerfe zurueck', () => {
    const pace = new Pace();
    play(pace, 6, () => 33.4);
    play(pace, 90, () => 16.7);
    expect(pace.scale).toBe(1);
  });
  it('pendelt nicht, wenn erst eine kleinere Stufe reicht', () => {
    const pace = new Pace();
    const changes = play(pace, 300, (scale) => (scale > 0.8 ? 33.4 : 16.7));
    expect(changes.length).toBeLessThan(16);
    expect(play(pace, 60, (scale) => (scale > 0.8 ? 33.4 : 16.7)).length).toBeLessThanOrEqual(4);
  });
  it('laesst die Aufloesung in Ruhe, wenn der Prozessor bremst oder der Tab verdeckt war', () => {
    const slow = new Pace();
    expect(play(slow, 10, () => 33.4, 28)).toEqual([]);
    const hidden = new Pace();
    expect(play(hidden, 30, () => 1000)).toEqual([]);
  });
  it('faengt Ueberlast nach wenigen spaeten Bildern ab', () => {
    const pace = new Pace();
    let late = 0;
    play(pace, 7, (scale, i) => { const slow = scale > 0.8 && i % 5 === 0; if (slow) late++; return slow ? 33.4 : 16.7; });
    expect(pace.scale).toBeLessThan(0.8);
    expect(late).toBeLessThanOrEqual(10);
  });
  it('findet sich nicht mit dauerndem leichten Stocken ab', () => {
    const pace = new Pace();
    play(pace, 3, (scale, i) => (scale > 0.9 && i % 10 === 0 ? 33.4 : 16.7));
    expect(pace.scale).toBeLessThan(0.9);
  });
  it('haelt kurze Rechenspitzen nicht fuer eine langsame Grafik', () => {
    // Beim Rammen rechnet der Prozessor einige Bilder lang viel, das jeweils naechste Bild kommt deshalb zu spaet
    const pace = new Pace();
    for (let i = 0; i < 1200; i++) { const at = i % 120; pace.tick(at > 0 && at < 7 ? 33.4 : 16.7, at < 6 ? 26 : 7); }
    expect(pace.scale).toBe(1);
  });
});

describe('Ausschnitt der Leinwand', () => {
  it('ist bei voller Schaerfe die ganze Leinwand, ohne sie zu strecken', () => {
    expect(crop(1920, 1200, 1, 1)).toEqual({ x: 0, y: 0, w: 1920, h: 1200, stretch: '' });
  });
  it('liegt oben links auf ganzen Pixeln und fuellt gestreckt das Fenster, ohne den leeren Rand zu zeigen', () => {
    for (const [w, h, ratio] of [[1920, 1200, 1], [1536, 864, 1.25], [1367, 771, 1.5]]) for (const scale of [0.87, 0.76, 0.67]) {
      const c = crop(w, h, ratio, scale), [sx, sy] = c.stretch.match(/[\d.]+/g)!.map(Number);
      for (const v of [c.w * ratio, c.h * ratio]) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
      expect(c.w / w).toBeCloseTo(scale, 2);
      expect(c.x).toBe(0);
      // WebGL zaehlt von unten, der Browser von oben
      expect(c.y + c.h).toBeCloseTo(Math.floor(h * ratio) / ratio);
      for (const [part, whole, s] of [[c.w, w, sx], [c.h, h, sy]]) { const over = part * ratio - Math.floor(whole * ratio) / s; expect(over).toBeGreaterThan(0.4); expect(over).toBeLessThan(1); }
    }
  });
});

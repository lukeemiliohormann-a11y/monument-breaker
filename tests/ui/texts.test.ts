import { afterEach, describe, expect, it } from 'vitest';
import { radio, setLanguage, t, type TextKey } from '../../src/data/i18n';
import { BUILDING_IDS, ITEM_IDS, MASTERIES } from '../../src/sim/Economy';
import { drawn } from '../../src/ui/icons';
import { ORDER } from '../../src/ui/Workbench';
import { price } from '../../src/ui/format';
import { defaults, readSettings } from '../../src/ui/settings';

afterEach(() => setLanguage('de'));

describe('Texte', () => {
  it('jeder Funkspruch ist in beiden Sprachen da und in acht Sekunden lesbar', () => {
    for (const b of BUILDING_IDS) for (let i = 1; i <= 10; i++) {
      const [de, en] = (['de', 'en'] as const).map((l) => { setLanguage(l); return radio(b, i); });
      expect(de).not.toBe(en);
      for (const line of [de, en]) expect(line.length, line).toBeLessThanOrEqual(90);
    }
  });
  it('Werkzeuge, Knoten und Bauwerke heissen auf Englisch anders', () => {
    for (const id of [...ITEM_IDS.filter((i) => i !== 'hammer'), ...BUILDING_IDS] as TextKey[]) {
      setLanguage('de'); const de = t(id);
      setLanguage('en'); expect(t(id), id).not.toBe(de);
    }
  });
});

describe('Werkbank', () => {
  it('zeigt jeden Kauf genau einmal, mit Namen, Wirkung und Zeichnung', () => {
    expect([...ORDER].sort()).toEqual([...ITEM_IDS].sort());
    for (const id of ITEM_IDS) for (const lang of ['de', 'en'] as const) {
      setLanguage(lang);
      expect(t(id), id).toBeTruthy();
      expect(t(`${id}_fx` as TextKey), id).toBeTruthy();
      expect(drawn(id), id).toMatch(/^M/);
    }
  });
  it('nennt bei jeder Meisterschaft beide Eigenschaften', () => {
    for (const id of MASTERIES.filter((i) => i !== 'saugkraft' && i !== 'radlader')) for (const k of ['t1', 't2']) expect(t(`${id}_${k}` as TextKey).length, id).toBeGreaterThan(5);
  });
});

describe('Preise', () => {
  it('stehen bis zur Milliarde aus, darueber kurz und immer aufgerundet', () => {
    expect(price(12)).toBe('12 €');
    expect(price(999_999_999)).toBe('999.999.999 €');
    expect(price(3_649_536_000)).toBe('3,65 Mrd. €');
    expect(price(6_019_650_000.000001)).toBe('6,02 Mrd. €');
    expect(price(2e9)).toBe('2,00 Mrd. €');
    expect(price(4.001e12)).toBe('4,01 Bio. €');
    setLanguage('en');
    expect(price(3_649_536_000)).toBe('3.65 bn €');
  });
});

describe('Einstellungen', () => {
  it('uebernimmt gueltige Werte und ersetzt Unsinn durch den Standard', () => {
    expect(readSettings(null)).toEqual(defaults());
    expect(readSettings('{kaputt')).toEqual(defaults());
    expect(readSettings(JSON.stringify({ shake: false, volume: 9, sensitivity: 'x', lang: 'fr', slowmo: 0 }))).toEqual({ ...defaults(), shake: false, volume: 1 });
    expect(readSettings(JSON.stringify({ ...defaults(), lang: 'en', sensitivity: 1.5 }))).toEqual({ ...defaults(), lang: 'en', sensitivity: 1.5 });
  });
  it('wer weniger Bewegung wuenscht, startet ohne Ruck und Blitze', () => {
    expect(defaults(true)).toMatchObject({ shake: false, flashes: false });
  });
});

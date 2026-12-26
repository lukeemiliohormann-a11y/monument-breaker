import type { Lang } from '../data/i18n';

export interface Settings { shake: boolean; slowmo: boolean; flashes: boolean; volume: number; sensitivity: number; lang: Lang }

const KEY = 'monument-breaker.settings';
export const RANGE = { volume: [0, 1], sensitivity: [0.2, 3] } as const;

export const defaults = (calm = false, lang: Lang = 'de'): Settings => ({ shake: !calm, slowmo: true, flashes: !calm, volume: 0.8, sensitivity: 1, lang });

/** Uebernimmt nur gueltige Werte, der Rest bleibt Standard */
export function readSettings(text: string | null, base = defaults()): Settings {
  const s = { ...base };
  try {
    const raw = JSON.parse(text ?? '{}') as Partial<Record<keyof Settings, unknown>>;
    for (const k of ['shake', 'slowmo', 'flashes'] as const) if (typeof raw[k] === 'boolean') s[k] = raw[k];
    for (const k of ['volume', 'sensitivity'] as const) {
      const v = raw[k];
      if (typeof v === 'number' && Number.isFinite(v)) s[k] = Math.max(RANGE[k][0], Math.min(RANGE[k][1], v));
    }
    if (raw.lang === 'de' || raw.lang === 'en') s.lang = raw.lang;
  } catch { /* Standardwerte genuegen */ }
  return s;
}

export function loadSettings() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base = defaults(calm, navigator.language.startsWith('de') ? 'de' : 'en');
  try { return readSettings(localStorage.getItem(KEY), base); } catch { return base; }
}
export function storeSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* privater Modus */ } }

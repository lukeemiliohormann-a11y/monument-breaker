import { locale } from '../data/i18n';

const make = (digits: number) => (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
const whole = make(0), tenth = make(1);

export const money = (v: number) => `${whole(v)} €`;
/** Preise aufgerundet, damit ein angezeigter Betrag immer reicht */
export const price = (v: number) => money(Math.ceil(v - 1e-9));
export const rate = (v: number) => (v >= 100 ? whole(v) : tenth(v));
export const duration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} min`;
export const percent = (v: number) => `${tenth(v * 100)} %`;
export const wait = (s: number) => (s < 60 ? `${Math.max(1, Math.ceil(s))} s` : s < 3600 ? `${Math.ceil(s / 60)} min` : `${tenth(s / 3600)} h`);

import { createRng } from '../sim/rng';

/** Klaenge als reine Rechnung: Abtastrate und Variante hinein, Wellenform heraus. */
export type Wave = Float32Array;

const make = (rate: number, seconds: number) => new Float32Array(Math.ceil(rate * seconds));

function finish(w: Wave, peak: number): Wave {
  let max = 0;
  for (const v of w) max = Math.max(max, Math.abs(v));
  const fade = Math.min(w.length, 400);
  for (let i = 0; i < w.length; i++) w[i] = (w[i] / (max || 1)) * peak * Math.min(1, (w.length - i) / fade);
  return w;
}

/** Abklingender Eigenton */
function mode(w: Wave, rate: number, at: number, freq: number, decay: number, gain: number) {
  const from = Math.floor(at * rate), step = (2 * Math.PI * freq) / rate, k = Math.exp(-1 / (decay * rate));
  let e = gain;
  for (let i = from; i < w.length && e > 1e-5; i++) { w[i] += Math.sin((i - from) * step) * e; e *= k; }
}

/** Rauschstoss zwischen zwei Eckfrequenzen */
function burst(w: Wave, rate: number, rnd: () => number, at: number, decay: number, low: number, high: number, gain: number, attack = 0) {
  const a = 1 - Math.exp((-2 * Math.PI * high) / rate), b = 1 - Math.exp((-2 * Math.PI * low) / rate);
  let l1 = 0, l2 = 0, h = 0;
  const from = Math.floor(at * rate);
  for (let i = from; i < w.length; i++) {
    const t = (i - from) / rate, e = Math.exp(-t / decay) * (attack ? Math.min(1, t / attack) : 1);
    if (e < 1e-4 && t > attack) break;
    l1 += a * (rnd() * 2 - 1 - l1);
    l2 += a * (l1 - l2);
    h += b * (l2 - h);
    w[i] += (l2 - h) * e * gain * 3;
  }
}

export function stoneHit(rate: number, variant: number): Wave {
  const r = createRng(100 + variant), w = make(rate, 0.42), pitch = 0.82 + variant * 0.055 + r() * 0.05;
  burst(w, rate, r, 0, 0.004, 1800, 9000, 1.1);
  burst(w, rate, r, 0.001, 0.03, 500, 3600, 0.9);
  for (const [f, d, g] of [[210, 0.05, 0.75], [640, 0.03, 0.5], [1130, 0.022, 0.42], [1890, 0.016, 0.34], [2740, 0.012, 0.22]]) {
    mode(w, rate, 0, f * pitch * (0.97 + r() * 0.06), d * (0.8 + r() * 0.5), g);
  }
  // Rieseln nach dem Schlag
  for (let i = 0, t = 0.05; i < 7; i++) { t += 0.012 + r() * 0.05; burst(w, rate, r, t, 0.003 + r() * 0.004, 2200, 8000, 0.28 * Math.exp(-t * 6) * (0.4 + r())); }
  return finish(w, 0.9);
}

export function woodHit(rate: number, variant: number): Wave {
  const r = createRng(300 + variant), w = make(rate, 0.36), pitch = 0.8 + variant * 0.07 + r() * 0.05;
  burst(w, rate, r, 0, 0.005, 700, 5000, 0.8);
  for (const [f, d, g] of [[178, 0.07, 1], [392, 0.05, 0.7], [715, 0.032, 0.42], [1240, 0.018, 0.25]]) {
    mode(w, rate, 0, f * pitch * (0.97 + r() * 0.06), d * (0.8 + r() * 0.5), g);
  }
  return finish(w, 0.85);
}

export function spoonTing(rate: number, variant: number): Wave {
  const r = createRng(500 + variant), w = make(rate, 0.6), pitch = 0.95 + variant * 0.018;
  for (const [f, d, g] of [[2310, 0.11, 0.8], [3980, 0.085, 0.6], [6120, 0.05, 0.42], [8870, 0.028, 0.25]]) mode(w, rate, 0, f * pitch * (0.996 + r() * 0.008), d, g);
  burst(w, rate, r, 0, 0.002, 4000, 12000, 0.5);
  return finish(w, 0.8);
}

/** Ein Riss oeffnet sich */
export function snap(rate: number, variant: number): Wave {
  const r = createRng(700 + variant), w = make(rate, 0.7);
  for (let i = 0, t = 0; i < 9; i++) {
    burst(w, rate, r, t, 0.006 + r() * 0.012, 350, 5200, (1 - i / 11) * (0.5 + r() * 0.7));
    mode(w, rate, t, 260 + r() * 900, 0.018, 0.4 * (1 - i / 10));
    t += 0.008 + r() * 0.05;
  }
  mode(w, rate, 0, 92, 0.09, 0.9);
  return finish(w, 0.9);
}

/** Knarren unter Last, wird ueber `seconds` immer dichter und reisst am Ende ab */
export function creak(rate: number, variant: number, seconds: number): Wave {
  const r = createRng(900 + variant), w = make(rate, seconds + 0.25);
  let t = 0;
  while (t < seconds) {
    const k = t / seconds, g = 0.25 + 0.75 * k;
    burst(w, rate, r, t, 0.004 + r() * 0.006, 240, 2400 + 2200 * k, g * (0.4 + r() * 0.8));
    for (const f of [118, 207, 341]) mode(w, rate, t, f * (1 + k * 0.35) * (0.97 + r() * 0.06), 0.03 + r() * 0.03, g * 0.42);
    t += (0.075 - 0.055 * k) * (0.4 + r() * 1.2);
  }
  burst(w, rate, r, seconds, 0.05, 200, 7000, 1.5);
  mode(w, rate, seconds, 74, 0.12, 1.6);
  return finish(w, 0.95);
}

export function breakStone(rate: number, variant: number): Wave {
  const r = createRng(1100 + variant), w = make(rate, 1.5);
  burst(w, rate, r, 0, 0.06, 160, 4200, 1.3);
  mode(w, rate, 0, 68 + variant * 4, 0.14, 1.4);
  mode(w, rate, 0, 131 + variant * 7, 0.08, 0.8);
  for (let i = 0; i < 34; i++) {
    const t = 0.04 + r() ** 1.6 * 1.2, g = Math.exp(-t * 2.6) * (0.3 + r() * 0.7);
    burst(w, rate, r, t, 0.006 + r() * 0.02, 260, 1800 + r() * 4000, g * 0.8);
    mode(w, rate, t, 180 + r() * 1100, 0.02, g * 0.3);
  }
  return finish(w, 0.95);
}

/** Der grosse Aufschlag: Bass, der nach unten zieht, Druckwelle, dann langes Poltern */
export function boom(rate: number, variant: number): Wave {
  const r = createRng(1300 + variant), w = make(rate, 4.2);
  let phase = 0;
  for (let i = 0; i < w.length; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (27 + 62 * Math.exp(-t * 7))) / rate;
    w[i] += Math.tanh(Math.sin(phase) * 2.2) * Math.exp(-t * 1.9) * 1.15;
  }
  burst(w, rate, r, 0, 0.012, 500, 9000, 1.2);
  burst(w, rate, r, 0, 0.5, 25, 420, 2.6);
  burst(w, rate, r, 0.03, 1.1, 60, 1100, 0.75, 0.05);
  for (let i = 0; i < 90; i++) {
    const t = 0.08 + r() ** 1.7 * 3.4, g = Math.exp(-t * 1.25) * (0.2 + r() * 0.8);
    burst(w, rate, r, t, 0.01 + r() * 0.035, 130, 900 + r() * 3200, g * 0.62);
    mode(w, rate, t, 90 + r() * 420, 0.035, g * 0.3);
  }
  return finish(w, 1);
}

export function thud(rate: number, variant: number): Wave {
  const r = createRng(1500 + variant), w = make(rate, 0.32), f = 96 + variant * 13;
  mode(w, rate, 0, f, 0.045, 1);
  mode(w, rate, 0, f * 3.1, 0.022, 0.5);
  burst(w, rate, r, 0, 0.022, 200, 2600, 1);
  return finish(w, 0.85);
}

/** Klimpern eines Steinchens, Tonhoehe kommt von der Abspielrate */
export function chime(rate: number): Wave {
  const r = createRng(1700), w = make(rate, 0.5);
  for (const [f, d, g] of [[660, 0.09, 1], [1782, 0.045, 0.45], [3564, 0.02, 0.22]]) mode(w, rate, 0, f, d, g);
  burst(w, rate, r, 0, 0.003, 1500, 8000, 0.45);
  return finish(w, 0.7);
}

export function coin(rate: number): Wave {
  const w = make(rate, 0.7);
  for (const [t, f] of [[0, 1318], [0.07, 1976]]) for (const [k, d, g] of [[1, 0.13, 1], [2.76, 0.05, 0.35], [5.4, 0.025, 0.18]]) mode(w, rate, t, f * k, d, g);
  return finish(w, 0.7);
}

export function step(rate: number, variant: number): Wave {
  const r = createRng(1900 + variant), w = make(rate, 0.16);
  burst(w, rate, r, 0, 0.018, 180, 1300, 1);
  burst(w, rate, r, 0.035, 0.014, 700, 4200, 0.35);
  return finish(w, 0.5);
}

/** Endloser Wind, Anfang und Ende gehen ineinander ueber */
export function wind(rate: number): Wave {
  const r = createRng(2100), n = Math.floor(rate * 6), blend = Math.floor(rate * 1), raw = new Float32Array(n + blend);
  let a = 0, b = 0;
  for (let i = 0; i < raw.length; i++) {
    a += 0.035 * (r() * 2 - 1 - a);
    b += 0.02 * (a - b);
    raw[i] = b * (0.75 + 0.25 * Math.sin((i / n) * Math.PI * 4));
  }
  const w = raw.slice(0, n);
  for (let i = 0; i < blend; i++) { const k = i / blend; w[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); }
  let max = 0;
  for (const v of w) max = Math.max(max, Math.abs(v));
  for (let i = 0; i < n; i++) w[i] = (w[i] / max) * 0.6;
  return w;
}

/** Nachhall eines offenen Platzes */
export function space(rate: number): Wave {
  const r = createRng(2300), w = make(rate, 1.3);
  let l = 0;
  for (let i = 0; i < w.length; i++) { l += 0.28 * (r() * 2 - 1 - l); w[i] = l * Math.exp((-i / rate) * 5.2); }
  for (const t of [0.031, 0.067, 0.112]) w[Math.floor(t * rate)] += 0.6;
  return finish(w, 0.5);
}

/** Suppenkelle: hohles, laengeres Blech */
export function ladleClang(rate: number, variant: number): Wave {
  const r = createRng(2500 + variant), w = make(rate, 0.8), pitch = 0.92 + variant * 0.03;
  for (const [f, d, g] of [[742, 0.16, 1], [1218, 0.13, 0.7], [2065, 0.1, 0.5], [3390, 0.06, 0.32]]) mode(w, rate, 0, f * pitch * (0.99 + r() * 0.02), d, g);
  burst(w, rate, r, 0, 0.004, 1500, 9000, 0.6);
  return finish(w, 0.8);
}

/** Hammer: trockener Schlag mit Koerper */
export function hammerBlow(rate: number, variant: number): Wave {
  const r = createRng(2700 + variant), w = make(rate, 0.7), pitch = 0.9 + variant * 0.05;
  burst(w, rate, r, 0, 0.003, 2500, 12000, 1.2);
  burst(w, rate, r, 0, 0.05, 250, 3000, 1.1);
  for (const [f, d, g] of [[112, 0.1, 1.3], [298, 0.05, 0.7], [1480, 0.05, 0.4], [2890, 0.035, 0.28]]) mode(w, rate, 0, f * pitch, d, g);
  for (let i = 0; i < 8; i++) burst(w, rate, r, 0.05 + r() * 0.35, 0.006, 900, 5200, 0.25 * r());
  return finish(w, 0.92);
}

/** Vorschlaghammer: Wucht, die man im Bauch spuert */
export function sledgeBlow(rate: number, variant: number): Wave {
  const r = createRng(2900 + variant), w = make(rate, 1.3);
  let phase = 0;
  for (let i = 0; i < w.length; i++) { const t = i / rate; phase += (2 * Math.PI * (44 + variant * 2 + 70 * Math.exp(-t * 26))) / rate; w[i] += Math.tanh(Math.sin(phase) * 1.8) * Math.exp(-t * 7.5) * 1.3; }
  burst(w, rate, r, 0, 0.005, 1500, 11000, 1.4);
  burst(w, rate, r, 0, 0.09, 140, 2600, 1.5);
  for (let i = 0; i < 18; i++) { const t = 0.05 + r() ** 1.5 * 0.9; burst(w, rate, r, t, 0.006 + r() * 0.015, 300, 4200, 0.5 * Math.exp(-t * 3) * r()); }
  return finish(w, 0.97);
}

/** Ein Kreidestrich */
/** Funkgeraet: kurzes Rauschen, zwei Pieptoene, Rauschen */
export function radio(rate: number, i: number): Wave {
  const n = Math.floor(rate * 0.42), out = new Float32Array(n);
  const r = createRng(2900 + i);
  let low = 0;
  for (let k = 0; k < n; k++) {
    const t = k / rate;
    low += (r() * 2 - 1 - low) * 0.35;
    const hiss = low * (t < 0.07 || t > 0.33 ? 0.5 : 0.06);
    const beep = (t > 0.09 && t < 0.17) || (t > 0.2 && t < 0.3) ? Math.sin(2 * Math.PI * (t < 0.18 ? 880 : 1175) * t) * 0.32 : 0;
    out[k] = Math.tanh((hiss + beep) * 1.6) * Math.min(1, (n - k) / (rate * 0.03)) * Math.min(1, t * 200);
  }
  return out;
}

export function chalk(rate: number, variant: number): Wave {
  const r = createRng(3100 + variant), w = make(rate, 0.4);
  for (let t = 0.004; t < 0.3; t += 0.0035 + r() * 0.0025) burst(w, rate, r, t, 0.0016, 1900, 6800, Math.sin((t / 0.3) * Math.PI) * (0.5 + r() * 0.7));
  mode(w, rate, 0, 240, 0.02, 0.8);
  return finish(w, 0.6);
}

/** Nach dem Aufschlag: Grollen, in dem sich die Truemmer noch lange umwaelzen */
export function rumble(rate: number, variant: number): Wave {
  const r = createRng(3300 + variant), w = make(rate, 7);
  burst(w, rate, r, 0, 1.7, 28, 190, 3, 0.04);
  burst(w, rate, r, 0.1, 1.2, 120, 700, 0.6, 0.15);
  // Brocken schlagen in Schueben nach, die schweren zuerst
  for (let i = 0; i < 150; i++) {
    const t = 0.1 + r() ** 1.35 * 4.6, g = Math.exp(-t * 0.62) * (0.25 + r() * 0.75) * (0.55 + 0.45 * Math.sin(t * 5.1 + variant));
    burst(w, rate, r, t, 0.02 + r() * 0.06, 60, 420 + r() * 1300, g * 0.75);
    mode(w, rate, t, 48 + r() * 190, 0.05 + r() * 0.05, g * 0.45);
  }
  return finish(w, 0.95);
}

/** Die Staubfront rauscht ueber den Spieler hinweg */
export function gust(rate: number): Wave {
  const r = createRng(3500), w = make(rate, 5.5);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < w.length; i++) {
    const t = i / rate, swell = Math.min(1, t / 0.7) ** 2 * Math.exp(-Math.max(0, t - 0.9) / 1.35);
    // Die Klangfarbe steigt mit der Front an und sinkt danach wieder
    const k = 0.03 + 0.17 * swell;
    a += k * (r() * 2 - 1 - a); b += k * (a - b); c += 0.004 * (b - c);
    w[i] = (b - c) * swell * (0.8 + 0.2 * Math.sin(t * 9 + Math.sin(t * 3.7) * 2));
  }
  return finish(w, 0.8);
}

/** Kies und Putz rieseln nach */
export function patter(rate: number, variant: number): Wave {
  const r = createRng(3700 + variant), w = make(rate, 5);
  for (let i = 0; i < 300; i++) {
    const t = r() ** 1.5 * 4.7, g = Math.exp(-t * 0.7) * (0.15 + r() ** 3);
    burst(w, rate, r, t, 0.002 + r() * 0.006, 900, 3000 + r() * 6000, g);
    if (r() < 0.25) mode(w, rate, t, 500 + r() * 1900, 0.012, g * 0.4);
  }
  return finish(w, 0.6);
}

/** Getriebenes Kupfer, hohl und gross: dumpfer Schlag, lange unreine Eigentoene, scheppernde Naehte */
export function bronze(rate: number, variant: number): Wave {
  const r = createRng(3900 + variant), w = make(rate, 2.4), pitch = 0.84 + variant * 0.075;
  burst(w, rate, r, 0, 0.004, 900, 8000, 0.9);
  burst(w, rate, r, 0, 0.05, 120, 1500, 0.9);
  for (const [f, d, g] of [[104, 0.42, 1], [167, 0.55, 0.95], [243, 0.48, 0.8], [391, 0.38, 0.62], [574, 0.3, 0.5], [842, 0.2, 0.36], [1290, 0.13, 0.26], [2130, 0.07, 0.18]]) {
    const at = f * pitch * (0.97 + r() * 0.06);
    // Zwei fast gleiche Toene schweben gegeneinander, das klingt nach duennem Blech
    mode(w, rate, 0, at, d, g * 0.6);
    mode(w, rate, 0, at * (1.006 + r() * 0.01), d * 0.9, g * 0.5);
  }
  for (let i = 0, t = 0.05; i < 9; i++) { t += 0.03 + r() * 0.09; const g = Math.exp(-t * 3.2) * (0.3 + r() * 0.5); burst(w, rate, r, t, 0.005, 1200, 6500, g * 0.5); mode(w, rate, t, 480 + r() * 900, 0.05, g * 0.35); }
  return finish(w, 0.92);
}

/** Schleife ohne Naht: Das Ende geht in den Anfang ueber */
function loop(raw: Float32Array, n: number): Wave {
  const w = raw.slice(0, n), blend = raw.length - n;
  for (let i = 0; i < blend; i++) { const k = i / blend; w[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); }
  return w;
}
function level(w: Wave, peak: number): Wave {
  const max = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  return w.map((v) => (v / (max || 1)) * peak);
}

/** Amsel am Abend, dazwischen Spatzen in den Linden */
export function birds(rate: number): Wave {
  const r = createRng(4100), seconds = 14, w = make(rate, seconds);
  const whistle = (at: number, long: number, from: number, to: number, gain: number, wobble = 0) => {
    let phase = 0;
    const start = Math.floor(at * rate), n = Math.floor(long * rate);
    for (let i = 0; i < n && start + i < w.length; i++) {
      const k = i / n;
      phase += (2 * Math.PI * (from + (to - from) * k + wobble * Math.sin(k * long * 180))) / rate;
      w[start + i] += Math.sin(phase) * Math.sin(k * Math.PI) ** 0.7 * gain;
    }
  };
  for (const phrase of [0.8, 4.9, 9.6]) {
    let t = phrase;
    for (let i = 0; i < 6 + r() * 3; i++) {
      const long = 0.09 + r() * 0.2, f = 1750 + r() * 1250;
      whistle(t, long, f, f * (0.85 + r() * 0.35), 0.55, r() < 0.3 ? 90 : 0);
      t += long + 0.02 + r() * 0.07;
    }
    for (let i = 0; i < 5; i++) whistle(t + i * 0.045, 0.035, 4200 + r() * 1400, 3500 + r() * 900, 0.16);
  }
  for (let i = 0; i < 26; i++) { const t = 0.3 + r() * (seconds - 0.8); whistle(t, 0.05 + r() * 0.05, 3400 + r() * 700, 4300 + r() * 900, 0.1 + r() * 0.12); }
  return level(w, 0.5);
}

/** Fernes Rauschen der Stadt mit vorbeifahrendem Verkehr */
export function city(rate: number): Wave {
  const r = createRng(4300), n = Math.floor(rate * 12), raw = new Float32Array(n + rate);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / n, pass = 0.55 + 0.3 * Math.sin(t * Math.PI * 4) + 0.15 * Math.sin(t * Math.PI * 10 + 1);
    a += 0.05 * (r() * 2 - 1 - a); b += 0.03 * (a - b); c += 0.0015 * (b - c);
    raw[i] = (b - c) * pass;
  }
  return level(loop(raw, n), 0.5);
}

/** Tonnen von Gebaelk verlieren den Halt: Stein reibt ruckend auf Stein, immer dichter und lauter */
export function groan(rate: number, variant: number): Wave {
  const r = createRng(4500 + variant), seconds = 4, w = make(rate, seconds + 0.6);
  let phase = 0, a = 0, b = 0, slip = 1, next = 0;
  for (let i = 0; i < w.length; i++) {
    const t = i / rate, k = Math.min(1, t / seconds), swell = (0.12 + 0.88 * k ** 1.7) * Math.min(1, t / 0.4) * Math.exp(-Math.max(0, t - seconds) / 0.12);
    if (t > next) { slip = 0.35 + r() * 0.65; next = t + (0.16 - 0.11 * k) * (0.4 + r() * 1.2); }
    phase += (2 * Math.PI * (39 + 15 * k + 5 * Math.sin(t * 2.3 + variant) + 3 * Math.sin(t * 7.1))) / rate;
    // Haftgleiten: saegezahnartig gespannt, dann ruckartig frei
    const stick = Math.sin(phase) + 0.55 * Math.sin(2 * phase + 0.4) + 0.38 * Math.sin(3 * phase + 1.1) + 0.24 * Math.sin(5 * phase);
    a += 0.05 * (r() * 2 - 1 - a); b += 0.05 * (a - b);
    w[i] = (stick * 0.42 + b * 2.6 * (0.6 + 0.4 * Math.sin(phase))) * swell * slip;
  }
  for (let t = 0.5; t < seconds; t += (0.32 - 0.25 * (t / seconds)) * (0.5 + r())) {
    const g = 0.12 + 0.4 * (t / seconds) ** 2;
    burst(w, rate, r, t, 0.02 + r() * 0.03, 90, 900 + r() * 700, g);
    mode(w, rate, t, 82 + r() * 130, 0.09, g);
  }
  return finish(w, 0.9);
}

/** Wind in den Kronen, als Schleife. Heller und unruhiger als der allgemeine Wind. */
export function leaves(rate: number): Wave {
  const r = createRng(4700), n = Math.floor(rate * 11), raw = new Float32Array(n + rate);
  let a = 0, b = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = (i / n) * Math.PI * 2, swell = 0.42 + 0.26 * Math.sin(t * 2) + 0.18 * Math.sin(t * 5 + 1) + 0.1 * Math.sin(t * 13 + 2);
    const k = 0.22 + 0.14 * swell;
    a += k * (r() * 2 - 1 - a); b += 0.05 * (a - b);
    raw[i] = (a - b) * Math.max(0.05, swell);
  }
  return level(loop(raw, n), 0.5);
}

/** Vormittag im Park: Buchfink, Kohlmeise, Ringeltaube und ein paar Spatzen */
export function dawn(rate: number): Wave {
  const r = createRng(4900), seconds = 19, w = make(rate, seconds);
  const note = (at: number, long: number, from: number, to: number, gain: number, shape = 0.7) => {
    let phase = 0;
    const start = Math.floor(at * rate), n = Math.floor(long * rate);
    for (let i = 0; i < n && start + i < w.length; i++) {
      const k = i / n;
      phase += (2 * Math.PI * (from + (to - from) * k)) / rate;
      w[start + i] += Math.sin(phase) * Math.sin(k * Math.PI) ** shape * gain;
    }
  };
  // Buchfink: schneller werdende, fallende Strophe mit Schnoerkel am Ende
  for (const start of [1.1, 8.7, 15.2]) {
    let t = start;
    for (let i = 0; i < 11; i++) { const f = 4300 - i * 170 + r() * 90; note(t, 0.07, f + 500, f - 350, 0.3 + i * 0.025); t += 0.135 - i * 0.004; }
    note(t, 0.09, 2500, 4300, 0.5); note(t + 0.1, 0.14, 4200, 2300, 0.5);
  }
  // Kohlmeise: zwei Toene im Wechsel
  for (const start of [4.6, 12.4]) for (let i = 0; i < 5; i++) { note(start + i * 0.36, 0.13, 4650, 4600, 0.2); note(start + i * 0.36 + 0.17, 0.15, 3550, 3500, 0.24); }
  // Ringeltaube, weit weg
  for (const start of [6.2, 6.2 + 2.6]) [0, 0.42, 1.05, 1.62, 1.9].forEach((d, i) => note(start + d, i === 1 || i === 2 ? 0.5 : 0.24, 470, 440, 0.13, 1.2));
  for (let i = 0; i < 20; i++) { const t = 0.3 + r() * (seconds - 0.8); note(t, 0.04 + r() * 0.05, 3300 + r() * 800, 4100 + r() * 900, 0.05 + r() * 0.07); }
  return level(w, 0.5);
}

/** Dachbalken loesen sich: kurzes, tiefes Aechzen, dann reisst das Holz */
export function timber(rate: number, variant: number): Wave {
  const r = createRng(5100 + variant), seconds = 0.75, w = make(rate, 1.5);
  for (let t = 0; t < seconds;) {
    const k = t / seconds, g = 0.3 + 0.7 * k;
    burst(w, rate, r, t, 0.006 + r() * 0.008, 160, 1500 + 1800 * k, g * (0.4 + r() * 0.7));
    for (const f of [68, 121, 196, 287]) mode(w, rate, t, f * (1 + k * 0.22 + variant * 0.05) * (0.97 + r() * 0.06), 0.05 + r() * 0.05, g * 0.45);
    t += (0.06 - 0.042 * k) * (0.4 + r() * 1.2);
  }
  for (let i = 0; i < 7; i++) { const t = seconds + r() ** 1.6 * 0.4; burst(w, rate, r, t, 0.012 + r() * 0.02, 260, 7500, 1.3 * Math.exp(-(t - seconds) * 3)); mode(w, rate, t, 150 + r() * 260, 0.05, 0.9); }
  return finish(w, 0.92);
}

/** Bretter und Latten schlagen durcheinander auf */
export function planks(rate: number, variant: number): Wave {
  const r = createRng(5300 + variant), w = make(rate, 2.2);
  for (let i = 0; i < 26; i++) {
    const t = r() ** 1.7 * 1.6, g = Math.exp(-t * 1.5) * (0.4 + r() * 0.6), f = 170 + r() * 420;
    burst(w, rate, r, t, 0.005 + r() * 0.01, 300, 4200, g * 0.8);
    // Holz klingt trocken: wenige unharmonische Eigentoene, die sofort verschwinden
    mode(w, rate, t, f, 0.035 + r() * 0.03, g); mode(w, rate, t, f * 2.76, 0.018, g * 0.5); mode(w, rate, t, f * 5.4, 0.008, g * 0.25);
  }
  return finish(w, 0.85);
}

/** Sprengung: scharfer Knall, Druckstoss, der in den Bass faellt, dann prasselt es nach */
export function blast(rate: number, variant: number): Wave {
  const r = createRng(5500 + variant), w = make(rate, 3);
  let phase = 0;
  for (let i = 0; i < w.length; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (30 + variant * 2 + 95 * Math.exp(-t * 17))) / rate;
    w[i] += Math.tanh(Math.sin(phase) * 2.6) * Math.exp(-t * 3.1) * 1.3;
  }
  burst(w, rate, r, 0, 0.007, 900, 12000, 2.6);
  burst(w, rate, r, 0.002, 0.07, 160, 3600, 2.4);
  burst(w, rate, r, 0.01, 0.55, 30, 520, 2.4);
  for (let i = 0; i < w.length; i++) w[i] = Math.tanh(w[i] * 1.5);
  for (let i = 0; i < 70; i++) { const t = 0.12 + r() ** 1.6 * 2.4; burst(w, rate, r, t, 0.004 + r() * 0.014, 300, 1500 + r() * 5000, 0.3 * Math.exp(-t * 1.6) * r()); }
  return finish(w, 1);
}
/** Abschuss: Treibladung, dann zischt das Geschoss davon */
export function launch(rate: number, variant: number): Wave {
  const r = createRng(5700 + variant), w = make(rate, 1.5);
  burst(w, rate, r, 0, 0.012, 300, 9000, 1.8);
  mode(w, rate, 0, 74, 0.08, 1.7);
  burst(w, rate, r, 0.004, 0.11, 90, 1600, 1.7);
  burst(w, rate, r, 0.02, 0.38, 700, 5200 - variant * 500, 0.9, 0.04);
  return finish(w, 0.95);
}
/** Eine Ladung wird festgedrueckt: dumpf, dann ein Klick */
export function stick(rate: number, variant: number): Wave {
  const r = createRng(5900 + variant), w = make(rate, 0.3);
  burst(w, rate, r, 0, 0.02, 120, 1500, 1);
  burst(w, rate, r, 0.09, 0.002, 2500, 9000, 0.9);
  mode(w, rate, 0.09, 2150 + variant * 160, 0.012, 0.5);
  return finish(w, 0.8);
}
export function beep(rate: number): Wave {
  const w = make(rate, 0.09);
  for (let i = 0; i < w.length; i++) w[i] = Math.tanh(Math.sin((2 * Math.PI * 2350 * i) / rate) * 2) * Math.min(1, i / 60);
  return finish(w, 0.5);
}
/** Ein Schlag des Presslufthammers, er kommt siebenmal in der Sekunde */
export function drill(rate: number, variant: number): Wave {
  const r = createRng(6100 + variant), w = make(rate, 0.26), pitch = 0.94 + variant * 0.03;
  burst(w, rate, r, 0, 0.004, 1200, 10000, 1.2);
  burst(w, rate, r, 0, 0.03, 180, 2600, 1.3);
  for (const [f, d, g] of [[92, 0.045, 1.4], [415, 0.02, 0.6], [1730, 0.02, 0.35], [3120, 0.012, 0.25]]) mode(w, rate, 0, f * pitch, d, g);
  burst(w, rate, r, 0.045, 0.03, 900, 5200, 0.55, 0.01);
  return finish(w, 0.9);
}
/** Dauerton einer Maschine: Grundton mit Obertoenen, Pfeifen und Luft */
function machine(rate: number, seed: number, seconds: number, tones: readonly (readonly [number, number])[], air: number, low: number, clack = 0): Wave {
  const r = createRng(seed), n = Math.floor(rate * seconds), raw = new Float32Array(n + Math.floor(rate * 0.4)), phase = tones.map(() => 0);
  let a = 0, b = 0;
  for (let i = 0; i < raw.length; i++) {
    const t = i / rate, sway = 1 + 0.012 * Math.sin(t * 5.3) + 0.006 * Math.sin(t * 13.1);
    let v = 0;
    tones.forEach(([f, g], k) => { phase[k] += (2 * Math.PI * f * sway) / rate; v += Math.sin(phase[k]) * g; });
    a += low * (r() * 2 - 1 - a); b += 0.02 * (a - b);
    raw[i] = v + (a - b) * air * (0.85 + 0.15 * Math.sin(t * 31));
  }
  if (clack) for (let t = 0.02; t < seconds; t += 1 / clack) { burst(raw, rate, r, t, 0.006, 500, 3800, 0.5 + r() * 0.4); mode(raw, rate, t, 240 + r() * 60, 0.02, 0.35); }
  return level(loop(raw, n), 0.6);
}
export const vacuum = (rate: number) => machine(rate, 6300, 2.4, [[118, 0.35], [236, 0.24], [354, 0.12], [1180, 0.1], [2370, 0.05]], 2.6, 0.42);
export const motor = (rate: number) => machine(rate, 6500, 2.4, [[64, 0.5], [128, 0.3], [256, 0.12], [610, 0.12], [1220, 0.05]], 0.5, 0.12, 9);
/** Diesel des Radladers: tiefer Takt mit Ventilklappern */
export const diesel = (rate: number) => machine(rate, 6900, 2.5, [[34, 0.5], [68, 0.5], [102, 0.28], [204, 0.16], [408, 0.06]], 0.9, 0.09, 13.6);
export const conveyor = (rate: number) => machine(rate, 6700, 3, [[50, 0.4], [100, 0.35], [300, 0.08]], 0.7, 0.16, 4);

/** Gusseisen: harter Schlag, heller unreiner Klang, der kurz steht */
export function ironHit(rate: number, variant: number): Wave {
  const r = createRng(7100 + variant), w = make(rate, 0.9), pitch = 0.8 + variant * 0.07 + r() * 0.04;
  burst(w, rate, r, 0, 0.003, 2000, 11000, 1);
  burst(w, rate, r, 0, 0.018, 300, 2600, 0.7);
  for (const [f, d, g] of [[318, 0.09, 0.8], [742, 0.16, 0.7], [1361, 0.2, 0.55], [2240, 0.15, 0.42], [3490, 0.09, 0.3], [5180, 0.05, 0.2]]) mode(w, rate, 0, f * pitch * (0.96 + r() * 0.08), d * (0.75 + r() * 0.5), g);
  return finish(w, 0.85);
}

/** Klopfen an einer Scheibe, die noch haelt */
export function glassHit(rate: number, variant: number): Wave {
  const r = createRng(7300 + variant), w = make(rate, 0.7), pitch = 0.84 + variant * 0.06 + r() * 0.04;
  burst(w, rate, r, 0, 0.002, 3000, 14000, 0.7);
  for (const [f, d, g] of [[410, 0.05, 0.6], [1180, 0.12, 0.75], [2630, 0.16, 0.6], [4170, 0.12, 0.42], [6320, 0.07, 0.3]]) mode(w, rate, 0, f * pitch * (0.96 + r() * 0.08), d * (0.8 + r() * 0.5), g);
  return finish(w, 0.75);
}

/** Eine Scheibe zerspringt: Knall, dann regnen die Scherben */
export function shatter(rate: number, variant: number): Wave {
  const r = createRng(7500 + variant), w = make(rate, 2.1);
  burst(w, rate, r, 0, 0.012, 1500, 14000, 1.2);
  burst(w, rate, r, 0.004, 0.09, 2500, 12000, 0.7);
  for (let i = 0; i < 90; i++) {
    const t = r() ** 2.2 * 1.8, g = Math.exp(-t * 2.4) * (0.12 + 0.5 * r() ** 2), f = 2100 + r() * 6400;
    mode(w, rate, t, f, 0.012 + r() * 0.05, g);
    mode(w, rate, t, f * (1.52 + r() * 0.2), 0.008 + r() * 0.03, g * 0.5);
  }
  return finish(w, 0.85);
}

/** Schwingendes Glas als Schleife: Alle Toene haben ganze Perioden, deshalb passt das Ende zum Anfang */
export function glassHum(rate: number): Wave {
  const seconds = 4, n = Math.ceil(rate * seconds), w = new Float32Array(n);
  for (const [f, g, beat] of [[220.25, 0.4, 0.5], [441, 0.7, 0.75], [660.75, 0.35, 1.25], [1103.5, 0.25, 1.75], [1766, 0.12, 2.5]]) {
    for (let i = 0; i < n; i++) { const t = i / n * seconds; w[i] += Math.sin(2 * Math.PI * f * t) * g * (0.72 + 0.28 * Math.sin(2 * Math.PI * beat * t)); }
  }
  return level(w, 0.7);
}

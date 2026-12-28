import type { Material, Vec3 } from '../sim/part';
import type { Feel } from './feel';
import { RATE, type Baked, type BankSet } from './banks';
import type { Place } from './looks';

const PENTATONIC = [0, 2, 4, 7, 9];

type Bank = Baked['name'];
/** Dauerklaenge mit Lautstaerke, Seite und Ort. Der Wind weht ueberall. */
const LOOPS: Partial<Record<Bank, readonly [number, number, Place?]>> = {
  wind: [1, 0], birds: [0.075, -0.45, 'platz'], city: [0.2, 0, 'platz'], dawn: [0.085, 0.4, 'park'], leaves: [0.1, -0.15, 'park'],
};

/** Maschinen laufen als Schleife, ihre Lautstaerke folgt dem Spiel */
export type Machine = 'vacuum' | 'motor' | 'belt' | 'diesel' | 'hum';
const MACHINES: readonly string[] = ['vacuum', 'motor', 'belt', 'diesel', 'hum'];
/** Womit ein Material klingt, wenn man darauf schlaegt */
const VOICE: Record<Material, Bank> = { stein: 'stein', holz: 'holz', eisen: 'iron', glas: 'glass' };

type Bus = 'world' | 'impact';
/** Was in `d` Metern vom Klang uebrig ist. `reach` sagt, wie weit er traegt: ein Loeffel 5 m, eine Scheibe von 24 Fuss durch die halbe Halle. */
export const carry = (d: number, reach = 5) => 1 / (1 + (Math.max(0, d - 1.5) / reach) ** 1.4);
export const PANE_REACH = 24;
/** Hoechstzahl gleichzeitiger Stimmen. Der grosse Aufschlag hat Reserve, auch wenn vorher alles birst. */
export const admits = (voices: number, bus: Bus) => voices <= (bus === 'impact' ? 60 : 40);

/** Spielt die berechneten Klaenge. `world` wird fuer die Stille im Fall geduckt, `impact` nicht. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private banks = new Map<Bank, AudioBuffer[]>();
  private last = new Map<Bank, number>();
  private lastPick = new Map<Bank, number>();
  private master: GainNode | null = null;
  private level = 0.8;
  private world!: GainNode;
  private impact!: GainNode;
  private air!: GainNode;
  private room!: ConvolverNode;
  /** Dichter Staub schluckt die Hoehen */
  private veil!: BiquadFilterNode;
  private muffled = 0;
  /** Alles ausser der Lautstaerke laeuft hier durch, damit die Stille vor dem Aufschlag auch Hall und Nachbeben erfasst */
  private calm!: GainNode;
  /** Voegel, Laub und Stadt, je nach Ort; verstummen beim Einsturz */
  private life!: GainNode;
  private where: Exclude<Place, 'hyde'> | null = null;
  private loops = new Map<Bank, GainNode>();
  private driven = new Map<Bank, number>();
  private spools = new Map<Bank, AudioBufferSourceNode>();
  private baked = new Set<BankSet>();
  private voices = 0;
  private ladder = 0;
  private ladderAt = 0;
  private ear: Vec3 = [0, 0, 0];
  private yaw = 0;

  constructor() {
    this.bake('base');
    this.bake('gear');
    // Das Tongeraet zu oeffnen dauert eine halbe Sekunde, das soll nicht der erste Klick bezahlen
    setTimeout(() => this.open(), 300);
  }

  /** Erst nach einem Klick erlaubt der Browser Ton. Gerechnet sind die Klaenge dann schon. */
  start() { this.open(); void this.ctx!.resume(); }

  private open() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }));
    const master = (this.master = ctx.createGain());
    master.gain.value = this.level;
    const limit = new DynamicsCompressorNode(ctx, { threshold: -5, ratio: 12, attack: 0.002, release: 0.18, knee: 8 });
    master.connect(limit).connect(ctx.destination);
    this.calm = ctx.createGain();
    this.calm.connect(master);
    this.world = ctx.createGain();
    this.impact = ctx.createGain();
    this.air = ctx.createGain();
    this.air.gain.value = 0.16;
    this.air.connect(this.world);
    this.veil = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.4 });
    this.world.connect(this.veil).connect(this.calm);
    this.life = ctx.createGain();
    this.life.gain.value = 0;
    this.life.connect(this.world);
    this.impact.connect(this.calm);
    this.room = ctx.createConvolver();
    const wet = ctx.createGain();
    wet.gain.value = 0.2;
    this.room.connect(wet).connect(this.calm);

    for (const [name, list] of this.banks) for (const b of list) this.install(name, b);
    this.place(this.where);
  }

  /** Welcher Ort klingt: der Pariser Platz, der Park oder, mit `null`, der stille graue Prototyp */
  place(where: Place | null) {
    // Der Hyde Park klingt wie der Park am Kassenhaus
    this.where = where === 'hyde' ? 'park' : where;
    if (this.where) { this.bake('fall'); this.bake(this.where); }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.life.gain.setTargetAtTime(where ? 1 : 0, now, 0.5);
    for (const [name, g] of this.loops) g.gain.setTargetAtTime(this.loudness(name), now, 0.5);
  }

  /** Eisen und Glas klingen nur, wo es sie gibt */
  hall() { this.bake('halle'); this.bake('fall'); }

  /** Eine Dauerschleife klingt nur an ihrem Ort */
  private loudness(name: Bank) {
    if (MACHINES.includes(name)) return this.driven.get(name) ?? 0;
    const [gain, , where] = LOOPS[name]!;
    return where && where !== this.where ? 0 : gain;
  }

  private bake(set: BankSet) {
    if (this.baked.has(set)) return;
    this.baked.add(set);
    const worker = new Worker(new URL('./banks.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { name, wave } }: MessageEvent<Baked>) => {
      const b = new AudioBuffer({ length: wave.length, sampleRate: RATE });
      b.copyToChannel(wave as Float32Array<ArrayBuffer>, 0);
      this.banks.set(name, [...(this.banks.get(name) ?? []), b]);
      if (this.ctx) this.install(name, b);
    };
    worker.postMessage(set);
  }

  /** Hall und Dauerklaenge haengen fest in der Kette, alles andere holt sich `play` */
  private install(name: Bank, b: AudioBuffer) {
    const ctx = this.ctx!, loop = LOOPS[name] ?? (MACHINES.includes(name) ? ([0, 0] as const) : undefined);
    if (name === 'space') this.room.buffer = b;
    if (!loop) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b;
    src.loop = true;
    g.gain.value = this.loudness(name);
    this.loops.set(name, g);
    this.spools.set(name, src);
    src.connect(g).connect(new StereoPannerNode(ctx, { pan: loop[1] })).connect(name === 'wind' ? this.air : MACHINES.includes(name) ? this.world : this.life);
    src.start();
  }

  /** Lautstaerke und Drehzahl einer Maschine, jedes Bild neu */
  drive(name: Machine, gain: number, pace = 1) {
    const spool = this.spools.get(name)?.playbackRate;
    if (this.ctx && spool && Math.abs(spool.value - pace) > 0.01) spool.setTargetAtTime(pace, this.ctx.currentTime, 0.12);
    if (Math.abs(gain - (this.driven.get(name) ?? 0)) < 0.004) return;
    this.driven.set(name, gain);
    if (this.ctx) this.loops.get(name)?.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.06);
  }

  suspend() { void this.ctx?.suspend(); }

  listen(pos: Vec3, yaw: number) { this.ear = pos; this.yaw = yaw; }

  private play(bank: Bank, gain: number, o: { rate?: number; at?: Vec3; gap?: number; bus?: Bus; wet?: number; low?: number; delay?: number; reach?: number } = {}) {
    const { ctx } = this;
    if (!ctx || !admits(this.voices, o.bus ?? 'world')) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(bank) ?? -9) < (o.gap ?? 0)) return;
    this.last.set(bank, now);
    const list = this.banks.get(bank);
    if (!list) return;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastPick.get(bank)) i = (i + 1) % list.length;
    this.lastPick.set(bank, i);
    const src = ctx.createBufferSource();
    src.buffer = list[i];
    src.playbackRate.value = o.rate ?? 1;
    let near = 1, pan = 0;
    if (o.at) {
      const dx = o.at[0] - this.ear[0], dy = o.at[1] - this.ear[1], dz = o.at[2] - this.ear[2], d = Math.hypot(dx, dy, dz);
      near = carry(d, o.reach);
      if (o.bus === 'impact') near = Math.max(0.8, near);
      pan = d > 0.01 ? Math.max(-0.8, Math.min(0.8, ((dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / d) * 0.8)) : 0;
    }
    const g = ctx.createGain();
    g.gain.value = gain * near;
    let node: AudioNode = src;
    if (o.low) node = node.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: o.low }));
    node.connect(g);
    const p = new StereoPannerNode(ctx, { pan });
    g.connect(p).connect(o.bus === 'impact' ? this.impact : this.world);
    if (o.wet) { const s = ctx.createGain(); s.gain.value = o.wet; p.connect(s).connect(this.room); }
    this.voices++;
    src.onended = () => { this.voices--; g.disconnect(); p.disconnect(); };
    src.start(now + (o.delay ?? 0));
  }

  /** `grip` macht den Stein mit jeder Stufe Fester Griff tiefer, `power` ist die Ladung des Hammers */
  hit(material: Material, at: Vec3, weak: boolean, feel: Feel, grip: number, power: number) {
    const heavy = Math.min(1.35, 0.85 + power * 0.15);
    this.play(VOICE[material], feel.gain * heavy, { at, rate: (feel.rate * (0.95 + Math.random() * 0.1)) / (1 + grip * 0.035), wet: 0.25 });
    this.play(feel.voice, feel.voiceGain * heavy * (weak ? 1.4 : 1), { at, rate: ((weak ? 1.12 : 0.97 + Math.random() * 0.06) / (1 + grip * 0.012)) / Math.sqrt(heavy), wet: 0.35 });
  }
  set volume(v: number) { this.level = v; if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02); }
  radio() { this.play('radio', 0.3, {}); }
  crit(at: Vec3) { this.play('snap', 0.55, { at, rate: 1.5, wet: 0.3 }); }
  chalk() { this.play('chalk', 0.5, { rate: 0.92 + Math.random() * 0.16, gap: 0.05 }); this.play('coin', 0.12, { rate: 0.7, gap: 0.05 }); }
  /** Lehrlinge sind leiser als der Spieler */
  tap(at: Vec3, material: Material) { this.play(VOICE[material], 0.28, { at, rate: 1.15 + Math.random() * 0.15, gap: 0.06 }); }
  /** Hydraulikmeissel, weiter zu hoeren als ein Hammer */
  chisel(at: Vec3) { for (let i = 0; i < 2; i++) this.play('stein', 0.3, { at, rate: 0.68 + Math.random() * 0.06, delay: i * 0.12, gap: i ? 0 : 0.2, reach: 12 }); }
  /** Bogenschub reisst einen Pfeiler auf */
  thrust(at: Vec3) { this.play('snap', 0.7, { at, rate: 0.7 + Math.random() * 0.1, wet: 0.4, gap: 0.06, reach: 20 }); this.play('thud', 0.4, { at, rate: 0.6, wet: 0.4, gap: 0.06, reach: 20 }); }
  crackOpen(at: Vec3) { this.play('snap', 0.8, { at, wet: 0.4 }); }
  strain(at: Vec3) { this.play('creak', 0.55, { at, gap: 0.2, rate: 0.97 + Math.random() * 0.06, wet: 0.5 }); }
  burst(at: Vec3, material: Material) {
    this.play(material === 'stein' ? 'break' : VOICE[material], 0.6, { at, gap: 0.035, rate: (material === 'eisen' ? 0.55 : 0.88) + Math.random() * 0.2, wet: 0.5 });
  }
  /** Eine Scheibe zerspringt. Laeuft die Welle durchs Dach, klingt jede etwas anders. */
  shatter(at: Vec3) { this.play('shatter', 0.75, { at, gap: 0.03, rate: 0.82 + Math.random() * 0.36, wet: 0.5, reach: PANE_REACH }); }
  land(at: Vec3, speed: number, size: number) {
    this.play('thud', Math.min(0.8, 0.09 * speed), { at, gap: 0.022, rate: Math.max(0.6, 1.5 - size * 1.4) * (0.92 + Math.random() * 0.16), wet: 0.2 });
  }
  boom(at: Vec3, strength: number) {
    // Eine einzelne Saeule bricht die Stille nicht, erst das Dach
    if (strength > 0.9) this.wake();
    this.play('boom', strength * 1.5, { at, bus: 'impact', rate: 1.12 - strength * 0.16, wet: 0.6 });
    if (!this.where || !this.ctx) return;
    // Die Haeuser ringsum werfen den Schlag zurueck, im Park schluckt ihn das Laub
    if (this.where === 'platz') for (const [delay, share] of [[0.31, 0.3], [0.54, 0.16]]) this.play('boom', strength * share, { at, bus: 'impact', rate: 1.02 - strength * 0.12, low: 620, delay });
    if (strength < 0.9) return;
    if (this.where === 'park') this.play('planks', 0.7, { at, bus: 'impact', gap: 0.3, wet: 0.3, delay: 0.04 });
    this.play('rumble', strength * 0.95, { at, bus: 'impact', gap: 0.6, wet: 0.4 });
    this.play('patter', 0.55, { at, delay: 1.1, gap: 3, wet: 0.3 });
    const now = this.ctx.currentTime, g = this.life.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0, now, 0.08);
    g.setTargetAtTime(1, now + 15, 4);
  }
  blast(at: Vec3, strength: number) {
    this.play('blast', strength * 1.25, { at, bus: 'impact', rate: (1.18 - strength * 0.16) * (0.96 + Math.random() * 0.08), wet: 0.55, gap: 0.03 });
    if (this.where === 'platz') for (const [delay, share] of [[0.29, 0.22], [0.52, 0.12]]) this.play('blast', strength * share, { at, bus: 'impact', low: 700, delay });
    this.play('patter', 0.3 * strength, { at, delay: 0.45, gap: 1.2, wet: 0.2 });
  }
  launch(at: Vec3) { this.play('launch', 0.9, { at, rate: 0.96 + Math.random() * 0.08, wet: 0.4 }); }
  /** Der Radlader rammt etwas */
  ram(at: Vec3, force: number) {
    this.play('boom', 0.35 + 0.45 * force, { at, rate: 1.5, wet: 0.3 });
    this.play('clang', 0.5 + 0.4 * force, { at, rate: 0.5, wet: 0.3 });
  }
  /** Kabinentuer */
  door() { this.play('thud', 0.5, { rate: 0.8 }); this.play('clang', 0.22, { rate: 0.62, delay: 0.05 }); }
  /** Warnton beim Zuruecksetzen */
  reverse(at: Vec3) { this.play('beep', 0.12, { at, rate: 0.62, gap: 0.85 }); }
  /** Eine Erschuetterung laeuft durch den Stein */
  tremor(at: Vec3) { this.play('thud', 0.55, { at, rate: 0.62, wet: 0.5, gap: 0.05 }); }
  plant(at: Vec3) { this.play('stick', 0.6, { at, rate: 0.95 + Math.random() * 0.1 }); }
  ignite(count: number) { for (let i = 0; i < Math.min(3, count + 1); i++) this.play('beep', 0.3, { rate: 1 + i * 0.12, delay: i * 0.075 }); }
  /** Ein Roboter laedt oder kippt */
  scrape(at: Vec3) { this.play('break', 0.22, { at, rate: 1.5 + Math.random() * 0.3, gap: 0.15 }); }
  /** Verkauf ohne den Spieler, leise und am Ort des Geschehens */
  earn(at: Vec3) { this.play('coin', 0.16, { at, rate: 0.95 + Math.random() * 0.2, gap: 0.6 }); }
  /** Die Quadriga schlaegt auf: grosse Figuren tief, Bruchstuecke hell */
  clang(at: Vec3, speed: number, size: number) {
    this.play('bronze', Math.min(1, 0.11 * speed) * (size > 1 ? 1 : 0.55), { at, bus: 'impact', gap: 0.07, rate: Math.max(0.72, 1.55 - size * 0.42) * (0.95 + Math.random() * 0.1), wet: 0.7 });
  }
  /** Die Staubfront erreicht den Spieler */
  engulf(strength: number) { this.play('gust', 0.75 * strength, { gap: 4 }); }
  /** 0 klare Luft, 1 mitten in der Wolke */
  muffle(k: number) {
    if (!this.ctx || Math.abs(k - this.muffled) < 0.02) return;
    this.muffled = k;
    this.veil.frequency.setTargetAtTime(20000 * (900 / 20000) ** k, this.ctx.currentTime, 0.08);
  }
  /** Das Gebaelk kippt: nach der Stille aechzt es bis zum Aufschlag */
  heave(at: Vec3) {
    if (!this.where) return;
    // Vom niedrigen Dach des Kassenhauses bleibt kaum Zeit bis zum Aufschlag
    const park = this.where === 'park';
    this.play(park ? 'timber' : 'groan', 1.1, { at, bus: 'impact', delay: park ? 0.45 : 0.75, gap: 6, wet: 0.5 });
  }
  /** Fast voellige Stille, hoechstens eine halbe Sekunde */
  hush(seconds: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, g = this.calm.gain, end = now + Math.min(0.5, seconds);
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0.015, now + 0.05);
    g.setValueAtTime(0.015, end - 0.06);
    g.linearRampToValueAtTime(1, end);
  }
  private wake() {
    const now = this.ctx?.currentTime;
    if (now === undefined) return;
    this.calm.gain.cancelScheduledValues(now);
    this.calm.gain.setTargetAtTime(1, now, 0.04);
  }
  /** Jedes Steinchen klingt eine Stufe hoeher, nach kurzer Pause beginnt die Leiter von vorn */
  pickup() {
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.ladderAt > 1.1) this.ladder = 0;
    if (now - this.ladderAt < 0.045) return;
    this.ladderAt = now;
    const n = Math.min(this.ladder++, 19);
    const semis = PENTATONIC[n % 5] + 12 * Math.floor(n / 5);
    this.play('chime', 0.2, { rate: 0.75 * 2 ** (semis / 12), wet: 0.3 });
  }
  /** Geld aus einem Einsturz. Je laenger die Kette, desto hoeher klingt es. */
  payout(streak: number) {
    this.play('coin', 0.24, { rate: 0.8, wet: 0.4, gap: 0.3 });
    if (streak < 2) return;
    const n = Math.min(streak - 2, 14);
    this.play('chime', 0.3, { rate: 0.75 * 2 ** ((PENTATONIC[n % 5] + 12 * Math.floor(n / 5)) / 12), wet: 0.45, gap: 0.12 });
  }
  sell(share: number) { this.play('coin', 0.26, { rate: 0.85 + share * 0.5, wet: 0.2, gap: 0.05 }); }
  finish() { [0, 4, 7, 12, 16].forEach((s, i) => setTimeout(() => this.play('coin', 0.4, { rate: 0.75 * 2 ** (s / 12), wet: 0.7 }), i * 130)); }
  footstep() { this.play('step', 0.2, { rate: 0.9 + Math.random() * 0.2 }); }
  denied() { this.play('holz', 0.3, { rate: 0.6, gap: 0.8 }); }
}

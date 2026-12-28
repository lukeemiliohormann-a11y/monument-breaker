import type { Page } from '@playwright/test';

export interface State {
  time: number; money: number; total: number; pos: number[]; bodies: number; filming: boolean; active: boolean; calls: number; triangles: number;
  fps: number; stepMs: number; stepMax: number; heaps: number; trucks: number; diggers: number; gate: number[]; yaw: number; ledger: Record<string, number>; pitch: number; shown: { smashes: number; hits: number; first: number };
  combo: { count: number; left: number; gain: number }; records: Record<string, number>; rubbleAhead: boolean;
  building: string; stones: number; finished: boolean; shots: number; playing: boolean; options: Record<string, boolean>;
  levels: Record<string, number>; tools: string[]; tool: string; standing: number; charges: number; rockets: number; belts: number; driving: boolean; loader: { pos: number[]; yaw: number; speed: number; load: number; lift: number } | null; robots: { task: string; load: number; pos: number[] }[];
}
export interface Spoon {
  state(): State; breakPart(n: string): void; names(): string[]; teleport(x: number, y: number, z: number): void; look(y: number, p: number): void; hurt(name: string, share: number): void;
  skip(s: number): void; nearestHeap(): number[]; haul(): void; grant(money: number, levels?: Record<string, number>, tools?: string[]): void; selectTool(id: string): void; park(x: number, z: number, yaw: number): void;
}
declare global { interface Window { __spoon: Spoon; __levels: { t: number; v: number }[]; __press: number } }

export const state = (p: Page) => p.evaluate(() => window.__spoon.state());
export const until = (p: Page, test: (s: State) => boolean, seconds = 30) =>
  p.waitForFunction((f) => new Function('s', `return (${f})(s)`)(window.__spoon.state()), test.toString(), { timeout: seconds * 1000, polling: 'raf' });

/** Sammelt Konsolenfehler */
export const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
};

/** Zapft alles an, was zum Lautsprecher geht, und schreibt den Pegel mit */
export const tapAudio = (p: Page) => p.addInitScript(() => {
  window.__levels = [];
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
  AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
    if (a[0] === this.context.destination) {
      const meter = new AnalyserNode(this.context, { fftSize: 512 }), buf = new Float32Array(512);
      connect.call(this, meter);
      setInterval(() => { meter.getFloatTimeDomainData(buf); window.__levels.push({ t: performance.now(), v: Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / 512) }); }, 8);
    }
    return connect.apply(this, a);
  } as typeof AudioNode.prototype.connect;
  window.addEventListener('mousedown', () => { window.__press = performance.now(); }, true);
});

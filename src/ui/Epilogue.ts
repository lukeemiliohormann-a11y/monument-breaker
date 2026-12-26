import './epilogue.css';
import { t, type TextKey } from '../data/i18n';
import type { BuildingId } from '../sim/Economy';
import * as format from './format';

const FILM = 10, CARD = 4;

const DONE = { kassenhaus: 'doneSub', brandenburger_tor: 'doneSubGate', leuchtturm: 'doneSubTower', kristallpalast: 'doneSubPalace', kolosseum: 'doneSubArena' } as const satisfies Record<BuildingId, TextKey>;

/** Zeitraffer und Loeffelstein nach einem Bauwerk, dazu der Schleier beim Wechsel */
export class Epilogue {
  private root = document.createElement('section');
  private veil = document.createElement('div');
  private urls: string[] = [];
  private frames: HTMLImageElement[] = [];
  private clock = -1;
  private film = 0;

  constructor(parent: HTMLElement) {
    this.root.className = 'lapse';
    this.veil.className = 'veil';
    parent.append(this.root, this.veil);
  }

  get playing() { return this.clock >= 0; }

  play(building: BuildingId, seconds: number, shots: Blob[], stones: number) {
    this.stop();
    this.urls = shots.map((b) => URL.createObjectURL(b));
    this.film = shots.length > 1 ? FILM : 0;
    this.root.innerHTML = `<div class="reel">${this.urls.map((u) => `<img src="${u}" alt="">`).join('')}</div>
      <p><b>${t(building)}</b><span data-clock></span></p><i><u></u></i>
      <div class="stone" data-id="done"><svg viewBox="0 0 80 96" aria-hidden="true"><path d="M8 92V34C8 14 22 4 40 4s32 10 32 30v58z"/><path class="cut" d="M40 22c-6 0-9 6-9 12s4 11 9 11 9-5 9-11-3-12-9-12zM40 45v33"/></svg>
        <b>${t('stone')}</b><span>${t(DONE[building])}</span><span>${t('stones')}: ${stones} · ${t('time')}: ${format.duration(seconds)}</span></div>`;
    this.frames = [...this.root.querySelectorAll('img')];
    this.root.dataset.total = String(seconds);
    this.clock = 0;
    this.root.classList.add('on');
    if (!this.film) this.end();
  }

  update(dt: number) {
    if (this.clock < 0) return;
    this.clock += dt;
    if (this.clock < this.film) {
      const at = (this.clock / this.film) * this.frames.length;
      // Jedes Bild blendet ueber das vorige
      this.frames.forEach((f, i) => { f.style.opacity = String(Math.max(0, Math.min(1, (at - i) * 2.5 + (i ? 0 : 1)))); });
      this.root.querySelector('u')!.style.transform = `scaleX(${this.clock / this.film})`;
      this.root.querySelector('[data-clock]')!.textContent = format.duration((Number(this.root.dataset.total) * this.clock) / this.film);
    } else this.end();
    if (this.clock > this.film + CARD) this.stop();
  }

  private end() {
    this.root.classList.add('ended');
    this.root.querySelector('.stone')!.classList.add('on');
  }

  /** Klick: erst zum Stein, dann zurueck ins Spiel */
  skip() { if (this.clock < this.film) this.clock = this.film; else if (this.clock > this.film + 0.4) this.stop(); }

  stop() {
    this.clock = -1;
    this.root.classList.remove('on', 'ended');
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
  }

  /** Blendet auf, ruft `swap` hinter dem Schleier und blendet wieder ab */
  async travel(title: string, sub: string, swap: () => void) {
    this.veil.innerHTML = `<b>${title}</b><span>${sub}</span>`;
    this.veil.classList.add('on');
    await new Promise((r) => setTimeout(r, 450));
    swap();
    await new Promise((r) => setTimeout(r, 1500));
    this.veil.classList.remove('on');
  }
}

const KEYS: Record<string, 'w' | 'a' | 's' | 'd' | 'jump'> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', Space: 'jump' };
const SENSITIVITY = 0.0022;

/** Maus und Tastatur. Die Maussperre beginnt mit dem ersten Klick. */
export class Controls {
  yaw = 0;
  pitch = 0.07;
  active = false;
  sensitivity = 1;
  private down = new Set<string>();
  private button = false;
  private second = false;
  /** Gedrueckt und schon wieder losgelassen, bevor die Welt einen Schritt gemacht hat */
  private tap = { attack: false, trigger: false, enter: false };
  private locked = false;
  /** Werkbank offen: Maus frei, Laufen und Schlagen ruhen, die Welt laeuft weiter */
  bench = false;

  constructor(private canvas: HTMLCanvasElement, private on: { start(): void; pause(): void; stats(): void; act(): void; bench(): void; slot(index: number): void; wheel(step: number): void }) {
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2 && this.active && !this.bench) this.second = this.tap.trigger = true;
      if (e.button !== 0) return;
      if (!this.active) { this.begin(); return; }
      if (this.bench) return;
      if (!this.locked) this.lock();
      this.button = this.tap.attack = true;
      this.on.act();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.second = false; else this.button = false; });
    window.addEventListener('mousemove', (e) => {
      if (!this.active || this.bench) return;
      // Chrome meldet unter Maussperre manchmal einzelne Riesenspruenge
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      const turn = SENSITIVITY * this.sensitivity;
      this.yaw -= e.movementX * turn;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * turn));
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.on.stats(); return; }
      if (e.code === 'Tab') e.preventDefault();
      if ((e.code === 'Tab' || e.code === 'KeyE') && this.active) { e.preventDefault(); if (!e.repeat) this.on.bench(); return; }
      if (e.code === 'Escape' && this.bench) { this.on.bench(); return; }
      if (e.code === 'Escape' && !this.locked) this.end();
      if (this.bench) return;
      if (/^Digit[1-8]$/.test(e.code) && this.active) this.on.slot(Number(e.code[5]) - 1);
      if (e.code === 'KeyR' && this.active && !e.repeat) this.tap.enter = true;
      if (e.code === 'KeyF' && this.active) this.second = this.tap.trigger = true;
      const k = KEYS[e.code];
      if (!k || !this.active) return;
      e.preventDefault();
      if (!e.repeat && k === 'jump') this.on.act();
      this.down.add(k);
    });
    window.addEventListener('keyup', (e) => { this.down.delete(KEYS[e.code]); if (e.code === 'KeyF') this.second = false; });
    window.addEventListener('blur', () => this.end());
    window.addEventListener('wheel', (e) => { if (this.active && !this.bench && Math.abs(e.deltaY) > 1) this.on.wheel(Math.sign(e.deltaY)); }, { passive: true });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const now = document.pointerLockElement === canvas;
      if (this.locked && !now && !this.bench) this.end();
      this.locked = now;
      // Die Sperre kommt verzoegert: Steht die Werkbank inzwischen wieder offen, braucht der Spieler den Zeiger
      if (now && this.bench) document.exitPointerLock();
    });
  }

  private begin() {
    this.active = true;
    this.button = true;
    this.on.start();
    this.lock();
  }
  openBench(open: boolean) {
    this.bench = open;
    this.button = this.second = false;
    this.stepped();
    this.down.clear();
    if (open) { if (this.locked) document.exitPointerLock(); } else if (this.active) this.lock();
  }
  private lock() {
    // Ohne Maussperre (manche eingebetteten Browser) dreht die Maus die Sicht trotzdem
    try { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {}); } catch { /* siehe oben */ }
  }
  private end() {
    if (!this.active) return;
    this.active = false;
    this.button = this.second = false;
    this.stepped();
    this.down.clear();
    this.on.pause();
  }

  /** Die Welt hat die Eingabe gesehen */
  stepped() { this.tap.attack = this.tap.trigger = this.tap.enter = false; }

  read() {
    const has = (k: string) => (this.active && !this.bench && this.down.has(k) ? 1 : 0);
    return {
      side: has('d') - has('a'), forward: has('w') - has('s'), yaw: this.yaw, pitch: this.pitch,
      jump: has('jump') === 1, attack: this.active && (this.button || this.tap.attack), trigger: this.active && (this.second || this.tap.trigger), enter: this.active && this.tap.enter,
    };
  }
}

/** Stufen der Bildaufloesung, jede spart rund ein Viertel der Pixel */
const STEPS = [1, 0.87, 0.76, 0.67];
/** Laenger als das ist bei 60 Hz ein verpasstes Bild */
const LATE = 20;
const WINDOW = 20;
/** So viele Millisekunden darf der Prozessor je Bild brauchen, darueber ist er selbst der Grund fuer ein spaetes Bild */
const BUSY = 13;

/**
 * Welchen Teil der Leinwand das Bild bei dieser Schaerfe fuellt und wie weit der Browser ihn aufzieht.
 * Die Leinwand selbst bleibt gleich gross: Sie neu anzulegen haelt das Spiel mehrere Bilder lang an.
 */
export function crop(w: number, h: number, ratio: number, scale: number) {
  if (scale === 1) return { x: 0, y: 0, w, h, stretch: '' };
  const [fullW, fullH] = [Math.floor(w * ratio), Math.floor(h * ratio)], [pw, ph] = [Math.round(fullW * scale), Math.round(fullH * scale)];
  // Einen halben Bildpunkt weiter, sonst mischt sich am Rand die leere Flaeche daneben ein
  return { x: 0, y: (fullH - ph) / ratio, w: pw / ratio, h: ph / ratio, stretch: `scale(${fullW / (pw - 0.5)}, ${fullH / (ph - 0.5)})` };
}

/**
 * Haelt 60 Bilder je Sekunde, indem es die Aufloesung nur dann senkt, wenn die Grafik nicht nachkommt, etwa auf Akku.
 * Bremst der Prozessor, hilft das nicht, dann bleibt das Bild scharf.
 */
export class Pace {
  private at = 0;
  private frames = 0;
  private late = 0;
  /** Anteil spaeter Bilder im vorigen Fenster */
  private before = 0;
  private cpu = 0;
  /** Rechenzeit des vorigen Bildes: Sie verzoegert dieses */
  private worked = 0;
  /** Ruhige Zeit seit der letzten Aenderung und wie viel davon noetig ist, um wieder schaerfer zu werden */
  private calm = 0;
  private patience = 8;
  private since = 0;
  /** Die letzte Aenderung machte das Bild schaerfer */
  private tried = false;

  get scale() { return STEPS[this.at]; }

  /** Nach jedem Bild: Abstand zum vorigen und eigene Rechenzeit in Millisekunden */
  tick(ms: number, cpu: number) {
    if (ms > 250) { this.clear(); this.before = 0; return; }
    this.frames++;
    this.since += ms / 1000;
    this.calm += ms / 1000;
    this.cpu += cpu;
    if (ms > LATE && this.worked <= BUSY) this.late++;
    this.worked = cpu;
    if (this.frames < WINDOW) return;
    const late = this.late / this.frames, busy = this.cpu / this.frames > BUSY;
    const steady = (late + this.before) / 2;
    this.clear();
    this.before = late;
    // Viele auf einmal oder ueber zwei Fenster hinweg immer wieder welche
    if (late > 0.12 || steady > 0.06) {
      this.calm = 0;
      if (busy || this.at === STEPS.length - 1) return;
      // War die schaerfere Stufe nur ein Versuch, dauert es bis zum naechsten doppelt so lang
      if (this.tried && this.since < 4) this.patience = Math.min(120, this.patience * 2);
      this.move(1);
    } else if (this.at > 0 && this.calm > this.patience) this.move(-1);
  }

  private move(by: number) { this.at += by; this.tried = by < 0; this.since = this.calm = this.before = 0; }
  private clear() { this.frames = this.late = this.cpu = 0; }
}

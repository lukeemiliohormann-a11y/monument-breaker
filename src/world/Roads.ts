import { reachOf, type Vec3 } from '../sim/part';

/** Kantenlaenge einer Zelle. Sehr weites Gelaende kommt mit groeberen aus. */
const CELL = 0.5, WIDE = 0.75;
export interface Box { pos: Vec3; half: Vec3; yaw?: number }

/** Befahrbarer Boden als Raster. Eine Flut vom Fahrzeug aus sagt, was es erreicht und auf welchem Weg. */
export class Roads {
  private readonly nx: number;
  private readonly nz: number;
  private closed: Uint8Array;
  private steps: Int32Array;
  private queue: Int32Array;

  private readonly cell: number;

  constructor([hx, hz]: readonly [number, number], private radius: number, private height: number) {
    this.cell = hx > 115 ? WIDE : CELL;
    this.nx = Math.ceil((2 * hx) / this.cell);
    this.nz = Math.ceil((2 * hz) / this.cell);
    const n = this.nx * this.nz;
    this.closed = new Uint8Array(n);
    this.steps = new Int32Array(n).fill(-1);
    this.queue = new Int32Array(n);
  }

  private ix(x: number) { return Math.max(0, Math.min(this.nx - 1, Math.floor(x / this.cell + this.nx / 2))); }
  private iz(z: number) { return Math.max(0, Math.min(this.nz - 1, Math.floor(z / this.cell + this.nz / 2))); }
  private at(c: number): [number, number] { return [(Math.floor(c / this.nz) - this.nx / 2 + 0.5) * this.cell, ((c % this.nz) - this.nz / 2 + 0.5) * this.cell]; }
  open(x: number, z: number) { return !this.closed[this.ix(x) * this.nz + this.iz(z)]; }

  /** Traegt alles ein, was im Weg steht */
  build(boxes: Iterable<Box>) {
    this.closed.fill(0);
    const r = this.radius;
    for (const { pos, half, yaw } of boxes) {
      if (pos[1] - half[1] > this.height || pos[1] + half[1] < 0.15) continue;
      const [w, , d] = reachOf({ halfExtents: half, yaw }), s = Math.sin(yaw ?? 0), q = Math.cos(yaw ?? 0);
      for (let i = this.ix(pos[0] - w - r); i <= this.ix(pos[0] + w + r); i++) for (let k = this.iz(pos[2] - d - r); k <= this.iz(pos[2] + d + r); k++) {
        const c = i * this.nz + k, [x, z] = this.at(c), u = x - pos[0], v = z - pos[2];
        const dx = Math.max(0, Math.abs(u * q - v * s) - half[0]), dz = Math.max(0, Math.abs(u * s + v * q) - half[2]);
        if (Math.hypot(dx, dz) < r) this.closed[c] = 1;
      }
    }
  }

  /** Schrittzahl zu jeder erreichbaren Zelle. Wer eingeklemmt steht, darf sich erst herausbewegen. */
  flood(x: number, z: number) {
    const { steps, queue, closed, nz } = this, n = steps.length;
    steps.fill(-1);
    const start = this.ix(x) * nz + this.iz(z);
    steps[start] = 0;
    queue[0] = start;
    for (let q = 0, end = 1; q < end; q++) {
      const c = queue[q], k = c % nz;
      for (let d = 0; d < 4; d++) {
        if ((d === 0 && k === nz - 1) || (d === 1 && k === 0)) continue;
        const o = c + (d === 0 ? 1 : d === 1 ? -1 : d === 2 ? nz : -nz);
        if (o < 0 || o >= n || steps[o] >= 0 || (closed[o] && !(closed[c] && steps[c] < 4))) continue;
        steps[o] = steps[c] + 1;
        queue[end++] = o;
      }
    }
  }

  /** Naechste erreichbare freie Zelle im Umkreis, gemessen am Weg der letzten Flut */
  near(x: number, z: number, radius: number) {
    let best: { cell: number; way: number } | null = null;
    for (let i = this.ix(x - radius); i <= this.ix(x + radius); i++) for (let k = this.iz(z - radius); k <= this.iz(z + radius); k++) {
      const c = i * this.nz + k, s = this.steps[c], [cx, cz] = this.at(c);
      if (s < 0 || this.closed[c] || Math.hypot(cx - x, cz - z) > radius || (best && best.way <= s * this.cell)) continue;
      best = { cell: c, way: s * this.cell };
    }
    return best;
  }

  private clear(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (this.cell * 0.4));
    for (let i = 1; i <= n; i++) if (!this.open(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  }

  /** Weg zur Zelle, auf gerade Strecken verkuerzt */
  path(cell: number, x: number, z: number): [number, number][] {
    const raw: [number, number][] = [], { steps, nz } = this;
    for (let c = cell; steps[c] > 0;) {
      raw.push(this.at(c));
      const k = c % nz, s = steps[c] - 1;
      c = k < nz - 1 && steps[c + 1] === s ? c + 1 : k > 0 && steps[c - 1] === s ? c - 1 : steps[c + nz] === s ? c + nz : c - nz;
    }
    raw.reverse();
    const out: [number, number][] = [];
    let from: [number, number] = [x, z];
    for (let i = 0; i < raw.length;) {
      let j = i;
      while (j + 1 < raw.length && this.clear(...from, ...raw[j + 1])) j++;
      from = raw[j];
      out.push(from);
      i = j + 1;
    }
    return out;
  }
}

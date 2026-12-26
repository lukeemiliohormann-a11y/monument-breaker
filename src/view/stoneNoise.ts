import * as THREE from 'three';

/** Kachelbares Rauschen im Raum. RGB traegt die Steigung, A den Wert, deshalb kostet eine Unebenheit nur einen Zugriff. */
export function noiseVolume(size: number) {
  const value = new Float32Array(size ** 3);
  for (const [cells, weight, seed] of [[size / 8, 1, 1], [size / 4, 0.5, 2], [size / 2, 0.26, 3]]) {
    const grid = new Float32Array(cells ** 3);
    let s = seed * 7919;
    for (let i = 0; i < grid.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; grid[i] = (s >>> 8) / 0x7fffff - 1; }
    const lo = new Int32Array(size), hi = new Int32Array(size), mix = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const t = (i * cells) / size, f = t - Math.floor(t);
      lo[i] = Math.floor(t); hi[i] = (lo[i] + 1) % cells; mix[i] = f * f * f * (f * (f * 6 - 15) + 10);
    }
    for (let z = 0, n = 0; z < size; z++) for (let y = 0; y < size; y++) {
      const a = (lo[z] * cells + lo[y]) * cells, b = (lo[z] * cells + hi[y]) * cells, c = (hi[z] * cells + lo[y]) * cells, d = (hi[z] * cells + hi[y]) * cells;
      const v = mix[y], w = mix[z];
      for (let x = 0; x < size; x++, n++) {
        const i = lo[x], j = hi[x], u = mix[x];
        const p = grid[a + i] + (grid[a + j] - grid[a + i]) * u, q = grid[b + i] + (grid[b + j] - grid[b + i]) * u;
        const r = grid[c + i] + (grid[c + j] - grid[c + i]) * u, t = grid[d + i] + (grid[d + j] - grid[d + i]) * u;
        value[n] += weight * (p + (q - p) * v + (r + (t - r) * v - (p + (q - p) * v)) * w);
      }
    }
  }
  let top = 0, sum = 0;
  for (const v of value) sum += v;
  sum /= value.length;
  for (const v of value) top = Math.max(top, Math.abs(v - sum));
  const data = new Uint8Array(size ** 3 * 4), wrap = size - 1, byte = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127.5 + 127.5);
  const at = (x: number, y: number, z: number) => value[((z & wrap) * size + (y & wrap)) * size + (x & wrap)];
  for (let z = 0, n = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    data[n++] = byte((at(x + 1, y, z) - at(x - 1, y, z)) / top * 1.4);
    data[n++] = byte((at(x, y + 1, z) - at(x, y - 1, z)) / top * 1.4);
    data[n++] = byte((at(x, y, z + 1) - at(x, y, z - 1)) / top * 1.4);
    data[n++] = byte((at(x, y, z) - sum) / top);
  }
  return data;
}

let shared: THREE.Data3DTexture | null = null;

/** Eine Textur fuer alle Steine, 1 MB, entsteht beim ersten Gebrauch */
export function stoneNoise() {
  if (shared) return shared;
  shared = new THREE.Data3DTexture(noiseVolume(64), 64, 64, 64);
  shared.wrapS = shared.wrapT = shared.wrapR = THREE.RepeatWrapping;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.magFilter = THREE.LinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}

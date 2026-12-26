import * as THREE from 'three';
import { createRng } from '../sim/rng';
import { rod } from './sculpt';
import { box, Solid, turned, type V3 } from './solid';

/**
 * Linde aus Stamm, Aesten, dunklen Laubballen und einzelnen Blaettern davor. Die Blaetter brechen die Kontur auf,
 * die Ballen verdecken den Rest: So braucht die Krone keine durchsichtigen Texturen.
 * `far` ist fuer Baeume hinter dem Zaun, `sparse` zusaetzlich fuer die Reihen, die nur noch als Masse wirken.
 */
export function tree(seed: number, far: boolean, sparse = false) {
  const r = createRng(seed * 977), solid = new Solid(), shade: number[] = [], middle: V3 = [0, 5.6, 0];
  const paint = (c: V3) => { while (shade.length < solid.size * 3) shade.push(...c); };
  const bark: V3 = [0.42, 0.34, 0.27];
  rod(solid, [0, 0, 0], [0, 0.28, 0], 0.27, far ? 5 : 9, 0.19);
  rod(solid, [0, 0.2, 0], [0.04, 3.4, 0.03], 0.19, far ? 5 : 9, 0.14);
  const clumps: { at: V3; r: number }[] = [], n = far ? 5 : 11;
  for (let i = 0; i < n; i++) {
    // Ballen spiralig um die Mitte, oben enger
    const t = (i + 0.5) / n, y = 1 - 2 * t, ring = Math.sqrt(1 - y * y), a = i * 2.4 + r() * 0.6, wide = far ? 1.25 : 1.75 + r() * 0.55;
    clumps.push({ at: [Math.cos(a) * ring * wide, middle[1] + y * (far ? 1.75 : 2.1) + (r() - 0.5) * 0.5, Math.sin(a) * ring * wide], r: far ? 1.55 + r() * 0.35 : 0.85 + r() * 0.55 });
  }
  if (!far) for (const c of clumps.slice(2, 10)) rod(solid, [0.03, 2.5 + r() * 0.9, 0.02], c.at, 0.085, 5, 0.03);
  paint(bark);

  const ico = new THREE.IcosahedronGeometry(1, sparse ? 0 : 1).getAttribute('position'), mid = new THREE.Vector3(...middle), v = new THREE.Vector3(), out = new THREE.Vector3();
  /** Weiche Beleuchtung wie auf einer grossen Kugel, nicht wie auf tausend Blaettern */
  const soft = (p: THREE.Vector3, c: V3): V3 => { out.copy(p).sub(mid).multiplyScalar(0.35).add(v.set(p.x - c[0], p.y - c[1], p.z - c[2]).normalize()).normalize(); return [out.x, out.y, out.z]; };
  /** Innen und unten faellt wenig Licht hin */
  const light = (p: THREE.Vector3) => { const o = Math.min(1, p.distanceTo(mid) / 3), up = Math.min(1, Math.max(0, (p.y - 2.6) / 5)); return 0.34 + 0.42 * o * o + 0.3 * up; };
  const green = (k: number, warm: number): V3 => [k * (0.94 + warm * 0.3), k * (1 + warm * 0.08), k * (0.9 - warm * 0.25)];
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const c of clumps) for (let i = 0; i < ico.count; i += 3) {
    const at = [0, 1, 2].map((k) => {
      q.fromBufferAttribute(ico, i + k);
      const bump = 0.8 + 0.12 * Math.sin(q.x * 5.1 + c.r * 9) * Math.sin(q.y * 4.3 + c.at[0] * 3) * Math.sin(q.z * 4.7);
      p.set(...c.at).addScaledVector(q, c.r * bump * (far ? 1.1 : 0.78));
      const id = solid.add([p.x, p.y, p.z], soft(p, c.at));
      paint(green(light(p) * (far ? 0.86 : 0.4), 0));
      return id;
    });
    solid.tri(at[0], at[1], at[2]);
  }
  const leaves = sparse ? 100 : far ? 190 : 1650, size = sparse ? 0.85 : far ? 0.62 : 0.4, side = new THREE.Vector3(), tip = new THREE.Vector3();
  for (let i = 0; i < leaves; i++) {
    const c = clumps[i % clumps.length], y = 2 * r() - 1, a = r() * Math.PI * 2, ring = Math.sqrt(1 - y * y);
    q.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    p.set(...c.at).addScaledVector(q, c.r * (0.78 + r() * 0.42));
    // Blaetter, die in einem Nachbarballen verschwaenden, wandern nach aussen
    if (clumps.some((o) => o !== c && Math.hypot(p.x - o.at[0], p.y - o.at[1], p.z - o.at[2]) < o.r * 0.72)) p.addScaledVector(v.copy(p).sub(mid).normalize(), 0.55);
    if (p.y < 2.3) p.y = 2.3 + r() * 0.5;
    const s = size * (0.7 + r() * 0.7), n0 = soft(p, c.at);
    // Blaetter liegen wie Schuppen am Ballen und haengen etwas ab, sonst sieht man durch sie hindurch
    tip.set(r() - 0.5, r() - 0.9, r() - 0.5).normalize();
    if (!far) tip.addScaledVector(q, 0.25 - tip.dot(q)).normalize();
    side.crossVectors(tip, q).normalize();
    const k = green(light(p) * (far ? 0.85 + r() * 0.45 : 0.6 + r() * 0.85), r() * r());
    const corner = (l: number, w: number): number => solid.add([p.x + tip.x * l * s + side.x * w * s, p.y + tip.y * l * s + side.y * w * s, p.z + tip.z * l * s + side.z * w * s], n0);
    const at = [corner(-0.55, 0), corner(0.05, 0.42), corner(0.65, 0), corner(0.05, -0.42)];
    solid.quad(at[0], at[1], at[2], at[3]);
    paint(k);
  }
  const geo = solid.build();
  geo.deleteAttribute('aOut');
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  return geo;
}

/** Berliner Kandelaber, 4 m bis zur Haube. Das Glas ist ein eigenes Netz, weil es leuchtet. */
export function lamp() {
  const post = new Solid(), glass = new Solid(), up = (y: number, h: number): V3 => [0, y + h / 2, 0];
  turned(post, [[0.2, 0], [0.2, 0.12], [0.15, 0.16], [0.13, 0.5], [0.16, 0.54], [0.16, 0.6], [0.09, 0.68]], 12, up(0, 0.68));
  turned(post, [[0.06, 0], [0.045, 2.5]], 10, up(0.66, 2.5));
  turned(post, [[0.05, 0], [0.09, 0.05], [0.05, 0.1], [0.05, 0.2], [0.13, 0.32]], 10, up(3.14, 0.32));
  rod(post, [-0.32, 3.1, 0], [0.32, 3.1, 0], 0.018, 6);
  for (const s of [-1, 1]) for (const t of [-1, 1]) rod(post, [s * 0.11, 3.46, t * 0.11], [s * 0.18, 3.98, t * 0.18], 0.014, 5);
  turned(post, [[0.29, 0], [0.27, 0.05], [0.13, 0.2], [0.1, 0.22], [0.1, 0.3], [0.03, 0.36], [0.02, 0.46]], 12, up(3.97, 0.46));
  const ring = (y: number, w: number): V3[] => [[-w, y, w], [w, y, w], [w, y, -w], [-w, y, -w]], low = ring(3.47, 0.1), high = ring(3.97, 0.17);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; glass.flat([low[i], low[j], high[j], high[i]]); }
  return { post: post.build(), glass: glass.build() };
}

/** Parkbank mit Latten und gusseisernen Wangen, laengs der x-Achse, Lehne hinten */
export function bench() {
  const wood = new Solid(), iron = new Solid();
  for (let i = 0; i < 4; i++) box(wood, [0, 0.46, -0.2 + i * 0.13], [0.9, 0.018, 0.052]);
  for (let i = 0; i < 3; i++) box(wood, [0, 0.62 + i * 0.13, -0.3 - i * 0.03], [0.9, 0.05, 0.016]);
  for (const s of [-0.72, 0.72]) {
    rod(iron, [s, 0, 0.22], [s, 0.44, 0.17], 0.026, 6);
    rod(iron, [s, 0, -0.34], [s, 0.45, -0.25], 0.026, 6);
    rod(iron, [s, 0.44, -0.25], [s, 0.96, -0.39], 0.022, 6);
    rod(iron, [s, 0.43, -0.28], [s, 0.43, 0.24], 0.024, 6);
    rod(iron, [s, 0.66, -0.3], [s, 0.66, 0.16], 0.02, 6);
    rod(iron, [s, 0.44, 0.17], [s, 0.66, 0.16], 0.02, 6);
  }
  return { wood: wood.build(), iron: iron.build() };
}

/** Strauch ohne Stamm: Laubballen am Boden mit einzelnen Blaettern davor, etwa 1,5 m hoch */
export function bush(seed: number) {
  const r = createRng(seed * 613), solid = new Solid(), shade: number[] = [], ico = new THREE.IcosahedronGeometry(1, 1).getAttribute('position');
  const paint = (k: number, warm: number) => { while (shade.length < solid.size * 3) shade.push(k * (0.94 + warm * 0.3), k * (1 + warm * 0.08), k * (0.9 - warm * 0.25)); };
  const clumps = Array.from({ length: 5 }, (_, i) => { const a = i * 2.4 + r() * 0.6, d = i ? 0.55 + r() * 0.3 : 0; return { x: Math.cos(a) * d * 1.15, y: 0.5 + r() * 0.35 + (i ? 0 : 0.25), z: Math.sin(a) * d * 0.8, r: 0.5 + r() * 0.18 }; });
  const soft = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y + 0.2, z) || 1; return [x / l, (y + 0.2) / l, z / l]; };
  for (const c of clumps) for (let i = 0; i < ico.count; i += 3) {
    const at = [0, 1, 2].map((k) => {
      const nx = ico.getX(i + k), ny = ico.getY(i + k), nz = ico.getZ(i + k), s = c.r * (0.86 + 0.1 * Math.sin(nx * 6 + c.x * 5) * Math.sin(nz * 5 + ny * 4));
      const y = Math.max(0, c.y + ny * s), id = solid.add([c.x + nx * s, y, c.z + nz * s], soft(nx, ny, nz));
      paint(0.26 + 0.34 * Math.min(1, y / 1.2), 0);
      return id;
    });
    solid.tri(at[0], at[1], at[2]);
  }
  for (let i = 0; i < 230; i++) {
    const c = clumps[i % 5], y = 2 * r() - 0.8, a = r() * Math.PI * 2, up = Math.min(0.98, Math.max(-0.6, y)), ring = Math.sqrt(1 - up * up), n: V3 = [Math.cos(a) * ring, up, Math.sin(a) * ring];
    const k = c.r * (0.82 + r() * 0.35), p: V3 = [c.x + n[0] * k, Math.max(0.08, c.y + n[1] * k), c.z + n[2] * k], s = 0.09 + r() * 0.08;
    // Blatt liegt quer zur Blickrichtung nach aussen
    const t: V3 = [-n[2] + (r() - 0.5), r() - 0.7, n[0] + (r() - 0.5)], l = Math.hypot(...t), u: V3 = [t[0] / l, t[1] / l, t[2] / l], v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const corner = (e: number, f: number) => solid.add([p[0] + (u[0] * e + v[0] * f) * s, p[1] + (u[1] * e + v[1] * f) * s, p[2] + (u[2] * e + v[2] * f) * s], soft(...n));
    const q = [corner(-1.3, 0), corner(0, 0.75), corner(1.4, 0), corner(0, -0.75)];
    solid.quad(q[0], q[1], q[2], q[3]);
    paint((0.45 + 0.5 * Math.min(1, p[1] / 1.2)) * (0.75 + r() * 0.5), r() * r());
  }
  const geo = solid.build();
  geo.deleteAttribute('aOut');
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  return geo;
}

/** Grasbueschel aus einzelnen Halmen, jeder ein Dreieck. Unten dunkel, damit es im Boden wurzelt. */
export function tuft() {
  const r = createRng(71), solid = new Solid(), shade: number[] = [];
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, d = 0.16 * Math.sqrt((i + 0.5) / 16), x = Math.cos(a) * d, z = Math.sin(a) * d, w = 0.006 + r() * 0.004, h = 0.045 + r() * 0.055, yaw = r() * Math.PI, lean = 0.03 + r() * 0.05;
    const c = Math.cos(yaw) * w, s = Math.sin(yaw) * w, ids = [solid.add([x - c, 0, z - s], [0, 1, 0]), solid.add([x + c, 0, z + s], [0, 1, 0]), solid.add([x + Math.cos(a) * lean, h, z + Math.sin(a) * lean], [0, 1, 0])];
    solid.tri(ids[0], ids[1], ids[2]);
    const k = 0.85 + r() * 0.35;
    shade.push(0.6 * k, 0.62 * k, 0.55 * k, 0.6 * k, 0.62 * k, 0.55 * k, 1.35 * k, 1.3 * k, 1.05 * k);
  }
  const geo = solid.build();
  geo.deleteAttribute('aOut');
  geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  return geo;
}

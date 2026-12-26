import * as THREE from 'three';
import { Kit, PAINT as C } from './kit';
import type { V3 } from './solid';

/** Radlader, Blick nach +z, Ursprung am Boden in der Fahrzeugmitte. Vorn und hinten lenken um dasselbe Knickgelenk. */
export const WHEEL = { r: 0.52, wide: 0.36, x: 0.68, back: -0.98, front: 0.82 };
/** Drehpunkte: Hubarm am Vorderwagen, Schaufel am Ende des Arms */
export const BOOM: V3 = [0, 1.2, 0.42];
export const PIN: V3 = [0, -0.78, 1.42];

/** Heck mit Motor und Kabine. Die Kabine ist innen offen, weil der Spieler darin sitzt. */
export function loaderRear() {
  const k = new Kit();
  k.box(C.dark, [0, 0.62, -0.85], [0.78, 0.34, 1.7], 0.04, 0.7, 0.3);
  k.box(C.green, [0, 1.06, -1.22], [1.12, 0.66, 1.04], 0.11, 0.34, 0.1);
  k.box(C.cream, [0, 1.13, -1.22], [1.13, 0.1, 0.92], 0.02, 0.36);
  k.box(C.deep, [0, 1.4, -1.2], [0.8, 0.04, 0.72], 0.015, 0.6, 0.1);
  for (let i = 0; i < 7; i++) k.box(C.dark, [0, 0.86 + i * 0.062, -1.745], [0.74, 0.03, 0.03], 0.006, 0.6, 0.4);
  k.box(C.dark, [0, 0.6, -1.74], [1.3, 0.24, 0.16], 0.04, 0.7, 0.4);
  k.rod(C.steel, [0.36, 1.38, -1.45], [0.36, 1.86, -1.45], 0.045, 0.045, 0.4, 0.8, 16, true);
  k.rod(C.dark, [0.36, 1.38, -1.45], [0.36, 1.62, -1.45], 0.07, 0.07, 0.6, 0.5, 16);
  for (const s of [-1, 1]) {
    // Kotfluegel, Trittstufen und Rueckleuchten
    k.box(C.green, [s * WHEEL.x, 1.13, -0.98], [0.42, 0.045, 0.86], 0.02, 0.36, 0.1);
    k.box(C.green, [s * WHEEL.x, 0.99, -0.5], [0.42, 0.045, 0.3], 0.02, 0.36, 0.1, [0.95, 0, 0]);
    k.box(C.dark, [s * 0.62, 0.42, -0.2], [0.28, 0.035, 0.3], 0.01, 0.8, 0.3);
    k.box(C.dark, [s * 0.6, 0.68, -0.2], [0.26, 0.035, 0.3], 0.01, 0.8, 0.3);
    k.box(C.red, [s * 0.46, 1.0, -1.75], [0.12, 0.07, 0.03], 0.01, 0.3);
  }
  // Kabine: Boden, vier schlanke Holme, Dach
  k.box(C.dark, [0, 0.86, -0.3], [1.1, 0.07, 0.94], 0.02, 0.8, 0.2);
  for (const s of [-1, 1]) {
    k.box(C.green, [s * 0.53, 1.06, -0.32], [0.05, 0.36, 0.86], 0.02, 0.36, 0.1);
    k.rod(C.dark, [s * 0.53, 0.9, 0.15], [s * 0.5, 2.24, 0.02], 0.026, 0.026, 0.5, 0.3, 10);
    k.rod(C.dark, [s * 0.53, 0.9, -0.74], [s * 0.5, 2.24, -0.7], 0.034, 0.034, 0.5, 0.3, 10);
    k.rod(C.dark, [s * 0.525, 1.24, 0.12], [s * 0.525, 1.24, -0.74], 0.016, 0.016, 0.5, 0.3, 8);
  }
  k.box(C.green, [0, 0.98, 0.15], [1.08, 0.2, 0.05], 0.02, 0.36, 0.1);
  k.box(C.cream, [0, 2.28, -0.34], [1.14, 0.09, 0.98], 0.04, 0.36);
  k.box(C.rubber, [0, 2.232, -0.34], [1.02, 0.012, 0.86], 0, 0.95);
  // Arbeitsplatz: Sitz unter der Kamera, Lenkrad und Hebel im Blick
  k.box(C.rubber, [0, 1.02, -0.44], [0.46, 0.1, 0.42], 0.04, 0.9);
  k.box(C.rubber, [0, 1.3, -0.66], [0.42, 0.42, 0.08], 0.04, 0.9);
  k.rod(C.dark, [0, 0.9, 0.08], [0, 1.27, -0.02], 0.03, 0.024, 0.5, 0.3, 10);
  k.add(new THREE.TorusGeometry(0.15, 0.014, 10, 32), C.rubber, 0.6, 0, new THREE.Matrix4().makeRotationX(-Math.PI / 2 + 0.42).setPosition(0, 1.29, -0.03));
  k.box(C.dark, [0, 1.285, -0.03], [0.27, 0.014, 0.035], 0.006, 0.6, 0, [0.42, 0, 0]);
  k.box(C.dark, [0, 1.13, 0.1], [0.5, 0.17, 0.08], 0.03, 0.6, 0.1, [-0.35, 0, 0]);
  k.box(0x0d1512, [0.1, 1.17, 0.052], [0.16, 0.08, 0.01], 0, 0.15, 0, [-0.35, 0, 0]);
  for (const x of [0.32, 0.38]) { k.rod(C.steel, [x, 0.95, -0.1], [x, 1.2, -0.06], 0.008, 0.008, 0.3, 0.8, 8); k.rod(C.rubber, [x, 1.19, -0.062], [x, 1.25, -0.052], 0.018, 0.02, 0.8, 0, 10); }
  return k.build();
}

/** Vorderwagen mit Achse und Hubgeruest, Drehpunkt ist das Knickgelenk im Ursprung */
export function loaderNose() {
  const k = new Kit();
  k.box(C.dark, [0, 0.58, 0.62], [0.62, 0.36, 1.1], 0.04, 0.7, 0.3);
  k.rod(C.steel, [0, 0.42, 0.06], [0, 0.82, 0.06], 0.07, 0.07, 0.35, 0.85, 16);
  for (const s of [-1, 1]) {
    k.box(C.green, [s * 0.25, 0.98, 0.5], [0.07, 0.62, 0.36], 0.02, 0.36, 0.1, [-0.12, 0, 0]);
    k.box(C.green, [s * WHEEL.x, 1.13, 0.78], [0.42, 0.045, 0.7], 0.02, 0.36, 0.1);
    k.box(C.green, [s * WHEEL.x, 1.0, 1.23], [0.42, 0.045, 0.3], 0.02, 0.36, 0.1, [-0.95 + Math.PI, 0, 0]);
    k.rod(C.dark, [s * WHEEL.x, 1.15, 0.6], [s * WHEEL.x, 1.28, 0.6], 0.02, 0.02, 0.5, 0.4, 8);
    k.box(C.dark, [s * WHEEL.x, 1.32, 0.62], [0.14, 0.1, 0.07], 0.02, 0.5, 0.2);
    k.rod(C.dark, [s * 0.17, 0.62, 0.92], [s * 0.17, 0.84, 1.26], 0.042, 0.042, 0.5, 0.4, 12);
  }
  k.rod(C.bright, [-0.36, ...BOOM.slice(1)] as unknown as V3, [0.36, ...BOOM.slice(1)] as unknown as V3, 0.05, 0.05, 0.3, 0.9, 16);
  return k.build();
}

/** Hubarm, Drehpunkt im Ursprung, sitzt bei `BOOM` am Vorderwagen */
export function loaderBoom() {
  const k = new Kit(), bend: V3 = [0, -0.1, 0.86];
  const beam = (s: number, a: V3, b: V3, high: number) => {
    const y = b[1] - a[1], z = b[2] - a[2];
    k.box(C.green, [s * 0.32, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [0.075, high, Math.hypot(y, z) + 0.08], 0.02, 0.36, 0.1, [-Math.atan2(y, z), 0, 0]);
  };
  for (const s of [-1, 1]) { beam(s, [0, 0, -0.02], bend, 0.17); beam(s, bend, PIN, 0.15); }
  k.rod(C.green, [-0.32, -0.3, 1.02], [0.32, -0.3, 1.02], 0.055, 0.055, 0.36, 0.1, 14);
  k.rod(C.dark, [0, 0.06, 0.16], [0, 0.0, 0.8], 0.05, 0.05, 0.5, 0.4, 12);
  k.rod(C.bright, [0, 0.0, 0.8], [0, -0.42, 1.3], 0.026, 0.026, 0.15, 1, 12);
  return k.build();
}

/** Schaufel, Drehpunkt im Ursprung hinten in der Mitte, Boden bei -0.3 */
export const TUB = { half: 0.92, floor: -0.3 };
export function loaderBucket() {
  const k = new Kit(), w = TUB.half * 2, shell: [number, number][] = [[0.14, 0.44], [0.02, 0.12], [0.04, -0.12], [0.2, TUB.floor], [0.86, TUB.floor - 0.03]];
  shell.slice(1).forEach(([z, y], i) => {
    const [z0, y0] = shell[i], l = Math.hypot(z - z0, y - y0), last = i === shell.length - 2;
    k.box(last ? C.steel : C.deep, [0, (y + y0) / 2, (z + z0) / 2], [w, l + 0.02, 0.03], 0.006, last ? 0.35 : 0.5, last ? 0.85 : 0.35, [Math.atan2(z - z0, y - y0), 0, 0]);
  });
  const cheek = new THREE.Shape([...shell, [0.66, 0.12]].map(([z, y]) => new THREE.Vector2(z, y)));
  for (const s of [-1, 1]) {
    k.add(new THREE.ExtrudeGeometry(cheek, { depth: 0.03, bevelEnabled: false }), C.deep, 0.5, 0.35, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(s * TUB.half + 0.015, 0, 0));
    k.box(C.dark, [s * 0.32, 0.02, -0.03], [0.1, 0.24, 0.14], 0.02, 0.5, 0.4);
  }
  k.box(C.cream, [0, 0.45, 0.15], [w, 0.05, 0.05], 0.015, 0.4, 0.1);
  for (let i = 0; i < 8; i++) k.box(C.bright, [-0.8 + (i * 1.6) / 7, TUB.floor - 0.03, 0.9], [0.09, 0.035, 0.18], 0.008, 0.3, 0.95);
  return k.build();
}

/** Ein Rad mit Stollen, Achse entlang x */
export function loaderWheel() {
  const k = new Kit(), { r, wide } = WHEEL, h = wide / 2;
  const tyre: [number, number][] = [[r * 0.55, -h * 0.86], [r * 0.8, -h], [r * 0.93, -h * 0.88], [r * 0.955, -h * 0.5], [r * 0.955, h * 0.5], [r * 0.93, h * 0.88], [r * 0.8, h], [r * 0.55, h * 0.86]];
  k.add(new THREE.LatheGeometry(tyre.map(([x, y]) => new THREE.Vector2(x, y)), 36), C.rubber, 0.95, 0, new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  for (let i = 0; i < 18; i++) for (const s of [-1, 1]) {
    const a = ((i + (s > 0 ? 0.5 : 0)) / 18) * Math.PI * 2, turn = new THREE.Matrix4().makeRotationX(a);
    turn.multiply(new THREE.Matrix4().makeRotationY(s * 0.5).setPosition(s * h * 0.46, r * 0.965, 0));
    k.add(new THREE.BoxGeometry(h * 1.05, r * 0.075, 0.055), C.rubber, 0.95, 0, turn);
  }
  k.rod(C.cream, [-h * 0.62, 0, 0], [h * 0.62, 0, 0], r * 0.56, r * 0.56, 0.4, 0.1, 28);
  for (const s of [-1, 1]) {
    k.rod(C.dark, [s * h * 0.6, 0, 0], [s * h * 0.74, 0, 0], r * 0.24, r * 0.2, 0.5, 0.4, 18);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, y = Math.sin(a) * r * 0.38, z = Math.cos(a) * r * 0.38; k.rod(C.steel, [s * h * 0.6, y, z], [s * h * 0.7, y, z], 0.022, 0.022, 0.35, 0.85, 6); }
  }
  return k.build();
}

/** Scheinwerfer am Vorderwagen */
export function loaderLamps() {
  const k = new Kit();
  for (const s of [-1, 1]) k.rod(0xffffff, [s * WHEEL.x, 1.32, 0.653], [s * WHEEL.x, 1.32, 0.663], 0.042, 0.042, 0.2, 0, 18);
  return k.build();
}

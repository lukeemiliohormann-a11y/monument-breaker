import * as THREE from 'three';
import { Kit, PAINT as C } from './kit';
import type { V3 } from './solid';

/** Kettenlauf: zwei Halbkreise und zwei Geraden, Mitte in halber Hoehe */
export const TRACK = { half: 0.29, r: 0.15, x: 0.335, wide: 0.15, y: 0.165 };
const LOOP = 4 * TRACK.half + 2 * Math.PI * TRACK.r;
/** Punkt auf der Kette nach `t` Metern: [z, y, Winkel] */
export function trackSpot(t: number): V3 {
  const { half, r, y } = TRACK;
  let s = ((t % LOOP) + LOOP) % LOOP;
  if (s < 2 * half) return [half - s, y - r, Math.PI];
  s -= 2 * half;
  if (s < Math.PI * r) { const a = s / r; return [-half - r * Math.sin(a), y - r * Math.cos(a), Math.PI + a]; }
  s -= Math.PI * r;
  if (s < 2 * half) return [-half + s, y + r, 0];
  const a = (s - 2 * half) / r;
  return [half + r * Math.sin(a), y + r * Math.cos(a), a];
}
export const LUGS = 22;
export const lugStep = LOOP / LUGS;

const stadium = (half: number, r: number) => {
  const s = new THREE.Shape();
  s.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.absarc(-half, 0, r, Math.PI / 2, 1.5 * Math.PI, false);
  return s;
};

/** Raeumroboter, etwa einen Meter lang, Blick nach +z, Ursprung am Boden */
export function robotBody() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    const band = new THREE.ExtrudeGeometry(stadium(TRACK.half, TRACK.r - 0.012), { depth: TRACK.wide, bevelEnabled: false, curveSegments: 12 });
    k.add(band, C.rubber, 0.95, 0, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(s * TRACK.x + TRACK.wide / 2, TRACK.y, 0));
    for (const z of [-0.29, 0, 0.29]) {
      k.rod(C.steel, [s * 0.33, TRACK.y, z], [s * (TRACK.x + TRACK.wide / 2 + 0.012), TRACK.y, z], z ? 0.105 : 0.07, z ? 0.105 : 0.07, 0.42, 0.85, 20);
      k.rod(C.dark, [s * 0.33, TRACK.y, z], [s * (TRACK.x + TRACK.wide / 2 + 0.022), TRACK.y, z], 0.035, 0.03, 0.5, 0.6, 10);
    }
    k.box(C.green, [s * 0.33, 0.36, -0.02], [0.19, 0.035, 0.74], 0.014, 0.42, 0.1);
    // Lampenkaesten
    k.box(C.dark, [s * 0.17, 0.52, 0.27], [0.11, 0.08, 0.05], 0.015, 0.5, 0.2);
  }
  k.box(C.dark, [0, 0.24, -0.02], [0.5, 0.2, 0.78], 0.03, 0.7, 0.3);
  k.box(C.cream, [0, 0.45, -0.1], [0.5, 0.24, 0.6], 0.055, 0.36);
  k.box(C.cream, [0, 0.42, 0.22], [0.46, 0.17, 0.14], 0.05, 0.36);
  k.box(C.green, [0, 0.4, -0.1], [0.508, 0.075, 0.52], 0.012, 0.36, 0.1);
  k.box(C.deep, [0, 0.58, -0.14], [0.36, 0.03, 0.4], 0.012, 0.6, 0.1);
  for (let i = 0; i < 5; i++) k.box(C.dark, [0, 0.37 + i * 0.036, -0.402], [0.32, 0.016, 0.02], 0.004, 0.6, 0.4);
  // Mast mit zwei Augen
  k.rod(C.dark, [0, 0.58, -0.02], [0, 0.76, -0.02], 0.022, 0.018, 0.5, 0.5, 12);
  k.box(C.cream, [0, 0.82, -0.02], [0.27, 0.15, 0.14], 0.05, 0.36);
  k.box(C.rubber, [0, 0.82, 0.05], [0.22, 0.1, 0.014], 0.006, 0.14, 0.1);
  k.rod(C.rubber, [-0.2, 0.55, -0.34], [-0.22, 1.02, -0.4], 0.005, 0.002, 0.7, 0, 6);
  // Hydraulik zum Schaufelarm
  for (const s of [-1, 1]) { k.rod(C.dark, [s * 0.225, 0.36, -0.02], [s * 0.225, 0.44, 0.16], 0.022, 0.022, 0.5, 0.4, 10); k.rod(C.bright, [s * 0.225, 0.44, 0.16], [s * 0.225, 0.47, 0.24], 0.012, 0.012, 0.15, 1, 10); }
  return k.build();
}
/** Alles, was leuchtet: Augen und Scheinwerfer */
export function robotLamps() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.rod(0xffffff, [s * 0.056, 0.82, 0.056], [s * 0.056, 0.82, 0.062], 0.026, 0.026, 0.2, 0, 18);
    k.rod(0xffffff, [s * 0.17, 0.52, 0.29], [s * 0.17, 0.52, 0.299], 0.032, 0.032, 0.2, 0, 16);
  }
  return k.build();
}
/** Arm und Schaufel, Drehpunkt im Ursprung; er sitzt bei `ARM` am Roboter */
export const ARM: V3 = [0, 0.5, -0.12];
export function robotArm() {
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.box(C.green, [s * 0.285, -0.03, 0.17], [0.045, 0.075, 0.42], 0.015, 0.4, 0.1, [0.1, 0, 0]);
    k.box(C.green, [s * 0.285, -0.17, 0.43], [0.045, 0.07, 0.3], 0.015, 0.4, 0.1, [0.86, 0, 0]);
    k.rod(C.bright, [s * 0.25, 0, 0], [s * 0.32, 0, 0], 0.032, 0.032, 0.3, 0.9, 14);
  }
  // Schaufel als duennes Blechprofil mit Seitenwangen, vorn eine blanke Schneide
  const shell: [number, number][] = [[0.52, -0.08], [0.5, -0.24], [0.52, -0.36], [0.6, -0.435], [0.98, -0.455]];
  shell.slice(1).forEach(([z, y], i) => {
    const [z0, y0] = shell[i], l = Math.hypot(z - z0, y - y0), last = i === shell.length - 2;
    k.box(last ? C.steel : C.deep, [0, (y + y0) / 2, (z + z0) / 2], [0.8, l + 0.012, 0.018], 0.004, last ? 0.35 : 0.5, last ? 0.85 : 0.35, [Math.atan2(z - z0, y - y0), 0, 0]);
  });
  const cheek = new THREE.Shape([[0.52, -0.08], [0.5, -0.24], [0.52, -0.36], [0.6, -0.435], [0.95, -0.45], [0.86, -0.22]].map(([z, y]) => new THREE.Vector2(z, y)));
  for (const s of [-1, 1]) k.add(new THREE.ExtrudeGeometry(cheek, { depth: 0.016, bevelEnabled: false }), C.deep, 0.5, 0.35, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(s * 0.4 + 0.008, 0, 0));
  for (let i = 0; i < 6; i++) k.box(C.bright, [-0.35 + i * 0.14, -0.455, 1.0], [0.05, 0.022, 0.09], 0.006, 0.3, 0.95);
  return k.build();
}
/** Schutt in einer Schaufel von `w` mal `d` Metern, Ursprung am Schaufelboden. Ohne Angabe passt er zum Roboter. */
export function robotLoad(colors: readonly number[], [w, d, high, size]: readonly number[] = [0.84, 0.52, 0.2, 0.045], count = 34) {
  const k = new Kit(), rnd = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };
  for (let i = 0; i < count; i++) {
    const x = (rnd(i) - 0.5) * w * 0.81, z = (rnd(i + 50) - 0.5) * d * 0.615, r = size * (0.89 + 1.11 * rnd(i + 99)), y = high * (1 - (2 * x / w) ** 2) * (1 - (2 * z / d) ** 2) * (0.4 + 0.6 * rnd(i + 7));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2.3, i * 0.7)), new THREE.Vector3(r, r * 0.72, r * 1.2));
    k.add(new THREE.DodecahedronGeometry(1, 0), colors[i % colors.length], 0.95, 0, m);
  }
  return k.build();
}

/** Drei Stangen mit Klebeband und Zuender, klebt mit der Rueckseite (-z) an der Wand */
export function dynamite(k = new Kit(), scale = 1) {
  const u = (...p: number[]) => p.map((v) => v * scale) as unknown as V3;
  for (const [x, z] of [[-0.036, 0], [0.036, 0], [0, 0.032]]) {
    k.rod(C.red, u(x, -0.11, z), u(x, 0.11, z), 0.0175 * 2 * scale * 0.55, 0.0175 * 2 * scale * 0.55, 0.72, 0, 18);
    for (const y of [-0.112, 0.112]) k.rod(C.cream, u(x, y - 0.002, z), u(x, y + 0.002, z), 0.015 * scale, 0.015 * scale, 0.9, 0, 14);
  }
  // Klebeband liegt straff um alle drei Stangen
  const band = new THREE.Shape(), r = 0.0207 * scale, a = Math.PI + Math.atan2(0.036, 0.032);
  band.absarc(-0.036 * scale, 0, r, Math.PI / 2, a, false);
  band.absarc(0, -0.032 * scale, r, a, 3 * Math.PI - a, false);
  band.absarc(0.036 * scale, 0, r, 3 * Math.PI - a, 2.5 * Math.PI, false);
  for (const y of [-0.055, 0.055]) k.add(new THREE.ExtrudeGeometry(band, { depth: 0.03 * scale, bevelEnabled: false, curveSegments: 10 }), C.tape, 0.35, 0, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, (y - 0.015) * scale, 0));
  k.box(C.dark, u(0, 0.0, 0.062), u(0.066, 0.05, 0.034), 0.006 * scale, 0.4, 0.1);
  k.box(0x0d1512, u(-0.006, 0.004, 0.0795), u(0.036, 0.022, 0.002), 0, 0.12);
  k.tube(C.wire, [u(0.02, 0.02, 0.07), u(0.034, 0.08, 0.066), u(0.02, 0.135, 0.03), u(0, 0.118, 0.026)], 0.0028 * scale, 0.5, 0, 16, 6);
  k.tube(C.red, [u(-0.02, 0.02, 0.07), u(-0.05, 0.09, 0.05), u(-0.045, 0.14, 0.012), u(-0.036, 0.115, 0)], 0.0028 * scale, 0.5, 0, 16, 6);
  return k;
}
/** Wo die Leuchte des Zuenders sitzt */
export const LED: V3 = [0.023, 0.004, 0.081];

/** Hohlladung mit Leitwerk, Spitze nach -z wie in der Hand */
export function warhead(k = new Kit(), z = 0) {
  k.lathe(C.war, [[0.0, 0.275], [0.006, 0.272], [0.012, 0.25], [0.02, 0.236], [0.046, 0.16], [0.054, 0.135], [0.054, 0.1], [0.044, 0.07], [0.026, 0.03], [0.022, 0], [0.022, -0.2], [0, -0.2]], [0, 0, z], 0.5, 0.15);
  k.lathe(C.steel, [[0, 0.288], [0.0065, 0.286], [0.0075, 0.262], [0, 0.262]], [0, 0, z], 0.3, 0.9, 14);
  k.lathe(C.cream, [[0.0548, 0.112], [0.0548, 0.12]], [0, 0, z], 0.5);
  return k;
}
export function rocket() {
  const k = warhead();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78, m = new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0.055, 0, 0.16));
    k.add(new THREE.BoxGeometry(0.07, 0.003, 0.06), C.steel, 0.35, 0.8, m);
  }
  return k.build();
}

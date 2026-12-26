import * as THREE from 'three';
import { Kit } from './kit';
import type { V3 } from './solid';
import { stoneNoise } from './stoneNoise';

/** Arbeitshandschuh: graues Gestrick, Kuppen und Innenhand in dunkles Gummi getaucht */
const KNIT = 0x7b8287, DIP = 0x202325, SEAM = 0x3a4046;

/** Schlauch mit eigener Dicke je Stuetzpunkt und runder Kuppe am Ende */
function finger(points: readonly V3[], radii: readonly number[], around = 14, steps = 22) {
  const way = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), { normals, binormals, tangents } = way.computeFrenetFrames(steps), pos: number[] = [], index: number[] = [], at = new THREE.Vector3(), out = new THREE.Vector3();
  const rings: [THREE.Vector3, number, number][] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(t)), f = t - k;
    return [way.getPointAt(i / steps), radii[k] + (radii[k + 1] - radii[k]) * f * f * (3 - 2 * f), i];
  });
  const tip = rings[steps];
  for (let j = 1; j <= 5; j++) { const a = (j / 5) * (Math.PI / 2) * 0.995; rings.push([tip[0].clone().addScaledVector(tangents[steps], Math.sin(a) * tip[1]), Math.cos(a) * tip[1], steps]); }
  rings.forEach(([p, r, i], n) => {
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      at.copy(p).add(out.copy(normals[i]).multiplyScalar(Math.cos(a) * r).addScaledVector(binormals[i], Math.sin(a) * r));
      pos.push(at.x, at.y, at.z);
      if (n) { const a0 = (n - 1) * around + j, a1 = (n - 1) * around + ((j + 1) % around); index.push(a0, a1, a0 + around, a1, a1 + around, a0 + around); }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Taucht alles links und unten in Gummi. Die Kante liegt schraeg ueber den Fingern, wie bei einem echten Tauchrand. */
function dipped(geo: THREE.BufferGeometry) {
  const p = geo.getAttribute('position'), color = geo.getAttribute('color'), stuff = geo.getAttribute('aStuff'), dark = new THREE.Color(DIP), own = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), thumb = y > 0.004 && z < 0.03;
    const edge = thumb ? (-0.002 - x + (0.004 - z) * 0.55) * 90 : (0.031 - x - (y + 0.012) * 0.55 - Math.max(0, z - 0.03) * 0.9 + 0.0015 * Math.sin(z * 420)) * 260;
    const k = Math.max(0, Math.min(1, edge));
    own.fromBufferAttribute(color as THREE.BufferAttribute, i).lerp(dark, k);
    color.setXYZ(i, own.r, own.g, own.b);
    stuff.setX(i, 0.95 - 0.42 * k);
  }
  return geo;
}

/** Rechte Faust um einen Stiel entlang z: Handruecken rechts, Finger unten herum, Kuppen links, Daumen obenauf */
export function fist() {
  const kit = new Kit();
  const ball = (x: number, y: number, z: number, a: number, b: number, c: number, hex: number) => kit.add(new THREE.SphereGeometry(1, 28, 20), hex, 0.82, 0, new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z));
  ball(0.024, -0.022, 0.016, 0.024, 0.032, 0.05, KNIT);
  ball(0.016, -0.016, 0.044, 0.026, 0.028, 0.036, KNIT);
  for (let i = 0; i < 4; i++) {
    const z = -0.03 + i * 0.0208, s = [1, 1.04, 1, 0.86][i], lag = i * 0.0012;
    kit.add(finger([[0.028, 0.004 - lag, z + 0.012], [0.041, -0.012, z], [0.034, -0.036, z - 0.001], [0.008, -0.045 * s, z], [-0.018, -0.034, z + 0.001], [-0.024, -0.014, z + 0.002], [-0.015, 0.002, z + 0.002]], [0.0105 * s, 0.0128 * s, 0.0112 * s, 0.0118 * s, 0.0104 * s, 0.0106 * s, 0.0094 * s]), KNIT, 0.82);
  }
  // Daumen mit Ballen, liegt oben auf dem Stiel
  kit.add(finger([[0.022, -0.012, 0.066], [0.016, 0.006, 0.042], [0.004, 0.0175, 0.014], [-0.006, 0.0185, -0.012], [-0.011, 0.0145, -0.032]], [0.0155, 0.0165, 0.013, 0.0128, 0.0102], 16), KNIT, 0.8);
  // Naht und Knoechelschutz
  kit.add(finger([[0.046, -0.004, -0.028], [0.0515, -0.013, -0.006], [0.0515, -0.013, 0.014], [0.046, -0.006, 0.036]], [0.0052, 0.0072, 0.0072, 0.005], 10), DIP, 0.7);
  kit.tube(SEAM, [[0.036, 0.008, 0.05], [0.038, 0.007, 0.03], [0.034, 0.009, 0.01]], 0.0009, 0.9);
  return dipped(kit.build());
}

/** Stulpe und Aermel, von der Faust nach hinten unten */
export function cuff() {
  const kit = new Kit(), turn = new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.3).setPosition(0.014, 0.0, 0.0);
  const round = (profile: readonly (readonly [number, number])[], hex: number, rough: number) => kit.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 36).scale(1.06, 1, 0.86), hex, rough, 0, turn);
  round([[0.024, 0.0], [0.028, 0.016], [0.031, 0.03], [0.0355, 0.05], [0.0385, 0.066], [0.0395, 0.07], [0.0375, 0.072], [0.03, 0.07]], KNIT, 0.82);
  round([[0.0322, 0.032], [0.0334, 0.034], [0.0345, 0.042], [0.0335, 0.0445]], SEAM, 0.7);
  // Stoff in Falten
  round([[0.031, 0.064], ...Array.from({ length: 34 }, (_, i): [number, number] => [0.0345 + i * 0.0004 + 0.0011 * Math.sin(i * 1.15) + 0.0007 * Math.sin(i * 2.3 + 1), 0.066 + i * 0.0052])], 0x39424a, 0.95);
  return kit.build();
}

/** Gestrick mit Maschen, Gummi mit feiner Narbung. Welches von beiden es ist, sagt die Rauheit je Ecke. */
export function gloveMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: stoneNoise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aStuff; varying vec3 vSkin; varying float vKnit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = position; vKnit = smoothstep(0.62, 0.86, aStuff.x);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; uniform sampler3D uNoise; varying vec3 vSkin; varying float vKnit; vec3 weave;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 pore = texture(uNoise, vSkin * 60.0) * 2.0 - 1.0, dirt = texture(uNoise, vSkin * 6.0 + 0.4) * 2.0 - 1.0;
        // Maschen laufen als feine Rippen quer zum Finger, jede zweite Reihe versetzt
        float row = vSkin.z * 2300.0, stitch = sin(row) * sin((vSkin.x + vSkin.y) * 1500.0 + 1.57 * sign(sin(row * 0.5)));
        float fine = 1.0 - smoothstep(0.5, 2.2, fwidth(row));
        diffuseColor.rgb *= mix(1.0 + 0.25 * pore.a, (1.0 + 0.20 * stitch * fine + 0.10 * pore.a) * mix(1.0, 0.78, smoothstep(-0.1, 0.8, dirt.a)), vKnit);
        // Steinstaub auf dem Gummi
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.32, 0.26), 0.35 * (1.0 - vKnit) * smoothstep(-0.1, 0.7, dirt.a + 0.5 * pore.a));
        weave = mix(pore.rgb * 0.28, vec3(cos(row) * 0.35 * fine) * vec3(0.2, 0.2, 1.0) + pore.rgb * 0.08, vKnit);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.55, 0.95, vKnit);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(weave, 0.0)).xyz);');
  };
  return mat;
}

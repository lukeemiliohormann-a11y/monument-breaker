import * as THREE from 'three';
import { createRng } from '../sim/rng';
import type { Site } from '../world/site';
import type { Look, Place } from './looks';

/**
 * Zwei Rasenstuecke wandern mit der Kamera: nah fein gebogene Halme, dahinter breitere aus je einem Dreieck, die am Rand auslaufen.
 * `tile` ist die Kantenlaenge, `rows` die Bueschel je Kante, `from` und `to` der Bereich in Metern um den Spieler.
 */
const RINGS = {
  nah: { tile: 9.6, rows: 32, blades: 26, bows: 2, wide: 1, from: -1, to: 4.6 },
  fern: { tile: 27, rows: 58, blades: 16, bows: 1, wide: 2.6, from: 3.6, to: 13.2 },
} as const;
export type Ring = keyof typeof RINGS;

/** Halbmesser der Rasenkreise um die Ulmen in der Halle */
export const BED = 2.6;
export const elms = (s: Site) => s.props.filter((p) => p.kind === 'ulme').map((p) => [p.pos[0], p.pos[2]] as const);

/** Wo Wiese liegt: positiv innen, in Metern bis zur Kante. Dieselben Masken wie in `ground.ts`. */
const LAWN: Record<Place, (s: Site) => string> = {
  platz: (s) => `
    float ax = abs(p.x), beside = max(ax - ${s.plaza[0].toFixed(1)}, abs(p.y) - ${s.plaza[1].toFixed(1)}), outer = max(ax - ${s.half[0].toFixed(1)}, abs(p.y) - ${s.half[1].toFixed(1)});
    return outer > 0.0 ? min(-14.0 - p.y, max(ax - 10.5, p.y)) : beside;`,
  park: (s) => `
    float square = max(abs(p.x) - ${s.plaza[0].toFixed(1)}, abs(p.y) - ${s.plaza[1].toFixed(1)}), path = max(abs(p.x) - 2.4, ${s.exit && s.exit.z < 0 ? '' : '-'}p.y);
    return min(min(square, path), abs(length(p) - 38.0) - 1.6);`,
  hyde: (s) => `
    float square = max(abs(p.x) - ${s.plaza[0].toFixed(1)}, abs(p.y) - ${s.plaza[1].toFixed(1)}), path = max(abs(p.x) - 2.4, -p.y), bed = -1.0;
    ${elms(s).map(([x, z]) => `bed = max(bed, ${BED.toFixed(1)} - length(p - vec2(${x.toFixed(2)}, ${z.toFixed(2)})));`).join(' ')}
    return max(min(square, path), bed);`,
};

/** Dieselbe Maske fuer den Prozessor: Ueber null waechst Wiese */
function lawnAt(place: Place, s: Site, a: number, b: number) {
  const beside = Math.max(Math.abs(a) - s.plaza[0], Math.abs(b) - s.plaza[1]);
  if (place === 'hyde') return Math.max(Math.min(beside, Math.max(Math.abs(a) - 2.4, -b)), ...elms(s).map(([x, z]) => BED - Math.hypot(a - x, b - z)));
  if (place === 'park') return Math.min(beside, Math.max(Math.abs(a) - 2.4, s.exit && s.exit.z < 0 ? b : -b), Math.abs(Math.hypot(a, b) - 38) - 1.6);
  const outer = Math.max(Math.abs(a) - s.half[0], Math.abs(b) - s.half[1]);
  return outer > 0 ? Math.min(-14 - b, Math.max(Math.abs(a) - 10.5, b)) : beside;
}
/** Liegt um (x, z) herum irgendwo Wiese in Reichweite? */
export function nearLawn(place: Place, s: Site, x: number, z: number, reach: number) {
  for (let i = 0; i < 25; i++) { const r = i ? reach * (0.35 + 0.65 * (i % 3) / 2) : 0, a = i * 2.4; if (lawnAt(place, s, x + Math.cos(a) * r, z + Math.sin(a) * r) > 0) return true; }
  return false;
}

/** Ein Bueschel aus einzelnen gebogenen Halmen. Unten dunkel, an der Spitze hell. */
export function blades(ring: Ring) {
  const { blades: count, bows, wide: broad, tile, rows } = RINGS[ring], spread = (tile / rows) * 0.64;
  const r = createRng(417), pos: number[] = [], nor: number[] = [], tone: number[] = [], index: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + r(), d = spread * Math.sqrt((i + 0.5) / count), x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = r() * Math.PI * 2;
    const h = 0.035 + r() * 0.05 + (r() > 0.9 ? 0.035 : 0), w = (0.0017 + r() * 0.0014) * broad, bend = h * (0.25 + r() * 0.75), dry = r() > 0.9, k = 0.8 + r() * 0.4;
    const c = Math.cos(yaw), s = Math.sin(yaw), first = pos.length / 3;
    for (let j = 0; j <= bows; j++) {
      const t = j / bows, y = h * (t - 0.18 * t * t), out = bend * t * t, wide = w * (1 - t * t * 0.9), up = 0.5 + 0.5 * t;
      const light = k * (0.38 + 0.95 * t), hue = dry ? [1.5, 1.2, 0.95] : [0.94 + 0.14 * t, 1, 0.9 - 0.15 * t];
      for (const e of j === bows ? [0] : [-1, 1]) {
        pos.push(x + c * out - s * wide * e, y, z + s * out + c * wide * e);
        // Die Normale zeigt nach oben und nur wenig zur Seite, sonst flimmert die Wiese
        const nx = -s * e * 0.25 + c * 0.2, nz = c * e * 0.25 + s * 0.2, l = Math.hypot(nx, up + 0.4, nz);
        nor.push(nx / l, (up + 0.4) / l, nz / l);
        tone.push(light * hue[0], light * hue[1], light * hue[2]);
      }
    }
    for (let j = 0; j < bows - 1; j++) { const p = first + 2 * j; index.push(p, p + 1, p + 3, p, p + 3, p + 2); }
    index.push(first + 2 * bows - 2, first + 2 * bows - 1, first + 2 * bows);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  geo.setIndex(index);
  return geo;
}

/**
 * Halme rund um den Spieler. Das Stueck Wiese kachelt sich endlos und wandert in Kachelschritten mit,
 * deshalb steht jeder Halm fest am Boden, obwohl nur wenige Meter gezeichnet werden.
 */
export function createTurf(look: Look, site: Site, wind: { value: number }, ring: Ring) {
  const { tile, rows, from, to } = RINGS[ring];
  const mat = new THREE.MeshStandardMaterial({ color: look.colors.meadow, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  mat.envMapIntensity = 0.6;
  mat.defines = { ...mat.defines, TURF: '', [look.place.toUpperCase()]: '' };
  const lawn = LAWN[look.place](site), sun = new THREE.Vector3(...look.sun.dir).normalize();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWind: wind, uSun: { value: sun }, uGlow: { value: new THREE.Color(look.colors.glow) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        uniform float uWind; varying vec3 vWorld; varying float vTip;
        float lawnAt(vec2 p) {${lawn}
        }
        float th(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 seat = instanceMatrix[3].xz, home = seat + ${tile.toFixed(1)} * floor((cameraPosition.xz - seat) / ${tile.toFixed(1)} + 0.5);
        float far = distance(home, cameraPosition.xz), luck = th(floor(home * 3.0));
        // Hoch und dicht in Flecken, am Wegrand kurz, zum Rand des Stuecks hin laeuft es aus
        float grown = smoothstep(0.02, 0.45, lawnAt(home) - ${(ring === 'fern' ? 0.22 : 0.08).toFixed(2)} + 0.12 * (luck - 0.5)) * (0.7 + 0.6 * luck) * (1.0 - smoothstep(${(to * 0.62).toFixed(2)}, ${to.toFixed(2)}, far + 0.3 * luck)) * smoothstep(${from.toFixed(2)}, ${(from + 1).toFixed(2)}, far);
        vTip = position.y * 14.0;
        transformed.y *= grown;
        // Wind, Fuesse und Versatz gelten in der Welt, das Bueschel selbst ist gedreht und skaliert
        mat3 turn = mat3(instanceMatrix); vec3 blade = turn * transformed;
        float sway = sin(uWind * 1.6 + home.x * 0.8 + home.y * 0.5) + 0.5 * sin(uWind * 3.7 + home.x * 2.1);
        blade.xz += position.y * position.y * vec2(sway, 0.7 * sway) * 1.7;
        // Unter den Fuessen legt es sich zur Seite
        vec2 off = home + blade.xz - cameraPosition.xz; float press = 1.0 - smoothstep(0.12, 0.5, length(off));
        blade.xz += normalize(off + vec2(1e-4)) * press * position.y * 0.9;
        blade.y *= 1.0 - 0.75 * press;
        // Wo nichts waechst, faellt der Halm auf einen Punkt zusammen
        blade *= step(0.03, grown);
        blade.xz += home - seat;
        transformed = transpose(turn) * blade / dot(turn[0], turn[0]);
        vWorld = (instanceMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun; uniform vec3 uGlow; varying vec3 vWorld; varying float vTip;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float against = pow(max(dot(normalize(vWorld - cameraPosition), uSun), 0.0), 2.0);
        totalEmissiveRadiance += diffuseColor.rgb * uGlow * clamp(vTip, 0.0, 1.0) * (0.10 + 0.8 * against);`);
  };
  const mesh = new THREE.InstancedMesh(blades(ring), mat, rows * rows), r = createRng(88), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(), tint = new THREE.Color(), step = tile / rows;
  for (let i = 0; i < rows * rows; i++) {
    const x = ((i % rows) + 0.5 + (r() - 0.5) * 0.9) * step - tile / 2, z = (Math.floor(i / rows) + 0.5 + (r() - 0.5) * 0.9) * step - tile / 2, k = 0.86 + r() * 0.28;
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, r() * Math.PI * 2), size.setScalar(0.85 + r() * 0.4)));
    mesh.setColorAt(i, tint.setRGB(k * (0.94 + r() * 0.16), k, k * 0.92));
  }
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const matrices = mesh.instanceMatrix, tints = mesh.instanceColor!, all = matrices.array.slice(), hues = tints.array.slice();
  let last = '';
  /** Laesst Bueschel weg, die ausser Reichweite, neben der Wiese oder hinter dem Spieler stehen. `dx, dz` ist die Blickrichtung am Boden. */
  const thin = (x: number, z: number, dx: number, dz: number) => {
    const key = `${x.toFixed(2)} ${z.toFixed(2)} ${dx.toFixed(2)} ${dz.toFixed(2)}`;
    if (key === last) return;
    last = key;
    let n = 0;
    if (nearLawn(look.place, site, x, z, to)) for (let i = 0; i < rows * rows; i++) {
      const sx = all[i * 16 + 12], sz = all[i * 16 + 14], hx = sx + tile * Math.floor((x - sx) / tile + 0.5) - x, hz = sz + tile * Math.floor((z - sz) / tile + 0.5) - z, far = Math.hypot(hx, hz);
      // Nah bleibt alles stehen, weil man beim Blick nach unten auch hinter die eigenen Fuesse sieht
      if (far > to || far < from - 0.05 || (far > 2.6 && hx * dx + hz * dz < far * 0.3) || lawnAt(look.place, site, x + hx, z + hz) < -0.1) continue;
      for (let k = 0; k < 16; k++) matrices.array[n * 16 + k] = all[i * 16 + k];
      for (let k = 0; k < 3; k++) tints.array[n * 3 + k] = hues[i * 3 + k];
      n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    for (const [buffer, wide] of [[matrices, 16], [tints, 3]] as const) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, n * wide); buffer.needsUpdate = true; }
  };
  matrices.setUsage(THREE.DynamicDrawUsage);
  tints.setUsage(THREE.DynamicDrawUsage);
  return { mesh, thin };
}

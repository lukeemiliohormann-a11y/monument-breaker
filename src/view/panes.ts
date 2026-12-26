import * as THREE from 'three';
import type { StructuralPart } from '../sim/statics/StructuralGraph';
import { createBlockMaterial } from './blockMaterial';
import type { Look } from './looks';

/** Klares Glas aus demselben Shader wie die Quader: Kanten und Risse decken, die Flaeche laesst durchsehen */
export function createGlass() {
  const mat = createBlockMaterial(), base = mat.onBeforeCompile;
  Object.assign(mat, { transparent: true, opacity: 0.3, depthWrite: false, roughness: 0.12 });
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    const crack = 'clamp(max(crack, fine), 0.0, 1.0));';
    if (!s.fragmentShader.includes(crack)) throw new Error('Risse im Glas: Stelle im Shader fehlt');
    s.fragmentShader = s.fragmentShader.replace(crack, `${crack}\ndiffuseColor.a = mix(diffuseColor.a, 0.94, clamp(max(crack, fine), 0.0, 1.0));`);
  };
  mat.customProgramCacheKey = () => 'glas';
  return mat;
}

/**
 * Glas im fertigen Aussehen. Von vorn fast unsichtbar, flach angesehen spiegelt es den Himmel. Fensterglas (`cut` falsch) zeigt die
 * Sprossen zwischen Tafeln von 49 x 10 Zoll, jede Tafel sitzt etwas schief und blitzt deshalb fuer sich. Geschliffenes Glas ist dichter und getoent.
 */
export function createCrystal(look: Look, cut = false) {
  const mat = createBlockMaterial(), base = mat.onBeforeCompile;
  Object.assign(mat, { transparent: true, depthWrite: false, roughness: cut ? 0.1 : 0.05, envMapIntensity: cut ? 1.5 : 1.15 });
  mat.defines = { ...mat.defines, CRYSTAL: '', ...(cut && { CUT: '' }), SHEEN: cut ? '3.2' : '2.1' };
  // Eine Tafel spiegelt an beiden Seiten, das Material rechnet nur mit einer
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    s.uniforms.uSash = { value: new THREE.Color(look.colors.weiss) };
    const put = (what: string, by: string) => { if (!s.fragmentShader.includes(what)) throw new Error(`Glas: Stelle im Shader fehlt: ${what}`); s.fragmentShader = s.fragmentShader.replace(what, by); };
    put('uniform vec3 uOrange;', 'uniform vec3 uOrange; uniform vec3 uSash; float body; vec2 askew;');
    put('vec3 an = abs(vFace);', `body = 0.10; askew = vec2(0.0);
        vec3 an = abs(vFace);`);
    put('float edge = min(toEdge.x, toEdge.y);', 'float edge = 1.0;');
    put('diffuseColor.rgb *= 0.93 + 0.10 * vnoise(sp * 9.0) + 0.05 * vnoise(sp * 47.0);', `
        #ifdef CUT
          body = 0.46;
        #else
          diffuseColor.rgb *= vec3(0.62, 0.78, 0.72);
          // Die Tafeln stehen hochkant an der Wand und laufen im Dach mit dem Bogen
          vec2 lie = (an.y > 0.5 ? vBlock.zx : uv2) / vec2(0.254, 1.245), wide = fwidth(lie), apart = 0.5 - abs(fract(lie) - 0.5);
          askew = h22(floor(lie) + vMark.z * 31.0) - 0.5;
          vec2 half2 = vec2(0.043, 0.006), line2 = (1.0 - smoothstep(half2 - 0.5 * wide, half2 + 0.5 * wide, apart)) * min(vec2(1.0), 2.0 * half2 / wide);
          // Aus der Ferne bleibt von den Sprossen ein gleichmaessiger heller Schleier
          line2 = mix(line2, 2.0 * half2, smoothstep(0.35, 0.8, wide));
          float sash = max(line2.x, line2.y);
          // Staub und Regen sammeln sich am unteren Rand der Tafeln
          body += 0.05 * vnoise(sp * 1.7) + 0.06 * smoothstep(0.35, 0.0, fract(lie.y)) * vnoise(sp * vec2(23.0, 5.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, uSash, sash);
          body = max(body, sash);
        #endif`);
    put('clamp(max(crack, fine), 0.0, 1.0));', 'clamp(max(crack, fine), 0.0, 1.0)); body = mix(body, 0.94, clamp(max(crack, fine), 0.0, 1.0));');
    put('#include <normal_fragment_maps>', 'normal = normalize(normal + 0.028 * vec3(askew, 0.0));');
    put('#include <opaque_fragment>', `
        float mirror = 0.085 + 0.915 * pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 5.0), through = (1.0 - mirror) * (1.0 - body);
        vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular * SHEEN, own = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        diffuseColor.a = clamp(max(1.0 - through, max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g)), 0.02, 1.0);
        gl_FragColor = vec4((shine + own * body + totalEmissiveRadiance) / diffuseColor.a, diffuseColor.a);`);
  };
  mat.customProgramCacheKey = () => `kristall:${cut}`;
  return mat;
}

/** Ein Stueck einer Zeichnung: Mitte im Bauteil, Drehung um z, Groesse */
export interface Slat { x: number; y: number; z: number; turn: number; w: number; h: number; d: number }

/** Schraeg liegende Bogenstuecke stehen im Bauplan als Quader und werden hier gerade gerueckt */
export function lay(p: Pick<StructuralPart, 'bend' | 'halfExtents'>): Slat {
  const [a, b, c] = p.halfExtents;
  if (!p.bend) return { x: 0, y: 0, z: 0, turn: 0, w: 2 * a, h: 2 * b, d: 2 * c };
  const { turn, length, thick, out } = p.bend;
  return { x: -Math.sin(turn) * out, y: Math.cos(turn) * out, z: 0, turn, w: length, h: thick, d: 2 * c };
}

/** Scheiben eines Glasfelds und seine Sprossen im Raster von 8 Fuss */
export function glazing(p: Pick<StructuralPart, 'bend' | 'halfExtents' | 'label'>): { panes: Slat[]; bars: Slat[] } {
  const [a, b, c] = p.halfExtents, whole = lay(p), panes: Slat[] = [whole], bars: Slat[] = [];
  const side = p.label === 'faecher-l' ? -1 : p.label === 'faecher-r' ? 1 : 0;
  if (side) {
    // Viertelkreis aus schmalen Streifen, darin Speichen und zwei Boegen
    const R = 2 * a, foot = -b, hub = -side * a, n = 14, top = Math.min(1, (2 * b) / R);
    panes.length = 0;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, h = R * Math.sqrt(1 - u * u) * top;
      panes.push({ x: hub + side * u * R, y: foot + h / 2, z: 0, turn: 0, w: R / n, h, d: 2 * c });
    }
    const at = (t: number, r: number) => [hub + side * Math.cos(t) * r, foot + Math.sin(t) * r * top] as const;
    const bar = (p0: readonly [number, number], p1: readonly [number, number], thick: number) => bars.push({
      x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, z: 0, turn: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), w: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), h: thick, d: 0.16,
    });
    for (let i = 0; i <= 6; i++) { const t = (i / 6) * (Math.PI / 2) * 0.985; bar(at(t, R * 0.3), at(t, R * 0.97), 0.14); }
    for (const r of [0.3, 0.64, 0.985]) for (let i = 0; i < 8; i++) bar(at((i / 8) * (Math.PI / 2), R * r), at(((i + 1) / 8) * (Math.PI / 2), R * r), 0.18);
    return { panes, bars };
  }
  if (p.bend) { for (const t of [-1, 1]) if (c > 2) bars.push({ ...whole, z: (t * c) / 1.5 * 0.5, d: 0.07, h: whole.h + 0.05 }); return { panes, bars }; }
  const alongX = a > c;
  for (const t of [-1, 1]) { const at = (t * 2 * (alongX ? a : c)) / 6; bars.push({ x: alongX ? at : 0, y: 0, z: alongX ? 0 : at, turn: 0, w: alongX ? 0.07 : 2 * a + 0.06, h: 2 * b, d: alongX ? 2 * c + 0.06 : 0.07 }); }
  return { panes, bars };
}

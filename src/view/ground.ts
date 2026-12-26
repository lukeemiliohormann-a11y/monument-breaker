import * as THREE from 'three';
import type { Site } from '../world/site';
import type { Look, Place } from './looks';
import { PHOTO_GLSL, surfaceUniforms } from './photos';
import { stoneNoise } from './stoneNoise';
import { BED, elms } from './turf';
import { PALAST } from '../sim/buildings/kristallpalast';

/** Was neben dem Pflaster liegt, je Ort. Rechnet mit `beside` (Farbe gegen die Grundfarbe), `line` (Fugen), `cell` (Zufallszahl je Platte) und `plaza`. */
const BESIDE: Record<Place, (site: Site) => string> = {
  platz: (site) => `
          // Ausserhalb des Zauns: Gehwege und Fahrbahn vor den Haeusern, Strasse und Tiergarten hinter dem Tor
          float ax = abs(vW.x), outer = step(0.0, max(ax - ${site.half[0].toFixed(1)}, abs(vW.z) - ${site.half[1].toFixed(1)}));
          float street = outer * max(step(-14.0, vW.z), step(ax, 10.5) * step(vW.z, 0.0)), drive = max(step(vW.z, 0.0) * step(ax, 9.0), step(37.0, vW.z) * step(26.0, ax) * step(ax, 34.0));
          float walk = outer * step(37.0, vW.z) * step(ax, 13.0);
          vec2 sett = vW.xz * vec2(7.0, 7.0) + vec2(0.5 * mod(floor(vW.z * 7.0), 2.0), 0.0), sf = abs(fract(sett) - 0.5), sw = fwidth(sett);
          float cobble = max(smoothstep(0.40 - sw.x, 0.46, sf.x), smoothstep(0.40 - sw.y, 0.46, sf.y)) * (1.0 - smoothstep(0.25, 0.9, max(sw.x, sw.y)));
          vec3 kerb = vec3(0.80, 0.79, 0.77) * (0.92 + 0.16 * gh(floor(sett))) * (1.0 - 0.42 * cobble);
          vec3 tar = vec3(0.40, 0.40, 0.415) * (1.0 + 0.9 * step(ax, 0.09) * step(fract(vW.z / 7.0), 0.5) * step(vW.z, 0.0));
          beside = mix(beside, mix(mix(kerb, tar, drive), vec3(0.98, 0.93, 0.83), walk), street);
          // Baender aus Kleinpflaster gliedern den Platz
          float band = max(step(abs(mod(vW.x + 6.0, 12.0) - 6.0), 0.5), step(abs(mod(vW.z + 5.0, 12.0) - 6.0), 0.5)) * plaza;
          line *= 1.0 - band;
          diffuseColor.rgb *= mix(vec3(1.0), kerb * 1.02, band);`,
  park: () => `
          // Der Platz ist fester Sand mit Kantensteinen, nur rund ums Haus liegt Klinker
          float kerb = 1.0 - smoothstep(0.05, 0.09, abs(min(square, path) + 0.02));
          float apron = 1.0 - step(0.0, max(abs(vW.x) - 3.6, abs(vW.z) - 3.2));
          vec2 clinker = vec2(vW.x * 5.0 + 0.5 * mod(floor(vW.z * 10.0), 2.0), vW.z * 10.0), cf = abs(fract(clinker) - 0.5), cw = fwidth(clinker);
          float gap = max(smoothstep(0.44 - cw.x, 0.48, cf.x), smoothstep(0.40 - cw.y, 0.47, cf.y)) * (1.0 - smoothstep(0.2, 0.8, max(cw.x, cw.y)));
          vec3 laidBricks = vec3(0.66, 0.50, 0.44) * (0.82 + 0.34 * gh(floor(clinker))) * (1.0 - 0.45 * gap);
          line = 0.0; cell = 0.5;
          // Hinter dem Zaun fuehrt der Weg weiter, ein Rundweg kreuzt ihn
          float round = 1.0 - smoothstep(1.5, 1.62, abs(length(vW.xz) - 38.0));
          vec4 tuft = texture(uNoise, vec3(vW.xz * 0.9, 0.15)) * 2.0 - 1.0, field = texture(uNoise, vec3(vW.xz * 0.021, 0.6)) * 2.0 - 1.0;
          // Gemaehte Bahnen, trockene und saftige Stellen
          beside *= 1.0 + 0.05 * sign(sin((vW.x + vW.z * 0.3) * 1.6)) + 0.22 * tuft.a;
          beside = mix(beside, beside * vec3(1.22, 1.08, 0.80), smoothstep(-0.1, 0.6, field.a));
          beside = mix(beside, vec3(1.0, 0.95, 0.86), round);
          diffuseColor.rgb *= mix(mix(vec3(1.0), laidBricks, apron), vec3(1.22), kerb * (1.0 - apron));`,
  hyde: (site) => `
          // Kies vor dem Palast, darin die Halle mit Bohlenboden und Rasenkreisen um die drei Ulmen
          float hall = 1.0 - step(0.0, max(abs(vW.x) - ${PALAST.wide.toFixed(2)}, abs(vW.z) - ${((PALAST.bays * PALAST.module) / 2).toFixed(2)})), bed = -9.0;
          ${elms(site).map(([x, z]) => `bed = max(bed, ${BED.toFixed(1)} - length(vW.xz - vec2(${x.toFixed(2)}, ${z.toFixed(2)})));`).join(' ')}
          float kerb = 1.0 - smoothstep(0.05, 0.08, abs(bed + 0.05));
          line = 0.0; cell = 0.5;
          // Bohlen laengs des Schiffs, 23 cm breit mit einem halben Zoll Fuge, alle paar Meter gestossen
          float lane = vW.x / 0.23, row = floor(lane), gapX = 0.5 - abs(fract(lane) - 0.5), wideX = fwidth(lane), butt = vW.z / 4.88 + 0.5 * mod(row, 2.0) + 0.21 * gh(vec2(row, 3.0));
          float slit = max((1.0 - smoothstep(0.028 - 0.5 * wideX, 0.028 + 0.5 * wideX, gapX)) * min(1.0, 0.056 / wideX), (1.0 - smoothstep(0.0, 0.002 + fwidth(butt), 0.5 - abs(fract(butt) - 0.5))) * min(1.0, 0.004 / fwidth(butt)));
          vec2 board = vec2(row, floor(butt));`,
};

/** Mischt die Aufnahmen nach denselben Masken. Kennt `own` (Grundfarbe), `first`, `second` und `turf`. */
const LAID: Record<Place, string> = {
  platz: `
          float hard = max(plaza, street), cobbled = max(band, street * (1.0 - drive) * (1.0 - walk));
          if (hard > 0.01) first = shoot(uMap, uRelief, uMean, vW, dpx, dpy, UP);
          if (cobbled > 0.01) second = shoot(uMapB, uReliefB, uMeanB, vW, dpx, dpy, UP);
          lawn = 1.0 - hard; MOW
          vec3 slab = own * pow(first.tint, vec3(1.35)), setts = own * vec3(0.93, 0.95, 0.99) * second.tint;
          float road = street * drive * (1.0 - walk);
          laid = mix(mix(turfColor, slab, hard), setts, cobbled);
          laid = mix(laid, own * tar * (0.7 + 0.3 * first.tint), road);
          photoBump = mix(mix(turf.bump * 1.2, first.bump * 1.2, hard), second.bump * 1.5, cobbled);
          shine = mix(mix(1.0, 0.60 + 0.4 * first.rough, hard), 0.45 + 0.5 * second.rough, cobbled);`,
  park: `
          float edge = min(square, path) + 0.10 * rough.a + 0.05 * grit.a, sand = max(1.0 - smoothstep(-0.02, 0.03, edge), round);
          if (sand + apron > 0.01) first = shoot(uMap, uRelief, uMean, vW, dpx, dpy, UP);
          lawn = 1.0 - sand; MOW
          vec3 path3 = own * first.tint;
          laid = mix(turfColor, path3, sand);
          // Am Wegrand liegt Kies im Gras und Gras im Kies
          laid *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.10, abs(edge)));
          laid = mix(laid, own * laidBricks * (0.6 + 0.4 * first.tint) * 1.05, apron * plaza);
          photoBump = mix(mix(turf.bump * 1.2, first.bump * 1.3, sand), first.bump * 0.5, apron);
          shine = 1.0;`,
  hyde: `
          float edge = min(square, path) + 0.10 * rough.a + 0.05 * grit.a, inside = hall * step(bed, 0.0), sand = (1.0 - smoothstep(-0.02, 0.03, edge)) * (1.0 - hall);
          if (sand > 0.01) first = shoot(uMap, uRelief, uMean, vW, dpx, dpy, UP);
          lawn = max(1.0 - max(sand, hall), step(0.0, bed)); MOW
          laid = mix(turfColor, own * first.tint, sand);
          laid *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.10, abs(edge))) * (1.0 - hall);
          photoBump = mix(turf.bump * 1.2, first.bump * 1.3, sand);
          shine = 1.0;
          if (inside > 0.5) {
            // Jede Bohle nimmt sich eines der 13 Bretter der Aufnahme
            vec2 uvW = vec2(vW.z * uMeanB.w + gh(board) * 7.0, (floor(gh(board + 5.0) * 13.0) + 0.06 + 0.88 * fract(lane)) / 13.0), gx = vec2(dpx.z * uMeanB.w, dpx.x / 0.23 / 13.0), gy = vec2(dpy.z * uMeanB.w, dpy.x / 0.23 / 13.0);
            vec3 grainW = textureGrad(uMapB, uvW, gx, gy).rgb * uMeanB.rgb, reliefW = textureGrad(uReliefB, uvW, gx, gy).rgb;
            // Millionen Schuhe haben das Holz hell und grau gelaufen
            laid = uPlank * mix(vec3(dot(grainW, vec3(0.333))), grainW, 0.55) * mix(0.84, 1.14, gh(board + 9.0)) * (1.0 - 0.72 * slit);
            photoBump = vec3(reliefW.y * 2.0 - 1.0, 0.0, reliefW.x * 2.0 - 1.0) * -0.9;
            shine = 0.62 + 0.3 * reliefW.b;
          }
          laid = mix(laid, vec3(0.62, 0.61, 0.57), kerb * hall);`,
};

/** Boden rund ums Bauwerk: im Grau ein Raster, im fertigen Aussehen Pflaster oder Sand mit Umgebung */
export function createGround(look: Look, site: Site) {
  const mat = new THREE.MeshStandardMaterial({ color: look.colors.ground, roughness: 1 });
  // Die Wiese ist ein Vielfaches der Pflasterfarbe, im Grau genau 0,70
  const meadow = new THREE.Color(look.colors.meadow), stone = mat.color;
  const lawn = look.finished ? `vec3(${[meadow.r / stone.r, meadow.g / stone.g, meadow.b / stone.b].map((v) => v.toFixed(3)).join(', ')})` : 'vec3(0.70)';
  if (look.finished) mat.defines = { ...mat.defines, PAVING: '', [look.place.toUpperCase()]: '', ...(look.photo && { PHOTO: '' }) };
  mat.onBeforeCompile = (s) => {
    if (look.finished) s.uniforms.uNoise = { value: stoneNoise() };
    if (look.photo) Object.assign(s.uniforms, surfaceUniforms(look.place === 'platz' ? 'platten' : 'kies'), surfaceUniforms('rasen', 'C'), look.place === 'platz' ? surfaceUniforms('pflaster', 'B') : look.place === 'hyde' ? surfaceUniforms('bretter', 'B') : {}, { uLawn: { value: meadow }, uPlank: { value: new THREE.Color(look.colors.wood) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW;
      #ifdef PAVING
        precision highp sampler3D; uniform sampler3D uNoise; vec3 groundBump;
      #endif
      #ifdef PHOTO
        uniform sampler2D uMap; uniform sampler2D uRelief; uniform vec4 uMean; uniform sampler2D uMapC; uniform sampler2D uReliefC; uniform vec4 uMeanC; uniform vec3 uLawn; float shine;
        #if defined(PLATZ) || defined(HYDE)
          uniform vec3 uPlank; uniform sampler2D uMapB; uniform sampler2D uReliefB; uniform vec4 uMeanB;
        #endif${PHOTO_GLSL}
      #endif
      float gh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 own = diffuseColor.rgb;
      vec2 g = vec2(vW.x + 0.5 * mod(floor(vW.z), 2.0), vW.z);
      vec2 f = abs(fract(g) - 0.5); float px = fwidth(vW.x) + fwidth(vW.z);
      float line = smoothstep(0.484 - px, 0.497, max(f.x, f.y)) * (1.0 - smoothstep(0.03, 0.22, px));
      #ifdef PAVING
        vec2 fw = fwidth(vW.xz), joint = smoothstep(vec2(0.489) - fw, vec2(0.495), f) * min(vec2(1.0), 0.016 / fw);
        line = max(joint.x, joint.y) * 1.7;
      #endif
      float square = max(abs(vW.x) - ${site.plaza[0].toFixed(1)}, abs(vW.z) - ${site.plaza[1].toFixed(1)});
      float path = max(abs(vW.x) - 2.4, ${site.exit && site.exit.z < 0 ? '' : '-'}vW.z);
      float plaza = 1.0 - smoothstep(0.0, 0.05, min(square, path));
      vec3 beside = ${lawn}; float cell = gh(floor(g));
      #ifdef PAVING${BESIDE[look.place](site)}
      #endif
      diffuseColor.rgb *= mix(beside, vec3(0.95 + 0.09 * cell), plaza);
      diffuseColor.rgb *= 1.0 - 0.28 * line * plaza;
      #ifdef PAVING
        vec4 rough = texture(uNoise, vec3(vW.xz * 2.1, cell * plaza)) * 2.0 - 1.0, wide = texture(uNoise, vec3(vW.xz * 0.06, 0.3)) * 2.0 - 1.0, grit = texture(uNoise, vec3(vW.xz * 9.0, 0.7)) * 2.0 - 1.0;
        diffuseColor.rgb *= 1.0 + 0.16 * wide.a + 0.12 * rough.a + 0.14 * grit.a;
        groundBump = vec3(rough.x * 0.16 + grit.x * 0.2, 0.0, rough.y * 0.16 + grit.y * 0.2) * mix(1.8, 1.0, plaza);
      #endif
      #ifdef PHOTO
        vec3 dpx = dFdx(vW), dpy = dFdy(vW), laid = own, photoBump = vec3(0.0);
        const vec3 UP = vec3(0.0, 1.0, 0.0);
        Shot first = BLANK, turf = BLANK, coarse = BLANK;
        float lawn = 1.0;
        #ifdef PLATZ
          Shot second = BLANK;
        #endif
        // Eine zweite, gedrehte Lage in anderem Massstab bricht die Wiederholung der Wiese
        const mat3 SPIN = mat3(0.29, 0.0, 0.22, 0.0, 1.0, 0.0, -0.22, 0.0, 0.29);
        vec4 patchy = texture(uNoise, vec3(vW.xz * 0.021, 0.6)) * 2.0 - 1.0;
        vec3 turfColor = uLawn;
        #define MOW if (lawn > 0.01) { turf = shoot(uMapC, uReliefC, uMeanC, vW, dpx, dpy, UP); coarse = shoot(uMapC, uReliefC, uMeanC, SPIN * vW, SPIN * dpx, SPIN * dpy, UP); turfColor = uLawn * pow(mix(turf.tint, coarse.tint, 0.4), vec3(1.5)) * (1.0 + 0.22 * wide.a + 0.10 * rough.a) * mix(vec3(1.0), vec3(1.25, 1.04, 0.78), smoothstep(-0.15, 0.6, patchy.a)); }
${LAID[look.place]}
        // Trittspuren, Flecken und Staub in Metergroesse: Kein Platz ist ueberall gleich hell
        float worn = 0.5 * patchy.a + 0.5 * texture(uNoise, vec3(vW.xz * 0.083, 0.15)).a * 2.0 - 0.5;
        diffuseColor.rgb = laid * (1.0 + 0.12 * wide.a + 0.05 * rough.a) * (1.0 + 0.26 * worn);
        groundBump = photoBump;
      #endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      #ifdef PHOTO
        roughnessFactor *= shine;
      #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef PAVING
        normal = normalize(normal - mat3(viewMatrix) * groundBump);
      #endif`);
  };
  return mat;
}

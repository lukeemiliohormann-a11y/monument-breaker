import * as THREE from 'three';
import type { Look } from './looks';
import { BUILT, BUILT_COMMON } from './masonry';
import { ORANGE } from './palette';
import { PHOTO_GLSL, surfaceUniforms, type SurfacePhoto } from './photos';
import { stoneNoise } from './stoneNoise';

const ATTRIBUTES = `#include <common>
  // aShape: Bruch, Verjuengung in Breite und Tiefe, sichtbare Seiten
  attribute vec4 aShape;
  #ifdef MOULDED
    attribute vec3 aOut;
  #endif
  #ifdef CLIPPED
    // Ein Bruchstueck zeigt nur seinen Ausschnitt der Figur, der Rest klappt auf die Schnittflaeche
    attribute vec3 aLow; attribute vec3 aHigh;
  #endif
  vec3 blockSize() { return vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); }
  // Offene Seiten rechts, links, vorne, hinten; an den uebrigen stoesst ein Nachbar an
  vec4 openSides() { return mod(floor(aShape.w / vec4(1.0, 2.0, 4.0, 8.0) + 0.01), 2.0); }
  vec2 taper() { return mix(vec2(1.0), aShape.yz, position.y + 0.5); }`;

/** Setzt Profile und Verjuengung. Gilt fuer Bild und Schatten gleichermassen. */
const DEFORM = `#include <begin_vertex>
  #ifdef MOULDED
    vec4 opened = openSides();
    transformed += aOut * vec3(position.x > 0.0 ? opened.x : opened.y, 1.0, position.z > 0.0 ? opened.z : opened.w) / blockSize();
  #endif
  #ifdef CLIPPED
    transformed = clamp(transformed, aLow, aHigh);
  #endif
  transformed.xz *= taper();`;

const VERTEX = `${ATTRIBUTES}
  attribute vec4 aMark;
  varying vec3 vBlock; varying vec3 vHalf; varying vec3 vFace; varying vec3 vSide; varying vec4 vMark; varying float vCut; varying float vUp; varying vec4 vOpen; varying mat3 vFrame;
  #ifdef BUILT
    attribute vec3 aHome; varying vec3 vHome;
  #endif
  #ifdef COATED
    attribute vec3 aCoat; varying vec3 vCoat;
  #endif`;

const NORMAL = `#include <beginnormal_vertex>
  #ifdef MOULDED
    vec4 seen = openSides();
    if (length(objectNormal.xz) > 0.01) {
      bool wide = abs(objectNormal.x) > abs(objectNormal.z);
      float shown = wide ? (objectNormal.x > 0.0 ? seen.x : seen.y) : (objectNormal.z > 0.0 ? seen.z : seen.w);
      if (shown < 0.5) objectNormal = wide ? vec3(sign(objectNormal.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(objectNormal.z));
    }
  #endif
  #ifdef CLIPPED
    vec3 beyond = position - clamp(position, aLow, aHigh), far = abs(beyond);
    if (max(far.x, max(far.y, far.z)) > 0.0001) objectNormal = sign(beyond) * (far.x > max(far.y, far.z) ? vec3(1.0, 0.0, 0.0) : far.y > far.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0));
  #endif
  vec2 slim = max(taper(), 0.02);
  objectNormal = vec3(objectNormal.x / slim.x, objectNormal.y - dot(position.xz * (aShape.yz - 1.0), objectNormal.xz / slim), objectNormal.z / slim.y);`;

const PLACE = `${DEFORM}
  vec3 size = blockSize();
  vBlock = transformed * size; vHalf = size * 0.5 * vec3(taper(), 1.0).xzy; vFace = objectNormal / size; vSide = abs(normal); vMark = aMark; vCut = aShape.x;
  vOpen = openSides();
  #ifdef BUILT
    vHome = aHome;
  #endif
  #ifdef COATED
    vCoat = aCoat;
  #endif
  vUp = (instanceMatrix * vec4(transformed, 1.0)).y;
  vFrame = normalMatrix * mat3(instanceMatrix[0].xyz / size.x, instanceMatrix[1].xyz / size.y, instanceMatrix[2].xyz / size.z);
  // Schutt hat keine Kollision. Ein Brocken, in dem die Kamera steckte, weicht so weit zurueck, dass er sie nie umschliesst.
  if (aShape.x > 1.5) {
    float wide = 0.62 * max(size.x, max(size.y, size.z));
    if (wide < 1.6) transformed *= clamp((distance(cameraPosition, instanceMatrix[3].xyz) - 0.3) / wide, 0.0, 1.0);
  }`;

const COMMON = `#include <common>
  precision highp sampler3D;
  uniform sampler3D uNoise; uniform vec3 uOrange; uniform vec3 uFresh; uniform vec3 uPatina;
  varying vec3 vBlock; varying vec3 vHalf; varying vec3 vFace; varying vec3 vSide; varying vec4 vMark; varying float vCut; varying float vUp; varying vec4 vOpen; varying mat3 vFrame;
  #ifdef COATED
    varying vec3 vCoat; uniform vec3 uCoat[5];
  #endif
  vec3 stoneNormal; float stoneRough;
  vec4 nz(vec3 p) { return texture(uNoise, p) * 2.0 - 1.0; }
  vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // Abstand zur naechsten Wand zwischen Zellen, im Raum gerechnet: Risse laufen um Kanten und Rundungen herum
  float seam(vec3 p) {
    vec3 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 g = vec3(x, y, z); float d = length(g + h33(i + g) - f);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  }
  #if defined(BUILT) || defined(DEBRIS)${BUILT_COMMON}
  #endif
  #ifdef PHOTO
    uniform sampler2D uMap; uniform sampler2D uRelief; uniform vec4 uMean;
    uniform sampler2D uMapB; uniform sampler2D uReliefB; uniform vec4 uMeanB;${PHOTO_GLSL}
    // Die Aufnahme traegt das feine Korn, das Rauschen nur noch die grossen Flecken
    #define GRIT 0.3
  #else
    #define GRIT 1.0
  #endif`;

const STONE = `#include <color_fragment>
  vec3 fn = normalize(vFace), an = vSide;
  stoneRough = 1.0;
  #ifdef ROUND
    float cap = step(0.5, an.y), radius = length(vBlock.xz);
    float edge = mix(vHalf.y - abs(vBlock.y), vHalf.x * 0.965 - radius, cap);
    vec3 lean = mix(vec3(0.0, sign(vBlock.y), 0.0), vec3(vBlock.xz / max(radius, 0.001), 0.0).xzy, cap);
    float broken = vCut > 1.5 ? 1.0 : min(vCut, 1.0) * cap;
  #elif defined(MOULDED)
    // Profile haben keine Fuge ringsum, nur wo der naechste Block anstoesst
    vec2 end = vHalf.xz - abs(vBlock.xz) + step(0.5, an.xz) * 1e3 + 1e3 * vec2(vBlock.x > 0.0 ? vOpen.x : vOpen.y, vBlock.z > 0.0 ? vOpen.z : vOpen.w);
    float edge = min(end.x, end.y), broken = 0.0;
    vec3 lean = end.x < end.y ? vec3(sign(vBlock.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(vBlock.z));
  #else
    vec3 gap = vHalf - abs(vBlock) + step(0.5, an) * 1e3;
    float edge = min(gap.x, min(gap.y, gap.z));
    vec3 lean = sign(vBlock) * step(gap, vec3(edge + 0.0001));
    float side = dot(step(0.5, an), vec3(1.0, 2.0, 3.0)) + step(0.0, fn.x + fn.y + fn.z) * 3.0;
    float broken = vCut > 1.5 ? 1.0 : min(vCut, 1.0) * step(0.35, h33(vec3(side * 7.0, vMark.z * 91.0, 3.0)).x);
  #endif
  float px = max(length(fwidth(vBlock)), 0.0004);
  #ifdef BUILT
    vec3 q = vBlock + vHome;
  #else
    vec3 q = vBlock + vec3(7.3, 3.1, 5.7) * vMark.z;
  #endif
  vec4 big = nz(q * 0.13), mid = nz(q.yzx * 0.47), bed = nz(vec3(q.x * 0.11, q.y * 1.05 + 0.03 * mid.a, q.z * 0.11));
  vec4 fine = nz(q * 2.6), grain = nz(q.zxy * 11.0);

  #ifdef PHOTO
    // Runde und schraege Flaechen nehmen die Ebene, der sie am naechsten sind; das Rauschen franst den Uebergang aus
    vec3 lie = abs(fn) + vec3(0.10, -0.05, -0.05) * mid.a, face = step(vec3(max(lie.x, max(lie.y, lie.z)) - 0.00001), lie);
    vec3 dqx = dFdx(q), dqy = dFdy(q);
  #endif
  vec3 c = diffuseColor.rgb;
  #ifdef BRONZE
    // Kupfer: gruen, wo der Regen hinkommt, dunkel in Falten, unter Kanten und in senkrechten Laeufen
    float run = nz(vec3(q.x * 1.3, q.y * 0.16, q.z * 1.3)).a;
    float green = smoothstep(-0.42, 0.38, 0.55 * fn.y + 0.55 * run + 0.4 * mid.a + 0.22 * fine.a + 0.12);
    c = mix(c, uPatina * (0.92 + 0.22 * mid.a + 0.16 * grain.a), green);
    c *= 1.0 + 0.12 * fine.a + 0.10 * grain.a;
    stoneRough = mix(0.62, 0.88, green);
    vec3 bump = grain.rgb * 0.10 + fine.rgb * 0.10 + mid.rgb * 0.10, bevel = vec3(0.0), raw = uFresh * (1.0 + 0.2 * mid.a);
    if (vCut > 0.5) { c = mix(c, raw, smoothstep(0.1, 0.5, mid.a + 0.4 * fine.a)); bump += mid.rgb * 0.5; }
  #elif defined(COATED)
    // Oelfarbe auf Eisen und Holz: je Flaeche ein Ton, am Rand die weisse Linie, die Owen Jones zwischen allen Farben verlangte
    int coat = int(vCoat.x + 0.5);
    float rim = vCoat.z - abs(vCoat.y), soft = max(fwidth(vCoat.y), 0.0004), white = min(0.016, 0.24 * vCoat.z);
    if (coat > 0) c = uCoat[coat - 1];
    if (vCoat.z > 0.0) c = mix(c, uCoat[0], (1.0 - smoothstep(white - 0.5 * soft, white + 0.5 * soft, rim)) * min(1.0, 2.0 * vCoat.z / soft));
    c *= 1.0 + 0.05 * big.a + 0.05 * mid.a + 0.03 * fine.a;
    // Londoner Russ in den Kanten und auf dem, was nach oben zeigt
    c = mix(c, c * vec3(0.62, 0.62, 0.60), smoothstep(0.1, 0.8, mid.a + 0.5 * fine.a) * (0.16 + 0.22 * max(fn.y, 0.0)));
    stoneRough = 0.52 + 0.12 * fine.a;
    vec3 bump = fine.rgb * 0.03 + mid.rgb * 0.03, bevel = vec3(0.0), raw = vec3(0.17, 0.165, 0.16) * (1.0 + 0.3 * grain.a);
    if (vMark.x > 0.01) c = mix(c, raw, smoothstep(0.15, 0.3, vMark.x * 0.9 + 0.5 * mid.a + 0.4 * fine.a - 0.35));
  #elif defined(BUILT)
${BUILT}
  #else
  // Lagen im Stein: mal ockerfarben, mal grau
  c *= mix(vec3(0.95, 0.97, 1.0), vec3(1.05, 1.0, 0.92), smoothstep(-0.5, 0.6, bed.a * 0.7 + big.a * 0.6));
  c *= 1.0 + 0.16 * big.a + 0.10 * bed.a + 0.12 * mid.a + (0.10 * fine.a + 0.16 * grain.a) * GRIT;
  float pore = smoothstep(0.42, 0.62, nz(q.yxz * 3.7 + 0.4).a + 0.25 * grain.a);
  c *= 1.0 - 0.34 * GRIT * pore * (1.0 - smoothstep(0.004, 0.02, px));
  // Russ und Regenspuren laufen senkrecht, unten spritzt der Platz dagegen
  float streak = nz(vec3(q.x * 0.55, q.y * 0.035, q.z * 0.55)).a;
  float soot = smoothstep(0.0, 0.75, streak + 0.5 * big.a + 0.15 * fine.a) * 0.42;
  c = mix(c, c * vec3(0.50, 0.49, 0.50), soot);
  c *= 1.0 - 0.30 * smoothstep(0.9, 0.0, vUp + 0.35 * mid.a) * step(0.0, vUp);

  float worn = edge + 0.007 * mid.a + 0.006 * fine.a;
  c *= mix(0.42, 1.0, smoothstep(0.001, 0.007 + px, worn));
  c *= 1.0 + 0.13 * (1.0 - smoothstep(0.01, 0.035 + px, worn)) * step(0.008, worn);

  vec3 bump = (grain.rgb * 0.30 + fine.rgb * 0.20) * GRIT + mid.rgb * 0.10 + bed.rgb * vec3(0.02, 0.10, 0.02);
  #ifdef PHOTO
    Shot hewn = BLANK;
    if (vCut < 1.5) hewn = shoot(uMap, uRelief, uMean, q, dqx, dqy, face);
    c *= mix(vec3(1.0), hewn.tint, 0.85);
    bump += hewn.bump * 1.3;
    stoneRough = 0.62 + 0.45 * hewn.rough;
  #endif
  vec3 bevel = lean * (1.0 - smoothstep(0.0, 0.024 + 0.012 * mid.a, edge)) * 0.75;

  // Bruch: frisch, heller, muschelig rau, ohne Russ und ohne Fuge
  vec4 dust = nz(q.yxz * 37.0);
  #ifdef DEBRIS
    // Gemischter Schutt: Jeder Brocken bringt seine Farbe mit
    vec3 kern = diffuseColor.rgb, facet = step(vec3(max(an.x, max(an.y, an.z)) - 0.0001), an);
    // Eisen zeigt an den abgerissenen Enden grauen Guss
    if (vCut > 4.5) { if (vCut < 5.5 && an.x > 0.8) kern = vec3(0.16, 0.155, 0.15) * (1.0 + 0.4 * grain.a); }
    else if (vCut > 3.5) kern *= 1.0 + 0.55 * nz(q * vec3(0.7, 13.0, 13.0)).a;
    else if (vCut > 2.5) {
      vec3 way; vec2 id; float d = bond(vBlock + 0.02 * mid.rgb + vMark.z, facet, way, id);
      kern = mix(kern * (0.75 + 0.5 * h33(vec3(id, vMark.z * 9.0)).x), vec3(0.45, 0.42, 0.36), (1.0 - smoothstep(0.004, 0.008 + px, d + 0.004 * fine.a)) * min(1.0, 0.014 / px) * 0.85);
    }
  #else
    vec3 kern = uFresh;
  #endif
  vec3 raw = kern * (1.0 + 0.10 * mid.a + (0.12 * fine.a + 0.20 * grain.a + 0.14 * dust.a) * GRIT + 0.12 * bed.a);
  #ifdef PHOTO
    Shot torn = BLANK;
    if (broken > 0.01 && vCut < 4.5) torn = shoot(uMapB, uReliefB, uMeanB, q, dqx, dqy, face);
    raw *= mix(vec3(1.0), mix(vec3(dot(torn.tint, vec3(0.333))), torn.tint, 0.5), 0.9);
    stoneRough = mix(stoneRough, 1.0, broken);
  #endif
  c = mix(c, raw, broken);
  bump = mix(bump, (grain.rgb * 0.40 + fine.rgb * 0.26) * GRIT + mid.rgb * 0.30 + big.rgb * 0.2, broken) + dust.rgb * 0.2 * GRIT;
  #ifdef PHOTO
    bump += torn.bump * 1.5 * broken;
  #endif
  #ifdef DEBRIS
    // Lack und Glas bleiben glatt
    if (vCut > 4.5) { c = kern * (1.0 + 0.06 * mid.a); bump = mid.rgb * 0.05; stoneRough = vCut > 5.5 ? 0.06 : 0.5; }
  #endif
  bevel *= vCut > 1.5 ? 0.0 : 1.0 - 0.6 * broken;
  #endif

  // Statikblick: tragende Teile orange, dazu immer das Dreieck als Zeichen
  if (vMark.w > 0.01) {
    c = mix(c, uOrange, vMark.w * 0.13);
    #ifdef ROUND
      vec2 t = vec2(mod(atan(vBlock.z, vBlock.x), 1.5708) - 0.7854, 0.0) * vHalf.x + vec2(0.0, vBlock.y);
    #else
      vec2 t = an.x > 0.7 ? vBlock.zy : vBlock.xy;
    #endif
    t /= min(0.16, 0.6 * vHalf.y);
    float tri = max(abs(t.x) * 1.732 + t.y, -t.y * 2.0) - 1.0;
    float line = (1.0 - smoothstep(0.1, 0.1 + fwidth(tri) * 1.5, abs(tri + 0.1))) * step(an.y, 0.5);
    #ifdef MOULDED
      // Gedrehte Formen stehen in Metern, auf ihren Woelbungen verliefe das Zeichen; Trommel und Platten tragen es
      line *= step(0.01, abs(vHalf.y - 0.5));
    #endif
    c = mix(c, uOrange * 1.15, line * min(1.0, 0.3 + vMark.w * 1.2));
  }
  float glow = 0.0;
  if (vMark.x > 0.01) {
    float wound = vMark.x;
    vec3 w = q * 2.0 + 0.05 * fine.rgb + 0.22 * mid.rgb + 0.10 * nz(q * 1.3).rgb;
    float open = smoothstep(0.0, 0.18, wound * 1.25 - (0.5 + 0.5 * big.a + 0.25 * mid.a) * 0.85);

    #ifdef BUILT
      float width = 0.004 + 0.016 * wound;
    #else
      float width = 0.010 + 0.042 * wound;
    #endif
    float far = px * 3.0, gapW = seam(w);
    float crack = (1.0 - smoothstep(width * 0.45, width + far, gapW)) * open;
    // Ausgebrochene Kanten beiderseits des Risses zeigen frischen Stein
    float lip = (1.0 - smoothstep(width, width * 3.2 + far, gapW + 0.05 * fine.a)) * open;
    c = mix(c, raw, lip * 0.8);
    bump = mix(bump, fine.rgb * 0.7 + mid.rgb * 0.6, lip * 0.7);
    c = mix(c, mix(vec3(0.022, 0.018, 0.015), uOrange * 0.55, vMark.y), clamp(crack, 0.0, 1.0));
    glow = crack * vMark.y;
  }
  diffuseColor.rgb = c;
  stoneNormal = normalize(fn - (bump - dot(bump, fn) * fn) + bevel);`;

/** `quader` und `trommel` haben Fugen, `profil` nur an Stoessen, `bronze` gar keine. `schutt` nimmt die Farbe jedes Brockens an. */
export type Surface = 'quader' | 'trommel' | 'profil' | 'bronze' | 'putz' | 'ziegel' | 'holz' | 'lack' | 'anstrich' | 'schutt';
const DEFINES: Record<Surface, Record<string, string>> = {
  quader: {}, trommel: { ROUND: '' }, profil: { MOULDED: '' }, bronze: { MOULDED: '', CLIPPED: '', BRONZE: '' }, schutt: { DEBRIS: '' },
  putz: { BUILT: '', PLASTER: '' }, ziegel: { BUILT: '' }, holz: { BUILT: '', WOOD: '' }, lack: { BUILT: '', WOOD: '', PAINTED: '' }, anstrich: { COATED: '' },
};
/** Welche Aufnahme die Haut zeigt und welche den Bruch, bei Putz die Ziegel und den Putz darauf */
const SHOTS: Record<Surface, readonly [SurfacePhoto, SurfacePhoto]> = {
  quader: ['korn', 'bruch'], trommel: ['korn', 'bruch'], profil: ['korn', 'bruch'], bronze: ['korn', 'bruch'], schutt: ['korn', 'bruch'],
  putz: ['ziegel', 'putz'], ziegel: ['ziegel', 'bruch'], holz: ['bretter', 'bruch'], lack: ['bretter', 'bruch'], anstrich: ['korn', 'bruch'],
};
/** Diese Oberflaechen brauchen je Block seine Lage im Bauwerk, siehe `BlockMesh.rooted` */
export const BUILT_SURFACES: ReadonlySet<Surface> = new Set(['putz', 'ziegel', 'holz', 'lack']);

/** Stein, Kupfer, Putz, Ziegel und Holz ganz aus dem Shader: Lagen, Korn, Russ, Fugen, Risse und eine eigene Bruchflaeche */
export function createSandstone(look: Look, surface: Surface = 'quader') {
  const metal = surface === 'bronze', coated = surface === 'anstrich', photo = look.photo && !metal && !coated, { colors } = look, base = surface === 'putz' ? colors.plaster : coated || BUILT_SURFACES.has(surface) || surface === 'schutt' ? 0xffffff : metal ? colors.copper : colors.stone;
  const mat = new THREE.MeshStandardMaterial({ color: base, roughness: metal ? 1 : 0.94, metalness: metal ? 0.15 : 0 });
  mat.defines = { ...mat.defines, SANDSTONE: '', ...DEFINES[surface], ...(photo && { PHOTO: '' }) };
  mat.onBeforeCompile = (s) => {
    const color = (hex: number) => ({ value: new THREE.Color(hex) });
    Object.assign(s.uniforms, { uNoise: { value: stoneNoise() }, uOrange: color(ORANGE), uFresh: color(metal ? colors.scrap : colors.fresh), uPatina: color(colors.patina), uBrick: color(colors.brick), uWood: color(colors.wood) }, coated && { uCoat: { value: [colors.weiss, colors.blau, colors.gelb, colors.rot, colors.blei].map((hex) => new THREE.Color(hex)) } }, photo ? { ...surfaceUniforms(SHOTS[surface][0]), ...surfaceUniforms(SHOTS[surface][1], 'B') } : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', VERTEX).replace('#include <beginnormal_vertex>', NORMAL).replace('#include <begin_vertex>', PLACE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', COMMON).replace('#include <color_fragment>', STONE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor *= stoneRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(vFrame * stoneNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += uOrange * glow * 0.55;');
  };
  return mat;
}

/**
 * Nur Tiefe, mit denselben Verformungen. Als Schattenmaterial, sonst wirft ein Gesims den Schatten eines glatten Quaders,
 * und als Vorlauf (`ahead`): Der teure Steinshader rechnet danach nur noch sichtbare Pixel.
 */
export function createCaster(surface: Surface, ahead = false) {
  const mat = new THREE.MeshDepthMaterial(ahead ? { colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 } : {});
  mat.defines = { ...mat.defines, CASTER: '', ...DEFINES[surface] };
  mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', ATTRIBUTES).replace('#include <begin_vertex>', DEFORM); };
  return mat;
}

/** Unregelmaessiger Brocken fuer Schutt und Splitter: verbeulter Wuerfel mit glatten Bruchflaechen, Kantenlaenge etwa 1 */
export function rock() {
  const box = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed(), p = box.getAttribute('position');
  const jitter = (x: number, y: number, z: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + k * 19.3) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), corner = Math.abs(x) + Math.abs(y) + Math.abs(z);
    const k = 1.12 - 0.3 * Math.max(0, corner - 0.5);
    p.setXYZ(i, x * k + jitter(x, y, z, 1) * 0.26, y * k + jitter(x, y, z, 2) * 0.26, z * k + jitter(x, y, z, 3) * 0.26);
  }
  box.computeVertexNormals();
  return box;
}

import * as THREE from 'three';
import type { Look } from './looks';
import info from './photo/photos.json';

/** Mittlere Farbe der sichtbaren Bildpunkte, linear */
const sheets = { zweige: [0.112, 0.185, 0.043] } as const;

export type SurfacePhoto = keyof typeof info;
type Sheet = 'zweige';
export type SkyPhoto = 'abend' | 'vormittag';

/** Welche Aufnahmen ein Ort braucht. Herkunft und Lizenz (CC0) stehen in `docs/fotos.md`, verkleinert hat sie `scripts/photos.py`. */
export const NEEDS: Record<Look['place'], readonly (SurfacePhoto | Sheet)[]> = {
  platz: ['korn', 'bruch', 'platten', 'pflaster', 'schutt', 'rasen', 'rinde', 'zweige', 'putz', 'bretter'],
  park: ['korn', 'bruch', 'ziegel', 'putz', 'bretter', 'kies', 'schutt', 'rasen', 'rinde', 'zweige'],
  hyde: ['korn', 'bruch', 'bretter', 'kies', 'schutt', 'rasen', 'rinde', 'zweige'],
};
const files = import.meta.glob<string>('./photo/*.{webp,jpg}', { eager: true, query: '?url', import: 'default' });
export const fileOf = (name: string) => files[`./photo/${name}.webp`] ?? files[`./photo/${name}.jpg`];

const known = new Map<string, THREE.Texture>(), loading = new Map<string, Promise<void>>();

/** Bis die Aufnahme da ist, steht ein einzelner Bildpunkt in ihrer mittleren Farbe an ihrer Stelle */
function texture(name: string) {
  const old = known.get(name);
  if (old) return old;
  const relief = name.endsWith('-relief'), mean = info[name as SurfacePhoto]?.mean, sheet = name === 'zweige', sky = name === 'abend' || name === 'vormittag';
  const byte = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const dot = relief ? [128, 128, 230, 255] : sky ? [150, 160, 180, 255] : [...(mean ?? [0.1, 0.2, 0.05]).map(byte), 255];
  const t = new THREE.DataTexture(new Uint8Array(dot), 1, 1) as THREE.Texture;
  t.colorSpace = relief || sky ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = sheet ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.wrapT = sheet || sky ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = sky ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = !sky;
  t.anisotropy = sheet || sky ? 1 : 4;
  t.needsUpdate = true;
  known.set(name, t);
  return t;
}

/** Entpackt im Hintergrund. Scheitert eine Datei, bleibt ihre mittlere Farbe stehen und das Spiel laeuft weiter. */
function load(name: string) {
  const started = loading.get(name);
  if (started) return started;
  const url = fileOf(name), done = (async () => {
    try {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`${answer.status}`);
      const image = await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = texture(name);
      t.dispose();
      Object.assign(t, { isDataTexture: false });
      t.image = image;
      t.needsUpdate = true;
    } catch (e) { console.warn(`Aufnahme ${name} fehlt`, e); loading.delete(name); }
  })();
  loading.set(name, done);
  return done;
}

const names = (look: Look) => (look.photo ? [look.photo.sky, ...NEEDS[look.place].flatMap((n) => (n in info ? [n, `${n}-relief`] : [n]))] : []);
export const loadPhotos = async (look: Look) => { await Promise.all(names(look).map(load)); };
/** Schiebt alle Aufnahmen zur Grafikkarte, solange noch der Startbildschirm steht */
export const uploadPhotos = (look: Look, renderer: THREE.WebGLRenderer) => { for (const n of names(look)) renderer.initTexture(texture(n)); };

/** Uniforms einer Flaeche. `mean` teilt die Farbe der Aufnahme heraus, so bestimmt weiter die Palette den Ton; w ist Aufnahmen je Meter. */
export function surfaceUniforms(id: SurfacePhoto, suffix = ''): Record<string, THREE.IUniform> {
  const { mean, metres } = info[id];
  return {
    [`uMap${suffix}`]: { value: texture(id) }, [`uRelief${suffix}`]: { value: texture(`${id}-relief`) },
    [`uMean${suffix}`]: { value: new THREE.Vector4(1 / mean[0], 1 / mean[1], 1 / mean[2], 1 / metres) },
  };
}
/** Liest eine Aufnahme auf der Ebene quer zu `face`. Die Ableitungen kommen von der Lage selbst, sonst zeigt jede Naht eine unscharfe Linie. */
export const PHOTO_GLSL = `
  vec2 flat2(vec3 p, vec3 face) { return face.x > 0.5 ? p.zy : face.y > 0.5 ? p.xz : p.xy; }
  vec3 raise(vec2 n, vec3 face) { return -(face.x > 0.5 ? vec3(0.0, n.y, n.x) : face.y > 0.5 ? vec3(n.x, 0.0, n.y) : vec3(n, 0.0)); }
  struct Shot { vec3 tint; vec3 bump; float rough; };
  // Weil die Ableitungen feststehen, darf jeder Zugriff hinter einer Bedingung stehen: Was nicht zu sehen ist, wird nicht gelesen
  const Shot BLANK = Shot(vec3(1.0), vec3(0.0), 1.0);
  Shot shoot(sampler2D map, sampler2D relief, vec4 mean, vec3 p, vec3 dx, vec3 dy, vec3 face) {
    vec2 uv = flat2(p, face) * mean.w, ux = flat2(dx, face) * mean.w, uy = flat2(dy, face) * mean.w;
    vec3 r = textureGrad(relief, uv, ux, uy).rgb;
    return Shot(textureGrad(map, uv, ux, uy).rgb * mean.rgb, raise(r.xy * 2.0 - 1.0, face), r.b);
  }`;
export const sheet = (id: Sheet) => texture(id);
/** Farbe, mit der ein Bogen im Mittel den Ton `hex` trifft */
export const sheetTint = (id: Sheet, hex: number) => { const c = new THREE.Color(hex), [r, g, b] = sheets[id]; return c.setRGB(c.r / r, c.g / g, c.b / b); };

/** Bei welcher Laenge die Sonne im Himmelsbild steht, 0 bis 1 */
const SUN_AT: Record<SkyPhoto, number> = { abend: 2444.5 / 4096, vormittag: 2437.5 / 4096 };
/** Himmelsbild und die Drehung, mit der seine Sonne in der Richtung des Sonnenlichts steht */
export function skyUniforms({ photo, sun: { dir } }: Look): Record<string, THREE.IUniform> {
  if (!photo) return {};
  return { uSky: { value: texture(photo.sky) }, uTurn: { value: SUN_AT[photo.sky] - Math.atan2(dir[2], dir[0]) / (2 * Math.PI) }, uGain: { value: new THREE.Color(...photo.gain) } };
}

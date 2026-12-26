import * as THREE from 'three';
import type { Front } from './cityPlan';
import type { Look } from './looks';
import { PHOTO_GLSL, surfaceUniforms } from './photos';
import { stoneNoise } from './stoneNoise';

export const FRONTS: Record<Front, number> = { fenster: 0, glas: 1, arkaden: 2 };

/**
 * Hausfassade aus dem Shader. `aMark` traegt Achsmass, Geschosshoehe, Zufallszahl und Fassadenart.
 * Fenster liegen 30 cm tief: Der Blickstrahl laeuft bis zur Scheibe weiter und trifft sonst die Laibung.
 */
export function createFacade(look: Look) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  mat.defines = { ...mat.defines, FACADE: '', ...(look.photo && { PHOTO: '' }) };
  const sun = new THREE.Vector3(...look.sun.dir).normalize();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: { value: stoneNoise() }, uLamp: { value: new THREE.Color(look.colors.lamp) } });
    if (look.photo) Object.assign(s.uniforms, surfaceUniforms('putz'), surfaceUniforms('korn', 'B'), { uSun: { value: sun } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMark; varying vec3 vBlock; varying vec3 vHalf; varying vec3 vSide; varying vec3 vWorld; varying vec4 vMark;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vHalf = 0.5 * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vBlock = position * vHalf * 2.0; vSide = normal; vMark = aMark; vWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler3D;
      uniform sampler3D uNoise; uniform vec3 uLamp;
      varying vec3 vBlock; varying vec3 vHalf; varying vec3 vSide; varying vec3 vWorld; varying vec4 vMark;
      float paneRough; vec3 paneGlow; vec3 wallBump;
      #ifdef PHOTO
        uniform sampler2D uMap; uniform sampler2D uRelief; uniform vec4 uMean; uniform sampler2D uMapB; uniform sampler2D uReliefB; uniform vec4 uMeanB; uniform vec3 uSun;${PHOTO_GLSL}
      #endif
      float fh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      // 1 im Rechteck, weich auf Pixelbreite
      float inside(vec2 p, vec2 half_, vec2 fw) { vec2 d = smoothstep(half_ + fw, half_ - fw, abs(p)); return d.x * d.y; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      paneRough = 0.0; paneGlow = vec3(0.0); wallBump = vec3(0.0);
      bool xFace = abs(vSide.x) > 0.5;
      vec3 q = vBlock + vMark.z * 40.0;
      vec4 wide = texture(uNoise, q * 0.05) * 2.0 - 1.0, mid = texture(uNoise, q * 0.35) * 2.0 - 1.0;
      float streak = texture(uNoise, vec3(q.x * 0.35, q.y * 0.03, q.z * 0.35)).a;
      diffuseColor.rgb *= (1.0 + 0.10 * wide.a + 0.07 * mid.a) * (1.0 - 0.22 * smoothstep(0.45, 0.85, streak));
      #ifdef PHOTO
        vec3 wallDx = dFdx(vWorld), wallDy = dFdy(vWorld);
      #endif
      if (abs(vSide.y) < 0.5) {
        float along = xFace ? vBlock.z : vBlock.x, width = 2.0 * (xFace ? vHalf.z : vHalf.x), high = vBlock.y + vHalf.y;
        float kind = vMark.w, ground = kind > 1.5 ? 5.4 : kind > 0.5 ? 0.0 : 4.6;
        float floors = max(1.0, floor((2.0 * vHalf.y - ground - 0.9) / vMark.y)), rise = (2.0 * vHalf.y - ground - 0.9) / floors;
        float bays = max(1.0, floor((width - 1.4) / vMark.x)), bay = (width - 1.4) / bays;
        bool low = high < ground;
        vec2 cell = vec2((along + width * 0.5 - 0.7) / bay, low ? high / max(ground, 0.1) : (high - ground) / rise);
        vec2 id = floor(cell), size = vec2(bay, low ? ground : rise);
        vec2 p = (fract(cell) - 0.5) * size, fw = max(fwidth(vec2(along, high)), vec2(0.002)) * 0.75;
        bool valid = id.x >= 0.0 && id.x < bays && (low || id.y < floors);
        #ifdef PHOTO
          // Je nach Haus Putz oder Sandsteinplatten, im Erdgeschoss immer Stein
          bool ashlar = low || fract(vMark.z * 7.3) > 0.55;
          Shot skin = BLANK;
          if (ashlar) skin = shoot(uMapB, uReliefB, uMeanB, vWorld, wallDx, wallDy, abs(vSide)); else skin = shoot(uMap, uRelief, uMean, vWorld, wallDx, wallDy, abs(vSide));
          diffuseColor.rgb *= mix(vec3(dot(skin.tint, vec3(0.333))), skin.tint, 0.4);
          wallBump = skin.bump * (ashlar ? 1.1 : 0.8);
          if (ashlar && !low) {
            vec2 slabs = vec2(along / 1.24 + 0.5 * mod(floor(high / 0.62), 2.0), high / 0.62), seam = abs(fract(slabs) - 0.5), sw = fwidth(slabs);
            float cut = max(smoothstep(0.492 - sw.x, 0.498, seam.x) * min(1.0, 0.016 / sw.x), smoothstep(0.485 - sw.y, 0.496, seam.y) * min(1.0, 0.03 / sw.y));
            diffuseColor.rgb *= (0.92 + 0.16 * fh(vec3(floor(slabs), vMark.z * 13.0))) * (1.0 - 0.4 * cut);
          }
          // Unter den Sohlbaenken laeuft Regen in dunklen Fahnen herab, unter der Traufe bleibt es dunkel
          if (!low && valid) { float drip = smoothstep(0.55, 0.9, texture(uNoise, vec3(along * 0.9, high * 0.05, vMark.z * 9.0)).a + 0.25); diffuseColor.rgb *= 1.0 - 0.22 * drip * smoothstep(-size.y * 0.5, -size.y * 0.34, -abs(p.y + size.y * 0.42)) * step(abs(p.x), bay * 0.32); }
          diffuseColor.rgb *= 1.0 - 0.30 * smoothstep(1.3, 0.0, 2.0 * vHalf.y - high);
          // Sonne von der Seite: Gesimse werfen einen Schatten auf die Wand
          float facing = dot(vSide, uSun);
          if (facing > 0.05) {
            float drop = uSun.y / facing;
            float shade2 = smoothstep(0.03, -0.03, abs(high - (ground - 0.29 - 0.13 * drop)) - 0.13 * drop) + smoothstep(0.04, -0.04, abs(high - (2.0 * vHalf.y - 0.3 - 0.26 * drop)) - 0.26 * drop);
            diffuseColor.rgb *= 1.0 - 0.45 * min(1.0, shade2);
          }
        #endif
        // Rustika im Erdgeschoss, darueber glatter Putz mit Gurtgesims
        float joint = fract(high / 0.62);
        if (low) diffuseColor.rgb *= 0.95 - 0.30 * smoothstep(0.035 + fw.y, 0.02, min(joint, 1.0 - joint) * 0.62) * (1.0 - smoothstep(0.05, 0.3, fw.y));
        diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.22, 0.0, abs(high - ground + 0.12)) * step(0.1, ground) - 0.35 * smoothstep(1.2, 0.0, high);
        vec2 open = kind > 0.5 && kind < 1.5 ? size * 0.5 - vec2(0.05, 0.10) : low ? vec2(bay * 0.33, ground * 0.36) : vec2(bay * 0.27, rise * 0.31);
        vec2 at = p + vec2(0.0, low ? 0.55 : 0.05);
        bool arch = low && kind > 1.5;
        float r = open.x;
        float hole = inside(at, open, fw);
        if (arch) hole *= at.y > open.y - r ? smoothstep(r + fw.x, r - fw.x, length(vec2(at.x, at.y - open.y + r))) : 1.0;
        if (valid) {
          // Gewaende: heller Rahmen um jedes Fenster, Sohlbank darunter
          if (kind < 0.5 || kind > 1.5) {
            float frame = inside(at, open + 0.16, fw) - hole;
            diffuseColor.rgb *= 1.0 + 0.16 * max(frame, 0.0);
            diffuseColor.rgb *= 1.0 - 0.34 * inside(at + vec2(0.0, open.y + 0.24), vec2(open.x + 0.2, 0.06), fw) * (low ? 0.0 : 1.0);
          }
          vec3 ray = normalize(vWorld - cameraPosition);
          float into = max(abs(xFace ? ray.x : ray.z), 0.08), depth = kind > 0.5 && kind < 1.5 ? 0.06 : 0.30;
          vec2 pane = at + vec2(xFace ? ray.z : ray.x, ray.y) / into * depth;
          vec2 rim = open - abs(pane);
          bool reveal = min(rim.x, rim.y) < 0.0;
          vec3 wall = diffuseColor.rgb, glass = vec3(0.016, 0.019, 0.022);
          // Zimmer: einige sind schon beleuchtet, andere haben helle Vorhaenge
          float room = fh(vec3(id, vMark.z * 91.0 + (xFace ? 7.0 : 0.0) + sign(vSide.x + vSide.z)));
          float curtain = step(0.62, fract(room * 7.3)) * smoothstep(open.x * 0.35, open.x * 0.8, abs(pane.x));
          glass = mix(glass, vec3(0.16, 0.15, 0.13), curtain * 0.8);
          float lit = step(0.84, room) * (kind > 0.5 && kind < 1.5 ? 0.45 : 1.0);
          float bar = 1.0 - smoothstep(0.03, 0.03 + fw.x, abs(pane.x)) * smoothstep(0.03, 0.03 + fw.y, abs(pane.y - open.y * 0.35));
          bar = max(bar, 1.0 - smoothstep(0.05, 0.05 + max(fw.x, fw.y), min(rim.x, rim.y)));
          bar *= 1.0 - smoothstep(0.03, 0.2, max(fw.x, fw.y));
          vec3 inner = mix(glass, kind > 0.5 && kind < 1.5 ? vec3(0.10, 0.11, 0.115) : vec3(0.36, 0.34, 0.30), bar);
          // Oben im Fenster liegt der Schatten des Sturzes
          inner *= 0.55 + 0.45 * smoothstep(open.y, open.y * 0.3, pane.y);
          float lamp = lit * (1.0 - bar) * (0.35 + 0.65 * smoothstep(-open.y, open.y, pane.y));
          #ifdef PHOTO
            // Keine Scheibe steht genau im Lot, darum spiegelt jede ein anderes Stueck Himmel. Altes Glas ist dazu leicht wellig.
            vec2 leaf = id * 2.0 + step(vec2(0.0), vec2(pane.x, pane.y - open.y * 0.35));
            vec2 tilt = (vec2(fh(vec3(leaf, 3.0 + vMark.z * 50.0)), fh(vec3(leaf, 8.0 + vMark.z * 50.0))) - 0.5) * 0.09 + (texture(uNoise, vec3(pane * 0.5, room)).xy - 0.5) * 0.03;
            vec3 glassy = xFace ? vec3(0.0, tilt.y, tilt.x) : vec3(tilt.x, tilt.y, 0.0);
            wallBump = mix(wallBump, reveal ? vec3(0.0) : glassy * (1.0 - bar), hole);
            // Oben im Raum ein heller Streifen Decke
            inner += (1.0 - bar) * vec3(0.045, 0.04, 0.034) * smoothstep(0.25, 0.0, abs(pane.y - open.y * 0.8 - 0.25 * (room - 0.5))) * step(0.3, fract(room * 5.1));
          #endif
          if (reveal) { inner = wall * (pane.y > open.y ? 0.30 : 0.52); lamp = 0.0; }
          diffuseColor.rgb = mix(wall, inner, hole);
          paneRough = reveal ? 0.0 : hole * (1.0 - bar);
          paneGlow = uLamp * lamp * hole * 0.42;
        }
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.07, paneRough);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef PHOTO
        normal = normalize(normal + mat3(viewMatrix) * wallBump);
      #endif`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += paneGlow;');
  };
  return mat;
}

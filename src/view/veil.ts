import type * as THREE from 'three';

/**
 * Was ganz im Dunst liegt, hat genau die Nebelfarbe. Der teure Rest des Shaders faellt dort weg.
 * Das Bild bleibt gleich, denn Three.js mischt den Nebel erst nach der Farbumrechnung bei.
 */
export function veil<T extends THREE.Material>(mat: T): T {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      #if defined(USE_FOG) && !defined(FOG_EXP2)
        if (vFogDepth >= fogFar) { gl_FragColor = vec4(fogColor, 1.0); return; }
      #endif`);
  };
  mat.customProgramCacheKey = () => `veil:${before.toString()}`;
  return mat;
}

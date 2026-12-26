import * as THREE from 'three';
import type { Look } from './looks';
import { PHOTO_GLSL, surfaceUniforms } from './photos';
import { stoneNoise } from './stoneNoise';

/** Staub und Splitter auf dem Boden rund um jeden Haufen: flache Scheiben, deren Rand das Rauschen ausfranst */
export class Carpet {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();

  constructor(look: Look, private max = 400) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.colors.fresh).lerp(new THREE.Color(look.colors.ground), 0.5).multiplyScalar(0.8), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.defines = { ...mat.defines, CARPET: '' };
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, surfaceUniforms('schutt'), { uNoise: { value: stoneNoise() } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisc; varying vec3 vLie;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position.xz; vLie = (instanceMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          precision highp sampler3D; uniform sampler3D uNoise; uniform sampler2D uMap; uniform sampler2D uRelief; uniform vec4 uMean; varying vec2 vDisc; varying vec3 vLie; vec3 grit;${PHOTO_GLSL}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          Shot litter = shoot(uMap, uRelief, uMean, vLie, dFdx(vLie), dFdy(vLie), vec3(0.0, 1.0, 0.0));
          float ragged = texture(uNoise, vec3(vLie.xz * 0.42, 0.3)).a * 0.6 + texture(uNoise, vec3(vLie.xz * 1.9, 0.7)).a * 0.4;
          float lies = 1.0 - smoothstep(0.35, 0.95, length(vDisc) + (ragged - 0.5) * 0.9), high = dot(litter.tint, vec3(0.333));
          diffuseColor.rgb *= mix(vec3(high), litter.tint, 0.35);
          // Aussen bleiben erst die hellen Steinchen uebrig, dann nichts
          diffuseColor.a = smoothstep(0.0, 0.45, lies * 1.5 - 0.5 + 0.4 * (high - 1.0)) * 0.95;
          grit = litter.bump * 1.4;`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(grit, 0.0)).xyz);');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  begin() { this.n = 0; }
  push(x: number, y: number, z: number, foot: number, seed: number) {
    if (this.n >= this.max) return;
    const wide = foot * 1.9 + 0.12;
    this.mesh.setMatrixAt(this.n++, this.m.makeRotationY(seed * 6.3).scale(new THREE.Vector3(wide, 1, wide)).setPosition(x, y + 0.012, z));
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

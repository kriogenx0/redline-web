// Car paint materials: the finish (src/data/paint.js) sets how the clearcoat and flake take the
// light, and a livery is drawn by the shader from each vertex's position on the car, so it works
// on any model whatever its UVs. The paint meshes of a loaded model are merged into car space
// (x across, y up, z rear to front), and `box` is their bounds.
import * as THREE from 'three';
import { normalizePaint, finishById, liveryById } from '../data/paint.js';

const VERT_HEAD = /* glsl */ `
varying vec3 vCarP;
varying vec3 vCarN;
`;
const FRAG_HEAD = /* glsl */ `
varying vec3 vCarP;
varying vec3 vCarN;
uniform int uLivery;
uniform vec3 uAccent;
uniform vec3 uBoxMin;
uniform vec3 uBoxSize;
// 1 inside [a, b], with edges softened over about a pixel
float band(float x, float a, float b) {
  float f = max(fwidth(x), 1e-4);
  return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x));
}
float above(float x, float a) {
  float f = max(fwidth(x), 1e-4);
  return smoothstep(a - f, a + f, x);
}
float liveryMask() {
  float halfW = max(abs(uBoxMin.x), abs(uBoxMin.x + uBoxSize.x));
  float ax = abs(vCarP.x) / halfW;              // 0 on the centre line, 1 at the widest point
  float v = (vCarP.y - uBoxMin.y) / uBoxSize.y; // 0 at the sills, 1 on the roof
  float w = (vCarP.z - uBoxMin.z) / uBoxSize.z; // 0 at the rear bumper, 1 at the front
  vec3 n = normalize(vCarN);
  float notSide = 1.0 - smoothstep(0.55, 0.8, abs(n.x));
  float notBelow = smoothstep(-0.4, -0.1, n.y);
  if (uLivery == 1) return band(ax, 0.08, 0.27) * notSide * notBelow;
  if (uLivery == 2) return band(ax, -1.0, 0.16) * notSide * notBelow;
  if (uLivery == 3) return band(v, 0.34, 0.41) * smoothstep(0.35, 0.6, abs(n.x)) * band(w, 0.06, 0.94);
  if (uLivery == 4) return 1.0 - above(v, 0.37);
  if (uLivery == 5) return above(v, 0.8);
  if (uLivery == 6) return above(w, 0.7) * above(v, 0.42) * smoothstep(0.35, 0.6, n.y) * (1.0 - above(ax, 0.78));
  return 0.0;
}
`;

// paint: a paint object or a colour string; base: extra material options (normalMap, side)
export function makePaint(paint, { box = null, normalMap = null, side = THREE.FrontSide } = {}) {
  const p = normalizePaint(paint);
  const f = finishById(p.finish);
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(p.color),
    metalness: f.metal,
    roughness: f.rough,
    clearcoat: f.coat,
    clearcoatRoughness: f.coatRough,
    envMapIntensity: f.id === 'chrome' ? 1.6 : 1.0,
    normalMap,
    side,
  });
  if (f.pearl) {
    // a thin film over the base coat: the colour slides toward violet/green with the angle
    mat.iridescence = 0.9;
    mat.iridescenceIOR = 1.5;
    mat.iridescenceThicknessRange = [280, 520];
  }
  const kind = liveryById(p.livery).kind;
  if (kind && box) {
    const size = box.getSize(new THREE.Vector3());
    const uniforms = {
      uLivery: { value: kind },
      uAccent: { value: new THREE.Color(p.accent) },
      uBoxMin: { value: box.min.clone() },
      uBoxSize: { value: size },
    };
    mat.userData.livery = uniforms;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarP = position;\nvCarN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uAccent, liveryMask());');
    };
    mat.customProgramCacheKey = () => 'redline-livery';
  }
  return mat;
}

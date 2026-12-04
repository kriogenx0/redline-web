// Camera motion blur: each pixel is smeared along the path its point on the track moved on screen
// since the last frame, like a camera shutter that stays open for part of the frame. The car you
// follow moves with the camera, so anything close to the lens is left sharp.
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const shader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    invViewProj: { value: new THREE.Matrix4() },
    prevViewProj: { value: new THREE.Matrix4() },
    camPos: { value: new THREE.Vector3() },
    scale: { value: 0 },
    sharpNear: { value: 9 },
    sharpFar: { value: 17 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform mat4 invViewProj; uniform mat4 prevViewProj; uniform vec3 camPos;
    uniform float scale; uniform float sharpNear; uniform float sharpFar;
    varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (scale <= 0.0) { gl_FragColor = base; return; }
      float d = texture2D(tDepth, vUv).x;
      vec4 w = invViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      w /= w.w;
      vec4 p = prevViewProj * w;
      vec2 prevUv = p.xy / p.w * 0.5 + 0.5;
      vec2 vel = (vUv - prevUv) * scale;
      vel *= smoothstep(sharpNear, sharpFar, distance(w.xyz, camPos));
      float len = length(vel);
      if (len > 0.035) vel *= 0.035 / len;
      if (len < 0.0006) { gl_FragColor = base; return; }
      vec4 sum = base;
      for (int i = 1; i <= 8; i++) {
        float t = float(i) / 8.0 - 0.5;
        sum += texture2D(tDiffuse, vUv + vel * t);
      }
      gl_FragColor = sum / 9.0;
    }`,
};

export class MotionBlurPass extends ShaderPass {
  constructor(depthTexture) {
    super(shader);
    this.uniforms.tDepth.value = depthTexture;
    this.viewProj = new THREE.Matrix4();
    this.hasPrev = false;
    this.shutter = 0.5; // share of a 60 fps frame the shutter is open
  }

  // Call once per frame after the camera has moved. cut: the camera jumped, don't smear it.
  update(camera, dt, cut = false) {
    const u = this.uniforms;
    camera.updateMatrixWorld();
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.invViewProj.value.copy(this.viewProj).invert();
    const last = this.hasPrev ? u.camPos.value.clone() : null;
    camera.getWorldPosition(u.camPos.value);
    // a reset or a new track moves the camera far in one frame: that's a cut, not motion
    if (last && last.distanceTo(u.camPos.value) > 15) cut = true;
    // blur as long as a fixed exposure time, whatever the frame rate
    u.scale.value = this.hasPrev && !cut && dt > 0 ? (this.shutter / 60) / Math.max(dt, 1 / 240) : 0;
    if (!this.hasPrev || cut) u.prevViewProj.value.copy(this.viewProj);
    this.hasPrev = true;
  }

  // Call after rendering: this frame becomes the previous one.
  endFrame() {
    this.uniforms.prevViewProj.value.copy(this.viewProj);
  }

  reset() {
    this.hasPrev = false;
    this.uniforms.scale.value = 0;
  }
}

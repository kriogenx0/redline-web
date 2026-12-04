// The 3D view: renderer, sky and lighting, cameras, cars, effects.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildWorld, setTreeLights } from './world.js';
import { createCar, updateCar } from './carMesh.js';
import { buildGarageRoom } from './garageRoom.js';
import { Skids, Smoke, FarShadows } from './effects.js';
import { MotionBlurPass } from './motionBlur.js';

export const QUALITY = {
  low: { name: 'Low', pixels: 1, shadow: 1024, shadows: true, aa: false, ao: false },
  medium: { name: 'Medium', pixels: 1.25, shadow: 2048, shadows: true, aa: true, ao: false },
  high: { name: 'High', pixels: 1.6, shadow: 4096, shadows: true, aa: true, ao: true },
};

// Outdoor light per theme. sun/sky/env are light intensities, clouds is sky cover (0-1).
const SUN = {
  green: { elev: 42, azim: 140, exposure: 0.31, turbidity: 3.2, rayleigh: 2.0, sun: 12, sky: 0.24, env: 0.27, clouds: 0.35, haze: 0.00032 },
  desert: { elev: 48, azim: 200, exposure: 0.27, turbidity: 6, rayleigh: 1.2, sun: 13, sky: 0.17, env: 0.25, clouds: 0.12, haze: 0.00042 },
  snow: { elev: 26, azim: 160, exposure: 0.25, turbidity: 2.4, rayleigh: 2.2, sun: 10, sky: 0.2, env: 0.28, clouds: 0.3, haze: 0.0003 },
  city: { elev: 34, azim: 250, exposure: 0.34, turbidity: 4, rayleigh: 2.4, sun: 10.5, sky: 0.3, env: 0.34, clouds: 0.28, haze: 0.0004 },
};

// Sky light against direct sun. Real shade is about a fifth as bright as full sun; less than
// that and the sides of cars facing away from the sun go almost black.
const FILL = 1.7;

// Sunlight color for a given elevation: warmer as the sun gets low.
function sunColor(elev) {
  const t = THREE.MathUtils.clamp((elev - 8) / 40, 0, 1);
  return new THREE.Color().setRGB(1, 0.78 + 0.18 * t, 0.58 + 0.34 * t);
}

export class View {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 6000);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.sky = new Sky();
    this.sky.scale.setScalar(10000);
    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xfff1dd, 3.0);
    this.sun.castShadow = true;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x4a5a3a, 0.6);
    // showroom fill light, opposite the key; off outdoors (the sky does that job there)
    this.fill = new THREE.DirectionalLight(0xdfe8ff, 0);
    this.scene.add(this.fill);
    this.scene.add(this.hemi);
    this.cars = [];
    this.camMode = 0;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.skids = new Skids(this.scene);
    this.smoke = new Smoke(this.scene);
    this.setQuality(quality);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'high';
    const Q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixels) * (this.scale ?? 1));
    this.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.setupComposer(Q.ao);
    this.resize();
  }

  // Ambient occlusion: darkens creases, wheel arches, the ground under cars and the base of
  // walls and trees, where sky light can't reach. Without it everything looks pasted on.
  setupComposer(on) {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.blur = null;
    if (!on) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const ao = new SceneAO(this.scene, this.camera, 1, 1);
    ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 1.5, scale: 1.1, samples: 24, distanceFallOff: 1 });
    ao.updatePdMaterial({ lumaPhi: 4, depthPhi: 2, normalPhi: 3, radius: 10, rings: 3, samples: 24 });
    ao.blendIntensity = 0.8;
    this.composer.addPass(ao);
    // motion blur reuses the depth the occlusion pass already drew
    this.blur = new MotionBlurPass(ao.depthTexture);
    this.composer.addPass(this.blur);
    this.composer.addPass(new OutputPass());
    this.ao = ao;
  }

  // Phones: drop the render resolution while frames run slow (hot or older phones), and
  // creep back up when there is headroom. Measured with the real clock, since dt is capped.
  resetScale() {
    this.frameMs = 16;
    this.scaleClock = 0;
    this.lastFrameAt = 0;
    if ((this.scale ?? 1) !== 1) this.applyScale(1);
  }

  applyScale(v) {
    this.scale = v;
    const Q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixels) * v);
    this.resize();
  }

  adaptScale() {
    const now = performance.now();
    const ms = this.lastFrameAt ? Math.min(200, now - this.lastFrameAt) : 16;
    this.lastFrameAt = now;
    this.frameMs = this.frameMs * 0.95 + ms * 0.05;
    this.scaleClock += ms;
    if (this.scaleClock < 1500) return;
    this.scaleClock = 0;
    const s = this.scale ?? 1;
    if (this.frameMs > 26 && s > 0.55) this.applyScale(Math.max(0.55, s - 0.1));
    else if (this.frameMs < 18 && s < 1) this.applyScale(Math.min(1, s + 0.05));
  }

  draw() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setTheme(theme) {
    const s = SUN[theme] ?? SUN.green;
    const phi = THREE.MathUtils.degToRad(90 - s.elev);
    const theta = THREE.MathUtils.degToRad(s.azim);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    const setSky = (sky) => {
      const u = sky.material.uniforms;
      u.turbidity.value = s.turbidity;
      u.rayleigh.value = s.rayleigh;
      u.mieCoefficient.value = 0.004;
      u.mieDirectionalG.value = 0.82;
      u.cloudCoverage.value = s.clouds;
      u.cloudDensity.value = 0.45;
      u.sunPosition.value.copy(this.sunDir);
    };
    setSky(this.sky);
    this.renderer.toneMappingExposure = s.exposure;
    this.fill.intensity = 0;
    // direct sun carries most of the light so shapes and shadows read clearly
    this.sun.color.copy(sunColor(s.elev));
    this.sun.intensity = s.sun;
    // reflections and ambient light from the same sky
    const envScene = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(1000);
    setSky(sky2);
    envScene.add(sky2);
    const groundCol = theme === 'snow' ? 0xcfd6de : theme === 'desert' ? 0x6e5a3e : theme === 'city' ? 0x3a3c40 : 0x34402c;
    // ground in the reflections: cars show a horizon line instead of mirroring sky underneath
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: groundCol }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    envScene.add(ground);
    // haze takes the color of the sky at the horizon so distant ground melts into it
    const horizon = this.horizonColor(sky2);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0, 0.1, 2000);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = s.env * FILL;
    // sky fill: horizon-tinted from above, bounced ground color from below
    this.hemi.color.copy(horizon).lerp(new THREE.Color(0x9cc0ff), 0.5).multiplyScalar(1 / Math.max(horizon.r, horizon.g, horizon.b, 1e-3));
    this.hemi.groundColor.set(theme === 'snow' ? 0xd0d8e0 : theme === 'desert' ? 0x8a7350 : theme === 'city' ? 0x55565a : 0x4f5a3a);
    this.hemi.intensity = s.sky * FILL;
    this.scene.fog = new THREE.FogExp2(horizon, s.haze);
    this.smoke.setLight(this.sun.color, s.sun, THREE.MathUtils.degToRad(s.elev), horizon, s.env * FILL);
  }

  // Average sky color a few degrees above the horizon, in linear light, for the haze.
  horizonColor(sky) {
    const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    const cam = new THREE.PerspectiveCamera(40, 1, 1, 5000);
    const scene = new THREE.Scene();
    const prevParent = sky.parent;
    scene.add(sky);
    const px = new Uint16Array(16 * 16 * 4);
    const sum = [0, 0, 0];
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      cam.position.set(0, 0, 0);
      cam.lookAt(Math.cos(a), 0.06, Math.sin(a));
      this.renderer.setRenderTarget(rt);
      this.renderer.render(scene, cam);
      try {
        this.renderer.readRenderTargetPixels(rt, 0, 0, 16, 16, px);
      } catch {
        px.fill(0);
      }
      for (let i = 0; i < px.length; i += 4) {
        for (let c = 0; c < 3; c++) sum[c] += THREE.DataUtils.fromHalfFloat(px[i + c]);
        n++;
      }
    }
    this.renderer.setRenderTarget(null);
    rt.dispose();
    if (prevParent) prevParent.add(sky);
    const col = new THREE.Color().setRGB(sum[0] / n, sum[1] / n, sum[2] / n, THREE.LinearSRGBColorSpace);
    // some GPUs can't read back half floats: fall back to a typical clear-sky horizon
    if (!(col.r + col.g + col.b > 0.3) || !Number.isFinite(col.r + col.g + col.b)) return new THREE.Color(0xb8cde0).multiplyScalar(4.5);
    return col;
  }

  // Load a track and the entrants' cars.
  load(track, venue, entrants) {
    this.clear();
    const { root, theme } = buildWorld(track, venue, this.quality);
    this.world = root;
    this.scene.add(root);
    this.setTheme(theme);
    this.track = track;
    const spots = root.userData.treeSpots;
    if (spots?.length) {
      const ext = this.shadowExtent();
      this.farShadows = new FarShadows(spots, this.sunDir, ext * 0.62, ext * 0.92);
      root.add(this.farShadows.mesh);
    }
    this.cars = entrants.map((e) => {
      const g = createCar(e.vehicle.spec, e.paint ?? e.color, this.quality, !e.isPlayer || this.quality === 'low', e.wheels);
      g.traverse((o) => {
        if (!o.isMesh) return;
        // on high every car casts a real shadow; lower levels keep it to the player's car
        o.castShadow = o.castShadow && (e.isPlayer || this.quality === 'high' || (this.quality !== 'low' && !g.userData.model));
        // cars take shadows from each other, their own wings and mirrors, and the scenery
        if (this.quality !== 'low' && o.castShadow) o.receiveShadow = true;
      });
      this.scene.add(g);
      return { group: g, entrant: e };
    });
    this.cones = null;
  }

  setCones(cones) {
    if (!cones.length) return;
    const geo = new THREE.ConeGeometry(0.22, 0.6, 10);
    geo.translate(0, 0.3, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.6 });
    this.cones = new THREE.InstancedMesh(geo, mat, cones.length);
    this.cones.castShadow = true;
    this.scene.add(this.cones);
    this.coneData = cones;
  }

  setGhost(spec, color = '#88ccff') {
    if (this.ghost) this.scene.remove(this.ghost);
    this.ghost = createCar(spec, color, 'low', true);
    this.ghost.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.transparent = true;
        o.material.opacity = 0.35;
        o.castShadow = false;
        o.material.depthWrite = false;
      }
    });
    this.ghost.visible = false;
    this.scene.add(this.ghost);
  }

  clear() {
    // the garage room is built once and kept between visits
    this.garageRoom?.removeFromParent();
    if (this.world) {
      this.scene.remove(this.world);
      disposeTree(this.world);
    }
    this.farShadows = null;
    for (const c of this.cars) {
      this.scene.remove(c.group);
      disposeTree(c.group);
    }
    if (this.cones) this.scene.remove(this.cones);
    if (this.ghost) this.scene.remove(this.ghost);
    this.ghost = null;
    this.cars = [];
    this.skids.clear();
    this.smoke.clear();
  }

  cycleCamera() {
    this.camMode = (this.camMode + 1) % 4;
    this.camInit = false;
  }

  frame(dt, session) {
    for (const c of this.cars) {
      updateCar(c.group, c.entrant.vehicle);
      const v = c.entrant.vehicle;
      const [vx, vz] = v.worldVelocity();
      // tire marks and smoke
      for (let i = 0; i < 4; i++) {
        const w = v.wheels[i];
        const thr = w.surface.loose ? 2.5 : 3.2;
        const sliding = w.slip > thr && v.speed > 2;
        const strength = Math.min(1, (w.slip - thr) / 8);
        const [wx, wz] = v.toWorld(i < 2 ? v.spec.a : -v.spec.b, (i % 2 === 0 ? 1 : -1) * v.spec.track * 0.5);
        this.skids.add(c, i, wx, v.y + 0.12, wz, sliding, w.surface.loose, strength);
        // puffs leave the tire with part of the car's speed, then hang in the air behind it
        const kind = w.surface.loose ? w.surface.kind : 'smoke';
        if (sliding && Math.random() < dt * (w.surface.loose ? 30 : 45)) this.smoke.emit(wx, v.y + 0.35, wz, kind, strength, vx * 0.35, vz * 0.35);
        else if (w.surface.loose && v.speed > 8 && Math.random() < dt * 10) this.smoke.emit(wx, v.y + 0.3, wz, w.surface.kind, 0.3, vx * 0.3, vz * 0.3);
      }
      if (v.wrecked && Math.random() < dt * 6) this.smoke.emit(v.x, v.y + 1, v.z, 'wreck', 1);
    }
    if (this.cones && this.coneData) {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const one = new THREE.Vector3(1, 1, 1);
      this.coneData.forEach((c, i) => {
        q.setFromEuler(new THREE.Euler(c.hit ? Math.PI / 2 : 0, c.spin, 0));
        m.compose(new THREE.Vector3(c.x, c.hit ? 0.2 : 0, c.z), q, one);
        this.cones.setMatrixAt(i, m);
      });
      this.cones.instanceMatrix.needsUpdate = true;
    }
    if (session?.mode === 'drag' && this.world) setTreeLights(this.world, session.tree.stage, session.tree.foul);
    this.smoke.update(dt);
    this.updateCamera(dt, session);
    if (this.blur) {
      this.blur.enabled = true;
      this.blur.update(this.camera, dt, this.camMode !== this.blurMode);
      this.blurMode = this.camMode;
    }
    this.draw();
    this.blur?.endFrame();
  }

  updateCamera(dt, session) {
    if (this.camera.view) this.camera.clearViewOffset();
    const player = this.cars.find((c) => c.entrant.isPlayer) ?? this.cars[0];
    if (!player) return;
    const v = player.entrant.vehicle;
    const [fx, fz] = v.forward;
    const g = player.group.userData;
    const speed = v.speed;
    let pos;
    let look;
    const mode = this.camMode;
    if (mode === 0 || mode === 3) {
      // chase cam follows the velocity direction a bit so slides look right
      const [vx, vz] = v.worldVelocity();
      let dx = fx;
      let dz = fz;
      if (speed > 3 && v.u > 0) {
        dx = fx * 0.7 + (vx / speed) * 0.3;
        dz = fz * 0.7 + (vz / speed) * 0.3;
        const l = Math.hypot(dx, dz);
        dx /= l;
        dz /= l;
      }
      const dist = mode === 0 ? 5.2 + g.length * 0.55 + speed * 0.025 : 11 + g.length;
      const h = mode === 0 ? 1.6 + g.height * 0.55 : 4.2;
      pos = new THREE.Vector3(v.x - dx * dist, v.y + h, v.z - dz * dist);
      look = new THREE.Vector3(v.x + fx * 3, v.y + g.height * 0.6, v.z + fz * 3);
      const k = 1 - Math.exp(-dt * (mode === 0 ? 9 : 5));
      if (!this.camInit) {
        this.camPos.copy(pos);
        this.camLook.copy(look);
        this.camInit = true;
      }
      this.camPos.lerp(pos, k);
      this.camLook.lerp(look, 1 - Math.exp(-dt * 14));
      // keep above ground
      if (this.track?.heightAt) {
        const gy = this.track.heightAt(this.camPos.x, this.camPos.z, (this.camHint ??= { i: -1 }));
        if (this.camPos.y < gy + 0.8) this.camPos.y = gy + 0.8;
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camera.fov = 58 + Math.min(14, speed * 0.16);
    } else if (mode === 1) {
      // hood
      const p = new THREE.Vector3(0, g.height * 0.72, 0.4).applyMatrix4(player.group.matrixWorld);
      const l = new THREE.Vector3(0, g.height * 0.62, 20).applyMatrix4(player.group.matrixWorld);
      this.camera.position.copy(p);
      this.camera.lookAt(l);
      this.camera.fov = 70;
      this.camInit = false;
    } else {
      // bumper
      const p = new THREE.Vector3(0, 0.55, g.length / 2 + 0.1).applyMatrix4(player.group.matrixWorld);
      const l = new THREE.Vector3(0, 0.5, 30).applyMatrix4(player.group.matrixWorld);
      this.camera.position.copy(p);
      this.camera.lookAt(l);
      this.camera.fov = 75;
      this.camInit = false;
    }
    this.camera.updateProjectionMatrix();
    // shadows follow the camera target
    const tgt = new THREE.Vector3(v.x + fx * 25, v.y, v.z + fz * 25);
    this.sun.target.position.copy(tgt);
    this.sun.position.copy(tgt).addScaledVector(this.sunDir ?? new THREE.Vector3(0.5, 1, 0.3), 200);
    this.farShadows?.update(tgt);
    const sc = this.sun.shadow.camera;
    const ext = this.shadowExtent();
    sc.left = -ext;
    sc.right = ext;
    sc.top = ext;
    sc.bottom = -ext;
    sc.near = 10;
    sc.far = 500;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = this.quality === 'low' ? 1 : this.quality === 'medium' ? 2.5 : 4;
  }

  // half-width of the area around the car the shadow map covers
  shadowExtent() {
    return this.quality === 'low' ? 60 : 90;
  }

  updateGhost(sample) {
    if (!this.ghost) return;
    if (!sample) {
      this.ghost.visible = false;
      return;
    }
    this.ghost.visible = true;
    this.ghost.position.set(sample[0], sample[1], sample[2]);
    this.ghost.rotation.set(0, sample[3], 0);
  }

  // Turntable view of a single car for the garage.
  // room: 'studio' (the dealer's plain floor) or 'garage' (your workshop, garageRoom.js)
  showroom(spec, color, wheels, room = 'studio') {
    this.clear();
    const g = new THREE.Group();
    if (room === 'garage') {
      if (!this.garageRoom) {
        this.garageRoom = buildGarageRoom(this.quality);
        // reflections come from the room itself, so paint and floor pick up the hexagon lights
        const envScene = new THREE.Scene();
        envScene.add(this.garageRoom, new THREE.AmbientLight(0xffffff, 0.35));
        this.garageEnv = this.pmrem.fromScene(envScene, 0, 0.1, 60, { position: new THREE.Vector3(0, 1.2, 0) }).texture;
        envScene.remove(this.garageRoom);
      }
      g.add(this.garageRoom);
    } else {
      const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.75, metalness: 0, envMapIntensity: 0.25 }));
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      g.add(floor);
    }
    this.room = room;
    this.world = g;
    this.scene.add(g);
    this.setTheme('city');
    this.scene.fog = null;
    if (!this.roomEnv) this.roomEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = room === 'garage' ? this.garageEnv : this.roomEnv;
    // a large soft key 45 degrees off to the side and above, a weaker fill from the other side,
    // and a dim studio around them, so the body reads in light and shade instead of evenly lit
    this.scene.environmentIntensity = 0.55;
    this.renderer.toneMappingExposure = 0.95;
    this.hemi.color.set(0xd6e2f5);
    this.hemi.groundColor.set(0x2e2c2a);
    this.hemi.intensity = 0.3;
    const car = createCar(spec, color, this.quality, this.quality === 'low', wheels);
    this.scene.add(car);
    this.cars = [{ group: car, entrant: null }];
    this.showcar = car;
    const el = THREE.MathUtils.degToRad(35);
    const az = THREE.MathUtils.degToRad(45);
    this.sunDir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.sun.intensity = 3.4;
    this.sun.color.set(0xfff6ea);
    this.sun.shadow.radius = 7;
    this.fill.position.set(-Math.sin(az) * 0.8, 0.35, -Math.cos(az) * 0.8).multiplyScalar(50);
    this.fill.intensity = 0.7;
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(this.sunDir).multiplyScalar(50);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -8;
    sc.right = sc.top = 8;
    sc.near = 1;
    sc.far = 120;
    sc.updateProjectionMatrix();
    if (room === 'garage') {
      // a dark shop lit from above by the light grid: key high overhead, little fill
      this.scene.environmentIntensity = 1.5;
      this.renderer.toneMappingExposure = 1.0;
      this.hemi.intensity = 0.15;
      this.fill.intensity = 0.3;
      this.sun.intensity = 3.0;
      this.sunDir.set(0.15, 1, 0.1).normalize();
      this.sun.position.copy(this.sunDir).multiplyScalar(50);
    }
    this.orbit = this.orbit ?? 0.7;
  }

  showroomFrame(dt) {
    if (this.blur) {
      this.blur.enabled = false;
      this.blur.reset();
    }
    this.orbit += dt * 0.25;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const narrow = w <= 700;
    const sheet = document.getElementById('panel');
    const covered = narrow && sheet && !sheet.hidden ? sheet.getBoundingClientRect().height / h : 0;
    const side = !narrow && sheet && !sheet.hidden ? (sheet.getBoundingClientRect().right + 16) / w : 0;
    // shift the picture so the car sits in the visible part of the screen
    this.camera.setViewOffset(w, h, -side * w * 0.5, covered * h * 0.5, w, h);
    const r = w < h ? 9.5 : 7.2;
    this.camera.position.set(Math.sin(this.orbit) * r, 2.1, Math.cos(this.orbit) * r);
    this.camera.lookAt(0, 0.7, 0);
    this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
}

// GTAO that also leaves out see-through overlays (tire marks, blob shadows, the ghost car),
// which would otherwise occlude the road they lie on.
class SceneAO extends GTAOPass {
  _overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const mt = o.material;
      if (o.isPoints || o.isLine || o.isSprite || (o.isMesh && mt && !Array.isArray(mt) && mt.transparent && !mt.depthWrite)) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
  });
}

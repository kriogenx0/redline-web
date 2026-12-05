// Vehicle dynamics.
//
// Planar body: forward speed u, sideways speed v, yaw rate r, driven by four tire forces,
// aero drag and gravity on slopes.
//
// Ride model (7 degrees of freedom): the sprung body heaves, pitches and rolls on four
// spring/damper corners joined by anti-roll bars; each wheel is an unsprung mass on a tire
// spring that follows the road's bumps. Tire loads come out of this model, so springs,
// dampers, anti-roll bars, ride height, bump stops, roll centres and anti-dive/anti-squat
// geometry decide how load moves between the tires and how fast.
//
// Tires: combined-slip Magic Formula curve with per-compound peak slip and breakaway, load
// sensitivity (a heavily loaded tire grips less per newton, which is why load transfer costs
// grip), relaxation length, tread temperature and hot pressure, and camber relative to the
// road from static camber, body roll and the suspension's camber recovery. Toe and Ackermann
// give each wheel its own steer angle.
//
// Drivetrain: engine torque curve with throttle response and turbo spool that depends on
// exhaust flow, clutch, gearbox, clutch-type LSDs with preload and separate acceleration and
// braking lock (1.5-way, 2-way), viscous LSDs, open diffs and an AWD centre coupling with a
// set torque split. Brakes heat up and fade.
//
// World frame: x/z ground plane, y up. forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw).
// Body frame: px forward, py left.
import { clamp, approach, G, sign } from './math.js';
import { engineTorque, smoothstep } from './spec.js';

const RHO = 1.225;
const RPM = 60 / (Math.PI * 2);
const DEG = Math.PI / 180;
const AMBIENT = 25;
const MAX_DT = 1 / 300;

// Magic Formula shape with its peak at s = 1 and a sliding plateau at `slide` x peak.
function mfParams(slide) {
  const C = 2 - (2 / Math.PI) * Math.asin(clamp(slide, 0.3, 0.99));
  return { C, B: Math.tan(Math.PI / (2 * C)) };
}
function mf(p, s) {
  return Math.sin(p.C * Math.atan(p.B * s));
}

// Road roughness under a wheel: height (m) and slope (m/m) at distance s along its path.
// Kerbs are short sharp ripples; gravel and grass are longer random undulations.
function roughness(surf, s, phase) {
  const bump = surf.bump ?? 0;
  if (surf.kind === 'kerb') {
    const k = (2 * Math.PI) / 0.9;
    const h = 0.018 * (0.5 + 0.5 * Math.sin(k * s + phase));
    return [h, 0.009 * k * Math.cos(k * s + phase)];
  }
  const amp = 0.0015 + bump * 0.3;
  const k1 = (2 * Math.PI) / 4.6;
  const k2 = (2 * Math.PI) / 1.7;
  const k3 = (2 * Math.PI) / 0.62;
  const p2 = phase * 1.7;
  const p3 = phase * 2.3;
  const h = amp * (0.66 * Math.sin(k1 * s + phase) + 0.25 * Math.sin(k2 * s + p2) + 0.09 * Math.sin(k3 * s + p3));
  let d = amp * (0.66 * k1 * Math.cos(k1 * s + phase) + 0.25 * k2 * Math.cos(k2 * s + p2) + 0.09 * k3 * Math.cos(k3 * s + p3));
  let hh = h;
  if (surf.loose) {
    // loose surfaces also have sharp crests and holes every ten metres or so: this is where
    // suspension travel matters
    const kb = (2 * Math.PI) / 10.7;
    const sb = Math.sin(kb * s + phase * 0.4);
    const big = bump * 0.75;
    hh += big * sb ** 7;
    d += big * 7 * sb ** 6 * kb * Math.cos(kb * s + phase * 0.4);
  }
  return [hh, d];
}

export const DEFAULT_SURFACE = { kind: 'asphalt', mu: 1.1, roll: 0.012, loose: false, snow: false, wall: false };

export class Vehicle {
  constructor(spec, { x = 0, z = 0, yaw = 0 } = {}) {
    this.spec = spec;
    this.x = x;
    this.z = z;
    this.y = 0;
    this.yaw = yaw;
    this.u = 0; // forward speed
    this.v = 0; // left speed
    this.r = 0; // yaw rate
    this.ax = 0;
    this.ay = 0;
    this.gear = 1;
    this.rpm = spec.idle;
    this.boost = 0;
    this.throttlePos = 0;
    this.shiftTimer = 0;
    this.pendingGear = 1;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.clutchSlip = 0;
    this.nosLeft = spec.nosBottle;
    this.nosOn = false;
    this.damage = 0; // 0..1
    this.lastImpact = 0;
    this.limiterHit = false;
    this.reverseTimer = 0;
    this.distance = 0;
    this.pitch = 0;
    this.roll = 0;
    this.heave = 0;
    // ride model state (deviation from static ride height): body heave z (up), pitch th
    // (nose up), roll ph (left side up), and each wheel's height zu
    this.ride = { z: 0, zd: 0, th: 0, thd: 0, ph: 0, phd: 0 };
    this.brakeTemp = [AMBIENT + 60, AMBIENT + 50];
    const tc = spec.tireGrip;
    const warm = tc.temp - 0.35 * tc.window; // tires start warmed, like after an out lap
    this.mf = mfParams(tc.slide);
    this.mfLoose = mfParams(Math.max(tc.slide, 0.94));
    this.wheels = [0, 1, 2, 3].map((i) => ({
      front: i < 2,
      left: i % 2 === 0,
      w: 0, // angular speed rad/s
      angle: 0, // visual spin
      fz: 0,
      fzGrip: 0,
      fx: 0,
      fy: 0,
      slip: 0, // sliding speed m/s, for sound and marks
      kappa: 0,
      alpha: 0, // relaxed slip angle (tan)
      camber: 0, // degrees relative to the road, + = top leans left
      temp: Math.max(AMBIENT, warm), // grip temperature (C)
      tS: Math.max(AMBIENT, warm), // tread surface
      tC: Math.max(AMBIENT, warm), // carcass
      zu: 0,
      zud: 0,
      comp: 0, // suspension compression from static (m)
      bottomed: false,
      lockup: false,
      surface: DEFAULT_SURFACE,
      hint: { i: -1 },
      compression: 0,
    }));
    this.staticLoads();
    this.assists = { abs: true, tcs: true, stability: true, autoShift: true };
  }

  // Static corner loads: total on the tire and the part carried by the spring.
  staticLoads() {
    const sp = this.spec;
    const fAx = sp.mass * G * sp.front;
    const rAx = sp.mass * G * (1 - sp.front);
    this.fz0 = [fAx / 2, fAx / 2, rAx / 2, rAx / 2];
    this.fs0 = [0, 1, 2, 3].map((i) => this.fz0[i] - sp.unsprung[i < 2 ? 0 : 1] * G);
    this.wheels.forEach((w, i) => (w.fz = w.fzGrip = this.fz0[i]));
  }

  get speed() {
    return Math.hypot(this.u, this.v);
  }

  get forward() {
    return [Math.sin(this.yaw), Math.cos(this.yaw)];
  }

  get left() {
    return [Math.cos(this.yaw), -Math.sin(this.yaw)];
  }

  // Body-frame point to world.
  toWorld(px, py) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return [this.x + s * px + c * py, this.z + c * px - s * py];
  }

  wheelOffset(i) {
    const sp = this.spec;
    return [i < 2 ? sp.a : -sp.b, (i % 2 === 0 ? 1 : -1) * sp.track * 0.5];
  }

  ratio(gear = this.gear) {
    const sp = this.spec;
    if (gear === 0) return 0;
    if (gear < 0) return -sp.reverse * sp.final;
    return sp.gears[gear - 1] * sp.final;
  }

  shift(dir) {
    const top = this.spec.gears.length;
    const target = clamp((this.shiftTimer > 0 ? this.pendingGear : this.gear) + dir, -1, top);
    if (target === this.gear && this.shiftTimer <= 0) return;
    if (target < 0 && this.u > 2) return;
    this.pendingGear = target;
    this.shiftTimer = this.spec.shiftTime;
    this.justShifted = dir;
  }

  autoShift(throttle, dt) {
    const sp = this.spec;
    this.shiftCooldown = Math.max(0, (this.shiftCooldown ?? 0) - dt);
    if (this.shiftTimer > 0 || this.gear <= 0 || this.shiftCooldown > 0) return;
    const top = sp.gears.length;
    const up = sp.redline * (0.6 + 0.37 * clamp(throttle, 0, 1));
    if (this.gear < top && this.rpm > up && this.clutchSlip < 0.5) {
      this.shift(1);
      this.shiftCooldown = 0.9;
      return;
    }
    if (this.gear > 1) {
      const lower = (this.rpm * this.ratio(this.gear - 1)) / this.ratio(this.gear);
      const upLower = sp.redline * (0.6 + 0.37 * clamp(throttle, 0, 1));
      if (lower < upLower * 0.82 && this.rpm < sp.redline * (0.28 + 0.3 * throttle)) {
        this.shift(-1);
        this.shiftCooldown = 0.6;
      }
    }
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1 (left +), handbrake 0..1, nitrous bool }
  // env: { surfaceAt(x, z, hint), heightAt(x, z, hint), slopeAt(x,z,hint) } optional
  step(dt, input, env) {
    if (dt > MAX_DT) {
      const n = Math.ceil(dt / MAX_DT);
      for (let k = 0; k < n; k++) this.substep(dt / n, input, env);
    } else this.substep(dt, input, env);
  }

  substep(dt, input, env) {
    const sp = this.spec;
    const m = sp.mass;

    // --- driver controls, with automatic reverse ---
    let throttle = clamp(input.throttle ?? 0, 0, 1);
    let brake = clamp(input.brake ?? 0, 0, 1);
    if (this.assists.autoShift) {
      if (!input.hold && this.gear > 0 && brake > 0.3 && throttle < 0.1 && this.u < 0.6) {
        this.reverseTimer += dt;
        if (this.reverseTimer > 0.35) {
          this.gear = -1;
          this.pendingGear = -1;
          this.reverseTimer = 0;
        }
      } else if (this.gear < 0 && throttle > 0.3 && this.u > -0.6) {
        this.gear = 1;
        this.pendingGear = 1;
      } else this.reverseTimer = 0;
      if (this.gear < 0) [throttle, brake] = [brake, throttle];
    }
    this.throttle = throttle;
    this.brake = brake;
    // the throttle body opens at a finite rate (an ECU tune and a light flywheel sharpen it)
    this.throttlePos = approach(this.throttlePos, throttle, dt * sp.throttleRate);

    // Steering: rate limited, less lock at speed, optional counter-steer help.
    const speedFactor = 1 / (1 + Math.max(0, this.u) / 28);
    let target = clamp(input.steer ?? 0, -1, 1) * sp.maxSteer * speedFactor;
    if (this.assists.stability && this.u > 5) {
      const beta = Math.atan2(this.v, Math.abs(this.u));
      target += clamp(beta * 0.55, -0.25, 0.25) * (input.counterHelp ?? 1);
    }
    target = clamp(target, -sp.maxSteer, sp.maxSteer);
    this.steer = approach(this.steer, target, dt * 3.2);

    // --- shifting ---
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) {
        this.gear = this.pendingGear;
        this.shiftTimer = 0;
      }
    } else if (this.assists.autoShift) this.autoShift(throttle, dt);

    const ws = this.wheels;

    // --- aero: drag and front/rear downforce, which grows as the car runs lower ---
    const q = 0.5 * RHO * this.u * this.u * sp.area;
    const ride = this.ride;
    const hF = sp.rideOffset[0] + ride.z + sp.a * ride.th;
    const hR = sp.rideOffset[1] + ride.z - sp.b * ride.th;
    const ground = (h) => clamp(1 - h * 3.2, 0.8, 1.3);
    const liftF = q * sp.clF * (sp.clF < 0 ? ground(hF) : 1);
    const liftR = q * sp.clR * (sp.clR < 0 ? ground(hR) : 1);
    this.downforce = -(liftF + liftR);

    // --- tire loads from the ride model, plus load that goes straight through the links ---
    this.tireLoads(sp);

    // --- engine ---
    const ratio = this.ratio(this.gear);
    const fs = sp.frontShare;
    const drivenFront = fs > 0;
    const drivenRear = fs < 1;
    let wheelRpm = 0;
    {
      let sum = 0;
      let n = 0;
      if (drivenFront) {
        sum += ws[0].w + ws[1].w;
        n += 2;
      }
      if (drivenRear) {
        sum += ws[2].w + ws[3].w;
        n += 2;
      }
      wheelRpm = (sum / n) * ratio * RPM;
    }
    const inGear = this.gear !== 0 && this.shiftTimer <= 0;
    const stall = sp.idle * 1.15;
    const launch = sp.idle + throttle * (Math.min(sp.redline * 0.55, 4200) - sp.idle);
    let rpm;
    if (!inGear) {
      // Free revving between gears or in neutral; a lighter rotating assembly revs faster.
      const freeTarget = sp.idle + this.throttlePos * (sp.redline - sp.idle);
      const rate = (1600 / (sp.engineInertia / 0.18)) * dt * RPM;
      rpm = approach(this.rpm, this.gear === 0 ? freeTarget : Math.max(sp.idle, wheelRpm * 0.98), rate);
      this.clutchSlip = 1;
    } else if (Math.abs(wheelRpm) < Math.max(stall, launch * 0.98)) {
      rpm = approach(this.rpm, Math.max(Math.abs(wheelRpm), launch), dt * 12000);
      this.clutchSlip = 1 - Math.abs(wheelRpm) / Math.max(1, rpm);
    } else {
      rpm = Math.abs(wheelRpm);
      this.clutchSlip = 0;
    }
    this.rpm = clamp(rpm, 0, sp.limiter + 300);

    // Turbo: boost target follows rpm and throttle; the turbine spools faster the more
    // exhaust flows through it (high rpm, full throttle), so lag is worst low in the revs.
    const spool = smoothstep(sp.spoolStart, sp.spoolFull, this.rpm);
    const boostTarget = sp.maxBoost * sp.boostSet * spool * this.throttlePos;
    const flow = clamp((this.rpm / sp.spoolFull) * (0.35 + 0.65 * this.throttlePos), 0.25, 1.6);
    const tc = boostTarget > this.boost ? sp.boostLag / Math.pow(flow, 1.4) : 0.12;
    this.boost += (boostTarget - this.boost) * Math.min(1, dt / Math.max(0.02, tc));
    this.blowOff = this.boost > 0.3 && throttle < 0.2;

    this.limiterHit = this.rpm >= sp.limiter;
    let tcsCut = 1;
    if (this.assists.tcs && this.gear > 0) {
      let worst = 0;
      for (let i = 0; i < 4; i++) {
        const w = ws[i];
        if ((w.front && drivenFront) || (!w.front && drivenRear)) worst = Math.max(worst, w.kappa / (sp.tireGrip.slip / 0.12));
      }
      if (worst > 0.14) tcsCut = clamp(1 - (worst - 0.14) * 6, 0.15, 1);
    }
    const effThrottle = this.throttlePos * tcsCut * (this.limiterHit ? 0 : 1);
    let torque = engineTorque(sp, Math.max(this.rpm, 900), effThrottle, this.boost) * (1 - this.damage * 0.35);
    if (throttle < 0.05) torque -= sp.engineBrake * (15 + this.rpm * 0.012);
    this.nosOn = false;
    if (input.nitrous && this.nosLeft > 0 && throttle > 0.7 && this.gear > 0 && inGear) {
      torque += sp.nos / Math.max(200, this.rpm / RPM);
      this.nosLeft = Math.max(0, this.nosLeft - dt);
      this.nosOn = true;
    }
    const driveTorque = inGear ? torque * ratio * 0.9 : 0;
    this.engineTorque = torque;

    // Reflected engine inertia keeps the driven wheels steady.
    const nDriven = (drivenFront ? 2 : 0) + (drivenRear ? 2 : 0);
    const reflected = inGear && this.clutchSlip < 0.5 ? (sp.engineInertia * ratio * ratio) / nDriven : 0;
    const inertiaOf = (w) => sp.wheelInertia + (((w.front && drivenFront) || (!w.front && drivenRear)) ? reflected : 0);

    // --- centre coupling (AWD) and differentials ---
    const axle = [driveTorque * fs, driveTorque * (1 - fs)];
    if (drivenFront && drivenRear && sp.centerLock) {
      const wf = (ws[0].w + ws[1].w) / 2;
      const wr = (ws[2].w + ws[3].w) / 2;
      const iF = 2 * inertiaOf(ws[0]);
      const iR = 2 * inertiaOf(ws[2]);
      const eq = ((wf - wr) / dt) / (1 / iF + 1 / iR);
      const t = clamp(0.3 * eq, -sp.centerLock * Math.abs(wf - wr) - 20, sp.centerLock * Math.abs(wf - wr) + 20);
      axle[0] -= t;
      axle[1] += t;
    }
    const wheelDrive = [0, 0, 0, 0];
    const df = sp.diff;
    for (let ax = 0; ax < 2; ax++) {
      const driven = ax === 0 ? drivenFront : drivenRear;
      const t = axle[ax];
      if (!driven) continue;
      const wl = ws[ax * 2];
      const wr = ws[ax * 2 + 1];
      const dw = wl.w - wr.w;
      // locking torque available: clutch LSD = preload + ramp x input torque (separate ramps
      // on power and off power); viscous grows with the speed difference; open is just friction
      let cap;
      if (df.type === 'clutch') cap = df.preload + (t >= 0 ? df.accel : df.decel) * Math.abs(t);
      else if (df.type === 'viscous') cap = Math.min(500, df.preload + 35 * Math.abs(dw));
      else cap = df.preload;
      // the torque that would match the wheel speeds this step, limited by the lock
      const eq = (dw / dt) / (1 / inertiaOf(wl) + 1 / inertiaOf(wr));
      const lockT = clamp(eq * 0.5, -cap, cap);
      wheelDrive[ax * 2] = t / 2 - lockT;
      wheelDrive[ax * 2 + 1] = t / 2 + lockT;
    }

    // --- tires ---
    let fxSum = 0;
    let fySum = 0;
    let mz = 0;
    const handbrake = clamp(input.handbrake ?? 0, 0, 1);
    const tc0 = sp.tireGrip;
    const Lh = sp.track / (2 * sp.wheelbase);
    let rollSum = 0;
    const brakeMu = [this.brakeMu(0), this.brakeMu(1)];
    const brakePower = [0, 0];
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const ax = w.front ? 0 : 1;
      const [px, py] = this.wheelOffset(i);
      const [wx, wz] = this.toWorld(px, py);
      const surf = env?.surfaceAt ? env.surfaceAt(wx, wz, w.hint) : DEFAULT_SURFACE;
      w.surface = surf;
      // the contact patch takes time to build grip when load rises, but loses it quickly
      // when load drops, so a tire bouncing over bumps grips less on average
      const build = (dt * Math.max(Math.abs(this.u), 2)) / sp.tireGrip.relax;
      w.fzGrip += (w.fz - w.fzGrip) * Math.min(1, w.fz < w.fzGrip ? build * 4 : build);
      const fz = w.fzGrip;

      // steer angle: steering + Ackermann (inside wheel turns more) + static toe
      const toe = sp.toe[ax] * DEG * (w.left ? -1 : 1);
      let delta = toe;
      if (w.front) {
        const st = this.steer;
        delta += st + (w.left ? 1 : -1) * 0.5 * Lh * st * Math.abs(st);
      }
      const c = Math.cos(delta);
      const s = Math.sin(delta);
      // velocity of the contact patch, body frame then wheel frame
      const vx = this.u - this.r * py;
      const vy = this.v + this.r * px;
      const vxw = vx * c + vy * s;
      const vyw = -vx * s + vy * c;
      const denom = Math.max(Math.abs(vxw), 3);

      // slip: longitudinal ratio, and slip angle relaxed over the tire's relaxation length
      const R = sp.radius;
      const kappa = (w.w * R - vxw) / denom;
      const press = sp.press[ax] + (w.tC - tc0.temp) * 0.1; // hot pressure offset, psi
      const relax = tc0.relax * (1 - 0.02 * press);
      w.alpha += (vyw / denom - w.alpha) * Math.min(1, (dt * Math.max(Math.abs(vxw), 1)) / relax);
      w.kappa = kappa;

      // camber relative to the road: static camber (top in = toward the car's centre) plus
      // body roll, less what the linkage recovers
      const stat = sp.camber[ax] * (w.left ? 1 : -1);
      w.camber = stat - (this.ride.ph / DEG) * (1 - sp.camberGain[ax]);

      // available friction
      const surfMul = surf.snow ? tc0.snow : surf.loose ? tc0.loose : tc0.asphalt;
      const tempMul = clamp(1 - 0.16 * ((w.temp - tc0.temp) / tc0.window) ** 2, 0.72, 1);
      const pressMul = 1 - 0.0012 * press * press;
      const load = clamp(1 - tc0.sens * (fz / sp.fzNominal - 1), 0.62, 1.3);
      const mu = surf.mu * surfMul * tempMul * pressMul * load * (1 - this.damage * 0.1);
      const stiff = 1 - 0.015 * press; // harder tire: peak at a smaller slip
      const sx = kappa / (tc0.slip * stiff);
      const sy = w.alpha / (tc0.angle * stiff * (0.9 + 0.1 * Math.sqrt(fz / sp.fzNominal)));
      const sMag = Math.hypot(sx, sy);
      let fx = 0;
      let fy = 0;
      if (sMag > 1e-6 && fz > 0) {
        const f = mu * fz * mf(surf.loose ? this.mfLoose : this.mf, sMag);
        // camber: a tire leaning into its side force makes more of it (camber thrust); the
        // sidewall leans the tread the other way as side load builds. Too much costs grip and
        // camber always costs a little straight-line grip.
        const lean = w.camber * (sy > 0 ? -1 : 1) - tc0.camber * Math.min(1, Math.abs(sy));
        const camLat = clamp(1 + 0.025 * lean - 0.004 * lean * lean, 0.6, 1.06);
        const camLon = 1 - 0.009 * Math.abs(w.camber);
        fx = ((f * sx) / sMag) * tc0.lon * camLon;
        fy = ((-f * sy) / sMag) * tc0.lat * camLat;
      }
      // rolling resistance, more with low pressure and toe scrub
      const rr = surf.roll * fz * (1 - 0.01 * press) * clamp(vxw * 2, -1, 1);
      rollSum += rr;

      // wheel spin
      const I = inertiaOf(w);
      let bt = brake * sp.brakeTorque * brakeMu[ax] * (w.front ? sp.brakeBias : 1 - sp.brakeBias);
      if (!w.front) bt += handbrake * sp.brakeTorque * 0.9;
      if (this.assists.abs && kappa < -tc0.slip * 1.15 && !(handbrake > 0 && !w.front)) bt *= 0.25;
      const tDrive = wheelDrive[i];
      const tNet = tDrive - fx * R;
      const wFree = w.w + (tNet / I) * dt;
      // brake torque opposes rotation and cannot reverse it
      const bStep = (bt / I) * dt;
      let wNew;
      if (Math.abs(wFree) <= bStep) wNew = 0;
      else wNew = wFree - sign(wFree) * bStep;
      // keep the tire force from overshooting past zero slip (stiff at low speed)
      const rollW = vxw / R;
      const before = w.w - rollW;
      const after = wNew - rollW;
      if (before * after < 0 && Math.abs(tDrive) < Math.abs(fx * R) && bt < 1) wNew = rollW;
      w.lockup = bt > 0 && wNew === 0 && Math.abs(vxw) > 1;
      brakePower[ax] += Math.min(bt, Math.abs(wFree) * I / dt) * Math.abs(w.w);
      w.w = wNew;
      w.angle += w.w * dt;
      const slipX = w.w * R - vxw;
      w.slip = Math.hypot(slipX, vyw * (Math.abs(w.alpha) > 0.12 ? 1 : 0.2));

      // tire temperature, two layers: the tread surface heats fast from sliding and cools
      // into the air and the carcass; the carcass heats from flexing (more when the pressure is
      // low) and holds heat. Grip follows a mix of the two; hot pressure follows the carcass.
      const slidePower = Math.abs(fx * slipX) + Math.abs(fy * vyw);
      const flex = (fz * Math.abs(vxw) * 0.0035) / (1 + 0.04 * press);
      const sv = Math.abs(vxw);
      const toCarcass = 150 * (w.tS - w.tC);
      w.tS += ((slidePower * 0.25 + flex * 0.3 - toCarcass - (w.tS - AMBIENT) * (4 + 0.6 * sv)) / 900) * dt;
      w.tC += ((toCarcass + flex * 0.7 - (w.tC - AMBIENT) * (2 + 0.25 * sv)) / 5000) * dt;
      w.temp = 0.65 * w.tS + 0.35 * w.tC;
      w.fx = fx;
      w.fy = fy;

      // back to body frame
      const fxb = fx * c - fy * s - rr;
      const fyb = fx * s + fy * c;
      fxSum += fxb;
      fySum += fyb;
      mz += px * fyb - py * fxb;
    }

    // --- brake temperature: heat from braking, cooled by airflow ---
    for (let a = 0; a < 2; a++) {
      const cool = (this.brakeTemp[a] - AMBIENT) * (15 + 4 * Math.abs(this.u));
      this.brakeTemp[a] += ((brakePower[a] - cool) / sp.brakeHeat[a]) * dt;
    }

    // --- aero drag & gravity on slopes ---
    const speed = this.speed;
    const drag = 0.5 * RHO * sp.cd * sp.area * speed;
    fxSum -= drag * this.u;
    fySum -= drag * this.v * 3;
    if (env?.slopeAt) {
      const [gx, gz] = env.slopeAt(this.x, this.z, ws[0].hint);
      const [fwx, fwz] = this.forward;
      const [lx, lz] = this.left;
      fxSum -= m * G * (gx * fwx + gz * fwz);
      fySum -= m * G * (gx * lx + gz * lz);
    }

    // --- integrate the planar body ---
    const du = fxSum / m + this.r * this.v;
    const dv = fySum / m - this.r * this.u;
    this.ax += (fxSum / m - this.ax) * Math.min(1, dt * 30);
    this.ay += (fySum / m - this.ay) * Math.min(1, dt * 30);
    this.u += du * dt;
    this.v += dv * dt;
    this.r += (mz / sp.inertia) * dt;
    if (speed < 1) this.r *= 1 - Math.min(1, dt * 8);

    // Hold still when braking at a stop.
    if (speed < 0.25 && (brake > 0.1 || handbrake > 0.1) && throttle < 0.05) {
      this.u = 0;
      this.v = 0;
      this.r = 0;
      for (const w of ws) w.w = 0;
    }
    if (speed < 0.05 && throttle < 0.05 && brake < 0.05) {
      this.v *= 0.9;
      this.r *= 0.9;
    }

    this.yaw += this.r * dt;
    const [fx, fz] = this.forward;
    const [lx, lz] = this.left;
    const dx = (fx * this.u + lx * this.v) * dt;
    const dz = (fz * this.u + lz * this.v) * dt;
    this.x += dx;
    this.z += dz;
    this.distance += Math.hypot(dx, dz);
    if (env?.heightAt) this.y = env.heightAt(this.x, this.z, ws[0].hint);

    // --- ride model ---
    this.rideStep(dt, liftF, liftR);

    // body pose for the renderer (pitch: + = nose down, as the model is rotated)
    this.pitch = -ride.th;
    this.roll = ride.ph;
    this.heave = ride.z;
    if (this.lastImpact > 0) this.lastImpact = Math.max(0, this.lastImpact - dt);
  }

  // Brake friction against disc temperature: a little low when cold, fading past the pads'
  // limit.
  brakeMu(axle) {
    const T = this.brakeTemp[axle];
    const fade = this.spec.brakeFade;
    const cold = 0.88 + 0.12 * clamp((T - AMBIENT) / 150, 0, 1);
    const hot = T > fade ? Math.max(0.4, 1 - ((T - fade) / 170) ** 1.2 * 0.6) : 1;
    return cold * hot;
  }

  // Tire loads: what the tire springs carry (from the ride model), plus the load transfer that
  // goes straight through the suspension links (roll centres, anti-dive and anti-squat), which
  // the springs never see.
  tireLoads(sp) {
    const ws = this.wheels;
    const t = sp.track;
    const L = sp.wheelbase;
    const msF = sp.sprung * sp.front;
    const msR = sp.sprung * (1 - sp.front);
    const geoF = (msF * this.ay * sp.rollCentre[0]) / t + (2 * sp.unsprung[0] * this.ay * sp.radius) / t;
    const geoR = (msR * this.ay * sp.rollCentre[1]) / t + (2 * sp.unsprung[1] * this.ay * sp.radius) / t;
    const anti = this.ax > 0 ? (sp.frontShare < 1 ? sp.antiSquat : sp.antiSquat * 0.4) : sp.antiDive;
    const lon = (sp.sprung * this.ax * sp.cgHeight * anti) / L / 2;
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const lat = (w.front ? geoF : geoR) * (w.left ? -1 : 1);
      const tireDefl = Math.max(-this.fz0[i], w.tire ?? 0);
      w.fz = Math.max(0, this.fz0[i] + tireDefl + lat + (w.front ? -lon : lon));
    }
  }

  // Seven-degree-of-freedom ride model, semi-implicit Euler. All forces are deviations from
  // the static ride height, so gravity cancels out.
  rideStep(dt, liftF, liftR) {
    const sp = this.spec;
    const rd = this.ride;
    const ws = this.wheels;
    const t = sp.track;
    const anti = this.ax > 0 ? (sp.frontShare < 1 ? sp.antiSquat : sp.antiSquat * 0.4) : sp.antiDive;
    const hRc = sp.rollCentre[0] * sp.front + sp.rollCentre[1] * (1 - sp.front);
    // inertial moments from cornering and acceleration (minus what the links take)
    const mRoll = sp.sprung * this.ay * Math.max(0.05, sp.cgHeight - hRc);
    const mPitch = sp.sprung * this.ax * sp.cgHeight * (1 - anti);
    let fzSum = liftF + liftR; // aero lift is + up
    let mp = mPitch + liftF * sp.a - liftR * sp.b;
    let mr = mRoll;
    const knee = sp.damp.knee;
    const comp = [0, 0, 0, 0];
    const compRate = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const [px, py] = this.wheelOffset(i);
      const w = ws[i];
      const zb = rd.z + px * rd.th + py * rd.ph;
      const zbd = rd.zd + px * rd.thd + py * rd.phd;
      comp[i] = w.zu - zb;
      compRate[i] = w.zud - zbd;
    }
    const force = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const ax = i < 2 ? 0 : 1;
      const w = ws[i];
      const other = i ^ 1;
      let f = sp.springK[ax] * comp[i] + sp.arbK[ax] * (comp[i] - comp[other]);
      // dampers: separate bump and rebound, softer above the knee speed (digressive valving)
      const v = compRate[i];
      const c = v > 0 ? sp.damp.bump[ax] : sp.damp.rebound[ax];
      const av = Math.abs(v);
      f += sign(v) * c * (av < knee ? av : knee + (av - knee) * 0.45);
      // bump stop: a stiff, progressive rubber stop at the end of travel
      const over = comp[i] - sp.travel[ax];
      w.bottomed = over > 0;
      if (over > 0) f += sp.springK[ax] * (6 * over + 150 * over * over) + 3000 * Math.max(0, v);
      // a spring can only push: past full droop the wheel just hangs
      f = Math.max(f, -this.fs0[i]);
      force[i] = f;
      w.comp = comp[i];
      w.compression = comp[i];
    }
    for (let i = 0; i < 4; i++) {
      const [px, py] = this.wheelOffset(i);
      fzSum += force[i];
      mp += force[i] * px;
      mr += force[i] * py;
    }
    rd.zd += (fzSum / sp.sprung) * dt;
    rd.thd += (mp / sp.pitchInertia) * dt;
    rd.phd += (mr / sp.rollInertia) * dt;
    rd.z += rd.zd * dt;
    rd.th += rd.thd * dt;
    rd.ph += rd.phd * dt;
    // unsprung masses on the tire springs, following the road
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const ax = i < 2 ? 0 : 1;
      const mu = sp.unsprung[ax];
      const kt = sp.tireGrip.kz * (1 + 0.025 * sp.press[ax]);
      const s = this.distance + (w.front ? sp.a : -sp.b);
      const [road, slope] = roughness(w.surface, s, w.left ? 0.3 : 2.1);
      const roadRate = slope * this.u;
      let ft = kt * (road - w.zu) + 400 * (roadRate - w.zud);
      ft = Math.max(ft, -this.fz0[i]); // the tire can leave the road but not pull it
      w.tire = ft;
      w.zud += ((ft - force[i]) / mu) * dt;
      w.zu += w.zud * dt;
    }
  }

  // Velocity in world frame.
  worldVelocity() {
    const [fx, fz] = this.forward;
    const [lx, lz] = this.left;
    return [fx * this.u + lx * this.v, fz * this.u + lz * this.v];
  }

  setWorldVelocity(vx, vz) {
    const [fx, fz] = this.forward;
    const [lx, lz] = this.left;
    this.u = vx * fx + vz * fz;
    this.v = vx * lx + vz * lz;
  }

  // Place at a pose and stop.
  reset(x, z, yaw) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.u = this.v = this.r = this.ax = this.ay = 0;
    Object.assign(this.ride, { z: 0, zd: 0, th: 0, thd: 0, ph: 0, phd: 0 });
    for (const w of this.wheels) {
      w.w = 0;
      w.alpha = 0;
      w.zu = w.zud = w.tire = 0;
      w.hint.i = -1;
    }
    this.staticLoads();
    this.gear = 1;
    this.pendingGear = 1;
    this.shiftTimer = 0;
    this.rpm = this.spec.idle;
  }

  applyImpact(speed) {
    if (speed < 2) return;
    const hit = clamp((speed - 2) / 60, 0, 0.25);
    this.damage = clamp(this.damage + hit * this.damageScale(), 0, 1);
    this.lastImpact = Math.max(this.lastImpact, clamp(speed / 20, 0.15, 1));
    this.impactSpeed = speed;
  }

  damageScale() {
    return this.damageMul ?? 1;
  }
}

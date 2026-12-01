// Four-wheel vehicle model: combined-slip tires, load transfer, engine, gearbox, diffs, aero.
// World frame: x/z ground plane, y up. forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw).
import { clamp, approach, G, sign } from './math.js';
import { engineTorque, smoothstep } from './spec.js';

const RHO = 1.225;
const RPM = 60 / (Math.PI * 2);
const SLIP_PEAK = 0.1; // slip ratio at peak force
const ANGLE_PEAK = 0.15; // tan(slip angle) at peak force
const B = 2.3;
const C = 1.35;
const SHAPE_NORM = 1 / Math.sin(C * Math.atan(B));

function shape(s) {
  return Math.sin(C * Math.atan(B * s)) * SHAPE_NORM;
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
    this.wheels = [0, 1, 2, 3].map((i) => ({
      front: i < 2,
      left: i % 2 === 0,
      w: 0, // angular speed rad/s
      angle: 0, // visual spin
      fz: 0,
      slip: 0, // sliding speed m/s, for sound and marks
      lockup: false,
      surface: DEFAULT_SURFACE,
      hint: { i: -1 },
      compression: 0,
    }));
    this.assists = { abs: true, tcs: true, stability: true, autoShift: true };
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
    const sp = this.spec;
    const m = sp.mass;
    const L = sp.wheelbase;
    const speed = this.speed;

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

    // --- loads ---
    const hEff = sp.cgHeight / Math.pow(sp.rollStiff, 0.3);
    const down = 0.5 * RHO * this.u * this.u * sp.area * sp.downforce;
    const fzFrontAxle = (m * G * sp.b) / L - (m * this.ax * sp.cgHeight) / L + down * 0.45;
    const fzRearAxle = (m * G * sp.a) / L + (m * this.ax * sp.cgHeight) / L + down * 0.55;
    const latTransfer = (m * this.ay * hEff) / sp.track;
    const lf = sp.rollFront;
    const loads = [
      fzFrontAxle / 2 - latTransfer * lf,
      fzFrontAxle / 2 + latTransfer * lf,
      fzRearAxle / 2 - latTransfer * (1 - lf),
      fzRearAxle / 2 + latTransfer * (1 - lf),
    ].map((f) => Math.max(0, f));

    // --- engine ---
    const ratio = this.ratio(this.shiftTimer > 0 ? this.gear : this.gear);
    const fs = sp.frontShare;
    const drivenFront = fs > 0;
    const drivenRear = fs < 1;
    const ws = this.wheels;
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
      // Free revving between gears or in neutral.
      const freeTarget = sp.idle + throttle * (sp.redline - sp.idle);
      rpm = approach(this.rpm, this.gear === 0 ? freeTarget : Math.max(sp.idle, wheelRpm * 0.98), dt * 9000);
      this.clutchSlip = 1;
    } else if (Math.abs(wheelRpm) < Math.max(stall, launch * 0.98)) {
      rpm = approach(this.rpm, Math.max(Math.abs(wheelRpm), launch), dt * 12000);
      this.clutchSlip = 1 - Math.abs(wheelRpm) / Math.max(1, rpm);
    } else {
      rpm = Math.abs(wheelRpm);
      this.clutchSlip = 0;
    }
    this.rpm = clamp(rpm, 0, sp.limiter + 300);

    // Boost builds with rpm and throttle, with lag.
    const spool = smoothstep(sp.spoolStart, sp.spoolFull, this.rpm);
    const boostTarget = sp.maxBoost * spool * throttle;
    const tc = boostTarget > this.boost ? sp.boostLag : 0.12;
    this.boost += (boostTarget - this.boost) * Math.min(1, dt / Math.max(0.02, tc));
    this.blowOff = this.boost > 0.3 && throttle < 0.2;

    this.limiterHit = this.rpm >= sp.limiter;
    let tcsCut = 1;
    if (this.assists.tcs && this.gear > 0) {
      let worst = 0;
      for (let i = 0; i < 4; i++) {
        const w = ws[i];
        if ((w.front && drivenFront) || (!w.front && drivenRear)) worst = Math.max(worst, w.kappa ?? 0);
      }
      if (worst > 0.14) tcsCut = clamp(1 - (worst - 0.14) * 6, 0.15, 1);
    }
    const effThrottle = throttle * tcsCut * (this.limiterHit ? 0 : 1);
    let torque = engineTorque(sp, Math.max(this.rpm, 900), effThrottle, this.boost) * (1 - this.damage * 0.35);
    if (throttle < 0.05) torque -= sp.engineBrake * sampleBrake(sp, this.rpm);
    this.nosOn = false;
    if (input.nitrous && this.nosLeft > 0 && throttle > 0.7 && this.gear > 0 && inGear) {
      torque += sp.nos / Math.max(200, (this.rpm / RPM));
      this.nosLeft = Math.max(0, this.nosLeft - dt);
      this.nosOn = true;
    }
    const driveTorque = inGear ? torque * ratio * 0.9 : 0;
    this.engineTorque = torque;

    // Reflected engine inertia keeps the driven wheels steady.
    const nDriven = (drivenFront ? 2 : 0) + (drivenRear ? 2 : 0);
    const reflected = inGear && this.clutchSlip < 0.5 ? (sp.engineInertia * ratio * ratio) / nDriven : 0;

    // Axle and diff split.
    const axle = [driveTorque * fs, driveTorque * (1 - fs)];
    const wheelDrive = [0, 0, 0, 0];
    for (let ax = 0; ax < 2; ax++) {
      const t = axle[ax];
      const wl = ws[ax * 2].w;
      const wr = ws[ax * 2 + 1].w;
      const cap = sp.lock * Math.abs(t) * 0.5 + sp.lock * 120;
      const lockT = clamp((wl - wr) * 400, -cap, cap);
      wheelDrive[ax * 2] = t / 2 - lockT;
      wheelDrive[ax * 2 + 1] = t / 2 + lockT;
    }

    // --- tires ---
    let fxSum = 0;
    let fySum = 0;
    let mz = 0;
    const cd = Math.cos(this.steer);
    const sd = Math.sin(this.steer);
    const handbrake = clamp(input.handbrake ?? 0, 0, 1);
    let rollSum = 0;
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const [px, py] = this.wheelOffset(i);
      const [wx, wz] = this.toWorld(px, py);
      const surf = env?.surfaceAt ? env.surfaceAt(wx, wz, w.hint) : DEFAULT_SURFACE;
      w.surface = surf;
      const fz = loads[i] * (1 + (surf.bump ?? 0) * Math.sin(this.distance * 2.7 + i));
      w.fz = fz;
      // velocity of contact patch in body frame
      const vx = this.u - this.r * py;
      const vy = this.v + this.r * px;
      const c = w.front ? cd : 1;
      const s = w.front ? sd : 0;
      const vxw = vx * c + vy * s;
      const vyw = -vx * s + vy * c;
      const denom = Math.max(Math.abs(vxw), 3);

      const tg = sp.tireGrip;
      const tireMul = surf.snow ? tg.snow : surf.loose ? tg.loose * sp.looseMul : tg.asphalt;
      const mu = surf.mu * tireMul * sp.gripMul * (1 - this.damage * 0.1);
      const R = sp.radius;
      const kappa = (w.w * R - vxw) / denom;
      const alpha = vyw / denom;
      w.kappa = kappa;
      const sx = kappa / SLIP_PEAK;
      const sy = alpha / ANGLE_PEAK;
      const sMag = Math.hypot(sx, sy);
      let fx = 0;
      let fy = 0;
      if (sMag > 1e-6) {
        const f = mu * fz * shape(sMag) * (surf.loose ? 0.95 : 1);
        fx = (f * sx) / sMag * tg.lon;
        fy = (-f * sy) / sMag * tg.lat;
      }
      // Loose surfaces drag the tire sideways more gently.
      // Rolling resistance.
      const rr = surf.roll * fz * clamp(vxw * 2, -1, 1);
      rollSum += rr;

      // Wheel spin dynamics.
      const driven = (w.front && drivenFront) || (!w.front && drivenRear);
      const I = sp.wheelInertia + (driven ? reflected : 0);
      let bt = brake * sp.brakeTorque * (w.front ? sp.brakeBias : 1 - sp.brakeBias);
      if (!w.front) bt += handbrake * sp.brakeTorque * 0.9;
      if (this.assists.abs && kappa < -0.14 && !(handbrake > 0 && !w.front)) bt *= 0.25;
      const tDrive = driven ? wheelDrive[i] : 0;
      const tNet = tDrive - fx * R - rr * R * 0.0;
      const wFree = w.w + (tNet / I) * dt;
      // Brake torque opposes rotation and cannot reverse it.
      const bStep = (bt / I) * dt;
      let wNew;
      if (Math.abs(wFree) <= bStep) wNew = 0;
      else wNew = wFree - sign(wFree) * bStep;
      // Prevent the tire force from overshooting past zero slip (stiff at low speed).
      const rollW = vxw / R;
      const before = w.w - rollW;
      const after = wNew - rollW;
      if (before * after < 0 && Math.abs(tDrive) < Math.abs(fx * R) && bt < 1) wNew = rollW;
      w.lockup = bt > 0 && wNew === 0 && Math.abs(vxw) > 1;
      w.w = wNew;
      w.angle += w.w * dt;
      w.slip = Math.hypot(w.w * R - vxw, vyw * (Math.abs(alpha) > 0.12 ? 1 : 0.2));

      // back to body frame
      const fxb = fx * c - fy * s - rr;
      const fyb = fx * s + fy * c;
      fxSum += fxb;
      fySum += fyb;
      mz += px * fyb - py * fxb;
    }

    // --- aero & gravity on slopes ---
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

    // --- integrate ---
    const du = fxSum / m + this.r * this.v;
    const dv = fySum / m - this.r * this.u;
    this.ax += (fxSum / m - this.ax) * Math.min(1, dt * 12);
    this.ay += (fySum / m - this.ay) * Math.min(1, dt * 12);
    this.u += du * dt;
    this.v += dv * dt;
    this.r += (mz / sp.inertia) * dt;
    // yaw damping at very low speed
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

    // Visual body motion.
    this.pitch += (clamp(-this.ax * 0.006 / sp.rollStiff, -0.06, 0.06) - this.pitch) * Math.min(1, dt * 8);
    this.roll += (clamp(this.ay * 0.008 / sp.rollStiff, -0.08, 0.08) - this.roll) * Math.min(1, dt * 8);
    if (this.lastImpact > 0) this.lastImpact = Math.max(0, this.lastImpact - dt);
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
    for (const w of this.wheels) {
      w.w = 0;
      w.hint.i = -1;
    }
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

function sampleBrake(sp, rpm) {
  return 15 + rpm * 0.012;
}

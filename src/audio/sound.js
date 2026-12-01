// Driving sounds, synthesized with Web Audio: engine (firing frequency from rpm and cylinder count),
// intake and exhaust, turbo whistle and blow-off, nitrous, tire squeal, gravel, road and wind noise,
// impacts, and race beeps. Nothing is downloaded.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function noiseBuffer(ctx, seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b = 0.97 * b + 0.03 * w; // a touch of brown noise for body
    d[i] = w * 0.6 + b * 2.4;
  }
  return buf;
}

function shaperCurve(amount) {
  const n = 1024;
  const c = new Float32Array(n);
  const k = amount * 40;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}

class EngineVoice {
  constructor(sound, spec) {
    const ctx = sound.ctx;
    this.ctx = ctx;
    this.spec = spec;
    this.cyl = spec.cyl ?? 4;
    this.loud = spec.loud ?? 0;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.out.connect(this.pan);
    this.pan.connect(sound.bus);

    // engine tone
    this.mix = ctx.createGain();
    this.mix.gain.value = 0.5;
    const voices = [
      ['sawtooth', 1, 0.55, 0],
      ['square', 0.5, 0.35, 4],
      ['sawtooth', 2, 0.18, -6],
      ['triangle', 1.5, 0.15, 3],
    ];
    if (this.cyl >= 8) voices.push(['square', 0.25, 0.25, 0]); // V8 burble
    this.oscs = voices.map(([type, mul, gain, detune]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g);
      g.connect(this.mix);
      o.start();
      return { o, mul };
    });
    // slow wobble so idle isn't perfectly steady
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 7 + Math.random() * 3;
    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.value = 0.08;
    this.lfo.connect(this.lfoGain);
    this.lfoGain.connect(this.mix.gain);
    this.lfo.start();

    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = shaperCurve(0.4);
    this.shaper.oversample = '2x';
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 2.5;
    this.mix.connect(this.shaper);
    this.shaper.connect(this.filter);
    this.engineGain = ctx.createGain();
    this.filter.connect(this.engineGain);
    this.engineGain.connect(this.out);

    // intake / exhaust rasp
    this.rasp = ctx.createBufferSource();
    this.rasp.buffer = sound.noise;
    this.rasp.loop = true;
    this.raspFilter = ctx.createBiquadFilter();
    this.raspFilter.type = 'bandpass';
    this.raspFilter.Q.value = 1.2;
    this.raspGain = ctx.createGain();
    this.raspGain.gain.value = 0;
    this.rasp.connect(this.raspFilter);
    this.raspFilter.connect(this.raspGain);
    this.raspGain.connect(this.out);
    this.rasp.start(0, Math.random() * 1.5);

    // turbo whistle
    this.turbo = spec.turbo;
    if (this.turbo) {
      this.whistle = ctx.createOscillator();
      this.whistle.type = 'sine';
      this.whistleGain = ctx.createGain();
      this.whistleGain.gain.value = 0;
      this.whistle.connect(this.whistleGain);
      this.whistleGain.connect(this.out);
      this.whistle.start();
    }
    this.limiterPhase = 0;
    this.lastBlow = 0;
    this.lastPop = 0;
  }

  update(v, distGain, pan, now, dt) {
    const rpm = Math.max(v.rpm, 500);
    const f = (rpm / 60) * (this.cyl / 2);
    const t = this.ctx.currentTime;
    const thr = v.throttle;
    for (const { o, mul } of this.oscs) o.frequency.setTargetAtTime(f * mul, t, 0.012);
    const load = clamp(thr, 0, 1);
    this.filter.frequency.setTargetAtTime(220 + f * 3.5 + load * (1800 + this.loud * 900), t, 0.03);
    this.shaper.curve = this.shaperFor(load);
    let g = 0.22 + load * 0.55 + clamp((rpm - 1000) / 7000, 0, 1) * 0.2;
    // rev limiter cuts in and out
    if (v.limiterHit) {
      this.limiterPhase += dt * 22;
      if (Math.floor(this.limiterPhase) % 2 === 0) g *= 0.35;
    }
    if (v.shiftTimer > 0) g *= 0.55;
    if (v.wrecked) g = 0;
    this.engineGain.gain.setTargetAtTime(g * (1 + this.loud * 0.15), t, 0.015);
    this.raspFilter.frequency.setTargetAtTime(f * 2.5 + 400, t, 0.03);
    this.raspGain.gain.setTargetAtTime(load * (0.07 + this.loud * 0.05) * clamp(rpm / 4000, 0.3, 1.4), t, 0.03);
    this.out.gain.setTargetAtTime(distGain, t, 0.05);
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
    if (this.turbo) {
      const b = clamp(v.boost, 0, 2.5);
      this.whistle.frequency.setTargetAtTime(1800 + b * 3200 + rpm * 0.25, t, 0.05);
      this.whistleGain.gain.setTargetAtTime(b * 0.022 * distGain, t, 0.05);
      if (v.blowOff && now - this.lastBlow > 0.6) {
        this.lastBlow = now;
        this.sound.burst({ freq: 2400, type: 'highpass', dur: 0.32, gain: 0.25 * distGain * Math.min(1, v.boost + 0.3), q: 0.8, pan });
      }
    }
    // exhaust pops on lift-off from high rpm with a loud exhaust
    if (this.loud > 0 && thr < 0.05 && rpm > this.spec.redline * 0.6 && now - this.lastPop > 0.09 && Math.random() < 0.25 * this.loud) {
      this.lastPop = now;
      this.sound.burst({ freq: 300 + Math.random() * 200, type: 'lowpass', dur: 0.06, gain: 0.35 * distGain, q: 1, pan });
    }
  }

  shaperFor(load) {
    const k = Math.round(load * 4) / 4;
    if (this._k !== k) {
      this._k = k;
      this._curve = shaperCurve(0.15 + k * 0.7 + this.loud * 0.2);
    }
    return this._curve;
  }

  stop() {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => {
      for (const { o } of this.oscs) o.stop();
      this.lfo.stop();
      this.rasp.stop();
      if (this.whistle) this.whistle.stop();
      this.pan.disconnect();
    }, 400);
  }
}

export class Sound {
  constructor() {
    this.ctx = null;
    this.volume = 0.8;
    this.muted = false;
    this.voices = new Map();
  }

  // Must be called from a user gesture.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noise = noiseBuffer(this.ctx);
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.bus = this.ctx.createGain();
      this.bus.connect(this.master);
      this.buildAmbient();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    this.setVolume(this.volume);
  }

  loopNoise(type, freq, q = 1) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f);
    f.connect(g);
    g.connect(this.bus);
    src.start(0, Math.random());
    return { src, f, g };
  }

  buildAmbient() {
    this.squeal = this.loopNoise('bandpass', 950, 9);
    this.squeal2 = this.loopNoise('bandpass', 1500, 12);
    this.gravel = this.loopNoise('lowpass', 900, 0.7);
    this.road = this.loopNoise('lowpass', 220, 0.8);
    this.wind = this.loopNoise('bandpass', 700, 0.5);
    this.nos = this.loopNoise('highpass', 3500, 0.7);
  }

  // One-shot noise burst.
  burst({ freq = 600, type = 'lowpass', dur = 0.2, gain = 0.3, q = 1, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(f);
    f.connect(g);
    g.connect(p);
    p.connect(this.bus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  tone(freq, dur = 0.15, gain = 0.2, type = 'sine') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  impact(speed, pan = 0, metal = false) {
    if (!this.ctx) return;
    const s = clamp(speed / 25, 0.05, 1);
    this.burst({ freq: 500 + s * 900, type: 'lowpass', dur: 0.2 + s * 0.4, gain: 0.25 + s * 0.6, q: 0.8, pan });
    // thump
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * s + 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g);
    g.connect(this.bus);
    o.start(t);
    o.stop(t + 0.35);
    if (metal) {
      for (const f of [310 + Math.random() * 80, 470 + Math.random() * 120]) {
        const m = this.ctx.createOscillator();
        m.type = 'square';
        m.frequency.value = f;
        const mg = this.ctx.createGain();
        mg.gain.setValueAtTime(0.05 * s, t);
        mg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        m.connect(mg);
        mg.connect(this.bus);
        m.start(t);
        m.stop(t + 0.2);
      }
    }
  }

  // Called every frame during a race.
  update(dt, session, camera) {
    if (!this.ctx || !session) return;
    const now = this.ctx.currentTime;
    const player = session.player;
    const cam = camera.position;
    const fwd = { x: 0, z: 0 };
    {
      const e = camera.matrixWorld.elements;
      fwd.x = -e[8];
      fwd.z = -e[10];
    }
    // engines: player plus the four nearest cars
    const list = session.entrants
      .map((e) => ({ e, d: Math.hypot(e.vehicle.x - cam.x, e.vehicle.z - cam.z) }))
      .sort((a, b) => (a.e.isPlayer ? -1 : b.e.isPlayer ? 1 : a.d - b.d))
      .slice(0, 5);
    const keep = new Set();
    for (const { e, d } of list) {
      keep.add(e);
      let voice = this.voices.get(e);
      if (!voice) {
        voice = new EngineVoice(this, e.vehicle.spec);
        voice.sound = this;
        this.voices.set(e, voice);
      }
      const dx = e.vehicle.x - cam.x;
      const dz = e.vehicle.z - cam.z;
      // pan: positive = right. right vector of camera = (-fwd.z, fwd.x) in x/z with y up
      const rx = -fwd.z;
      const rz = fwd.x;
      const pan = e.isPlayer ? 0 : clamp(((dx * rx + dz * rz) / Math.max(1, d)) * 0.8, -0.9, 0.9);
      const gain = e.isPlayer ? 0.55 : 0.5 / (1 + d / 12);
      voice.update(e.vehicle, gain, pan, now, dt);
    }
    for (const [e, voice] of this.voices) {
      if (!keep.has(e)) {
        voice.stop();
        this.voices.delete(e);
      }
    }
    // tires, surfaces, wind: from the player car
    if (!player) return;
    const v = player.vehicle;
    let squeal = 0;
    let loose = 0;
    let looseSpeed = 0;
    for (const w of v.wheels) {
      if (w.surface.loose) {
        loose += 1;
        looseSpeed += Math.min(1, v.speed / 25);
      } else {
        const ex = Math.max(0, w.slip - 2.2);
        squeal += Math.min(1, ex / 8) * Math.min(1, w.fz / 4000);
      }
    }
    squeal = Math.min(1, squeal / 2.2);
    const t = now;
    this.squeal.g.gain.setTargetAtTime(squeal * 0.22, t, 0.04);
    this.squeal.f.frequency.setTargetAtTime(850 + squeal * 250 + Math.sin(now * 13) * 40, t, 0.05);
    this.squeal2.g.gain.setTargetAtTime(squeal * squeal * 0.1, t, 0.04);
    this.gravel.g.gain.setTargetAtTime((looseSpeed / 4) * 0.35 + (loose > 0 ? Math.min(0.2, v.wheels.reduce((a, w) => a + (w.surface.loose ? w.slip : 0), 0) / 40) : 0), t, 0.05);
    const sp = v.speed;
    this.road.g.gain.setTargetAtTime(Math.min(0.25, sp / 120) * (loose ? 0.5 : 1), t, 0.1);
    this.road.f.frequency.setTargetAtTime(160 + sp * 4, t, 0.1);
    this.wind.g.gain.setTargetAtTime(Math.min(0.25, (sp * sp) / 14000), t, 0.1);
    this.wind.f.frequency.setTargetAtTime(500 + sp * 10, t, 0.2);
    this.nos.g.gain.setTargetAtTime(v.nosOn ? 0.12 : 0, t, 0.05);
  }

  // Race events -> one-shot sounds.
  event(ev, session) {
    if (!this.ctx) return;
    switch (ev.type) {
      case 'count':
        if (ev.n <= 3) this.tone(440, 0.18, 0.18);
        break;
      case 'go':
        this.tone(880, 0.45, 0.22);
        break;
      case 'amber':
        this.tone(520, 0.1, 0.12, 'square');
        break;
      case 'foul':
        this.tone(180, 0.6, 0.2, 'sawtooth');
        break;
      case 'impact': {
        const p = session?.player?.vehicle;
        const d = p ? Math.hypot(ev.x - p.x, ev.z - p.z) : 0;
        const fall = ev.player ? 1 : 1 / (1 + d / 15);
        if (fall > 0.05) this.impact(ev.speed * fall, 0, !!ev.car);
        break;
      }
      case 'cone':
        this.burst({ freq: 700, type: 'bandpass', dur: 0.12, gain: 0.3, q: 3 });
        break;
      case 'lap':
        this.tone(660, 0.12, 0.12);
        setTimeout(() => this.tone(990, 0.16, 0.12), 120);
        break;
      case 'bestlap':
        setTimeout(() => this.tone(1320, 0.2, 0.12), 260);
        break;
      case 'driftBank':
        this.tone(1046, 0.12, 0.1, 'triangle');
        setTimeout(() => this.tone(1568, 0.18, 0.1, 'triangle'), 90);
        break;
      case 'driftLost':
        this.tone(220, 0.25, 0.12, 'triangle');
        break;
      case 'wrecked':
        this.burst({ freq: 300, type: 'lowpass', dur: 1.2, gain: 0.4 });
        break;
      case 'finish':
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, 0.12, 'triangle'), i * 110));
        break;
      default:
    }
  }

  // Stop all race sounds (back to menus).
  silence() {
    for (const [, v] of this.voices) v.stop();
    this.voices.clear();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const n of [this.squeal, this.squeal2, this.gravel, this.road, this.wind, this.nos]) n?.g.gain.setTargetAtTime(0, t, 0.05);
  }

  // A short engine rev for the garage when you install a part.
  rev(spec) {
    if (!this.ctx) return;
    const fake = { rpm: spec.idle, throttle: 0, boost: 0, limiterHit: false, shiftTimer: 0, wrecked: false, blowOff: false };
    const voice = new EngineVoice(this, spec);
    voice.sound = this;
    let t = 0;
    const id = setInterval(() => {
      t += 0.03;
      const up = t < 0.6;
      fake.throttle = up ? 1 : 0;
      fake.rpm = up ? spec.idle + (spec.redline - spec.idle) * Math.min(1, t / 0.55) : Math.max(spec.idle, fake.rpm - 9000 * 0.03);
      fake.boost = up ? Math.min(spec.maxBoost, t * 2) : fake.boost * 0.8;
      fake.blowOff = !up && fake.boost > 0.3;
      voice.update(fake, 0.5, 0, this.ctx.currentTime, 0.03);
      if (t > 1.6) {
        clearInterval(id);
        voice.stop();
      }
    }, 30);
  }
}

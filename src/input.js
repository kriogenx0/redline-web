// Keyboard, gamepad and touch controls, smoothed for digital input.
const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  handbrake: ['Space'],
  nitrous: ['KeyN', 'ShiftLeft'],
  shiftUp: ['KeyE'],
  shiftDown: ['KeyQ'],
  camera: ['KeyC'],
  reset: ['KeyR'],
  pause: ['Escape', 'KeyP'],
  telemetry: ['KeyT'],
};

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0, nitrous: false };
    window.addEventListener('keydown', (e) => {
      if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'SELECT') return;
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    this.padPrev = {};
  }

  is(name) {
    return KEYS[name].some((k) => this.down.has(k));
  }

  hit(name) {
    if (this.touchHit === name) {
      this.touchHit = null;
      return true;
    }
    return KEYS[name].some((k) => this.pressed.has(k)) || this.padHit?.[name];
  }

  endFrame() {
    this.pressed.clear();
    this.touchHit = null;
    this.padHit = {};
  }

  pad() {
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  read(dt) {
    const p = this.pad();
    let steerIn = (this.is('left') ? 1 : 0) - (this.is('right') ? 1 : 0);
    let thr = this.is('up') ? 1 : 0;
    let brk = this.is('down') ? 1 : 0;
    let hb = this.is('handbrake') ? 1 : 0;
    let nos = this.is('nitrous');
    let analog = false;
    this.padHit = {};
    if (p) {
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > 0.08) {
        steerIn = -Math.sign(ax) * ((Math.abs(ax) - 0.08) / 0.92) ** 1.4;
        analog = true;
      }
      const rt = p.buttons[7]?.value ?? 0;
      const lt = p.buttons[6]?.value ?? 0;
      if (rt > 0.02) thr = rt;
      if (lt > 0.02) brk = lt;
      if (p.buttons[0]?.pressed) hb = 1;
      if (p.buttons[1]?.pressed) nos = true;
      const edge = (i, name) => {
        const now = !!p.buttons[i]?.pressed;
        if (now && !this.padPrev[i]) this.padHit[name] = true;
        this.padPrev[i] = now;
      };
      edge(5, 'shiftUp');
      edge(4, 'shiftDown');
      edge(3, 'camera');
      edge(9, 'pause');
      edge(8, 'reset');
    }
    const t = this.touch;
    if (t.active && (t.digital || t.steer || t.throttle || t.brake || t.handbrake || t.nitrous)) {
      if (t.digital) steerIn = t.digital;
      else {
        steerIn = t.steer;
        analog = true;
      }
      thr = Math.max(thr, t.throttle);
      brk = Math.max(brk, t.brake);
      hb = Math.max(hb, t.handbrake);
      nos = nos || t.nitrous;
    }
    // smooth digital steering: faster return to center
    if (analog) this.steer = steerIn;
    else {
      const rate = steerIn === 0 || Math.sign(steerIn) !== Math.sign(this.steer) ? 6 : 3.2;
      const d = steerIn - this.steer;
      this.steer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    }
    this.throttle += (thr - this.throttle) * Math.min(1, dt * 14);
    this.brake += (brk - this.brake) * Math.min(1, dt * 18);
    return { steer: this.steer, throttle: this.throttle, brake: this.brake, handbrake: hb, nitrous: nos, counterHelp: analog ? 0.6 : 1 };
  }

  // On-screen controls for touch devices. Steering is one of three modes:
  //   drag    - put a thumb down anywhere on the left half and slide it
  //   tilt    - turn the phone like a steering wheel
  //   buttons - left and right arrows
  // Pedals and buttons sit on the right; shift buttons show with a manual gearbox.
  attachTouch(root, mode = 'drag') {
    const el = document.createElement('div');
    el.className = 'touch';
    el.innerHTML = `
      <div class="steer-zone"><div class="wheel"><i></i></div><span>Drag to steer</span></div>
      <div class="steer-btns"><button data-s="1" aria-label="Steer left">&#9664;</button><button data-s="-1" aria-label="Steer right">&#9654;</button></div>
      <div class="tilt-note">Tilt to steer</div>
      <div class="pedals">
        <button data-k="h" class="small">Hand<br>brake</button>
        <button data-k="n" class="small nos">NOS</button>
        <button data-k="b" class="brake">Brake</button>
        <button data-k="g" class="gas">Gas</button>
        <button data-a="shiftUp" class="shift up" aria-label="Shift up">+</button>
        <button data-a="shiftDown" class="shift dn" aria-label="Shift down">&minus;</button>
      </div>
      <div class="tbar"><button data-a="pause" aria-label="Pause">II</button><button data-a="camera" aria-label="Camera">Cam</button><button data-a="reset" aria-label="Back on track">Reset</button><button data-a="telemetry" aria-label="Show telemetry">Data</button></div>`;
    root.appendChild(el);
    this.touch.active = true;
    this.touchEl = el;
    const state = { g: false, b: false, h: false, n: false };
    const sync = () => {
      this.touch.throttle = state.g ? 1 : 0;
      this.touch.brake = state.b ? 1 : 0;
      this.touch.handbrake = state.h ? 1 : 0;
      this.touch.nitrous = state.n;
    };
    // hold buttons: down while any finger is on them
    const hold = (b, on) => {
      const set = (v) => (e) => {
        e.preventDefault();
        b.classList.toggle('down', v);
        on(v);
      };
      b.addEventListener('touchstart', set(true), { passive: false });
      b.addEventListener('touchend', set(false), { passive: false });
      b.addEventListener('touchcancel', set(false), { passive: false });
    };
    el.querySelectorAll('.pedals button[data-k]').forEach((b) =>
      hold(b, (v) => {
        state[b.dataset.k] = v;
        sync();
        if (v) navigator.vibrate?.(8);
      }),
    );
    // tap buttons: fire once
    el.querySelectorAll('button[data-a]').forEach((b) => {
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        this.touchHit = b.dataset.a;
        b.classList.add('down');
        navigator.vibrate?.(6);
      }, { passive: false });
      const up = () => b.classList.remove('down');
      b.addEventListener('touchend', up);
      b.addEventListener('touchcancel', up);
    });
    // arrow buttons: digital steering, smoothed in read()
    const arrows = { 1: false, '-1': false };
    el.querySelectorAll('.steer-btns button').forEach((b) =>
      hold(b, (v) => {
        arrows[b.dataset.s] = v;
        this.touch.digital = (arrows[1] ? 1 : 0) - (arrows[-1] ? 1 : 0);
      }),
    );
    // drag steering: horizontal distance from where the finger landed
    const zone = el.querySelector('.steer-zone');
    const wheel = zone.querySelector('.wheel');
    let id = null;
    let x0 = 0;
    const range = () => Math.max(60, Math.min(140, window.innerWidth * 0.12));
    const move = (t) => {
      const d = (t.clientX - x0) / range();
      const v = Math.max(-1, Math.min(1, d));
      this.touch.steer = -Math.sign(v) * Math.pow(Math.abs(v), 1.3);
      wheel.style.transform = `translate(-50%, -50%) rotate(${v * 90}deg)`;
    };
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      id = t.identifier;
      x0 = t.clientX;
      const r = zone.getBoundingClientRect();
      wheel.style.left = `${t.clientX - r.left}px`;
      wheel.style.top = `${t.clientY - r.top}px`;
      zone.classList.add('active');
      move(t);
    }, { passive: false });
    zone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === id) move(t);
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === id) {
          id = null;
          this.touch.steer = 0;
          zone.classList.remove('active');
          wheel.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    zone.addEventListener('touchend', end);
    zone.addEventListener('touchcancel', end);
    // tilt steering: the phone's roll in the current screen orientation
    window.addEventListener('deviceorientation', (e) => {
      if (this.steerMode !== 'tilt' || e.beta == null) return;
      const a = screen.orientation?.angle ?? window.orientation ?? 0;
      const roll = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : a === 180 ? -e.gamma : e.gamma;
      this.tiltRaw = roll;
      if (this.tiltZero == null) this.tiltZero = 0;
      const d = roll - this.tiltZero;
      const dead = 2;
      const v = Math.max(-1, Math.min(1, (Math.abs(d) < dead ? 0 : d - Math.sign(d) * dead) / 28));
      this.touch.steer = -Math.sign(v) * Math.pow(Math.abs(v), 1.2);
    });
    this.setSteerMode(mode);
    return el;
  }

  setSteerMode(mode) {
    this.steerMode = ['drag', 'tilt', 'buttons'].includes(mode) ? mode : 'drag';
    this.touch.steer = 0;
    this.touch.digital = 0;
    if (this.touchEl) this.touchEl.dataset.steer = this.steerMode;
  }

  // treat the way the phone is held now as straight ahead
  centerTilt() {
    this.tiltZero = this.tiltRaw ?? 0;
  }
}

// iOS asks before a page can read the motion sensors; this has to run from a tap.
export async function askTiltPermission() {
  const D = window.DeviceOrientationEvent;
  if (!D) return false;
  if (typeof D.requestPermission !== 'function') return true;
  try {
    return (await D.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

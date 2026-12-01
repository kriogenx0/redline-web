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
    const r = KEYS[name].some((k) => this.pressed.has(k)) || this.padHit?.[name];
    return r;
  }

  endFrame() {
    this.pressed.clear();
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
    if (t.active) {
      steerIn = t.steer;
      thr = Math.max(thr, t.throttle);
      brk = Math.max(brk, t.brake);
      hb = Math.max(hb, t.handbrake);
      nos = nos || t.nitrous;
      analog = true;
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

  // On-screen controls for touch devices.
  attachTouch(root) {
    const el = document.createElement('div');
    el.className = 'touch';
    el.innerHTML = `<div class="tleft"><button data-k="l">◀</button><button data-k="r">▶</button></div>
      <div class="tright"><button data-k="h">HB</button><button data-k="b">Brake</button><button data-k="g">Gas</button></div>`;
    root.appendChild(el);
    const state = { l: false, r: false, g: false, b: false, h: false };
    const sync = () => {
      this.touch.active = true;
      this.touch.steer = (state.l ? 1 : 0) - (state.r ? 1 : 0);
      this.touch.throttle = state.g ? 1 : 0;
      this.touch.brake = state.b ? 1 : 0;
      this.touch.handbrake = state.h ? 1 : 0;
    };
    el.querySelectorAll('button').forEach((b) => {
      const k = b.dataset.k;
      const on = (e) => {
        e.preventDefault();
        state[k] = true;
        sync();
      };
      const off = (e) => {
        e.preventDefault();
        state[k] = false;
        sync();
      };
      b.addEventListener('touchstart', on, { passive: false });
      b.addEventListener('touchend', off, { passive: false });
      b.addEventListener('touchcancel', off, { passive: false });
    });
    this.touchEl = el;
    return el;
  }
}

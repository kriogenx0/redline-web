// Live telemetry overlay (T key, or the Data button on touch screens): what the physics is
// doing at each corner. Tire boxes are coloured by tread temperature and filled by load; the
// bar beside each shows suspension travel (red at the bump stop); brake discs glow as they
// heat and turn red when they fade; the g-g plot shows grip use.
import { G } from '../sim/math.js';

const W = 300;
const H = 210;

function tempColor(t, opt, win) {
  // blue when cold, green in the window, red when overheating
  const x = (t - opt) / win;
  if (x < -0.5) return `hsl(${210 - Math.max(-1.5, x + 0.5) * -20}, 70%, 55%)`;
  if (x > 0.5) return `hsl(${Math.max(0, 40 - (x - 0.5) * 80)}, 85%, 55%)`;
  return `hsl(${120 - x * 60}, 65%, 48%)`;
}

export class Telemetry {
  constructor(canvas) {
    this.c = canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    this.g = canvas.getContext('2d');
    this.g.scale(dpr, dpr);
    this.trail = [];
  }

  draw(v) {
    const g = this.g;
    const sp = v.spec;
    const tc = sp.tireGrip;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8,10,14,0.72)';
    g.beginPath();
    g.roundRect(0, 0, W, H, 10);
    g.fill();
    g.font = '600 10px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    // car outline, front up
    const cx = 78;
    const cy = 106;
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(cx - 26, cy - 62, 52, 124, 14);
    g.stroke();
    const pos = [
      [cx - 42, cy - 44],
      [cx + 42, cy - 44],
      [cx - 42, cy + 44],
      [cx + 42, cy + 44],
    ];
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const [x, y] = pos[i];
      const bw = 22;
      const bh = 40;
      // tire box: colour = temperature, fill height = load vs static
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(x - bw / 2, y - bh / 2, bw, bh);
      const load = Math.min(1, w.fz / (v.fz0[i] * 2.2));
      g.fillStyle = tempColor(w.temp, tc.temp, tc.window);
      g.fillRect(x - bw / 2, y + bh / 2 - bh * load, bw, bh * load);
      // sliding: orange outline
      const sliding = Math.hypot(w.kappa / tc.slip, w.alpha / tc.angle);
      g.strokeStyle = sliding > 1.15 ? '#ff8a00' : sliding > 0.85 ? '#ffd24a' : 'rgba(255,255,255,0.35)';
      g.lineWidth = sliding > 0.85 ? 2.5 : 1;
      g.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
      // locked wheel
      if (w.lockup) {
        g.fillStyle = '#e3262e';
        g.fillText('LOCK', x, y - bh / 2 - 7);
      }
      g.fillStyle = '#fff';
      g.fillText(`${Math.round(w.temp)}°`, x, y);
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillText(`${Math.round(w.fz / G)}`, x, y + 12);
      // suspension travel bar on the outer side
      const ax = i < 2 ? 0 : 1;
      const tx = w.left ? x - bw / 2 - 7 : x + bw / 2 + 3;
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(tx, y - bh / 2, 4, bh);
      const travel = sp.travel[ax];
      const c = Math.max(-1, Math.min(1, w.comp / travel));
      g.fillStyle = w.bottomed ? '#e3262e' : '#5ab0ff';
      if (c >= 0) g.fillRect(tx, y - c * (bh / 2), 4, c * (bh / 2));
      else g.fillRect(tx, y, 4, -c * (bh / 2));
    }
    // brakes: one bar per axle
    for (let a = 0; a < 2; a++) {
      const T = v.brakeTemp[a];
      const y = a ? cy + 18 : cy - 30;
      const share = Math.min(1, T / 900);
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.fillRect(cx - 18, y, 36, 6);
      g.fillStyle = T > sp.brakeFade ? '#e3262e' : T > sp.brakeFade * 0.8 ? '#ff8a00' : '#c9a548';
      g.fillRect(cx - 18, y, 36 * share, 6);
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(`${Math.round(T)}°`, cx, y + 13);
    }
    g.fillText('brakes', cx, cy - 2);

    // g-g diagram
    const gx = 222;
    const gy = 70;
    const R = 48;
    g.strokeStyle = 'rgba(255,255,255,0.2)';
    g.lineWidth = 1;
    for (const r of [0.5, 1, 1.5]) {
      g.beginPath();
      g.arc(gx, gy, (R * r) / 1.5, 0, Math.PI * 2);
      g.stroke();
    }
    const lat = -v.ay / G; // right turn to the right
    const lon = -v.ax / G; // braking up
    this.trail.push([lat, lon]);
    if (this.trail.length > 90) this.trail.shift();
    g.fillStyle = 'rgba(90,176,255,0.35)';
    for (const [a, b] of this.trail) g.fillRect(gx + (a * R) / 1.5 - 1, gy + (b * R) / 1.5 - 1, 2, 2);
    g.fillStyle = '#ffb000';
    g.beginPath();
    g.arc(gx + (lat * R) / 1.5, gy + (lon * R) / 1.5, 4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.fillText(`${Math.hypot(v.ax, v.ay) / G > 0.05 ? (Math.hypot(v.ax, v.ay) / G).toFixed(2) : '0.00'} g`, gx, gy + R + 10);

    // numbers
    g.textAlign = 'left';
    const lines = [
      `Roll ${((v.ride.ph * 180) / Math.PI).toFixed(1)}°  Pitch ${((-v.ride.th * 180) / Math.PI).toFixed(1)}°`,
      `Downforce ${Math.round(Math.max(0, v.downforce ?? 0) / G)} kg`,
      sp.turbo ? `Boost ${v.boost.toFixed(2)} bar` : `Throttle ${Math.round(v.throttlePos * 100)}%`,
    ];
    lines.forEach((l, k) => g.fillText(l, 160, 150 + k * 15));
  }
}

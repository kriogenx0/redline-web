// In-race heads-up display.
import { formatTime, MPH, KMH } from '../sim/math.js';
import { Telemetry } from './telemetry.js';

const ord = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th');

export class Hud {
  constructor(el) {
    this.el = el;
  }

  build(session, units) {
    this.units = units;
    this.session = session;
    this.el.innerHTML = `
      <div class="hud-tl"><div class="pos"></div><div class="lap"></div><div class="extra"></div></div>
      <div class="hud-tr"><div class="time"></div><div class="best"></div><div class="last"></div></div>
      <div class="drift"></div>
      <div class="center-msg"></div>
      <canvas class="minimap" width="360" height="360"></canvas>
      <canvas class="telemetry" hidden></canvas>
      <div class="hud-br">
        <div class="gear"></div>
        <div class="speed"></div>
        <div class="tach"><i></i></div>
        <div class="bars"></div>
      </div>
      <div class="hint">Arrows/WASD drive · Space handbrake · Q/E shift · N nitrous · C camera · T telemetry · R reset · Esc pause</div>
      <div class="rotate">Turn your phone sideways for a better view</div>`;
    this.q = (s) => this.el.querySelector(s);
    this.mapCanvas = this.q('.minimap');
    this.tele = new Telemetry(this.q('.telemetry'));
    this.setTelemetry(this.showTele);
    this.drawMapBase();
    this.el.hidden = false;
  }

  setTelemetry(on) {
    this.showTele = !!on;
    const c = this.el.querySelector('.telemetry');
    if (c) c.hidden = !this.showTele;
  }

  drawMapBase() {
    const tr = this.session.track;
    const c = this.mapCanvas;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (tr.kind === 'arena') {
      this.map = { cx: 0, cz: 0, scale: (c.width * 0.42) / tr.radius };
      g.strokeStyle = '#fff8';
      g.lineWidth = 8;
      g.beginPath();
      g.arc(c.width / 2, c.height / 2, tr.radius * this.map.scale, 0, Math.PI * 2);
      g.stroke();
    } else {
      const b = tr.bounds();
      const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
      this.map = { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, scale: (c.width * 0.86) / span };
      g.strokeStyle = '#fff9';
      g.lineWidth = 7;
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < tr.n; i += 2) {
        const [x, y] = this.toMap(tr.x[i], tr.z[i]);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      if (tr.closed) g.closePath();
      g.stroke();
    }
    this.mapBase = g.getImageData(0, 0, c.width, c.height);
  }

  toMap(x, z) {
    const c = this.mapCanvas;
    // north up: world -z is north; x east -> screen right
    return [c.width / 2 + (x - this.map.cx) * this.map.scale * -1 * -1, c.height / 2 + (z - this.map.cz) * this.map.scale];
  }

  update(session, ghostDelta) {
    const p = session.player;
    const v = p.vehicle;
    const units = this.units;
    const sp = Math.abs(v.u) * (units === 'kmh' ? KMH : MPH);
    this.q('.speed').innerHTML = `${Math.round(sp)}<small>${units === 'kmh' ? 'km/h' : 'mph'}</small>`;
    this.q('.gear').textContent = v.shiftTimer > 0 ? '·' : v.gear < 0 ? 'R' : v.gear === 0 ? 'N' : v.gear;
    const rp = Math.min(1, v.rpm / (v.spec.limiter + 200));
    this.q('.tach i').style.width = `${rp * 100}%`;
    let bars = '';
    if (v.spec.turbo) bars += `<span>Boost <em><i style="width:${Math.min(100, (v.boost / Math.max(0.1, v.spec.maxBoost)) * 100)}%"></i></em></span>`;
    if (v.spec.nosBottle) bars += `<span>NOS <em><i style="width:${(v.nosLeft / v.spec.nosBottle) * 100}%;background:#8cf"></i></em></span>`;
    bars += `<span>Damage <em><i style="width:${v.damage * 100}%;background:#e3262e"></i></em></span>`;
    this.q('.bars').innerHTML = bars;
    const n = session.entrants.length;
    const mode = session.mode;
    const t = Math.max(0, session.time);
    const tl = this.q('.pos');
    const lap = this.q('.lap');
    const extra = this.q('.extra');
    if (mode === 'race' || mode === 'derby') {
      session.standings();
      tl.innerHTML = `${ord(p.place)}<small> / ${n}</small>`;
    } else tl.innerHTML = '';
    if (mode === 'race' || mode === 'trial' || mode === 'drift') lap.textContent = `Lap ${Math.min(session.laps, Math.max(1, p.lap + 1))} / ${session.laps}`;
    else if (mode === 'stage') lap.textContent = `${Math.round((Math.max(0, p.s) / session.track.length) * 100)}% of stage`;
    else if (mode === 'derby') lap.textContent = `${session.entrants.filter((e) => !e.vehicle.wrecked).length} cars running`;
    else if (mode === 'free') lap.textContent = 'Free practice';
    else lap.textContent = '';
    extra.textContent = session.cones.length ? `Cones hit: ${session.coneHits} (+${session.coneHits * 2}s)` : '';
    this.q('.time').textContent = mode === 'free' ? '' : formatTime(t + (p.penalty ?? 0));
    const best = p.bestLap < Infinity ? `Best ${formatTime(p.bestLap)}` : '';
    this.q('.best').textContent = best;
    const last = p.lapTimes.length ? `Last ${formatTime(p.lapTimes[p.lapTimes.length - 1])}` : '';
    this.q('.last').textContent = ghostDelta != null ? `${last}  Ghost ${ghostDelta >= 0 ? '+' : ''}${ghostDelta.toFixed(2)}` : last;
    const dr = this.q('.drift');
    if (mode === 'drift') {
      const d = session.drift;
      dr.innerHTML = `<div>Score ${Math.round(d.score).toLocaleString()}</div>${d.combo > 0 ? `<b>+${Math.round(d.combo).toLocaleString()}</b> x${d.mult ?? 1}<div>${Math.round(d.angle)}°</div>` : ''}`;
    } else dr.innerHTML = '';
    const msg = this.q('.center-msg');
    if (mode === 'drag' && session.time < 0.8) {
      const st = session.tree;
      msg.innerHTML = st.foul ? '<span class="wrong">Red light!</span>' : st.stage >= 4 ? 'GO!' : st.stage > 0 ? '●'.repeat(st.stage) : 'Rev it up and launch on green';
    } else if (session.time < 0 && mode !== 'drag') msg.textContent = Math.ceil(-session.time) <= 3 ? Math.ceil(-session.time) : 'Get ready';
    else if (session.time < 1 && mode !== 'drag') msg.textContent = 'GO!';
    else if (p.wrongWay && mode !== 'derby') msg.innerHTML = '<span class="wrong">Wrong way</span>';
    else if (v.wrecked) msg.innerHTML = '<span class="wrong">Wrecked</span>';
    else msg.textContent = '';
    this.drawMap(session);
    if (this.showTele) this.tele.draw(v);
  }

  drawMap(session) {
    const c = this.mapCanvas;
    const g = c.getContext('2d');
    g.putImageData(this.mapBase, 0, 0);
    for (const e of session.entrants) {
      const [x, y] = this.toMap(e.vehicle.x, e.vehicle.z);
      g.fillStyle = e.isPlayer ? '#ffb000' : e.vehicle.wrecked ? '#555' : e.color;
      g.beginPath();
      g.arc(x, y, e.isPlayer ? 10 : 7, 0, Math.PI * 2);
      g.fill();
      if (e.isPlayer) {
        g.strokeStyle = '#000';
        g.lineWidth = 2;
        g.stroke();
      }
    }
  }

  hide() {
    this.el.hidden = true;
    this.el.innerHTML = '';
  }
}

export { ord };

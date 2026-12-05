// Garage: the Tuning tab (every adjustable setting, grouped, with what it does) and the
// "what this changes" summary for parts, read off the physics spec so it always matches
// what the car will actually do.
import { buildSpec, peakPower } from '../sim/spec.js';
import { tuneSchema } from '../sim/tuning.js';
import { wheelById } from '../data/wheels.js';
import { G } from '../sim/math.js';

const RHO = 1.225;
const kmh = (ms) => ms * 3.6;

export const wheelsPhys = (entry) => {
  const w = wheelById(entry?.wheels?.style ?? 'stock');
  return { mass: w.mass ?? 0 };
};

export function specOf(car, entry, override = {}) {
  return buildSpec(car, override.parts ?? entry.parts, override.tune ?? entry.tune, override.wheels ?? wheelsPhys(entry));
}

// Top speed on the flat, limited by power against drag and rolling resistance, or by revs.
function topSpeed(sp) {
  const p = peakPower(sp).hp * 745.7 * 0.88;
  let lo = 10;
  let hi = 140;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    const need = (0.5 * RHO * sp.cd * sp.area * v * v + 0.013 * sp.mass * G) * v;
    if (need > p) hi = v;
    else lo = v;
  }
  const revs = ((sp.redline / 9.549) / (sp.gears[sp.gears.length - 1] * sp.final)) * sp.radius;
  return Math.min(lo, revs);
}

const rideHz = (sp, ax) => {
  const m = (sp.sprung * (ax ? 1 - sp.front : sp.front)) / 2;
  return Math.sqrt(sp.springK[ax] / m) / (2 * Math.PI);
};
const rollDeg = (sp) => {
  // body roll at 1 g from the springs and bars (the links carry the rest)
  const hRc = sp.rollCentre[0] * sp.front + sp.rollCentre[1] * (1 - sp.front);
  return ((sp.sprung * G * Math.max(0.05, sp.cgHeight - hRc)) / sp.rollStiff) * (180 / Math.PI);
};
const downKg = (sp, ax) => Math.max(0, -(ax ? sp.clR : sp.clF) * 0.5 * RHO * (200 / 3.6) ** 2 * sp.area) / G;

// The numbers a player can compare between setups. fmt: display; eps: smallest change shown.
const METRICS = [
  { id: 'hp', label: 'Power', get: (sp) => peakPower(sp).hp, fmt: (v) => `${Math.round(v)} hp`, eps: 1 },
  { id: 'redline', label: 'Redline', get: (sp) => sp.redline, fmt: (v) => `${Math.round(v)} rpm`, eps: 10 },
  { id: 'boost', label: 'Boost', get: (sp) => (sp.turbo ? sp.maxBoost * sp.boostSet : 0), fmt: (v) => `${v.toFixed(2)} bar`, eps: 0.01 },
  { id: 'spool', label: 'Full boost from', get: (sp) => (sp.turbo ? sp.spoolFull : 0), fmt: (v) => `${Math.round(v)} rpm`, eps: 10 },
  { id: 'lag', label: 'Turbo lag', get: (sp) => (sp.turbo ? sp.boostLag : 0), fmt: (v) => `${v.toFixed(2)} s`, eps: 0.01 },
  { id: 'revs', label: 'Rev response', get: (sp) => sp.throttleRate, fmt: (v) => `${Math.round(v * 10)}`, eps: 0.2 },
  { id: 'mass', label: 'Weight', get: (sp) => sp.mass, fmt: (v) => `${Math.round(v)} kg`, eps: 1 },
  { id: 'front', label: 'Front weight', get: (sp) => sp.front * 100, fmt: (v) => `${v.toFixed(1)}%`, eps: 0.2 },
  { id: 'cg', label: 'Centre of gravity', get: (sp) => sp.cgHeight * 1000, fmt: (v) => `${Math.round(v)} mm`, eps: 1 },
  { id: 'wheel', label: 'Wheel + tire', get: (sp) => sp.wheelInertia, fmt: (v) => `${v.toFixed(2)} kg·m²`, eps: 0.01 },
  { id: 'top', label: 'Top speed', get: topSpeed, fmt: (v) => `${Math.round(kmh(v))} km/h`, eps: 0.5 },
  { id: 'shift', label: 'Shift time', get: (sp) => sp.shiftTime * 1000, fmt: (v) => `${Math.round(v)} ms`, eps: 1 },
  { id: 'tire', label: 'Tires', get: (sp) => sp.tireGrip.asphalt, fmt: (v, sp) => `${sp.tireGrip.label}, grip ${v.toFixed(2)}`, eps: 0.005 },
  { id: 'hzF', label: 'Ride frequency front', get: (sp) => rideHz(sp, 0), fmt: (v) => `${v.toFixed(2)} Hz`, eps: 0.02 },
  { id: 'hzR', label: 'Ride frequency rear', get: (sp) => rideHz(sp, 1), fmt: (v) => `${v.toFixed(2)} Hz`, eps: 0.02 },
  { id: 'roll', label: 'Body roll at 1 g', get: rollDeg, fmt: (v) => `${v.toFixed(1)}°`, eps: 0.05 },
  { id: 'rollF', label: 'Roll stiffness at front', get: (sp) => sp.rollFront * 100, fmt: (v) => `${v.toFixed(0)}%`, eps: 0.5 },
  { id: 'ride', label: 'Ride height', get: (sp) => ((sp.rideOffset[0] + sp.rideOffset[1]) / 2) * 1000, fmt: (v) => `${v > 0 ? '+' : ''}${Math.round(v)} mm`, eps: 1 },
  { id: 'travel', label: 'Bump travel', get: (sp) => sp.travel[0] * 1000, fmt: (v) => `${Math.round(v)} mm`, eps: 1 },
  { id: 'camber', label: 'Camber', get: (sp) => sp.camber[0] * 10 + sp.camber[1] / 100, fmt: (v, sp) => `${sp.camber[0].toFixed(1)}° / ${sp.camber[1].toFixed(1)}°`, eps: 0.01 },
  { id: 'diff', label: 'Differential', get: (sp) => sp.diff.preload + sp.diff.accel * 1000 + sp.diff.decel * 100, fmt: (v, sp) => (sp.diff.type === 'clutch' ? `${Math.round(sp.diff.preload)} Nm, ${Math.round(sp.diff.accel * 100)}% / ${Math.round(sp.diff.decel * 100)}%` : sp.diff.type === 'viscous' ? 'viscous LSD' : 'open'), eps: 0.5 },
  { id: 'drive', label: 'Drive', get: (sp) => sp.frontShare, fmt: (v, sp) => (sp.drive === 'AWD' ? `AWD, ${Math.round(v * 100)}% front` : sp.drive), eps: 0.005 },
  { id: 'brake', label: 'Brake torque', get: (sp) => sp.brakeTorque, fmt: (v) => `${Math.round(v)} Nm`, eps: 5 },
  { id: 'fade', label: 'Brakes fade at', get: (sp) => sp.brakeFade, fmt: (v) => `${Math.round(v)}°C`, eps: 1 },
  { id: 'brakeHeat', label: 'Brake heat capacity', get: (sp) => sp.brakeHeat[0], fmt: (v) => `${Math.round(v / 1000)} kJ/°C`, eps: 50 },
  { id: 'downF', label: 'Downforce front at 200 km/h', get: (sp) => downKg(sp, 0), fmt: (v) => `${Math.round(v)} kg`, eps: 0.5 },
  { id: 'downR', label: 'Downforce rear at 200 km/h', get: (sp) => downKg(sp, 1), fmt: (v) => `${Math.round(v)} kg`, eps: 0.5 },
  { id: 'cd', label: 'Drag (Cd)', get: (sp) => sp.cd, fmt: (v) => v.toFixed(3), eps: 0.001 },
];

// What changes between two specs, as short lines: "Ride frequency front 1.9 → 3.3 Hz".
export function specDiff(a, b) {
  const out = [];
  for (const m of METRICS) {
    const va = m.get(a);
    const vb = m.get(b);
    if (Math.abs(va - vb) < m.eps) continue;
    out.push({ label: m.label, from: m.fmt(va, a), to: m.fmt(vb, b), up: vb > va });
  }
  return out;
}

const diffHtml = (lines) =>
  lines.length ? `<ul class="effects">${lines.map((l) => `<li><span>${l.label}</span><b>${l.from} → ${l.to}</b></li>`).join('')}</ul>` : '<p class="sub">No change to the physics.</p>';

// The Upgrades tab's summary for one category: what the fitted level does versus stock, and
// what the selected level would do versus what is fitted.
export function partEffectsHtml(car, entry, cat, level) {
  const fitted = entry.parts[cat] ?? 0;
  const now = specOf(car, entry);
  const pick = level ?? fitted;
  let html = '';
  if (pick !== fitted) {
    const then = specOf(car, entry, { parts: { ...entry.parts, [cat]: pick } });
    html += `<h3>Fitting this would change</h3>${diffHtml(specDiff(now, then))}`;
  } else if (fitted) {
    const stock = specOf(car, entry, { parts: { ...entry.parts, [cat]: 0 } });
    html += `<h3>What it changed</h3>${diffHtml(specDiff(stock, now))}`;
  }
  return html;
}

// A short read-out of the current setup.
export function setupSheetHtml(sp) {
  const rows = [
    ['Weight', `${Math.round(sp.mass)} kg, ${(sp.front * 100).toFixed(1)}% front`],
    ['Centre of gravity', `${Math.round(sp.cgHeight * 1000)} mm`],
    ['Ride frequency', `${rideHz(sp, 0).toFixed(2)} / ${rideHz(sp, 1).toFixed(2)} Hz`],
    ['Body roll at 1 g', `${rollDeg(sp).toFixed(1)}° (${Math.round(sp.rollFront * 100)}% front)`],
    ['Bump travel', `${Math.round(sp.travel[0] * 1000)} / ${Math.round(sp.travel[1] * 1000)} mm`],
    ['Downforce at 200 km/h', `${Math.round(downKg(sp, 0))} / ${Math.round(downKg(sp, 1))} kg`],
    ['Top speed', `${Math.round(kmh(topSpeed(sp)))} km/h`],
  ];
  return `<dl class="sheet">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}

// Balance hint from the setup: front versus rear share of roll stiffness, weight and tires.
function balanceHint(sp) {
  const lean = sp.rollFront - sp.front; // more roll stiffness up front than weight = understeer
  const aero = downKg(sp, 0) + downKg(sp, 1) > 5 ? downKg(sp, 0) / (downKg(sp, 0) + downKg(sp, 1)) - sp.front : 0;
  const score = lean * 2 + (sp.drive === 'FWD' ? 0.05 : sp.drive === 'RWD' ? -0.04 : 0) - aero * 0.6 - (sp.toe[1] - 0.15) * 0.1 + (sp.brakeBias - 0.64) * 0.3;
  const word = score > 0.12 ? 'Understeer' : score > 0.03 ? 'Mild understeer' : score > -0.05 ? 'Neutral' : score > -0.12 ? 'Mild oversteer' : 'Oversteer';
  const pos = Math.max(0, Math.min(100, 50 + score * 220));
  return `<div class="balance"><div class="bar"><i style="left:${pos}%"></i></div><div class="ends"><span>Oversteer</span><b>${word}</b><span>Understeer</span></div></div>`;
}

export function tuningHtml(car, entry) {
  const sp = specOf(car, entry);
  const groups = tuneSchema(car, entry.parts);
  const tune = entry.tune ?? {};
  const val = (c) => {
    let v = tune[c.key];
    if (v == null && (c.key === 'aeroF' || c.key === 'aeroR')) v = tune.downforce;
    return v ?? c.def;
  };
  return `
    ${balanceHint(sp)}
    ${setupSheetHtml(sp)}
    ${groups
      .map(
        (g) => `<section class="tunegroup">
        <div class="tunehead"><h2>${g.label}</h2>${g.controls.some((c) => tune[c.key] != null) ? `<button class="reset" data-reset="${g.id}">Stock</button>` : ''}</div>
        ${g.note ? `<p class="sub">${g.note}</p>` : ''}
        ${g.controls
          .map(
            (c) => `<label class="field tune"><span class="lbl">${c.label}<small>${c.tip}</small></span>
            <input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${val(c)}" data-tune="${c.key}" aria-label="${c.label}">
            <output>${c.fmt(val(c))}</output></label>`,
          )
          .join('')}
      </section>`,
      )
      .join('')}
    <p class="credit">Every setting changes the physics directly: spring and bar rates, damping, alignment, tire pressure and temperature, differential lock, brake heat and aero all feed the car model. Press T while driving to see tire loads, temperatures and suspension travel.</p>`;
}

// Live labels while dragging; save and redraw on release. onChange(redraw) is called after
// each saved change.
export function bindTuning(panel, car, entry, onChange) {
  const schema = new Map(tuneSchema(car, entry.parts).flatMap((g) => g.controls.map((c) => [c.key, { ...c, group: g.id }])));
  panel.querySelectorAll('[data-tune]').forEach((el) => {
    const c = schema.get(el.dataset.tune);
    if (!c) return;
    el.addEventListener('input', () => {
      el.parentElement.querySelector('output').textContent = c.fmt(+el.value);
    });
    el.addEventListener('change', () => {
      entry.tune ??= {};
      const v = +el.value;
      if (Math.abs(v - c.def) < c.step / 2) delete entry.tune[c.key];
      else entry.tune[c.key] = v;
      if (c.key === 'aeroF' || c.key === 'aeroR') delete entry.tune.downforce;
      onChange();
    });
  });
  panel.querySelectorAll('[data-reset]').forEach((el) =>
    el.addEventListener('click', () => {
      for (const [k, c] of schema) if (c.group === el.dataset.reset) delete entry.tune[k];
      if (el.dataset.reset === 'aero') delete entry.tune.downforce;
      onChange();
    }),
  );
}


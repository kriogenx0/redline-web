import { View } from './render/view.js';
import { Sound } from './audio/sound.js';
import { Input, askTiltPermission } from './input.js';
import { Store } from './store.js';
import { Hud, ord } from './ui/hud.js';
import { CARS, carById, carName } from './data/cars.js';
import { PARTS, partPrice } from './data/parts.js';
import { EVENTS, eventById, DIFFICULTY, prizeFor } from './data/events.js';
import { loadVenues } from './data/venues.js';
import { hasModel, loadCarModel, modelReady, onModelReady } from './render/gltfCar.js';
import { modelFor } from './data/carModels.js';
import { WHEELS, WHEEL_FINISHES, randomWheels } from './data/wheels.js';
import { icon } from './ui/icons.js';
import { PAINT_COLORS, PAINT_FINISHES, LIVERIES, ACCENTS, normalizePaint, paintCost, randomPaint } from './data/paint.js';
import { buildSpec, peakPower, performancePoints } from './sim/spec.js';
import { tuningHtml, bindTuning, partEffectsHtml, wheelsPhys } from './ui/tuneUI.js';
import { Vehicle } from './sim/vehicle.js';
import { Track, Arena } from './sim/track.js';
import { Session, Entrant } from './sim/race.js';
import { formatTime, MPH, rng } from './sim/math.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
// CC BY needs the artist credited where the model is shown
function modelCredit(car) {
  const c = modelFor(car.id)?.credit;
  return c ? `<p class="credit">3D model: <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.title)}</a> by ${esc(c.author)}, ${esc(c.license)}</p>` : '';
}

const $ = (s, r = document) => r.querySelector(s);
const money = (v) => '$' + Math.round(v).toLocaleString();
const NAMES = ['A. Reyes', 'J. Park', 'M. Rossi', 'K. Okafor', 'S. Novak', 'L. Chen', 'T. Brooks', 'D. Silva', 'R. Haddad', 'E. Larsen', 'P. Moreau', 'N. Sato', 'C. Walsh', 'H. Ibrahim', 'V. Petrov'];

class App {
  constructor() {
    this.store = new Store();
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.view = new View($('#view'), this.store.data.settings.graphics ?? (coarse ? 'low' : 'high'));
    this.sound = new Sound();
    this.sound.volume = this.store.data.settings.volume;
    this.sound.muted = this.store.data.settings.muted;
    this.input = new Input();
    this.touchMode = coarse || 'ontouchstart' in window;
    if (this.touchMode) {
      document.body.classList.add('touch-ui');
      this.input.attachTouch(document.body, this.store.data.settings.steering);
    }
    // phones: pause when the app is switched away or the screen locks
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && !this.game.paused && !this.game.done) this.pause();
    });
    this.hud = new Hud($('#hud'));
    this.panel = $('#panel');
    this.screen = 'home';
    this.last = performance.now();
    document.addEventListener('pointerdown', () => this.sound.unlock(), { once: false });
    document.addEventListener('keydown', () => this.sound.unlock());
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => this.go(b.dataset.go)));
    window.app = this;
  }

  async init() {
    this.venues = await loadVenues('./');
    this.go(this.store.data.garage.length ? 'home' : 'dealer');
    if (this.store.data.refunded) {
      this.toast('New car lineup', `${this.store.data.refunded} retired car(s) refunded`, 4000);
      delete this.store.data.refunded;
      this.store.save();
    }
    requestAnimationFrame((t) => this.tick(t));
    // swap in the detailed model when it arrives for the car on show
    onModelReady((id, lod) => {
      if (lod && modelReady(id)) return;
      if (this.showroomOn && !this.game && this.showroomArgs?.[0].car.id === id) this.view.showroom(...this.showroomArgs);
    });
    // in the background: the light models of every car (rivals can be any car), then the
    // detailed models of the garage cars
    const mine = new Set(this.store.data.garage.map((e) => e.carId));
    (async () => {
      for (const c of CARS) await loadCarModel(c, './', true);
      for (const c of CARS.filter((c) => mine.has(c.id))) await loadCarModel(c);
    })();
  }

  showroom(spec, color, wheels) {
    const room = this.screen === 'garage' ? 'garage' : 'studio';
    this.showroomArgs = [spec, color, wheels, room];
    loadCarModel(spec.car);
    this.view.showroom(spec, color, wheels, room);
  }

  updateMoney() {
    $('#money').textContent = this.store.data.settings.sandbox ? 'Sandbox' : money(this.store.data.money);
  }

  go(screen) {
    if (this.game) this.quitRace();
    this.paintDraft = null;
    if (screen === 'garage') this.garagePicked = false; // the garage always starts at the car picker
    this.screen = screen;
    document.querySelectorAll('#bar nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === screen));
    this.panel.hidden = false;
    this.updateMoney();
    this[`show_${screen}`]();
    this.panel.scrollTop = 0;
  }

  showCar(entry, carOverride) {
    const car = carOverride ?? carById(entry.carId);
    const spec = buildSpec(car, entry?.parts ?? {}, entry?.tune);
    this.showroom(spec, carOverride ? car.color : this.paintDraftFor(entry) ?? entry?.paint ?? entry?.color ?? car.color, entry?.wheels);
    this.showroomOn = true;
  }

  specFor(entry) {
    return buildSpec(carById(entry.carId), entry.parts, entry.tune, wheelsPhys(entry));
  }

  // What a part level does to the physics (Upgrades tab).
  partFx(car, entry, cat, level) {
    const l = PARTS[cat].levels[level ?? entry.parts[cat] ?? 0];
    return `${l.info ? `<p class="sub">${l.info}</p>` : ''}${partEffectsHtml(car, entry, cat, level)}`;
  }

  statsHtml(spec) {
    const p = peakPower(spec);
    const pp = performancePoints(spec);
    const kg = spec.mass;
    const lb = Math.round(kg * 2.20462);
    return `<div class="stats">
      <div class="stat"><b>${Math.round(p.hp)}</b><small>hp</small></div>
      <div class="stat"><b>${this.store.data.settings.units === 'kmh' ? Math.round(kg) + ' kg' : lb.toLocaleString() + ' lb'}</b><small>weight</small></div>
      <div class="stat"><b>${spec.drive}</b><small>drive</small></div>
      <div class="stat"><b>${pp}</b><small>PP</small></div></div>`;
  }

  // ---------- screens ----------
  show_home() {
    const entry = this.store.car;
    if (!entry) return this.go('dealer');
    const car = carById(entry.carId);
    const d = this.store.data;
    this.showCar(entry);
    this.panel.innerHTML = `
      <h1>Redline</h1>
      <p class="sub">Drive real circuits, US ovals and drag strips, or go rallying, off-roading, drifting and wrecking.</p>
      <h2>Your car</h2>
      <div class="row"><b>${carName(car)}</b><button data-go2="garage">Tune</button></div>
      ${this.statsHtml(this.specFor(entry))}
      <div class="actions"><button class="primary" data-go2="race">Race</button><button data-go2="dealer">Buy a car</button></div>
      <h2>Career</h2>
      <p class="sub">${d.stats.races} races · ${d.stats.wins} wins · ${money(d.stats.earned)} earned</p>
      <p class="credit">Circuit outlines from github.com/bacinger/f1-circuits (MIT). Ovals are built from published length and banking. Rally, off-road, autocross, hill climb and derby venues are generated.</p>`;
    this.bindGo();
  }

  bindGo() {
    this.panel.querySelectorAll('[data-go2]').forEach((b) => b.addEventListener('click', () => this.go(b.dataset.go2)));
  }

  show_dealer() {
    const sel = this.dealerSel ?? CARS[0].id;
    const car = carById(sel);
    this.dealerColor = this.dealerColor ?? car.color;
    const spec = buildSpec(car, {});
    this.showroom(spec, this.dealerColor);
    this.showroomOn = true;
    const first = !this.store.data.garage.length;
    this.panel.innerHTML = `
      <h1>Dealer</h1>
      <p class="sub">${first ? 'Pick your first car. You have ' + money(this.store.data.money) + ' to spend.' : 'Seventeen cars people race and modify.'}</p>
      <div class="grid">${CARS.map((c) => `<div class="card ${c.id === sel ? 'on' : ''}" data-id="${c.id}"><b>${c.make} ${c.model}</b><small>${c.year} · ${c.hp} hp · ${money(c.price)}</small></div>`).join('')}</div>
      <h2>${carName(car)}</h2>
      ${this.statsHtml(spec)}
      <p class="sub">${car.cyl}-cylinder ${car.aspiration === 'turbo' ? 'turbo' : 'naturally aspirated'}, ${car.gears.length}-speed ${car.transmission}, ${car.drive}.</p>
      <div class="swatches">${PAINT_COLORS.map((c) => `<span class="swatch ${c === this.dealerColor ? 'on' : ''}" style="background:${c}" data-c="${c}"></span>`).join('')}</div>
      <div class="actions"><button class="primary" id="buy" ${this.store.canAfford(car.price) ? '' : 'disabled'}>Buy for ${money(car.price)}</button></div>
      ${modelCredit(car)}`;
    this.panel.querySelectorAll('.card').forEach((el) =>
      el.addEventListener('click', () => {
        this.dealerSel = el.dataset.id;
        this.dealerColor = null;
        this.show_dealer();
      }),
    );
    this.panel.querySelectorAll('.swatch').forEach((el) =>
      el.addEventListener('click', () => {
        this.dealerColor = el.dataset.c;
        this.show_dealer();
      }),
    );
    $('#buy').addEventListener('click', () => {
      const e = this.store.buy(car, this.dealerColor);
      if (e) {
        this.toast('Bought!', carName(car));
        this.go('garage');
      }
    });
  }

  show_garage() {
    const entry = this.store.car;
    if (!entry) return this.go('dealer');
    this.updateMoney();
    if (!this.garagePicked) return this.garagePicker(entry);
    const car = carById(entry.carId);
    const spec = this.specFor(entry);
    this.showCar(entry);
    const g = this.store.data.garage;
    const cat = this.garageCat ?? 'engine';
    const P = PARTS[cat];
    const resale = Math.round(car.price * 0.6 + Object.entries(entry.parts).reduce((a, [k, l]) => a + partPrice(k, l) * 0.4, 0));
    const tab = this.garageTab ?? 'upgrades';
    const tabs = [['upgrades', 'Upgrades'], ['tuning', 'Tuning'], ['paint', 'Paint'], ['wheels', 'Wheels']];
    const installed = Object.values(entry.parts).filter(Boolean).length;
    const body = {
      upgrades: () => `
      <div class="levels cats">${Object.entries(PARTS).map(([k, p]) => `<button data-cat="${k}" class="cat ${k === cat ? 'on' : ''}" title="${p.label}">${icon(k)}<span>${p.label}</span>${entry.parts[k] ? '<i class="dot"></i>' : ''}</button>`).join('')}</div>
      <h2 class="cathead">${icon(cat)}${P.label}</h2>
      <div class="levels">${P.levels
        .map((l, i) => {
          const owned = (entry.owned?.[cat] ?? [0]).includes(i);
          const fitted = (entry.parts[cat] ?? 0) === i;
          return `<button data-level="${i}" class="${fitted ? 'on' : ''}">${l.name}<small>${fitted ? 'Installed' : owned ? 'Owned' : money(l.price)}</small></button>`;
        })
        .join('')}</div>
      <div class="partfx">${this.partFx(car, entry, cat)}</div>`,
      tuning: () => tuningHtml(car, entry),
      paint: () => this.paintHtml(entry).replace('<h2>Paint</h2>', ''),
      wheels: () => `
      <div class="levels">${WHEELS.map((w) => {
        const on = (entry.wheels?.style ?? 'stock') === w.id;
        const owned = !w.price || (entry.ownedWheels ?? []).includes(w.id);
        return `<button data-wheel="${w.id}" class="${on ? 'on' : ''}">${w.name}<small>${on ? 'Fitted' : owned ? 'Owned' : money(w.price)}${w.mass ? ` · ${w.mass > 0 ? '+' : '−'}${Math.abs(w.mass)} kg` : ''}</small></button>`;
      }).join('')}</div>
      <p class="sub">Weight is per wheel against the stock rim. Lighter wheels spin up and stop quicker and keep the tire on the road over bumps.</p>
      ${(entry.wheels?.style ?? 'stock') === 'stock' ? '<p class="sub">Pick a set to choose its finish.</p>' : `<h2>Finish</h2><div class="swatches">${WHEEL_FINISHES.map((f) => `<span class="swatch rim ${f.id === entry.wheels.finish ? 'on' : ''}" style="background:${f.color}" title="${f.name}" data-finish="${f.id}"></span>`).join('')}</div>`}`,
    };
    this.panel.innerHTML = `<div class="garage">
      <div class="garagehead"><button id="changeCar" class="back">‹ Cars</button><div><h1>${car.model}</h1><small>${car.make}</small></div></div>
      ${this.statsHtml(spec)}
      <div class="tabs">${tabs.map(([k, label]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${icon(k)}${label}${k === 'upgrades' && installed ? ` <small>${installed}</small>` : ''}</button>`).join('')}</div>
      <div class="tabbody">${body[tab]()}</div>
      <div class="actions"><button class="primary" data-go2="race">Race</button><button id="sell" ${g.length < 2 ? 'disabled' : ''}>Sell for ${money(resale)}</button></div></div>`;
    this.panel.querySelectorAll('[data-tab]').forEach((el) =>
      el.addEventListener('click', () => {
        this.garageTab = el.dataset.tab;
        this.paintDraft = null; // leaving the paint shop drops an unpaid preview
        this.show_garage();
      }),
    );
    this.bindGo();
    $('#changeCar').addEventListener('click', () => {
      this.garagePicked = false;
      this.paintDraft = null;
      this.show_garage();
      this.panel.scrollTop = 0;
    });
    this.panel.querySelectorAll('[data-cat]').forEach((el) =>
      el.addEventListener('click', () => {
        this.garageCat = el.dataset.cat;
        this.show_garage();
      }),
    );
    this.panel.querySelectorAll('[data-level]').forEach((el) =>
      el.addEventListener('click', () => {
        const lvl = +el.dataset.level;
        entry.owned ??= {};
        const owned = (entry.owned[cat] ??= [0]);
        if (!owned.includes(lvl)) {
          const price = P.levels[lvl].price;
          if (!this.store.canAfford(price)) return this.toast('Not enough money', money(price));
          this.store.spend(price);
          owned.push(lvl);
        }
        entry.parts[cat] = lvl;
        this.store.save();
        this.sound.unlock();
        this.sound.rev(this.specFor(entry));
        this.show_garage();
      }),
    );
    if (tab === 'tuning')
      bindTuning(this.panel, car, entry, () => {
        this.store.save();
        this.show_garage();
      });
    if (tab === 'upgrades') {
      // hovering a level previews what it would change
      const fx = this.panel.querySelector('.partfx');
      this.panel.querySelectorAll('[data-level]').forEach((el) => {
        el.addEventListener('mouseenter', () => (fx.innerHTML = this.partFx(car, entry, cat, +el.dataset.level)));
        el.addEventListener('focus', () => (fx.innerHTML = this.partFx(car, entry, cat, +el.dataset.level)));
        el.addEventListener('mouseleave', () => (fx.innerHTML = this.partFx(car, entry, cat)));
      });
    }
    this.panel.querySelectorAll('[data-wheel]').forEach((el) =>
      el.addEventListener('click', () => {
        const w = WHEELS.find((x) => x.id === el.dataset.wheel);
        const owned = (entry.ownedWheels ??= []);
        if (w.price && !owned.includes(w.id)) {
          if (!this.store.canAfford(w.price)) return this.toast('Not enough money', money(w.price));
          this.store.spend(w.price);
          owned.push(w.id);
        }
        entry.wheels = { style: w.id, finish: entry.wheels?.finish ?? 'silver' };
        this.store.save();
        this.updateMoney();
        this.show_garage();
      }),
    );
    this.panel.querySelectorAll('[data-finish]').forEach((el) =>
      el.addEventListener('click', () => {
        entry.wheels = { ...entry.wheels, finish: el.dataset.finish };
        this.store.save();
        this.show_garage();
      }),
    );
    this.bindPaint(entry);
    $('#sell').addEventListener('click', () => {
      if (!confirmInline(this, `Sell ${car.model}?`)) return;
      this.store.sell(entry.uid, resale);
      this.garagePicked = false;
      this.show_garage();
    });
  }

  // Step one of the garage: pick which car to work on. The car on show follows the highlighted
  // card; tapping a card opens its modifications.
  garagePicker(entry) {
    this.showCar(entry);
    const g = this.store.data.garage;
    this.panel.innerHTML = `<div class="garage">
      <h1>Garage</h1>
      <p class="sub">Pick a car to modify.</p>
      <div class="pickgrid">${g
        .map((e) => {
          const c = carById(e.carId);
          const sp = this.specFor(e);
          const mods = Object.values(e.parts).filter(Boolean).length;
          return `<button class="pick ${e.uid === entry.uid ? 'on' : ''}" data-uid="${e.uid}">
            <span class="sw" style="background:${e.paint?.color ?? e.color ?? c.color}"></span>
            <b>${c.model}</b><small>${c.make} · ${c.year ?? ''}</small>
            <span class="meta">${Math.round(peakPower(sp).hp)} hp · ${performancePoints(sp)} PP${mods ? ` · ${mods} upgrade${mods > 1 ? 's' : ''}` : ''}</span></button>`;
        })
        .join('')}<button class="pick add" data-go2="dealer"><b>+ Buy a car</b><small>Dealer</small></button></div></div>`;
    this.bindGo();
    this.panel.querySelectorAll('.pick[data-uid]').forEach((el) =>
      el.addEventListener('click', () => {
        this.store.data.selected = el.dataset.uid;
        this.store.save();
        this.garagePicked = true;
        this.show_garage();
        this.panel.scrollTop = 0;
      }),
    );
  }

  // ---------- paint shop ----------
  // The garage previews a paint job on the car and charges for it on Apply; the draft is
  // dropped when another car is picked or the garage is left.
  paintDraftFor(entry) {
    const d = this.paintDraft;
    return d && entry && d.uid === entry.uid && this.screen === 'garage' ? d.paint : null;
  }

  paintHtml(entry) {
    const cur = entry.paint;
    if (this.paintDraft?.uid !== entry.uid) this.paintDraft = { uid: entry.uid, paint: { ...cur } };
    const p = this.paintDraft.paint;
    const cost = paintCost(cur, p);
    const sandbox = this.store.data.settings.sandbox;
    const sw = (list, val, attr) => list.map((c) => `<span class="swatch ${c.toLowerCase() === val.toLowerCase() ? 'on' : ''}" style="background:${c}" ${attr}="${c}"></span>`).join('');
    const custom = (val, attr, list) => `<label class="swatch custom ${list.some((c) => c.toLowerCase() === val.toLowerCase()) ? '' : 'on'}" title="Custom colour" style="background:${list.some((c) => c.toLowerCase() === val.toLowerCase()) ? '' : val}"><input type="color" value="${val}" ${attr}></label>`;
    return `
      <h2>Paint</h2>
      <div class="swatches">${sw(PAINT_COLORS, p.color, 'data-pc')}${custom(p.color, 'data-pc-custom', PAINT_COLORS)}</div>
      <div class="levels">${PAINT_FINISHES.map((f) => `<button data-pfinish="${f.id}" class="${f.id === p.finish ? 'on' : ''}">${f.name}<small>${f.price ? money(f.price) : 'Free'}</small></button>`).join('')}</div>
      <div class="levels">${LIVERIES.map((l) => `<button data-plivery="${l.id}" class="${l.id === p.livery ? 'on' : ''}">${l.name}<small>${l.price ? money(l.price) : 'None'}</small></button>`).join('')}</div>
      ${p.livery === 'none' ? '' : `<p class="sub">Stripe colour</p><div class="swatches">${sw(ACCENTS, p.accent, 'data-pa')}${custom(p.accent, 'data-pa-custom', ACCENTS)}</div>`}
      <div class="actions"><button class="primary" id="paintApply" ${cost && (sandbox || this.store.canAfford(cost)) ? '' : 'disabled'}>${cost ? `Paint it for ${sandbox ? 'free' : money(cost)}` : 'Current paint'}</button>${cost ? '<button id="paintReset">Undo</button>' : ''}</div>`;
  }

  bindPaint(entry) {
    const set = (patch) => {
      this.paintDraft.paint = { ...this.paintDraft.paint, ...patch };
      this.show_garage();
    };
    const on = (sel, ev, fn) => this.panel.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, () => fn(el)));
    on('[data-pc]', 'click', (el) => set({ color: el.dataset.pc }));
    on('[data-pa]', 'click', (el) => set({ accent: el.dataset.pa }));
    on('[data-pc-custom]', 'change', (el) => set({ color: el.value }));
    on('[data-pa-custom]', 'change', (el) => set({ accent: el.value }));
    on('[data-pfinish]', 'click', (el) => set({ finish: el.dataset.pfinish }));
    on('[data-plivery]', 'click', (el) => set({ livery: el.dataset.plivery }));
    $('#paintReset')?.addEventListener('click', () => set({ ...entry.paint }));
    $('#paintApply')?.addEventListener('click', () => {
      const p = normalizePaint(this.paintDraft.paint);
      const cost = paintCost(entry.paint, p);
      if (!cost) return;
      if (!this.store.canAfford(cost)) return this.toast('Not enough money', money(cost));
      this.store.spend(cost);
      entry.paint = p;
      entry.color = p.color;
      this.store.save();
      this.updateMoney();
      this.toast('Painted', `${carById(entry.carId).model}`);
      this.show_garage();
    });
  }

  show_race() {
    if (!this.store.car) return this.go('dealer');
    const r = this.store.data.race;
    const ev = eventById(r.event) ?? EVENTS[0];
    const venues = this.venues.ofTypes(ev.venues);
    const region = this.raceRegion ?? 'All';
    const q = (this.raceQuery ?? '').toLowerCase();
    const shown = venues.filter((v) => (region === 'All' || v.region === region) && (!q || `${v.name} ${v.location}`.toLowerCase().includes(q)));
    let venueId = r.venue[ev.id];
    if (!venues.find((v) => v.id === venueId)) venueId = venues[0]?.id;
    const laps = r.laps[ev.id] ?? ev.laps;
    const opp = r.opponents[ev.id] ?? ev.opponents;
    const regions = ['All', ...new Set(venues.map((v) => v.region))];
    this.showCar(this.store.car);
    const showLaps = ['race', 'trial', 'drift'].includes(ev.mode);
    const showOpp = ['race', 'derby'].includes(ev.mode);
    this.panel.innerHTML = `
      <h1>Race</h1>
      <div class="grid">${EVENTS.map((e) => `<div class="card ${e.id === ev.id ? 'on' : ''}" data-ev="${e.id}"><b>${e.name}</b></div>`).join('')}</div>
      <p class="sub" style="margin-top:10px">${ev.blurb}</p>
      <div class="row"><input id="vq" placeholder="Search ${venues.length} venues" value="${this.raceQuery ?? ''}" style="flex:1"><select id="vr">${regions.map((x) => `<option ${x === region ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="venues" style="margin-top:8px">${shown
        .map((v) => {
          const rec = this.store.data.records[`${ev.id}:${v.id}`];
          const len = v.miles ? `${v.miles} mi` : v.length ? `${(v.length / 1609.34).toFixed(2)} mi` : '';
          return `<div class="venue ${v.id === venueId ? 'on' : ''}" data-v="${v.id}"><span>${v.name}<br><small>${v.location ?? ''}${v.country && v.country !== 'United States' ? ', ' + v.country : ''}</small></span><small>${len}${rec ? '<br>Best ' + (ev.mode === 'drift' ? Math.round(-rec).toLocaleString() + ' pts' : formatTime(rec)) : ''}</small></div>`;
        })
        .join('')}</div>
      ${showLaps ? `<label class="field">Laps <input type="range" min="1" max="${ev.mode === 'race' ? 30 : 10}" value="${laps}" id="laps"><span>${laps}</span></label>` : ''}
      ${showOpp ? `<label class="field">Opponents <input type="range" min="1" max="${ev.id === 'oval' ? 15 : 11}" value="${opp}" id="opp"><span>${opp}</span></label>` : ''}
      ${ev.mode === 'drag' ? `<label class="field">Distance <select id="dd">${[[201.2, '1/8 mile'], [304.8, '1,000 ft'], [402.3, '1/4 mile']].map(([d, l]) => `<option value="${d}" ${Math.abs(d - r.dragDistance) < 1 ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${showOpp || ev.mode === 'drag' ? `<label class="field">Difficulty <select id="diff">${Object.entries(DIFFICULTY).map(([k, d]) => `<option value="${k}" ${k === r.difficulty ? 'selected' : ''}>${d.label}</option>`).join('')}</select></label>` : ''}
      <div class="actions"><button class="primary" id="go" ${venueId ? '' : 'disabled'}>Start</button></div>`;
    this.panel.querySelectorAll('[data-ev]').forEach((el) =>
      el.addEventListener('click', () => {
        r.event = el.dataset.ev;
        this.raceQuery = '';
        this.raceRegion = 'All';
        this.store.save();
        this.show_race();
      }),
    );
    this.panel.querySelectorAll('[data-v]').forEach((el) =>
      el.addEventListener('click', () => {
        r.venue[ev.id] = el.dataset.v;
        this.store.save();
        this.panel.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x === el));
      }),
    );
    const vq = $('#vq');
    vq.addEventListener('input', () => {
      this.raceQuery = vq.value;
      const pos = vq.selectionStart;
      this.show_race();
      const n = $('#vq');
      n.focus();
      n.setSelectionRange(pos, pos);
    });
    $('#vr').addEventListener('change', (e) => {
      this.raceRegion = e.target.value;
      this.show_race();
    });
    const bindRange = (id, obj) => {
      const el = $('#' + id);
      if (!el) return;
      el.addEventListener('input', () => {
        obj[ev.id] = +el.value;
        el.nextElementSibling.textContent = el.value;
        this.store.save();
      });
    };
    bindRange('laps', r.laps);
    bindRange('opp', r.opponents);
    $('#dd')?.addEventListener('change', (e) => {
      r.dragDistance = +e.target.value;
      this.store.save();
    });
    $('#diff')?.addEventListener('change', (e) => {
      r.difficulty = e.target.value;
      this.store.save();
    });
    $('#go').addEventListener('click', () => {
      // a venue saved before the track list was trimmed may no longer be listed
      if (!venues.find((v) => v.id === r.venue[ev.id])) r.venue[ev.id] = venueId;
      this.sound.unlock();
      if (this.touchMode) this.goLandscape();
      this.startRace(ev, this.venues.byId(r.venue[ev.id]));
    });
  }

  show_settings() {
    const s = this.store.data.settings;
    this.showCar(this.store.car, this.store.car ? null : carById('supra-mk4-1994'));
    this.panel.innerHTML = `
      <h1>Settings</h1>
      <label class="field">Graphics <select id="gfx">${['low', 'medium', 'high'].map((q) => `<option value="${q}" ${q === this.view.quality ? 'selected' : ''}>${q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select></label>
      ${this.touchMode ? `<label class="field">Steering <select id="steer">${[['drag', 'Drag thumb'], ['tilt', 'Tilt phone'], ['buttons', 'Arrow buttons']].map(([k, l]) => `<option value="${k}" ${k === (s.steering ?? 'drag') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      <label class="field">Units <select id="units"><option value="mph" ${s.units === 'mph' ? 'selected' : ''}>mph</option><option value="kmh" ${s.units === 'kmh' ? 'selected' : ''}>km/h</option></select></label>
      <label class="field">Volume <input type="range" id="vol" min="0" max="1" step="0.05" value="${s.volume}"></label>
      <label class="field">Mute <input type="checkbox" id="mute" ${s.muted ? 'checked' : ''}></label>
      <h2>Driving aids</h2>
      <label class="field">Automatic gearbox <input type="checkbox" data-s="autoShift" ${s.autoShift ? 'checked' : ''}></label>
      <label class="field">ABS <input type="checkbox" data-s="abs" ${s.abs ? 'checked' : ''}></label>
      <label class="field">Traction control <input type="checkbox" data-s="tcs" ${s.tcs ? 'checked' : ''}></label>
      <label class="field">Stability / counter-steer help <input type="checkbox" data-s="stability" ${s.stability ? 'checked' : ''}></label>
      <label class="field">Telemetry overlay (tires, suspension, brakes) <input type="checkbox" data-s="telemetry" ${s.telemetry ? 'checked' : ''}></label>
      <h2>Money</h2>
      <label class="field">Sandbox (everything is free) <input type="checkbox" data-s="sandbox" ${s.sandbox ? 'checked' : ''}></label>
      <div class="actions"><button id="wipe">Start over</button></div>
      ${this.touchMode ? '<p class="credit">Touch: steer with your left thumb (or tilt, or arrows), Gas and Brake on the right. Turn off Automatic gearbox to get + and − shift buttons. Holding the phone sideways works best.</p>' : ''}
      <p class="credit">Controls: arrows or WASD, Space handbrake, Q/E shift (manual), N or Shift nitrous, C camera, T telemetry, R back on track, Esc pause. Gamepads work too: right trigger gas, left trigger brake, A handbrake, B nitrous, bumpers shift, Y camera.</p>`;
    $('#gfx').addEventListener('change', (e) => {
      s.graphics = e.target.value;
      this.view.setQuality(s.graphics);
      this.store.save();
      this.show_settings();
    });
    $('#steer')?.addEventListener('change', async (e) => {
      let mode = e.target.value;
      if (mode === 'tilt' && !(await askTiltPermission())) {
        this.toast('Tilt not allowed', 'Motion sensors are blocked in this browser', 2500);
        mode = 'drag';
        e.target.value = mode;
      }
      s.steering = mode;
      this.input.setSteerMode(mode);
      this.store.save();
    });
    $('#units').addEventListener('change', (e) => {
      s.units = e.target.value;
      this.store.save();
    });
    $('#vol').addEventListener('input', (e) => {
      s.volume = +e.target.value;
      this.sound.unlock();
      this.sound.setVolume(s.volume);
      this.store.save();
    });
    $('#mute').addEventListener('change', (e) => {
      s.muted = e.target.checked;
      this.sound.setMuted(s.muted);
      this.store.save();
    });
    this.panel.querySelectorAll('[data-s]').forEach((el) =>
      el.addEventListener('change', () => {
        s[el.dataset.s] = el.checked;
        this.store.save();
        this.updateMoney();
      }),
    );
    $('#wipe').addEventListener('click', () => {
      if (!confirmInline(this, 'Erase all progress?')) return;
      this.store.reset();
      this.go('dealer');
    });
  }

  toast(big, small = '', ms = 1600) {
    const t = $('#toast');
    t.innerHTML = `${big}${small ? `<small>${small}</small>` : ''}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (t.innerHTML = ''), ms);
  }

  // ---------- racing ----------
  pickRivals(count, playerSpec, ev, seed) {
    const r = rng(seed);
    const target = performancePoints(playerSpec);
    const out = [];
    const order = Object.keys(PARTS).filter((k) => !['nitrous', 'tires', 'drivetrain'].includes(k));
    for (let i = 0; i < count; i++) {
      const car = CARS[Math.floor(r() * CARS.length)];
      const parts = {};
      let spec = buildSpec(car, parts);
      // upgrade until close to the player's PP
      for (let guard = 0; guard < 30 && performancePoints(spec) < target * (0.96 + r() * 0.06); guard++) {
        const k = order[Math.floor(r() * order.length)];
        const max = PARTS[k].levels.length - 1;
        if ((parts[k] ?? 0) < max && !(k === 'suspension' && (parts[k] ?? 0) >= 2)) parts[k] = (parts[k] ?? 0) + 1;
        spec = buildSpec(car, parts);
      }
      if (['rally', 'offroad', 'rallycross', 'dirt-oval'].includes(ev.id)) {
        parts.tires = ev.id === 'offroad' ? 6 : 5;
        spec = buildSpec(car, parts);
      }
      out.push({ car, parts, spec, paint: randomPaint(r), wheels: randomWheels(r), name: NAMES[(i + Math.floor(r() * 50)) % NAMES.length] });
    }
    return out;
  }

  startRace(ev, venue) {
    // wait for the detailed car models (rivals can be any car)
    const mineId = this.store.car?.carId;
    const waiting = CARS.filter((c) => hasModel(c.id) && !modelReady(c.id, true) && !modelReady(c.id));
    const mineCar = CARS.find((c) => c.id === mineId);
    const loads = waiting.map((c) => loadCarModel(c, './', true));
    if (mineCar && hasModel(mineId) && !modelReady(mineId)) loads.push(loadCarModel(mineCar));
    if (loads.length && !this.loadingCars) {
      this.loadingCars = true;
      this.toast('Loading cars…', '', 60000);
      const from = this.screen;
      Promise.all(loads).then(() => {
        this.loadingCars = false;
        this.toast('', '', 1);
        if (this.screen === from) this.startRace(ev, venue);
      });
      return;
    }
    if (this.loadingCars) return;
    const s = this.store.data.settings;
    const r = this.store.data.race;
    const entry = this.store.car;
    const def = venue.def();
    const track = def.kind === 'arena' ? new Arena({ ...def, id: venue.id, name: venue.name }) : new Track({ ...def, id: venue.id, name: venue.name });
    const spec = this.specFor(entry);
    const player = new Entrant({ vehicle: new Vehicle(spec), name: 'You', isPlayer: true, color: entry.paint.color, paint: entry.paint, wheels: entry.wheels });
    Object.assign(player.vehicle.assists, { abs: s.abs, tcs: s.tcs, stability: s.stability, autoShift: s.autoShift });
    let n = 0;
    if (ev.mode === 'race' || ev.mode === 'derby') n = r.opponents[ev.id] ?? ev.opponents;
    if (ev.mode === 'drag') n = 1;
    const diff = DIFFICULTY[r.difficulty] ?? DIFFICULTY.medium;
    const rivals = this.pickRivals(n, spec, ev, Date.now() & 0xffff).map(
      (x) => new Entrant({ vehicle: new Vehicle(x.spec), name: x.name, color: x.paint.color, paint: x.paint, wheels: x.wheels, skill: diff.pace + (Math.random() - 0.5) * 0.04 }),
    );
    // drag: player in the left lane; races: player starts at the back
    const entrants = ev.mode === 'drag' ? [player, ...rivals] : ev.mode === 'derby' ? [player, ...rivals] : [...rivals, player];
    const laps = ['race', 'trial', 'drift'].includes(ev.mode) ? r.laps[ev.id] ?? ev.laps : 1;
    const session = new Session(track, entrants, { mode: ev.mode, laps, distance: r.dragDistance });
    if (ev.mode === 'free') session.time = 0.5;
    this.game = { ev, venue, session, track, entry, paused: false, ghostKey: `${ev.id}:${venue.id}`, trace: [], traceT: 0 };
    this.view.load(track, venue, entrants);
    if (session.cones.length) this.view.setCones(session.cones);
    if (ev.mode === 'trial') {
      const ghost = this.store.data.ghosts[this.game.ghostKey];
      if (ghost) {
        this.view.setGhost(spec);
        this.game.ghost = ghost;
      }
    }
    this.view.camInit = false;
    this.showroomOn = false;
    this.panel.hidden = true;
    document.body.classList.add('racing');
    this.hud.showTele = s.telemetry;
    this.hud.build(session, s.units);
    this.closeModal();
    this.input.centerTilt();
    this.view.resetScale();
  }

  // Phones: race full screen and sideways where the browser allows it (Android; iPhone Safari
  // has no fullscreen API, so it shows the "turn your phone" hint instead).
  goLandscape() {
    const d = document.documentElement;
    if (this.store.data.settings.steering === 'tilt') askTiltPermission();
    if (document.fullscreenElement || !d.requestFullscreen) return;
    d.requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation?.lock?.('landscape'))
      .catch(() => {});
  }

  quitRace() {
    this.game = null;
    this.hud.hide();
    this.sound.silence();
    document.body.classList.remove('racing');
    this.closeModal();
  }

  closeModal() {
    document.querySelectorAll('.modal').forEach((m) => m.remove());
  }

  modal(html) {
    this.closeModal();
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="box">${html}</div>`;
    document.body.appendChild(m);
    return m;
  }

  pause() {
    const g = this.game;
    if (!g || g.done) return;
    g.paused = !g.paused;
    if (!g.paused) {
      this.input.centerTilt();
      return this.closeModal();
    }
    this.sound.silence();
    const m = this.modal(`<h2>Paused</h2><div class="actions"><button class="primary" data-a="resume">Resume</button><button data-a="restart">Restart</button><button data-a="quit">Quit</button></div>`);
    m.querySelector('[data-a=resume]').onclick = () => this.pause();
    m.querySelector('[data-a=restart]').onclick = () => this.startRace(g.ev, g.venue);
    m.querySelector('[data-a=quit]').onclick = () => this.go('race');
  }

  finishRace() {
    const g = this.game;
    g.done = true;
    const s = g.session;
    const p = s.player;
    const st = s.standings();
    const d = this.store.data;
    let prize = 0;
    let title = 'Finished';
    let body = '';
    const units = d.settings.units;
    const diff = d.race.difficulty;
    if (g.ev.mode === 'race' || g.ev.mode === 'derby') {
      prize = prizeFor(p.place, st.length, diff);
      title = p.place === 1 ? 'You won!' : `${ord(p.place)} place`;
      if (p.place === 1) d.stats.wins++;
      body = `<table class="results">${st
        .map((e) => `<tr class="${e.isPlayer ? 'me' : ''}"><td>${e.place}</td><td>${e.name}</td><td>${carName(e.vehicle.spec.car)}</td><td>${g.ev.mode === 'derby' ? (e.vehicle.wrecked ? 'wrecked' : 'running') : e.finished ? formatTime(e.finishTime) : 'running'}</td></tr>`)
        .join('')}</table>`;
    } else if (g.ev.mode === 'drag') {
      const rival = s.entrants.find((e) => !e.isPlayer);
      const et = p.finishTime - (s.tree.reaction ?? 0);
      const win = !s.tree.foul && p.finished && (!rival.finished || p.finishTime <= rival.finishTime);
      title = s.tree.foul ? 'Red light' : win ? 'You won!' : 'You lost';
      if (win) {
        prize = prizeFor(1, 4, diff);
        d.stats.wins++;
      }
      const trap = (v) => (v * (units === 'kmh' ? 3.6 : MPH)).toFixed(1) + (units === 'kmh' ? ' km/h' : ' mph');
      body = `<p>Reaction ${s.tree.reaction != null ? s.tree.reaction.toFixed(3) + ' s' : '—'}<br>Elapsed time ${et.toFixed(3)} s · Trap ${trap(p.trap ?? 0)}</p><p>${rival.name}: ${rival.finished ? formatTime(rival.finishTime) + ' · ' + trap(rival.trap ?? 0) : '—'}</p>`;
      if (!s.tree.foul) g.recordTime = et;
    } else if (g.ev.mode === 'drift') {
      const score = Math.round(s.drift.score + s.drift.combo);
      title = `${score.toLocaleString()} points`;
      prize = Math.round(score / 20 / 50) * 50;
      body = `<p>Best combo ${Math.round(s.drift.best).toLocaleString()}</p>`;
      g.recordTime = -score;
    } else {
      const t = g.ev.mode === 'trial' ? p.bestLap : p.finishTime;
      title = formatTime(t);
      body = g.ev.mode === 'trial' ? `<p>Laps: ${p.lapTimes.map(formatTime).join(', ')}</p>` : s.cones.length ? `<p>${s.coneHits} cones (+${s.coneHits * 2} s)</p>` : '';
      g.recordTime = t;
      prize = 800;
    }
    if (g.recordTime != null && isFinite(g.recordTime)) {
      const best = this.store.record(g.ghostKey, g.recordTime);
      if (best) body += `<p><b>New personal best!</b></p>`;
    }
    if (g.ev.mode === 'trial' && g.bestTrace) {
      this.store.data.ghosts[g.ghostKey] = g.bestTrace;
    }
    d.stats.races++;
    if (!d.settings.sandbox) d.money += prize;
    d.stats.earned += prize;
    this.store.save();
    this.updateMoney();
    this.sound.silence();
    const m = this.modal(`<h1>${title}</h1>${body}${prize ? `<p style="color:var(--green)">+${money(prize)}</p>` : ''}<div class="actions"><button class="primary" data-a="again">Race again</button><button data-a="menu">Back to menu</button></div>`);
    m.querySelector('[data-a=again]').onclick = () => this.startRace(g.ev, g.venue);
    m.querySelector('[data-a=menu]').onclick = () => this.go('race');
  }

  tick(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    const g = this.game;
    if (g) this.raceFrame(dt);
    else if (this.showroomOn) this.view.showroomFrame(dt);
    this.input.endFrame();
    requestAnimationFrame((tt) => this.tick(tt));
  }

  raceFrame(dt) {
    const g = this.game;
    const inp = this.input;
    if (inp.hit('pause')) this.pause();
    if (g.paused || g.done) {
      this.view.frame(0, g.session);
      return;
    }
    const s = g.session;
    const p = s.player;
    if (inp.hit('camera')) this.view.cycleCamera();
    if (inp.hit('telemetry')) {
      this.store.data.settings.telemetry = !this.store.data.settings.telemetry;
      this.store.save();
      this.hud.setTelemetry(this.store.data.settings.telemetry);
    }
    if (inp.hit('reset') && s.mode !== 'derby') s.resetEntrant(p);
    if (inp.hit('shiftUp')) {
      p.vehicle.assists.autoShift = false;
      p.vehicle.shift(1);
    }
    if (inp.hit('shiftDown')) {
      p.vehicle.assists.autoShift = false;
      p.vehicle.shift(-1);
    }
    document.body.classList.toggle('manual', !p.vehicle.assists.autoShift);
    const control = inp.read(dt);
    s.update(dt, control);
    // ghost recording (time trial): one sample every 0.1 s, per lap
    if (s.mode === 'trial') this.ghostFrame(dt);
    for (const ev of s.events) {
      this.sound.event(ev, s);
      if (ev.type === 'lap' && s.mode !== 'drift') this.toast(formatTime(ev.time), `Lap ${ev.lap}`);
      if (ev.type === 'driftBank') this.toast(`+${ev.points.toLocaleString()}`, '', 900);
      if (ev.type === 'driftLost') this.toast('Combo lost', '', 900);
      if (ev.type === 'cone') this.toast('Cone!', '+2 s', 700);
      if (ev.type === 'wrecked' && !ev.player) this.toast('Wrecked', ev.name, 900);
    }
    s.events.length = 0;
    this.view.frame(dt, s);
    if (this.touchMode) this.view.adaptScale(dt);
    this.sound.update(dt, s, this.view.camera);
    this.hud.update(s, g.ghostDelta);
    if (s.state === 'finished' && !g.done) {
      g.finishDelay = (g.finishDelay ?? 0) + dt;
      if (g.finishDelay > 1.2) this.finishRace();
    }
    // drag: the race is over when both finish or after a while
    if (s.mode === 'drag' && !g.done && s.time > 0 && (s.tree.foul || (p.finished && s.state !== 'finished'))) {
      s.state = 'finished';
    }
  }

  ghostFrame(dt) {
    const g = this.game;
    const s = g.session;
    const p = s.player;
    const v = p.vehicle;
    const lapT = s.time - p.lapStart;
    if (p.lap !== g.traceLap) {
      // a lap ended: keep the trace if it was the best
      if (g.traceLap >= 0 && p.lapTimes.length && p.lapTimes[p.lapTimes.length - 1] === p.bestLap) {
        const saved = this.store.data.records[g.ghostKey];
        if (saved == null || p.bestLap <= saved) g.bestTrace = { t: p.bestLap, s: g.trace };
      }
      g.trace = [];
      g.traceT = 0;
      g.traceLap = p.lap;
    }
    if (s.time > 0 && p.lap >= 0) {
      g.traceT += dt;
      if (g.traceT >= 0.1) {
        g.traceT = 0;
        g.trace.push([+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2), +v.yaw.toFixed(3)]);
      }
    }
    const ghost = g.bestTrace ?? g.ghost;
    if (ghost && p.lap >= 0 && s.time > 0) {
      const k = Math.floor(lapT / 0.1);
      const smp = ghost.s[Math.min(ghost.s.length - 1, k)];
      this.view.updateGhost(k < ghost.s.length ? smp : null);
      if (!this.view.ghost) this.view.setGhost(v.spec);
    }
  }
}

function confirmInline(app, msg) {
  return window.confirm(msg);
}

new App().init();

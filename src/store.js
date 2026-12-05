// Saved progress in localStorage: money, garage, records and settings.
import { stockParts } from './data/parts.js';
import { defaultTune } from './sim/spec.js';
import { carById, RETIRED } from './data/cars.js';
import { normalizePaint } from './data/paint.js';

const KEY = 'redline.v2';

export function newProfile() {
  return {
    money: 40000,
    garage: [],
    selected: null,
    records: {},
    ghosts: {},
    settings: { graphics: null, units: 'mph', volume: 0.8, muted: false, autoShift: true, abs: true, tcs: true, stability: true, sandbox: false, steering: 'drag', telemetry: false },
    race: { event: 'circuit', venue: {}, laps: {}, opponents: {}, difficulty: 'medium', dragDistance: 402.3 },
    stats: { races: 0, wins: 0, earned: 0 },
  };
}

export class Store {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const base = newProfile();
        const data = { ...base, ...d, settings: { ...base.settings, ...d.settings }, race: { ...base.race, ...d.race }, stats: { ...base.stats, ...d.stats } };
        // cars that left the roster: refund what they cost and drop them
        const gone = (data.garage ?? []).filter((e) => !carById(e.carId));
        if (gone.length) {
          for (const e of gone) data.money += RETIRED[e.carId] ?? 20000;
          data.garage = data.garage.filter((e) => carById(e.carId));
          if (!data.garage.some((e) => e.uid === data.selected)) data.selected = data.garage[0]?.uid ?? null;
          data.refunded = gone.length;
        }
        // older saves only had a colour: give each car a full paint job
        for (const e of data.garage ?? []) {
          e.paint = normalizePaint(e.paint ?? e.color, carById(e.carId).color);
          e.color = e.paint.color;
        }
        return data;
      }
    } catch (e) {
      console.warn('Could not read save', e);
    }
    return newProfile();
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      // ghosts are the big part; drop them if storage is full
      this.data.ghosts = {};
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e2) {
        console.warn('Could not save', e2);
      }
    }
  }

  reset() {
    this.data = newProfile();
    this.save();
  }

  get car() {
    return this.data.garage.find((c) => c.uid === this.data.selected) ?? this.data.garage[0] ?? null;
  }

  canAfford(price) {
    return this.data.settings.sandbox || this.data.money >= price;
  }

  spend(price) {
    if (!this.data.settings.sandbox) this.data.money -= price;
  }

  buy(car, color) {
    if (!this.canAfford(car.price)) return null;
    this.spend(car.price);
    const entry = { uid: `${car.id}-${Date.now().toString(36)}`, carId: car.id, parts: stockParts(), tune: defaultTune(), color: color ?? car.color, paint: normalizePaint(color ?? car.color), bought: Date.now() };
    this.data.garage.push(entry);
    this.data.selected = entry.uid;
    this.save();
    return entry;
  }

  sell(uid, value) {
    const i = this.data.garage.findIndex((c) => c.uid === uid);
    if (i < 0) return;
    this.data.garage.splice(i, 1);
    this.data.money += value;
    if (this.data.selected === uid) this.data.selected = this.data.garage[0]?.uid ?? null;
    this.save();
  }

  record(key, time) {
    const best = this.data.records[key];
    if (best == null || time < best) {
      this.data.records[key] = time;
      this.save();
      return true;
    }
    return false;
  }
}

// Thin wrapper kept for the rest of the renderer: cars are built in carModel.js from the
// per-car designs in src/data/carDesigns.js.
import { buildCar, updateCar as pose } from './carModel.js';

export function createCar(spec, color = '#c22', quality = 'high') {
  return buildCar(spec.car, color, quality);
}

export function updateCar(group, v) {
  pose(group, v);
  const ud = group.userData;
  if (v.damage > 0.5 && ud.paint && !ud.dentShown) {
    ud.paint.roughness = 0.6;
    ud.dentShown = true;
  }
}

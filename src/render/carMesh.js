// Cars use a detailed glTF model when one is available and loaded (gltfCar.js), otherwise the
// procedural model built from the per-car designs (carModel.js).
import { buildCar, updateCar as pose } from './carModel.js';
import { instantiate, modelReady } from './gltfCar.js';

export function createCar(spec, color = '#c22', quality = 'high') {
  if (modelReady(spec.car.id)) return instantiate(spec.car, color);
  return buildCar(spec.car, color, quality);
}

export function updateCar(group, v) {
  pose(group, v);
  const ud = group.userData;
  if (ud.tailMats) for (const t of ud.tailMats) t.emissiveIntensity = v.brake > 0.05 ? 2.4 : 0.3;
  if (v.damage > 0.5 && ud.paint && !ud.dentShown) {
    ud.paint.roughness = 0.6;
    ud.dentShown = true;
  }
}

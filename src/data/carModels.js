// Detailed 3D models for cars that have one. Files live in public/models (glb, meshopt
// compressed, prepared by tools/prep-model.mjs). Cars without an entry use the procedural
// model from carModel.js.
//   yaw:    rotation (radians) that turns the model to face +z
//   paint:  regex for the body paint material names (else the largest coloured material)
//   lights: regex for brake light material names
//   credit: shown in the README and the credits screen (CC BY needs attribution)
export const MODELS = {};

export const modelFor = (id) => MODELS[id] ?? null;

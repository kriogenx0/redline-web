// Stock chassis setup for each car: suspension layout and factory alignment.
// Layouts are from manufacturer descriptions; ride frequencies, roll-stiffness balance and
// alignment are typical figures for that kind of car, not measured values.
//
//   f / r: suspension layout per axle
//     strut      MacPherson strut: little camber recovery in roll
//     wishbone   double wishbone: good camber recovery
//     multilink  multi-link: good camber recovery
//     liveaxle   solid rear axle: wheels stay square to the road, high roll centre, camber fixed
//   hz: [front, rear] stock ride frequency (Hz); higher = stiffer springs
//   arbF: share of the anti-roll bar stiffness at the front (more = more understeer)
//   arb: total anti-roll bar stiffness relative to the springs' own roll stiffness
//   camber: [front, rear] static camber, degrees (negative = top of the tire leans in)
//   toe: [front, rear] static toe, degrees (positive = toe-in)
//   lift: [front, rear] stock aero lift coefficient (negative = downforce), times frontal area
//   travel: bump travel from static ride height to the bump stop (m)

const LAYOUT = {
  strut: { camberGain: 0.25, rc: 0.07, antiDive: 0.15, antiSquat: 0.1 },
  wishbone: { camberGain: 0.6, rc: 0.05, antiDive: 0.25, antiSquat: 0.2 },
  multilink: { camberGain: 0.5, rc: 0.1, antiDive: 0.2, antiSquat: 0.25 },
  liveaxle: { camberGain: 1, rc: 0.3, antiDive: 0.1, antiSquat: 0.35 },
};

const BASE = { hz: [1.6, 1.75], arbF: 0.6, arb: 0.5, camber: [-0.8, -1.2], toe: [0, 0.15], lift: [0.04, 0.06], travel: 0.085 };

const CHASSIS = {
  'ae86-trueno-1986': { f: 'strut', r: 'liveaxle', hz: [1.4, 1.5], arbF: 0.7, camber: [-0.5, 0], toe: [0, 0], lift: [0.08, 0.1], travel: 0.09 },
  'mx5-nd-2022': { f: 'wishbone', r: 'multilink', hz: [1.5, 1.65], arbF: 0.65, camber: [-0.8, -1.5], lift: [0.05, 0.08] },
  's2000-ap2-2006': { f: 'wishbone', r: 'wishbone', hz: [1.9, 2.1], arbF: 0.6, camber: [-1.0, -1.7], toe: [0, 0.2] },
  'silvia-s15-2000': { f: 'strut', r: 'multilink', hz: [1.7, 1.85], arbF: 0.62, camber: [-0.9, -1.0] },
  'civic-type-r-fk8-2019': { f: 'strut', r: 'multilink', hz: [1.9, 2.0], arbF: 0.45, camber: [-1.2, -1.5], toe: [0, 0.1], lift: [-0.02, -0.05] },
  'wrx-sti-gd-2004': { f: 'strut', r: 'strut', hz: [1.65, 1.75], arbF: 0.58, camber: [-0.8, -1.2], toe: [0, 0.1], travel: 0.1 },
  'lancer-evo-ix-2006': { f: 'strut', r: 'multilink', hz: [1.7, 1.8], arbF: 0.55, camber: [-1.0, -1.3], travel: 0.095 },
  'rx7-fd-1993': { f: 'wishbone', r: 'wishbone', hz: [1.8, 1.95], arbF: 0.62, camber: [-1.0, -1.5] },
  'supra-mk4-1994': { f: 'wishbone', r: 'wishbone', hz: [1.65, 1.8], arbF: 0.62, camber: [-0.9, -1.4] },
  'gr-supra-2021': { f: 'strut', r: 'multilink', hz: [1.9, 2.05], arbF: 0.6, camber: [-1.2, -1.8], lift: [0, 0.02] },
  'skyline-r34-1999': { f: 'multilink', r: 'multilink', hz: [1.8, 1.9], arbF: 0.6, camber: [-1.0, -1.5], lift: [-0.02, 0] },
  'gtr-r35-2017': { f: 'wishbone', r: 'multilink', hz: [2.0, 2.1], arbF: 0.58, camber: [-1.5, -1.6], lift: [-0.04, -0.06] },
  'mustang-gt-2017': { f: 'strut', r: 'multilink', hz: [1.6, 1.75], arbF: 0.68, camber: [-0.9, -1.0] },
  'challenger-srt-2015': { f: 'wishbone', r: 'multilink', hz: [1.45, 1.6], arbF: 0.7, camber: [-0.7, -0.8], travel: 0.095 },
  'm3-e46-2003': { f: 'strut', r: 'multilink', hz: [1.75, 1.95], arbF: 0.62, camber: [-1.3, -1.8], toe: [0, 0.2] },
  'corvette-c7-2014': { f: 'wishbone', r: 'wishbone', hz: [1.85, 2.0], arbF: 0.6, camber: [-1.0, -1.2], lift: [0, -0.04] },
  'porsche-911-gt3-2018': { f: 'strut', r: 'multilink', hz: [2.3, 2.5], arbF: 0.55, camber: [-1.8, -1.8], toe: [0.05, 0.25], lift: [-0.08, -0.14], travel: 0.07 },
};

export function chassisFor(car) {
  const c = { ...BASE, f: 'strut', r: 'multilink', ...(CHASSIS[car.id] ?? {}) };
  return { ...c, front: LAYOUT[c.f], rear: LAYOUT[c.r] };
}

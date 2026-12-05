// Monochrome line icons for the garage: one per upgrade category and one per garage tab.
// 24x24, drawn with currentColor strokes so they take the text colour of their button.
const P = {
  // engine block with a manifold and a fan
  engine: '<path d="M4 9h3l2-2h5l2 2h2v3h2v-2h1v6h-1v-2h-2v3h-3l-2 2H9l-2-2H4z"/><path d="M2 12h2M9 7V5h4"/>',
  // muffler with twin tips and exhaust puffs
  exhaust: '<path d="M2 12.5h3"/><rect x="5" y="9" width="10" height="7" rx="3.5"/><path d="M15 11h3.5M15 14h3.5"/><path d="M20.5 9.5c.8.6.8 1.4 0 2M20.5 13c.8.6.8 1.4 0 2"/>',
  // turbo snail: housing spiral with outlet and inlet
  turbo: '<path d="M12 12a2 2 0 1 1 2-2"/><path d="M14 10a4 4 0 1 1-4-4"/><path d="M10 6a6 6 0 1 1-6 6V4h6"/><path d="M18 12h4"/>',
  // ECU chip with pins
  ecu: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3"/>',
  // nitrous bottle with valve
  nitrous: '<rect x="8" y="7" width="8" height="15" rx="3"/><path d="M10 7V5h4v2M12 5V2M10 2h5"/><path d="M8 12h8"/>',
  // kettlebell with a minus: weight reduction
  weight: '<path d="M9 9V7a3 3 0 0 1 6 0v2"/><path d="M7 11a5 5 0 0 0-1 3 6 6 0 0 0 12 0 5 5 0 0 0-1-3l-2-2H9z"/><path d="M10 15h4"/>',
  // coil spring between two mounts
  suspension: '<path d="M7 3h10M7 21h10"/><path d="M12 3v2l5 1.5-10 2.5 10 2.5-10 2.5 10 2.5-5 1.5v2"/>',
  // tire with tread blocks
  tires: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  // H-pattern gear shift
  transmission: '<circle cx="5" cy="5" r="1.6"/><circle cx="12" cy="5" r="1.6"/><circle cx="19" cy="5" r="1.6"/><circle cx="5" cy="19" r="1.6"/><circle cx="12" cy="19" r="1.6"/><path d="M5 6.6v10.8M12 6.6v10.8M19 6.6V12H5"/>',
  // differential: two meshing gears
  diff: '<circle cx="9" cy="10" r="4.6"/><circle cx="9" cy="10" r="1.61"/><path d="M13.60 10.00L15.20 10.00M12.25 13.25L13.38 14.38M9.00 14.60L9.00 16.20M5.75 13.25L4.62 14.38M4.40 10.00L2.80 10.00M5.75 6.75L4.62 5.62M9.00 5.40L9.00 3.80M12.25 6.75L13.38 5.62"/><circle cx="17.5" cy="17" r="2.8"/><circle cx="17.5" cy="17" r="0.98"/><path d="M19.96 18.34L21.19 19.01M17.57 19.80L17.60 21.20M15.11 18.46L13.91 19.19M15.04 15.66L13.81 14.99M17.43 14.20L17.40 12.80M19.89 15.54L21.09 14.81"/>',
  // drivetrain: front and rear axles joined by a propshaft, seen from above
  drivetrain: '<rect x="2" y="3" width="3" height="5" rx="1"/><rect x="19" y="3" width="3" height="5" rx="1"/><rect x="2" y="16" width="3" height="5" rx="1"/><rect x="19" y="16" width="3" height="5" rx="1"/><path d="M5 5.5h14M5 18.5h14M12 5.5v13"/><circle cx="12" cy="18.5" r="2"/>',
  // brake disc with drilled holes and a caliper
  brakes: '<circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="2.5"/><circle cx="11" cy="8" r=".6"/><circle cx="6" cy="13" r=".6"/><circle cx="11" cy="18" r=".6"/><path d="M15 3.5a10 10 0 0 1 6 6l-3 1.5a7 7 0 0 0-4.5-4.5z"/>',
  // rear wing on two uprights
  aero: '<path d="M2 7c4-2 16-2 20 0l-1 3c-5-1.5-13-1.5-18 0z"/><path d="M7 10v6M17 10v6M4 16h16"/>',
  // garage tabs
  upgrades: '<path d="M14.5 4.5a4 4 0 0 0-5 5L3 16a2 2 0 0 0 3 3l6.5-6.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  tuning: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  paint: '<rect x="7" y="9" width="9" height="12" rx="2"/><path d="M9 9V6h5v3M11.5 6V4h3"/><path d="M18 4h.01M20 6h.01M20 3h.01M18 7h.01"/>',
  wheels: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.5"/><path d="M12 10.5V5.5M13.4 12.5l4.8 1.6M10.6 12.5l-4.8 1.6M12.9 13.2l3 4.1M11.1 13.2l-3 4.1"/>',
};

export const icon = (name, cls = 'ico') =>
  P[name] ? `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>` : '';

export const ICON_NAMES = Object.keys(P);

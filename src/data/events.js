// Race types and which venues they use.
export const EVENTS = [
  { id: 'circuit', name: 'Circuit race', venues: ['road', 'street'], mode: 'race', laps: 3, opponents: 7, blurb: 'Wheel to wheel on real road and street circuits.' },
  { id: 'oval', name: 'Oval race', venues: ['oval'], mode: 'race', laps: 8, opponents: 11, blurb: 'Banked US speedways and short tracks.' },
  { id: 'drag', name: 'Drag race', venues: ['drag'], mode: 'drag', laps: 1, opponents: 1, blurb: 'Quarter mile, one on one. Watch the tree.' },
  { id: 'drift', name: 'Drift', venues: ['drift', 'road', 'street'], mode: 'drift', laps: 2, opponents: 0, blurb: 'Angle and speed score points. Spin and you lose the combo.' },
  { id: 'rally', name: 'Rally stage', venues: ['stage'], mode: 'stage', laps: 1, opponents: 0, blurb: 'Point to point against the clock, with pace notes.' },
  { id: 'rallycross', name: 'Rallycross', venues: ['rallycross'], mode: 'race', laps: 4, opponents: 5, blurb: 'Short loops mixing tarmac and gravel.' },
  { id: 'offroad', name: 'Off-road race', venues: ['offroad'], mode: 'race', laps: 3, opponents: 5, blurb: 'Dirt, mud and sand over rolling hills.' },
  { id: 'dirt-oval', name: 'Dirt oval', venues: ['dirt-oval'], mode: 'race', laps: 10, opponents: 9, blurb: 'Throw it sideways into the corner.' },
  { id: 'figure8', name: 'Figure eight', venues: ['figure8'], mode: 'race', laps: 6, opponents: 7, blurb: 'The crossover is where it gets interesting.' },
  { id: 'derby', name: 'Demolition derby', venues: ['arena'], mode: 'derby', laps: 0, opponents: 9, blurb: 'Last car running wins. Ram them before they ram you.' },
  { id: 'autocross', name: 'Autocross', venues: ['autocross'], mode: 'stage', laps: 1, opponents: 0, blurb: 'Cone course in a parking lot. Two seconds per cone.' },
  { id: 'hillclimb', name: 'Hill climb', venues: ['hillclimb'], mode: 'stage', laps: 1, opponents: 0, blurb: 'One run up the mountain.' },
  { id: 'trial', name: 'Time trial', venues: ['road', 'street', 'oval'], mode: 'trial', laps: 5, opponents: 0, blurb: 'Set your best lap. Your best lap shows as a ghost.' },
  { id: 'free', name: 'Free practice', venues: ['road', 'street', 'oval', 'dirt-oval', 'stage', 'rallycross', 'offroad', 'figure8', 'drift', 'autocross', 'hillclimb', 'drag', 'arena'], mode: 'free', laps: 0, opponents: 0, blurb: 'Any venue, no clock, no rivals.' },
];

export const eventById = (id) => EVENTS.find((e) => e.id === id);

export const DIFFICULTY = {
  easy: { label: 'Easy', pace: 0.86, prize: 0.7 },
  medium: { label: 'Medium', pace: 0.93, prize: 1 },
  hard: { label: 'Hard', pace: 0.99, prize: 1.4 },
};

// Prize money by finishing position.
export function prizeFor(place, field, difficulty = 'medium') {
  const base = [6000, 3500, 2200, 1500, 1000, 700, 500, 400];
  const v = base[place - 1] ?? 300;
  return Math.round((v * (DIFFICULTY[difficulty]?.prize ?? 1) * Math.max(0.5, field / 8)) / 50) * 50;
}

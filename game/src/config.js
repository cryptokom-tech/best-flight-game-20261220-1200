// Cakrawala — Archipelago Air Mail. One place for every number the game tunes
// by: the playfield, the world, the aeroplane, the rings, the cargo clock and
// the golden-hour palette. The renderer draws a fixed 1280x720 logical frame
// and scales it to the window, so nothing here depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The simulation advances in fixed steps of 1/60 s, however fast or slow the
// display runs, so the flight model is the same on every machine.
export const STEP = 1 / 60;

// Distances are metres. Sea level is y = 0; the charted islands span ~6 km.
export const WORLD = {
  size: 6400,
  seaLevel: 0,
  homeStripAlt: 8, // runway height, metres above sea level
  lightStripAlt: 10,
};

// "Si Kancil Air" — a small high-wing courier plane, the mouse-deer of the sky.
export const PLANE = {
  // Speeds, m/s. Full throttle in level flight tops out near 43 m/s, where
  // thrust meets drag, so a cruise target above ~40 only pins the throttle
  // at 1.0 and burns the tank for nothing.
  stallClean: 24,
  stallFlaps: 19,
  cruise: 55,
  max: 78,
  rotation: 26,
  // Stick authority: how fast bank and pitch targets move, rad/s.
  bankRate: 1.5,
  pitchRate: 0.9,
  maxBank: 0.95,
  maxPitchUp: 0.42,
  maxPitchDown: -0.38,
  // Thrust and drag. A full tank flown at full throttle burns ~0.63/s, so it
  // lasts ~350 s — a sortie plus a go-around or two, with the 240 s cargo
  // clock still the binding limit. Dawdle and you can still run dry: the
  // tank is a budget, not a decoration.
  thrust: 26,
  drag: 0.011,
  fuelMax: 220,
  burnPerSec: 0.5,
  // Touchdown quality, by vertical speed at the wheels (m/s).
  smoothVs: -1.6,
  firmVs: -3.2,
};

export const RING = { radius: 20, score: 100 };
export const CARGO = { score: 200, timeLimit: 240 };

// Golden hour: amber sun, teal sea, green islands.
export const PALETTE = {
  // Sky gradient stops per time of day: [top, mid, horizon].
  skyMorning: ['#2f6fb4', '#7fb2dd', '#cfe6f2'],
  skyMidday: ['#1e63a8', '#5ea3d8', '#bfe0f0'],
  skyDusk: ['#2c2a55', '#c65f3c', '#f7b267'],
  sunMorning: '#fff3c4',
  sunDusk: '#ff9a3c',
  seaDeep: '#0d5e75',
  seaShallow: '#2fa8a0',
  seaGlint: '#ffd98a',
  sand: '#e8d29a',
  grass: '#5da24a',
  forest: '#2f6b34',
  rock: '#8a7f72',
  runway: '#3a3f46',
  runwayLine: '#f5f0dc',
  ring: '#ffb02e',
  ringGlow: 'rgba(255,176,46,0.35)',
  hud: '#e8f4ff',
  hudDim: '#9fc3dd',
  hudAmber: '#ffb02e',
  hudRed: '#ff5a4e',
  panel: '#1c2126',
  panelLit: '#2a3138',
  text: '#f2f6f8',
  muted: '#9fb2bf',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** localStorage key for the best score (this browser only). */
export const BEST_KEY = 'cakrawala.best';

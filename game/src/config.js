// Every tuning number, colour and mission definition in one place, so the
// rest of the game reads like a flight manual instead of a magic-number hunt.
// Units: metres, seconds, knots for display (1 m/s = 1.944 kt), degrees.
export const STEP = 1 / 60;
export const WORLD = {
  size: 2600, // island is a square this wide, centred on 0,0
  seaLevel: 0,
  maxHeight: 420, // volcano summit
};

// The plane: a high-wing STOL bush plane, registration PK-BSR.
export const PLANE = {
  cruiseSpeed: 62, // m/s at full throttle, level
  maxSpeed: 78,
  stallSpeed: 24, // m/s; below this the wing stops flying
  minFlySpeed: 20,
  climbRate: 9, // m/s at full throttle, best climb
  throttleAccel: 14, // m/s^2 at full throttle
  drag: 0.055, // quadratic drag coefficient
  rollRate: 1.9, // rad/s at full stick
  pitchRate: 1.1,
  turnAuthority: 1.0,
  gearHeight: 1.6, // wheels below the origin
  fuelCapacity: 100,
  fuelBurn: 0.30, // units/s at full throttle (idle 0.08): a full tank lasts ~6 min
  fuelBurnIdle: 0.08,
  startFuel: 100,
};

export const RUNWAY = {
  // Coastal flat on the south-east shore, heading 140 degrees.
  centre: { x: 620, z: 780 },
  headingDeg: 140,
  length: 320,
  width: 26,
  elevation: 6,
};

export const LIGHTING = {
  dawn: {
    sun: { elevation: 14, azimuth: 95, color: 0xffd9a0, intensity: 2.4 },
    sky: { top: 0x7fb2e8, mid: 0xf6c98a, low: 0xf2a35e, fog: 0xe8b083 },
    hemi: { sky: 0xbfd8ff, ground: 0x8a7a5a, intensity: 0.75 },
    fogNear: 500, fogFar: 2600,
    label: 'DAWN',
  },
  noon: {
    sun: { elevation: 62, azimuth: 210, color: 0xfff3d6, intensity: 2.8 },
    sky: { top: 0x2f7fd0, mid: 0x7ec0ee, low: 0xcfe8f7, fog: 0xbfdcf0 },
    hemi: { sky: 0xcfe8ff, ground: 0x7a8a5a, intensity: 0.95 },
    fogNear: 700, fogFar: 3200,
    label: 'NOON',
  },
  dusk: {
    sun: { elevation: 9, azimuth: 268, color: 0xff9a4d, intensity: 2.2 },
    sky: { top: 0x3a4a7d, mid: 0xd97b4f, low: 0xf2a35e, fog: 0xd98a5f },
    hemi: { sky: 0x8a90c0, ground: 0x5a4a3a, intensity: 0.6 },
    fogNear: 420, fogFar: 2200,
    label: 'DUSK',
  },
};

// One mission = one time of day, one wind, one list of gates to fly.
// Ring = gold torus to thread. Gate = green frame to pass above a village.
// Drop = a point to drop the supply crate over (mission 3).
export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'RING RUN',
    timeOfDay: 'dawn',
    brief: 'Thread all 8 gold rings around the Bromo caldera, then bring her home to the coastal strip.',
    wind: { x: 1.5, z: 0.5, gust: 1.0 },
    start: { x: 980, z: 1209, headingDeg: 320, altitude: 60 }, // on the runway 14 extended centreline, flying in over the strip
    rings: [
      { x: 380, z: 620, y: 170, r: 16 },
      { x: 120, z: 380, y: 210, r: 16 },
      { x: -300, z: 260, y: 300, r: 16 },
      { x: -480, z: -160, y: 320, r: 16 },
      { x: -220, z: -560, y: 300, r: 16 },
      { x: 180, z: -420, y: 240, r: 16 },
      { x: 380, z: -180, y: 190, r: 16 },
      { x: 480, z: 220, y: 170, r: 16 },
    ],
    gates: [],
    drop: null,
    fuel: 160,
    parSeconds: 300,
  },
  {
    id: 'courier',
    name: 'VILLAGE COURIER',
    timeOfDay: 'noon',
    brief: 'Medicine for three mountain villages. Fly the green gate over each one, then land on the strip.',
    wind: { x: -1.0, z: 2.0, gust: 1.5 },
    start: { x: 980, z: 1209, headingDeg: 320, altitude: 60 },
    rings: [],
    gates: [
      { x: -420, z: 420, y: 170, r: 20, village: 'Kaliandra' },
      { x: -640, z: -320, y: 190, r: 20, village: 'Ranupani' },
      { x: 240, z: -560, y: 210, r: 20, village: 'Senduro' },
    ],
    drop: null,
    fuel: 100,
    parSeconds: 360,
  },
  {
    id: 'storm-rescue',
    name: 'STORM RESCUE',
    timeOfDay: 'dusk',
    brief: 'A storm is rolling in. Drop the supply crate over the lighthouse point, then land before the fuel runs out.',
    wind: { x: 4.0, z: -2.0, gust: 3.0 },
    start: { x: 980, z: 1209, headingDeg: 320, altitude: 60 },
    rings: [
      { x: 300, z: 500, y: 180, r: 16 },
      { x: 60, z: 320, y: 260, r: 16 },
    ],
    gates: [],
    drop: { x: -780, z: 620, y: 0, r: 26, name: 'Lighthouse Point' },
    fuel: 90,
    parSeconds: 330,
  },
];

export const SCORE = {
  ring: 250,
  gate: 300,
  drop: 400,
  landingBase: 300,
  landingCentreBonus: 200,
  timeBonusPerSecond: 2,
  damagePenalty: 5, // per damage point at landing
};

export const PALETTE = {
  grass: 0x5d8a3c,
  grassDry: 0x8a9a4a,
  forest: 0x2f6b2a,
  rock: 0x7a7568,
  ash: 0x4a4640,
  sand: 0xd8c08a,
  beach: 0xe8d8a0,
  sea: 0x2a6f8a,
  lake: 0x3f7f9a,
  lavaGlow: 0xff7a2a,
  ringGold: 0xffc93c,
  gateGreen: 0x37e08a,
  runway: 0x3a3f46,
  planeCream: 0xf2e8d5,
  planeRed: 0xc23a1e,
  planeDark: 0x2a2f36,
  hudText: '#e8f4ff',
  hudAmber: '#ffc93c',
  hudGreen: '#37e08a',
  hudRed: '#ff5a4d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const BEST_KEY = 'bromo-sky-run.best';

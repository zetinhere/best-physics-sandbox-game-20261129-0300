// Tumbleworks — a physics sandbox game. Configuration: world size, materials,
// part catalogue and challenge definitions. Every number here is tuned for a
// 1280x800 playfield with a verlet engine stepping at 60 Hz.
export const WORLD = {
  width: 1280,
  height: 800,
  groundY: 740,
  // The pit the bridge challenge must span: open water between these x values.
  gapStart: 860,
  gapEnd: 1010,
  gravity: 1500,
  moonGravity: 420,
  zeroGravity: 0,
  // Verlet substeps per frame and constraint relaxation passes per substep.
  substeps: 2,
  iterations: 10,
  damping: 0.999,
  // How many bodies the sandbox allows before the oldest debris is recycled.
  maxBodies: 220,
};

export const COLORS = {
  skyTop: '#1d3a5f',
  skyMid: '#4a7ba6',
  skyLow: '#e8a56b',
  sun: '#ffd98a',
  hillFar: '#3d5a4c',
  hillNear: '#2c463a',
  grass: '#5da24a',
  dirt: '#7a5230',
  dirtDark: '#5d3c22',
  water: '#2e6f8e',
  wood: '#b07a3f',
  woodDark: '#8a5a28',
  woodLight: '#d29a5b',
  metal: '#9aa7b4',
  metalDark: '#5f6d7a',
  rubber: '#c94f43',
  rubberDark: '#8f3226',
  rope: '#a08050',
  spring: '#e8e8e8',
  bomb: '#22242a',
  star: '#ffd94a',
  target: '#d23b2e',
  targetDark: '#8f241a',
  ghost: 'rgba(255,255,255,0.55)',
  uiPanel: 'rgba(16,24,38,0.82)',
  uiPanelBorder: 'rgba(255,255,255,0.16)',
  uiText: '#f2f5f9',
  uiMuted: '#aab6c6',
  accent: '#ffb347',
};

// The build toolbar, in order. `kind` is the part factory name, `label` the
// toolbar caption, `cost` the sandbox points a part spends (free play refills).
export const PARTS = [
  { kind: 'crate', label: 'Crate', cost: 10, hint: 'Sturdy wooden box. Stack it high.' },
  { kind: 'plank', label: 'Plank', cost: 8, hint: 'Long beam. Bridge gaps, brace towers.' },
  { kind: 'ball', label: 'Ball', cost: 6, hint: 'Bouncy rubber ball. Rolls and bounces.' },
  { kind: 'steel', label: 'Steel ball', cost: 12, hint: 'Heavy. Crushes wood, holds towers down.' },
  { kind: 'wheel', label: 'Wheel', cost: 9, hint: 'Rolls freely. Build a vehicle, then push it.' },
  { kind: 'rope', label: 'Rope', cost: 5, hint: 'Drag between two points to tie them together.' },
  { kind: 'spring', label: 'Spring', cost: 7, hint: 'Elastic link. Bouncy bridges, slingshots.' },
  { kind: 'wrecker', label: 'Wrecker', cost: 15, hint: 'Wrecking ball on a chain. Swing and smash.' },
  { kind: 'bomb', label: 'Bomb', cost: 14, hint: 'Click it to detonate. Satisfying.' },
  { kind: 'anchor', label: 'Anchor', cost: 4, hint: 'A fixed pin in the sky. Hang ropes from it.' },
];

export const CHALLENGES = [
  {
    id: 'tower',
    name: 'Tower to the Stars',
    short: 'Tower',
    goal: 'Build a tower that touches the golden star.',
    star: { x: 330, y: 150, r: 42 },
    tip: 'Crates stack best. Brace with planks and pin the base. Watch the stress colours!',
  },
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    short: 'Bridge',
    goal: 'Span the water gap, then roll the test ball across.',
    tip: 'Planks are light and long. Tie them with rope and pin the ends to the cliffs.',
  },
  {
    id: 'topple',
    name: 'Knock It Down',
    short: 'Topple',
    goal: 'Knock every red block off the stone platform.',
    tip: 'Bombs and the wrecker do the work. A steel ball dropped from high up helps too.',
  },
];

// Points the sandbox awards for construction milestones.
export const SCORE = {
  placePart: 5,
  firstCollapse: 40,
  breakJoint: 2,
  bombPop: 25,
  challengeWin: 500,
};

// Part factories: every buildable piece of Tumbleworks, built from the
// engine's points and links. A body is the unit the player grabs, deletes and
// scores with; its points and links are what the solver moves.
//
// Sizes are in pixels. Masses are in kilograms; the engine splits a body's
// weight across its points.

import { Constraint, Particle } from './physics.js';

let nextBodyId = 1;

function makeBody(kind, particles, constraints, extra = {}) {
  const body = {
    id: nextBodyId,
    kind,
    particles,
    constraints,
    age: 0,
    // Render and gameplay extras live here per kind.
    ...extra,
  };
  for (const p of particles) p.body = body;
  return body;
}

function corner(x, y, mass, radius = 0.05) {
  return new Particle(x, y, { mass, radius, restitution: 0.05, friction: 0.4 });
}

/** A wooden crate: four corners, four edges and two diagonals. */
export function makeCrate(cx, cy, size = 56, angle = 0) {
  const h = size / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const at = (lx, ly) => {
    const x = cx + lx * cos - ly * sin;
    const y = cy + lx * sin + ly * cos;
    return corner(x, y, 2.2, 0.05);
  };
  const tl = at(-h, -h);
  const tr = at(h, -h);
  const br = at(h, h);
  const bl = at(-h, h);
  const edges = [
    [tl, tr],
    [tr, br],
    [br, bl],
    [bl, tl],
  ];
  const constraints = [];
  for (const [a, b] of edges) {
    // Edges are collision surfaces: other bodies rest on them.
    constraints.push(new Constraint(a, b, { stiffness: 1, breakStrain: 0.55, kind: 'wood', edge: true }));
  }
  // Diagonals keep the crate square; they snap first, so a crate hit hard
  // enough folds into a diamond instead of vanishing.
  constraints.push(new Constraint(tl, br, { stiffness: 1, breakStrain: 0.3, kind: 'wood' }));
  constraints.push(new Constraint(tr, bl, { stiffness: 1, breakStrain: 0.3, kind: 'wood' }));
  return makeBody('crate', [tl, tr, br, bl], constraints, { size, angle });
}

/** A long wooden plank: two ends, one stiff link, drawn thick. */
export function makePlank(cx, cy, length = 150, angle = 0) {
  const dx = (Math.cos(angle) * length) / 2;
  const dy = (Math.sin(angle) * length) / 2;
  const a = corner(cx - dx, cy - dy, 1.6, 0.05);
  const b = corner(cx + dx, cy + dy, 1.6, 0.05);
  const link = new Constraint(a, b, { stiffness: 1, breakStrain: 0.4, kind: 'wood', edge: true });
  return makeBody('plank', [a, b], [link], { length, angle });
}

/** A bouncy rubber ball. */
export function makeBall(cx, cy, radius = 22) {
  const p = new Particle(cx, cy, { mass: 1.4, radius, restitution: 0.72, friction: 0.15 });
  return makeBody('ball', [p], [], { radius });
}

/** A heavy steel ball: same shape, far more mass, little bounce. */
export function makeSteel(cx, cy, radius = 24) {
  const p = new Particle(cx, cy, { mass: 9, radius, restitution: 0.12, friction: 0.35 });
  return makeBody('steel', [p], [], { radius });
}

/** A wheel: a single rolling point with spokes drawn around it. */
export function makeWheel(cx, cy, radius = 30) {
  const p = new Particle(cx, cy, { mass: 2.2, radius, restitution: 0.25, friction: 0.08 });
  return makeBody('wheel', [p], [], { radius, spin: 0 });
}

/**
 * A rope between two points: a chain of small links. `a` and `b` are
 * particles (or null for a free end the player can grab); the rope hangs
 * between them with a little slack.
 */
export function makeRope(ax, ay, bx, by, links = 10) {
  const particles = [];
  const constraints = [];
  let prev = null;
  for (let i = 0; i <= links; i += 1) {
    const t = i / links;
    // A touch of sag so the rope never starts perfectly straight.
    const sag = Math.sin(t * Math.PI) * 14;
    const p = new Particle(ax + (bx - ax) * t, ay + (by - ay) * t + sag, {
      mass: 0.25,
      radius: 3,
      restitution: 0,
      friction: 0.1,
    });
    particles.push(p);
    if (prev) {
      constraints.push(
        new Constraint(prev, p, { stiffness: 1, breakStrain: 0.22, kind: 'rope' }),
      );
    }
    prev = p;
  }
  return makeBody('rope', particles, constraints, { links });
}

/** An elastic spring between two anchor points. */
export function makeSpring(ax, ay, bx, by) {
  const a = new Particle(ax, ay, { mass: 0.4, radius: 4, restitution: 0.1 });
  const b = new Particle(bx, by, { mass: 0.4, radius: 4, restitution: 0.1 });
  const rest = Math.hypot(bx - ax, by - ay) * 0.7;
  const link = new Constraint(a, b, {
    rest,
    stiffness: 0.35,
    breakStrain: 1.6,
    kind: 'spring',
  });
  return makeBody('spring', [a, b], [link], { rest });
}

/** A bomb: a heavy ball with a fuse. It sits still until clicked. */
export function makeBomb(cx, cy, radius = 20) {
  const p = new Particle(cx, cy, { mass: 3, radius, restitution: 0.2, friction: 0.4 });
  return makeBody('bomb', [p], [], { radius, fuse: -1, lit: false });
}

/** A wrecking ball: a pinned sky anchor, a chain, and a heavy ball. */
export function makeWrecker(cx, cy) {
  const anchor = new Particle(cx, cy - 170, { pinned: true, radius: 5 });
  const particles = [anchor];
  const constraints = [];
  let prev = anchor;
  const links = 7;
  for (let i = 1; i <= links; i += 1) {
    const p = new Particle(cx, cy - 170 + (170 * i) / links, { mass: 0.5, radius: 4 });
    particles.push(p);
    constraints.push(new Constraint(prev, p, { stiffness: 1, breakStrain: 0.3, kind: 'chain' }));
    prev = p;
  }
  const ball = new Particle(cx, cy + 26, { mass: 14, radius: 26, restitution: 0.2, friction: 0.3 });
  particles.push(ball);
  constraints.push(new Constraint(prev, ball, { stiffness: 1, breakStrain: 0.3, kind: 'chain' }));
  return makeBody('wrecker', particles, constraints, { radius: 26, anchor });
}

/** A fixed pin in the sky: an anchor point ropes and springs can hang from. */
export function makeAnchor(cx, cy) {
  const p = new Particle(cx, cy, { pinned: true, radius: 6 });
  return makeBody('anchor', [p], [], {});
}

/** The factory the toolbar and the world both call. */
export const FACTORIES = {
  crate: (x, y, angle) => makeCrate(x, y, 56, angle ?? 0),
  plank: (x, y, angle) => makePlank(x, y, 150, angle ?? 0),
  ball: (x, y) => makeBall(x, y, 22),
  steel: (x, y) => makeSteel(x, y, 24),
  wheel: (x, y) => makeWheel(x, y, 30),
  bomb: (x, y) => makeBomb(x, y, 20),
  wrecker: (x, y) => makeWrecker(x, y),
  anchor: (x, y) => makeAnchor(x, y),
};

/** Rough footprint (half-width, half-height) of a part, for ghost previews. */
export function footprint(kind) {
  switch (kind) {
    case 'crate':
      return { hw: 28, hh: 28 };
    case 'plank':
      return { hw: 75, hh: 8 };
    case 'ball':
      return { hw: 22, hh: 22 };
    case 'steel':
      return { hw: 24, hh: 24 };
    case 'wheel':
      return { hw: 30, hh: 30 };
    case 'bomb':
      return { hw: 20, hh: 20 };
    case 'wrecker':
      return { hw: 30, hh: 100 };
    case 'anchor':
      return { hw: 8, hh: 8 };
    default:
      return { hw: 24, hh: 24 };
  }
}

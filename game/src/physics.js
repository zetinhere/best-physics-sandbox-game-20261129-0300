// Tumbleworks physics: a small verlet engine written for this game. Bodies are
// built from point masses joined by distance constraints; a crate is four
// points with six links, a plank two points with one, a ball a single point
// with a radius. Nothing here is copied from a physics library: the solver,
// the collisions and the break rules are all our own.
//
// Coordinates are pixels, y grows downward. One step is a fixed 1/60 s.

export const STEP = 1 / 60;

let nextParticleId = 1;
let nextConstraintId = 1;

/** One point mass. `invMass` 0 means pinned in place. */
export class Particle {
  constructor(x, y, opts = {}) {
    this.id = nextParticleId;
    nextParticleId += 1;
    this.x = x;
    this.y = y;
    this.px = x - (opts.vx ?? 0) * STEP;
    this.py = y - (opts.vy ?? 0) * STEP;
    this.invMass = opts.pinned ? 0 : 1 / (opts.mass ?? 1);
    this.radius = opts.radius ?? 4;
    this.restitution = opts.restitution ?? 0.15;
    this.friction = opts.friction ?? 0.25;
    this.pinned = !!opts.pinned;
    // Which body this point belongs to (for rendering and grabbing).
    this.body = null;
    // Scratch values the solver writes each substep.
    this.strain = 0;
  }

  get vx() {
    return (this.x - this.px) / STEP;
  }

  get vy() {
    return (this.y - this.py) / STEP;
  }

  /** Kick the point by a velocity change, keeping the verlet state consistent. */
  addVelocity(dvx, dvy) {
    if (this.invMass === 0) return;
    this.px -= dvx * STEP;
    this.py -= dvy * STEP;
  }

  teleport(x, y) {
    const dx = x - this.x;
    const dy = y - this.y;
    this.x = x;
    this.y = y;
    this.px += dx;
    this.py += dy;
  }
}

/**
 * A distance link between two points. `stiffness` 1 is a rigid bar, lower
 * values are elastic. `breakStrain` (fraction of rest length, null = never)
 * snaps the link when stretched past it, which is how structures collapse.
 */
export class Constraint {
  constructor(a, b, opts = {}) {
    this.id = nextConstraintId;
    nextConstraintId += 1;
    this.a = a;
    this.b = b;
    this.rest = opts.rest ?? Math.hypot(b.x - a.x, b.y - a.y);
    this.stiffness = opts.stiffness ?? 1;
    this.breakStrain = opts.breakStrain ?? null;
    this.kind = opts.kind ?? 'bar';
    // An edge constraint is also a collision surface other bodies rest on.
    this.edge = !!opts.edge;
    this.broken = false;
    this.strain = 0;
  }

  solve() {
    if (this.broken) return false;
    const dx = this.b.x - this.a.x;
    const dy = this.b.y - this.a.y;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const diff = (dist - this.rest) / dist;
    this.strain = Math.abs(diff);
    if (this.breakStrain !== null && this.strain > this.breakStrain) {
      this.broken = true;
      return true;
    }
    const w = this.a.invMass + this.b.invMass;
    if (w === 0) return false;
    const k = diff * this.stiffness;
    const ax = (dx * k * this.a.invMass) / w;
    const ay = (dy * k * this.a.invMass) / w;
    const bx = (dx * k * this.b.invMass) / w;
    const by = (dy * k * this.b.invMass) / w;
    this.a.x += ax;
    this.a.y += ay;
    this.b.x -= bx;
    this.b.y -= by;
    return false;
  }
}

/** A static line segment the world collides with (ground, cliffs, platform). */
export class Segment {
  constructor(x1, y1, x2, y2, opts = {}) {
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
    this.friction = opts.friction ?? 0.3;
    this.restitution = opts.restitution ?? 0.1;
    this.kind = opts.kind ?? 'ground';
  }
}

/** Centre of a body (or the point itself when it belongs to none). */
function bodyCentre(body, fallback) {
  if (!body || body.particles.length === 0) return { x: fallback.x, y: fallback.y };
  let x = 0;
  let y = 0;
  for (const p of body.particles) {
    x += p.x;
    y += p.y;
  }
  return { x: x / body.particles.length, y: y / body.particles.length };
}

/**
 * The side a point approached a segment from, as a unit normal. The
 * previous position decides when it can; otherwise the normal opposes the
 * point's motion (a point exactly on the line, falling onto it, is pushed
 * back up, never through it); (0,-1) is the last resort.
 */
function approachNormal(dx, dy, px, py, ppx, ppy, cx, cy) {
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  const sp = (ppx - cx) * nx + (ppy - cy) * ny;
  if (Math.abs(sp) > 0.001) {
    if (sp < 0) {
      nx = -nx;
      ny = -ny;
    }
    return [nx, ny];
  }
  const vx = px - ppx;
  const vy = py - ppy;
  const sv = vx * nx + vy * ny;
  if (Math.abs(sv) > 0.0001) {
    if (sv > 0) {
      nx = -nx;
      ny = -ny;
    }
    return [nx, ny];
  }
  return [0, -1];
}

export class Engine {
  constructor() {
    this.particles = [];
    this.constraints = [];
    this.segments = [];
    this.gravity = 1500;
    this.wind = 0;
    // Callbacks the world wires up: onBreak(constraint), onImpact(p, speed).
    this.onBreak = null;
    this.onImpact = null;
  }

  addParticle(p) {
    this.particles.push(p);
    return p;
  }

  addConstraint(c) {
    this.constraints.push(c);
    return c;
  }

  addSegment(s) {
    this.segments.push(s);
    return s;
  }

  removeParticles(list) {
    const dead = new Set(list);
    this.particles = this.particles.filter((p) => !dead.has(p));
    this.constraints = this.constraints.filter((c) => !dead.has(c.a) && !dead.has(c.b));
  }

  /** One fixed step: integrate, relax constraints, then collide. */
  step(dt, substeps, iterations) {
    const h = dt / substeps;
    for (let s = 0; s < substeps; s += 1) {
      this.integrate(h);
      for (let i = 0; i < iterations; i += 1) {
        for (const c of this.constraints) {
          if (c.solve() && this.onBreak) this.onBreak(c);
        }
      }
      this.collide();
    }
    // Prune snapped links so they stop costing solver time.
    if (this.constraints.some((c) => c.broken)) {
      this.constraints = this.constraints.filter((c) => !c.broken);
    }
  }

  integrate(h) {
    const gx = this.wind;
    const gy = this.gravity;
    const damp = 0.999;
    const h2 = h * h;
    for (const p of this.particles) {
      if (p.invMass === 0) continue;
      const vx0 = p.x - p.px;
      const vy0 = p.y - p.py;
      // Wind is an acceleration too, but light parts (high invMass) feel it
      // more: scale it by the point's inverse mass relative to a 1 kg part.
      const ax = gx * p.invMass * h2;
      const ay = gy * h2;
      p.px = p.x;
      p.py = p.y;
      p.x = p.x + vx0 * damp + ax;
      p.y = p.y + vy0 * damp + ay;
    }
  }

  collide() {
    const ps = this.particles;
    // Point against point: cheap circle overlap, split by inverse mass.
    // Nearly coincident points push apart along the line between their
    // bodies' centres (never a near-infinite shove in a noise direction),
    // and one pair corrects at most a few pixels a substep. Box corners
    // (radius < 1) skip this entirely: two boxes meet through their edges,
    // and a corner-to-corner shove would ratchet a stack apart a fraction
    // of a pixel every substep.
    for (let i = 0; i < ps.length; i += 1) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j += 1) {
        const b = ps[j];
        if (a.body === b.body && a.body !== null) continue;
        if (a.radius < 1 && b.radius < 1) continue;
        const min = a.radius + b.radius;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        let nx;
        let ny;
        if (d > 0.5) {
          nx = dx / d;
          ny = dy / d;
        } else {
          // Coincident points: separate along the bodies' centre line.
          const ac = bodyCentre(a.body, a);
          const bc = bodyCentre(b.body, b);
          const cdx = bc.x - ac.x;
          const cdy = bc.y - ac.y;
          const cd = Math.hypot(cdx, cdy);
          if (cd > 0.001) {
            nx = cdx / cd;
            ny = cdy / cd;
          } else {
            nx = 0;
            ny = -1;
          }
        }
        const w = a.invMass + b.invMass;
        if (w === 0) continue;
        const overlap = Math.min(min - d, 4);
        const fa = (a.invMass / w) * overlap;
        const fb = (b.invMass / w) * overlap;
        a.x -= nx * fa;
        a.y -= ny * fa;
        b.x += nx * fb;
        b.y += ny * fb;
      }
    }
    // Point against static segments (ground, cliffs, platform).
    for (const p of ps) {
      for (const s of this.segments) {
        this.collideSegment(p, s);
      }
    }
    // Point against body edges: a crate's sides and a plank are surfaces
    // other bodies rest on, which is what makes stacks stand instead of
    // balancing corner on corner.
    for (const c of this.constraints) {
      if (!c.edge || c.broken) continue;
      for (const p of ps) {
        if (p.body === c.a.body) continue;
        this.collideEdge(p, c);
      }
    }
    // World bounds: walls and ceiling.
    for (const p of ps) {
      if (p.invMass === 0) continue;
      if (p.x < p.radius) {
        p.x = p.radius;
        p.px = p.x + (p.x - p.px) * 0.4;
      } else if (p.x > 1280 - p.radius) {
        p.x = 1280 - p.radius;
        p.px = p.x + (p.x - p.px) * 0.4;
      }
      if (p.y < p.radius) {
        p.y = p.radius;
        p.py = p.y + (p.y - p.py) * 0.4;
      }
    }
  }

  /** A point against a body edge: like collideSegment, but the edge itself
   * has mass, so the push is shared between the point and the edge's body.
   * The push side points away from the edge's body centre (a crate's top
   * edge always pushes up, whatever the point's history), so a point that
   * dips a fraction past the edge is pushed back out the way it came in,
   * never through to the other side. A plank's centre lies on its own
   * segment, so there the point's previous position decides, as before. */
  collideEdge(p, c) {
    const dx = c.b.x - c.a.x;
    const dy = c.b.y - c.a.y;
    const len2 = dx * dx + dy * dy;
    // tRaw is the projection BEFORE clamping: the span test below must use
    // it, not the clamped t — a point past the edge's end is not on the
    // edge, however close it is to the edge's infinite line. (A clamped
    // t always passes a [-0.02, 1.02] test, which used to treat every
    // point on the wrong side of the line as a contact and shove stacks
    // apart, snapping every joint.)
    const tRaw = len2 === 0 ? 0 : ((p.x - c.a.x) * dx + (p.y - c.a.y) * dy) / len2;
    let t = Math.max(0, Math.min(1, tRaw));
    const cx = c.a.x + dx * t;
    const cy = c.a.y + dy * t;
    const ox = p.x - cx;
    const oy = p.y - cy;
    const d = Math.hypot(ox, oy);
    // Normal: away from the edge's body centre when the centre is off the
    // edge's line, else from the point's history. (The centre rule is
    // what makes a crate's top edge always push up, whatever the point's
    // history — a history-based normal flips down for a point that has
    // sunk a fraction past the line and then ratchets it straight through
    // the crate, so the centre rule stays everywhere. The endpoint
    // exception — a bottom edge shoving a neighbouring corner down —
    // is handled after the contact test, below, where it cannot corrupt
    // the signed-distance check.)
    let nx;
    let ny;
    const body = c.a.body;
    const len = Math.hypot(dx, dy) || 1;
    const perpX = -dy / len;
    const perpY = dx / len;
    if (body) {
      const centre = bodyCentre(body, p);
      const offCentre = (centre.x - cx) * perpX + (centre.y - cy) * perpY;
      if (Math.abs(offCentre) > 2) {
        nx = offCentre > 0 ? -perpX : perpX;
        ny = offCentre > 0 ? -perpY : perpY;
      }
    }
    if (nx === undefined) {
      [nx, ny] = approachNormal(dx, dy, p.x, p.y, p.px, p.py, cx, cy);
    }
    // Signed distance from the edge along the approach side; negative when
    // the point has crossed to the far side.
    const signed = ox * nx + oy * ny;
    // Contact when the point is within its skin of the edge, or when it is
    // on the far side of the edge's line within the edge's span — a point
    // exactly at contact distance on the wrong side is still a contact,
    // or a stack settles with its corners sunk inside the boxes below.
    // The far-side case fires only for a shallow sink (under 6 px, a
    // resting contact) or a crossing made this substep (the previous
    // position was still on the near side): a point tens of pixels past
    // the line that was already past it last substep is not touching the
    // edge at all, it is just somewhere past its extension — without
    // that test, a crate corner 56 px below an edge's end counted as a
    // contact and was shoved 9.6 px a substep, snapping every joint.
    const signedPrev = (p.px - cx) * nx + (p.py - cy) * ny;
    const wrongSide =
      signed < 0 && tRaw > -0.02 && tRaw < 1.02 && (signed > -6 || signedPrev >= 0);
    if (d >= p.radius && !wrongSide) return;
    const move = Math.min(p.radius - signed, 12);
    if (move <= 0) return;
    // Endpoint rule (only reached for a genuine contact — the normal
    // above is what the contact test used): at an endpoint the centre
    // rule can point DOWN (a bottom edge, centre above it) and shove a
    // neighbouring crate's ground-resting corner into the floor, 0.08 px
    // a substep, until the whole stack creeps through the ground. A
    // point at an endpoint is beside the body, not under it, so there
    // the push goes sideways, away from the edge's interior, never down.
    // (It must live here, after the contact test: redirecting the normal
    // earlier corrupts `signed` — a horizontal normal makes every point
    // in the edge's column read as "on the line" and shoves far-away
    // points sideways.)
    if (ny > 0 && (t < 0.05 || t > 0.95)) {
      const ex = dx / len;
      const ey = dy / len;
      if (t < 0.05) {
        nx = -ex;
        ny = -ey;
      } else {
        nx = ex;
        ny = ey;
      }
    }
    // Share the push by inverse mass: the point moves most, the edge yields
    // by the whole body's inverse mass, weighted toward the nearer end.
    let bodyInvMass = 0;
    if (body) {
      let totalMass = 0;
      for (const q of body.particles) if (q.invMass > 0) totalMass += 1 / q.invMass;
      bodyInvMass = totalMass > 0 ? 1 / totalMass : 0;
    } else {
      bodyInvMass = c.a.invMass * (1 - t) + c.b.invMass * t;
    }
    const wEdge = bodyInvMass;
    const wPoint = p.invMass;
    const wTotal = wPoint + wEdge;
    if (wTotal === 0) return;
    const movePoint = move * (wPoint / wTotal);
    const moveEdge = move * (wEdge / wTotal);
    p.x += nx * movePoint;
    p.y += ny * movePoint;
    c.a.x -= nx * moveEdge * (1 - t);
    c.a.y -= ny * moveEdge * (1 - t);
    c.b.x -= nx * moveEdge * t;
    c.b.y -= ny * moveEdge * t;
    // Bounce only on a real impact; a resting contact just loses its normal
    // velocity, and rolling friction is a light touch so balls keep rolling.
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    if (vn < -40) {
      const rest = p.restitution * 0.6;
      p.px = p.x - (vx - (1 + rest) * vn * nx) * (1 - 0.3 * 0.3);
      p.py = p.y - (vy - (1 + rest) * vn * ny);
      if (this.onImpact) this.onImpact(p, -vn / STEP);
    } else if (vn < 0) {
      // Resting contact: drop the normal velocity, keep the tangential one
      // untouched — the engine's own damping is the only rolling resistance,
      // or a rolling ball grinds to a halt within a second.
      p.px = p.x - (vx - vn * nx);
      p.py = p.y - (vy - vn * ny);
    }
  }

  collideSegment(p, s) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    // tRaw is the projection BEFORE clamping: the span test below must use
    // it, not the clamped t — a point past the segment's end is not on
    // the segment, however close it is to the segment's infinite line.
    // (A clamped t always passes a [-0.02, 1.02] test, which used to let
    // a platform's line hold up bodies hundreds of pixels away from it.)
    const tRaw = len2 === 0 ? 0 : ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    let t = Math.max(0, Math.min(1, tRaw));
    const cx = s.x1 + dx * t;
    const cy = s.y1 + dy * t;
    const ox = p.x - cx;
    const oy = p.y - cy;
    const d = Math.hypot(ox, oy);
    // Approach side from the previous position, then from the motion, so a
    // fast point that crosses the segment is pushed back out the way it
    // came in.
    const [nx, ny] = approachNormal(dx, dy, p.x, p.y, p.px, p.py, cx, cy);
    const signed = ox * nx + oy * ny;
    // Contact when the point is within its skin of the segment, or when it
    // is on the far side of the segment's line within the span: a static
    // segment is a hard floor, and a point exactly at contact distance on
    // the wrong side is still a contact. The far-side case fires only for
    // a shallow sink (under 6 px, a resting contact) or a crossing made
    // this substep (the previous position was still on the near side): a
    // point tens of pixels past the line that was already past it last
    // substep is not touching the segment at all.
    const signedPrev = (p.px - cx) * nx + (p.py - cy) * ny;
    const wrongSide =
      signed < 0 && tRaw > -0.02 && tRaw < 1.02 && (signed > -6 || signedPrev >= 0);
    if (d >= p.radius && !wrongSide) return;
    const move = Math.min(p.radius - signed, 12);
    if (move <= 0) return;
    // Impact speed along the normal, for thud sounds and stress sparks.
    const impact = Math.abs((p.x - p.px) * nx + (p.y - p.py) * ny) / STEP;
    p.x += nx * move;
    p.y += ny * move;
    // Bounce only on a real impact; a resting contact just loses its normal
    // velocity, and rolling friction is a light touch so balls keep rolling.
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const vn = vx * nx + vy * ny;
    if (vn < -40) {
      const rest = Math.min(p.restitution, s.restitution + 0.25);
      p.px = p.x - (vx - (1 + rest) * vn * nx) * (1 - s.friction * 0.3);
      p.py = p.y - (vy - (1 + rest) * vn * ny);
    } else if (vn < 0) {
      // Resting contact: drop the normal velocity, keep the tangential one.
      p.px = p.x - (vx - vn * nx);
      p.py = p.y - (vy - vn * ny);
    }
    if (impact > 260 && this.onImpact) this.onImpact(p, impact);
  }

  /** Radial blast: push every point away from (x, y) and snap weak links. */
  explode(x, y, radius, power) {
    for (const p of this.particles) {
      if (p.invMass === 0) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.001) continue;
      const fall = 1 - d / radius;
      const kick = power * fall;
      p.addVelocity((dx / d) * kick, (dy / d) * kick - kick * 0.35);
    }
    for (const c of this.constraints) {
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      const d = Math.hypot(mx - x, my - y);
      if (d < radius * 0.7 && c.breakStrain !== null) {
        c.broken = true;
        if (this.onBreak) this.onBreak(c);
      }
    }
    this.constraints = this.constraints.filter((c) => !c.broken);
  }
}

// The world: terrain, bodies, challenges, score and effects. The engine does
// the moving; this file decides what the game means — what counts as built,
// what counts as broken, and when a challenge is won.

import { CHALLENGES, SCORE, WORLD } from './config.js';
import { Engine, Segment, STEP } from './physics.js';
import { FACTORIES, makeCrate, makeRope, makeSpring } from './parts.js';
import { mulberry32 } from './random.js';

export const PLATFORM = { x1: 1075, y1: 648, x2: 1255, y2: 664 };

/** A visual-only effect: dust, debris, a shockwave ring or a score popup. */
function makeEffect(kind, x, y, opts = {}) {
  return { kind, x, y, life: opts.life ?? 0.6, maxLife: opts.life ?? 0.6, ...opts };
}

export class World {
  constructor() {
    this.engine = new Engine();
    this.bodies = [];
    this.effects = [];
    this.score = 0;
    this.partsPlaced = 0;
    this.jointsBroken = 0;
    this.bombsPopped = 0;
    this.challengeId = 'tower';
    this.challengeWon = false;
    this.challengeHold = 0;
    this.testBall = null;
    this.testBallState = 'idle'; // idle | rolling | won | lost
    this.message = null;
    this.messageAt = 0;
    this.time = 0;
    this.shake = 0;
    this.undoStack = [];
    this.rng = mulberry32(20261129);
    this.buildTerrain();
    this.loadChallenge('tower');
    this.engine.onBreak = (c) => this.onJointBreak(c);
    this.engine.onImpact = (p, speed) => this.onImpact(p, speed);
  }

  buildTerrain() {
    const { groundY, gapStart, gapEnd } = WORLD;
    // Ground left of the pit, ground right of it, and the pit floor.
    this.engine.addSegment(new Segment(-40, groundY, gapStart, groundY));
    this.engine.addSegment(new Segment(gapEnd, groundY, 1320, groundY));
    this.engine.addSegment(new Segment(gapStart, 800, gapEnd, 800, { kind: 'water' }));
    // Cliff walls of the pit.
    this.engine.addSegment(new Segment(gapStart, groundY, gapStart, 800, { kind: 'cliff' }));
    this.engine.addSegment(new Segment(gapEnd, groundY, gapEnd, 800, { kind: 'cliff' }));
    // The stone platform the topple targets sit on.
    this.engine.addSegment(new Segment(PLATFORM.x1, PLATFORM.y1, PLATFORM.x2, PLATFORM.y1, { kind: 'platform' }));
    this.engine.addSegment(new Segment(PLATFORM.x1, PLATFORM.y1, PLATFORM.x1, 740, { kind: 'platform' }));
    this.engine.addSegment(new Segment(PLATFORM.x2, PLATFORM.y1, PLATFORM.x2, 740, { kind: 'platform' }));
  }

  addBody(body) {
    for (const p of body.particles) this.engine.addParticle(p);
    for (const c of body.constraints) this.engine.addConstraint(c);
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    this.engine.removeParticles(body.particles);
    this.bodies = this.bodies.filter((b) => b !== body);
    if (this.testBall === body) {
      this.testBall = null;
      this.testBallState = 'idle';
    }
  }

  /** Place a part from the toolbar at (x, y) with an angle. */
  placePart(kind, x, y, angle = 0) {
    const factory = FACTORIES[kind];
    if (!factory) return null;
    this.pushUndo();
    const body = factory(x, y, angle);
    this.addBody(body);
    this.partsPlaced += 1;
    this.score += SCORE.placePart;
    this.popup(x, y - 30, `+${SCORE.placePart}`);
    return body;
  }

  /** The red target stack for the topple challenge. */
  buildTargets() {
    const base = PLATFORM.y1;
    const spots = [
      [1120, base - 28],
      [1180, base - 28],
      [1150, base - 84],
      [1120, base - 140],
      [1180, base - 140],
      [1150, base - 196],
    ];
    const made = [];
    for (const [x, y] of spots) {
      const body = makeCrate(x, y, 56, 0);
      body.kind = 'target';
      body.prop = true;
      this.addBody(body);
      made.push(body);
    }
    return made;
  }

  loadChallenge(id) {
    // Clear challenge props, keep the player's own builds.
    for (const b of this.bodies.filter((b) => b.prop)) this.removeBody(b);
    this.challengeId = id;
    this.challengeWon = false;
    this.challengeHold = 0;
    this.testBallState = 'idle';
    this.testBall = null;
    if (id === 'topple') this.buildTargets();
    const def = CHALLENGES.find((c) => c.id === id);
    this.say(def ? `${def.name} — ${def.goal}` : '');
  }

  /** Roll the test ball across the gap for the bridge challenge. */
  rollTestBall() {
    if (this.testBall) this.removeBody(this.testBall);
    const ball = FACTORIES.ball(60, WORLD.groundY - 24);
    ball.prop = true;
    ball.testBall = true;
    ball.particles[0].addVelocity(340, -40);
    this.addBody(ball);
    this.testBall = ball;
    this.testBallState = 'rolling';
    this.say('Test ball rolling…');
  }

  detonate(body) {
    const p = body.particles[0];
    this.engine.explode(p.x, p.y, 190, 900);
    this.removeBody(body);
    this.bombsPopped += 1;
    this.score += SCORE.bombPop;
    this.effects.push(makeEffect('ring', p.x, p.y, { life: 0.5, maxR: 190 }));
    this.effects.push(makeEffect('flash', p.x, p.y, { life: 0.18 }));
    for (let i = 0; i < 26; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const sp = 120 + this.rng() * 420;
      this.effects.push(
        makeEffect('debris', p.x, p.y, {
          life: 0.5 + this.rng() * 0.5,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 160,
          size: 3 + this.rng() * 6,
          color: ['#ffb347', '#ff7b2f', '#3a3a3a', '#ffd94a'][i % 4],
          rot: this.rng() * Math.PI,
          vr: (this.rng() - 0.5) * 14,
        }),
      );
    }
    this.shake = 14;
    this.popup(p.x, p.y - 40, `BOOM +${SCORE.bombPop}`);
  }

  earthquake() {
    for (const p of this.engine.particles) {
      if (p.invMass === 0) continue;
      p.addVelocity((this.rng() - 0.5) * 500, -this.rng() * 260);
    }
    this.shake = 18;
    this.say('Earthquake!');
  }

  onJointBreak(c) {
    this.jointsBroken += 1;
    this.score += SCORE.breakJoint;
    const mx = (c.a.x + c.b.x) / 2;
    const my = (c.a.y + c.b.y) / 2;
    for (let i = 0; i < 5; i += 1) {
      this.effects.push(
        makeEffect('debris', mx, my, {
          life: 0.4 + this.rng() * 0.3,
          vx: (this.rng() - 0.5) * 260,
          vy: -60 - this.rng() * 160,
          size: 2 + this.rng() * 4,
          color: '#b07a3f',
          rot: this.rng() * Math.PI,
          vr: (this.rng() - 0.5) * 10,
        }),
      );
    }
  }

  onImpact(p, speed) {
    if (speed < 320) return;
    // A hard landing kicks up dust and a thud (the audio layer listens).
    this.effects.push(
      makeEffect('dust', p.x, p.y + p.radius * 0.6, {
        life: 0.45,
        size: 6 + Math.min(18, speed / 40),
      }),
    );
    if (this.onHardImpact) this.onHardImpact(p, speed);
  }

  say(text) {
    this.message = text;
    this.messageAt = this.time;
  }

  popup(x, y, text) {
    this.effects.push(makeEffect('popup', x, y, { life: 1.1, text }));
  }

  pushUndo() {
    const snap = this.bodies.map((b) => ({
      kind: b.kind,
      prop: !!b.prop,
      testBall: !!b.testBall,
      points: b.particles.map((p) => [p.x, p.y, p.px, p.py, p.invMass === 0]),
      broken: b.constraints.map((c) => c.broken),
      extra: b.kind === 'wheel' ? { spin: b.spin } : b.kind === 'bomb' ? { lit: b.lit } : {},
    }));
    this.undoStack.push(snap);
    if (this.undoStack.length > 24) this.undoStack.shift();
  }

  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return false;
    for (const b of this.bodies.slice()) this.removeBody(b);
    for (const s of snap) {
      const seed = s.points[0];
      const body = this.rebuildBody(s, seed);
      if (!body) continue;
      body.prop = s.prop;
      body.testBall = s.testBall;
      if (s.kind === 'wheel' && s.extra) body.spin = s.extra.spin ?? 0;
      if (s.kind === 'bomb' && s.extra) body.lit = s.extra.lit ?? false;
      this.addBody(body);
      if (body.testBall) this.testBall = body;
    }
    return true;
  }

  rebuildBody(s, seed) {
    const [x, y] = seed;
    let body = null;
    if (s.kind === 'rope') {
      const last = s.points[s.points.length - 1];
      body = makeRope(x, y, last[0], last[1], s.points.length - 1);
    } else if (s.kind === 'spring') {
      const last = s.points[s.points.length - 1];
      body = makeSpring(x, y, last[0], last[1]);
    } else if (s.kind === 'wrecker') {
      // points[0] is the sky anchor, 170 px above the ball's home position.
      body = FACTORIES.wrecker(x, y + 170);
    } else if (s.kind === 'crate' || s.kind === 'target') {
      const angle = Math.atan2(s.points[1][1] - s.points[0][1], s.points[1][0] - s.points[0][0]);
      const cx = s.points.reduce((sum, pt) => sum + pt[0], 0) / s.points.length;
      const cy = s.points.reduce((sum, pt) => sum + pt[1], 0) / s.points.length;
      body = makeCrate(cx, cy, 56, angle);
      if (s.kind === 'target') body.kind = 'target';
    } else {
      const factory = FACTORIES[s.kind];
      if (!factory) return null;
      body = factory(x, y, 0);
    }
    // Overwrite the rebuilt points with the snapshot's exact state.
    for (let i = 0; i < body.particles.length && i < s.points.length; i += 1) {
      const p = body.particles[i];
      const pt = s.points[i];
      p.x = pt[0];
      p.y = pt[1];
      p.px = pt[2];
      p.py = pt[3];
    }
    for (let i = 0; i < body.constraints.length && i < s.broken.length; i += 1) {
      body.constraints[i].broken = s.broken[i];
    }
    body.constraints = body.constraints.filter((c) => !c.broken);
    return body;
  }

  /** Remove every player-built body (challenge props stay). */
  clearPlayerBodies() {
    this.pushUndo();
    for (const b of this.bodies.filter((b) => !b.prop)) this.removeBody(b);
    this.say('Cleared. Build something new!');
  }

  step(dt) {
    this.time += dt;
    this.engine.step(dt, WORLD.substeps, WORLD.iterations);
    // Water drag: anything in the pit slows and sinks gently.
    for (const p of this.engine.particles) {
      if (p.x > WORLD.gapStart && p.x < WORLD.gapEnd && p.y > WORLD.groundY - 4) {
        p.px = p.x - (p.x - p.px) * 0.86;
        p.py = p.y - (p.y - p.py) * 0.86 - 0.12;
      }
    }
    // Wheels spin with their roll.
    for (const b of this.bodies) {
      if (b.kind === 'wheel') {
        const p = b.particles[0];
        b.spin += ((p.x - p.px) / STEP / (b.radius || 30)) * dt;
      }
      b.age += dt;
    }
    // Lit bombs count down.
    for (const b of this.bodies.filter((b) => b.kind === 'bomb' && b.lit)) {
      b.fuse -= dt;
      if (b.fuse <= 0) this.detonate(b);
    }
    // Effects age out.
    for (const e of this.effects) {
      e.life -= dt;
      if (e.kind === 'debris') {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vy += 900 * dt;
        e.rot += e.vr * dt;
      } else if (e.kind === 'popup') {
        e.y -= 34 * dt;
      }
    }
    this.effects = this.effects.filter((e) => e.life > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 40);
    this.checkChallenge(dt);
  }

  checkChallenge(dt) {
    if (this.challengeWon) return;
    if (this.challengeId === 'tower') {
      const star = CHALLENGES[0].star;
      let touching = false;
      for (const b of this.bodies) {
        if (b.kind === 'anchor' || b.prop) continue;
        for (const p of b.particles) {
          if (Math.hypot(p.x - star.x, p.y - star.y) < star.r + 6) touching = true;
        }
      }
      this.challengeHold = touching ? this.challengeHold + dt : 0;
      if (this.challengeHold > 1) this.winChallenge('Tower touched the star!');
    } else if (this.challengeId === 'bridge') {
      if (this.testBallState === 'rolling' && this.testBall) {
        const p = this.testBall.particles[0];
        if (p.x > WORLD.gapEnd + 12 && p.y < WORLD.groundY) {
          this.testBallState = 'won';
          this.winChallenge('The test ball made it across!');
        } else if (p.y > WORLD.groundY + 20 || p.x > 1270) {
          this.testBallState = 'lost';
          this.say('Splash! The ball fell in. Brace the bridge and try again.');
        }
      }
    } else if (this.challengeId === 'topple') {
      const targets = this.bodies.filter((b) => b.kind === 'target');
      if (targets.length > 0) {
        const down = targets.every((b) => {
          const cx = b.particles.reduce((s, p) => s + p.x, 0) / b.particles.length;
          const cy = b.particles.reduce((s, p) => s + p.y, 0) / b.particles.length;
          return cy > PLATFORM.y1 + 10 || cx < PLATFORM.x1 - 10 || cx > PLATFORM.x2 + 10;
        });
        if (down) this.winChallenge('Every red block is off the platform!');
      }
    }
  }

  winChallenge(text) {
    this.challengeWon = true;
    this.score += SCORE.challengeWin;
    this.say(`${text} +${SCORE.challengeWin} points!`);
    this.popup(640, 300, `CHALLENGE COMPLETE +${SCORE.challengeWin}`);
    this.effects.push(makeEffect('ring', 640, 360, { life: 0.8, maxR: 320 }));
    if (this.onChallengeWin) this.onChallengeWin(text);
  }
}

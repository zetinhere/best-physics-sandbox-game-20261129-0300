// Screenshot scenes for Tumbleworks. Each scene plays the real game forward
// from a fresh world for a fixed number of steps — the same seed always gives
// the same frame — so the screenshots are honest renders of the game's own
// code, staged the way a player would stage them: a tower built, a bomb lit,
// a bridge half-tied, a challenge won.

import { WORLD } from './config.js';
import { STEP } from './physics.js';
import { FACTORIES, makeCrate, makePlank, makeRope } from './parts.js';

function stepN(world, n) {
  for (let i = 0; i < n; i += 1) world.step(STEP);
}

/** Clear every body and effect and reset the scoreboard. */
function freshWorld(world) {
  for (const b of world.bodies.slice()) world.removeBody(b);
  world.effects = [];
  world.score = 0;
  world.partsPlaced = 0;
  world.jointsBroken = 0;
  world.bombsPopped = 0;
  world.challengeWon = false;
  world.challengeHold = 0;
  world.testBall = null;
  world.testBallState = 'idle';
  world.time = 0;
  world.shake = 0;
  world.undoStack = [];
}

/**
 * A ten-layer crate tower under the star at x=330: three crates a layer,
 * centred, so the top corners reach into the star's ring.
 */
function buildStarTower(world, pinBase) {
  const layers = 10;
  for (let layer = 0; layer < layers; layer += 1) {
    const y = WORLD.groundY - 28 - 56 * layer;
    for (const dx of [-56, 0, 56]) {
      const crate = makeCrate(330 + dx, y, 56, 0);
      world.addBody(crate);
      if (pinBase && layer === 0) {
        // Pin the base corners: the tower stands on foundations.
        crate.particles[2].pinned = true;
        crate.particles[2].invMass = 0;
        crate.particles[3].pinned = true;
        crate.particles[3].invMass = 0;
      }
    }
    // A plank floor every third layer, tying the wall together.
    if (layer % 3 === 2 && layer < layers - 1) {
      const plank = makePlank(330, WORLD.groundY - 56 * (layer + 1), 190, 0);
      world.addBody(plank);
    }
  }
  return world;
}

function scatterBalls(world) {
  const ball = FACTORIES.ball(150, 500);
  ball.particles[0].addVelocity(260, -120);
  world.addBody(ball);
  const steel = FACTORIES.steel(520, 420);
  steel.particles[0].addVelocity(-160, -60);
  world.addBody(steel);
  const wheel = FACTORIES.wheel(700, 500);
  wheel.particles[0].addVelocity(320, -80);
  world.addBody(wheel);
}

/**
 * Stage the named scene and return what the HUD should show for it.
 * Names: cover (tower mid-collapse), build (bridge under construction),
 * collapse (topple blast), result (tower challenge won).
 */
export function stageShot(name, world, input) {
  freshWorld(world);
  if (name === 'build') {
    world.loadChallenge('bridge');
    // A bridge that actually spans the gap: one plank laid flat across
    // it, its ends pinned to the cliff tops the way a player would pin
    // them, and a second plank being laid on top of it. (The first
    // staging left the planks floating 40 px above the cliffs, so they
    // slid into the water, and hung them from free ropes whose ends were
    // attached to nothing, so the ropes snapped — 9 joints broken. The
    // game's Rope tool links two existing points; a free makeRope is
    // not a tied rope, so the scene carries no rope at all.)
    // No crate stack on the left bank: the test ball rolls along the
    // ground from x=60, and anything on the ground in its lane blocks
    // it — the first staging's stack slid into the lane and jammed the
    // ball against it before it ever reached the bridge.
    const a1 = FACTORIES.anchor(880, 300);
    const a2 = FACTORIES.anchor(990, 300);
    world.addBody(a1);
    world.addBody(a2);
    const p1 = makePlank(935, 736, 150, 0);
    // Pin both ends to the cliff tops: the deck cannot slide away.
    p1.particles[0].pinned = true;
    p1.particles[0].invMass = 0;
    p1.particles[1].pinned = true;
    p1.particles[1].invMass = 0;
    world.addBody(p1);
    const p2 = makePlank(985, 722, 150, 0.05);
    p2.particles[0].pinned = true;
    p2.particles[0].invMass = 0;
    world.addBody(p2);
    stepN(world, 150);
    // Roll the test ball across the finished bridge, and catch it
    // mid-span: the shot shows the bridge working, not just built.
    // (85 roll steps puts the ball on the deck at x~920; it crosses
    // and wins at ~101 steps, so 85 is the frame that still shows the
    // ball on the bridge.)
    world.rollTestBall();
    stepN(world, 85);
    // Ghost preview of the next plank, as if the player's cursor is there.
    if (input) input.ghost = { kind: 'plank', x: 935, y: 660, angle: 0.08, valid: true };
    world.say('Bridge the Gap — tie planks across the water, then roll the test ball.');
    world.shake = 0;
    return { screen: 'play' };
  }

  if (name === 'collapse') {
    world.loadChallenge('topple');
    const bomb = FACTORIES.bomb(1090, WORLD.groundY - 120);
    world.addBody(bomb);
    const wrecker = FACTORIES.wrecker(980, 560);
    wrecker.particles[wrecker.particles.length - 1].addVelocity(420, 0);
    world.addBody(wrecker);
    stepN(world, 70);
    world.detonate(bomb);
    stepN(world, 20);
    world.say('Knock It Down — the platform is coming apart!');
    world.shake = 0;
    return { screen: 'play' };
  }

  if (name === 'result') {
    world.loadChallenge('tower');
    buildStarTower(world, true);
    scatterBalls(world);
    // 85 steps: the tower has held the star for over a second (the win
    // triggers at ~60 steps) but the thrown balls have not demolished
    // it yet — at 100+ steps the tower is a pile on the ground and the
    // shot shows a win banner over rubble instead of a standing tower.
    stepN(world, 85);
    world.say('Tower to the Stars — CHALLENGE COMPLETE! +500 points');
    world.shake = 0;
    return { screen: 'play' };
  }

  // cover: the star tower, unpinned, with a bomb at its foot — caught
  // mid-collapse, debris in the air, the tower leaning hard.
  world.loadChallenge('tower');
  buildStarTower(world, false);
  scatterBalls(world);
  const bomb = FACTORIES.bomb(398, WORLD.groundY - 22);
  world.addBody(bomb);
  const wrecker = FACTORIES.wrecker(180, 480);
  wrecker.particles[wrecker.particles.length - 1].addVelocity(300, 0);
  world.addBody(wrecker);
  stepN(world, 100);
  world.detonate(bomb);
  stepN(world, 24);
  world.say('Tower to the Stars — build it tall, then watch it fall.');
  world.shake = 0;
  return { screen: 'play' };
}

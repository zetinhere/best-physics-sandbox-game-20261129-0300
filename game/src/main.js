// Tumbleworks — bootstrap, game loop and HUD wiring. The world, the physics,
// the renderer and the input each live in their own module; this file starts
// them, runs the fixed-step loop, and keeps the DOM (toolbar, challenge
// panel, score, banners) in step with the simulation.
//
// Screenshot mode: open index.html?shot=cover|build|collapse|result and the
// page stages that scene deterministically, renders one frame and sets
// window.__shotReady — the frame a screenshot tool captures.

import { CHALLENGES, PARTS, SCORE, WORLD } from './config.js';
import { STEP } from './physics.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { World } from './world.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const world = new World();
const renderer = new Renderer(canvas);
const sounds = new SoundBank();
const input = new Input(canvas, world, sounds);

const $ = (id) => document.getElementById(id);
const scoreEl = $('score');
const msgEl = $('msgbar');
const statusEl = $('status');
const winBanner = $('winbanner');
const winText = $('wintext');

let timeScale = 1;
let lastMessage = '';
let gravityMode = 0; // 0 Earth, 1 Moon, 2 Zero-G
const GRAVITIES = [
  { name: 'Earth', value: WORLD.gravity },
  { name: 'Moon', value: WORLD.moonGravity },
  { name: 'Zero-G', value: WORLD.zeroGravity },
];

// ---- Toolbar: one button per part, with a little drawn icon. ----
const toolbar = $('toolbar');
function drawPartIcon(cv, kind) {
  const ctx = cv.getContext('2d');
  const w = cv.width;
  const h = cv.height;
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 2.5;
  if (kind === 'crate') {
    ctx.fillStyle = '#b07a3f';
    ctx.strokeStyle = '#8a5a28';
    ctx.fillRect(8, 8, 28, 28);
    ctx.strokeRect(8, 8, 28, 28);
    ctx.beginPath();
    ctx.moveTo(8, 8);
    ctx.lineTo(36, 36);
    ctx.moveTo(36, 8);
    ctx.lineTo(8, 36);
    ctx.stroke();
  } else if (kind === 'plank') {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#d29a5b';
    ctx.strokeStyle = '#8a5a28';
    ctx.fillRect(-19, -5, 38, 10);
    ctx.strokeRect(-19, -5, 38, 10);
    ctx.restore();
  } else if (kind === 'ball') {
    const g = ctx.createRadialGradient(18, 16, 2, 22, 22, 16);
    g.addColorStop(0, '#ff8a7a');
    g.addColorStop(1, '#8f3226');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(22, 22, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'steel') {
    const g = ctx.createRadialGradient(18, 16, 2, 22, 22, 16);
    g.addColorStop(0, '#dfe6ec');
    g.addColorStop(1, '#5f6d7a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(22, 22, 15, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'wheel') {
    ctx.fillStyle = '#2e3138';
    ctx.beginPath();
    ctx.arc(22, 22, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9aa7b4';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(22, 22);
      ctx.lineTo(22 + Math.cos(a) * 14, 22 + Math.sin(a) * 14);
      ctx.stroke();
    }
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath();
    ctx.arc(22, 22, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'rope') {
    ctx.strokeStyle = '#a08050';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(6, 8);
    ctx.quadraticCurveTo(22, 40, 38, 8);
    ctx.stroke();
  } else if (kind === 'spring') {
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(8, 22);
    for (let i = 1; i < 8; i += 1) {
      ctx.lineTo(8 + i * 4, 22 + (i % 2 === 0 ? -8 : 8));
    }
    ctx.lineTo(38, 22);
    ctx.stroke();
  } else if (kind === 'wrecker') {
    ctx.strokeStyle = '#9aa7b4';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(22, 4);
    ctx.lineTo(22, 20);
    ctx.stroke();
    ctx.fillStyle = '#3c414b';
    ctx.beginPath();
    ctx.arc(22, 30, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'bomb') {
    ctx.fillStyle = '#22242a';
    ctx.beginPath();
    ctx.arc(22, 26, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5a28';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(22, 14);
    ctx.quadraticCurveTo(28, 6, 34, 8);
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(34, 8, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'anchor') {
    ctx.fillStyle = '#ffd94a';
    ctx.strokeStyle = '#8a6d00';
    ctx.beginPath();
    ctx.arc(22, 22, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

const partButtons = new Map();
PARTS.forEach((part, i) => {
  const btn = document.createElement('button');
  btn.className = 'part';
  btn.title = part.hint;
  btn.setAttribute('aria-label', `${part.label}: ${part.hint}`);
  const icon = document.createElement('canvas');
  icon.width = 44;
  icon.height = 44;
  drawPartIcon(icon, part.kind);
  const lbl = document.createElement('span');
  lbl.className = 'lbl';
  lbl.textContent = part.label;
  const key = document.createElement('span');
  key.className = 'key';
  key.textContent = `key ${i + 1} · ${part.cost} pts`;
  btn.append(icon, lbl, key);
  btn.addEventListener('click', () => selectPart(part.kind));
  toolbar.appendChild(btn);
  partButtons.set(part.kind, btn);
});

const sep = document.createElement('div');
sep.className = 'toolsep';
toolbar.appendChild(sep);

const toolDefs = [
  { tool: 'grab', label: '✋ Grab', key: 'G', hint: 'Drag bodies, throw them, click a bomb to set it off' },
  { tool: 'delete', label: '🗑 Delete', key: 'X', hint: 'Click a body to remove it' },
  { tool: 'pin', label: '📌 Pin', key: 'P', hint: 'Click a point to pin it in the sky, or free it' },
];
const toolButtons = new Map();
for (const def of toolDefs) {
  const btn = document.createElement('button');
  btn.className = 'tool';
  btn.title = def.hint;
  btn.textContent = def.label;
  const key = document.createElement('span');
  key.className = 'key';
  key.textContent = `key ${def.key}`;
  btn.appendChild(key);
  btn.addEventListener('click', () => selectTool(def.tool));
  toolbar.appendChild(btn);
  toolButtons.set(def.tool, btn);
}

function selectPart(kind) {
  input.selectPart(kind);
  refreshToolbar();
}

function selectTool(tool) {
  input.selectTool(tool);
  refreshToolbar();
}

function refreshToolbar() {
  for (const [kind, btn] of partButtons) {
    btn.classList.toggle('active', input.tool === 'build' && input.partKind === kind);
  }
  for (const [tool, btn] of toolButtons) {
    btn.classList.toggle('active', input.tool === tool);
  }
}

// ---- Challenge panel. ----
const chName = $('ch-name');
const chGoal = $('ch-goal');
const chTip = $('ch-tip');
const chStat = $('ch-stat');
const testBallBtn = $('testball');
const chTabs = [...document.querySelectorAll('.ch-tab')];

function refreshChallenge() {
  const def = CHALLENGES.find((c) => c.id === world.challengeId);
  if (!def) return;
  chName.textContent = def.name;
  chGoal.textContent = def.goal;
  chTip.textContent = def.tip;
  for (const tab of chTabs) tab.classList.toggle('active', tab.dataset.ch === world.challengeId);
  testBallBtn.style.display = world.challengeId === 'bridge' ? '' : 'none';
  winBanner.style.display = world.challengeWon ? '' : 'none';
  if (world.challengeWon) winText.textContent = `${def.name} — +${SCORE.challengeWin} points!`;
}

for (const tab of chTabs) {
  tab.addEventListener('click', () => {
    world.loadChallenge(tab.dataset.ch);
    sounds.click();
    refreshChallenge();
  });
}

testBallBtn.addEventListener('click', () => {
  world.rollTestBall();
  sounds.pop(700);
});

// ---- Top bar buttons. ----
const pauseBtn = $('btn-pause');
const slowBtn = $('btn-slow');
const gravityBtn = $('btn-gravity');
const stressBtn = $('btn-stress');
const soundBtn = $('btn-sound');

function setPaused(paused) {
  input.paused = paused;
  pauseBtn.textContent = paused ? '▶ Play' : '⏸ Pause';
  pauseBtn.classList.toggle('on', paused);
}

pauseBtn.addEventListener('click', () => setPaused(!input.paused));
slowBtn.addEventListener('click', () => {
  timeScale = timeScale === 1 ? 0.35 : 1;
  slowBtn.classList.toggle('on', timeScale !== 1);
  slowBtn.textContent = timeScale === 1 ? 'Slow-mo' : 'Slow-mo ×0.35';
});
gravityBtn.addEventListener('click', () => {
  gravityMode = (gravityMode + 1) % GRAVITIES.length;
  const g = GRAVITIES[gravityMode];
  world.engine.gravity = g.value;
  gravityBtn.textContent = `Gravity: ${g.name}`;
  sounds.pop(500);
});
$('btn-quake').addEventListener('click', () => {
  world.earthquake();
  sounds.boom();
});
$('btn-detonate').addEventListener('click', () => {
  const bombs = world.bodies.filter((b) => b.kind === 'bomb');
  for (const b of bombs) world.detonate(b);
  if (bombs.length > 0) sounds.boom();
});
stressBtn.addEventListener('click', () => {
  renderer.stressView = !renderer.stressView;
  stressBtn.classList.toggle('on', renderer.stressView);
});
soundBtn.addEventListener('click', () => {
  sounds.ensure();
  sounds.setMuted(!sounds.muted);
  soundBtn.textContent = sounds.muted ? '🔇 Muted' : '🔊 Sound';
  soundBtn.classList.toggle('on', sounds.muted);
});
$('btn-undo').addEventListener('click', () => {
  if (world.undo()) sounds.pop(500);
});
$('btn-clear').addEventListener('click', () => {
  world.clearPlayerBodies();
  sounds.pop(320);
});

// Keyboard actions that input.js reports back.
input.onAction = (action, detail) => {
  if (action === 'pause') setPaused(detail.paused);
  else if (action === 'mute') soundBtn.click();
  else if (action === 'stress') stressBtn.click();
  else if (action === 'select' || action === 'place') refreshToolbar();
};

// World sound hooks.
world.onHardImpact = (p, speed) => sounds.thud(Math.min(1.4, speed / 700));
world.onChallengeWin = () => {
  sounds.win();
  refreshChallenge();
};
const worldOnBreak = world.engine.onBreak;
world.engine.onBreak = (c) => {
  worldOnBreak(c);
  sounds.creak();
};

// ---- HUD refresh. ----
function refreshHud() {
  scoreEl.textContent = String(world.score);
  if (world.message !== lastMessage) {
    lastMessage = world.message;
    if (world.message) {
      msgEl.textContent = world.message;
      statusEl.textContent = world.message;
    }
  }
  const targets = world.bodies.filter((b) => b.kind === 'target');
  let stat = `Parts placed: <b>${world.partsPlaced}</b> · Joints broken: <b>${world.jointsBroken}</b>`;
  if (world.challengeId === 'topple' && targets.length > 0) {
    const down = targets.filter((b) => {
      const cy = b.particles.reduce((s, p) => s + p.y, 0) / b.particles.length;
      return cy > 658;
    }).length;
    stat += `<br>Red blocks down: <b>${down} / ${targets.length}</b>`;
  } else if (world.challengeId === 'bridge') {
    stat += `<br>Test ball: <b>${world.testBallState}</b>`;
  } else if (world.challengeId === 'tower') {
    stat += `<br>Star hold: <b>${world.challengeHold.toFixed(1)}s / 1.0s</b>`;
  }
  chStat.innerHTML = stat;
  if (world.challengeWon) winBanner.style.display = '';
}

// ---- Resize and the fixed-step loop. ----
function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  renderer.resize(dpr);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();
refreshToolbar();
refreshChallenge();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!input.paused) {
    acc += dt * timeScale;
    while (acc >= STEP) {
      input.applyGrab(STEP);
      world.step(STEP);
      acc -= STEP;
    }
  }
  renderer.draw(world, input.ghost, input.grabbed ? { x: input.mouse.x, y: input.mouse.y, px: input.grabbed.x, py: input.grabbed.y } : null, world.time);
  refreshHud();
  requestAnimationFrame(frame);
}

if (shotName) {
  // Deterministic screenshot: stage the scene, draw one frame, stop.
  input.tool = 'build';
  stageShot(shotName, world, input);
  renderer.draw(world, input.ghost, null, world.time);
  refreshHud();
  refreshChallenge();
  document.title = `Tumbleworks — shot ${shotName}`;
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}

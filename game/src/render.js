// All canvas drawing for Tumbleworks. The world is drawn in layers — sky,
// hills, terrain, bodies, effects — on a fixed 1280x800 playfield. Materials
// are procedural: wood grain, metal rivets and rubber highlights are drawn
// with the canvas, so the game ships no image files at all.

import { CHALLENGES, COLORS, WORLD } from './config.js';
import { PLATFORM } from './world.js';
import { mulberry32 } from './random.js';

const clouds = [];
{
  const rng = mulberry32(777);
  for (let i = 0; i < 7; i += 1) {
    clouds.push({ x: rng() * 1280, y: 40 + rng() * 150, s: 0.6 + rng() * 0.9, v: 4 + rng() * 7 });
  }
}

function lerpColor(c1, c2, t) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t),
  ];
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function css(rgb, a = 1) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stressView = false;
    this.time = 0;
  }

  resize(dpr) {
    const w = WORLD.width;
    const h = WORLD.height;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(world, ghost, grab, time) {
    this.time = time;
    const ctx = this.ctx;
    ctx.save();
    if (world.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    this.drawSky(ctx, time);
    this.drawTerrain(ctx, world, time);
    this.drawStar(ctx, world);
    for (const body of world.bodies) this.drawBody(ctx, body, world);
    this.drawEffects(ctx, world);
    if (ghost) this.drawGhost(ctx, ghost);
    if (grab) this.drawGrab(ctx, grab);
    ctx.restore();
  }

  drawSky(ctx, time) {
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    g.addColorStop(0, COLORS.skyTop);
    g.addColorStop(0.55, COLORS.skyMid);
    g.addColorStop(1, COLORS.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, WORLD.width + 40, WORLD.height + 40);
    // Low sun, upper right.
    const sg = ctx.createRadialGradient(1080, 130, 10, 1080, 130, 130);
    sg.addColorStop(0, 'rgba(255,217,138,0.95)');
    sg.addColorStop(0.35, 'rgba(255,190,110,0.45)');
    sg.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(900, -40, 360, 360);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(1080, 130, 42, 0, Math.PI * 2);
    ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (const c of clouds) {
      const x = ((c.x + time * c.v) % 1400) - 60;
      this.cloud(ctx, x, c.y, c.s);
    }
    // Distant hills.
    ctx.fillStyle = COLORS.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, 740);
    for (let x = 0; x <= 1280; x += 80) {
      ctx.lineTo(x, 660 + Math.sin(x * 0.004 + 1.7) * 34);
    }
    ctx.lineTo(1280, 740);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.hillNear;
    ctx.beginPath();
    ctx.moveTo(0, 740);
    for (let x = 0; x <= 1280; x += 80) {
      ctx.lineTo(x, 700 + Math.sin(x * 0.006 + 4.2) * 26);
    }
    ctx.lineTo(1280, 740);
    ctx.closePath();
    ctx.fill();
  }

  cloud(ctx, x, y, s) {
    ctx.beginPath();
    ctx.ellipse(x, y, 52 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 34 * s, y + 6 * s, 38 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 36 * s, y + 8 * s, 34 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTerrain(ctx, world, time) {
    const { groundY, gapStart, gapEnd } = WORLD;
    // Dirt below the grass line, both banks.
    ctx.fillStyle = COLORS.dirt;
    ctx.fillRect(0, groundY, gapStart, WORLD.height - groundY);
    ctx.fillRect(gapEnd, groundY, WORLD.width - gapEnd, WORLD.height - groundY);
    ctx.fillStyle = COLORS.dirtDark;
    ctx.fillRect(0, groundY + 26, gapStart, 10);
    ctx.fillRect(gapEnd, groundY + 26, WORLD.width - gapEnd, 10);
    // Grass caps.
    ctx.fillStyle = COLORS.grass;
    ctx.fillRect(0, groundY - 6, gapStart, 12);
    ctx.fillRect(gapEnd, groundY - 6, WORLD.width - gapEnd, 12);
    ctx.fillStyle = '#6fb557';
    for (let x = 8; x < gapStart; x += 34) ctx.fillRect(x, groundY - 12, 4, 8);
    for (let x = gapEnd + 8; x < WORLD.width; x += 34) ctx.fillRect(x, groundY - 12, 4, 8);
    // The pit: dark water with a slow shimmer.
    const wg = ctx.createLinearGradient(0, groundY, 0, WORLD.height);
    wg.addColorStop(0, '#3a8ab0');
    wg.addColorStop(1, '#1d4a66');
    ctx.fillStyle = wg;
    ctx.fillRect(gapStart, groundY, gapEnd - gapStart, WORLD.height - groundY);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const y = groundY + 22 + i * 18;
      ctx.beginPath();
      for (let x = gapStart + 4; x < gapEnd - 4; x += 12) {
        ctx.lineTo(x, y + Math.sin(x * 0.09 + time * 2 + i * 2) * 3);
      }
      ctx.stroke();
    }
    // The stone platform.
    ctx.fillStyle = '#8b8f96';
    ctx.fillRect(PLATFORM.x1, PLATFORM.y1, PLATFORM.x2 - PLATFORM.x1, WORLD.height - PLATFORM.y1);
    ctx.fillStyle = '#a9adb4';
    ctx.fillRect(PLATFORM.x1, PLATFORM.y1, PLATFORM.x2 - PLATFORM.x1, 14);
    ctx.fillStyle = '#6e7278';
    for (let x = PLATFORM.x1 + 10; x < PLATFORM.x2 - 10; x += 34) {
      ctx.fillRect(x, PLATFORM.y1 + 26, 22, 4);
    }
    void world;
  }

  drawStar(ctx, world) {
    if (world.challengeId !== 'tower') return;
    const star = CHALLENGES[0].star;
    const pulse = 1 + Math.sin(this.time * 3) * 0.08;
    ctx.save();
    ctx.translate(star.x, star.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(255,217,74,0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, star.r + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.star;
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? 30 : 13;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // Hold progress ring while a part touches the star.
    if (world.challengeHold > 0 && !world.challengeWon) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r + 24, -Math.PI / 2, -Math.PI / 2 + (world.challengeHold / 1) * Math.PI * 2);
      ctx.stroke();
    }
  }

  drawBody(ctx, body, world) {
    switch (body.kind) {
      case 'crate':
        this.drawCrate(ctx, body, false);
        break;
      case 'target':
        this.drawCrate(ctx, body, true);
        break;
      case 'plank':
        this.drawPlank(ctx, body);
        break;
      case 'ball':
        this.drawBall(ctx, body, COLORS.rubber, COLORS.rubberDark);
        break;
      case 'steel':
        this.drawBall(ctx, body, COLORS.metal, COLORS.metalDark);
        break;
      case 'wheel':
        this.drawWheel(ctx, body);
        break;
      case 'rope':
        this.drawRope(ctx, body);
        break;
      case 'spring':
        this.drawSpring(ctx, body);
        break;
      case 'bomb':
        this.drawBomb(ctx, body);
        break;
      case 'wrecker':
        this.drawWrecker(ctx, body);
        break;
      case 'anchor':
        this.drawAnchor(ctx, body);
        break;
      default:
        break;
    }
    if (this.stressView) this.drawStress(ctx, body);
  }

  drawCrate(ctx, body, isTarget) {
    const [tl, tr, br, bl] = body.particles;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    const base = isTarget ? COLORS.target : COLORS.wood;
    const dark = isTarget ? COLORS.targetDark : COLORS.woodDark;
    ctx.fillStyle = base;
    ctx.fill();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Cross brace, so a crate reads as built, not flat.
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(br.x, br.y);
    ctx.moveTo(tr.x, tr.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Corner nails.
    ctx.fillStyle = dark;
    for (const p of [tl, tr, br, bl]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (isTarget) {
      // A white exclamation mark so the goal reads at a glance.
      const cx = (tl.x + tr.x + br.x + bl.x) / 4;
      const cy = (tl.y + tr.y + br.y + bl.y) / 4;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', cx, cy);
    }
  }

  drawPlank(ctx, body) {
    const [a, b] = body.particles;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const nx = (-dy / len) * 7;
    const ny = (dx / len) * 7;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx, b.y + ny);
    ctx.lineTo(b.x - nx, b.y - ny);
    ctx.lineTo(a.x - nx, a.y - ny);
    ctx.closePath();
    ctx.fillStyle = COLORS.woodLight;
    ctx.fill();
    ctx.strokeStyle = COLORS.woodDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Grain line down the middle.
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = 'rgba(138,90,40,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  drawBall(ctx, body, fill, dark) {
    const p = body.particles[0];
    const r = body.radius;
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.18, fill);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (body.kind === 'steel') {
      // Rivets around the rim.
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a) * r * 0.62, p.y + Math.sin(a) * r * 0.62, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Rubber seam.
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.55, 0.4, 2.6);
      ctx.stroke();
    }
  }

  drawWheel(ctx, body) {
    const p = body.particles[0];
    const r = body.radius;
    ctx.fillStyle = '#2e3138';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.metalDark;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    // Spokes rotate with the roll.
    ctx.strokeStyle = '#5f6d7a';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i += 1) {
      const a = body.spin + (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * r * 0.9, p.y + Math.sin(a) * r * 0.9);
      ctx.stroke();
    }
    ctx.fillStyle = '#e8b13c';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawRope(ctx, body) {
    const pts = body.particles;
    ctx.strokeStyle = COLORS.rope;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  drawSpring(ctx, body) {
    const [a, b] = body.particles;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    ctx.strokeStyle = COLORS.spring;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    const coils = 7;
    for (let i = 1; i < coils; i += 1) {
      const t = i / coils;
      const off = (i % 2 === 0 ? -1 : 1) * 9;
      ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = '#888888';
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBomb(ctx, body) {
    const p = body.particles[0];
    const r = body.radius;
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, '#5a5e68');
    g.addColorStop(1, COLORS.bomb);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Fuse: a short sparking stub.
    ctx.strokeStyle = '#8a5a28';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r + 2);
    ctx.quadraticCurveTo(p.x + 8, p.y - r - 12, p.x + 16, p.y - r - 8);
    ctx.stroke();
    const flick = body.lit ? 1 : 0.5 + Math.sin(this.time * 9) * 0.5;
    ctx.fillStyle = `rgba(255,${Math.round(140 + 90 * flick)},40,${0.5 + 0.5 * flick})`;
    ctx.beginPath();
    ctx.arc(p.x + 16, p.y - r - 8, body.lit ? 6 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (body.lit) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.max(0, body.fuse).toFixed(1), p.x, p.y - r - 16);
    }
  }

  drawWrecker(ctx, body) {
    const pts = body.particles;
    // Chain.
    ctx.strokeStyle = '#4a4f58';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    const ball = pts[pts.length - 1];
    const r = body.radius;
    const g = ctx.createRadialGradient(ball.x - r * 0.35, ball.y - r * 0.4, r * 0.1, ball.x, ball.y, r);
    g.addColorStop(0, '#8b939e');
    g.addColorStop(1, '#3c414b');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#22242a';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Spikes, so it reads as a wrecker at a glance.
    ctx.fillStyle = '#22242a';
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const sx = ball.x + Math.cos(a) * r;
      const sy = ball.y + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a - 0.22) * 7, sy + Math.sin(a - 0.22) * 7);
      ctx.lineTo(sx + Math.cos(a) * 15, sy + Math.sin(a) * 15);
      ctx.lineTo(sx + Math.cos(a + 0.22) * 7, sy + Math.sin(a + 0.22) * 7);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawAnchor(ctx, body) {
    const p = body.particles[0];
    ctx.fillStyle = '#ffd94a';
    ctx.strokeStyle = '#8a6d00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8a6d00';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Stress view: tint each link green-to-red by how stretched it is. */
  drawStress(ctx, body) {
    for (const c of body.constraints) {
      if (c.kind === 'rope' || c.kind === 'chain') continue;
      const s = Math.min(1, c.strain * 4);
      if (s < 0.08) continue;
      const col = lerpColor([80, 200, 90], [230, 60, 40], s);
      ctx.strokeStyle = css(col, 0.35 + s * 0.55);
      ctx.lineWidth = 3 + s * 5;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      ctx.lineTo(c.b.x, c.b.y);
      ctx.stroke();
    }
  }

  drawGhost(ctx, ghost) {
    const { kind, x, y, angle, valid } = ghost;
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = valid ? 'rgba(255,255,255,0.9)' : 'rgba(255,80,60,0.95)';
    ctx.fillStyle = valid ? 'rgba(255,255,255,0.22)' : 'rgba(255,80,60,0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (kind === 'crate') {
      ctx.fillRect(-28, -28, 56, 56);
      ctx.strokeRect(-28, -28, 56, 56);
    } else if (kind === 'plank') {
      ctx.fillRect(-75, -7, 150, 14);
      ctx.strokeRect(-75, -7, 150, 14);
    } else if (kind === 'ball' || kind === 'steel' || kind === 'wheel' || kind === 'bomb') {
      const r = kind === 'wheel' ? 30 : kind === 'steel' ? 24 : kind === 'bomb' ? 20 : 22;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'wrecker') {
      ctx.beginPath();
      ctx.arc(0, 26, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -170);
      ctx.stroke();
    } else if (kind === 'anchor') {
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    // Placement hint line to the ground.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, WORLD.groundY);
    ctx.stroke();
    ctx.restore();
  }

  drawGrab(ctx, grab) {
    const { x, y, px, py } = grab;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawEffects(ctx, world) {
    for (const e of world.effects) {
      const t = e.life / e.maxLife;
      if (e.kind === 'dust') {
        ctx.fillStyle = `rgba(190,170,140,${0.5 * t})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size * (1.6 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'debris') {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.rot);
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.fillStyle = e.color;
        ctx.fillRect(-e.size / 2, -e.size / 2, e.size, e.size * 0.6);
        ctx.restore();
      } else if (e.kind === 'ring') {
        const r = (e.maxR ?? 120) * (1 - t);
        ctx.strokeStyle = `rgba(255,180,80,${0.8 * t})`;
        ctx.lineWidth = 4 * t + 1;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.kind === 'flash') {
        ctx.fillStyle = `rgba(255,240,200,${0.85 * t})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 60 * (1 - t) + 20, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'popup') {
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 2);
        ctx.font = 'bold 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(e.text, e.x, e.y);
        ctx.fillStyle = '#ffe9a8';
        ctx.fillText(e.text, e.x, e.y);
        ctx.restore();
      }
    }
  }
}

export { hexRgb };

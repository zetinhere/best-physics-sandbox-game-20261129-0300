// Mouse, touch and keyboard input for Tumbleworks. The canvas owns the
// playfield; the toolbar and buttons are DOM, wired by main.js. Input keeps
// the tool state (which part, which tool, the ghost preview, a grabbed point
// and a half-finished rope) and hands the world clean actions.

import { PARTS, WORLD } from './config.js';
import { footprint, makeRope, makeSpring } from './parts.js';
import { Constraint } from './physics.js';

export class Input {
  constructor(canvas, world, sounds) {
    this.canvas = canvas;
    this.world = world;
    this.sounds = sounds;
    // Tool state.
    this.tool = 'build';
    this.partKind = 'crate';
    this.angle = 0;
    this.mouse = { x: 640, y: 400, down: false };
    this.mouseVel = { x: 0, y: 0 };
    this.ghost = null;
    this.grabbed = null;
    this.grabOffset = { x: 0, y: 0 };
    this.ropeStart = null; // {x, y, particle} for rope/spring two-click links
    this.linkKind = null;
    this.paused = false;
    this.onAction = null; // (action, detail) hook main.js listens to
    this.bind(canvas);
  }

  bind(canvas) {
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => {
      this.mouse.down = false;
      this.ghost = null;
      this.releaseGrab();
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.angle += (e.deltaY > 0 ? 1 : -1) * (Math.PI / 12);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const body = this.bodyAt(e);
      if (body && !body.prop) {
        this.world.pushUndo();
        this.world.removeBody(body);
        this.sounds.pop(300);
      }
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  toLocal(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = WORLD.width / rect.width;
    const scaleY = WORLD.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  onMove(e) {
    const p = this.toLocal(e);
    this.mouseVel.x = p.x - this.mouse.x;
    this.mouseVel.y = p.y - this.mouse.y;
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    if (this.tool === 'build' && this.partKind !== 'rope' && this.partKind !== 'spring') {
      this.ghost = { kind: this.partKind, x: p.x, y: p.y, angle: this.angle, valid: p.y > 30 && p.y < WORLD.groundY + 40 };
    } else if (this.tool === 'build' && this.ropeStart) {
      this.ghost = { kind: 'link', x: p.x, y: p.y, angle: 0, valid: true, from: this.ropeStart };
    } else {
      this.ghost = null;
    }
  }

  onDown(e) {
    this.sounds.ensure();
    const p = this.toLocal(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.mouse.down = true;
    if (e.button === 2) return;
    if (this.tool === 'build') {
      if (this.partKind === 'rope' || this.partKind === 'spring') {
        this.onLinkClick(p);
        return;
      }
      const body = this.world.placePart(this.partKind, p.x, p.y, this.angle);
      if (body) {
        this.sounds.pop(this.partKind === 'bomb' ? 220 : 520);
        if (this.onAction) this.onAction('place', { kind: this.partKind });
      }
      return;
    }
    if (this.tool === 'grab') {
      // A bomb goes off when grabbed: the obvious way to set one off.
      const body = this.bodyAt(e);
      if (body && body.kind === 'bomb') {
        this.world.detonate(body);
        this.sounds.boom();
        return;
      }
      const hit = this.nearestParticle(p.x, p.y, 34);
      if (hit) {
        this.grabbed = hit;
        this.grabOffset.x = hit.x - p.x;
        this.grabOffset.y = hit.y - p.y;
      }
      return;
    }
    if (this.tool === 'delete') {
      const body = this.bodyAt(e);
      if (body && !body.prop) {
        this.world.pushUndo();
        this.world.removeBody(body);
        this.sounds.pop(300);
        if (this.onAction) this.onAction('delete', { kind: body.kind });
      }
      return;
    }
    if (this.tool === 'pin') {
      const hit = this.nearestParticle(p.x, p.y, 34);
      if (hit) {
        hit.pinned = !hit.pinned;
        hit.invMass = hit.pinned ? 0 : 1;
        this.sounds.pop(hit.pinned ? 700 : 420);
        if (this.onAction) this.onAction('pin', { pinned: hit.pinned });
      }
    }
  }

  onUp() {
    this.mouse.down = false;
    this.releaseGrab();
  }

  releaseGrab() {
    this.grabbed = null;
  }

  /** Move the grabbed point with the pointer, keeping its throw velocity. */
  applyGrab(dt) {
    if (!this.grabbed) return;
    const p = this.grabbed;
    const tx = this.mouse.x + this.grabOffset.x;
    const ty = this.mouse.y + this.grabOffset.y;
    // Strong spring toward the pointer: the point follows, and a fast flick
    // throws the body.
    const k = 0.55;
    const nx = p.x + (tx - p.x) * k;
    const ny = p.y + (ty - p.y) * k;
    p.px = nx - (this.mouseVel.x * 0.9 + (nx - p.x)) * 0.9;
    p.py = ny - (this.mouseVel.y * 0.9 + (ny - p.y)) * 0.9;
    p.x = nx;
    p.y = ny;
    this.mouseVel.x *= 0.82;
    this.mouseVel.y *= 0.82;
    void dt;
  }

  /** Rope/spring placement: two clicks, each snapping to the nearest point. */
  onLinkClick(p) {
    const snap = this.nearestParticle(p.x, p.y, 46);
    const point = snap ? { x: snap.x, y: snap.y, particle: snap } : { x: p.x, y: p.y, particle: null };
    if (!this.ropeStart) {
      this.ropeStart = point;
      this.linkKind = this.partKind;
      this.sounds.pop(600);
      return;
    }
    const a = this.ropeStart;
    const b = point;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist < 24) {
      this.ropeStart = null;
      return;
    }
    this.world.pushUndo();
    if (this.linkKind === 'rope') {
      const body = makeRope(a.x, a.y, b.x, b.y, Math.max(6, Math.min(16, Math.round(dist / 26))));
      if (a.particle) weld(body.particles[0], a.particle, this.world);
      if (b.particle) weld(body.particles[body.particles.length - 1], b.particle, this.world);
      this.world.addBody(body);
    } else {
      const body = makeSpring(a.x, a.y, b.x, b.y);
      if (a.particle) weld(body.particles[0], a.particle, this.world);
      if (b.particle) weld(body.particles[1], b.particle, this.world);
      this.world.addBody(body);
    }
    this.world.partsPlaced += 1;
    this.world.score += 5;
    this.sounds.pop(760);
    this.ropeStart = null;
    this.linkKind = null;
    if (this.onAction) this.onAction('place', { kind: this.linkKind ?? 'link' });
  }

  nearestParticle(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const body of this.world.bodies) {
      for (const p of body.particles) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
    return best;
  }

  bodyAt(e) {
    const p = this.toLocal(e);
    let best = null;
    let bestD = 60;
    for (const body of this.world.bodies) {
      for (const pt of body.particles) {
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        const reach = (body.kind === 'crate' || body.kind === 'target') ? 44 : (body.radius ?? 12) + 14;
        if (d < Math.min(bestD, reach)) {
          bestD = d;
          best = body;
        }
      }
    }
    return best;
  }

  selectPart(kind) {
    this.partKind = kind;
    this.tool = 'build';
    this.ropeStart = null;
    this.angle = 0;
    this.sounds.click();
  }

  selectTool(tool) {
    this.tool = tool;
    this.ropeStart = null;
    this.sounds.click();
  }

  onKey(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    const partIndex = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].indexOf(k);
    if (partIndex >= 0 && partIndex < PARTS.length) {
      this.selectPart(PARTS[partIndex].kind);
      if (this.onAction) this.onAction('select', { kind: PARTS[partIndex].kind });
      return;
    }
    if (k === 'r') this.angle += Math.PI / 12;
    else if (k === 'g') this.selectTool('grab');
    else if (k === 'x') this.selectTool('delete');
    else if (k === 'p') this.selectTool('pin');
    else if (k === ' ') {
      e.preventDefault();
      this.paused = !this.paused;
      if (this.onAction) this.onAction('pause', { paused: this.paused });
    } else if (k === 'u') {
      if (this.world.undo()) this.sounds.pop(500);
    } else if (k === 'm') {
      if (this.onAction) this.onAction('mute', {});
    } else if (k === 's') {
      if (this.onAction) this.onAction('stress', {});
    }
    void footprint;
  }
}

// Welding two points together with a short stiff link, so a rope end holds
// the body it was tied to.
function weld(a, b, world) {
  if (a === b) return;
  const link = new Constraint(a, b, { rest: Math.hypot(b.x - a.x, b.y - a.y), stiffness: 1, breakStrain: 0.3, kind: 'weld' });
  world.engine.addConstraint(link);
}

// Renderer. The sea floor and the water are drawn on the GPU (ocean-gl.js);
// everything that lives and moves is drawn on a 2D canvas above it. The world
// is drawn exactly once, shores and all. Beyond it is the dark margin of the
// chart, with a grid reference along its edges.
import { SceneGL } from './scene-gl.js?v=202612230113';
import { Bodies, speciesLook } from './bodies.js?v=202612230113';
import { spring, ease } from './motion.js?v=202612230113';

const TAU = Math.PI * 2;
const MAX_ZOOM = 16;
const HAB_SEAGRASS = 2;
const GRID_COLS = 10;

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.cam = { x: world.W / 2, y: world.H / 2, zoom: 1 };
    this.zoomTarget = null; // {zoom, sx, sy} for smooth zooming around an anchor
    this.zoomV = 0; // speed of the zoom (in log zoom per second)
    this.flight = null; // {x, y}: where the camera is flying to
    this.vx = 0; // speed of the camera, world px per second
    this.vy = 0;
    this.dragging = false;
    this.lastUpdate = 0;
    this.effects = [];
    this.glowCache = new Map(); // hue bucket -> pre-rendered glow sprite
    this.insets = { left: 0, top: 0, right: 0, bottom: 0 };
    this.bodies = new Bodies();
    this.showTemp = false;
    this.showContours = false;
    // the GPU layer goes behind the 2D canvas
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.id = 'ocean';
    this.glCanvas.setAttribute('aria-hidden', 'true');
    canvas.parentNode.insertBefore(this.glCanvas, canvas);
    try {
      this.gl = new SceneGL(this.glCanvas);
    } catch (err) {
      console.warn('tidepool: drawing the sea floor without WebGL2', err);
      this.gl = null;
      this.glCanvas.remove();
    }
    // marine snow: specks drifting at two depths, in screen space with parallax
    this.snow = [];
    for (let i = 0; i < 220; i++) this.snow.push({ x: Math.random(), y: Math.random(), k: i < 120 ? 0.55 + Math.random() * 0.3 : 1.25 + Math.random() * 0.35, s: Math.random() });
    this.t0 = performance.now();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.calm = mq.matches;
    mq.addEventListener('change', () => (this.calm = mq.matches));
    this.resize();
  }

  setWorld(world) {
    this.world = world;
    this.cam.x = world.W / 2;
    this.cam.y = world.H / 2;
    this.halt();
    this.effects.length = 0;
    this.tufts = null;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.dpr = dpr;
    this.vw = r.width;
    this.vh = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    if (this.gl) this.gl.resize(r.width, r.height, dpr);
    this.updateCentre();
    this.cam.zoom = this.clamp(this.cam.zoom);
  }

  // Screen area not covered by UI panels. The camera centres on it, so a
  // followed creature never hides behind a panel and the whole sea fits.
  setInsets(insets) {
    this.insets = insets;
    this.updateCentre();
  }
  updateCentre() {
    const i = this.insets;
    this.safeW = Math.max(100, this.vw - i.left - i.right);
    this.safeH = Math.max(100, this.vh - i.top - i.bottom);
    this.goalCx = i.left + this.safeW / 2;
    this.goalCy = i.top + this.safeH / 2;
    if (!this.lastUpdate || this.calm) {
      this.cx = this.goalCx;
      this.cy = this.goalCy;
    }
  }

  // zoom at which the whole world fits in the safe area, with its chart margin
  fitZoom() {
    return Math.min(this.safeW / this.world.W, this.safeH / this.world.H) * 0.92;
  }
  coverZoom() {
    return Math.max(this.safeW / this.world.W, this.safeH / this.world.H);
  }
  minZoom() {
    return this.fitZoom();
  }
  clamp(z) {
    return Math.min(MAX_ZOOM, Math.max(this.minZoom(), z));
  }
  // keep the camera over the world: it may show a little of the margin, never wander off
  clampCam() {
    const w = this.world, z = this.cam.zoom;
    const halfW = this.safeW / 2 / z, halfH = this.safeH / 2 / z;
    const m = this.bare ? 0 : 90 / z; // (watching: no margin at all)
    this.cam.x = halfW * 2 >= w.W + 2 * m ? w.W / 2 : Math.min(w.W - halfW + m, Math.max(halfW - m, this.cam.x));
    this.cam.y = halfH * 2 >= w.H + 2 * m ? w.H / 2 : Math.min(w.H - halfH + m, Math.max(halfH - m, this.cam.y));
  }

  // world <-> screen (no wrapping: there is one world on screen)
  toScreenX(x) {
    return (x - this.cam.x) * this.cam.zoom + this.cx;
  }
  toScreenY(y) {
    return (y - this.cam.y) * this.cam.zoom + this.cy;
  }
  toWorld(sx, sy) {
    const w = this.world;
    const x = (sx - this.cx) / this.cam.zoom + this.cam.x;
    const y = (sy - this.cy) / this.cam.zoom + this.cam.y;
    return [Math.max(0, Math.min(w.W, x)), Math.max(0, Math.min(w.H, y))];
  }
  // is a screen point over the world (not the margin)?
  insidePool(sx, sy) {
    if (sx === undefined) return true;
    const x = (sx - this.cx) / this.cam.zoom + this.cam.x;
    const y = (sy - this.cy) / this.cam.zoom + this.cam.y;
    return x >= 0 && y >= 0 && x <= this.world.W && y <= this.world.H;
  }

  // The sea sticks to the finger while it is dragged, and glides on when let go.
  grab() {
    this.halt();
    this.dragging = true;
    this.moves = [];
  }
  pan(dxScreen, dyScreen) {
    const dx = -dxScreen / this.cam.zoom, dy = -dyScreen / this.cam.zoom;
    this.cam.x += dx;
    this.cam.y += dy;
    this.flight = null;
    (this.moves || (this.moves = [])).push([performance.now(), dx, dy]);
    if (this.moves.length > 40) this.moves.shift();
    this.clampCam();
  }
  release() {
    this.dragging = false;
    const now = performance.now();
    let dx = 0, dy = 0, t0 = now;
    for (const [t, x, y] of this.moves || []) {
      if (now - t > 90) continue;
      t0 = Math.min(t0, t);
      dx += x;
      dy += y;
    }
    this.moves = [];
    const dt = Math.max(0.03, (now - t0) / 1000);
    if (this.calm || Math.hypot(dx, dy) * this.cam.zoom < 6) return;
    this.vx = dx / dt;
    this.vy = dy / dt;
  }
  // stop whatever the camera was doing
  halt() {
    this.flight = null;
    this.zoomTarget = null;
    this.zoomV = this.vx = this.vy = 0;
  }
  // glide to a place
  flyTo(x, y) {
    this.flight = { x, y };
  }
  userClamp(z) {
    return this.clamp(z);
  }
  // instant zoom keeping the world point under (sx, sy) fixed
  zoomAt(sx, sy, factor) {
    this.setZoomAround(sx, sy, this.userClamp(this.cam.zoom * factor));
    this.zoomTarget = null;
  }
  setZoomAround(sx, sy, z) {
    const [wx, wy] = this.toWorldUnwrapped(sx, sy);
    this.cam.zoom = z;
    this.cam.x = wx - (sx - this.cx) / z;
    this.cam.y = wy - (sy - this.cy) / z;
    this.clampCam();
  }
  toWorldUnwrapped(sx, sy) {
    return [(sx - this.cx) / this.cam.zoom + this.cam.x, (sy - this.cy) / this.cam.zoom + this.cam.y];
  }
  // smooth zoom: accumulate into a target that the frame loop eases toward
  zoomSmooth(sx, sy, factor) {
    const base = this.zoomTarget ? this.zoomTarget.zoom : this.cam.zoom;
    this.zoomTarget = { zoom: this.userClamp(base * factor), sx, sy };
  }
  zoomTo(z, sx = this.cx, sy = this.cy) {
    this.zoomTarget = { zoom: this.clamp(z), sx, sy };
  }
  fit() {
    this.zoomTo(this.fitZoom());
    this.flyTo(this.world.W / 2, this.world.H / 2);
  }
  // Move the camera: springs that start from its present speed and never
  // overshoot, so any movement can be redirected midway without a jolt.
  // The flight from one creature to another: out, across and in again, along the
  // smoothest path there is (van Wijk and Nuij, 2003), so that the picture moves
  // evenly all the way. It aims at where its goal is now, not where it was.
  travel(to, dt) {
    const p = this.trip, W = Math.max(300, this.safeW), R = 1.4;
    if (this.zoomTarget) {
      p.z1 = this.zoomTarget.zoom; // (a zoom asked for on the way is where it ends)
      this.zoomTarget = null;
      this.zoomV = 0;
    }
    const dx = to.x - p.x, dy = to.y - p.y, d = Math.max(1, Math.hypot(dx, dy)), w0 = W / p.z0, w1 = W / p.z1;
    const r0 = Math.asinh(-(w1 * w1 - w0 * w0 + R ** 4 * d * d) / (2 * w0 * R * R * d)), r1 = Math.asinh(-(w1 * w1 - w0 * w0 - R ** 4 * d * d) / (2 * w1 * R * R * d));
    const S = (r1 - r0) / R;
    p.t += dt / Math.min(2.6, Math.max(1.2, S * 0.4));
    const t = Math.min(1, p.t), s = S * t * t * t * (t * (t * 6 - 15) + 10);
    const f = Math.min(1, ((w0 / (R * R)) * (Math.cosh(r0) * Math.tanh(R * s + r0) - Math.sinh(r0))) / d);
    const x = p.x + dx * f, y = p.y + dy * f;
    if (dt > 0) (this.vx = (x - this.cam.x) / dt), (this.vy = (y - this.cam.y) / dt);
    this.cam.x = x;
    this.cam.y = y;
    this.cam.zoom = this.clamp((W / w0) * (Math.cosh(R * s + r0) / Math.cosh(r0)));
    if (t >= 1) this.trip = null;
  }

  update(followed, key = null) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    // panels came or went: the view glides to the middle of what is left
    this.cx += (this.goalCx - this.cx) * ease(dt, 0.16);
    this.cy += (this.goalCy - this.cy) * ease(dt, 0.16);
    const calm = this.calm; // reduced motion: arrive at once
    // someone else to follow, a good way off: fly there
    if (key !== this.followKey) {
      this.followKey = key;
      this.trip = null;
      if (followed && !calm) {
        const far = (Math.hypot(followed.x - this.cam.x, followed.y - this.cam.y) * this.cam.zoom) / Math.max(300, this.safeW);
        if (far > 0.6) this.trip = { x: this.cam.x, y: this.cam.y, z0: this.cam.zoom, z1: this.cam.zoom, t: 0 };
      }
    }
    const t = this.trip ? null : this.zoomTarget;
    if (t) {
      // zooming is even to the eye when the logarithm of the zoom moves evenly
      const s = { x: Math.log(this.cam.zoom), v: this.zoomV };
      const goal = Math.log(t.zoom);
      if (calm) s.x = goal;
      else spring(s, goal, 11, dt);
      this.zoomV = s.v;
      const done = Math.abs(s.x - goal) < 0.0008 && Math.abs(s.v) < 0.01;
      const z = done ? t.zoom : Math.exp(s.x);
      if (followed || this.flight) this.cam.zoom = z; // (around the middle of the view)
      else this.setZoomAround(t.sx, t.sy, z);
      if (done || calm) {
        this.zoomTarget = null;
        this.zoomV = 0;
      }
    }
    const goal = followed || this.flight;
    if (this.trip) {
      this.travel(followed, dt);
      return;
    }
    if (goal && calm) {
      this.cam.x = goal.x;
      this.cam.y = goal.y;
      if (!followed) this.flight = null;
    } else if (goal) {
      const sx = { x: this.cam.x, v: this.vx }, sy = { x: this.cam.y, v: this.vy };
      // a long way to go is taken slowly: a sea rushing past is unpleasant
      const screens = (Math.hypot(goal.x - sx.x, goal.y - sy.x) * this.cam.zoom) / Math.max(300, this.safeW);
      const om = 6 / (1 + Math.max(0, screens - 0.4) * 0.9);
      // The spring trails a steady swimmer by 2v/om. A little of that is pleasant;
      // on a small screen, close up, it would trail off the edge: aim ahead by the rest.
      const L = this.lead || (this.lead = { x: goal.x, y: goal.y, vx: 0, vy: 0 });
      const mx = (goal.x - L.x) / Math.max(dt, 0.001), my = (goal.y - L.y) / Math.max(dt, 0.001);
      if (L.key !== key || Math.hypot(mx, my) > 900) (L.vx = L.vy = 0), (L.key = key); // (another one, not a leap)
      else (L.vx += (mx - L.vx) * ease(dt, 0.25)), (L.vy += (my - L.vy) * ease(dt, 0.25));
      (L.x = goal.x), (L.y = goal.y);
      const lag = (Math.hypot(L.vx, L.vy) * this.cam.zoom * 2) / 6;
      const ahead = lag > 0 ? (Math.max(0, lag - 0.1 * Math.min(this.safeW, this.safeH)) / lag) * (2 / 6) : 0;
      spring(sx, goal.x + L.vx * ahead, Math.max(1.1, om), dt);
      spring(sy, goal.y + L.vy * ahead, Math.max(1.1, om), dt);
      this.cam.x = sx.x;
      this.cam.y = sy.x;
      this.vx = sx.v;
      this.vy = sy.v;
      if (!followed && Math.hypot(goal.x - sx.x, goal.y - sy.x) * this.cam.zoom < 0.3) {
        this.flight = null;
        this.vx = this.vy = 0;
      }
    } else if (!this.dragging && (this.vx || this.vy)) {
      // gliding on after a drag, slowed by the water
      this.cam.x += this.vx * dt;
      this.cam.y += this.vy * dt;
      const k = 1 - ease(dt, 0.32);
      this.vx *= k;
      this.vy *= k;
      if (Math.hypot(this.vx, this.vy) * this.cam.zoom < 3) this.vx = this.vy = 0;
    }
  }
  addEffect(kind, x, y, r) {
    if (this.effects.length < 60) this.effects.push({ kind, x, y, r, t0: performance.now(), life: kind === 'meteor' ? 2200 : kind === 'feed' ? 1600 : 1400 });
  }

  draw(selected, hoverSpecies) {
    let goal = selected;
    // of the dead: the body, or whoever swallowed it
    if (goal && !goal.alive && !goal.isBody && goal.eater && goal.eater.alive) goal = goal.eater;
    const other = goal && goal.alive && (goal.strike === 3 || goal.strike === 4) && this.world.byId && this.world.byId.get(goal.strikeWith);
    if (other) goal = { x: (goal.x + other.x) / 2, y: (goal.y + other.y) / 2 }; // a catch: both in view
    this.update(goal, selected ? selected.id : null);
    this.clampCam();
    const { ctx, world: w, cam, vw, vh, dpr } = this;
    const now = performance.now();
    const time = (now - this.t0) / 1000;
    const light = w.terrain ? w.light : 1;
    const visible = (sx, sy, m) => sx > -m && sx < vw + m && sy > -m && sy < vh + m;
    this.effects = this.effects.filter((e) => now - e.t0 < e.life);
    let drawn = false;
    if (this.gl) {
      drawn = this.gl.draw(
        {
          camX: cam.x, camY: cam.y, zoom: cam.zoom, cx: this.cx, cy: this.cy, vw, vh, W: w.W, H: w.H, time: this.calm ? time * 0.35 : time,
          light, dusk: w.terrain ? 1 - Math.abs(2 * light - 1) : 0, ocean: !!w.terrain, showTemp: this.showTemp, contours: this.showContours,
        },
        w,
        { selected, hover: hoverSpecies, effects: this.effects },
      );
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    if (drawn) {
      // the GPU drew the sea; only the viewer's marks go on this canvas
      if (this.bare) return; // watching: nothing but the sea
      if (this.showSenses && selected && selected.alive && selected.genome.sense) this.drawSenses(selected);
      if (this.showFrame && selected && selected.alive) this.drawRing(selected);
      this.drawFrame();
      return;
    }
    // without WebGL2: a simpler picture
    this.drawFloorFallback(ctx);
    this.drawScene(this.bare ? null : selected, hoverSpecies, visible, time, light);
    if (!this.bare) this.drawFrame();
    this.drawEffects();
  }

  // Without WebGL2: the sea floor as one image, worked out once per world.
  drawFloorFallback(ctx) {
    const w = this.world;
    const x0 = this.toScreenX(0), y0 = this.toScreenY(0), sw = w.W * this.cam.zoom, sh = w.H * this.cam.zoom;
    ctx.fillStyle = '#05101a';
    ctx.fillRect(0, 0, this.vw, this.vh);
    if (w.terrain) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.terrainImage(), x0, y0, sw, sh);
      if (w.light < 1) {
        ctx.fillStyle = `rgba(8,18,40,${0.6 * (1 - w.light)})`;
        ctx.fillRect(x0, y0, sw, sh);
      }
    } else {
      const g = ctx.createRadialGradient(this.vw * 0.5, this.vh * 0.35, 0, this.vw * 0.5, this.vh * 0.5, Math.max(this.vw, this.vh) * 0.8);
      g.addColorStop(0, '#0b2a3c');
      g.addColorStop(1, '#030b14');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, sw, sh);
    }
    if (this.showTemp && w.envT) ctx.drawImage(this.tempImage(), x0, y0, sw, sh);
  }

  // The sea floor as a small image (a pixel per cell): for the minimap and the fallback.
  terrainImage() {
    const t = this.world.terrain;
    if (!t) return null;
    if (this._terImg && this._terImgKey === t) return this._terImg;
    const cv = document.createElement('canvas');
    cv.width = t.C;
    cv.height = t.R;
    const g = cv.getContext('2d');
    const img = g.createImageData(t.C, t.R);
    const d = img.data, src = t.rgba;
    const HC = [[66, 92, 100], [205, 192, 150], [62, 118, 70], [214, 126, 104], [104, 98, 90], [62, 96, 60], [70, 72, 62], [200, 184, 140], [92, 88, 82]];
    for (let i = 0, n = t.C * t.R; i < n; i++) {
      const depth = (src[i * 4] / 255) * 1.6 - 0.6, h = src[i * 4 + 1];
      let r, gg, b;
      if (depth < 0) {
        const hh = -depth;
        [r, gg, b] = hh < 0.04 ? [222, 204, 158] : hh < 0.25 ? [112, 128, 80] : [132, 124, 112];
      } else {
        const c = HC[h] || HC[0];
        const ab = 1 - Math.exp(-3.6 * (depth + 0.04));
        const wc = depth < 0.3 ? [56 - depth * 130, 178 - depth * 260, 176 - depth * 150] : depth < 0.65 ? [15 - (depth - 0.3) * 25, 97 - (depth - 0.3) * 165, 130 - (depth - 0.3) * 160] : [6, 40 - (depth - 0.65) * 70, 74 - (depth - 0.65) * 110];
        r = c[0] * (1 - ab) + wc[0] * ab;
        gg = c[1] * (1 - ab) + wc[1] * ab;
        b = c[2] * (1 - ab) + wc[2] * ab;
      }
      d[i * 4] = r;
      d[i * 4 + 1] = gg;
      d[i * 4 + 2] = b;
      d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this._terImg = cv;
    this._terImgKey = t;
    return cv;
  }

  // (both optional: the Layers menu)
  showFrame = true;
  showSenses = true;

  // The selected creature: four corner ticks that breathe, like a viewfinder.
  drawRing(selected) {
    const { ctx } = this;
    const z = this.cam.zoom;
    const mid = selected.mid; // the middle of the drawn body
    const sx = this.toScreenX(mid ? mid.x : selected.x);
    const sy = this.toScreenY(mid ? mid.y : selected.y);
    const r = (mid ? mid.r : selected.radius * 1.9) * z + 8 + (this.calm ? 0 : Math.sin(performance.now() / 700) * 1.2);
    const l = Math.max(4, r * 0.38);
    ctx.strokeStyle = 'rgba(240,250,248,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [ax, ay] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(sx + ax * r, sy + ay * (r - l));
      ctx.lineTo(sx + ax * r, sy + ay * r);
      ctx.lineTo(sx + ax * (r - l), sy + ay * r);
    }
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  // Everything in the world, where the camera puts it.
  drawScene(selected, hoverSpecies, visible, time, light) {
    const { ctx, world: w, cam } = this;
    const z = cam.zoom;
    const ocean = !!w.terrain;
    const night = 1 - light;

    // toxic seeps: murky water
    if (w.opts.environment !== false) {
      for (const p of w.plumes) {
        const s = w.plumeStrength(p);
        if (s < 0.03) continue;
        const sx = this.toScreenX(p.x);
        const sy = this.toScreenY(p.y);
        const r = p.r * 1.9 * z;
        if (!visible(sx, sy, r)) continue;
        const pg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        pg.addColorStop(0, `rgba(150,165,40,${0.3 * s})`);
        pg.addColorStop(0.45, `rgba(110,130,35,${0.16 * s})`);
        pg.addColorStop(1, 'rgba(80,100,30,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
      }
    }

    // vents: in the ocean, chimneys in the trench; their warmth glows
    ctx.globalCompositeOperation = 'lighter';
    for (const v of w.vents) {
      const sx = this.toScreenX(v.x);
      const sy = this.toScreenY(v.y);
      const r = v.r * (ocean ? 1.0 : 1.6) * z;
      if (!visible(sx, sy, r)) continue;
      const act = v.s ?? 1;
      const vg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      if (ocean) {
        vg.addColorStop(0, `rgba(255,140,60,${(0.05 + 0.16 * act) * (0.45 + 0.55 * night)})`);
        vg.addColorStop(0.35, `rgba(60,150,140,${0.03 + 0.07 * act})`);
      } else vg.addColorStop(0, `rgba(40,140,130,${0.04 + 0.14 * act})`);
      vg.addColorStop(1, 'rgba(40,140,130,0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (ocean) this.drawChimneys(visible, time, night);

    // plankton blooms drifting in open water: golden, or red when spoiled
    ctx.globalCompositeOperation = 'lighter';
    for (const b of w.blooms || []) {
      if (b.s < 0.05) continue;
      const sx = this.toScreenX(b.x);
      const sy = this.toScreenY(b.y);
      const r = b.r * 1.5 * z;
      if (!visible(sx, sy, r)) continue;
      const bg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      bg.addColorStop(0, b.krill ? `rgba(230,120,140,${0.1 * b.s})` : b.spoiled ? `rgba(200,60,50,${0.12 * b.s})` : `rgba(190,170,70,${0.09 * b.s})`);
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
    // upwellings in their season: cold, rich water, a faint blue
    for (const u of w.upwellings || []) {
      if (u.s < 0.05) continue;
      const sx = this.toScreenX(u.x);
      const sy = this.toScreenY(u.y);
      const r = u.r * 1.4 * z;
      if (!visible(sx, sy, r)) continue;
      const ug = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      ug.addColorStop(0, `rgba(90,175,240,${0.16 * u.s})`);
      ug.addColorStop(1, 'rgba(80,160,230,0)');
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    if (ocean) {
      this.drawSeagrass(visible, time);
      this.drawWhales(visible);
      this.drawGeyserFloor(visible, time);
    }

    // drifting meat and krill ((x, y, kind) triples: 2 meat, 3 krill); plankton and algae are in the water itself
    const fs = Math.max(1, 1.45 * Math.min(z, 2.4));
    const fxy = w.foodXY;
    const nFood = fxy ? (fxy.length / 3) | 0 : 0;
    const FOOD_COLORS = { 2: 'rgba(206,92,76,0.9)', 3: 'rgba(255,160,178,0.9)' };
    const paths = {};
    for (let i = 0; i < nFood; i++) {
      const kind = fxy[3 * i + 2];
      const sx = this.toScreenX(fxy[3 * i]);
      const sy = this.toScreenY(fxy[3 * i + 1]);
      if (!visible(sx, sy, 4)) continue;
      const q = kind === 3 ? fs * 2 : fs;
      (paths[kind] || (paths[kind] = new Path2D())).rect(sx - q / 2, sy - q / 2, q, q);
    }
    if (night > 0.3) ctx.globalCompositeOperation = 'lighter'; // krill glow at night
    for (const kind in paths) {
      ctx.fillStyle = FOOD_COLORS[kind];
      ctx.fill(paths[kind]);
    }
    ctx.globalCompositeOperation = 'source-over';

    this.drawKelpFloor(visible);
    this.drawBushFloor(visible);
    this.drawPebbles(visible);
    this.drawRocks(visible);

    // bioluminescence: creatures that signal glow in their species' colour (brighter in the dark)
    ctx.globalCompositeOperation = 'lighter';
    for (const c of w.creatures) {
      if (c.glow < 0.08) continue;
      const sx = this.toScreenX(c.x);
      const sy = this.toScreenY(c.y);
      const r = Math.max(3, c.radius * z * (3.2 + 1.6 * night));
      if (!visible(sx, sy, r)) continue;
      const sp = w.species.get(c.species);
      const dim = hoverSpecies !== null && hoverSpecies !== c.species ? 0.2 : 1;
      ctx.globalAlpha = Math.min(1, (0.36 + 0.4 * night) * c.glow * dim);
      ctx.drawImage(this.glowSprite(sp ? sp.hue : 0), sx - r, sy - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    // spawning: a soft pink bloom where two creatures just mated
    for (const f of w.flashes) {
      const age = w.tick - f.tick;
      if (age > 45 || age < 0) continue;
      const sx = this.toScreenX(f.x);
      const sy = this.toScreenY(f.y);
      const r = Math.max(4, (10 + age * 0.5) * z);
      if (!visible(sx, sy, r)) continue;
      const a = 0.4 * (1 - age / 45);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, `rgba(255,150,210,${a})`);
      g.addColorStop(1, 'rgba(255,150,210,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // the selected creature's senses
    if (this.showSenses && selected && selected.alive && selected.genome.sense) this.drawSenses(selected);

    // creatures: dots when too small for detail (one path per colour), else bodies
    const dots = new Map();
    const tx = (x) => this.toScreenX(x), ty = (y) => this.toScreenY(y);
    for (const c of [...w.bodies, ...w.ghosts.filter((g) => g.grip), ...w.creatures.filter((g) => g.grip), ...w.creatures.filter((g) => !g.grip)]) {
      const sx = this.toScreenX(c.x);
      const sy = this.toScreenY(c.y);
      const r = c.radius * z;
      if (!visible(sx, sy, r * 5 + 6)) continue;
      const sp = w.species.get(c.species);
      const dim = hoverSpecies !== null && hoverSpecies !== c.species && c !== selected;
      const hidden = c.covered || c.crevice || c.inGrass;
      if (r < 1.25 && c !== selected) {
        const key = c.sick > 0 ? `rgba(180,200,90,${dim ? 0.2 : hidden ? 0.5 : 1})` : `hsla(${sp ? Math.round(sp.hue) : 0},72%,${night > 0.5 ? 66 : 60}%,${dim ? 0.2 : hidden ? 0.5 : 1})`;
        let p = dots.get(key);
        if (!p) dots.set(key, (p = new Path2D()));
        const s = Math.max(1.5, r * 1.6);
        p.moveTo(sx + s, sy);
        p.arc(sx, sy, s, 0, TAU);
        continue;
      }
      const alpha = dim ? 0.18 : hidden && c !== selected ? 0.5 : 1;
      if (c.sprinting && r > 2) {
        // a sprint leaves a wake
        const hx = Math.cos(c.angle), hy = Math.sin(c.angle);
        const l = r * 5 + 6;
        ctx.strokeStyle = `rgba(220,245,250,${dim ? 0.05 : 0.22})`;
        ctx.lineWidth = Math.max(1, r * 0.5);
        ctx.beginPath();
        ctx.moveTo(sx - hx * r * 1.4, sy - hy * r * 1.4);
        ctx.lineTo(sx - hx * l, sy - hy * l);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      const grip = c.grip && c.grip.k > 0.3 ? c.grip.by : null;
      if (grip) {
        // only what is not yet down the hunter's throat
        const hx = Math.cos(grip.angle), hy = Math.sin(grip.angle), L = this.bodies.length(grip, speciesLook(grip.species, grip.gift)) * 0.42 * z, far = 4000;
        const mx = tx(grip.x) + hx * L, my = ty(grip.y) + hy * L;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(mx - hy * far, my + hx * far);
        ctx.lineTo(mx + hy * far, my - hx * far);
        ctx.lineTo(mx + (hy + hx) * far, my + (hy - hx) * far);
        ctx.lineTo(mx + (hx - hy) * far, my + (hx + hy) * far);
        ctx.clip();
      }
      this.bodies.draw(ctx, c, sp, z, tx, ty, r < 2.6 && c !== selected ? 1 : 2, c.isBody ? alpha * (0.25 + 0.6 * c.left) : alpha * (1 - 0.55 * (c.mask || 0)));
      if (grip) ctx.restore();
    }
    for (const [style, p] of dots) {
      ctx.fillStyle = style;
      ctx.fill(p);
    }

    this.drawKelp(visible, time);
    this.drawBushes(visible);
    if (ocean) this.drawGeyserBursts(visible, time);
    this.drawSnow(time, ocean);

    if (this.showFrame && selected && selected.alive) this.drawRing(selected);
  }

  // ---- the ocean's own things
  // vent chimneys: a cluster of mineral stacks, each with a hot mouth; smoke drifts off in the current
  drawChimneys(visible, time, night) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (let i = 0; i < w.vents.length; i++) {
      const v = w.vents[i];
      const sx = this.toScreenX(v.x), sy = this.toScreenY(v.y);
      const s = Math.max(1.6, 5 * z);
      if (!visible(sx, sy, s * 14)) continue;
      const act = v.s ?? 1;
      const stacks = [[0, 0, 1], [-1.9, 1.1, 0.75], [1.7, 1.5, 0.6], [0.6, -1.9, 0.55]];
      // smoke: thin, dark, drifting away
      if (z > 0.45) {
        const [cx, cy] = w.current(v.x, v.y);
        const cl = Math.hypot(cx, cy) || 1;
        ctx.fillStyle = `rgba(24,26,30,${0.14 * (0.3 + 0.7 * act)})`;
        ctx.beginPath();
        for (const [ox, oy, k] of stacks) {
          for (let n = 0; n < 5; n++) {
            const age = (time * 0.4 + n / 5 + ox * 0.1 + i * 0.13) % 1;
            const d = age * s * 9 * k;
            const px = sx + ox * s + (cx / cl) * d + Math.sin(time * 1.3 + n * 2.1 + ox) * s * 0.6 * age;
            const py = sy + oy * s + (cy / cl) * d + Math.cos(time + n + oy) * s * 0.6 * age;
            const r = s * k * (0.35 + age * 1.1);
            ctx.moveTo(px + r, py);
            ctx.arc(px, py, r, 0, TAU);
          }
        }
        ctx.fill();
      }
      // the stacks (seen from above: a crusted rim around a dark throat)
      for (const [ox, oy, k] of stacks) {
        const x = sx + ox * s, y = sy + oy * s, r = s * k;
        ctx.fillStyle = '#3a342e';
        ctx.beginPath();
        ctx.arc(x, y, r * 1.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(196,150,96,0.55)';
        ctx.beginPath();
        ctx.arc(x - r * 0.2, y - r * 0.25, r * 0.9, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#17130f';
        ctx.beginPath();
        ctx.arc(x, y, r * 0.55, 0, TAU);
        ctx.fill();
      }
      // the hot mouths glow (more so in the dark)
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,${110 + 70 * act},40,${(0.25 + 0.5 * act) * (0.5 + 0.5 * night)})`;
      ctx.beginPath();
      for (const [ox, oy, k] of stacks) {
        const x = sx + ox * s, y = sy + oy * s;
        ctx.moveTo(x + s * k * 0.4, y);
        ctx.arc(x, y, s * k * 0.4, 0, TAU);
      }
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // seagrass: tufts of blades on the meadows, swaying with the current (when close enough to see)
  buildTufts() {
    const t = this.world.terrain;
    const B = 128;
    const cols = Math.ceil(t.W / B), rows = Math.ceil(t.H / B);
    const buckets = new Array(cols * rows);
    let s = 1234567;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
    const step = 3;
    for (let j = 0; j < t.R; j += step) {
      for (let i = 0; i < t.C; i += step) {
        if (t.rgba[(j * t.C + i) * 4 + 1] !== HAB_SEAGRASS) continue;
        // fewer toward the meadow's edge, so it frays instead of following the grid
        let edge = 0;
        for (const [di, dj] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [3, 3], [3, -3], [-3, 3]]) {
          const ii = Math.min(t.C - 1, Math.max(0, i + di)), jj = Math.min(t.R - 1, Math.max(0, j + dj));
          if (t.rgba[(jj * t.C + ii) * 4 + 1] !== HAB_SEAGRASS) edge++;
        }
        if (rnd() < edge * 0.11) continue;
        const x = (i + (rnd() - 0.5) * step * 2) * t.cell, y = (j + (rnd() - 0.5) * step * 2) * t.cell;
        const k = Math.floor(y / B) * cols + Math.floor(x / B);
        (buckets[k] || (buckets[k] = [])).push(x, y, rnd() * TAU, 5 + rnd() * 7);
      }
    }
    this.tufts = { B, cols, rows, buckets, key: t };
  }
  drawSeagrass(visible, time) {
    const z = this.cam.zoom;
    if (z < 0.9) return;
    const w = this.world;
    if (!this.tufts || this.tufts.key !== w.terrain) this.buildTufts();
    const { B, cols, rows, buckets } = this.tufts;
    const ctx = this.ctx;
    const [x0, y0] = this.toWorldUnwrapped(0, 0), [x1, y1] = this.toWorldUnwrapped(this.vw, this.vh);
    const i0 = Math.max(0, Math.floor(x0 / B) - 1), i1 = Math.min(cols - 1, Math.floor(x1 / B) + 1);
    const j0 = Math.max(0, Math.floor(y0 / B) - 1), j1 = Math.min(rows - 1, Math.floor(y1 / B) + 1);
    const [fx, fy] = w.current(this.cam.x, this.cam.y);
    const lean = Math.atan2(fy, fx);
    const fade = Math.min(1, (z - 0.9) / 0.5);
    const dark = new Path2D(), lite = new Path2D();
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const L = buckets[j * cols + i];
        if (!L) continue;
        for (let k = 0; k < L.length; k += 4) {
          const sx = this.toScreenX(L[k]), sy = this.toScreenY(L[k + 1]);
          if (!visible(sx, sy, 20)) continue;
          const st = w.stand(L[k], L[k + 1], 9);
          if (st < 0.1) continue;
          const ph = L[k + 2], len = L[k + 3] * z * (0.35 + 0.65 * st);
          for (let b = 0; b < 3; b++) {
            const a = lean + (b - 1) * 0.5 + Math.sin(time * 1.3 + ph + b) * 0.35;
            const p = b === 1 ? lite : dark;
            const bx = sx + (b - 1) * z * 1.2, by = sy;
            p.moveTo(bx, by);
            p.quadraticCurveTo(bx + Math.cos(a - 0.4) * len * 0.5, by + Math.sin(a - 0.4) * len * 0.5, bx + Math.cos(a) * len, by + Math.sin(a) * len);
          }
        }
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.8, 1.3 * z);
    ctx.strokeStyle = `rgba(38,92,48,${0.75 * fade})`;
    ctx.stroke(dark);
    ctx.strokeStyle = `rgba(86,140,70,${0.7 * fade})`;
    ctx.stroke(lite);
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;
  }

  // whale falls: the carcass on the sea floor, its flesh wasting away to bones
  drawWhales(visible) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (const wh of w.whales || []) {
      const sx = this.toScreenX(wh.x), sy = this.toScreenY(wh.y);
      const L = wh.len * z;
      if (!visible(sx, sy, L)) continue;
      const fresh = Math.max(0, 1 - wh.age / wh.life);
      const ca = Math.cos(wh.a), sa = Math.sin(wh.a);
      const P = (u, v) => [sx + ca * u * L - sa * v * L, sy + sa * u * L + ca * v * L];
      // flesh
      if (fresh > 0.02) {
        ctx.fillStyle = `rgba(120,62,60,${0.85 * Math.min(1, fresh * 1.6)})`;
        ctx.beginPath();
        for (let k = 0; k <= 20; k++) {
          const u = -0.5 + k / 20;
          const v = 0.13 * Math.sin(Math.PI * (u + 0.5)) ** 0.7 + 0.01;
          const [x, y] = P(u, v);
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let k = 20; k >= 0; k--) {
          const u = -0.5 + k / 20;
          const v = 0.13 * Math.sin(Math.PI * (u + 0.5)) ** 0.7 + 0.01;
          const [x, y] = P(u, -v);
          ctx.lineTo(x, y);
        }
        ctx.fill();
      }
      // bones: a spine, ribs, a skull
      ctx.strokeStyle = `rgba(232,224,204,${0.55 + 0.4 * (1 - fresh)})`;
      ctx.lineWidth = Math.max(0.8, L * 0.012);
      ctx.beginPath();
      let [x, y] = P(-0.48, 0);
      ctx.moveTo(x, y);
      [x, y] = P(0.38, 0);
      ctx.lineTo(x, y);
      for (let k = 0; k < 9; k++) {
        const u = -0.05 + k * 0.045;
        const v = 0.11 * Math.sin(Math.PI * (k / 9)) + 0.03;
        let [ax, ay] = P(u, 0);
        let [bx, by] = P(u - 0.04, v);
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        [bx, by] = P(u - 0.04, -v);
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.fillStyle = `rgba(232,224,204,${0.6 + 0.35 * (1 - fresh)})`;
      ctx.beginPath();
      const [hx, hy] = P(0.44, 0);
      ctx.ellipse(hx, hy, L * 0.08, L * 0.05, wh.a, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 1;
    }
  }

  // geysers: a crater on the floor that shivers with bubbles as it wakes
  drawGeyserFloor(visible, time) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (const g of w.geysers || []) {
      const sx = this.toScreenX(g.x), sy = this.toScreenY(g.y);
      const r = Math.max(3, 16 * z);
      if (!visible(sx, sy, r * 12)) continue;
      // warm, rich water after an eruption
      if (g.fed >= 0) {
        const heat = Math.exp(-g.fed / 1800);
        const rr = r * (5 + 6 * Math.min(1, g.fed / 2000));
        ctx.globalCompositeOperation = 'lighter';
        const eg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        eg.addColorStop(0, `rgba(255,190,120,${0.18 * heat})`);
        eg.addColorStop(1, 'rgba(255,150,80,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      // the crater: a lighter rim of crust around a dark throat
      ctx.fillStyle = 'rgba(198,184,150,0.42)';
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * TAU;
        const rr = r * (1.25 + 0.15 * Math.sin(a * 3 + g.x));
        if (k === 0) ctx.moveTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
        else ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
      }
      ctx.fill();
      // the throat: crusted with minerals, steaming faintly
      ctx.fillStyle = 'rgba(70,78,74,0.6)';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(232,206,150,0.35)';
      ctx.beginPath();
      ctx.arc(sx - r * 0.12, sy - r * 0.1, r * 0.22, 0, TAU);
      ctx.fill();
      // rumbling: bubbles streaming up out of the throat
      if (g.s > 0 && g.burst < 0) {
        const n = Math.ceil(10 * g.s);
        ctx.fillStyle = 'rgba(230,248,255,0.7)';
        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const age = (time * (0.6 + 0.9 * g.s) + k / n) % 1;
          const a = k * 2.399 + Math.floor(time * 0.6 + k / n) * 0.9;
          const d = r * (0.3 + age * 2.4);
          const br = Math.max(0.8, z * (1.4 + 1.6 * (1 - age)));
          const bx = sx + Math.cos(a) * d, by = sy + Math.sin(a) * d;
          ctx.moveTo(bx + br, by);
          ctx.arc(bx, by, br, 0, TAU);
        }
        ctx.fill();
      }
    }
  }
  // an eruption: a churning burst of hot water and bubbles, over everything
  drawGeyserBursts(visible, time) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (const g of w.geysers || []) {
      if (g.burst < 0) continue;
      const sx = this.toScreenX(g.x), sy = this.toScreenY(g.y);
      const f = Math.min(1, g.burst / 140);
      const R = (40 + 120 * Math.sqrt(f)) * z;
      if (!visible(sx, sy, R)) continue;
      const fade = 1 - f;
      ctx.globalCompositeOperation = 'lighter';
      const bg = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
      bg.addColorStop(0, `rgba(235,250,255,${0.55 * fade + 0.1})`);
      bg.addColorStop(0.5, `rgba(160,220,235,${0.25 * fade})`);
      bg.addColorStop(1, 'rgba(120,200,220,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(sx, sy, R, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(240,252,255,${0.75 * fade + 0.15})`;
      ctx.beginPath();
      for (let k = 0; k < 46; k++) {
        const a = k * 2.399963 + g.x;
        const d = R * (0.15 + 0.85 * (((k * 0.618 + f * 2.5) % 1)));
        const br = Math.max(0.8, z * (1.2 + (k % 4)));
        const bx = sx + Math.cos(a) * d, by = sy + Math.sin(a) * d;
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, TAU);
      }
      ctx.fill();
    }
  }

  // marine snow: specks drifting with the current at two depths (the near ones move faster as the camera pans)
  drawSnow(time, ocean) {
    const { ctx, world: w, vw, vh } = this;
    const z = this.cam.zoom;
    const [fx, fy] = w.current(this.cam.x, this.cam.y);
    const dt = 1 / 60;
    ctx.fillStyle = ocean ? 'rgba(225,240,238,0.22)' : 'rgba(160,210,230,0.18)';
    ctx.beginPath();
    for (const m of this.snow) {
      m.x += (fx * 1.5 * dt * m.k * 60) / Math.max(400, vw / z) / 60;
      m.y += (fy * 1.5 * dt * m.k * 60) / Math.max(400, vh / z) / 60;
      // position in a tile that slides with the camera (scaled by its parallax)
      const px = ((m.x * (vw + 40) - this.cam.x * z * m.k) % (vw + 40) + (vw + 40)) % (vw + 40) - 20;
      const py = ((m.y * (vh + 40) - this.cam.y * z * m.k) % (vh + 40) + (vh + 40)) % (vh + 40) - 20;
      const s = (m.k > 1 ? 1.6 : 0.9) * (0.6 + m.s * 0.8);
      ctx.rect(px, py, s, s);
    }
    ctx.fill();
  }

  // the chart frame: the edge of the world, with a grid reference in the margin
  drawFrame() {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    const x0 = this.toScreenX(0), y0 = this.toScreenY(0), x1 = this.toScreenX(w.W), y1 = this.toScreenY(w.H);
    if (x0 > 0 || y0 > 0 || x1 < this.vw || y1 < this.vh) {
      ctx.strokeStyle = 'rgba(170,215,220,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x0) - 0.5, Math.round(y0) - 0.5, Math.round(x1 - x0) + 1, Math.round(y1 - y0) + 1);
      ctx.strokeStyle = 'rgba(170,215,220,0.12)';
      ctx.strokeRect(Math.round(x0) - 4.5, Math.round(y0) - 4.5, Math.round(x1 - x0) + 9, Math.round(y1 - y0) + 9);
      // grid reference: letters along the top and bottom, numbers down the sides
      const cell = w.W / GRID_COLS;
      const rows = Math.round(w.H / cell);
      const ch = w.H / rows;
      ctx.fillStyle = 'rgba(170,215,220,0.5)';
      ctx.font = '500 11px "Alegreya Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(170,215,220,0.3)';
      ctx.beginPath();
      for (let i = 0; i <= GRID_COLS; i++) {
        const x = Math.round(x0 + i * cell * z) + 0.5;
        ctx.moveTo(x, y0 - 4);
        ctx.lineTo(x, y0 - 10);
        ctx.moveTo(x, y1 + 4);
        ctx.lineTo(x, y1 + 10);
      }
      for (let j = 0; j <= rows; j++) {
        const y = Math.round(y0 + j * ch * z) + 0.5;
        ctx.moveTo(x0 - 4, y);
        ctx.lineTo(x0 - 10, y);
        ctx.moveTo(x1 + 4, y);
        ctx.lineTo(x1 + 10, y);
      }
      ctx.stroke();
      for (let i = 0; i < GRID_COLS; i++) {
        const x = x0 + (i + 0.5) * cell * z;
        const L = String.fromCharCode(65 + i);
        if (y0 > 22) ctx.fillText(L, x, y0 - 14);
        if (y1 < this.vh - 22) ctx.fillText(L, x, y1 + 15);
      }
      for (let j = 0; j < rows; j++) {
        const y = y0 + (j + 0.5) * ch * z;
        if (x0 > 22) ctx.fillText(String(j + 1), x0 - 15, y);
        if (x1 < this.vw - 22) ctx.fillText(String(j + 1), x1 + 15, y);
      }
    }
  }

  // The temperature map as a small canvas (fallback drawing only).
  tempImage() {
    const w = this.world;
    if (!this.tempCanvas || this.tempCanvas.width !== w.envCols || this.tempCanvas.height !== w.envRows) {
      this.tempCanvas = document.createElement('canvas');
      this.tempCanvas.width = w.envCols;
      this.tempCanvas.height = w.envRows;
      this.tempKey = null;
    }
    const key = `${w.envVersion}:${w.seed}`;
    if (key !== this.tempKey) {
      this.tempKey = key;
      const tc = this.tempCanvas.getContext('2d');
      const data = tc.createImageData(w.envCols, w.envRows);
      const d = data.data;
      for (let k = 0; k < w.envT.length; k++) {
        const t = w.envT[k];
        const o = k * 4;
        if (t < 0.5) {
          d[o] = 60; d[o + 1] = 130; d[o + 2] = 255; d[o + 3] = Math.round((0.5 - t) * 2 * 120);
        } else {
          d[o] = 255; d[o + 1] = 105; d[o + 2] = 45; d[o + 3] = Math.round((t - 0.5) * 2 * 120);
        }
      }
      tc.putImageData(data, 0, 0);
    }
    return this.tempCanvas;
  }

  // A soft glow in one colour, drawn once and reused (hues in steps of 6 degrees).
  glowSprite(hue) {
    const key = ((Math.round(hue / 6) * 6) % 360 + 360) % 360;
    let s = this.glowCache.get(key);
    if (!s) {
      s = document.createElement('canvas');
      s.width = s.height = 64;
      const g = s.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `hsla(${key},95%,70%,1)`);
      gr.addColorStop(1, `hsla(${key},95%,60%,0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      this.glowCache.set(key, s);
    }
    return s;
  }

  // Kelp: a shadowed bed under the creatures and swaying fronds over them, so
  // whatever hides inside is half-hidden on screen too.
  kelpBlades(k) {
    if (k.blades) return k.blades;
    let s = (Math.round(k.x) * 73856093) ^ (Math.round(k.y) * 19349663);
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const n = Math.round((k.r * k.r) / 150);
    k.blades = [];
    for (let i = 0; i < n; i++) {
      const rr = k.r * Math.sqrt(rnd()) * 0.95;
      const a = rnd() * TAU;
      k.blades.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, a: rnd() * TAU, len: 14 + rnd() * 24, ph: rnd() * TAU });
    }
    return k.blades;
  }
  drawKelpFloor(visible) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (const k of w.kelp || []) {
      const sx = this.toScreenX(k.x);
      const sy = this.toScreenY(k.y);
      const r = k.r * z * 1.1;
      if (!visible(sx, sy, r)) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, 'rgba(18,42,22,0.5)');
      g.addColorStop(0.8, 'rgba(16,38,20,0.3)');
      g.addColorStop(1, 'rgba(16,38,20,0)');
      ctx.globalAlpha = w.stand(k.x, k.y, 12);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  drawKelp(visible, time) {
    const { ctx, world: w } = this;
    if (!w.kelp || !w.kelp.length) return;
    const z = this.cam.zoom;
    const t = time / 1.4;
    ctx.lineCap = 'round';
    for (const [shade, width, alpha] of [
      ['58,98,44', 3.4, 0.6],
      ['104,140,58', 1.5, 0.65],
    ]) {
      ctx.strokeStyle = `rgba(${shade},${alpha})`;
      ctx.lineWidth = Math.max(0.8, Math.min(width * z, width * 1.5));
      ctx.beginPath();
      for (const k of w.kelp) {
        const sx = this.toScreenX(k.x);
        const sy = this.toScreenY(k.y);
        if (!visible(sx, sy, (k.r + 30) * z)) continue;
        for (const b of this.kelpBlades(k)) {
          const sway = Math.sin(t + b.ph) * 0.5;
          const a = b.a + sway;
          const x0 = sx + b.x * z, y0 = sy + b.y * z;
          const st = w.stand(k.x + b.x, k.y + b.y, 12); // (grazed bare, no fronds stand)
          if (st < 0.15) continue;
          const l = b.len * z * (0.35 + 0.65 * st);
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(x0 + Math.cos(b.a) * l * 0.6, y0 + Math.sin(b.a) * l * 0.6, x0 + Math.cos(a) * l, y0 + Math.sin(a) * l);
        }
      }
      ctx.stroke();
    }
    // floats: the gas bladders that hold the fronds up
    if (z > 1.2) {
      ctx.fillStyle = 'rgba(150,170,70,0.7)';
      ctx.beginPath();
      for (const k of w.kelp) {
        const sx = this.toScreenX(k.x);
        const sy = this.toScreenY(k.y);
        if (!visible(sx, sy, (k.r + 30) * z)) continue;
        for (const b of this.kelpBlades(k)) {
          if (w.stand(k.x + b.x, k.y + b.y, 12) < 0.9) continue; // only full-grown fronds have them
          const a = b.a + Math.sin(t + b.ph) * 0.5;
          const x = sx + b.x * z + Math.cos(a) * b.len * z, y = sy + b.y * z + Math.sin(a) * b.len * z;
          const r = 1.3 * z;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
        }
      }
      ctx.fill();
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;
  }

  // Bushes (in the ocean: coral heads): a bed under the creatures, and the
  // branches (the same solid leaves creatures bump into) over them.
  drawBushFloor(visible) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    const ocean = !!w.terrain;
    for (const b of w.bushes || []) {
      const sx = this.toScreenX(b.x);
      const sy = this.toScreenY(b.y);
      const r = b.r * z * 1.05;
      if (!visible(sx, sy, r)) continue;
      if (ocean) {
        const g = ctx.createRadialGradient(sx, sy, r * 0.2, sx, sy, r * 1.15);
        g.addColorStop(0, 'rgba(120,64,70,0.42)');
        g.addColorStop(0.75, 'rgba(110,60,66,0.25)');
        g.addColorStop(1, 'rgba(110,60,66,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 1.15, 0, TAU);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = 'rgba(16,36,18,0.75)';
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
  }
  drawBushes(visible) {
    const { ctx, world: w } = this;
    if (!w.leaves || !w.leaves.length) return;
    const z = this.cam.zoom;
    const ocean = !!w.terrain;
    const CORAL = ['rgba(232,122,110,0.95)', 'rgba(244,170,96,0.95)', 'rgba(176,112,196,0.95)', 'rgba(236,206,120,0.95)'];
    const n = ocean ? 4 : 2;
    const paths = [];
    for (let i = 0; i < n; i++) paths.push(new Path2D());
    const tips = new Path2D();
    for (let i = 0; i < w.leaves.length; i++) {
      const l = w.leaves[i];
      const sx = this.toScreenX(l.x);
      const sy = this.toScreenY(l.y);
      const rx = l.r * 1.15 * z, ry = l.r * 0.8 * z;
      if (!visible(sx, sy, rx + 2)) continue;
      const a = (i * 2.399963) % Math.PI;
      // in the ocean each coral head has its own colour (by where it grows)
      const k = ocean ? Math.abs(Math.round(l.x / 97) * 7 + Math.round(l.y / 89) * 3 + (i & 1)) % n : i & 1;
      const p = paths[k];
      p.moveTo(sx + rx * Math.cos(a), sy + rx * Math.sin(a));
      p.ellipse(sx, sy, Math.max(0.8, rx), Math.max(0.6, ry), a, 0, TAU);
      if (ocean && z > 1.4) {
        const tr = Math.max(0.6, rx * 0.28);
        tips.moveTo(sx + rx * 0.6 * Math.cos(a) + tr, sy + rx * 0.6 * Math.sin(a));
        tips.arc(sx + rx * 0.6 * Math.cos(a), sy + rx * 0.6 * Math.sin(a), tr, 0, TAU);
      }
    }
    if (ocean) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = CORAL[i];
        ctx.fill(paths[i]);
      }
      ctx.fillStyle = 'rgba(255,240,226,0.45)';
      ctx.fill(tips);
    } else {
      ctx.fillStyle = 'rgba(44,90,40,0.95)';
      ctx.fill(paths[0]);
      ctx.fillStyle = 'rgba(68,116,52,0.95)';
      ctx.fill(paths[1]);
    }
  }

  // Pebbles: loose stones (in the ocean, pale shell and stone); a creature may carry one.
  drawPebbles(visible) {
    const { ctx, world: w } = this;
    if (!w.pebbles || !w.pebbles.length) return;
    const z = this.cam.zoom;
    const ocean = !!w.terrain;
    const shade = new Path2D(), body = new Path2D(), lit = new Path2D();
    for (let i = 0; i < w.pebbles.length; i++) {
      const p = w.pebbles[i];
      const sx = this.toScreenX(p.x);
      const sy = this.toScreenY(p.y);
      const r = Math.max(0.8, p.r * z);
      if (!visible(sx, sy, r + 2)) continue;
      // a flattish stone, each turned its own way
      const a = (i * 2.399963) % Math.PI, rx = r, ry = r * (ocean ? 0.72 : 1);
      shade.moveTo(sx + rx * 0.2 + rx, sy + ry * 0.35);
      shade.ellipse(sx + rx * 0.2, sy + ry * 0.35, rx, ry, a, 0, TAU);
      body.moveTo(sx + rx, sy);
      body.ellipse(sx, sy, rx, ry, a, 0, TAU);
      lit.moveTo(sx - rx * 0.3 + rx * 0.35, sy - ry * 0.3);
      lit.ellipse(sx - rx * 0.3, sy - ry * 0.3, rx * 0.35, ry * 0.3, a, 0, TAU);
    }
    ctx.fillStyle = 'rgba(0,10,16,0.28)';
    ctx.fill(shade);
    ctx.fillStyle = ocean ? '#6c675d' : '#56656c';
    ctx.fill(body);
    ctx.fillStyle = ocean ? 'rgba(214,204,184,0.32)' : 'rgba(160,178,184,0.55)';
    ctx.fill(lit);
  }
  drawRocks(visible) {
    const { ctx, world: w } = this;
    if (!w.rocks.length) return;
    const z = this.cam.zoom;
    const pass = (dx, dy, shrink, color) => {
      ctx.beginPath();
      for (const k of w.rocks) {
        const sx = this.toScreenX(k.x) + dx;
        const sy = this.toScreenY(k.y) + dy;
        const r = Math.max(0.5, k.r * z - shrink);
        if (!visible(sx, sy, r + 4)) continue;
        ctx.moveTo(sx + r, sy);
        ctx.arc(sx, sy, r, 0, TAU);
      }
      ctx.fillStyle = color;
      ctx.fill();
    };
    // layered fills: neighbouring stones merge into one reef with a lit rim on its outer edge
    const rim = Math.max(1, 1.6 * z);
    pass(2 * z, 2.5 * z, 0, 'rgba(0,0,0,0.35)');
    pass(0, 0, 0, '#5d6a66');
    pass(rim * 0.5, rim * 0.6, rim, '#3a4340');
  }

  // What the followed creature is aware of: a strand of light to each thing,
  // curving out of its heading, brightest where it ends.
  drawSenses(s) {
    const { ctx } = this;
    const z = this.cam.zoom;
    const sx = this.toScreenX(s.x), sy = this.toScreenY(s.y);
    const hx = Math.cos(s.angle), hy = Math.sin(s.angle);
    const strands = this.strands || (this.strands = {});
    const now = performance.now();
    const dt = Math.min(0.1, (now - (strands.at || now)) / 1000);
    strands.at = now;
    if (strands.of !== s.id) {
      strands.of = s.id;
      strands.list = {};
    }
    const seen = {
      food: s.seeFood && ['130,240,170', 0.6, s.seeFood],
      peer: s.seePeer && s.seePeer !== s.seeThreat && [s.seePeer.species === s.species ? '150,200,255' : '255,224,160', 0.5, s.seePeer],
      prey: s.genome.diet > 0.3 && s.seePrey && ['255,178,96', 0.8, s.seePrey],
      threat: s.seeThreat && ['255,112,112', 0.9, s.seeThreat],
      mate: s.seeking > 0 && s.seeMate && ['255,160,214', 0.85, s.seeMate],
    };
    ctx.lineCap = 'round';
    for (const k in seen) {
      // strands fade in and out, and their ends glide from one thing to the next
      const l = strands.list[k] || (strands.list[k] = { a: 0, x: 0, y: 0, rgb: '' });
      const to = seen[k];
      if (to) {
        const f = l.a < 0.02 ? 1 : ease(dt, 0.09);
        l.x += (to[2].x - l.x) * f;
        l.y += (to[2].y - l.y) * f;
        l.rgb = to[0];
      }
      l.a += ((to ? to[1] : 0) - l.a) * ease(dt, 0.14);
      if (l.a < 0.02) continue;
      const ex = this.toScreenX(l.x), ey = this.toScreenY(l.y);
      const d = Math.hypot(ex - sx, ey - sy);
      const r = s.radius * z * 1.6;
      if (d < r + 3) continue;
      const g = ctx.createLinearGradient(sx, sy, ex, ey);
      g.addColorStop(0, `rgba(${l.rgb},0)`);
      g.addColorStop(1, `rgba(${l.rgb},${l.a})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx + hx * r, sy + hy * r);
      ctx.quadraticCurveTo(sx + hx * (r + d * 0.4), sy + hy * (r + d * 0.4), ex, ey);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;
  }

  drawEffects() {
    const { ctx } = this;
    const z = this.cam.zoom;
    const now = performance.now();
    for (const e of this.effects) {
      const t = (now - e.t0) / 1400;
      const sx = this.toScreenX(e.x);
      const sy = this.toScreenY(e.y);
      if (e.kind === 'meteor') {
        const r = e.r * z * (0.3 + t * 1.2);
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, `rgba(255,220,160,${0.5 * (1 - t) ** 2})`);
        g.addColorStop(0.7, `rgba(255,120,60,${0.25 * (1 - t)})`);
        g.addColorStop(1, 'rgba(255,80,40,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } else if (e.kind === 'release') {
        const r = e.r * z * (0.2 + t);
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, `rgba(180,255,230,${0.35 * (1 - t)})`);
        g.addColorStop(1, 'rgba(180,255,230,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
}

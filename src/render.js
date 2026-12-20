// Canvas renderer for the world. The world is a torus: zoomed in, the camera
// pans forever; zoomed out past the pool, the ocean continues around it, dimmed.
const TAU = Math.PI * 2;
const MAX_ZOOM = 8;

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.cam = { x: world.W / 2, y: world.H / 2, zoom: 1 };
    this.zoomTarget = null; // {zoom, sx, sy} for smooth zooming around an anchor
    this.effects = [];
    this.glowCache = new Map(); // hue bucket -> pre-rendered glow sprite
    this.insets = { left: 0, top: 0, right: 0, bottom: 0 };
    this.motes = [];
    for (let i = 0; i < 260; i++) this.motes.push({ x: Math.random() * world.W, y: Math.random() * world.H, z: 0.3 + Math.random() * 0.7 });
    this.resize();
  }

  setWorld(world) {
    this.world = world;
    this.cam.x = world.W / 2;
    this.cam.y = world.H / 2;
    this.effects.length = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.dpr = dpr;
    this.vw = r.width;
    this.vh = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.updateCentre();
    this.cam.zoom = this.clamp(this.cam.zoom);
  }

  // Screen area not covered by UI panels. The camera centres on it, so a
  // followed creature never hides behind the panel and the whole pool fits.
  setInsets(insets) {
    this.insets = insets;
    this.updateCentre();
  }
  updateCentre() {
    const i = this.insets;
    this.safeW = Math.max(100, this.vw - i.left - i.right);
    this.safeH = Math.max(100, this.vh - i.top - i.bottom);
    this.cx = i.left + this.safeW / 2;
    this.cy = i.top + this.safeH / 2;
  }

  // zoom at which the whole pool fits in the safe area (with a margin)
  fitZoom() {
    return Math.min(this.safeW / this.world.W, this.safeH / this.world.H) * 0.94;
  }
  // zoom at which the whole screen is covered by the (wrapping) world
  coverZoom() {
    const hx = Math.max(this.cx, this.vw - this.cx);
    const hy = Math.max(this.cy, this.vh - this.cy);
    return Math.max((2 * hx) / this.world.W, (2 * hy) / this.world.H);
  }
  minZoom() {
    return this.fitZoom() * 0.8;
  }
  clamp(z) {
    return Math.min(MAX_ZOOM, Math.max(this.minZoom(), z));
  }

  // world <-> screen. wrapDx picks the copy of a point nearest the camera, so
  // zoomed out the pool is drawn exactly once, centred on the camera.
  toScreenX(x) {
    return this.world.wrapDx(x - this.cam.x) * this.cam.zoom + this.cx;
  }
  toScreenY(y) {
    return this.world.wrapDy(y - this.cam.y) * this.cam.zoom + this.cy;
  }
  toWorld(sx, sy) {
    const w = this.world;
    const x = (sx - this.cx) / this.cam.zoom + this.cam.x;
    const y = (sy - this.cy) / this.cam.zoom + this.cam.y;
    return [w.wrapX(x), w.wrapY(y)];
  }
  // is a screen point inside the drawn pool? (always true once the world covers the screen)
  insidePool() {
    return true; // the wrapping ocean fills the screen at any zoom
  }

  pan(dxScreen, dyScreen) {
    const w = this.world;
    this.cam.x = w.wrapX(this.cam.x - dxScreen / this.cam.zoom);
    this.cam.y = w.wrapY(this.cam.y - dyScreen / this.cam.zoom);
  }

  // Zooming by hand (wheel, pinch, buttons) goes as far out as the whole pool
  // and a little beyond; the wrapping ocean fills the rest of the screen.
  userClamp(z) {
    return this.clamp(z);
  }

  // instant zoom keeping the world point under (sx, sy) fixed
  zoomAt(sx, sy, factor) {
    this.setZoomAround(sx, sy, this.userClamp(this.cam.zoom * factor));
    this.zoomTarget = null;
  }
  setZoomAround(sx, sy, z) {
    const w = this.world;
    const [wx, wy] = this.toWorldUnwrapped(sx, sy);
    this.cam.zoom = z;
    this.cam.x = w.wrapX(wx - (sx - this.cx) / z);
    this.cam.y = w.wrapY(wy - (sy - this.cy) / z);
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
  }

  update() {
    const t = this.zoomTarget;
    if (!t) return;
    const z = this.cam.zoom;
    const next = Math.abs(t.zoom - z) / t.zoom < 0.002 ? t.zoom : z * Math.pow(t.zoom / z, 0.25);
    this.setZoomAround(t.sx, t.sy, next);
    if (next === t.zoom) this.zoomTarget = null;
  }

  follow(c) {
    if (!c) return;
    const w = this.world;
    this.cam.x = w.wrapX(this.cam.x + w.wrapDx(c.x - this.cam.x) * 0.12);
    this.cam.y = w.wrapY(this.cam.y + w.wrapDy(c.y - this.cam.y) * 0.12);
    // while following, always zoom around the creature (screen centre)
    if (this.zoomTarget) {
      this.zoomTarget.sx = this.cx;
      this.zoomTarget.sy = this.cy;
    }
  }

  addEffect(kind, x, y, r) {
    this.effects.push({ kind, x, y, r, t0: performance.now() });
  }

  draw(selected, hoverSpecies) {
    this.update();
    const { ctx, world: w, cam, vw, vh, dpr } = this;
    const z = cam.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The pool is centred on the camera. Zoomed out past its size, the ocean
    // wraps, so it continues around the pool: one copy per tile that shows on
    // screen (zoomed in there is just the one).
    const poolW = w.W * z;
    const poolH = w.H * z;
    const px = this.cx - poolW / 2;
    const py = this.cy - poolH / 2;
    const tiles = [];
    for (let ky = -2; ky <= 2; ky++) {
      for (let kx = -2; kx <= 2; kx++) {
        const x0 = px + kx * poolW, y0 = py + ky * poolH;
        if (x0 >= vw || y0 >= vh || x0 + poolW <= 0 || y0 + poolH <= 0) continue;
        tiles.push([kx, ky, x0, y0]);
      }
    }

    // the current carries the motes (moved once a frame)
    for (const m of this.motes) {
      const [cx, cy] = w.current(m.x, m.y);
      m.x = (m.x + cx * 2 * m.z + w.W) % w.W;
      m.y = (m.y + cy * 2 * m.z + w.H) % w.H;
    }

    if (tiles.length === 1) {
      this.drawWater(ctx, 0, 0, vw, vh);
      this.drawScene(selected, hoverSpecies, (sx, sy, m) => sx > -m && sx < vw + m && sy > -m && sy < vh + m, true);
    } else {
      // Zoomed out: draw the pool once into an offscreen canvas and stamp it
      // into every tile, the copies dimmed (drawing the scene 4-9 times over
      // cost several milliseconds a frame in a full pool)
      const off = this.poolCanvas || (this.poolCanvas = document.createElement('canvas'));
      const cw = Math.max(1, Math.ceil(poolW * dpr)), ch = Math.max(1, Math.ceil(poolH * dpr));
      if (off.width !== cw || off.height !== ch) {
        off.width = cw;
        off.height = ch;
      }
      const octx = off.getContext('2d');
      octx.setTransform(dpr, 0, 0, dpr, -px * dpr, -py * dpr);
      this.ctx = octx;
      try {
        this.drawWater(octx, px, py, poolW, poolH);
        this.drawScene(selected, hoverSpecies, (sx, sy, m) => sx > px - m && sx < px + poolW + m && sy > py - m && sy < py + poolH + m, false);
      } finally {
        this.ctx = ctx;
      }
      for (const [, , x0, y0] of tiles) ctx.drawImage(off, x0, y0, poolW, poolH);
      ctx.fillStyle = 'rgba(2,8,14,0.5)';
      for (const [kx, ky, x0, y0] of tiles) if (kx || ky) ctx.fillRect(x0, y0, poolW, poolH);
      ctx.strokeStyle = 'rgba(140,220,230,0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px, py, poolW, poolH);
      ctx.lineWidth = 1;
      // the selected creature, on top, in the pool itself
      if (selected && selected.alive) {
        if (selected.genome.sense) this.drawSenses(selected);
        this.drawRing(selected);
      }
    }

    this.drawEffects();
  }

  // Deep water, and the temperature map when it is on, over a screen rectangle.
  drawWater(ctx, x, y, width, height) {
    const { vw, vh, world: w } = this;
    const g = ctx.createRadialGradient(vw * 0.5, vh * 0.35, 0, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.8);
    g.addColorStop(0, '#0b2a3c');
    g.addColorStop(1, '#030b14');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, width, height);
    // temperature map: cold water blue, mild water clear, hot water red, drawn
    // as one tiny image scaled up smoothly, tiled across the wrap
    if (this.showTemp && w.envT) {
      const img = this.tempImage();
      const z = this.cam.zoom, sw = w.W * z, sh = w.H * z;
      const ox = this.toScreenX(0), oy = this.toScreenY(0);
      ctx.imageSmoothingEnabled = true;
      for (let kx = -2; kx <= 2; kx++) {
        for (let ky = -2; ky <= 2; ky++) {
          const x0 = ox + kx * sw, y0 = oy + ky * sh;
          if (x0 > x + width || y0 > y + height || x0 + sw < x || y0 + sh < y) continue;
          ctx.drawImage(img, x0, y0, sw, sh);
        }
      }
    }
  }

  // the pulsing ring around the selected creature
  drawRing(selected) {
    const { ctx } = this;
    const z = this.cam.zoom;
    const sx = this.toScreenX(selected.x);
    const sy = this.toScreenY(selected.y);
    const t = performance.now() / 400;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, selected.radius * z + 6 + Math.sin(t) * 1.5, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = 1;
  }

  // Everything in the pool, where the camera puts it. The last argument says
  // whether this is the screen itself (then the selected creature's senses and
  // ring are drawn here too).
  drawScene(selected, hoverSpecies, visible, main) {
    const { ctx, world: w, cam } = this;
    const z = cam.zoom;

    // toxic seeps: murky clouds
    if (w.opts.environment !== false) {
      for (const p of w.plumes) {
        const s = w.plumeStrength(p);
        if (s < 0.03) continue;
        const sx = this.toScreenX(p.x);
        const sy = this.toScreenY(p.y);
        const r = p.r * 1.9 * z;
        if (!visible(sx, sy, r)) continue;
        const pg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        pg.addColorStop(0, `rgba(150,165,40,${0.38 * s})`);
        pg.addColorStop(0.45, `rgba(110,130,35,${0.22 * s})`);
        pg.addColorStop(1, 'rgba(80,100,30,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
      }
    }

    // vents: warm nutrient upwellings
    ctx.globalCompositeOperation = 'lighter';
    for (const v of w.vents) {
      const sx = this.toScreenX(v.x);
      const sy = this.toScreenY(v.y);
      const r = v.r * 1.6 * z;
      if (!visible(sx, sy, r)) continue;
      const vg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      vg.addColorStop(0, `rgba(40,140,130,${0.04 + 0.14 * (v.s ?? 1)})`);
      vg.addColorStop(1, 'rgba(40,140,130,0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }

    // drifting motes show the current
    ctx.fillStyle = 'rgba(160,210,230,0.18)';
    for (const m of this.motes) {
      const sx = this.toScreenX(m.x);
      const sy = this.toScreenY(m.y);
      if (!visible(sx, sy, 2)) continue;
      const s = m.z * 1.4 * Math.max(0.6, z * 0.7);
      ctx.fillRect(sx, sy, s, s);
    }

    // plankton blooms drifting in open water: golden, or red when spoiled
    for (const b of w.blooms || []) {
      if (b.s < 0.05) continue;
      const sx = this.toScreenX(b.x);
      const sy = this.toScreenY(b.y);
      const r = b.r * 1.5 * z;
      if (!visible(sx, sy, r)) continue;
      const bg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      bg.addColorStop(0, b.krill ? `rgba(230,120,140,${0.12 * b.s})` : b.spoiled ? `rgba(200,60,50,${0.14 * b.s})` : `rgba(190,170,70,${0.12 * b.s})`);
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
      ug.addColorStop(0, `rgba(90,175,240,${0.24 * u.s})`);
      ug.addColorStop(0.5, `rgba(80,160,230,${0.1 * u.s})`);
      ug.addColorStop(1, 'rgba(80,160,230,0)');
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
    // eruptions: a fierce glow at first, then warm, rich water slowly cooling
    for (const e of w.eruptions || []) {
      const sx = this.toScreenX(e.x);
      const sy = this.toScreenY(e.y);
      const heat = Math.exp(-e.age / 2500);
      const r = e.r * (2.5 + 2 * Math.min(1, e.age / 2500)) * z;
      if (!visible(sx, sy, r)) continue;
      const eg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      eg.addColorStop(0, `rgba(255,140,60,${0.08 + 0.5 * heat})`);
      eg.addColorStop(0.3, `rgba(255,90,30,${0.05 + 0.22 * heat})`);
      eg.addColorStop(1, 'rgba(150,60,20,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }

    // plankton ((x, y, kind) triples from the simulation's snapshot: kind 1 bloom, 3 red tide)
    const fs = Math.max(1.1, 2.2 * z);
    const fxy = w.foodXY;
    const nFood = fxy ? (fxy.length / 3) | 0 : w.food.length;
    const fX = (i) => (fxy ? fxy[3 * i] : w.food[i].x);
    const fY = (i) => (fxy ? fxy[3 * i + 1] : w.food[i].y);
    const fK = (i) => (fxy ? fxy[3 * i + 2] : (w.food[i].t ? 1 : 0) | (w.food[i].bad ? 2 : 0));
    const FOOD_COLORS = { 0: 'rgba(120,255,170,0.85)', 1: 'rgba(255,214,110,0.9)', 3: 'rgba(255,95,80,0.9)', 4: 'rgba(190,80,70,0.95)', 8: 'rgba(255,150,170,0.95)' };
    const paths = {};
    for (let i = 0; i < nFood; i++) {
      const kind = fK(i);
      const sx = this.toScreenX(fX(i));
      const sy = this.toScreenY(fY(i));
      if (!visible(sx, sy, 4)) continue;
      const q = kind === 8 ? fs * 2 : fs; // krill is bigger
      (paths[kind] || (paths[kind] = new Path2D())).rect(sx - q / 2, sy - q / 2, q, q);
    }
    for (const kind in paths) {
      ctx.fillStyle = FOOD_COLORS[kind] || FOOD_COLORS[0];
      ctx.fill(paths[kind]);
    }
    if (z > 1.2) {
      ctx.fillStyle = 'rgba(120,255,170,0.10)';
      const gr = fs * 1.8;
      ctx.beginPath();
      for (let i = 0; i < nFood; i++) {
        const sx = this.toScreenX(fX(i));
        const sy = this.toScreenY(fY(i));
        if (!visible(sx, sy, 6)) continue;
        ctx.moveTo(sx + gr, sy);
        ctx.arc(sx, sy, gr, 0, TAU);
      }
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';
    this.drawKelpFloor(visible);
    this.drawBushFloor(visible);
    this.drawPebbles(visible);
    this.drawRocks(visible);
    ctx.globalCompositeOperation = 'lighter';

    // bioluminescence: creatures that signal glow in their species' colour
    for (const c of w.creatures) {
      if (c.glow < 0.08) continue;
      const sx = this.toScreenX(c.x);
      const sy = this.toScreenY(c.y);
      const r = Math.max(3, c.radius * z * 3.2);
      if (!visible(sx, sy, r)) continue;
      const sp = w.species.get(c.species);
      const dim = hoverSpecies !== null && hoverSpecies !== c.species ? 0.2 : 1;
      ctx.globalAlpha = Math.min(1, 0.42 * c.glow * dim);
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
      const a = 0.45 * (1 - age / 45);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, `rgba(255,150,210,${a})`);
      g.addColorStop(1, 'rgba(255,150,210,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    ctx.lineWidth = 1;
    ctx.globalCompositeOperation = 'source-over';

    // selected creature's senses
    if (main && selected && selected.alive && selected.genome.sense) this.drawSenses(selected);

    // creatures
    // too small on screen for any detail: dots, one path per colour
    const lod = z < 0.55;
    const dots = new Map();
    for (const c of w.creatures) {
      const sx = this.toScreenX(c.x);
      const sy = this.toScreenY(c.y);
      const r = c.radius * z;
      if (!visible(sx, sy, r * 4 + 4)) continue;
      const sp = w.species.get(c.species);
      const dim = hoverSpecies !== null && hoverSpecies !== c.species && c !== selected;
      if (lod || (r < 1.6 && c !== selected)) {
        const key = c.sick > 0 ? `rgba(180,200,90,${dim ? 0.2 : 1})` : `hsla(${sp ? Math.round(sp.hue) : 0},70%,60%,${dim ? 0.2 : 1})`;
        let p = dots.get(key);
        if (!p) dots.set(key, (p = new Path2D()));
        const s = Math.max(1.6, r * 1.5);
        p.moveTo(sx + s, sy);
        p.arc(sx, sy, s, 0, TAU);
      } else {
        if (c.sprinting) {
          // a sprint leaves a streak behind
          const hx = Math.cos(c.angle), hy = Math.sin(c.angle);
          const l = r * 4 + 6;
          ctx.strokeStyle = `hsla(${sp ? sp.hue : 0},85%,78%,${dim ? 0.08 : 0.4})`;
          ctx.lineWidth = Math.max(1, r * 0.7);
          ctx.beginPath();
          ctx.moveTo(sx - hx * r, sy - hy * r);
          ctx.lineTo(sx - hx * l, sy - hy * l);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
        this.drawCreature(c, sp, sx, sy, r, dim);
      }
    }

    for (const [style, p] of dots) {
      ctx.fillStyle = style;
      ctx.fill(p);
    }

    this.drawKelp(visible);
    this.drawBushes(visible);

    if (main && selected && selected.alive) this.drawRing(selected);
  }

  // The temperature map as a small canvas (one pixel per map cell), rebuilt
  // only when the world's maps change.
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

  // Kelp: a dark bed under the creatures and swaying blades over them, so
  // whatever hides inside is half-hidden on screen too.
  kelpBlades(k) {
    if (k.blades) return k.blades;
    let s = (Math.round(k.x) * 73856093) ^ (Math.round(k.y) * 19349663);
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const n = Math.round((k.r * k.r) / 170);
    k.blades = [];
    for (let i = 0; i < n; i++) {
      const rr = k.r * Math.sqrt(rnd()) * 0.95;
      const a = rnd() * TAU;
      k.blades.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, a: rnd() * TAU, len: 12 + rnd() * 20, ph: rnd() * TAU });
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
      g.addColorStop(0, 'rgba(20,45,22,0.55)');
      g.addColorStop(0.8, 'rgba(18,40,20,0.35)');
      g.addColorStop(1, 'rgba(18,40,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }
  }
  drawKelp(visible) {
    const { ctx, world: w } = this;
    if (!w.kelp || !w.kelp.length) return;
    const z = this.cam.zoom;
    const t = performance.now() / 1400;
    ctx.lineCap = 'round';
    for (const [shade, width, alpha] of [
      ['60,105,48', 3.2, 0.55],
      ['95,140,62', 1.4, 0.6],
    ]) {
      ctx.strokeStyle = `rgba(${shade},${alpha})`;
      ctx.lineWidth = Math.max(0.8, width * z);
      ctx.beginPath();
      for (const k of w.kelp) {
        const sx = this.toScreenX(k.x);
        const sy = this.toScreenY(k.y);
        if (!visible(sx, sy, (k.r + 30) * z)) continue;
        for (const b of this.kelpBlades(k)) {
          const sway = Math.sin(t + b.ph) * 0.5;
          const a = b.a + sway;
          const x0 = sx + b.x * z, y0 = sy + b.y * z;
          const l = b.len * z;
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(x0 + Math.cos(b.a) * l * 0.6, y0 + Math.sin(b.a) * l * 0.6, x0 + Math.cos(a) * l, y0 + Math.sin(a) * l);
        }
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;
  }

  // Bushes: a dark bed under the creatures, and the leaves (the same solid
  // leaves the creatures bump into) over them; the gaps show who squeezed in.
  drawBushFloor(visible) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    for (const b of w.bushes || []) {
      const sx = this.toScreenX(b.x);
      const sy = this.toScreenY(b.y);
      const r = b.r * z * 1.05;
      if (!visible(sx, sy, r)) continue;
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
    const paths = [new Path2D(), new Path2D()];
    for (let i = 0; i < w.leaves.length; i++) {
      const l = w.leaves[i];
      const sx = this.toScreenX(l.x);
      const sy = this.toScreenY(l.y);
      const rx = l.r * 1.15 * z, ry = l.r * 0.8 * z;
      if (!visible(sx, sy, rx + 2)) continue;
      const a = (i * 2.399963) % Math.PI; // the golden angle: every leaf turned its own way
      const p = paths[i & 1];
      p.moveTo(sx + rx * Math.cos(a), sy + rx * Math.sin(a));
      p.ellipse(sx, sy, Math.max(0.8, rx), Math.max(0.6, ry), a, 0, TAU);
    }
    ctx.fillStyle = 'rgba(44,90,40,0.95)';
    ctx.fill(paths[0]);
    ctx.fillStyle = 'rgba(68,116,52,0.95)';
    ctx.fill(paths[1]);
  }

  // Pebbles: loose grey stones (a creature may carry one in front of it).
  drawPebbles(visible) {
    const { ctx, world: w } = this;
    if (!w.pebbles || !w.pebbles.length) return;
    const z = this.cam.zoom;
    const dark = new Path2D(), light = new Path2D();
    for (const p of w.pebbles) {
      const sx = this.toScreenX(p.x);
      const sy = this.toScreenY(p.y);
      const r = Math.max(0.8, p.r * z);
      if (!visible(sx, sy, r + 2)) continue;
      dark.moveTo(sx + r, sy);
      dark.arc(sx, sy, r, 0, TAU);
      light.moveTo(sx - r * 0.25 + r * 0.45, sy - r * 0.3);
      light.arc(sx - r * 0.25, sy - r * 0.3, r * 0.45, 0, TAU);
    }
    ctx.fillStyle = '#56656c';
    ctx.fill(dark);
    ctx.fillStyle = 'rgba(160,178,184,0.55)';
    ctx.fill(light);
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
    // Layered fills instead of per-stone outlines: each layer is the union of
    // all stones, so neighbouring stones merge into one seamless reef with a
    // lit rim only on its outer edge.
    const rim = Math.max(1, 1.6 * z);
    pass(2 * z, 2.5 * z, 0, 'rgba(0,0,0,0.35)'); // drop shadow
    pass(0, 0, 0, '#3a5560'); // rim
    pass(rim * 0.5, rim * 0.6, rim, '#1c2e37'); // body, nudged so the lit rim sits top-left
    if (z > 1.3) {
      ctx.fillStyle = 'rgba(140,190,200,0.07)';
      for (const k of w.rocks) {
        const sx = this.toScreenX(k.x);
        const sy = this.toScreenY(k.y);
        const r = k.r * z;
        if (!visible(sx, sy, r)) continue;
        ctx.beginPath();
        ctx.arc(sx - r * 0.25, sy - r * 0.3, r * 0.3, 0, TAU);
        ctx.fill();
      }
    }
  }

  drawSenses(s) {
    const { ctx, world: w } = this;
    const z = this.cam.zoom;
    const sx = this.toScreenX(s.x);
    const sy = this.toScreenY(s.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(sx, sy, s.genome.sense * z, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    const line = (o, color) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + w.wrapDx(o.x - s.x) * z, sy + w.wrapDy(o.y - s.y) * z);
      ctx.stroke();
    };
    if (s.seeFood && s.seeFood.alive) line(s.seeFood, 'rgba(120,255,170,0.5)');
    if (s.seePeer && s.seePeer.alive && s.seePeer !== s.seeThreat) {
      line(s.seePeer, s.seePeer.species === s.species ? 'rgba(140,190,255,0.5)' : 'rgba(255,220,150,0.45)');
    }
    if (s.genome.diet > 0.3 && s.seePrey && s.seePrey.alive && s.seePrey !== s.seePeer) {
      line(s.seePrey, 'rgba(255,170,80,0.7)');
    }
    if (s.seeThreat && s.seeThreat.alive) {
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      line(s.seeThreat, 'rgba(255,90,90,0.8)');
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }
    if (s.seeking > 0 && s.seeMate && s.seeMate.alive) {
      ctx.setLineDash([2, 4]);
      line(s.seeMate, 'rgba(255,150,210,0.75)');
      ctx.setLineDash([]);
    }
  }

  drawEffects() {
    const { ctx } = this;
    const z = this.cam.zoom;
    const now = performance.now();
    this.effects = this.effects.filter((e) => now - e.t0 < 1400);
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
        ctx.strokeStyle = `rgba(255,200,150,${0.8 * (1 - t)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = 1;
      } else if (e.kind === 'release') {
        const r = e.r * z * (0.2 + t);
        ctx.strokeStyle = `rgba(180,255,230,${0.7 * (1 - t)})`;
        ctx.lineWidth = 2;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.arc(sx, sy, r * (1 - k * 0.35), 0, TAU);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
    }
  }

  drawCreature(c, sp, sx, sy, r, dim) {
    const ctx = this.ctx;
    if (c.puffed) r *= 1.5;
    const hue = sp ? sp.hue : 0;
    const e = Math.max(0, Math.min(1, c.energy / c.cap));
    const light = 42 + e * 26;
    const diet = c.genome.diet;
    const a = c.angle;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    ctx.globalAlpha = dim ? 0.18 : 1;

    // tail: a wiggling filament whose beat follows thrust
    const tailLen = r * (1.6 + c.thrust * 1.2);
    ctx.strokeStyle = `hsla(${hue},70%,${light}%,0.7)`;
    ctx.lineWidth = Math.max(1, r * 0.35);
    ctx.beginPath();
    ctx.moveTo(sx - ca * r * 0.8, sy - sa * r * 0.8);
    const segs = 5;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const wig = Math.sin(c.phase - t * 3) * r * 0.5 * t;
      ctx.lineTo(sx - ca * (r * 0.8 + tailLen * t) - sa * wig, sy - sa * (r * 0.8 + tailLen * t) + ca * wig);
    }
    ctx.stroke();

    // body: elongated for carnivores, round for grazers
    const elong = 1 + diet * 0.6;
    ctx.fillStyle = c.sick > 0 ? `hsl(${hue},18%,${light - 8}%)` : `hsl(${hue},${55 + diet * 25}%,${light + c.glow * 12}%)`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * elong, r / Math.sqrt(elong), a, 0, TAU);
    ctx.fill();
    // armour: a dark shell around the body
    if (c.armour > 0.15 && r > 1.5) {
      ctx.strokeStyle = `hsla(${hue},20%,22%,${0.45 + c.armour * 0.45})`;
      ctx.lineWidth = Math.max(1, r * 0.45 * c.armour);
      ctx.stroke();
    }
    // poison: pale spines
    if (c.poison > 0.15 && r > 1.5) {
      const n = 8, sl = r * (0.35 + c.poison * 0.6);
      ctx.strokeStyle = `hsla(${hue},40%,82%,${0.4 + c.poison * 0.5})`;
      ctx.lineWidth = Math.max(0.8, r * 0.14);
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const t = a + ((i + 0.5) / n) * TAU;
        const ux = Math.cos(t), uy = Math.sin(t);
        ctx.moveTo(sx + ux * r * 0.95, sy + uy * r * 0.95);
        ctx.lineTo(sx + ux * (r * 0.95 + sl), sy + uy * (r * 0.95 + sl));
      }
      ctx.stroke();
    }

    // predators get jaws
    if (diet > 0.3 && r > 2) {
      const jaw = r * (0.5 + diet * 0.7);
      const fx = sx + ca * r * elong * 0.9;
      const fy = sy + sa * r * elong * 0.9;
      const open = 0.5 + Math.sin(c.phase * 0.7) * 0.2;
      ctx.strokeStyle = `hsl(${hue},80%,${light + 15}%)`;
      ctx.lineWidth = Math.max(1, r * 0.22);
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(a + open) * jaw, fy + Math.sin(a + open) * jaw);
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(a - open) * jaw, fy + Math.sin(a - open) * jaw);
      ctx.stroke();
    }

    // disease: a sickly, slowly turning ring of spores
    if (c.sick > 0) {
      ctx.strokeStyle = 'rgba(190,215,90,0.85)';
      ctx.lineWidth = Math.max(1, r * 0.18);
      ctx.setLineDash([Math.max(1.5, r * 0.4), Math.max(2, r * 0.5)]);
      ctx.lineDashOffset = -c.phase * 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r * elong + Math.max(2, r * 0.6), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }

    // parasites: dark specks that multiply with the load
    if (c.parasites > 0.25 && r > 2.2) {
      const n = c.parasites > 0.7 ? 3 : c.parasites > 0.45 ? 2 : 1;
      ctx.fillStyle = 'rgba(30,20,10,0.75)';
      for (let k = 0; k < n; k++) {
        const ang = a + 2.1 + k * 1.9 + (c.id % 7);
        const rr = r * 0.55;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * rr * elong * 0.8, sy + Math.sin(ang) * rr, Math.max(0.6, r * 0.16), 0, TAU);
        ctx.fill();
      }
    }

    // looking for a partner: a faint pink halo
    if (c.seeking > 0 && r > 2) {
      ctx.strokeStyle = 'rgba(255,150,210,0.55)';
      ctx.lineWidth = Math.max(0.8, r * 0.14);
      ctx.beginPath();
      ctx.arc(sx, sy, r * elong + Math.max(2.5, r * 0.8), 0, TAU);
      ctx.stroke();
    }

    // eye
    if (r > 2.5) {
      ctx.fillStyle = 'rgba(5,15,25,0.85)';
      ctx.beginPath();
      ctx.arc(sx + ca * r * 0.45 * elong, sy + sa * r * 0.45 * elong, Math.max(0.8, r * 0.22), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

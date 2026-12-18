// Canvas renderer for the world. The world is a torus; the camera can pan forever.
const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = world;
    this.cam = { x: world.W / 2, y: world.H / 2, zoom: 1 };
    this.motes = [];
    for (let i = 0; i < 260; i++) this.motes.push({ x: Math.random() * world.W, y: Math.random() * world.H, z: 0.3 + Math.random() * 0.7 });
    this.resize();
  }

  setWorld(world) {
    this.world = world;
    this.cam.x = world.W / 2;
    this.cam.y = world.H / 2;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.dpr = dpr;
    this.vw = r.width;
    this.vh = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.clampZoom();
  }

  minZoom() {
    // never show more than one world-width, so the torus stays seamless
    return Math.max(this.vw / this.world.W, this.vh / this.world.H);
  }
  clampZoom() {
    this.cam.zoom = Math.min(6, Math.max(this.minZoom(), this.cam.zoom));
  }

  // world <-> screen with wrap around camera
  toScreenX(x) {
    return this.world.wrapDx(x - this.cam.x) * this.cam.zoom + this.vw / 2;
  }
  toScreenY(y) {
    return this.world.wrapDy(y - this.cam.y) * this.cam.zoom + this.vh / 2;
  }
  toWorld(sx, sy) {
    const w = this.world;
    const x = (sx - this.vw / 2) / this.cam.zoom + this.cam.x;
    const y = (sy - this.vh / 2) / this.cam.zoom + this.cam.y;
    return [((x % w.W) + w.W) % w.W, ((y % w.H) + w.H) % w.H];
  }

  pan(dxScreen, dyScreen) {
    const w = this.world;
    this.cam.x = (((this.cam.x - dxScreen / this.cam.zoom) % w.W) + w.W) % w.W;
    this.cam.y = (((this.cam.y - dyScreen / this.cam.zoom) % w.H) + w.H) % w.H;
  }

  zoomAt(sx, sy, factor) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.cam.zoom *= factor;
    this.clampZoom();
    // keep the point under the cursor fixed
    const w = this.world;
    this.cam.x = (((wx - (sx - this.vw / 2) / this.cam.zoom) % w.W) + w.W) % w.W;
    this.cam.y = (((wy - (sy - this.vh / 2) / this.cam.zoom) % w.H) + w.H) % w.H;
  }

  follow(c) {
    if (!c) return;
    const w = this.world;
    this.cam.x += w.wrapDx(c.x - this.cam.x) * 0.12;
    this.cam.y += w.wrapDy(c.y - this.cam.y) * 0.12;
    this.cam.x = ((this.cam.x % w.W) + w.W) % w.W;
    this.cam.y = ((this.cam.y % w.H) + w.H) % w.H;
  }

  draw(selected, hoverSpecies) {
    const { ctx, world: w, cam, vw, vh, dpr } = this;
    const z = cam.zoom;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // deep water
    const g = ctx.createRadialGradient(vw * 0.5, vh * 0.35, 0, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.8);
    g.addColorStop(0, '#0b2a3c');
    g.addColorStop(1, '#030b14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);

    const visible = (sx, sy, m) => sx > -m && sx < vw + m && sy > -m && sy < vh + m;

    // vents: warm nutrient upwellings
    ctx.globalCompositeOperation = 'lighter';
    for (const v of w.vents) {
      const sx = this.toScreenX(v.x);
      const sy = this.toScreenY(v.y);
      const r = v.r * 1.6 * z;
      if (!visible(sx, sy, r)) continue;
      const vg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      vg.addColorStop(0, 'rgba(40,140,130,0.16)');
      vg.addColorStop(1, 'rgba(40,140,130,0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, TAU);
      ctx.fill();
    }

    // drifting motes show the current
    ctx.fillStyle = 'rgba(160,210,230,0.18)';
    for (const m of this.motes) {
      const [cx, cy] = w.current(m.x, m.y);
      m.x = (m.x + cx * 2 * m.z + w.W) % w.W;
      m.y = (m.y + cy * 2 * m.z + w.H) % w.H;
      const sx = this.toScreenX(m.x);
      const sy = this.toScreenY(m.y);
      if (!visible(sx, sy, 2)) continue;
      const s = m.z * 1.4 * Math.max(0.6, z * 0.7);
      ctx.fillRect(sx, sy, s, s);
    }

    // plankton
    const fs = Math.max(1.2, 2.2 * z);
    ctx.fillStyle = 'rgba(120,255,170,0.85)';
    for (const f of w.food) {
      const sx = this.toScreenX(f.x);
      const sy = this.toScreenY(f.y);
      if (!visible(sx, sy, 4)) continue;
      ctx.fillRect(sx - fs / 2, sy - fs / 2, fs, fs);
    }
    if (z > 1.2) {
      ctx.fillStyle = 'rgba(120,255,170,0.10)';
      const gr = fs * 1.8;
      ctx.beginPath();
      for (const f of w.food) {
        const sx = this.toScreenX(f.x);
        const sy = this.toScreenY(f.y);
        if (!visible(sx, sy, 6)) continue;
        ctx.moveTo(sx + gr, sy);
        ctx.arc(sx, sy, gr, 0, TAU);
      }
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // selected creature's senses
    if (selected && selected.alive) {
      const sx = this.toScreenX(selected.x);
      const sy = this.toScreenY(selected.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, selected.genome.sense * z, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      const f = selected.seeFood;
      if (f && f.alive) {
        ctx.strokeStyle = 'rgba(120,255,170,0.5)';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + w.wrapDx(f.x - selected.x) * z, sy + w.wrapDy(f.y - selected.y) * z);
        ctx.stroke();
      }
      const p = selected.seePeer;
      if (p && p.alive) {
        ctx.strokeStyle = p.species === selected.species ? 'rgba(140,190,255,0.5)' : 'rgba(255,120,120,0.55)';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + w.wrapDx(p.x - selected.x) * z, sy + w.wrapDy(p.y - selected.y) * z);
        ctx.stroke();
      }
    }

    // creatures
    for (const c of w.creatures) {
      const sx = this.toScreenX(c.x);
      const sy = this.toScreenY(c.y);
      const r = c.radius * z;
      if (!visible(sx, sy, r * 4 + 4)) continue;
      const sp = w.species.get(c.species);
      const dim = hoverSpecies !== null && hoverSpecies !== c.species;
      this.drawCreature(c, sp, sx, sy, r, dim);
    }

    if (selected && selected.alive) {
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
  }

  drawCreature(c, sp, sx, sy, r, dim) {
    const ctx = this.ctx;
    const hue = sp ? sp.hue : 0;
    const e = Math.max(0, Math.min(1, c.energy / c.cap));
    const light = 42 + e * 26;
    const alpha = dim ? 0.18 : 1;
    const diet = c.genome.diet;
    const a = c.angle;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    ctx.globalAlpha = alpha;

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
      const bx = sx - ca * (r * 0.8 + tailLen * t) - sa * wig;
      const by = sy - sa * (r * 0.8 + tailLen * t) + ca * wig;
      ctx.lineTo(bx, by);
    }
    ctx.stroke();

    // body: elongated for carnivores, round for grazers
    const elong = 1 + diet * 0.6;
    ctx.fillStyle = `hsl(${hue},${55 + diet * 25}%,${light}%)`;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * elong, r / Math.sqrt(elong), a, 0, TAU);
    ctx.fill();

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

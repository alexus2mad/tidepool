// The whole sea, drawn on the GPU: the floor, then everything on it, the
// creatures, the plants that hide them, light, and a last pass that adds bloom
// and the bend of moving water. What matters for smoothness is that every layer
// is worked out afresh for the exact moment of the frame.
import { OceanGL } from './ocean-gl.js?v=202612230033';
import { Bodies, speciesLook, drawPortrait, fishLength } from './bodies.js?v=202612230033';
import { tintRGB } from './color.js?v=202612230033';
import { GIFT_FX, STAYS, giftMoment } from './gift-fx.js?v=202612230033';
import { ease } from './motion.js?v=202612230033';
import {
  QUAD_VS, SLOPE_FS, RAYS_VS, RAYS_FS, RAYS_N, FISH_VS, FISH_FS, ANIMAL_VS, ANIMAL_FS, BLADE_VS, BLADE_FS, SPRITE_VS, SPRITE_FS,
  WAKE_FADE_FS, SPLAT_VS, SPLAT_FS, BLUR_DOWN_FS, BLUR_UP_FS, FINISH_FS,
} from './shaders.js?v=202612230033';

const TAU = Math.PI * 2;
const HAB_SEAGRASS = 2;
const CAUSTIC_PX = 512;
// an irregular number in 0..1 (a regular one lines things up into spirals)
const scatter = (k) => {
  const v = Math.sin(k * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const [GLOW, STONE, CORAL, MOTE, BUBBLE, CLOUD, BAR] = [0, 1, 2, 3, 4, 5, 6];

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u, at: (name) => gl.getAttribLocation(p, name) };
}

// ---------------------------------------------------------------- creatures
const FISH_FLOATS = 48;
const FISH_ATTRS = ['aS0', 'aS1', 'aS2', 'aS3', 'aForm', 'aLook', 'aBase', 'aMark', 'aState', 'aMore', 'aHunt', 'aWear'];
const ANIMAL_FLOATS = FISH_FLOATS + 4; // (and aGift)

// the shared mesh: fins first, so the body covers their roots
function fishMesh(limbs) {
  const v = [], idx = [];
  const grid = (part, nu, nv, side) => {
    const base = v.length / 4;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) v.push(part, i / nu, (j / nv) * 2 - 1, side);
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j, b = a + nv + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  };
  if (limbs) for (let k = 9; k >= 0; k--) grid(4, 16, 2, k);
  for (const side of [1, -1]) grid(3, limbs ? 6 : 4, limbs ? 8 : 4, side);
  for (const side of [1, -1]) grid(2, limbs ? 8 : 6, limbs ? 12 : 6, side);
  grid(1, 8, 8, 0);
  grid(0, limbs ? 56 : 28, limbs ? 8 : 4, 0);
  if (limbs) for (let k = 0; k < 6; k++) grid(5, 12, 2, k);
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}

export class FishLayer {
  // limbs: the layer for species with a gift, which have shapes of their own
  constructor(gl, limbs = false) {
    this.gl = gl;
    this.floats = limbs ? ANIMAL_FLOATS : FISH_FLOATS;
    this.prog = program(gl, limbs ? ANIMAL_VS : FISH_VS, limbs ? ANIMAL_FS : FISH_FS);
    this.data = new Float32Array(this.floats * (limbs ? 32 : 256));
    this.n = 0;
    this.below = 0; // of the gifted: how many lie under the other fish (the dead, and prey in jaws)
    this.gifted = limbs ? null : new FishLayer(gl, true);
    const mesh = fishMesh(limbs);
    this.count = mesh.idx.length;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.v, gl.STATIC_DRAW);
    const m = this.prog.at('aMesh');
    gl.enableVertexAttribArray(m);
    gl.vertexAttribPointer(m, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    this.at = (limbs ? [...FISH_ATTRS, 'aGift'] : FISH_ATTRS).map((name) => this.prog.at(name));
    for (const a of this.at) {
      if (a < 0) continue;
      gl.enableVertexAttribArray(a);
      gl.vertexAttribDivisor(a, 1);
    }
    this.from(0);
    gl.bindVertexArray(null);
  }
  // read the instances from the nth on
  from(n) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    this.at.forEach((a, i) => {
      if (a >= 0) gl.vertexAttribPointer(a, 4, gl.FLOAT, false, this.floats * 4, n * this.floats * 4 + i * 16);
    });
  }
  clear() {
    this.n = this.below = 0;
    if (this.gifted) this.gifted.clear();
  }
  // sp: seven joints in world px; map them with (x - ox) * k + px
  add(sp, k, ox, oy, px, py, r, c, look, hue, alpha, time) {
    if (look.form && this.gifted) return this.gifted.add(sp, k, ox, oy, px, py, r, c, look, hue, alpha, time);
    if ((this.n + 1) * this.floats > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    const D = this.data;
    let o = this.n++ * this.floats;
    for (let i = 0; i < 7; i++) {
      D[o++] = (sp[2 * i] - ox) * k + px;
      D[o++] = (sp[2 * i + 1] - oy) * k + py;
    }
    D[o++] = r;
    D[o++] = (c.phase || 0) % (TAU * 1000);
    D[o++] = c.effort ?? 0.5;
    D[o++] = c.genome.diet;
    D[o++] = look.tail;
    D[o++] = look.fin;
    D[o++] = look.plump;
    D[o++] = look.pattern;
    D[o++] = look.bands;
    D[o++] = look.nose;
    // predators run a little deeper in colour, filter feeders a little paler
    const diet = c.genome.diet;
    const base = tintRGB(hue, 0.75 - 0.08 * diet, 0.115 + 0.035 * diet);
    const dark = look.pattern === 3 || look.nose > 0.72;
    const mark = tintRGB(hue + look.mark, dark ? 0.93 : 0.45, dark ? 0.05 : 0.1);
    if (look.form) {
      // half the species' colour, half the animal's own
      for (let i = 0; i < 3; i++) {
        base[i] += (look.skin[i] - base[i]) * 0.55;
        mark[i] = mark[i] * (dark ? 0.12 : 0.3) + look.spot[i] * (dark ? 0.88 : 0.7);
      }
    }
    if (c.blend > 0.01) {
      // camouflage: body and markings take on the colours of the floor below
      const f = FLOOR[c.floor] || FLOOR[1], q = 0.88 * c.blend;
      for (let i = 0; i < 3; i++) {
        base[i] += (f[i] - base[i]) * q;
        mark[i] += (f[i] * 0.78 - mark[i]) * q;
      }
    }
    D[o++] = base[0];
    D[o++] = base[1];
    D[o++] = base[2];
    D[o++] = alpha;
    D[o++] = mark[0];
    D[o++] = mark[1];
    D[o++] = mark[2];
    D[o++] = c.glow || 0;
    D[o++] = c.poison || 0;
    D[o++] = c.armour || 0;
    D[o++] = c.sick > 0 ? 1 : 0;
    D[o++] = c.energy / (c.cap || 1);
    D[o++] = c.puff ?? (c.puffed ? 1 : 0);
    D[o++] = c.eyes || 0;
    D[o++] = c.parasites || 0;
    D[o++] = time;
    const seed = ((c.id || 0) * 0.618034) % 1;
    D[o++] = c.jaw || 0;
    D[o++] = c.bend || 0;
    D[o++] = c.grip ? c.grip.share * c.grip.k : -(c.clench || 0); // (below 0: prey shows between its teeth)
    D[o++] = c.isBody ? seed : c.bulgeAt || 0;
    D[o++] = c.bulge || 0;
    D[o++] = c.marks || 0;
    D[o++] = c.limp || 0;
    D[o++] = c.isBody ? c.left : 2 + seed;
    if (this.floats === FISH_FLOATS) return;
    D[o++] = look.form;
    D[o++] = c.act || 0;
    D[o++] = look.other;
    D[o++] = c.angle || 0;
    if (c.isBody || c.grip) this.below = this.n;
  }
  upload() {
    if (this.gifted && this.gifted.n) this.gifted.upload();
    if (!this.n) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * this.floats), gl.DYNAMIC_DRAW);
  }
  draw(shadow, first = 0, end = this.n) {
    if (end <= first) return;
    const gl = this.gl;
    gl.uniform1f(this.prog.u.uShadow, shadow);
    gl.bindVertexArray(this.vao);
    if (this.first !== first) this.from((this.first = first));
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, end - first);
  }
  // Shadows, then everyone. begin(prog) sets a program up with the view's uniforms.
  swim(begin, shadow) {
    const g = this.gifted;
    if (shadow > 0) {
      if (g.n) begin(g.prog), g.draw(shadow);
      begin(this.prog);
      this.draw(shadow);
    }
    if (g.below) begin(g.prog), g.draw(0, 0, g.below);
    if (this.n && (g.below || !(shadow > 0))) begin(this.prog);
    this.draw(0);
    if (g.n > g.below) begin(g.prog), g.draw(0, g.below, g.n);
  }
}

// what camouflage copies, by habitat (terrain.js HAB)
const FLOOR = [[0.2, 0.3, 0.36], [0.7, 0.66, 0.5], [0.34, 0.47, 0.27], [0.6, 0.5, 0.42], [0.42, 0.44, 0.4], [0.4, 0.4, 0.2], [0.46, 0.42, 0.33], [0.4, 0.42, 0.3], [0.42, 0.42, 0.4]];

// ---------------------------------------------------------------- plants
class BladeLayer {
  constructor(gl, prog) {
    this.gl = gl;
    this.prog = prog;
    const strip = [];
    for (let i = 0; i <= 9; i++) strip.push(i / 9, -1, i / 9, 1);
    this.verts = strip.length / 2;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
    const a = prog.at('aStrip');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer();
    this.a0 = prog.at('aB0');
    this.a1 = prog.at('aB1');
    for (const l of [this.a0, this.a1]) {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribDivisor(l, 1);
    }
    gl.bindVertexArray(null);
    this.beds = []; // { x, y, r, from, n }
  }
  // beds: [{ x, y, r, blades: [x, y, angle, length, phase, width, shade, kind, ...] }]
  set(beds) {
    let n = 0;
    for (const b of beds) n += b.blades.length;
    const d = new Float32Array(n);
    let o = 0;
    this.beds = beds.map((b) => {
      d.set(b.blades, o);
      const bed = { x: b.x, y: b.y, r: b.r, from: o * 4, n: b.blades.length / 8 };
      o += b.blades.length;
      return bed;
    });
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, d, this.gl.STATIC_DRAW);
  }
  draw(view) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const b of this.beds) {
      if (!b.n || !view.sees(b.x, b.y, b.r + 50)) continue;
      gl.vertexAttribPointer(this.a0, 4, gl.FLOAT, false, 32, b.from);
      gl.vertexAttribPointer(this.a1, 4, gl.FLOAT, false, 32, b.from + 16);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.verts, b.n);
    }
  }
}

function seededRandom(s) {
  return () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
}

function meadowBeds(t) {
  const B = 160, cols = Math.ceil(t.W / B), beds = new Map();
  const rnd = seededRandom(1234567);
  const hab = (i, j) => t.rgba[(Math.min(t.R - 1, Math.max(0, j)) * t.C + Math.min(t.C - 1, Math.max(0, i))) * 4 + 1];
  const step = 3;
  for (let j = 0; j < t.R; j += step) {
    for (let i = 0; i < t.C; i += step) {
      if (hab(i, j) !== HAB_SEAGRASS) continue;
      // fewer toward the meadow's edge, so it frays instead of following the grid
      let edge = 0;
      for (const [di, dj] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [3, 3], [3, -3], [-3, 3]]) if (hab(i + di, j + dj) !== HAB_SEAGRASS) edge++;
      if (rnd() < edge * 0.11) continue;
      const x = (i + (rnd() - 0.5) * step * 2) * t.cell, y = (j + (rnd() - 0.5) * step * 2) * t.cell;
      const bi = Math.floor(x / B), bj = Math.floor(y / B), k = bj * cols + bi;
      let bed = beds.get(k);
      if (!bed) beds.set(k, (bed = { x: (bi + 0.5) * B, y: (bj + 0.5) * B, r: B * 0.75, blades: [] }));
      // neighbours lean the same way, as if combed by the water
      const a = Math.sin(x * 0.006 + 1.3) * 1.5 + Math.cos(y * 0.0083 - x * 0.002) * 1.7, ph = rnd() * TAU, len = 11 + rnd() * 13;
      for (let b = 0; b < 4; b++) bed.blades.push(x + (rnd() - 0.5) * 9, y + (rnd() - 0.5) * 9, a + (rnd() - 0.5) * 1.1, len * (0.65 + rnd() * 0.5), ph + b * 0.5, 0.5 + rnd() * 0.35, rnd(), 0);
    }
  }
  return [...beds.values()];
}
function kelpBeds(kelp) {
  return kelp.map((k) => {
    const rnd = seededRandom((Math.round(k.x) * 73856093) ^ (Math.round(k.y) * 19349663));
    const n = Math.round((k.r * k.r) / 52), blades = [];
    for (let i = 0; i < n; i++) {
      const rr = k.r * Math.sqrt(rnd()) * 0.95, a = rnd() * TAU;
      blades.push(k.x + Math.cos(a) * rr, k.y + Math.sin(a) * rr, rnd() * TAU, 18 + rnd() * 32, rnd() * TAU, 1.3 + rnd() * 1.5, rnd(), 1);
    }
    return { x: k.x, y: k.y, r: k.r, blades };
  });
}

// ---------------------------------------------------------------- small things
const SPRITE_FLOATS = 12;
class SpriteLayer {
  constructor(gl, prog, corners) {
    this.gl = gl;
    this.data = new Float32Array(SPRITE_FLOATS * 1024);
    this.n = 0;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    const a = prog.at('aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    ['aR', 'aK', 'aC'].forEach((name, i) => {
      const l = prog.at(name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, SPRITE_FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(l, 1);
    });
    gl.bindVertexArray(null);
  }
  add(kind, x, y, rx, ry, angle, r, g, b, a, light = 0, seed = 0) {
    if ((this.n + 1) * SPRITE_FLOATS > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    const D = this.data;
    let o = this.n++ * SPRITE_FLOATS;
    D[o++] = x;
    D[o++] = y;
    D[o++] = rx;
    D[o++] = ry;
    D[o++] = angle;
    D[o++] = kind;
    D[o++] = light;
    D[o++] = seed;
    D[o++] = r;
    D[o++] = g;
    D[o++] = b;
    D[o++] = a;
  }
  draw() {
    if (!this.n) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * SPRITE_FLOATS), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    this.n = 0;
  }
}

// ---------------------------------------------------------------- the scene
export class SceneGL {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL2');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float render targets');
    this.gl = gl;
    this.floor = new OceanGL(gl);
    this.fish = new FishLayer(gl);
    this.P = {
      slope: program(gl, QUAD_VS, SLOPE_FS),
      rays: program(gl, RAYS_VS, RAYS_FS),
      blade: program(gl, BLADE_VS, BLADE_FS),
      sprite: program(gl, SPRITE_VS, SPRITE_FS),
      fade: program(gl, QUAD_VS, WAKE_FADE_FS),
      splat: program(gl, SPLAT_VS, SPLAT_FS),
      down: program(gl, QUAD_VS, BLUR_DOWN_FS),
      up: program(gl, QUAD_VS, BLUR_UP_FS),
      finish: program(gl, QUAD_VS, FINISH_FS),
    };
    this.corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    // every full-screen pass keeps aPos at the place its program gave it
    this.quads = new Map();
    this.grass = new BladeLayer(gl, this.P.blade);
    this.kelp = new BladeLayer(gl, this.P.blade);
    this.under = new SpriteLayer(gl, this.P.sprite, this.corners);
    this.halo = new SpriteLayer(gl, this.P.sprite, this.corners); // light around glowing creatures
    this.mid = new SpriteLayer(gl, this.P.sprite, this.corners); // coral, over the creatures in it
    this.over = new SpriteLayer(gl, this.P.sprite, this.corners);
    // the wake's splats
    this.splatData = new Float32Array(6 * 1024);
    this.splatVao = gl.createVertexArray();
    gl.bindVertexArray(this.splatVao);
    const a = this.P.splat.at('aPos'), r = this.P.splat.at('aR'), v = this.P.splat.at('aV');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.splatBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.splatBuf);
    gl.enableVertexAttribArray(r);
    gl.vertexAttribPointer(r, 4, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(r, 1);
    gl.enableVertexAttribArray(v);
    gl.vertexAttribPointer(v, 2, gl.FLOAT, false, 24, 16);
    gl.vertexAttribDivisor(v, 1);
    gl.bindVertexArray(null);

    this.caustics = this.target(CAUSTIC_PX, CAUSTIC_PX, gl.RGBA16F, gl.REPEAT, true);
    this.noBuffers = gl.createVertexArray();
    this.bodies = new Bodies();
    this.quality = 2; // 2 full, 1 lighter, 0 lightest
    this.lost = false;
    this.lastTime = 0;
    this.prev = null;
    this.snow = [];
    const rnd = seededRandom(99);
    for (let i = 0; i < 170; i++) this.snow.push({ x: rnd(), y: rnd(), k: i < 110 ? 0.6 + rnd() * 0.35 : 1.12 + rnd() * 0.2, s: rnd(), ph: rnd() * TAU });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
  }

  target(w, h, format = this.gl.RGBA16F, wrap = this.gl.CLAMP_TO_EDGE, mips = false) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('render target not supported');
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h };
  }
  drop(t) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fb);
  }

  resize(vw, vh, dpr) {
    const q = this.quality;
    const s = q === 2 ? Math.min(dpr, 2) : q === 1 ? Math.min(dpr, 1.25) : 0.8;
    const w = Math.max(1, Math.round(vw * s)), h = Math.max(1, Math.round(vh * s));
    this.vw = vw;
    this.vh = vh;
    this.dpr = dpr;
    if (this.main && this.main.w === w && this.main.h === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    for (const t of [this.main, this.floorT, this.wakeA, this.wakeB, ...(this.mips || [])]) this.drop(t);
    this.main = this.target(w, h);
    // the floor is soft: it needs no retina sharpness
    const fs = q === 0 ? 0.7 : 1;
    this.floorT = this.target(Math.max(1, Math.round(vw * fs)), Math.max(1, Math.round(vh * fs)));
    this.wakeA = this.target(Math.max(2, Math.round(vw / 7)), Math.max(2, Math.round(vh / 7)));
    this.wakeB = this.target(this.wakeA.w, this.wakeA.h);
    this.mips = [];
    for (let i = 0, a = Math.round(vw / 2), b = Math.round(vh / 2); i < 5; i++, a = Math.round(a / 2), b = Math.round(b / 2)) this.mips.push(this.target(Math.max(2, a), Math.max(2, b)));
    this.prev = null;
  }
  setQuality(q) {
    if (q === this.quality) return;
    this.quality = q;
    this.resize(this.vw, this.vh, this.dpr);
  }

  // a full-screen pass into target t (or the canvas)
  pass(prog, t, textures, set) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
    gl.useProgram(prog.p);
    let i = 0;
    for (const name in textures) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, textures[name]);
      gl.uniform1i(prog.u[name], i++);
    }
    set && set(prog.u);
    let vao = this.quads.get(prog);
    if (!vao) {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
      const a = prog.at('aPos');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      this.quads.set(prog, vao);
    }
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  common(prog, s) {
    const gl = this.gl, u = prog.u;
    gl.useProgram(prog.p);
    gl.uniform2f(u.uView, s.vw, s.vh);
    gl.uniform3f(u.uCam, s.camX, s.camY, s.zoom);
    gl.uniform2f(u.uCenter, s.cx, s.cy);
    if (u.uWorld) gl.uniform2f(u.uWorld, s.W, s.H);
    if (u.uTime) gl.uniform1f(u.uTime, s.time);
    if (u.uLight) gl.uniform1f(u.uLight, s.light);
    if (u.uDusk) gl.uniform1f(u.uDusk, s.dusk);
    const tex = { uTer: this.floor.terTex, uCaus: this.caustics.tex, uWake: this.wakeA.tex, uLife: this.floor.lifeTex };
    let i = 0;
    for (const name in tex) {
      if (!u[name]) continue;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex[name]);
      gl.uniform1i(u[name], i++);
    }
  }

  // s: the view (camera, size, light, time); w: the world; look: what is selected or hovered
  draw(s, w, look) {
    if (this.lost) return false;
    const gl = this.gl;
    const dt = Math.min(0.05, Math.max(0.001, s.time - this.lastTime));
    this.lastTime = s.time;
    const z = s.zoom;
    const X = (x) => (x - s.camX) * z + s.cx, Y = (y) => (y - s.camY) * z + s.cy;
    const view = { sees: (x, y, r) => X(x) > -r * z && X(x) < s.vw + r * z && Y(y) > -r * z && Y(y) < s.vh + r * z };
    if (w.terrain) this.floor.setTerrain(w.terrain);
    if (w.fields) this.floor.setFields(w.fields);
    if (s.showTemp && w.envT) this.floor.setTemperature(w.envT, w.envCols, w.envRows, `${w.envVersion}:${w.seed}`);
    if (w.terrain && this.grassOf !== w.terrain) {
      this.grassOf = w.terrain;
      this.grass.set(meadowBeds(w.terrain));
    }
    if (w.kelp && this.kelpOf !== w.kelp) {
      this.kelpOf = w.kelp;
      this.kelp.set(kelpBeds(w.kelp));
    }

    this.collect(s, w, look, X, Y, dt);

    gl.disable(gl.BLEND);
    this.pass(this.P.slope, this.caustics, {}, (u) => gl.uniform1f(u.uTime, s.time));
    if (s.light > 0.02) {
      // rays of light, adding up where they land
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.P.rays.p);
      gl.uniform1f(this.P.rays.u.uTime, s.time);
      gl.uniform1f(this.P.rays.u.uPx, CAUSTIC_PX);
      gl.bindVertexArray(this.noBuffers);
      gl.drawArrays(gl.TRIANGLES, 0, RAYS_N * RAYS_N * 6);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.caustics.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.stirWater(s, dt);

    // the floor
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.floorT.fb);
    this.floor.draw(s, this.floorT.w, this.floorT.h, this.caustics.tex);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.floorT.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.main.fb);
    gl.blitFramebuffer(0, 0, this.floorT.w, this.floorT.h, 0, 0, this.main.w, this.main.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);

    // everything on it, from the bottom up (colours carry their opacity)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.main.fb);
    gl.viewport(0, 0, this.main.w, this.main.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.common(this.P.sprite, s);
    this.under.draw();
    const [fx, fy] = w.current(s.camX, s.camY);
    const blades = (layer, fade) => {
      if (fade <= 0.01) return;
      this.common(this.P.blade, s);
      gl.uniform2f(this.P.blade.u.uFlow, fx, fy);
      gl.uniform1f(this.P.blade.u.uFade, fade);
      layer.draw(view);
    };
    blades(this.grass, Math.min(1, Math.max(0, (z - 0.5) / 0.5)));
    this.common(this.P.sprite, s);
    this.halo.draw();
    this.fish.upload();
    this.fish.swim((p) => this.common(p, s), z > 0.5 ? Math.min(1, (z - 0.5) * 1.5) * (0.45 + 0.55 * s.light) : 0);
    this.coral(w, X, Y, z, s);
    this.common(this.P.sprite, s);
    this.mid.draw();
    blades(this.kelp, 1);
    this.common(this.P.sprite, s);
    this.over.draw();
    gl.disable(gl.BLEND);

    // bloom: only what is truly bright spreads light
    const M = this.mips;
    const bloom = this.quality > 0;
    if (bloom) {
      let from = this.main;
      M.forEach((m, i) => {
        this.pass(this.P.down, m, { uTex: from.tex }, (u) => {
          gl.uniform2f(u.uPx, 1 / from.w, 1 / from.h);
          gl.uniform1f(u.uCut, i === 0 ? 0.72 : 0);
        });
        from = m;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = M.length - 1; i > 0; i--) this.pass(this.P.up, M[i - 1], { uTex: M[i].tex }, (u) => gl.uniform2f(u.uPx, 0.5 / M[i].w, 0.5 / M[i].h));
      gl.disable(gl.BLEND);
    }
    this.pass(this.P.finish, null, { uTex: this.main.tex, uBloom: M[0].tex, uWake: this.wakeA.tex }, (u) => {
      gl.uniform2f(u.uView, s.vw, s.vh);
      gl.uniform1f(u.uTime, s.time % 3600);
      gl.uniform1f(u.uLight, s.light);
      gl.uniform1f(u.uDusk, s.dusk);
      gl.uniform1f(u.uBloomK, bloom ? 0.24 + 0.2 * (1 - s.light) : 0);
      gl.uniform1f(u.uShafts, s.ocean ? 0.075 * s.light : 0);
    });
    return true;
  }

  // Creatures push the water aside as they go; it settles in half a second.
  stirWater(s, dt) {
    const gl = this.gl;
    const p = this.prev, k = p ? p.zoom / s.zoom : 1;
    const shift = p
      ? [k, k, (-s.cx * k + (s.camX - p.camX) * p.zoom + p.cx) / s.vw, 1 - k + (s.cy * k - (s.camY - p.camY) * p.zoom - p.cy) / s.vh]
      : [1, 1, 0, 0];
    this.prev = { camX: s.camX, camY: s.camY, zoom: s.zoom, cx: s.cx, cy: s.cy };
    if (this.quality === 0) return;
    this.pass(this.P.fade, this.wakeB, { uTex: this.wakeA.tex }, (u) => {
      gl.uniform4f(u.uShift, ...shift);
      gl.uniform1f(u.uKeep, Math.exp(-dt / 0.42));
      gl.uniform2f(u.uPx, 1 / this.wakeA.w, 1 / this.wakeA.h);
    });
    if (this.splats) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.P.splat.p);
      gl.uniform2f(this.P.splat.u.uView, s.vw, s.vh);
      gl.bindVertexArray(this.splatVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.splatBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.splatData.subarray(0, this.splats * 6), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.splats);
      gl.disable(gl.BLEND);
    }
    [this.wakeA, this.wakeB] = [this.wakeB, this.wakeA];
  }
  splat(x, y, r, vx, vy) {
    if ((this.splats + 1) * 6 > this.splatData.length) return;
    this.splatData.set([x, y, r, 0, vx, vy], this.splats++ * 6);
  }

  // Lay out this frame's creatures and small things.
  collect(s, w, look, X, Y, dt) {
    const z = s.zoom, night = 1 - s.light, time = s.time;
    const U = this.under, O = this.over;
    const on = (x, y, m) => x > -m && x < s.vw + m && y > -m && y < s.vh + m;
    this.splats = 0;

    // ---- the water: seeps, blooms, upwellings, warm vents
    if (w.opts.environment !== false) {
      w.plumes.forEach((p, i) => {
        const k = w.plumeStrength(p), x = X(p.x), y = Y(p.y), r = p.r * 1.9 * z;
        if (k > 0.03 && on(x, y, r)) U.add(CLOUD, x, y, r, r, 0, 0.55, 0.66, 0.36, (0.24 - 0.13 * night) * k, 0, i * 3.7);
      });
    }
    for (const b of w.blooms || []) {
      const x = X(b.x), y = Y(b.y), r = b.r * 1.6 * z;
      if (b.s < 0.05 || !on(x, y, r)) continue;
      const c = b.krill ? [0.95, 0.5, 0.55] : b.spoiled ? [0.85, 0.3, 0.25] : [0.75, 0.75, 0.35];
      U.add(CLOUD, x, y, r, r, 0, ...c, 0.15 * b.s, 1, b.r);
    }
    for (const u of w.upwellings || []) {
      const x = X(u.x), y = Y(u.y), r = u.r * 1.4 * z;
      if (u.s > 0.05 && on(x, y, r)) U.add(CLOUD, x, y, r, r, 0, 0.35, 0.68, 0.95, 0.17 * u.s, 1, u.r);
    }
    this.vents(s, w, X, Y, on, night);
    this.whales(s, w, X, Y, on);
    this.geysers(s, w, X, Y, on);

    // ---- loose stones, built reefs
    const peb = w.pebbles || [];
    for (let i = 0; i < peb.length; i++) {
      const p = peb[i], x = X(p.x), y = Y(p.y), r = Math.max(0.7, p.r * z);
      if (!on(x, y, r + 3)) continue;
      const a = i * 2.399963, g = 0.42 + ((i * 7) % 5) * 0.03;
      if (r > 2) U.add(GLOW, x + r * 0.3, y + r * 0.45, r * 1.5, r * 1.2, a, 0, 0.02, 0.04, 0.4);
      U.add(STONE, x, y, r, r * 0.76, a, g + 0.05, g + 0.02, g - 0.03, 1, 0, i);
    }
    for (const k of w.rocks) {
      const x = X(k.x), y = Y(k.y), r = k.r * z;
      if (on(x, y, r + 4)) U.add(GLOW, x + r * 0.25, y + r * 0.35, r * 1.5, r * 1.5, 0, 0, 0.02, 0.04, 0.45);
    }
    w.rocks.forEach((k, i) => {
      const x = X(k.x), y = Y(k.y), r = k.r * z;
      if (on(x, y, r + 4)) U.add(STONE, x, y, r * 1.08, r * 1.04, i * 1.7, 0.42, 0.46, 0.44, 1, 0, i * 1.3);
    });
    // what is under coral heads
    for (const b of w.bushes || []) {
      const x = X(b.x), y = Y(b.y), r = b.r * z * 1.3;
      if (on(x, y, r)) U.add(CLOUD, x, y, r, r, 0, 0.42, 0.24, 0.27, 0.5, 0, b.x);
    }

    // ---- drifting meat and krill
    const f = w.foodXY, fs = Math.max(0.9, 1.1 * Math.min(z, 2.6));
    for (let i = 0; i < f.length; i += 3) {
      const wob = Math.sin(time * 0.9 + i) * 1.3 * z, x = X(f[i]) + wob, y = Y(f[i + 1]) + Math.cos(time * 0.7 + i * 1.7) * 1.3 * z;
      if (!on(x, y, 8)) continue;
      if (f[i + 2] === 3) {
        U.add(MOTE, x, y, fs * 2.1, fs * 1.1, time * 0.4 + i, 1, 0.62, 0.64, z < 0.6 ? 0.6 : 0.9);
        if (night > 0.3 && z > 0.6) U.add(GLOW, x, y, fs * 5, fs * 5, 0, 1, 0.5, 0.6, 0.14 * night * Math.min(1, z - 0.6), 1);
      } else U.add(MOTE, x, y, fs * 1.5, fs * 1.1, i, 0.8, 0.47, 0.4, 0.72);
    }

    // ---- creatures
    const fish = this.fish;
    fish.clear();
    const sel = look.selected;
    const put = (c, ghost) => {
      const x = X(c.x), y = Y(c.y), r0 = c.radius * z;
      if (!on(x, y, r0 * 6 + 8)) return;
      // (a body is what it was in life)
      if (c.isBody && c.gift === undefined) c.gift = w.species.get(c.species)?.gift;
      const lk = speciesLook(c.species, c.gift), L = fishLength(c, lk);
      if (lk.form) c.act = (c.act || 0) + ((c.shelled || c.air ? 1 : 0) - (c.act || 0)) * ease(dt, c.air || c.shelled ? 0.1 : 0.22);
      // (without its tail it is shorter; the new one grows slowly)
      c.stub = (c.stub || 0) + ((c.docked && !c.isBody ? 1 : 0) - (c.stub || 0)) * ease(dt, c.docked ? 0.12 : 1.5);
      const joints = this.bodies.spine(c, L * (1 - 0.24 * c.stub));
      if (c === sel) (c.mid = c.mid || {}), (c.mid.x = joints[6]), (c.mid.y = joints[7]), (c.mid.r = L * 0.5);
      const m = c.m || (c.m = {});
      // pointing at a species lets the others fade back
      const dim = look.hover !== null && look.hover !== c.species && c !== sel ? 0.2 : 1;
      m.dim = m.dim === undefined ? dim : m.dim + (dim - m.dim) * ease(dt, 0.12);
      const hid = (c.covered || c.crevice || c.inGrass) && c !== sel ? 0.68 : 1;
      m.hid = m.hid === undefined ? hid : m.hid + (hid - m.hid) * ease(dt, 0.25);
      c.puff = (c.puff || 0) + ((c.puffed ? 1 : 0) - (c.puff || 0)) * ease(dt, 0.16);
      const sp = w.species.get(c.species), hue = sp ? sp.hue : 0;
      c.eyes = sp ? sp.eyes : 0;
      c.blend = (c.blend || 0) + ((c.isBody ? 0 : c.mask || 0) - (c.blend || 0)) * ease(dt, 0.3);
      if (c.blend > 0.01 && w.terrain && (c.floor === undefined || (w.tick + c.id) % 8 < 1)) c.floor = w.terrainCell(c.x, c.y)?.hab;
      // (the one you follow stays easier to make out)
      const alpha = m.dim * m.hid * (c.fade ?? 1) * (1 - (c === sel ? 0.25 : 0.55) * c.blend) * (c.inked && c !== sel ? 0.75 : 1);
      // from far away they are drawn a little larger than life, or they would vanish
      const small = Math.max(1, 1.95 / r0) * (c.air ? 1 + 0.14 * c.act : 1); // (and nearer to us when it leaps)
      fish.add(joints, z * small, c.x, c.y, x, y, r0 * small, c, lk, hue, alpha, time);
      const glow = (c.glow || 0) * m.dim;
      if (glow > 0.08) {
        const [r, g, b] = tintRGB(hue, 0.78, 0.13), R = Math.max(4, r0 * (3.4 + 1.8 * night));
        this.halo.add(GLOW, x, y, R, R, 0, r, g, b, (0.16 + 0.26 * night) * glow * (c.fade ?? 1), 1);
      }
      if (ghost || !m.sx) return;
      c.lit = (c.lit || 0) + ((c.luring ? 1 : 0) - (c.lit || 0)) * ease(dt, 0.6);
      if (c.lit > 0.02 && r0 > 1.5) {
        // a lure: a small warm light on a thread before its mouth, swaying and breathing
        const sway = Math.sin(time * 1.3 + lk.nose * 6.28) * 0.35, ca = Math.cos(c.angle + sway * 0.5), sa = Math.sin(c.angle + sway * 0.5);
        const nx = X(joints[0]), ny = Y(joints[1]), lx = nx + ca * r0 * 0.95, ly = ny + sa * r0 * 0.95, breathe = 0.8 + 0.2 * Math.sin(time * 1.9 + c.id * 2), q = c.lit * m.dim * breathe;
        this.halo.add(GLOW, lx, ly, r0 * (1.1 + 0.5 * night) + 3, r0 * (1.1 + 0.5 * night) + 3, 0, 1, 0.86, 0.52, (0.22 + 0.16 * night) * q, 1);
        O.add(MOTE, lx, ly, Math.max(0.9, r0 * 0.13), Math.max(0.9, r0 * 0.13), 0, 1, 0.95, 0.75, 0.95 * q, 0.9);
      }
      if (c.venom && r0 > 2) for (let k = 0; k < 3; k++) {
        // venom at work: a thin green trace in the water
        const age = (time * 0.55 + k / 3 + c.id * 0.37) % 1;
        O.add(CLOUD, x - Math.cos(c.angle) * age * r0 * 2.2, y - Math.sin(c.angle) * age * r0 * 2.2, r0 * (0.4 + 0.7 * age), r0 * (0.35 + 0.6 * age), k * 2, 0.55, 0.78, 0.28, 0.2 * Math.sin(Math.PI * age) * m.dim, 0, k * 5);
      }
      const vx = m.sx.v * z, vy = m.sy.v * z, v = Math.hypot(vx, vy);
      const push = c.strike === 2 ? 1.5 : 0.75; // (a lunge shoves the water aside)
      if (r0 > 1.6 && v > 8) this.splat(x, y, r0 * 2.6 + 3, vx * dt * push, vy * dt * push);
      if (c.feeding > 0.15 && r0 > 4) this.grazing(c, r0, X(joints[0]), Y(joints[1]), time, m.dim);
      if ((c.sprinting || c.strike === 2) && r0 > 2.2) {
        // a sprint leaves a thread of bubbles
        for (let k = 0; k < 4; k++) {
          const age = (time * 1.7 + k / 4 + c.id * 0.37) % 1, back = joints;
          const bx = X(back[12]) - Math.cos(c.angle) * age * r0 * 4, by = Y(back[13]) - Math.sin(c.angle) * age * r0 * 4;
          O.add(BUBBLE, bx + Math.sin(k * 5 + time * 6) * r0 * 0.25, by, r0 * 0.16 * (1 + age), r0 * 0.16 * (1 + age), 0, 0.86, 0.97, 1, 0.65 * (1 - age) * m.dim);
        }
      }
    };
    for (const c of w.bodies) put(c, true);
    for (const c of w.ghosts) put(c, true);
    // (prey first, so that the jaws that hold it close over it)
    for (const c of w.creatures) if (c.grip) put(c, false);
    for (const c of w.creatures) if (c !== sel && !c.grip) put(c, false);
    this.meals(s, w, X, Y, on, dt);
    if (sel && !sel.grip && sel.alive) put(sel, false);

    // ---- moments
    for (const e of w.flashes) {
      // two creatures mated: a soft blush, and motes that drift apart
      const age = (w.tick - e.tick) / 45;
      if (age < 0 || age > 1) continue;
      const x = X(e.x), y = Y(e.y), r = (12 + 26 * age) * z;
      if (!on(x, y, r)) continue;
      const a = Math.sin(Math.PI * Math.sqrt(age));
      O.add(GLOW, x, y, r, r, 0, 1, 0.56, 0.74, 0.3 * a, 1);
      if (z > 0.8) for (let k = 0; k < 7; k++) O.add(MOTE, x + Math.cos(k * 2.4 + e.x) * r * 0.6 * age ** 0.6, y + Math.sin(k * 2.4 + e.x) * r * 0.6 * age ** 0.6, 1.3 * z, 1.3 * z, 0, 1, 0.8, 0.88, a * 0.8, 0.6);
    }
    this.effects(s, look.effects, X, Y, dt);
    this.marineSnow(s, w, dt);
  }

  // What feeding stirs up at the mouth: plankton drawn in, crumbs of algae, puffs of silt.
  grazing(c, r, x, y, time, dim) {
    const O = this.over, hx = Math.cos(c.angle), hy = Math.sin(c.angle), a = dim * Math.min(1, c.feeding * 1.6) * Math.min(1, (r - 4) / 4);
    for (let k = 0; k < 4; k++) {
      const n = time * (c.feedsOn === 1 ? 0.9 : 0.55) + k / 4 + c.id * 0.37, t = n % 1, h = scatter(Math.floor(n) * 7 + k + (c.id % 97)), side = (h - 0.5) * 2;
      if (c.feedsOn === 1) {
        const d = r * 1.5 * (1 - t);
        O.add(MOTE, x + hx * d - hy * side * d * 0.6, y + hy * d + hx * side * d * 0.6, 0.7 + r * 0.03, 0.7 + r * 0.03, 0, 0.75, 0.95, 0.62, 0.75 * a * Math.sin(Math.PI * t), 0.3);
      } else if (c.feedsOn === 2) {
        const d = r * (0.15 + 0.8 * t);
        O.add(MOTE, x + (hx * 0.4 - hy * side) * d, y + (hy * 0.4 + hx * side) * d, 0.8 + r * 0.05, 0.6 + r * 0.03, h * 6 + t * 2, 0.42, 0.66, 0.3, 0.8 * a * (1 - t) * Math.min(1, t * 8));
      } else if (k < 2) {
        const d = r * (0.2 + 0.7 * t), q = r * (0.35 + 0.75 * t);
        O.add(CLOUD, x + (hx * 0.5 - hy * side) * d, y + (hy * 0.5 + hx * side) * d, q, q, h * 6, 0.66, 0.6, 0.47, 0.3 * a * (1 - t) * Math.min(1, t * 6), 0, h * 20);
      }
    }
  }

  // What a strike leaves in the water: bubbles, loose scales, a thin haze that
  // is gone in about a second. Each begins when its moment is on screen.
  meals(s, w, X, Y, on, dt) {
    const O = this.over, z = s.zoom, M = this.moments || (this.moments = []), known = this.known || (this.known = new Set());
    const play = w.motion.play ?? w.tick, rate = w.motion.rate || 0.06;
    for (const e of w.strikes) {
      // (a blow and the bite after it can share a tick, a hunter and a prey)
      const key = `${e.tick} ${e.by} ${e.of} ${e.kind}`;
      if (known.has(key) || play < e.tick) continue;
      known.add(key);
      if (known.size > 600) this.known = new Set([...known].slice(-300));
      if (play - e.tick > rate * 400 || M.length > 40 || !on(X(e.x), Y(e.y), 80)) continue;
      const c = w.byId.get(e.of) || w.byId.get(e.by), sp = w.species.get(e.sp);
      const goes = c && !STAYS.has(e.kind);
      if (e.kind === 'leap') (this.fliers || (this.fliers = [])).push({ id: e.by, r: e.r, t: 0, up: false });
      M.push({ ...e, x: goes ? c.x : e.x, y: goes ? c.y : e.y, x0: e.x, y0: e.y, t: 0, hue: sp ? sp.hue : 0 });
    }
    if (this.fliers && this.fliers.length) this.fliers = this.fliers.filter((f) => {
      // what leapt out comes down again
      const c = w.byId.get(f.id);
      f.t += dt;
      if (!c || f.t > 20) return false;
      if (c.air) f.up = true;
      if (c.air || (!f.up && f.t < 1)) return true;
      if (f.up) M.push({ kind: 'land', tick: w.tick, by: f.id, of: f.id, r: f.r, a: c.angle, x: c.x, y: c.y, x0: c.x, y0: c.y, t: 0, hue: 0 });
      return false;
    });
    let n = 0;
    for (const e of M) {
      e.t += dt;
      const life = GIFT_FX[e.kind] || 1.15, t = e.t / life;
      if (t >= 1) continue;
      M[n++] = e;
      if (e.kind === 'shock') {
        const c = w.byId.get(e.by); // (it goes along with its owner)
        if (c) (e.x = c.x), (e.y = c.y);
      }
      const r = e.r * z, x = X(e.x), y = Y(e.y), hx = Math.cos(e.a), hy = Math.sin(e.a), out = 1 - (1 - t) ** 3;
      if (r < 1.4 || !on(x, y, r * 5)) continue;
      const near = Math.min(1, (r - 1.4) / 2.5), seed = (e.tick + e.of) % 997;
      if (e.t < 0.1 && e.kind !== 'miss') this.splat(x, y, r * 2 + 3, -hx * dt * 60 * z, -hy * dt * 60 * z);
      if (GIFT_FX[e.kind]) {
        giftMoment(this, w, e, t, r, x, y, hx, hy, out, near, seed, X, Y);
        if (e.kind !== 'tail') continue;
      }
      const torn = e.kind === 'bite' || e.kind === 'graze' || e.kind === 'seize' ? 1 : e.kind === 'free' ? 0.7 : e.kind === 'thrash' ? 0.4 : 0;
      if (torn) {
        for (let k = 0; k < 2; k++) {
          const q = r * (0.7 + 1.5 * out) * (0.8 + 0.4 * scatter(seed + k));
          O.add(CLOUD, x + (scatter(seed + k + 5) - 0.5) * r * 1.6 + hx * out * r, y + (scatter(seed + k + 9) - 0.5) * r * 1.6 + hy * out * r, q, q * 0.8, seed + k, 0.62, 0.24, 0.22, 0.13 * torn * near * (1 - t) ** 1.6 * Math.min(1, t * 10), 0, seed + k * 3);
        }
        const [sr, sg, sb] = tintRGB(e.hue, 0.86, 0.06);
        for (let k = 0; k < (e.kind === 'thrash' ? 3 : 5); k++) {
          const g = scatter(seed + k * 3) * TAU, d = r * (0.4 + 2.1 * scatter(seed + k * 5 + 1)) * out, glint = 0.45 + 0.55 * Math.abs(Math.sin(e.t * (4 + k) + k));
          O.add(MOTE, x + Math.cos(g) * d + hx * r * 0.8 * out, y + Math.sin(g) * d + hy * r * 0.8 * out, Math.max(0.7, r * 0.12), Math.max(0.5, r * 0.07), g + e.t * 3, sr, sg, sb, near * glint * (1 - t));
        }
      }
      for (let k = 0; k < (e.kind === 'miss' ? 4 : 2); k++) {
        const g = scatter(seed + k * 7 + 2) * TAU, d = r * (0.3 + 1.6 * scatter(seed + k * 11 + 3)) * out, b = Math.max(0.7, r * (0.05 + 0.08 * scatter(seed + k))) * (0.7 + 0.5 * t);
        O.add(BUBBLE, x + Math.cos(g) * d + hx * r * out, y + Math.sin(g) * d + hy * r * out, b, b, 0, 0.88, 0.97, 1, 0.75 * near * (1 - t) ** 1.3);
      }
    }
    M.length = n;
  }

  vents(s, w, X, Y, on, night) {
    const U = this.under, O = this.over, z = s.zoom, t = s.time;
    w.vents.forEach((v, i) => {
      const x = X(v.x), y = Y(v.y), act = v.s ?? 1, R = v.r * z;
      if (!on(x, y, Math.max(R, 70 * z))) return;
      // the heat around it, breathing slowly
      const br = 0.92 + 0.08 * Math.sin(t * 0.7 + i * 2);
      U.add(GLOW, x, y, 46 * z, 46 * z, 0, 1, 0.42, 0.16, (0.1 + 0.16 * night) * act * br, 1);
      // a field of chimneys: mineral crusts around glowing throats
      for (let k = 0; k < 7; k++) {
        const a = k * 2.399963 + i * 1.7, d = k === 0 ? 0 : (7 + 3.2 * k) * z, r = Math.max(k ? 0.6 : 1.4, (k ? 3 + ((k * 5) % 4) * 0.8 : 6.5) * z);
        const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d;
        if (r > 2) {
          U.add(GLOW, cx + r * 0.4, cy + r * 0.55, r * 2, r * 1.7, 0, 0, 0.02, 0.04, 0.5);
          for (let m = 0; m < 6; m++) {
            const b = m * 1.047 + k, q = r * (0.72 + 0.1 * Math.sin(m * 4.1 + k));
            U.add(STONE, cx + Math.cos(b) * q, cy + Math.sin(b) * q, r * 0.62, r * 0.5, b + 1.57, 0.36, 0.29, 0.26, 1, 0, m + k * 7);
          }
        } else U.add(STONE, cx, cy, r, r * 0.9, a, 0.42, 0.32, 0.27, 1, 0, k);
        U.add(GLOW, cx, cy, r * 0.75, r * 0.75, 0, 0.05, 0.02, 0.02, 0.9);
        U.add(GLOW, cx, cy, r * 0.8, r * 0.8, 0, 1, 0.5, 0.18, (0.55 + 0.35 * night) * act * (0.85 + 0.15 * Math.sin(t * 2.1 + k * 1.9 + i)), 1);
        // mineral smoke rises, widens and thins as the water takes it
        if (z > 0.5 && k < 4) for (let m = 0; m < 4; m++) {
          const age = (t * 0.16 + m / 4 + k * 0.13) % 1, wob = Math.sin(t * 0.8 + m * 2 + k) * 4 * age;
          const q = (3 + 17 * age) * z * (k ? 0.7 : 1);
          O.add(CLOUD, cx + (14 * age + wob) * z, cy - 26 * age * z, q, q, 0, 0.6, 0.54, 0.5, 0.34 * Math.sin(Math.PI * Math.min(1, age * 1.1)) * act, 0, m + k * 3);
        }
      }
    });
  }

  whales(s, w, X, Y, on) {
    const U = this.under, z = s.zoom;
    for (const wh of w.whales || []) {
      const x = X(wh.x), y = Y(wh.y), L = wh.len * z;
      if (!on(x, y, L)) continue;
      const fresh = Math.max(0, 1 - wh.age / wh.life), c = Math.cos(wh.a), n = Math.sin(wh.a);
      const at = (u, v) => [x + c * u * L - n * v * L, y + n * u * L + c * v * L];
      const bar = (u0, v0, u1, v1, th, r, g, b, a) => {
        const [ax, ay] = at(u0, v0), [bx, by] = at(u1, v1);
        U.add(BAR, (ax + bx) / 2, (ay + by) / 2, Math.hypot(bx - ax, by - ay) / 2 + th, th, Math.atan2(by - ay, bx - ax), r, g, b, a);
      };
      U.add(GLOW, x + L * 0.02, y + L * 0.03, L * 0.62, L * 0.24, wh.a, 0, 0.03, 0.05, 0.4);
      if (fresh > 0.02) {
        // flesh: a long tapering body that wastes away
        for (let k = 0; k < 15; k++) {
          const u = -0.46 + k * 0.064, r = (0.135 * Math.sin(Math.PI * Math.min(1, (u + 0.52) / 1.04)) ** 0.8 + 0.012) * L * (0.5 + 0.5 * Math.min(1, fresh * 1.5));
          const [px, py] = at(u, 0);
          U.add(STONE, px, py, r * 1.15, r, wh.a, 0.5, 0.31, 0.32, 0.9 * Math.min(1, fresh * 1.8), 0, 1);
        }
      }
      const a = 0.55 + 0.4 * (1 - fresh), th = Math.max(0.5, L * 0.007);
      bar(-0.48, 0, 0.38, 0, th * 1.2, 0.93, 0.9, 0.81, a);
      for (let k = 0; k < 10; k++) {
        const u = -0.08 + k * 0.045, v = 0.11 * Math.sin((Math.PI * (k + 0.5)) / 10) + 0.025;
        for (const side of [1, -1]) {
          bar(u, 0, u - 0.022, v * 0.6 * side, th, 0.93, 0.9, 0.81, a);
          bar(u - 0.022, v * 0.6 * side, u - 0.06, v * side, th * 0.8, 0.93, 0.9, 0.81, a);
        }
      }
      const [hx, hy] = at(0.44, 0);
      U.add(STONE, hx, hy, L * 0.09, L * 0.052, wh.a, 0.9, 0.87, 0.78, a, 0, 2);
    }
  }

  geysers(s, w, X, Y, on) {
    const U = this.under, O = this.over, z = s.zoom, t = s.time;
    (w.geysers || []).forEach((g, gi) => {
      const x = X(g.x), y = Y(g.y), r = Math.max(2.5, 15 * z);
      if (!on(x, y, r * 13)) return;
      if (g.fed >= 0) U.add(CLOUD, x, y, r * (5 + 6 * Math.min(1, g.fed / 2000)), r * (5 + 6 * Math.min(1, g.fed / 2000)), 0, 1, 0.72, 0.46, 0.24 * Math.exp(-g.fed / 1800), 1, gi);
      // a crust of minerals around the throat
      for (let k = 0; k < 16; k++) {
        const a = k * 2.399963 + gi, d = r * (0.62 + 0.62 * scatter(k + gi * 17)), q = r * (0.34 + 0.26 * scatter(k + 50 + gi * 17));
        U.add(STONE, x + Math.cos(a) * d, y + Math.sin(a) * d, q, q * 0.8, a + 1.57, 0.70, 0.65, 0.53, 1, 0, k + gi);
      }
      U.add(GLOW, x, y, r * 0.95, r * 0.95, 0, 0.05, 0.12, 0.14, 0.95);
      if (g.s > 0 && g.burst < 0) {
        const n = Math.ceil(16 * g.s);
        for (let k = 0; k < n; k++) {
          const age = (t * (0.25 + 0.5 * g.s) + k / n) % 1, a = k * 2.399 + t * 0.2, d = r * (0.1 + age * 2.2), b = z * (1.2 + 1.8 * age) * (0.6 + ((k * 7) % 5) * 0.15);
          O.add(BUBBLE, x + Math.cos(a) * d, y + Math.sin(a) * d, b, b, 0, 0.85, 0.97, 1, Math.sin(Math.PI * age));
        }
      }
      if (g.burst >= 0) {
        const f = Math.min(1, g.burst / 140), R = (40 + 130 * (1 - (1 - f) ** 3)) * z, fade = (1 - f) ** 1.5;
        O.add(CLOUD, x, y, R * 1.25, R * 1.25, 0, 0.72, 0.93, 0.98, 0.75 * fade, 0.7, gi + 3);
        O.add(GLOW, x, y, R * 0.5, R * 0.5, 0, 0.95, 1, 1, 0.75 * fade, 1);
        for (let k = 0; k < 70; k++) {
          const a = k * 2.399963 + g.x, d = R * (0.12 + 0.95 * scatter(k)) * (0.4 + 0.6 * f), b = Math.max(0.8, z * (1.2 + (k % 5) * 0.9));
          O.add(BUBBLE, x + Math.cos(a) * d + Math.sin(t * 5 + k) * z, y + Math.sin(a) * d, b, b, 0, 0.9, 0.99, 1, fade);
        }
        for (let k = 0; k < 8; k++) this.splat(x + Math.cos(k * 0.785) * R * 0.6, y + Math.sin(k * 0.785) * R * 0.6, R * 0.5, Math.cos(k * 0.785) * fade * 2, Math.sin(k * 0.785) * fade * 2);
      }
    });
  }

  // The branches of the coral heads (the same solid ones creatures bump into).
  coral(w, X, Y, z, s) {
    const COL = [[0.88, 0.52, 0.48], [0.90, 0.68, 0.48], [0.68, 0.53, 0.74], [0.88, 0.80, 0.58]];
    const L = w.leaves || [];
    for (let i = 0; i < L.length; i++) {
      const l = L[i], r = l.r * z, x = X(l.x) + Math.sin(i * 12.9) * r * 0.34, y = Y(l.y) + Math.cos(i * 7.3) * r * 0.34;
      if (x < -r * 2 || y < -r * 2 || x > s.vw + r * 2 || y > s.vh + r * 2) continue;
      const c = COL[Math.floor(2 + 1.99 * Math.sin(l.x * 0.021 + Math.sin(l.y * 0.017) * 2.2 + (i % 3) * 0.35))] // neighbours are mostly of one kind;
      const k = 0.8 + ((i * 7) % 6) * 0.1;
      // branches touch, so a head reads as one thing
      this.mid.add(CORAL, x, y, Math.max(0.9, r * 1.75 * k), Math.max(0.7, r * 1.42 * k), i * 2.399963, ...c, 0.98, 0, i);
    }
  }

  // What the viewer does: a meteor, a release, a sprinkle of food.
  effects(s, list, X, Y, dt) {
    const O = this.over, now = performance.now(), z = s.zoom;
    for (const e of list) {
      const t = (now - e.t0) / e.life, x = X(e.x), y = Y(e.y);
      if (t < 0 || t >= 1) continue;
      const out = 1 - (1 - t) ** 3;
      if (e.kind === 'meteor') {
        const R = e.r * z * (0.4 + 1.5 * out), f = (1 - t) ** 2;
        O.add(CLOUD, x, y, R * 1.3, R * 1.3, 0, 1, 0.62, 0.36, 0.95 * f, 0.8, 4);
        O.add(GLOW, x, y, R * 0.7, R * 0.7, 0, 1, 0.9, 0.7, 1.3 * (1 - t) ** 4, 1);
        for (let k = 0; k < 60; k++) {
          const a = k * 2.399963, d = R * (0.1 + 1.15 * scatter(k) * (0.75 + 0.25 * scatter(k + 99))), b = z * (1.3 + (k % 4)) + 0.5;
          O.add(BUBBLE, x + Math.cos(a) * d, y + Math.sin(a) * d, b, b, 0, 0.92, 0.98, 1, f);
        }
        if (t < 0.35) for (let k = 0; k < 10; k++) this.splat(x + Math.cos(k * 0.628) * R * 0.7, y + Math.sin(k * 0.628) * R * 0.7, R * 0.6 + 6, Math.cos(k * 0.628) * dt * 260 * f, Math.sin(k * 0.628) * dt * 260 * f);
      } else if (e.kind === 'feed') {
        // food sinks in and spreads
        const a = Math.sin(Math.PI * Math.min(1, t * 1.05));
        for (let k = 0; k < 9; k++) {
          const g = k * 2.399963 + e.x, d = e.r * z * Math.sqrt((k + 0.5) / 9) * (0.35 + 0.65 * out), b = (2.2 - 1.2 * out) * Math.max(0.8, Math.min(2, z));
          O.add(MOTE, x + Math.cos(g) * d, y + Math.sin(g) * d, b, b, 0, 0.8, 0.95, 0.5, a * 0.85, 0.4);
        }
      } else {
        const R = e.r * z * (0.3 + out);
        O.add(CLOUD, x, y, R * 1.2, R * 1.2, 0, 0.62, 1, 0.88, 0.5 * (1 - t), 1, 2);
        for (let k = 0; k < 16; k++) O.add(MOTE, x + Math.cos(k * 2.4) * R * Math.sqrt(k / 16), y + Math.sin(k * 2.4) * R * Math.sqrt(k / 16), 2, 2, 0, 0.8, 1, 0.92, 1 - t, 0.7);
      }
    }
  }

  // Marine snow at two depths, wandering with the current.
  marineSnow(s, w, dt) {
    const z = s.zoom, [fx, fy] = w.current(s.camX, s.camY), W = s.vw + 40, H = s.vh + 40;
    const step = dt * 9 * Math.min(2.5, z);
    for (const m of this.snow) {
      m.x += ((fx * 1.5 + Math.sin(s.time * 0.21 + m.ph) * 0.35) * step * m.k) / W;
      m.y += ((fy * 1.5 + Math.cos(s.time * 0.17 + m.ph * 1.7) * 0.35) * step * m.k) / H;
      const x = ((((m.x * W - s.camX * z * m.k) % W) + W) % W) - 20, y = ((((m.y * H - s.camY * z * m.k) % H) + H) % H) - 20;
      const r = (m.k > 1 ? 1.7 : 1) * (0.7 + m.s * 0.8);
      this.over.add(MOTE, x, y, r, r, 0, 0.86, 0.95, 0.94, (m.k > 1 ? 0.2 : 0.3) * (0.65 + 0.35 * Math.sin(s.time * 0.5 + m.ph)));
    }
  }
}

// ---------------------------------------------------------------- portraits
export function portrait(canvas, sp, opts) {
  if (!glPortrait(canvas, sp, opts)) drawPortrait(canvas, sp, opts);
}
// Species portraits are drawn by the same shaders in one small shared canvas,
// then copied: the fish in the guide is the fish in the sea.
let studio = null;
// by form: length and height of the frame (in body lengths and radii), and where the nose goes
const PORTRAIT = {
  1: [1.15, 1.7, 0.52], 2: [1.35, 3.4, 0.6], 3: [1.55, 3.6, 0.7], 4: [1.45, 2.6, 0.66], 5: [1.7, 3, 0.52], 6: [1.3, 3, 0.58], 7: [1.35, 3, 0.6], 8: [1.6, 4.2, 0.62], 9: [2, 2.9, 0.42],
  10: [1.12, 1.9, 0.52], 11: [1.25, 1.6, 0.48], 12: [1.75, 3, 0.78], 13: [1.7, 3, 0.5], 14: [1.2, 1.4, 0.5], 15: [1.35, 4, 0.56], 16: [1.25, 3, 0.57], 17: [1.4, 3, 0.62],
};
function glPortrait(canvas, sp, opts = {}) {
  if (studio === false) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round((canvas.clientWidth || canvas.width / dpr) * dpr), h = Math.round((canvas.clientHeight || canvas.height / dpr) * dpr);
  if (!w || !h) return true;
  try {
    if (!studio) {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) throw new Error('no WebGL2');
      const flat = (px) => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        return t;
      };
      studio = { cv, gl, fish: new FishLayer(gl), ter: flat([112, 0, 255, 0]), caus: flat([30, 128, 128, 255]) };
    }
    const { cv, gl, fish, ter, caus } = studio;
    if (gl.isContextLost()) throw new Error('context lost');
    if (cv.width < w || cv.height < h) {
      cv.width = Math.max(cv.width, w);
      cv.height = Math.max(cv.height, h);
    }
    const look = speciesLook(sp.id, sp.gift), diet = opts.diet ?? sp.diet ?? 0;
    const c = {
      genome: { diet }, radius: opts.size ?? 3, phase: opts.phase ?? 1.2, effort: opts.effort ?? 0.42, glow: opts.glow ?? 0, energy: 0.9, cap: 1,
      poison: opts.poison ?? 0, armour: opts.armour ?? 0, sick: opts.sick ?? 0, eyes: sp.eyes ?? 0, parasites: 0,
    };
    // (some are broader than a fish, or trail long arms)
    const F = PORTRAIT[look.form] || [1.42, 2.9, 0.62];
    const L = fishLength(c, look), k = Math.min((w * 0.9) / (L * F[0]), (h * 0.86) / (c.radius * F[1]));
    const a = (c.angle = opts.angle ?? -0.1), ca = Math.cos(a), sa = Math.sin(a), pts = new Float32Array(14);
    for (let i = 0; i < 7; i++) {
      const d = (F[2] - i / 6) * L;
      pts[2 * i] = ca * d;
      pts[2 * i + 1] = sa * d + Math.sin(i * 0.5) * L * 0.012;
    }
    fish.clear();
    fish.add(pts, k, 0, 0, w / 2, h / 2, c.radius * k, c, look, sp.hue, 1, opts.time ?? 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, cv.height - h, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    fish.upload();
    const layer = look.form ? fish.gifted : fish, u = layer.prog.u;
    gl.useProgram(layer.prog.p);
    gl.uniform2f(u.uView, w, h);
    gl.uniform3f(u.uCam, 0, 0, 1);
    gl.uniform2f(u.uCenter, 0, 0);
    gl.uniform2f(u.uWorld, 1, 1);
    if (u.uTime) gl.uniform1f(u.uTime, 0);
    gl.uniform1f(u.uLight, 1);
    gl.uniform1f(u.uDusk, 0);
    [[u.uTer, ter], [u.uCaus, caus]].forEach(([loc, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc, i);
    });
    layer.draw(0);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(cv, 0, 0, w, h, 0, 0, w, h);
    return true;
  } catch (err) {
    console.warn('tidepool: drawing portraits without WebGL2', err);
    studio = false;
    return false;
  }
}

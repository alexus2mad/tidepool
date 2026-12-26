// The seascape: the shape of the ocean floor, worked out once from the world's
// seed (it is never saved, only rebuilt). An enclosed sea: coasts all around,
// islands, shoals and reef flats, a deep basin cut by a trench where the vents
// are, and fields of boulders whose narrow gaps only small bodies fit into.
// Pure logic, no DOM: the simulation and the renderer both read it.
import { mulberry32 } from './rng.js?v=202612230113';

export const T_CELL = 4; // px per terrain cell
// habitats (one per cell)
export const HAB = { DEEP: 0, SAND: 1, SEAGRASS: 2, REEF: 3, ROCK: 4, KELP: 5, MUD: 6, LAND: 7, BOULDER: 8 };
export const HAB_NAMES = ['open water', 'sand', 'seagrass', 'coral reef', 'rock', 'kelp forest', 'mud', 'land', 'boulders'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Seeded gradient noise in about [-1, 1].
export function makeNoise(rng) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const GX = new Float32Array(256), GY = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rng() * Math.PI * 2;
    GX[i] = Math.cos(a);
    GY[i] = Math.sin(a);
  }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
    const n00 = GX[aa] * xf + GY[aa] * yf;
    const n10 = GX[ba] * (xf - 1) + GY[ba] * yf;
    const n01 = GX[ab] * xf + GY[ab] * (yf - 1);
    const n11 = GX[bb] * (xf - 1) + GY[bb] * (yf - 1);
    const a0 = n00 + u * (n10 - n00), a1 = n01 + u * (n11 - n01);
    return (a0 + v * (a1 - a0)) * 1.42;
  };
}

export function fbm(noise, x, y, oct = 4) {
  let s = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * noise(x * f + i * 17.3, y * f - i * 9.1);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}

// Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), squared, in cells.
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}
function edt(mask, C, R) {
  // squared distance from every cell to the nearest cell where mask is 1
  const INF = 1e20;
  const out = new Float64Array(C * R);
  for (let i = 0; i < C * R; i++) out[i] = mask[i] ? 0 : INF;
  const n = Math.max(C, R);
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  for (let x = 0; x < C; x++) {
    for (let y = 0; y < R; y++) f[y] = out[y * C + x];
    edt1d(f, R, d, v, z);
    for (let y = 0; y < R; y++) out[y * C + x] = d[y];
  }
  for (let y = 0; y < R; y++) {
    const row = y * C;
    for (let x = 0; x < C; x++) f[x] = out[row + x];
    edt1d(f, C, d, v, z);
    for (let x = 0; x < C; x++) out[row + x] = d[x];
  }
  return out;
}

function bezier(p0, p1, p2, t) {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}

export class Terrain {
  constructor(seed, W, H, opts = {}) {
    const rng = mulberry32((seed ^ 0x5eaf100d) >>> 0);
    this.seed = seed >>> 0;
    this.W = W;
    this.H = H;
    this.cell = T_CELL;
    const C = (this.C = Math.ceil(W / T_CELL));
    const R = (this.R = Math.ceil(H / T_CELL));
    const N = C * R;
    const nA = makeNoise(rng), nB = makeNoise(rng), nC = makeNoise(rng), nD = makeNoise(rng);
    this.noise = nD; // (kept for the currents)
    const pick = (a, b) => a + rng() * (b - a);

    // islands, away from the coasts and from each other
    const islands = [];
    // (basin: plain open water of one depth over sand, for tests)
    const nIsl = opts.basin ? 0 : (opts.islands ?? 3) | 0;
    for (let tries = 0; islands.length < nIsl && tries < 400; tries++) {
      const x = pick(0.18, 0.82) * W, y = pick(0.22, 0.78) * H;
      if (islands.some((s) => Math.hypot(s.x - x, s.y - y) < 900)) continue;
      islands.push({ x, y, s: pick(100, 185), a: pick(0.85, 1.05), e: pick(0.6, 1.6), rot: pick(0, Math.PI) });
    }
    // a trench across the deep basin: a curve from the west side to the east
    const west = rng() < 0.5;
    const p0 = [pick(0.08, 0.25) * W, pick(0.3, 0.7) * H];
    const p2 = [pick(0.75, 0.92) * W, pick(0.3, 0.7) * H];
    const p1 = [pick(0.35, 0.65) * W, pick(0.15, 0.85) * H];
    const trench = [];
    for (let i = 0; i <= 48; i++) trench.push(bezier(west ? p0 : p2, p1, west ? p2 : p0, i / 48));
    // squared distance to the trench, by rasterising it and a distance transform
    const tmask = new Uint8Array(N);
    for (let i = 0; i < trench.length - 1; i++) {
      const [ax, ay] = trench[i], [bx, by] = trench[i + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / T_CELL);
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const cx = Math.floor((ax + (bx - ax) * t) / T_CELL), cy = Math.floor((ay + (by - ay) * t) / T_CELL);
        if (cx >= 0 && cy >= 0 && cx < C && cy < R) tmask[cy * C + cx] = 1;
      }
    }
    const tdist = edt(tmask, C, R);
    // an atoll: a ring of reef around a shallow lagoon, out in deep water
    let atoll = null;
    for (let tries = 0; tries < 200 && !opts.basin && (opts.atoll ?? true); tries++) {
      const x = pick(0.2, 0.8) * W, y = pick(0.25, 0.75) * H;
      if (islands.some((s) => Math.hypot(s.x - x, s.y - y) < 700)) continue;
      atoll = { x, y, r: pick(150, 220) };
      break;
    }
    this.atoll = atoll;

    // depth: 0 at the surface, 1 in the abyss; below 0 is land. The broad shape
    // is worked out on a coarser grid (8x cheaper) and smoothed down to cells.
    const K = 2, Cc = Math.ceil(C / K) + 1, Rc = Math.ceil(R / K) + 1;
    const coarse = new Float32Array(Cc * Rc);
    const warmC = new Float32Array(Cc * Rc), reefC = new Float32Array(Cc * Rc), grassC = new Float32Array(Cc * Rc), kelpC = new Float32Array(Cc * Rc);
    const cellC = T_CELL * K;
    for (let j = 0; j < Rc; j++) {
      const y = j * cellC;
      for (let i = 0; i < Cc; i++) {
        const x = i * cellC;
        // a basin: deep in the open sea, rising toward the coasts
        const e = Math.min(x, W - x, y, H - y);
        let d = 0.3 + 0.45 * smooth(150, 1000, e) + 0.18 * fbm(nA, x / 1700, y / 1700, 3);
        // the trench
        const ti = Math.min(C - 1, Math.floor(x / T_CELL)), tj = Math.min(R - 1, Math.floor(y / T_CELL));
        const tr = Math.sqrt(tdist[tj * C + ti]) * T_CELL;
        d += 0.32 * Math.exp(-(tr * tr) / (170 * 170)) + 0.1 * Math.exp(-(tr * tr) / (560 * 560));
        // banks and shoals
        const ridge = 1 - Math.abs(fbm(nC, x / 760, y / 760, 3));
        d -= 0.22 * smooth(0.82, 0.98, ridge);
        // islands: warped, elongated mounds with a shallow apron around them
        for (const s of islands) {
          const dx = x - s.x, dy = y - s.y;
          const c = Math.cos(s.rot), sn = Math.sin(s.rot);
          const ux = (dx * c + dy * sn) / s.e, uy = (-dx * sn + dy * c) * s.e;
          const warp = 1 + 0.4 * fbm(nB, x / 320 + 40, y / 320 - 40, 3);
          const r2 = (ux * ux + uy * uy) * warp * warp;
          d -= s.a * Math.exp(-r2 / (s.s * s.s * 2)) + 0.3 * Math.exp(-r2 / (s.s * s.s * 9));
        }
        if (atoll) {
          const r = Math.hypot(x - atoll.x, y - atoll.y) * (1 + 0.12 * fbm(nB, x / 200, y / 200, 2));
          const ring = (r - atoll.r) / 55;
          d -= 0.62 * Math.exp(-ring * ring) + 0.5 * Math.exp(-(r * r) / (atoll.r * atoll.r * 1.6));
        }
        // the coasts: a shelf rising to land all around the sea
        const cw = 150 + 115 * fbm(nB, x / 680 + 9, y / 680 + 3, 3) + 40 * fbm(nC, x / 190, y / 190, 2);
        const shelf = (e - cw) / 560;
        if (shelf < d) d = shelf;
        coarse[j * Cc + i] = d;
        warmC[j * Cc + i] = y / H + 0.25 * fbm(nB, x / 900 - 30, y / 900 + 60, 2);
        reefC[j * Cc + i] = fbm(nC, x / 520 + 70, y / 520 - 20, 3);
        grassC[j * Cc + i] = fbm(nA, x / 640 - 50, y / 640 + 80, 3);
        kelpC[j * Cc + i] = fbm(nB, x / 560 + 11, y / 560 + 31, 3);
      }
    }
    const depth = (this.depth = new Float32Array(N));
    for (let j = 0; j < R; j++) {
      const fy = j / K, cj = Math.min(Rc - 2, fy | 0), ty = fy - cj;
      for (let i = 0; i < C; i++) {
        const fx = i / K, ci = Math.min(Cc - 2, fx | 0), tx = fx - ci;
        const k = cj * Cc + ci;
        const a = coarse[k] + (coarse[k + 1] - coarse[k]) * tx;
        const b = coarse[k + Cc] + (coarse[k + Cc + 1] - coarse[k + Cc]) * tx;
        const x = (i + 0.5) * T_CELL, y = (j + 0.5) * T_CELL;
        depth[j * C + i] = clamp(a + (b - a) * ty + 0.04 * nB(x / 150, y / 150), -0.6, 1);
      }
    }

    if (opts.basin) depth.fill(0.2);

    // boulder fields in shallow and middling water: solid rocks with gaps between them
    const boulders = (this.boulders = []);
    const solid = new Uint8Array(N);
    for (let i = 0; i < N; i++) solid[i] = depth[i] < 0 ? 1 : 0;
    const nFields = opts.basin ? 0 : (opts.boulderFields ?? 34) | 0;
    for (let tries = 0, made = 0; made < nFields && tries < 3000; tries++) {
      const x = pick(0.04, 0.96) * W, y = pick(0.04, 0.96) * H;
      const d = this.depthAtCell(x, y);
      if (!(d > 0.07 && d < 0.5)) continue;
      const n = 7 + Math.floor(rng() * 10);
      let bx = x, by = y;
      for (let k = 0; k < n; k++) {
        const r = pick(10, 30);
        const ang = rng() * Math.PI * 2;
        const step = r + pick(6, 26);
        bx += Math.cos(ang) * step;
        by += Math.sin(ang) * step;
        const dd = this.depthAtCell(bx, by);
        if (!(dd > 0.04)) continue;
        boulders.push({ x: bx, y: by, r });
      }
      made++;
    }
    for (const b of boulders) {
      const r2 = b.r * b.r;
      const i0 = Math.max(0, Math.floor((b.x - b.r) / T_CELL)), i1 = Math.min(C - 1, Math.floor((b.x + b.r) / T_CELL));
      const j0 = Math.max(0, Math.floor((b.y - b.r) / T_CELL)), j1 = Math.min(R - 1, Math.floor((b.y + b.r) / T_CELL));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const dx = (i + 0.5) * T_CELL - b.x, dy = (j + 0.5) * T_CELL - b.y;
          // a little lumpy
          const wob = 1 + 0.18 * nD(((i + 0.5) * T_CELL) / 14, ((j + 0.5) * T_CELL) / 14);
          if (dx * dx + dy * dy < r2 * wob * wob) solid[j * C + i] = 1;
        }
      }
    }
    // the world's rim is always solid
    for (let i = 0; i < C; i++) solid[i] = solid[(R - 1) * C + i] = 1;
    for (let j = 0; j < R; j++) solid[j * C] = solid[j * C + C - 1] = 1;
    this.solid = solid;

    // signed distance to the nearest solid edge, in px (+ in water, - inside rock or land)
    const water = new Uint8Array(N);
    for (let i = 0; i < N; i++) water[i] = solid[i] ? 0 : 1;
    const dOut = edt(solid, C, R), dIn = edt(water, C, R);
    const sdf = (this.sdf = new Float32Array(N));
    for (let i = 0; i < N; i++) sdf[i] = solid[i] ? -(Math.sqrt(dIn[i]) - 0.5) * T_CELL : (Math.sqrt(dOut[i]) - 0.5) * T_CELL;

    // how enclosed by rock each spot is (share of solid ground within ~24 px): a crevice is a deep hollow
    const ER = 6;
    const integ = new Float64Array((C + 1) * (R + 1));
    for (let j = 0; j < R; j++) {
      let rowSum = 0;
      for (let i = 0; i < C; i++) {
        rowSum += depth[j * C + i] < 0 ? 0 : solid[j * C + i];
        integ[(j + 1) * (C + 1) + i + 1] = integ[j * (C + 1) + i + 1] + rowSum;
      }
    }
    const encl = (this.encl = new Uint8Array(N));
    for (let j = 0; j < R; j++) {
      const a = Math.max(0, j - ER), b = Math.min(R, j + ER + 1);
      for (let i = 0; i < C; i++) {
        if (solid[j * C + i]) continue;
        const l = Math.max(0, i - ER), r = Math.min(C, i + ER + 1);
        const s = integ[b * (C + 1) + r] - integ[a * (C + 1) + r] - integ[b * (C + 1) + l] + integ[a * (C + 1) + l];
        encl[j * C + i] = Math.round((255 * s) / ((b - a) * (r - l)));
      }
    }

    // habitats
    const hab = (this.hab = new Uint8Array(N));
    const lists = { [HAB.SEAGRASS]: [], [HAB.REEF]: [], [HAB.KELP]: [], [HAB.MUD]: [], [HAB.SAND]: [], [HAB.ROCK]: [] };
    for (let j = 0; j < R; j++) {
      const y = (j + 0.5) * T_CELL;
      for (let i = 0; i < C; i++) {
        const k = j * C + i;
        const x = (i + 0.5) * T_CELL;
        const d = depth[k];
        let h;
        // the south of the sea is warm (coral), the north cool (kelp)
        const fx = i / K, ci = Math.min(Cc - 2, fx | 0), tx = fx - ci, fy = j / K, cj = Math.min(Rc - 2, fy | 0), ty = fy - cj, q = cj * Cc + ci;
        const lerp2 = (A) => { const a = A[q] + (A[q + 1] - A[q]) * tx, b = A[q + Cc] + (A[q + Cc + 1] - A[q + Cc]) * tx; return a + (b - a) * ty; };
        const warm = lerp2(warmC);
        if (opts.basin) h = HAB.SAND;
        else if (d < 0) h = HAB.LAND;
        else if (solid[k]) h = HAB.BOULDER;
        else if (d > 0.7) h = HAB.MUD;
        else if (sdf[k] < 22 && d > 0.12) h = HAB.ROCK;
        else if (d < 0.27) {
          const reef = lerp2(reefC);
          const grass = lerp2(grassC);
          if (d > 0.03 && warm > 0.38 && reef > -0.05 + 0.25 * smooth(0.12, 0.27, d)) h = HAB.REEF;
          else if (grass > -0.12) h = HAB.SEAGRASS;
          else h = HAB.SAND;
        } else if (d < 0.55) {
          const kelp = lerp2(kelpC);
          h = warm < 0.62 && kelp > 0.02 ? HAB.KELP : d > 0.45 ? HAB.DEEP : HAB.SAND;
        } else h = HAB.DEEP;
        hab[k] = h;
        if (lists[h]) lists[h].push(k);
      }
    }
    this.lists = {};
    for (const key of Object.keys(lists)) this.lists[key] = Int32Array.from(lists[key]);

    // where things belong: vents along the trench, geysers on middling rocky ground,
    // upwellings on the steep slopes
    this.trench = trench;
    this.islands = islands;
    this.ventSpots = [];
    for (let i = 0; i < 7; i++) {
      const t = 0.08 + (0.84 * (i + rng() * 0.6)) / 7;
      const idx = Math.min(trench.length - 1, Math.floor(t * (trench.length - 1)));
      const [x, y] = trench[idx];
      const p = this.nudgeInto(x + pick(-40, 40), y + pick(-40, 40), 0.55, 1.01, rng);
      if (p) this.ventSpots.push(p);
    }
    this.geyserSpots = this.scatterSpots(rng, (opts.geysers ?? 4) | 0, 700, (x, y, k) => depth[k] > 0.12 && depth[k] < 0.48 && sdf[k] > 30 && sdf[k] < 260);
    this.upwellSpots = this.scatterSpots(rng, 3, 900, (x, y, k) => depth[k] > 0.25 && depth[k] < 0.5 && this.slopeAt(i2x(k, C), i2y(k, C)) > 0.0009);
    this.seepSpots = this.scatterSpots(rng, 6, 500, (x, y, k) => depth[k] > 0.6);
  }

  depthAtCell(x, y) {
    const i = clamp(Math.floor(x / T_CELL), 0, this.C - 1), j = clamp(Math.floor(y / T_CELL), 0, this.R - 1);
    return this.depth[j * this.C + i];
  }
  slopeAt(x, y) {
    const a = this.depthAtCell(x + 24, y) - this.depthAtCell(x - 24, y);
    const b = this.depthAtCell(x, y + 24) - this.depthAtCell(x, y - 24);
    return Math.sqrt(a * a + b * b) / 48;
  }
  // a random spot meeting a test, at least `gap` px from the others
  scatterSpots(rng, n, gap, ok) {
    const out = [];
    const { C, R } = this;
    for (let tries = 0; out.length < n && tries < 6000; tries++) {
      const i = Math.floor(rng() * C), j = Math.floor(rng() * R), k = j * C + i;
      const x = (i + 0.5) * T_CELL, y = (j + 0.5) * T_CELL;
      if (!ok(x, y, k)) continue;
      if (out.some((p) => Math.hypot(p.x - x, p.y - y) < gap)) continue;
      out.push({ x, y });
    }
    return out;
  }
  // the nearest spot within a depth band, looking around (x, y)
  nudgeInto(x, y, dMin, dMax, rng) {
    for (let r = 0; r < 600; r += 20) {
      for (let k = 0; k < 8; k++) {
        const a = rng() * Math.PI * 2;
        const px = clamp(x + Math.cos(a) * r, 8, this.W - 8), py = clamp(y + Math.sin(a) * r, 8, this.H - 8);
        const d = this.depthAtCell(px, py);
        if (d >= dMin && d < dMax && this.sdfAt(px, py) > 30) return { x: px, y: py };
      }
    }
    return null;
  }

  // ---- fast lookups (bilinear where it matters)
  sdfAt(x, y) {
    const C = this.C, R = this.R;
    let fx = x / T_CELL - 0.5, fy = y / T_CELL - 0.5;
    if (fx < 0) fx = 0;
    else if (fx > C - 1.001) fx = C - 1.001;
    if (fy < 0) fy = 0;
    else if (fy > R - 1.001) fy = R - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    const k = j * C + i, s = this.sdf;
    const a = s[k] + (s[k + 1] - s[k]) * tx;
    const b = s[k + C] + (s[k + C + 1] - s[k + C]) * tx;
    return a + (b - a) * ty;
  }
  // the outward direction from the nearest rock (gradient of the distance), into gx, gy
  sdfGrad(x, y) {
    const e = T_CELL;
    const gx = this.sdfAt(x + e, y) - this.sdfAt(x - e, y);
    const gy = this.sdfAt(x, y + e) - this.sdfAt(x, y - e);
    const l = Math.sqrt(gx * gx + gy * gy) || 1;
    this.gx = gx / l;
    this.gy = gy / l;
  }
  depthAt(x, y) {
    const C = this.C, R = this.R;
    let fx = x / T_CELL - 0.5, fy = y / T_CELL - 0.5;
    if (fx < 0) fx = 0;
    else if (fx > C - 1.001) fx = C - 1.001;
    if (fy < 0) fy = 0;
    else if (fy > R - 1.001) fy = R - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    const k = j * C + i, s = this.depth;
    const a = s[k] + (s[k + 1] - s[k]) * tx;
    const b = s[k + C] + (s[k + C + 1] - s[k + C]) * tx;
    const d = a + (b - a) * ty;
    return d < 0 ? 0 : d;
  }
  cellIndex(x, y) {
    const i = clamp(Math.floor(x / T_CELL), 0, this.C - 1), j = clamp(Math.floor(y / T_CELL), 0, this.R - 1);
    return j * this.C + i;
  }
  habAt(x, y) {
    return this.hab[this.cellIndex(x, y)];
  }
  enclAt(x, y) {
    return this.encl[this.cellIndex(x, y)] / 255;
  }
  isWater(x, y, pad = 0) {
    return x > 0 && y > 0 && x < this.W && y < this.H && this.sdfAt(x, y) > pad;
  }
  // a random spot in a habitat (its cells were listed once)
  spotIn(h, rng) {
    const L = this.lists[h];
    if (!L || !L.length) return null;
    const k = L[Math.floor(rng() * L.length)];
    return { x: i2x(k, this.C) + (rng() - 0.5) * T_CELL, y: i2y(k, this.C) + (rng() - 0.5) * T_CELL };
  }
  // a random spot in open water within a depth band
  waterSpot(rng, dMin = 0, dMax = 1.01, pad = 12) {
    for (let tries = 0; tries < 400; tries++) {
      const x = rng() * this.W, y = rng() * this.H;
      const d = this.depthAtCell(x, y);
      if (d >= dMin && d < dMax && this.sdfAt(x, y) > pad) return { x, y };
    }
    return { x: this.W / 2, y: this.H / 2 };
  }

  // compact summary for the page (the renderer rebuilds its textures from this)
  export() {
    return { W: this.W, H: this.H, C: this.C, R: this.R, cell: this.cell, depth: this.depth, sdf: this.sdf, hab: this.hab, encl: this.encl, boulders: this.boulders, islands: this.islands, trench: this.trench };
  }
}

const i2x = (k, C) => ((k % C) + 0.5) * T_CELL;
const i2y = (k, C) => (Math.floor(k / C) + 0.5) * T_CELL;

// Ocean currents: the curl of a stream function (a slow gyre plus drifting
// eddies), damped to nothing at the shore, so the flow has no sinks where
// plankton could pile up, runs along the coasts and speeds up through straits.
export const FLOW_CELL = 40;
export class Flow {
  constructor(terrain, opts = {}) {
    this.t = terrain;
    this.C = Math.ceil(terrain.W / FLOW_CELL) + 1;
    this.R = Math.ceil(terrain.H / FLOW_CELL) + 1;
    const n = this.C * this.R;
    this.mask = new Float32Array(n);
    this.psi = new Float32Array(n);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.strength = opts.currentStrength ?? 1;
    this.chop = opts.roughWater ? new Float32Array(n) : null;
    this.shear = 0;
    for (let j = 0; j < this.R; j++) {
      for (let i = 0; i < this.C; i++) {
        const x = Math.min(terrain.W - 1, i * FLOW_CELL), y = Math.min(terrain.H - 1, j * FLOW_CELL);
        this.mask[j * this.C + i] = smooth(0, 240, terrain.sdfAt(x, y));
      }
    }
    this.fx = 0;
    this.fy = 0;
  }
  update(tick) {
    const { C, R, mask, psi, u, v } = this;
    const W = this.t.W, H = this.t.H, nz = this.t.noise;
    const tt = tick * 0.00012;
    for (let j = 0; j < R; j++) {
      const y = j * FLOW_CELL;
      for (let i = 0; i < C; i++) {
        const x = i * FLOW_CELL;
        const gyre = 60 * Math.sin((Math.PI * x) / W) * Math.sin((Math.PI * y) / H);
        const eddy = 34 * fbm(nz, x / 700 + tt, y / 700 - tt * 0.7, 3);
        psi[j * C + i] = (gyre + eddy) * mask[j * C + i];
      }
    }
    // velocity = curl of psi (central differences), in px per tick
    const k = (this.strength * 1.7) / (2 * FLOW_CELL);
    for (let j = 0; j < R; j++) {
      const jm = j > 0 ? j - 1 : 0, jp = j < R - 1 ? j + 1 : R - 1;
      for (let i = 0; i < C; i++) {
        const im = i > 0 ? i - 1 : 0, ip = i < C - 1 ? i + 1 : C - 1;
        u[j * C + i] = (psi[jp * C + i] - psi[jm * C + i]) * k;
        v[j * C + i] = -(psi[j * C + ip] - psi[j * C + im]) * k;
      }
    }
    // Variation across the four corners of a flow cell is a cheap proxy
    // for rough water. A fast uniform stream has no such variation.
    if (this.chop) for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
      const a = j * C + i, b = a + 1, c = a + C, d = c + 1;
      const s = (u[a] - u[d]) ** 2 + (v[a] - v[d]) ** 2 + (u[b] - u[c]) ** 2 + (v[b] - v[c]) ** 2;
      this.chop[a] = s / (s + 0.012);
    }
  }
  // The current at (x, y) into fx, fy and optional cell roughness into shear.
  at(x, y) {
    const C = this.C, R = this.R;
    let fx = x / FLOW_CELL, fy = y / FLOW_CELL;
    if (fx < 0) fx = 0;
    else if (fx > C - 1.001) fx = C - 1.001;
    if (fy < 0) fy = 0;
    else if (fy > R - 1.001) fy = R - 1.001;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    const k = j * C + i, U = this.u, V = this.v;
    if (this.chop) this.shear = this.chop[k];
    const a = U[k] + (U[k + 1] - U[k]) * tx, b = U[k + C] + (U[k + C + 1] - U[k + C]) * tx;
    const c = V[k] + (V[k + 1] - V[k]) * tx, d = V[k + C] + (V[k + C + 1] - V[k + C]) * tx;
    this.fx = a + (b - a) * ty;
    this.fy = c + (d - c) * ty;
  }
}

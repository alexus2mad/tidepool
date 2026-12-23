// Creature bodies. Each body is a chain of joints that follows the head: every
// joint keeps its distance from the one in front and bends only so far, so a
// turn travels down the body and the tail swings wide. The outline is drawn
// around the chain from a width profile, with a swimming wave that grows
// toward the tail and beats harder the harder the creature swims. On it go
// the marks of what it is: fins and a tail of its species' shape, eyes, jaws
// for hunters, plates for armour, spines and loud colours for poison, glowing
// photophores, the pallor of disease. Each species has its own tail and
// pattern; individuals differ in size, colour and condition.
const TAU = Math.PI * 2;
const N = 7; // joints
const MAX_BEND = 0.3; // radians between neighbouring segments
const COS_BEND = Math.cos(MAX_BEND), SIN_BEND = Math.sin(MAX_BEND);

function hash32(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

// A species with a gift is drawn as an animal that really has it. form: which one
// the shaders draw (0 is an ordinary fish); long: its length against a fish's;
// tail: the shape of its tail fin; skin and mark: its natural colours, half of
// what is seen (the other half is the species' own hue).
export const FORMS = {
  eel: { form: 1, long: 1.75, tail: 3, skin: [0.47, 0.44, 0.36], mark: [0.93, 0.62, 0.32] },
  torpedo: { form: 2, long: 0.9, tail: 1, skin: [0.68, 0.51, 0.37], mark: [0.33, 0.22, 0.17] },
  skate: { form: 2, long: 1.15, tail: 1, other: 1, skin: [0.68, 0.59, 0.44], mark: [0.42, 0.33, 0.24] },
  octopus: { form: 3, long: 0.95, tail: 1, skin: [0.80, 0.42, 0.30], mark: [0.52, 0.2, 0.16] },
  squid: { form: 4, long: 1.15, tail: 1, skin: [0.95, 0.80, 0.75], mark: [0.70, 0.26, 0.26] },
  cuttlefish: { form: 4, long: 0.95, tail: 1, other: 1, skin: [0.78, 0.66, 0.5], mark: [0.38, 0.27, 0.22] },
  angler: { form: 5, long: 0.76, tail: 1, skin: [0.46, 0.35, 0.31], mark: [0.26, 0.19, 0.19] },
  dolphin: { form: 6, long: 1.3, tail: 2, skin: [0.62, 0.70, 0.78], mark: [0.32, 0.38, 0.47] },
  flatfish: { form: 7, long: 0.98, tail: 1, skin: [0.72, 0.62, 0.45], mark: [0.45, 0.34, 0.24] },
  lionfish: { form: 8, long: 0.85, tail: 1, skin: [0.93, 0.80, 0.70], mark: [0.60, 0.17, 0.12] },
  pistolShrimp: { form: 9, long: 0.95, tail: 1, skin: [0.72, 0.72, 0.5], mark: [0.82, 0.38, 0.24] },
  gulper: { form: 10, long: 1.9, tail: 3, skin: [0.38, 0.33, 0.39], mark: [0.24, 0.2, 0.27] },
  bristleWorm: { form: 11, long: 1.6, tail: 3, skin: [0.86, 0.5, 0.36], mark: [0.55, 0.2, 0.2] },
  jellyfish: { form: 12, long: 1, tail: 1, skin: [0.88, 0.82, 0.96], mark: [0.88, 0.5, 0.72] },
  mantis: { form: 13, long: 1.25, tail: 1, skin: [0.22, 0.68, 0.46], mark: [0.95, 0.38, 0.22] },
  hagfish: { form: 14, long: 1.75, tail: 3, skin: [0.80, 0.63, 0.61], mark: [0.6, 0.45, 0.45] },
  turtle: { form: 15, long: 0.92, tail: 1, skin: [0.68, 0.56, 0.33], mark: [0.36, 0.28, 0.17] },
  swordfish: { form: 16, long: 1.5, tail: 2, skin: [0.50, 0.60, 0.74], mark: [0.20, 0.27, 0.43] },
  flyingFish: { form: 17, long: 1.08, tail: 0, skin: [0.52, 0.70, 0.88], mark: [0.20, 0.37, 0.67] },
};
// by gift (sim.js GIFTS); where there are two or more, a species' hash decides
const F = FORMS;
const FORM_OF = [
  null, [F.pistolShrimp], [F.flatfish, F.flatfish, F.skate], [F.eel, F.torpedo], [F.angler], [F.lionfish], [F.squid], [F.bristleWorm], [F.gulper], [F.dolphin],
  [F.octopus, F.octopus, F.octopus, F.cuttlefish], [F.jellyfish], [F.mantis], [F.hagfish], [F.turtle], [F.swordfish], [F.flyingFish],
];

// A species' look, stable for its whole history: tail, pattern, fins, build.
const looks = new Map();
export function speciesLook(id, gift = 0) {
  const key = (id | 0) * 32 + (gift | 0);
  let L = looks.get(key);
  if (L) return L;
  const h = hash32((id | 0) * 2654435761 + 12345);
  const r = (k) => ((h >>> (k * 4)) & 15) / 15;
  L = {
    tail: Math.min(3, Math.floor(r(0) * 4)), // 0 forked, 1 rounded, 2 lunate, 3 ribbon (an eel-like fringe)
    pattern: Math.min(4, Math.floor(r(1) * 5)), // 0 plain, 1 bands, 2 spots, 3 a stripe, 4 a dark saddle
    fin: 0.75 + r(2) * 0.55,
    plump: 0.86 + r(3) * 0.28,
    bands: 2 + Math.floor(r(4) * 3),
    mark: (r(5) - 0.5) * 50, // hue shift of the markings
    nose: r(6),
  };
  const kinds = FORM_OF[gift | 0];
  if (kinds) {
    const kind = kinds[(h >>> 28) % kinds.length];
    Object.assign(L, { form: kind.form, long: kind.long, tail: kind.tail, other: kind.other || 0, skin: kind.skin, spot: kind.mark, plump: 0.94 + r(3) * 0.12 });
  } else L.form = 0;
  looks.set(key, L);
  return L;
}

// how long a body is drawn, in world px
export const JOINTS = N;
// (the gifted are built alike whatever they eat)
export const fishLength = (c, look = speciesLook(c.species, c.gift)) => (look.form ? c.radius * 3.6 * look.long : c.radius * (2.9 + 1.1 * c.genome.diet) * (look.tail === 3 ? 1.75 : 1));

// half-width along the body (t = 0 at the nose, 1 at the tail)
function profile(t, peak) {
  if (t < peak) {
    const u = t / peak;
    return Math.sqrt(0.3 + 0.7 * (1 - (1 - u) * (1 - u)));
  }
  const u = (t - peak) / (1 - peak);
  return 1 - 0.8 * u * (0.55 + 0.45 * u) - 0.12 * u * u * u;
}

const P = new Float32Array(N * 2); // drawn joints (with the swimming wave), screen px
const NX = new Float32Array(N), NY = new Float32Array(N); // normals
const WD = new Float32Array(N); // half-widths, screen px

export class Bodies {
  constructor() {
    this.frame = 0;
  }

  // the body's length in world px
  length(c, look) {
    return look.form ? c.radius * 3.2 * Math.min(1.75, look.long) : c.radius * (2.5 + 1.15 * c.genome.diet) * (look.tail === 3 ? 1.7 : 1);
  }

  // follow the head (world coordinates, kept on the creature between frames)
  spine(c, L) {
    let p = c._sp;
    const hx = Math.cos(c.angle), hy = Math.sin(c.angle);
    const seg = L / (N - 1);
    const headX = c.x + hx * L * 0.42, headY = c.y + hy * L * 0.42;
    if (!p || c._spL === undefined || Math.abs(c._spL - L) > L * 0.5 || Math.hypot(p[0] - headX, p[1] - headY) > L * 3) {
      p = c._sp = new Float32Array(N * 2);
      for (let i = 0; i < N; i++) {
        p[2 * i] = headX - hx * seg * i;
        p[2 * i + 1] = headY - hy * seg * i;
      }
    }
    c._spL = L;
    p[0] = headX;
    p[1] = headY;
    let px = hx, py = hy;
    for (let i = 1; i < N; i++) {
      let ux = p[2 * i - 2] - p[2 * i], uy = p[2 * i - 1] - p[2 * i + 1];
      const d = Math.sqrt(ux * ux + uy * uy) || 1e-6;
      ux /= d;
      uy /= d;
      if (ux * px + uy * py < COS_BEND) {
        const s = px * uy - py * ux >= 0 ? SIN_BEND : -SIN_BEND;
        ux = px * COS_BEND - py * s;
        uy = px * s + py * COS_BEND;
      }
      p[2 * i] = p[2 * i - 2] - ux * seg;
      p[2 * i + 1] = p[2 * i - 1] - uy * seg;
      px = ux;
      py = uy;
    }
    // prey in the teeth hangs from the bite (motion.js works out how)
    const g = c.grip;
    if (g && g.pts) for (let i = 0; i < N * 2; i++) p[i] += (g.pts[i] - p[i]) * g.k;
    return p;
  }

  // Draw creature c. toX/toY map world to screen; z is the zoom; detail 1 is simple, 2 full.
  draw(ctx, c, sp, z, toX, toY, detail, alpha) {
    const look = speciesLook(c.species, c.gift);
    const L = this.length(c, look);
    const p = this.spine(c, L);
    const r = c.radius * z;
    const puffed = c.puffed ? 1.45 : 1;
    const diet = c.genome.diet;
    const thrust = c.thrust || 0;
    // the swimming wave
    const amp = c.radius * (0.1 + 0.2 * Math.min(1, thrust)) * z * (look.tail === 3 ? 2.4 : 1);
    const ph = c.phase || 0;
    const peak = 0.26 + 0.08 * (1 - diet);
    const W0 = (0.6 - 0.18 * diet) * look.plump * puffed * (look.tail === 3 ? 0.5 : 1);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      let dx, dy;
      if (i === 0) {
        dx = p[0] - p[2];
        dy = p[1] - p[3];
      } else if (i === N - 1) {
        dx = p[2 * i - 2] - p[2 * i];
        dy = p[2 * i - 1] - p[2 * i + 1];
      } else {
        dx = p[2 * i - 2] - p[2 * i + 2];
        dy = p[2 * i - 1] - p[2 * i + 3];
      }
      const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const nx = -dy / d, ny = dx / d;
      const wave = amp * Math.pow(t, look.tail === 3 ? 1 : 1.5) * Math.sin(ph - t * (look.tail === 3 ? 5.2 : 2.6));
      P[2 * i] = toX(p[2 * i]) + nx * wave;
      P[2 * i + 1] = toY(p[2 * i + 1]) + ny * wave;
      NX[i] = nx;
      NY[i] = ny;
      WD[i] = r * W0 * profile(t, peak);
    }
    const hue = sp ? sp.hue : 0;
    const e = Math.max(0, Math.min(1, c.energy / (c.cap || 1)));
    const sick = c.sick > 0 || c.isBody;
    const sat = sick ? 14 : 52 + diet * 26 + (c.poison > 0.3 ? 14 : 0);
    const light = 36 + e * 22 + (c.glow || 0) * 10;
    const body = `hsla(${hue},${sat}%,${light}%,${alpha})`;
    const edge = `hsla(${hue},${sat}%,${light - 16}%,${alpha})`;
    const finCol = c.seeking > 0 ? `hsla(330,80%,72%,${alpha * 0.8})` : `hsla(${(hue + 10) % 360},${Math.max(25, sat - 6)}%,${Math.min(82, light + 14)}%,${alpha * 0.82})`;
    const back = `hsla(${hue},${sat}%,${Math.max(8, light - 12)}%,${alpha * 0.32})`;
    // direction of the head and the tail
    const hdx = P[0] - P[2], hdy = P[1] - P[3];
    const hl = Math.sqrt(hdx * hdx + hdy * hdy) || 1;
    const fx = hdx / hl, fy = hdy / hl;
    const last = N - 1;
    const tdx = P[2 * last - 2] - P[2 * last], tdy = P[2 * last - 1] - P[2 * last + 1];
    const tl = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
    const bx = -tdx / tl, by = -tdy / tl; // pointing backward out of the tail
    const tnx = -by, tny = bx;

    // tail fin
    const tailLen = r * (0.78 + 0.42 * look.fin) * (look.tail === 3 ? 0.5 : 1);
    const swing = Math.sin(ph - 2.6) * 0.5 * (0.4 + Math.min(1, thrust));
    const sx0 = P[2 * last], sy0 = P[2 * last + 1];
    const cs = Math.cos(swing), sn = Math.sin(swing);
    const ax = bx * cs - by * sn, ay = bx * sn + by * cs; // swung tail direction
    const anx = -ay, any = ax;
    ctx.fillStyle = finCol;
    ctx.beginPath();
    if (look.tail === 0) {
      // forked
      const w = tailLen * 0.75;
      ctx.moveTo(sx0 + anx * r * 0.18, sy0 + any * r * 0.18);
      ctx.lineTo(sx0 + ax * tailLen + anx * w, sy0 + ay * tailLen + any * w);
      ctx.lineTo(sx0 + ax * tailLen * 0.45, sy0 + ay * tailLen * 0.45);
      ctx.lineTo(sx0 + ax * tailLen - anx * w, sy0 + ay * tailLen - any * w);
      ctx.lineTo(sx0 - anx * r * 0.18, sy0 - any * r * 0.18);
    } else if (look.tail === 1) {
      // rounded
      const w = tailLen * 0.6;
      ctx.moveTo(sx0 + anx * r * 0.2, sy0 + any * r * 0.2);
      ctx.quadraticCurveTo(sx0 + ax * tailLen * 0.7 + anx * w * 1.3, sy0 + ay * tailLen * 0.7 + any * w * 1.3, sx0 + ax * tailLen, sy0 + ay * tailLen);
      ctx.quadraticCurveTo(sx0 + ax * tailLen * 0.7 - anx * w * 1.3, sy0 + ay * tailLen * 0.7 - any * w * 1.3, sx0 - anx * r * 0.2, sy0 - any * r * 0.2);
    } else if (look.tail === 2) {
      // a crescent
      const w = tailLen * 0.95;
      ctx.moveTo(sx0, sy0);
      ctx.quadraticCurveTo(sx0 + ax * tailLen * 0.3 + anx * w * 0.6, sy0 + ay * tailLen * 0.3 + any * w * 0.6, sx0 + ax * tailLen * 0.9 + anx * w, sy0 + ay * tailLen * 0.9 + any * w);
      ctx.quadraticCurveTo(sx0 + ax * tailLen * 0.5, sy0 + ay * tailLen * 0.5, sx0 + ax * tailLen * 0.9 - anx * w, sy0 + ay * tailLen * 0.9 - any * w);
      ctx.quadraticCurveTo(sx0 + ax * tailLen * 0.3 - anx * w * 0.6, sy0 + ay * tailLen * 0.3 - any * w * 0.6, sx0, sy0);
    } else {
      // a ribbon: a fringe of fin along the rear half
      for (let i = 2; i <= last; i++) {
        const f = r * 0.22 * (i / last);
        if (i === 2) ctx.moveTo(P[2 * i] + NX[i] * (WD[i] + f), P[2 * i + 1] + NY[i] * (WD[i] + f));
        else ctx.lineTo(P[2 * i] + NX[i] * (WD[i] + f), P[2 * i + 1] + NY[i] * (WD[i] + f));
      }
      ctx.lineTo(sx0 + ax * tailLen, sy0 + ay * tailLen);
      for (let i = last; i >= 2; i--) {
        const f = r * 0.22 * (i / last);
        ctx.lineTo(P[2 * i] - NX[i] * (WD[i] + f), P[2 * i + 1] - NY[i] * (WD[i] + f));
      }
    }
    ctx.closePath();
    ctx.fill();

    // pectoral fins
    if (detail > 1) {
      const fi = 1;
      const flap = Math.sin(ph * 1.3) * 0.35;
      const fl = r * (look.tail === 3 ? 0.45 : 0.95) * look.fin;
      for (const side of [1, -1]) {
        const ox = P[2 * fi] + NX[fi] * WD[fi] * side * 0.9, oy = P[2 * fi + 1] + NY[fi] * WD[fi] * side * 0.9;
        const ang = Math.atan2(-fy, -fx) - side * (0.95 + flap);
        const tx = ox + Math.cos(ang) * fl, ty = oy + Math.sin(ang) * fl;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(ox + Math.cos(ang + side * 0.6) * fl * 0.8, oy + Math.sin(ang + side * 0.6) * fl * 0.8, tx, ty);
        ctx.quadraticCurveTo(ox + Math.cos(ang - side * 0.5) * fl * 0.5, oy + Math.sin(ang - side * 0.5) * fl * 0.5, ox - fx * r * 0.3, oy - fy * r * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    }

    // the body outline: nose, down the left side, round the tail, up the right side
    const snout = r * (0.1 + 0.42 * diet + 0.1 * look.nose);
    const path = new Path2D();
    path.moveTo(P[0] + fx * snout, P[1] + fy * snout);
    let lx = P[0] + fx * snout, ly = P[1] + fy * snout;
    for (let i = 0; i <= last; i++) {
      const x = P[2 * i] + NX[i] * WD[i], y = P[2 * i + 1] + NY[i] * WD[i];
      path.quadraticCurveTo(lx, ly, (lx + x) / 2, (ly + y) / 2);
      lx = x;
      ly = y;
    }
    path.quadraticCurveTo(lx, ly, P[2 * last] - bx * 0, P[2 * last + 1] - by * 0);
    lx = P[2 * last];
    ly = P[2 * last + 1];
    for (let i = last; i >= 0; i--) {
      const x = P[2 * i] - NX[i] * WD[i], y = P[2 * i + 1] - NY[i] * WD[i];
      path.quadraticCurveTo(lx, ly, (lx + x) / 2, (ly + y) / 2);
      lx = x;
      ly = y;
    }
    path.quadraticCurveTo(lx, ly, P[0] + fx * snout, P[1] + fy * snout);
    path.closePath();
    ctx.fillStyle = body;
    ctx.fill(path);

    if (detail > 1) {
      // markings, kept inside the body
      ctx.save();
      ctx.clip(path);
      ctx.fillStyle = back;
      ctx.beginPath();
      ctx.moveTo(P[0] + fx * snout * 0.4, P[1] + fy * snout * 0.4);
      for (let i = 0; i <= last; i++) ctx.lineTo(P[2 * i] + NX[i] * WD[i] * 0.34, P[2 * i + 1] + NY[i] * WD[i] * 0.34);
      for (let i = last; i >= 0; i--) ctx.lineTo(P[2 * i] - NX[i] * WD[i] * 0.34, P[2 * i + 1] - NY[i] * WD[i] * 0.34);
      ctx.fill();
      const mark = `hsla(${hue + look.mark},${sick ? 10 : sat + 6}%,${Math.max(14, light - 20)}%,${alpha * (c.poison > 0.3 ? 0.95 : 0.6)})`;
      const pale = `hsla(${hue + look.mark},${sat}%,${Math.min(92, light + 26)}%,${alpha * 0.55})`;
      const pat = c.poison > 0.3 && look.pattern === 0 ? 1 : look.pattern;
      if (pat === 1) {
        ctx.strokeStyle = mark;
        ctx.lineWidth = Math.max(1, r * 0.34);
        ctx.beginPath();
        for (let b = 0; b < look.bands; b++) {
          const i = 1 + Math.round(((b + 0.5) / look.bands) * (last - 2));
          ctx.moveTo(P[2 * i] + NX[i] * WD[i] * 1.3, P[2 * i + 1] + NY[i] * WD[i] * 1.3);
          ctx.lineTo(P[2 * i] - NX[i] * WD[i] * 1.3, P[2 * i + 1] - NY[i] * WD[i] * 1.3);
        }
        ctx.stroke();
      } else if (pat === 2) {
        ctx.fillStyle = mark;
        ctx.beginPath();
        for (let i = 1; i < last; i++) {
          for (const side of [0.45, -0.45]) {
            const s = (i * 37 + (side > 0 ? 11 : 0) + c.species * 7) % 5;
            const x = P[2 * i] + NX[i] * WD[i] * side * (0.6 + s * 0.15), y = P[2 * i + 1] + NY[i] * WD[i] * side * (0.6 + s * 0.15);
            const rr = Math.max(0.6, r * 0.13);
            ctx.moveTo(x + rr, y);
            ctx.arc(x, y, rr, 0, TAU);
          }
        }
        ctx.fill();
      } else if (pat === 3) {
        ctx.strokeStyle = pale;
        ctx.lineWidth = Math.max(0.8, r * 0.16);
        ctx.beginPath();
        for (const side of [0.62, -0.62]) {
          ctx.moveTo(P[2] + NX[1] * WD[1] * side, P[3] + NY[1] * WD[1] * side);
          for (let i = 2; i < last; i++) ctx.lineTo(P[2 * i] + NX[i] * WD[i] * side, P[2 * i + 1] + NY[i] * WD[i] * side);
        }
        ctx.stroke();
      } else if (pat === 4) {
        ctx.fillStyle = mark;
        ctx.beginPath();
        const a = 2, b = last - 1;
        ctx.moveTo(P[2 * a] + NX[a] * WD[a] * 0.7, P[2 * a + 1] + NY[a] * WD[a] * 0.7);
        for (let i = a + 1; i <= b; i++) ctx.lineTo(P[2 * i] + NX[i] * WD[i] * 0.7, P[2 * i + 1] + NY[i] * WD[i] * 0.7);
        for (let i = b; i >= a; i--) ctx.lineTo(P[2 * i] - NX[i] * WD[i] * 0.7, P[2 * i + 1] - NY[i] * WD[i] * 0.7);
        ctx.fill();
      }
      // armour: plates across the back
      if (c.armour > 0.15) {
        ctx.strokeStyle = `hsla(${hue},18%,${Math.max(10, light - 24)}%,${alpha * (0.35 + c.armour * 0.5)})`;
        ctx.lineWidth = Math.max(0.7, r * 0.1);
        ctx.beginPath();
        for (let i = 1; i < last; i++) {
          const x = P[2 * i], y = P[2 * i + 1];
          ctx.moveTo(x + NX[i] * WD[i], y + NY[i] * WD[i]);
          ctx.quadraticCurveTo(x - fx * r * 0.35, y - fy * r * 0.35, x - NX[i] * WD[i], y - NY[i] * WD[i]);
        }
        ctx.stroke();
      }
      // disease: pale blotches
      if (sick) {
        ctx.fillStyle = `rgba(200,215,110,${alpha * 0.6})`;
        ctx.beginPath();
        for (let i = 1; i < last; i += 2) {
          const x = P[2 * i] + NX[i] * WD[i] * 0.3, y = P[2 * i + 1] + NY[i] * WD[i] * 0.3;
          const rr = Math.max(0.6, r * 0.16);
          ctx.moveTo(x + rr, y);
          ctx.arc(x, y, rr, 0, TAU);
        }
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.6, r * (c.armour > 0.15 ? 0.14 + c.armour * 0.12 : 0.1));
    ctx.stroke(path);

    if (detail > 1) {
      // poison: spines along the flanks, in a loud colour
      if (c.poison > 0.15) {
        ctx.strokeStyle = `hsla(${(hue + 40) % 360},90%,72%,${alpha * (0.45 + c.poison * 0.5)})`;
        ctx.lineWidth = Math.max(0.7, r * 0.1);
        const sl = r * (0.14 + c.poison * 0.22) * (c.puffed ? 1.8 : 1);
        ctx.beginPath();
        for (let i = 1; i < last; i++) {
          for (const side of [1, -1]) {
            const x = P[2 * i] + NX[i] * WD[i] * side, y = P[2 * i + 1] + NY[i] * WD[i] * side;
            ctx.moveTo(x, y);
            ctx.lineTo(x + (NX[i] * side * 0.55 - fx * 0.85) * sl, y + (NY[i] * side * 0.55 - fy * 0.85) * sl);
          }
        }
        ctx.stroke();
      }
      // parasites: dark specks
      if (c.parasites > 0.25) {
        const n = c.parasites > 0.7 ? 3 : c.parasites > 0.45 ? 2 : 1;
        ctx.fillStyle = `rgba(30,20,10,${alpha * 0.75})`;
        ctx.beginPath();
        for (let k = 0; k < n; k++) {
          const i = 2 + k;
          const s = (c.id + k) % 2 ? 0.5 : -0.5;
          const x = P[2 * i] + NX[i] * WD[i] * s, y = P[2 * i + 1] + NY[i] * WD[i] * s;
          const rr = Math.max(0.6, r * 0.12);
          ctx.moveTo(x + rr, y);
          ctx.arc(x, y, rr, 0, TAU);
        }
        ctx.fill();
      }
      // jaws: a hunter's mouth, opening and closing
      if (diet > 0.42) {
        const nxh = -fy, nyh = fx;
        const tipX = P[0] + fx * snout, tipY = P[1] + fy * snout;
        const open = r * (0.12 + 0.12 * Math.abs(Math.sin(ph * 0.6))) * diet;
        ctx.strokeStyle = `hsla(${hue},30%,${Math.max(8, light - 26)}%,${alpha})`;
        ctx.lineWidth = Math.max(0.7, r * 0.09);
        ctx.beginPath();
        ctx.moveTo(tipX - fx * snout * 0.9 + nxh * WD[0] * 0.65, tipY - fy * snout * 0.9 + nyh * WD[0] * 0.65);
        ctx.lineTo(tipX + nxh * open, tipY + nyh * open);
        ctx.moveTo(tipX - fx * snout * 0.9 - nxh * WD[0] * 0.65, tipY - fy * snout * 0.9 - nyh * WD[0] * 0.65);
        ctx.lineTo(tipX - nxh * open, tipY - nyh * open);
        ctx.stroke();
      }
      // eyes
      if (r > 2.2) {
        const er = Math.max(0.6, r * (0.095 + 0.06 * (sp && sp.eyes ? sp.eyes : 0)));
        const ex = P[0] - fx * r * 0.05, ey = P[1] - fy * r * 0.05;
        const ew = WD[0] * 0.6;
        const pupil = c.isBody ? '158,172,176' : '8,14,20'; // (clouded over in the dead)
        for (const side of [1, -1]) {
          const x = ex + NX[0] * ew * side, y = ey + NY[0] * ew * side;
          if (r > 4) {
            ctx.fillStyle = `rgba(235,240,230,${alpha * 0.9})`;
            ctx.beginPath();
            ctx.arc(x, y, er, 0, TAU);
            ctx.fill();
            ctx.fillStyle = `rgba(${pupil},${alpha})`;
            ctx.beginPath();
            ctx.arc(x + fx * er * 0.25, y + fy * er * 0.25, er * 0.6, 0, TAU);
            ctx.fill();
          } else {
            ctx.fillStyle = `rgba(${pupil},${alpha * 0.9})`;
            ctx.beginPath();
            ctx.arc(x, y, er * 0.8, 0, TAU);
            ctx.fill();
          }
        }
      }
    }
    // photophores: points of light along the flanks while it glows
    if ((c.glow || 0) > 0.1 && detail > 1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `hsla(${hue},95%,75%,${alpha * Math.min(1, c.glow)})`;
      ctx.beginPath();
      for (let i = 1; i < last; i++) {
        for (const side of [0.62, -0.62]) {
          const x = P[2 * i] + NX[i] * WD[i] * side, y = P[2 * i + 1] + NY[i] * WD[i] * side;
          const rr = Math.max(0.6, r * 0.11);
          ctx.moveTo(x + rr, y);
          ctx.arc(x, y, rr, 0, TAU);
        }
      }
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

// A still portrait of a species (for the field guide and the inspector).
const portraitBodies = new Bodies();
export function drawPortrait(canvas, sp, opts = {}) {
  const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const w = canvas.clientWidth || canvas.width / dpr, h = canvas.clientHeight || canvas.height / dpr;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const look = speciesLook(sp.id, sp.gift);
  const diet = opts.diet ?? sp.diet ?? 0;
  const size = opts.size ?? 3;
  const c = {
    id: sp.id,
    species: sp.id,
    gift: sp.gift || 0,
    x: 0,
    y: 0,
    angle: opts.angle ?? -0.12,
    radius: size,
    genome: { diet },
    energy: 0.8,
    cap: 1,
    thrust: opts.thrust ?? 0.5,
    phase: opts.phase ?? 1.2,
    glow: opts.glow ?? 0,
    poison: opts.poison ?? 0,
    armour: opts.armour ?? 0,
    parasites: 0,
    sick: 0,
    seeking: 0,
  };
  const L = portraitBodies.length(c, look);
  // fit the body (plus tail) into the box
  const span = L * 1.55 + size * 2;
  const z = Math.min((w * 0.86) / span, (h * 0.8) / (size * 2.6));
  const ox = w / 2 + (L * 0.12 - size * 0.4) * z, oy = h / 2;
  c._sp = null;
  portraitBodies.draw(ctx, c, sp, z, (x) => ox + x * z, (y) => oy + y * z, 2, 1);
}

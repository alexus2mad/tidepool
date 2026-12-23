// What gifts look like at work: bubbles, shocks, venom, ink. One soft event
// for each use, drawn with the small sprites of scene-gl.js, clear from close
// by and quiet from afar. Never a flicker, a ring or a hard dark blot.
import { tintRGB } from './color.js?v=202612230113';
import { speciesLook } from './bodies.js?v=202612230113';

const TAU = Math.PI * 2;
// (the sprite kinds and the irregular number of scene-gl.js)
const [GLOW, MOTE, BUBBLE, CLOUD] = [0, 3, 4, 5];
const scatter = (k) => {
  const v = Math.sin(k * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

// the animal each gift comes from (by its number in sim.js GIFTS); where a gift
// has more than one body, the species' look knows which
const ANIMALS = ['', 'pistol shrimp', 'flatfish', 'electric eel', 'anglerfish', 'lionfish', 'squid', 'bristle worm', 'gulper eel', 'dolphin', 'octopus', 'jellyfish', 'mantis shrimp', 'hagfish', 'sea turtle', 'swordfish', 'flying fish'];
export const giftAnimal = (species, gift) => speciesLook(species, gift).animal || ANIMALS[gift] || '';

// how long each is seen, in seconds
export const GIFT_FX = { bubbles: 2, shock: 1.15, venom: 1.15, spat: 1.15, jet: 1.15, suck: 1.15, tail: 1.15, ink: 2.4, sting: 1, punch: 0.8, slime: 2, leap: 1.3, land: 0.9 };
// these stay where they happened, the others go along with the creature
export const STAYS = new Set(['bubbles', 'ink', 'leap', 'land']);

// scene: its sprite layers; e: the event; t: 0..1 of its life; r: the creature's
// radius, x, y: its place, all in px; out: 0..1, how far it has spread
export function giftMoment(scene, w, e, t, r, x, y, hx, hy, out, near, seed, X, Y) {
  const mouthOf = (h) => {
    const [a, b] = w.motion.mouth(h); // (where its jaws are drawn, however long its body)
    return [X(a), Y(b)];
  };
  const O = scene.over, halo = scene.halo, fade = 1 - t;
  if (e.kind === 'bubbles') {
    // a pistol shrimp's claw snaps: one bright bubble that collapses at once,
    // then a curtain of bubbles bursts out all round and drifts up and away
    if (t < 0.09) {
      const q = 1 - t / 0.09, cx = x + hx * r * 1.3, cy = y + hy * r * 1.3, b = r * (0.12 + 0.5 * q);
      O.add(BUBBLE, cx, cy, b, b, 0, 1, 1, 1, near);
      halo.add(GLOW, cx, cy, r * 1.5, r * 1.5, 0, 1, 0.95, 0.8, 0.4 * q * near, 1);
    }
    if (t < 0.5) O.add(CLOUD, x, y, r * (2 + 4 * out), r * (1.8 + 3.6 * out), seed, 0.82, 0.93, 0.97, 0.26 * near * (1 - 2 * t), 0, seed);
    for (let k = 0; k < 46; k++) {
      const g = k * 2.39996 + seed, far = Math.sqrt((k + 0.5) / 46), d = r * (0.6 + 5.2 * far * out), b = Math.max(0.8, r * (0.07 + 0.17 * scatter(seed + k * 3))) * (0.7 + 0.5 * t);
      const last = 0.55 + 0.45 * scatter(seed + k * 7), q = Math.max(0, 1 - t / last);
      O.add(BUBBLE, x + Math.cos(g) * d + Math.sin(t * 7 + k) * r * 0.15, y + Math.sin(g) * d - r * 1.6 * t * t, b, b, 0, 0.88, 0.97, 1, 0.85 * near * Math.min(1, q * 2.2));
    }
  } else if (e.kind === 'shock') {
    // light runs once along the body and out into the water
    const a = Math.sin(Math.PI * Math.min(1, t * 2.2) ** 0.6) * (t < 0.46 ? 1 : 0);
    halo.add(GLOW, x, y, r * (3 + 2.4 * out), r * (3 + 2.4 * out), 0, 0.62, 0.84, 1, 0.2 * a, 1);
    for (let k = 0; k < 9 && a > 0; k++) {
      // forked threads of light
      const g = k * 0.698 + seed;
      let px = x + Math.cos(g) * r * 0.7, py = y + Math.sin(g) * r * 0.7, dir = g;
      for (let j = 0; j < 9; j++) {
        dir = g + (scatter(seed + k * 17 + j * 5) - 0.5) * 1.7;
        px += Math.cos(dir) * r * 0.3 * out;
        py += Math.sin(dir) * r * 0.3 * out;
        O.add(MOTE, px, py, r * 0.2, Math.max(0.6, r * 0.035), dir, 0.8, 0.93, 1, 0.8 * a * (1 - j / 10) * near, 0.8);
      }
    }
  } else if (e.kind === 'venom' || e.kind === 'spat') {
    // droplets fly from the hunter's mouth, and cloud where they land
    const by = w.byId.get(e.by), fly = Math.min(1, t / 0.24);
    if (by && t < 0.3) {
      const [fx, fy] = mouthOf(by), miss = e.kind === 'spat' ? r * 2.2 : 0;
      for (let k = 0; k < 9; k++) {
        const p = Math.max(0, fly - k * 0.045), a = Math.atan2(y - fy, x - fx);
        O.add(MOTE, fx + (x - miss * Math.sin(a) - fx) * p, fy + (y + miss * Math.cos(a) - fy) * p, Math.max(1, r * 0.2 * (1 - k * 0.07)), Math.max(0.8, r * 0.11), a, 0.68, 0.92, 0.34, 0.9 * near * (1 - k / 11), 0.35);
      }
    }
    if (e.kind === 'venom' && t > 0.2) {
      const s = (t - 0.2) / 0.8;
      for (let k = 0; k < 4; k++) O.add(CLOUD, x + (scatter(seed + k) - 0.5) * r * 1.8, y + (scatter(seed + k + 9) - 0.5) * r * 1.8, r * (0.7 + 1.5 * s), r * (0.6 + 1.3 * s), seed + k, 0.58, 0.82, 0.3, 0.26 * near * Math.sin(Math.PI * Math.min(1, s * 1.05 + 0.05)), 0, seed + k);
    }
  } else if (e.kind === 'jet') {
    // a cone of water and bubbles left where it was
    const back = e.a + Math.PI;
    for (let k = 0; k < 20; k++) {
      const g = back + (scatter(seed + k) - 0.5) * 0.9, d = r * (0.5 + 5 * scatter(seed + k * 3 + 1)) * out, b = Math.max(0.7, r * (0.06 + 0.12 * scatter(seed + k * 5)));
      O.add(BUBBLE, X(e.x0) + Math.cos(g) * d, Y(e.y0) + Math.sin(g) * d, b, b, 0, 0.88, 0.97, 1, 0.8 * near * fade);
    }
    if (t < 0.6) O.add(CLOUD, X(e.x0) + Math.cos(back) * r * 1.6 * out, Y(e.y0) + Math.sin(back) * r * 1.6 * out, r * (1.2 + 1.8 * out), r * (0.8 + out), back, 0.8, 0.9, 0.94, 0.24 * near * (1 - t / 0.6), 0, seed);
  } else if (e.kind === 'suck') {
    // water rushes into the open mouth
    const by = w.byId.get(e.by);
    if (by && t < 0.5) for (let k = 0; k < 14; k++) {
      const p = (t * 2.4 + scatter(seed + k)) % 1, [mx, my] = mouthOf(by), d = by.radius * (r / e.r) * 3 * (1 - p), g = by.angle + (scatter(seed + k * 3) - 0.5) * 1.1;
      O.add(MOTE, mx + Math.cos(g) * d, my + Math.sin(g) * d, r * 0.24, Math.max(0.6, r * 0.04), g, 0.82, 0.93, 0.97, 0.6 * near * Math.sin(Math.PI * p) * (1 - 2 * t));
    }
  } else if (e.kind === 'tail') {
    // the shed tail twists a little and sinks from sight
    const [tr, tg, tb] = tintRGB(e.hue, 0.72, 0.11), g = e.a + 2 + Math.sin(t * 16) * 0.7 * fade;
    for (let k = 0; k < 6; k++) O.add(MOTE, X(e.x0) + Math.cos(g) * r * 0.24 * k, Y(e.y0) + Math.sin(g) * r * 0.24 * k + r * 0.8 * t, r * (0.26 - 0.025 * k), r * (0.22 - 0.03 * k), g, tr, tg, tb, 0.95 * near * Math.min(1, fade * 2));
  } else if (e.kind === 'ink') {
    // ink: frayed clouds that swell, drift apart and thin out until the sea shows through
    const thin = Math.min(1, t * 9) * fade ** 1.1, back = e.a + Math.PI;
    for (let k = 0; k < 13; k++) {
      const g = k * 2.39996 + seed, d = r * (0.3 + 3 * Math.sqrt(k / 13) * out), q = r * (0.7 + (1.3 + scatter(seed + k)) * out);
      const deep = scatter(seed + k * 5);
      O.add(CLOUD, x + Math.cos(g) * d + Math.cos(back) * r * 0.9 * out, y + Math.sin(g) * d + Math.sin(back) * r * 0.9 * out, q, q * 0.78, g + t * 0.5, 0.17 + 0.09 * deep, 0.13 + 0.05 * deep, 0.23 + 0.03 * deep, 0.62 * near * thin, 0, seed + k * 7);
    }
    // wisps that trail off
    for (let k = 0; k < 6; k++) {
      const g = back + (scatter(seed + k * 9) - 0.5) * 2.6;
      for (let j = 0; j < 5; j++) {
        const d = r * (1 + j * 0.75) * (0.4 + 1.1 * out), a = g + Math.sin(j * 0.9 + t * 2 + k) * 0.16;
        O.add(MOTE, x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.42, r * 0.13, a, 0.22, 0.16, 0.28, 0.36 * near * thin * (1 - j / 6));
      }
    }
  } else if (e.kind === 'sting') {
    // pale threads from the tentacles to what they touched, and sparks along them
    const by = w.byId.get(e.by), a = near * fade ** 1.5 * Math.min(1, t * 12);
    let px = x, py = y;
    if (by) {
      // the nearest part of what it touched: its mouth, if it came to bite
      const of = w.byId.get(e.of), bx = X(by.x), bv = Y(by.y), [mx, my] = of ? mouthOf(of) : [x, y];
      if (Math.hypot(mx - bx, my - bv) < Math.hypot(x - bx, y - bv)) (px = mx), (py = my);
      const R = by.radius * (r / e.r), dx = px - bx, dy = py - bv, far = Math.min(Math.hypot(dx, dy), R * 5), g0 = Math.atan2(dy, dx);
      for (let k = 0; k < 6; k++) {
        const side = (k - 2.5) * 0.3 * R, bow = Math.sin(e.t * 3 + k * 1.7) * R * 0.3, len = Math.max(far, R * 1.6);
        let ox = 0, oy = 0;
        for (let j = 0; j <= 12; j++) {
          const p = j / 12, d = len * p, o = side * (1 - 0.6 * p) + bow * Math.sin(p * Math.PI * 1.5);
          const qx = bx + Math.cos(g0) * d - Math.sin(g0) * o, qy = bv + Math.sin(g0) * d + Math.cos(g0) * o;
          if (j) {
            const lit = Math.exp(-(((p - t * 2.4) * 5) ** 2)); // (a spark runs down to the prey)
            O.add(MOTE, (ox + qx) / 2, (oy + qy) / 2, Math.hypot(qx - ox, qy - oy) * 1.1, Math.max(0.7, r * (0.05 + 0.06 * lit)), Math.atan2(qy - oy, qx - ox), 0.95, 0.88, 1, a * (0.5 + 0.5 * lit), 0.3 + 0.5 * lit);
          }
          (ox = qx), (oy = qy);
        }
      }
    }
    for (let k = 0; k < 12; k++) {
      const g = scatter(seed + k * 3) * TAU, d = r * (0.3 + 1.1 * scatter(seed + k * 7) * out), q = Math.max(0.7, r * 0.1);
      O.add(MOTE, px + Math.cos(g) * d, py + Math.sin(g) * d, q, q, 0, 0.97, 0.88, 1, 0.8 * a, 0.7);
    }
    halo.add(GLOW, px, py, r * 1.8, r * 1.8, 0, 0.85, 0.72, 1, 0.12 * a, 1);
  } else if (e.kind === 'punch') {
    // a mantis shrimp's blow: a bubble torn open where it lands, that collapses with a spark
    const by = w.byId.get(e.by), [cx, cy] = by ? mouthOf(by) : [x - hx * r * 0.85, y - hy * r * 0.85];
    if (t < 0.3) {
      const q = Math.sin(Math.PI * Math.min(1, t / 0.3) ** 0.55), b = r * (0.15 + 0.6 * q);
      O.add(CLOUD, cx, cy, b * 1.5, b * 1.5, seed, 0.92, 0.98, 1, 0.5 * q * near, 0, seed);
      O.add(BUBBLE, cx, cy, b, b, 0, 1, 1, 1, near);
    }
    const s = Math.max(0, 1 - Math.abs(t - 0.24) / 0.16);
    if (s > 0) {
      halo.add(GLOW, cx, cy, r * 1.7, r * 1.7, 0, 1, 0.9, 0.7, 0.5 * s * near, 1);
      for (let k = 0; k < 8; k++) {
        const g = k * 0.785 + seed, d = r * (0.35 + 0.4 * (k % 2)), l = r * (0.3 + 0.2 * (k % 2));
        O.add(MOTE, cx + Math.cos(g) * d, cy + Math.sin(g) * d, l, Math.max(0.6, r * 0.05), g, 1, 0.97, 0.85, 0.95 * s * near, 0.8);
      }
    }
    if (t > 0.2) for (let k = 0; k < 10; k++) {
      const g = scatter(seed + k * 3) * TAU, d = r * (0.4 + 1.9 * scatter(seed + k * 5)) * out, b = Math.max(0.7, r * (0.05 + 0.08 * scatter(seed + k)));
      O.add(BUBBLE, cx + Math.cos(g) * d, cy + Math.sin(g) * d, b, b, 0, 0.9, 0.98, 1, 0.8 * near * fade);
    }
  } else if (e.kind === 'slime') {
    // a hagfish's slime: a milky film over the biter's mouth, and strands that stretch and sag
    const by = w.byId.get(e.by), a = near * Math.min(1, t * 8) * Math.min(1, fade * 2.2);
    if (by) {
      const R = by.radius * (r / e.r), bx = Math.cos(by.angle), bv = Math.sin(by.angle), [mx, my] = mouthOf(by);
      // (at point p along the snout, q across it)
      const at = (p, q) => [mx - bx * R * p - bv * R * q, my - bv * R * p + bx * R * q];
      for (let k = 0; k < 7; k++) {
        const [px, py] = at(k * 0.2 - 0.15, (scatter(seed + k * 3) - 0.5) * 0.5), q = R * (0.38 + 0.3 * out);
        O.add(CLOUD, px, py, q * 1.4, q, by.angle, 0.86, 0.9, 0.86, 0.42 * a, 0, seed + k * 4);
      }
      for (let k = 0; k < 11; k++) {
        // strands cling to the jaws and trail back, wavering, each its own length
        const q0 = (scatter(seed + k * 5) - 0.5) * 0.7, p0 = scatter(seed + k * 7) * 0.7 - 0.2, len = (0.7 + 2.1 * scatter(seed + k * 11)) * (0.3 + 0.7 * out), lean = q0 * 0.9 + (scatter(seed + k * 17) - 0.5) * 0.7, turn = scatter(seed + k * 13) * TAU;
        let ox = 0, oy = 0;
        for (let j = 0; j <= 9; j++) {
          const u = j / 9, [qx, qy] = at(p0 + len * u, q0 + lean * u * len * 0.5 + Math.sin(u * 5 + turn + e.t * 1.6) * 0.16 * u);
          if (j) O.add(MOTE, (ox + qx) / 2, (oy + qy) / 2, Math.hypot(qx - ox, qy - oy) + 0.8, Math.max(0.6, R * (0.07 - 0.04 * u)), Math.atan2(qy - oy, qx - ox), 0.88, 0.92, 0.87, 0.42 * a * (1 - 0.7 * u));
          (ox = qx), (oy = qy);
        }
      }
    }
  } else if (e.kind === 'leap' || e.kind === 'land') {
    // water thrown up where it broke the surface, and foam that settles
    const k0 = e.kind === 'leap' ? 1 : 0.65, R = r * k0;
    for (let k = 0; k < 6; k++) {
      const g = k * 1.047 + seed, d = R * (0.5 + 1.3 * out), q = R * (0.6 + 0.9 * out);
      O.add(CLOUD, x + Math.cos(g) * d, y + Math.sin(g) * d, q, q * 0.75, g, 0.93, 0.98, 1, 0.5 * near * fade ** 1.4 * k0, 0, seed + k * 5);
    }
    for (let k = 0; k < 34 * k0; k++) {
      // droplets fly on the way it went, slow down and fall back
      const g = (k % 3 ? e.a + (scatter(seed + k) - 0.5) * 1.7 : scatter(seed + k * 9) * TAU), d = R * (0.6 + 3.6 * scatter(seed + k * 3)) * out, up = Math.sin(Math.PI * Math.min(1, t * 1.5)), b = Math.max(0.8, R * (0.04 + 0.08 * scatter(seed + k * 5))) * (1 + 0.5 * up);
      O.add(MOTE, x + Math.cos(g) * d, y + Math.sin(g) * d - R * 0.6 * up, b, b, 0, 0.94, 0.99, 1, 0.95 * near * Math.min(1, fade * 2), 0.25);
    }
  }
}

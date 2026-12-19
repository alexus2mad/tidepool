// Brain probing: put a creature's neural network in controlled, synthetic
// situations and read off how it responds. This turns an opaque bundle of
// 255 weights into legible instincts ("chases food", "flees threats").
import { think, N_IN, N_HID, N_OUT } from './brain.js';

const inp = new Float32Array(N_IN);
const hid = new Float32Array(N_HID);
const out = new Float32Array(N_OUT);

// input indices (see brain.js INPUT_LABELS)
const FOOD = 0, DENSE = 3, PEER = 4, PSIZE = 7, PDIET = 8, PKIN = 9, THREAT = 11, ENERGY = 14, SPEED = 15, BIAS = 19;
const SIN60 = Math.sin(Math.PI / 3);
const COS60 = 0.5;

function baseline() {
  inp.fill(0);
  inp[ENERGY] = 0; // half full
  inp[SPEED] = 0.5;
  inp[BIAS] = 1;
}

function run(w) {
  think(w, inp, hid, out);
  return { turn: out[0], thrust: (out[1] + 1) / 2, glow: Math.max(0, out[4]) };
}

// Place a stimulus (food / peer / threat) at ±60° and return the response.
function side(w, at, sideSign, near, extra) {
  baseline();
  inp[at] = sideSign * SIN60;
  inp[at + 1] = COS60;
  inp[at + 2] = near;
  if (extra) extra(inp);
  return run(w);
}

const clamp1 = (v) => Math.max(-1, Math.min(1, v));

// Returns scores in [-1, 1]. Positive = the instinct is present.
export function probe(genome) {
  // genomes never change after birth, so the answer can be cached on them
  if (genome._probe) return genome._probe;
  genome._probe = probeUncached(genome);
  return genome._probe;
}

function probeUncached(genome) {
  const w = genome.w;
  baseline();
  const rest = run(w);

  // food: turn toward food on the left (+) and on the right (-)
  const fL = side(w, FOOD, 1, 0.6, (x) => (x[DENSE] = 0.3));
  const fR = side(w, FOOD, -1, 0.6, (x) => (x[DENSE] = 0.3));
  const forage = clamp1((fL.turn - fR.turn) * 1.5);

  // threats: turn away from a threat on either side, and speed up
  const tL = side(w, THREAT, 1, 0.7);
  const tR = side(w, THREAT, -1, 0.7);
  const flee = clamp1((tR.turn - tL.turn) * 1.5);
  const bolt = clamp1(((tL.thrust + tR.thrust) / 2 - rest.thrust) * 3);

  // hunting: turn toward a smaller, grazing, foreign peer
  const prey = (x) => {
    x[PSIZE] = -0.5;
    x[PDIET] = -1;
    x[PKIN] = -1;
  };
  const hL = side(w, PEER, 1, 0.6, prey);
  const hR = side(w, PEER, -1, 0.6, prey);
  const hunt = clamp1((hL.turn - hR.turn) * 1.5);

  // company: turn toward kin
  const kin = (x) => (x[PKIN] = 1);
  const kL = side(w, PEER, 1, 0.5, kin);
  const kR = side(w, PEER, -1, 0.5, kin);
  const school = clamp1((kL.turn - kR.turn) * 1.5);

  // signalling: does it light up for threats, or for kin?
  const alarm = clamp1(((tL.glow + tR.glow) / 2 - rest.glow) * 2);
  const beacon = clamp1(((kL.glow + kR.glow) / 2 - rest.glow) * 2);

  return { forage, flee, bolt, hunt, school, alarm, beacon };
}

export const INSTINCTS = [
  { key: 'forage', label: 'chases food', anti: 'ignores food', short: 'chase food' },
  { key: 'flee', label: 'flees threats', anti: 'turns toward threats', short: 'flee (grazers)' },
  { key: 'bolt', label: 'bolts when threatened', anti: 'freezes when threatened', short: 'bolt at danger' },
  { key: 'hunt', label: 'hunts smaller prey', anti: 'avoids smaller creatures', short: 'hunt (predators)' },
  { key: 'school', label: 'seeks kin', anti: 'avoids kin', short: 'seek kin' },
  { key: 'alarm', label: 'flashes at danger', anti: 'goes dark at danger', short: 'alarm flash' },
  { key: 'beacon', label: 'glows to kin', anti: 'goes dark near kin', short: 'glow to kin' },
];

export const INSTINCT_THRESHOLD = 0.2;

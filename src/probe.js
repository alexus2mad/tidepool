// Brain probing: put a creature's neural network in controlled, synthetic
// situations and read off how it responds. This turns an opaque bundle of
// weights into legible instincts ("chases food", "flees threats").
import { think, N_IN, N_HID, N_OUT, IN, OUT } from './brain.js?v=202612192120';

const inp = new Float32Array(N_IN);
const hid = new Float32Array(N_HID);
const out = new Float32Array(N_OUT);

const SIN60 = Math.sin(Math.PI / 3);
const COS60 = 0.5;

function baseline() {
  inp.fill(0);
  inp[IN.energy] = 0; // half full
  inp[IN.speed] = 0.5;
  inp[IN.bias] = 1;
}

function run(w) {
  think(w, inp, hid, out);
  return { turn: out[OUT.turn], thrust: (out[OUT.thrust] + 1) / 2, glow: Math.max(0, out[OUT.glow]), give: out[OUT.give], clean: out[OUT.clean] };
}

// Place a stimulus (food / peer / threat / prey / mate) at ±60° and return the response.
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
  const fL = side(w, IN.food, 1, 0.6, (x) => (x[IN.dense] = 0.3));
  const fR = side(w, IN.food, -1, 0.6, (x) => (x[IN.dense] = 0.3));
  const forage = clamp1((fL.turn - fR.turn) * 1.5);

  // threats: turn away from a threat on either side, and speed up
  const tL = side(w, IN.threat, 1, 0.7);
  const tR = side(w, IN.threat, -1, 0.7);
  const flee = clamp1((tR.turn - tL.turn) * 1.5);
  const bolt = clamp1(((tL.thrust + tR.thrust) / 2 - rest.thrust) * 3);

  // hunting: turn toward prey (something small enough to eat)
  const hL = side(w, IN.prey, 1, 0.6);
  const hR = side(w, IN.prey, -1, 0.6);
  const hunt = clamp1((hL.turn - hR.turn) * 1.5);

  // company: turn toward kin
  const kin = (x) => (x[IN.kinFlag] = 1);
  const kL = side(w, IN.peer, 1, 0.5, kin);
  const kR = side(w, IN.peer, -1, 0.5, kin);
  const school = clamp1((kL.turn - kR.turn) * 1.5);

  // swimming in step: turn to match the kin's mean heading
  const heading = (s) => (x) => {
    x[IN.kin] = 0.6;
    x[IN.kinHead] = s * SIN60 * 0.8;
    x[IN.kinHead + 1] = COS60 * 0.8;
  };
  baseline();
  heading(1)(inp);
  const aL = run(w);
  baseline();
  heading(-1)(inp);
  const aR = run(w);
  const align = clamp1((aL.turn - aR.turn) * 1.5);

  // courtship: when ready to breed, turn toward a ready mate
  const ready = (x) => (x[IN.ready] = 1);
  const mL = side(w, IN.mate, 1, 0.5, ready);
  const mR = side(w, IN.mate, -1, 0.5, ready);
  const court = clamp1((mL.turn - mR.turn) * 1.5);

  // signalling: does it light up for threats, or for kin?
  const alarm = clamp1(((tL.glow + tR.glow) / 2 - rest.glow) * 2);
  const beacon = clamp1(((kL.glow + kR.glow) / 2 - rest.glow) * 2);

  // sharing: well fed and touching a relative, does it choose to give?
  baseline();
  inp[IN.energy] = 0.6;
  inp[IN.peer + 1] = 1;
  inp[IN.peer + 2] = 0.95;
  inp[IN.kinFlag] = 1;
  const share = clamp1(run(w).give);

  // toxins: in mildly toxic water, turn away from where it gets worse
  const tox = (s) => (x) => {
    x[IN.toxin] = 0.35;
    x[IN.toxinDir] = s * SIN60;
    x[IN.toxinDir + 1] = COS60;
  };
  baseline();
  tox(1)(inp);
  const xL = run(w);
  baseline();
  tox(-1)(inp);
  const xR = run(w);
  const detox = clamp1((xR.turn - xL.turn) * 1.5);

  // temperature: when too cold, turn toward warmth; when too hot, away from it
  const heatProbe = (warmth, s) => {
    baseline();
    inp[IN.warmth] = warmth;
    inp[IN.heat] = s * SIN60;
    inp[IN.heat + 1] = COS60;
    return run(w).turn;
  };
  const coldSeeks = heatProbe(-0.7, 1) - heatProbe(-0.7, -1); // + when it turns toward warmth
  const hotFlees = heatProbe(0.7, -1) - heatProbe(0.7, 1); // + when it turns away from heat
  const thermo = clamp1((coldSeeks + hotFlees) * 0.75);

  // alarm scent: turn away from where a relative was just wounded or killed
  const scent = (s) => {
    baseline();
    inp[IN.alarm] = 0.6;
    inp[IN.alarm + 1] = s * SIN60;
    inp[IN.alarm + 2] = COS60;
    return run(w);
  };
  const scare = clamp1((scent(-1).turn - scent(1).turn) * 1.5);

  // mobbing: does it go for a bigger stranger more readily with relatives around?
  const bigPeer = (s, kinN) => {
    baseline();
    inp[IN.peer] = s * SIN60;
    inp[IN.peer + 1] = COS60;
    inp[IN.peer + 2] = 0.6;
    inp[IN.peer + 3] = 0.6; // bigger than me
    inp[IN.kinFlag] = -1; // a stranger
    inp[IN.kin] = kinN;
    return run(w).turn;
  };
  const alone = bigPeer(1, 0) - bigPeer(-1, 0);
  const together = bigPeer(1, 0.8) - bigPeer(-1, 0.8);
  const mob = clamp1((together - alone) * 1.5 + (together > 0.1 ? 0.1 : 0));

  return { forage, flee, bolt, hunt, mob, school, align, court, share, detox, thermo, scare, alarm, beacon };
}

export const INSTINCTS = [
  { key: 'forage', label: 'chases food', anti: 'ignores food', short: 'chase food' },
  { key: 'flee', label: 'flees threats', anti: 'turns toward threats', short: 'flee (grazers)' },
  { key: 'bolt', label: 'bolts when threatened', anti: 'freezes when threatened', short: 'bolt at danger' },
  { key: 'hunt', label: 'hunts smaller prey', anti: 'avoids smaller creatures', short: 'hunt (predators)' },
  { key: 'mob', label: 'mobs bigger prey with kin', anti: 'shies from bigger prey', short: 'mob in swarms (hunters)' },
  { key: 'school', label: 'seeks kin', anti: 'avoids kin', short: 'seek kin' },
  { key: 'align', label: 'swims in step with kin', anti: 'swims against the school', short: 'swim in step' },
  { key: 'court', label: 'courts mates', anti: 'shuns mates', short: 'court (sexual)' },
  { key: 'share', label: 'shares food with kin', anti: 'keeps its food', short: 'share food' },
  { key: 'detox', label: 'avoids toxic water', anti: 'heads into toxic water', short: 'avoid toxins' },
  { key: 'thermo', label: 'keeps to its comfort zone', anti: 'swims into discomfort', short: 'keep comfortable' },
  { key: 'scare', label: 'flees alarm scent', anti: 'drawn to alarm scent', short: 'flee alarm scent' },
  { key: 'alarm', label: 'flashes at danger', anti: 'goes dark at danger', short: 'alarm flash' },
  { key: 'beacon', label: 'glows to kin', anti: 'goes dark near kin', short: 'glow to kin' },
];

export const INSTINCT_THRESHOLD = 0.2;

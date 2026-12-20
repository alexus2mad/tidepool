// A tiny recurrent neural net: inputs -> tanh hidden layer -> tanh outputs.
// Two outputs are fed back as "memory" inputs on the next tick, which lets
// creatures evolve simple stateful behaviours (persistence, wandering, ambush).
// One output is a bioluminescent signal that neighbours can perceive, so
// communication (warning flashes, kin beacons, lures) can evolve from scratch.
//
// v3 adds social senses (the kin around you, a ready mate, your parasites),
// four choices (bite, mate, give, clean) and senses for the water itself:
// how warm it is for you, how toxic, and which way each gets stronger. In the
// ocean they also sense daylight, depth, the current and the way to shallower water. New abilities start switched
// off (zero weights, neutral biases), so evolution has to discover them.

export const INPUT_LABELS = [
  'food ∠ sin', 'food ∠ cos', 'food near', 'food dense',
  'peer ∠ sin', 'peer ∠ cos', 'peer near', 'peer size', 'peer diet', 'peer kin', 'peer glow',
  'threat ∠ sin', 'threat ∠ cos', 'threat near',
  'prey ∠ sin', 'prey ∠ cos', 'prey near',
  'energy', 'speed', 'memory A', 'memory B', 'pulse', 'bias',
  'kin count', 'kin ∠ sin', 'kin ∠ cos', 'kin head sin', 'kin head cos', 'kin glow',
  'mate ∠ sin', 'mate ∠ cos', 'mate near', 'ready', 'parasites', 'sex',
  'warmth', 'heat ∠ sin', 'heat ∠ cos', 'toxin', 'toxin ∠ sin', 'toxin ∠ cos',
  'food kind',
  'alarm near', 'alarm ∠ sin', 'alarm ∠ cos',
  'in cover', 'cover ∠ sin', 'cover ∠ cos',
  'stamina', 'prey moving ∠ sin', 'prey moving ∠ cos', 'threat closing',
  'food smell', 'food smell ∠ sin', 'food smell ∠ cos',
  'hurt', 'neighbour fed', 'neighbour infested', 'crowded',
  'pebble ∠ sin', 'pebble ∠ cos', 'pebble near', 'carrying',
  'blood near', 'blood ∠ sin', 'blood ∠ cos',
  'daylight', 'depth', 'current ∠ sin', 'current ∠ cos', 'shallows ∠ sin', 'shallows ∠ cos',
];
// groups of inputs, for drawing the network with a little space between senses
export const INPUT_GROUPS = [4, 7, 3, 3, 6, 6, 6, 6, 1, 3, 3, 4, 3, 4, 4, 3, 6];
export const INPUT_GROUP_NAMES = ['food', 'neighbour', 'threat', 'prey', 'self', 'kin', 'mate · body', 'water', 'kind', 'alarm', 'cover', 'chase', 'smell', 'feeling', 'pebbles', 'blood', 'ocean'];
export const OUTPUT_LABELS = ['turn', 'thrust', 'memory A', 'memory B', 'glow', 'bite', 'mate', 'give', 'clean', 'sprint', 'attack', 'puff', 'carry'];

export const N_IN = INPUT_LABELS.length;
export const N_HID = 10;
export const N_OUT = OUTPUT_LABELS.length;
export const N_WEIGHTS = N_IN * N_HID + (N_HID + 1) * N_OUT;

// input / output indices used by the simulation and the probes
export const IN = { food: 0, dense: 3, peer: 4, kinFlag: 9, threat: 11, prey: 14, energy: 17, speed: 18, bias: 22, kin: 23, kinHead: 26, kinGlow: 28, mate: 29, ready: 32, parasites: 33, sex: 34, warmth: 35, heat: 36, toxin: 38, toxinDir: 39, foodBloom: 41, alarm: 42, cover: 45, stamina: 48, preyMove: 49, closing: 51, smell: 52, hurt: 55, peerFed: 56, peerSick: 57, crowded: 58, pebble: 59, carrying: 62, blood: 63, light: 66, depth: 67, current: 68, shallows: 70 };
export const OUT = { turn: 0, thrust: 1, glow: 4, bite: 5, mate: 6, give: 7, clean: 8, sprint: 9, attack: 10, puff: 11, carry: 12 };
// Where a brand-new output starts: bite and mate on (today's behaviour), give and clean off.
export const DEFAULT_BIAS = { [OUT.bite]: 1.5, [OUT.mate]: 1.5, [OUT.give]: -1.5, [OUT.clean]: -1.5, [OUT.sprint]: -1.5, [OUT.attack]: -1.5, [OUT.puff]: -1.5, [OUT.carry]: -1.5 };
export const V2_INPUTS = 23; // inputs that existed before v3; the rest start at zero weight
export const V2_OUTPUTS = 5;

export function think(w, input, hid, out) {
  let k = 0;
  for (let h = 0; h < N_HID; h++) {
    let s = 0;
    for (let i = 0; i < N_IN; i++) s += input[i] * w[k++];
    hid[h] = Math.tanh(s);
  }
  for (let o = 0; o < N_OUT; o++) {
    let s = w[k++];
    for (let h = 0; h < N_HID; h++) s += hid[h] * w[k++];
    out[o] = Math.tanh(s);
  }
}

// Brains from older versions are migrated with identical behaviour: senses
// they never had get zero weights, outputs they never had get default biases.
const LAYOUTS = [
  { nIn: 20, nOut: 5, map: (i) => (i < 14 ? i : i + 3) }, // v1, before the prey sense (inserted at 14)
  { nIn: 23, nOut: 5, map: (i) => i }, // v2, before social senses and choices
  { nIn: 35, nOut: 9, map: (i) => i }, // v3, before the environment senses
  { nIn: 41, nOut: 9, map: (i) => i }, // v3, before the bloom sense
  { nIn: 42, nOut: 9, map: (i) => i }, // v3, before the alarm scent
  { nIn: 45, nOut: 9, map: (i) => i }, // v3, before the cover senses
  { nIn: 48, nOut: 9, map: (i) => i }, // v3, before sprinting
  { nIn: 52, nOut: 10, map: (i) => i }, // v3, before smell, feelings and attack
  { nIn: 63, nOut: 13, map: (i) => i }, // v3, before the smell of blood
  { nIn: 66, nOut: 13, map: (i) => i }, // v3, before the ocean senses (daylight, depth, current, shallows)
];
export function migrateWeights(w) {
  if (w.length === N_WEIGHTS) return w;
  const L = LAYOUTS.find((l) => w.length === l.nIn * N_HID + (N_HID + 1) * l.nOut);
  if (!L) throw new Error('incompatible genome');
  const out = new Float32Array(N_WEIGHTS);
  for (let h = 0; h < N_HID; h++) {
    for (let i = 0; i < L.nIn; i++) out[h * N_IN + L.map(i)] = w[h * L.nIn + i];
  }
  const oldOff = L.nIn * N_HID;
  const newOff = N_IN * N_HID;
  for (let o = 0; o < N_OUT; o++) {
    const dst = newOff + o * (N_HID + 1);
    if (o < L.nOut) out.set(w.subarray(oldOff + o * (N_HID + 1), oldOff + (o + 1) * (N_HID + 1)), dst);
    else out[dst] = DEFAULT_BIAS[o] ?? 0;
  }
  return out;
}

// Weight index helpers.
export function inputWeight(w, i, h) {
  return w[h * N_IN + i];
}
export function outputWeight(w, h, o) {
  return w[N_IN * N_HID + o * (N_HID + 1) + 1 + h];
}
export function outputBiasIndex(o) {
  return N_IN * N_HID + o * (N_HID + 1);
}

// The genome is crossed over neuron by neuron: each hidden neuron (its
// incoming and outgoing weights) is one block, and the output biases another.
// Partners are close relatives, so their neurons line up.
export const N_BLOCKS = N_HID + 1;
export function blockIndices(b) {
  const idx = [];
  if (b < N_HID) {
    for (let i = 0; i < N_IN; i++) idx.push(b * N_IN + i);
    for (let o = 0; o < N_OUT; o++) idx.push(N_IN * N_HID + o * (N_HID + 1) + 1 + b);
  } else {
    for (let o = 0; o < N_OUT; o++) idx.push(N_IN * N_HID + o * (N_HID + 1));
  }
  return idx;
}
export const BLOCK_OF = (() => {
  const m = new Uint8Array(N_WEIGHTS);
  for (let b = 0; b < N_BLOCKS; b++) for (const i of blockIndices(b)) m[i] = b;
  return m;
})();

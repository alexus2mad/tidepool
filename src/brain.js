// A tiny recurrent neural net: inputs -> tanh hidden layer (16 neurons, some of
// them slow, so it has a short memory) -> tanh outputs. Some descendants
// also route hidden signals through a sparse second layer in parallel.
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
  'kin count', 'kin ∠ sin', 'kin ∠ cos', 'motion ∠ sin', 'motion ∠ cos', 'kin glow',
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
export const N_HID = 16; // (10 before; the six added neurons start silent in older brains)
export const N_OUT = OUTPUT_LABELS.length;
export const N_WEIGHTS = N_IN * N_HID + (N_HID + 1) * N_OUT;

// input / output indices used by the simulation and the probes
export const IN = { food: 0, dense: 3, peer: 4, kinFlag: 9, threat: 11, prey: 14, energy: 17, speed: 18, bias: 22, kin: 23, kinHead: 26, kinGlow: 28, mate: 29, ready: 32, parasites: 33, sex: 34, warmth: 35, heat: 36, toxin: 38, toxinDir: 39, foodBloom: 41, alarm: 42, cover: 45, stamina: 48, preyMove: 49, closing: 51, smell: 52, hurt: 55, peerFed: 56, peerSick: 57, crowded: 58, pebble: 59, carrying: 62, blood: 63, light: 66, depth: 67, current: 68, shallows: 70 };
export const OUT = { turn: 0, thrust: 1, glow: 4, bite: 5, mate: 6, give: 7, clean: 8, sprint: 9, attack: 10, puff: 11, carry: 12 };
// Where a brand-new output starts: bite and mate on (today's behaviour), give and clean off.
export const DEFAULT_BIAS = { [OUT.bite]: 1.5, [OUT.mate]: 1.5, [OUT.give]: -1.5, [OUT.clean]: -1.5, [OUT.sprint]: -1.5, [OUT.attack]: -1.5, [OUT.puff]: -1.5, [OUT.carry]: -1.5 };
export const V2_INPUTS = 23; // inputs that existed before v3; the rest start at zero weight
export const V2_OUTPUTS = 5;

// A direction is a pair of columns (sideways, forward). A new branch of
// an existing pathway can respond to a different direction, with either
// polarity. Choose the source in proportion to its wiring, and the target
// uniformly among the other senses. No preferred stimulus or action.
const DIRECTIONS = [
  IN.food, IN.peer, IN.threat, IN.prey, IN.kin + 1, IN.kinHead, IN.mate,
  IN.heat, IN.toxinDir, IN.alarm + 1, IN.cover + 1, IN.preyMove, IN.smell + 1,
  IN.pebble, IN.blood + 1, IN.current, IN.shallows,
];
// In the context mutation each scalar and each two-component direction
// has one chance. The constant bias is not a sense.
const CHANNELS = Array.from({ length: N_IN }, (_, i) => i)
  .filter(i => i !== IN.bias && !DIRECTIONS.includes(i - 1));

export function branchSense(w, rng) {
  let total = 0, source = -1;
  for (let k = 0; k < DIRECTIONS.length; k++) {
    let power = 0;
    for (let i = DIRECTIONS[k]; i < N_IN * N_HID; i += N_IN) power += w[i] ** 2 + w[i + 1] ** 2;
    total += power;
    if (power && rng() * total < power) source = k;
  }
  if (source < 0) return;
  const dest = (source + 1 + Math.floor(rng() * (DIRECTIONS.length - 1))) % DIRECTIONS.length;
  const from = DIRECTIONS[source], to = DIRECTIONS[dest];
  const gain = (rng() < 0.5 ? -1 : 1) * (0.35 + 0.65 * rng());
  for (let i = 0; i < N_IN * N_HID; i += N_IN) {
    w[i + to] = w[i + from] * gain;
    w[i + to + 1] = w[i + from + 1] * gain;
  }
}

// Copy an existing circuit across the body's midline. Mirroring is blind
// to the identity of the stimulus and to the sign of the response. Memories,
// forward components and body-state inputs are not lateral measurements.
export function mirrorPair(g, src, dst) {
  const { w, leak } = g;
  w.copyWithin(dst * N_IN, src * N_IN, (src + 1) * N_IN);
  for (const col of DIRECTIONS) w[dst * N_IN + col] *= -1;
  leak[dst] = leak[src];
  for (let o = 0; o < N_OUT; o++) {
    const k = outputBiasIndex(o) + 1;
    w[k + src] *= 0.5;
    w[k + dst] = o === OUT.turn ? -w[k + src] : w[k + src];
  }
}

// Duplicate an active neuron into a weakly connected slot and split its
// outgoing weights. Unless mirrored, the copies read the same signals except
// for one extra input to the new copy. With that input silent the split preserves
// the donor's contribution. The replaced neuron's old contribution is lost.
// Nothing selects a specific cue, motor output or desirable response.
export function splitCircuit(g, rng, mirror = false, context = false) {
  const { w, leak } = g;
  let least = Infinity, dst = 0, src = -1, total = 0;
  const power = new Float64Array(N_HID);
  for (let h = 0; h < N_HID; h++) {
    let incoming = 0, outgoing = 0;
    for (let i = 0; i < N_IN; i++) incoming += w[h * N_IN + i] ** 2;
    for (let o = 0; o < N_OUT; o++) outgoing += w[outputBiasIndex(o) + 1 + h] ** 2;
    power[h] = incoming * outgoing;
    if (power[h] < least && !(context && g.extra?.some(e => e.a === h || e.b === h))) {
      least = power[h];
      dst = h;
    }
  }
  for (let h = 0; h < N_HID; h++) {
    if (h === dst || !power[h]) continue;
    total += power[h];
    if (rng() * total < power[h]) src = h;
  }
  if (src < 0 || (context && least > 0.001 * (total + least))) return;
  if (mirror) return mirrorPair(g, src, dst);
  w.copyWithin(dst * N_IN, src * N_IN, (src + 1) * N_IN);
  if (context) {
    // Keep the useful pathway. Only its duplicate sees an additional
    // measurement, with a random orientation and no preferred polarity.
    let scale = 0;
    for (let i = 0; i < N_IN; i++) scale = Math.max(scale, Math.abs(w[src * N_IN + i]));
    const cue = CHANNELS[(rng() * CHANNELS.length) | 0];
    const gain = 0.6 * scale * (rng() < 0.5 ? -1 : 1);
    const pair = DIRECTIONS.includes(cue);
    const angle = pair ? 2 * Math.PI * rng() : 0;
    w[dst * N_IN + cue] += gain * Math.cos(angle);
    if (pair) w[dst * N_IN + cue + 1] += gain * Math.sin(angle);
  } else {
    let cue = Math.floor(rng() * (N_IN - 1));
    if (cue >= IN.bias) cue++; // skip the constant
    w[dst * N_IN + cue] += (rng() < 0.5 ? -1 : 1) * (0.5 + 2 * rng());
  }
  leak[dst] = leak[src];
  for (let o = 0; o < N_OUT; o++) {
    const k = outputBiasIndex(o) + 1;
    w[k + dst] = w[k + src] *= 0.5;
  }
}

// Most senses are silent at any moment (no threat in sight, no mate, no
// blood...), and silent ones are skipped: the same sums, in the same order.
// A hidden neuron may also be slow: its leak (0..0.95, evolvable) is how much
// of its last state it keeps, so it can hold on to what it sensed a moment ago.
// A creature's sense weights never change during its life (learning only
// touches its decisions), so it keeps them laid out sense by sense as well
// (wT, worked out once): each active sense then adds into all the hidden
// neurons in one tight loop. The sums come out exactly the same.
// Append the indices of connected senses once at birth. Retain the
// dense prefix so controlled replays can silence an input in place.
const ROWS = N_IN * N_HID, OUTPUT_MASK = ROWS + 1 + N_IN;
export const TRANSPOSE_SIZE = OUTPUT_MASK + 1;
// Plastic outputs can be wired up during life even if born silent.
const LEARNABLE = (1 << OUT.turn) | (1 << OUT.thrust) | (1 << OUT.bite) | (1 << OUT.sprint);
export function transposeInputs(w, wT = new Float32Array(TRANSPOSE_SIZE)) {
  let end = ROWS + 1;
  for (let i = 0; i < N_IN; i++) {
    let active = false;
    for (let h = 0; h < N_HID; h++) {
      const v = w[h * N_IN + i];
      wT[i * N_HID + h] = v;
      if (v !== 0) active = true;
    }
    if (active && wT.length >= TRANSPOSE_SIZE) wT[end++] = i;
  }
  if (wT.length >= TRANSPOSE_SIZE) {
    wT[ROWS] = end;
    let mask = LEARNABLE;
    for (let o = 0; o < N_OUT; o++) {
      const offset = outputBiasIndex(o) + 1;
      for (let h = 0; h < N_HID; h++) if (w[offset + h] !== 0) {
        mask |= 1 << o;
        break;
      }
    }
    wT[OUTPUT_MASK] = mask;
  }
  return wT;
}
const ACC = new Float64Array(N_HID);
const DELTA = new Float64Array(N_OUT);
export const RETAIN = 0.85;

// The first 16 entries always keep their original meaning. Additional
// activations belong to this animal alone, even for identical twins.
function combine(extra, hid, temporal) {
  DELTA.fill(0);
  for (let i = 0; i < extra.length; i++) {
    const e = extra[i];
    const z = hid[e.a] * e.u + hid[e.b] * e.v + e.bias;
    const a = e.curve ? Math.tanh(z) : z;
    const j = N_HID + i;
    hid[j] = temporal && e.slow ? RETAIN * hid[j] + (1 - RETAIN) * a : a;
    DELTA[e.out] += hid[j] * e.weight;
  }
}

export function think(w, input, hid, out, leak, wT, extra, lesson) {
  if (wT && N_HID === 16 && wT.length >= TRANSPOSE_SIZE) {
    // (sixteen running sums kept in locals: about a third faster than an array)
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0, a9 = 0, a10 = 0, a11 = 0, a12 = 0, a13 = 0, a14 = 0, a15 = 0;
    for (let pos = ROWS + 1, end = wT[ROWS] | 0; pos < end; pos++) {
      const i = wT[pos] | 0;
      const x = input[i];
      if (x === 0) continue;
      const b = i * 16;
      a0 += x * wT[b + 0];
      a1 += x * wT[b + 1];
      a2 += x * wT[b + 2];
      a3 += x * wT[b + 3];
      a4 += x * wT[b + 4];
      a5 += x * wT[b + 5];
      a6 += x * wT[b + 6];
      a7 += x * wT[b + 7];
      a8 += x * wT[b + 8];
      a9 += x * wT[b + 9];
      a10 += x * wT[b + 10];
      a11 += x * wT[b + 11];
      a12 += x * wT[b + 12];
      a13 += x * wT[b + 13];
      a14 += x * wT[b + 14];
      a15 += x * wT[b + 15];
    }
    ACC[0] = a0;
    ACC[1] = a1;
    ACC[2] = a2;
    ACC[3] = a3;
    ACC[4] = a4;
    ACC[5] = a5;
    ACC[6] = a6;
    ACC[7] = a7;
    ACC[8] = a8;
    ACC[9] = a9;
    ACC[10] = a10;
    ACC[11] = a11;
    ACC[12] = a12;
    ACC[13] = a13;
    ACC[14] = a14;
    ACC[15] = a15;
  } else if (wT) {
    ACC.fill(0);
    for (let i = 0; i < N_IN; i++) {
      const x = input[i];
      if (x === 0) continue;
      const base = i * N_HID;
      for (let h = 0; h < N_HID; h++) ACC[h] += x * wT[base + h];
    }
  } else {
    for (let h = 0; h < N_HID; h++) {
      const row = h * N_IN;
      let s = 0;
      for (let i = 0; i < N_IN; i++) {
        const x = input[i];
        if (x !== 0) s += x * w[row + i];
      }
      ACC[h] = s;
    }
  }
  // One inherited connection can bring a forecast into a hidden neuron.
  // Direction, sign and all downstream connections belong to the genome.
  if (lesson) ACC[lesson.ear] += lesson.gain;
  for (let h = 0; h < N_HID; h++) {
    const a = Math.tanh(ACC[h]);
    const l = leak ? leak[h] : 0;
    hid[h] = l > 0 ? hid[h] * l + a * (1 - l) : a;
  }
  if (extra) combine(extra, hid, leak);
  const mask = wT && wT.length >= TRANSPOSE_SIZE ? wT[OUTPUT_MASK] | 0 : -1;
  let k = N_IN * N_HID;
  for (let o = 0; o < N_OUT; o++) {
    let s = w[k++];
    if (mask & (1 << o)) for (let h = 0; h < N_HID; h++) s += hid[h] * w[k++];
    else k += N_HID;
    out[o] = Math.tanh(extra ? s + DELTA[o] : s);
  }
}

// Brains from older versions are migrated with identical behaviour: senses
// they never had get zero weights, outputs they never had get default biases.
const LAYOUTS = [
  { nIn: 20, nOut: 5, nHid: 10, map: (i) => (i < 14 ? i : i + 3) }, // v1, before the prey sense (inserted at 14)
  { nIn: 23, nOut: 5, nHid: 10, map: (i) => i }, // v2, before social senses and choices
  { nIn: 35, nOut: 9, nHid: 10, map: (i) => i }, // v3, before the environment senses
  { nIn: 41, nOut: 9, nHid: 10, map: (i) => i }, // v3, before the bloom sense
  { nIn: 42, nOut: 9, nHid: 10, map: (i) => i }, // v3, before the alarm scent
  { nIn: 45, nOut: 9, nHid: 10, map: (i) => i }, // v3, before the cover senses
  { nIn: 48, nOut: 9, nHid: 10, map: (i) => i }, // v3, before sprinting
  { nIn: 52, nOut: 10, nHid: 10, map: (i) => i }, // v3, before smell, feelings and attack
  { nIn: 63, nOut: 13, nHid: 10, map: (i) => i }, // v3, before the smell of blood
  { nIn: 66, nOut: 13, nHid: 10, map: (i) => i }, // v3, before the ocean senses (daylight, depth, current, shallows)
  { nIn: 72, nOut: 13, nHid: 10, map: (i) => i }, // v3, before the six new hidden neurons
];
export function migrateWeights(w) {
  if (w.length === N_WEIGHTS) return w;
  const L = LAYOUTS.find((l) => w.length === l.nIn * l.nHid + (l.nHid + 1) * l.nOut);
  if (!L) throw new Error('incompatible genome');
  const out = new Float32Array(N_WEIGHTS);
  for (let h = 0; h < L.nHid; h++) {
    for (let i = 0; i < L.nIn; i++) out[h * N_IN + L.map(i)] = w[h * L.nIn + i];
  }
  const oldOff = L.nIn * L.nHid;
  const newOff = N_IN * N_HID;
  for (let o = 0; o < N_OUT; o++) {
    const dst = newOff + o * (N_HID + 1);
    if (o < L.nOut) {
      const src = oldOff + o * (L.nHid + 1);
      out[dst] = w[src]; // the bias
      for (let h = 0; h < L.nHid; h++) out[dst + 1 + h] = w[src + 1 + h];
    } else out[dst] = DEFAULT_BIAS[o] ?? 0;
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

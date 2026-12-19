// A tiny recurrent neural net: inputs -> tanh hidden layer -> tanh outputs.
// Two outputs are fed back as "memory" inputs on the next tick, which lets
// creatures evolve simple stateful behaviours (persistence, wandering, ambush).
// One output is a bioluminescent signal that neighbours can perceive, so
// communication (warning flashes, kin beacons, lures) can evolve from scratch.

export const INPUT_LABELS = [
  'food ∠ sin', 'food ∠ cos', 'food near', 'food dense',
  'peer ∠ sin', 'peer ∠ cos', 'peer near', 'peer size', 'peer diet', 'peer kin', 'peer glow',
  'threat ∠ sin', 'threat ∠ cos', 'threat near',
  'energy', 'speed', 'memory A', 'memory B', 'pulse', 'bias',
];
export const OUTPUT_LABELS = ['turn', 'thrust', 'memory A', 'memory B', 'glow'];

export const N_IN = INPUT_LABELS.length;
export const N_HID = 10;
export const N_OUT = OUTPUT_LABELS.length;
export const N_WEIGHTS = N_IN * N_HID + (N_HID + 1) * N_OUT;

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

// Weight index helpers for the brain visualiser.
export function inputWeight(w, i, h) {
  return w[h * N_IN + i];
}
export function outputWeight(w, h, o) {
  return w[N_IN * N_HID + o * (N_HID + 1) + 1 + h];
}

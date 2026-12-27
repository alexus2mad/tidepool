// Optional second hidden layer. A slot is an inherited unit and its
// wiring. Slots may be empty, and a child may lose the whole layer.
// The original sensor -> hidden -> output paths are always available.
import { N_HID, N_OUT, outputWeight } from './brain.js?v=202612262339';
import { gauss } from './rng.js?v=202612262339';

export const MAX_UNITS = 4;
export const UNIT_COST = 0.00015;
export const UNIT_LOSS = 0.035;
const bounded = (x, m) => Math.max(-m, Math.min(m, x));
const index = (rng, n) => (rng() * n) | 0;
const sign = rng => rng() < 0.5 ? -1 : 1;
const other = (rng, i) => (i + 1 + index(rng, N_HID - 1)) % N_HID;
const copy = e => ({ ...e });

export function cloneUnits(units) {
  return units?.map(copy);
}

export function inheritUnits(a, b, rng) {
  if (!a && !b) return undefined;
  const result = [];
  for (let slot = 0; slot < MAX_UNITS; slot++) {
    const parent = rng() < 0.5 ? a : b;
    const e = parent?.find(u => u.slot === slot);
    if (e) result.push(copy(e));
  }
  return result.length ? result : undefined;
}

// Match the typical *initial* effect of linear and nonlinear additions
// on a symmetric grid of reference activities. Their effect on any one
// brain still depends on which hidden neurons the mutation connects.
function initialWeight(u, v, bias, curve, gain) {
  let energy = 0;
  for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) {
    const z = u * a + v * b + bias;
    energy += (curve ? Math.tanh(z) : z) ** 2;
  }
  return gain / Math.sqrt(energy / 4);
}

// A new branch can reuse one outgoing connection of its first source.
// Sample by absolute weight at that source only. One fifth of mutations
// try any destination, including silent paths. The two policies consume
// exactly the same genetic draws, even if a has no outgoing connections.
function destination(w, a, draw, graft) {
  if (!graft) return (draw * N_OUT) | 0;
  let total = 0;
  for (let i = 0; i < N_OUT; i++) total += Math.abs(outputWeight(w, a, i));
  if (!total) return (draw * N_OUT) | 0;
  if (draw >= 0.8) return ((draw - 0.8) * 5 * N_OUT) | 0;
  let r = draw * 1.25 * total;
  for (let i = 0; i < N_OUT; i++) {
    r -= Math.abs(outputWeight(w, a, i));
    if (r < 0) return i;
  }
  return N_OUT - 1;
}

// The four fixed modes are experimental controls. In mixed populations
// both properties are heritable, reversible and independent of age.
export function growUnit(g, rng, mode = 'mixed', graft = false) {
  if (g.extra?.length === MAX_UNITS) return;
  const units = g.extra ??= [];
  let slot = index(rng, MAX_UNITS);
  while (units.some(e => e.slot === slot)) slot = (slot + 1) % MAX_UNITS;
  const a = index(rng, N_HID), b = other(rng, a);
  const out = destination(g.w, a, rng(), graft);
  const u = sign(rng) * (0.7 + rng()), v = sign(rng) * (0.7 + rng());
  const bias = rng() * 1.3 - 0.65;
  const curved = rng() < 0.5, delayed = rng() < 0.5;
  const curve = mode === 'mixed' ? curved : mode === 'depth' || mode === 'both';
  const slow = mode === 'mixed' ? delayed : mode === 'memory' || mode === 'both';
  const weight = initialWeight(u, v, bias, curve, sign(rng) * (0.02 + 0.04 * rng()));
  units.push({ slot, a, b, u, v, bias, out, weight, curve, slow });
  units.sort((x, y) => x.slot - y.slot);
}

export function mutateUnits(g, rng, rate, options) {
  const mode = options.circuitMode ?? 'mixed';
  if (g.extra) {
    for (let i = g.extra.length - 1; i >= 0; i--) {
      const e = g.extra[i];
      if (rng() < UNIT_LOSS * rate) {
        g.extra.splice(i, 1);
        continue;
      }
      if (rng() < 0.22 * rate) e.weight = bounded(e.weight + 0.15 * gauss(rng), 1.5);
      if (rng() < 0.12 * rate) e.u = bounded(e.u + 0.35 * gauss(rng), 3);
      if (rng() < 0.12 * rate) e.v = bounded(e.v + 0.35 * gauss(rng), 3);
      if (rng() < 0.12 * rate) e.bias = bounded(e.bias + 0.2 * gauss(rng), 2);
      if (rng() < 0.04 * rate) e.a = other(rng, e.b);
      if (rng() < 0.04 * rate) e.b = other(rng, e.a);
      if (rng() < 0.04 * rate) e.out = index(rng, N_OUT);
      if (mode === 'mixed') {
        if (rng() < 0.025 * rate) e.slow = !e.slow;
        if (rng() < 0.025 * rate) e.curve = !e.curve;
      }
    }
    if (!g.extra.length) g.extra = undefined;
  }
  if (rng() < options.circuits * rate) growUnit(g, rng, mode, options.graft);
}

// Keep the original 1,373-weight DNA block unchanged. Extra units never
// contribute to genetic distance. A structural mutation cannot by itself
// manufacture a species. Validate indices before a shared code can run.
export function encodeUnits(units) {
  return units?.map(e => [e.slot, e.a, e.b, e.u, e.v, e.bias, e.out, e.weight, +e.curve, +e.slow]);
}

export function decodeUnits(rows) {
  if (rows == null) return undefined;
  const fail = () => { throw new Error('Invalid neural circuit'); };
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_UNITS) fail();
  const valid = (n, limit) => Number.isInteger(n) && n >= 0 && n < limit;
  let last = -1;
  return rows.map(row => {
    if (!Array.isArray(row) || row.length !== 10 || !row.every(Number.isFinite)) fail();
    const [slot, a, b, u, v, bias, out, weight, curve, slow] = row;
    if (!valid(slot, MAX_UNITS) || slot <= last || !valid(a, N_HID) || !valid(b, N_HID) || a === b ||
        !valid(out, N_OUT) || !valid(curve, 2) || !valid(slow, 2) ||
        Math.abs(u) > 3 || Math.abs(v) > 3 || Math.abs(bias) > 2 || Math.abs(weight) > 1.5) fail();
    last = slot;
    return { slot, a, b, u, v, bias, out, weight, curve: !!curve, slow: !!slow };
  });
}

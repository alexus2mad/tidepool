// Small, fast, seedable PRNG so every world is reproducible from its seed.
export function mulberry32(seed) {
  let a = seed | 0;
  const r = function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // state access lets a saved world resume with the exact same random stream
  r.getState = () => a;
  r.setState = (s) => {
    a = s | 0;
  };
  return r;
}

// Float32Array <-> base64, for compact save files and shareable DNA codes.
export function f32ToB64(arr) {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function b64ToF32(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

// Weights as 16-bit integers (1/2048 steps, range ±16): half the size of
// float32 in saves and DNA codes; a restored weight differs by < 0.0003.
const Q = 2048;
export function quantToB64(arr) {
  const q = new Int16Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = Math.round(arr[i] * Q);
    q[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
  }
  return f32ToB64(q);
}
export function b64ToQuant(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const q = new Int16Array(bytes.buffer);
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] / Q;
  return out;
}

export function gauss(rng) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

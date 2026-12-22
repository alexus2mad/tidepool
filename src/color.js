// Species colours. A species has a hue; its lightness and strength are set in
// OKLCH, where equal numbers look equal, so no species glares (yellow in HSL)
// or sinks into the water (blue), and any of them sit well side by side.
const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const gam = (u) => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);

// the OKLCH hue (radians) of the pure hue h (degrees)
function okHue(h) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return 0.6 - 0.3 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const r = lin(f(0)), g = lin(f(8)), b = lin(f(4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
}
function toRGB(L, C, H) {
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const cache = new Map();
// [r, g, b] in 0..1 for a species hue, at a perceived lightness and strength
export function tintRGB(hue, L = 0.76, C = 0.13) {
  const h = ((Math.round(hue) % 360) + 360) % 360;
  const key = h * 1e4 + Math.round(L * 100) * 100 + Math.round(C * 200);
  let c = cache.get(key);
  if (c) return c;
  const H = okHue(h);
  // soften until the screen can show it
  let k = C, rgb = toRGB(L, k, H);
  while (k > 0.01 && (Math.min(...rgb) < -0.001 || Math.max(...rgb) > 1.001)) rgb = toRGB(L, (k -= 0.005), H);
  c = rgb.map((u) => gam(Math.max(0, Math.min(1, u))));
  if (cache.size > 6000) cache.clear();
  cache.set(key, c);
  return c;
}
export function tint(hue, L, C, alpha = 1) {
  const [r, g, b] = tintRGB(hue, L, C);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${alpha})`;
}
// text written by the simulation names species in plain hsl(): give it the same colours
export const retint = (html) => html.replace(/hsl\((-?[\d.]+),[\d.]+%,[\d.]+%\)/g, (_, h) => tint(Number(h), 0.8, 0.11));

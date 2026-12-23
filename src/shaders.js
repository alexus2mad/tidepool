// Shaders for the living part of the scene (scene-gl.js). Positions arrive in
// css px on screen; colours are mixed as the screen shows them (gamma space).
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}`;
// what every layer shares: the camera, the light, the sea floor and the caustics
const COMMON = `
uniform vec2 uView;    // css px
uniform vec3 uCam;     // camera x, y, zoom
uniform vec2 uCenter;
uniform vec2 uWorld;
uniform float uTime;
uniform float uLight;  // daylight 0..1
uniform float uDusk;
uniform sampler2D uTer;
uniform sampler2D uCaus;
uniform sampler2D uWake;
vec4 clip(vec2 css) { return vec4(css / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }
vec2 worldOf(vec2 css) { return (css - uCenter) / uCam.z + uCam.xy; }
float depthAt(vec2 wp) { return texture(uTer, wp / uWorld).r * 1.6 - 0.6; }
// sunlight on something at wp: dappled in the shallows, tinted by the hour
vec3 lightAt(vec2 wp) {
  float d = depthAt(wp);
  float near = smoothstep(0.35, 1.1, uCam.z);
  float dap = clamp(texture(uCaus, wp / 210.0).r - 0.8, 0.0, 1.6) * 0.7 * pow(max(0.0, 1.0 - d * 1.4), 2.0) * uLight * near;
  vec3 tint = mix(vec3(0.52, 0.64, 0.92), vec3(1.0), uLight);
  tint = mix(tint, vec3(1.08, 0.9, 0.78), uDusk * 0.35);
  return tint * (0.94 + 0.5 * dap) * mix(1.0, 0.86, smoothstep(0.3, 0.9, d));
}`;

export const QUAD_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Caustics, the way they come about: a sheet of light passes the wavy surface,
// each ray is bent by the slope where it enters, and the floor is bright where
// rays crowd together. The sheet is a mesh; a triangle that lands squeezed is
// brighter by as much as it shrank, and folded parts add up. The waves tile, and
// each runs at the speed of real water waves of its length.
const WAVES = `
uniform float uTime;
const vec3 W[11] = vec3[11](
  vec3(2, 1, 0.3), vec3(-2, 3, 1.9), vec3(4, -1, 4.1), vec3(-3, -3, 2.6), vec3(1, 4, 5.2), vec3(5, 2, 0.9),
  vec3(-4, 4, 3.3), vec3(5, -4, 1.2), vec3(-1, -6, 4.7), vec3(4, 6, 2.2), vec3(-7, 1, 5.8));
vec2 slopeAt(vec2 uv) {
  vec2 p = uv * 6.2831853, g = vec2(0.0);
  for (int i = 0; i < 11; i++) {
    vec2 k = W[i].xy;
    float k1 = length(k);
    g += 0.33 / (k1 * k1) * k * cos(dot(k, p) + W[i].z - uTime * 0.42 * sqrt(k1));
  }
  return g;
}`;
// gb: the slope of the surface (r is left for the light)
export const SLOPE_FS = HEAD + WAVES + `
in vec2 vUv;
out vec4 o;
void main() { o = vec4(0.0, slopeAt(vUv) * 0.35 + 0.5, 1.0); }`;
// r: how much light lands here; 1 is the average
export const RAYS_N = 128;
export const RAYS_VS = HEAD + WAVES + `
out vec2 vFrom;
const vec2 Q[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(0, 1), vec2(1, 0), vec2(1, 1));
void main() {
  int c = gl_VertexID / 6;
  // the sheet reaches past the tile, so that light bent in from outside is there
  vec2 uv = (vec2(c % ${RAYS_N}, c / ${RAYS_N}) + Q[gl_VertexID % 6]) / ${RAYS_N}.0 * 1.28 - 0.14;
  vFrom = uv;
  gl_Position = vec4((uv + slopeAt(uv) * 0.95 / 6.2831853) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const RAYS_FS = HEAD + `
in vec2 vFrom;
uniform float uPx;
out vec4 o;
void main() {
  vec2 a = dFdx(vFrom), b = dFdy(vFrom);
  o = vec4(min(abs(a.x * b.y - a.y * b.x) * uPx * uPx, 6.0), 0.0, 0.0, 0.0);
}`;

// ---------------------------------------------------------------- creatures
// One mesh for every kind: a body, a tail fin, two pairs of side fins. Each
// vertex carries (part, u along, v across, side). The midline is a smooth curve
// through seven joints with a swimming wave travelling down it.
export const FISH_VS = HEAD + COMMON + `
in vec4 aMesh;
in vec4 aS0, aS1, aS2, aS3; // joints 0..6 (css px), then body radius (px), beat phase
in vec4 aForm;   // effort, diet, tail shape, fin size
in vec4 aLook;   // plumpness, pattern, bands, seed
in vec4 aBase;   // colour, opacity
in vec4 aMark;   // colour of the markings, glow
in vec4 aState;  // poison, armour, sickness, energy
in vec4 aMore;   // puffed, eyes, parasites, slow clock
in vec4 aHunt;   // jaws open, bent to strike, share swallowed, where its meal is
in vec4 aWear;   // size of that meal, bite marks, limp, of the dead: share left (of the living: 2 + a seed)
uniform float uShadow;
out vec4 vP;     // part, u, v, side
out vec2 vOff;   // px across the body from its midline, half-width there
out vec2 vN;     // across the body, on screen
out vec2 vWp;
flat out vec4 fForm, fLook, fBase, fMark, fState, fMore, fHunt, fWear;
flat out vec2 fSize; // radius, length (px)
vec2 J[7];
bool eel;
float L, wavK, wavA;
vec2 curve(float s) {
  float t = clamp(s, 0.0, 1.0) * 6.0;
  int i = int(min(floor(t), 5.0));
  float f = t - float(i);
  vec2 a = J[max(i - 1, 0)], b = J[i], c = J[i + 1], d = J[min(i + 2, 6)];
  vec2 m0 = i == 0 ? c - b : (c - a) * 0.5, m1 = i == 5 ? c - b : (d - b) * 0.5;
  float f2 = f * f, f3 = f2 * f;
  vec2 p = (2.0 * f3 - 3.0 * f2 + 1.0) * b + (f3 - 2.0 * f2 + f) * m0 + (3.0 * f2 - 2.0 * f3) * c + (f3 - f2) * m1;
  if (s > 1.0) p += normalize(J[6] - J[5] + 1e-5) * (s - 1.0) * L;
  if (s < 0.0) p += normalize(J[0] - J[1] + 1e-5) * (-s) * L;
  return p;
}
vec2 mid(float s) {
  // sideways amplitude measured on real fish: least behind the head, growing to the tail
  float A = eel ? 0.03 + 0.085 * s : 0.02 - 0.0825 * s + 0.1625 * s * s;
  vec2 t = normalize(curve(s + 0.05) - curve(s - 0.05) + 1e-5);
  // coiled to strike, the body is drawn into an S
  float S = aHunt.y * 0.13 * sin(6.2831853 * (s * 0.95 - 0.06)) * (aLook.w > 0.5 ? 1.0 : -1.0);
  return curve(s) + vec2(-t.y, t.x) * L * (A * wavA * sin(aS3.w - s * wavK) + S);
}
float slim(float s, float diet, float W0) {
  float peak = mix(0.32, 0.27, diet);
  float x = clamp(s, 0.0, 1.0);
  if (x < peak) { float q = x / peak; return W0 * pow(max(0.0, 1.0 - (1.0 - q) * (1.0 - q)), mix(0.5, 0.72, diet)); }
  float q = (x - peak) / (1.0 - peak);
  return W0 * mix(1.0, eel ? 0.3 : 0.17, q * q * (1.9 - 0.9 * q));
}
// open jaws spread, and a meal bulges on its way down
float halfWidth(float s, float diet, float W0) {
  float b = (s - aHunt.w) / 0.1;
  return slim(s, diet, W0) * (1.0 + 0.6 * aWear.x * exp(-b * b)) + aHunt.x * W0 * 0.46 * (1.0 - smoothstep(0.0, 0.2, s));
}
void main() {
  J[0] = aS0.xy; J[1] = aS0.zw; J[2] = aS1.xy; J[3] = aS1.zw; J[4] = aS2.xy; J[5] = aS2.zw; J[6] = aS3.xy;
  float r = aS3.z, diet = aForm.y, effort = aForm.x;
  eel = aForm.z > 2.5;
  L = 0.001;
  for (int i = 0; i < 6; i++) L += distance(J[i], J[i + 1]);
  wavK = 6.2831853 / (eel ? 0.72 : 1.05);
  wavA = (eel ? 0.45 + 0.75 * effort : 0.28 + 1.0 * effort) * (1.0 - 0.94 * aWear.z);
  float puff = aMore.x;
  float W0 = r * mix(0.56, 0.42, diet) * aLook.x * mix(1.0, 1.55, puff) * (eel ? 0.62 : 1.0);
  float part = aMesh.x, u = aMesh.y, v = aMesh.z, side = aMesh.w;
  vec2 pos, nrm;
  float w = 1.0, off = 0.0;
  if (part < 0.5) {
    float s = mix(-0.03, 1.0, u);
    vec2 t = normalize(mid(s + 0.02) - mid(s - 0.02) + 1e-5);
    nrm = vec2(-t.y, t.x);
    w = halfWidth(s, diet, W0);
    off = v * (w + 1.2);
    pos = mid(s) + nrm * off;
    u = s;
  } else if (part < 1.5) {
    // the tail trails the body's wave a little longer than the body does
    float T = eel ? 0.22 : mix(0.30, 0.36, diet) * aForm.w;
    float s = 0.94 + u * T;
    vec2 t = normalize(mid(s + 0.03) - mid(s - 0.03) + 1e-5);
    nrm = vec2(-t.y, t.x);
    float span = (aForm.z < 0.5 ? 0.62 : aForm.z < 1.5 ? 0.55 : aForm.z < 2.5 ? 0.78 : 0.2) * aForm.w * r;
    span *= 0.86 + 0.14 * cos(aS3.w - 6.6);
    w = mix(halfWidth(0.94, diet, W0) * 0.8, span, pow(u, aForm.z > 1.5 && !eel ? 0.62 : 0.95));
    off = v * w;
    pos = mid(s) + nrm * off;
  } else {
    // side fins: spread wide when gliding, folded back when swimming hard
    bool front = part < 2.5;
    float s = front ? 0.27 : 0.58;
    vec2 t = normalize(mid(s - 0.03) - mid(s + 0.03) + 1e-5); // forward
    nrm = vec2(-t.y, t.x);
    float len = r * aForm.w * (front ? 0.98 : 0.5) * (eel ? 0.5 : 1.0) * mix(1.0, 0.82, diet);
    float scull = sin(aMore.w * 2.1 + aLook.w * 6.28 + side * 0.5) * 0.16 * (1.0 - effort);
    float open = mix(1.12, 0.42, clamp(effort * 1.25, 0.0, 1.0)) + scull;
    float a = open + v * (front ? 0.44 : 0.34) * mix(1.0, 0.72, effort);
    vec2 dir = -t * cos(a) + nrm * side * sin(a);
    // tips lag behind, so the fin curls
    dir = normalize(dir - t * u * u * 0.35);
    pos = mid(s) + nrm * side * halfWidth(s, diet, W0) * 0.78 + dir * u * len;
    w = len;
    off = 0.0;
  }
  if (uShadow > 0.5) pos += vec2(0.42, 0.62) * r + vec2(1.0, 1.6) * min(uCam.z, 3.0);
  vP = vec4(part, u, v, side);
  vOff = vec2(off, w);
  vN = nrm;
  vWp = worldOf(pos);
  fForm = aForm; fLook = aLook; fBase = aBase; fMark = aMark; fState = aState; fMore = aMore; fHunt = aHunt; fWear = aWear;
  fSize = vec2(r, L);
  gl_Position = clip(pos);
}`;

// ---------------------------------------------------------------- the gifted
// Species with a gift are drawn as the animals that have it (bodies.js FORMS):
// the same joints and the same skin, but their own outlines, limbs and ways of
// moving. They have a program and a mesh of their own, so ordinary fish cost
// what they always did.
export const ANIMAL_VS = HEAD + COMMON + `
in vec4 aMesh;
in vec4 aS0, aS1, aS2, aS3, aForm, aLook, aBase, aMark, aState, aMore, aHunt, aWear; // as for fish
in vec4 aGift; // form, how far it is withdrawn or in the air, variant, heading
uniform float uShadow;
out vec4 vP;     // part, u, v, side
out vec2 vOff, vN, vWp, vEx; // vEx: share of the half-width that is body (the rest is thin fringe), spare
flat out vec4 fForm, fLook, fBase, fMark, fState, fMore, fHunt, fWear, fGift;
flat out vec2 fSize;
vec2 J[7];
float L, R, ph, eff, act, var, live;
int F;
vec2 curve(float s) {
  float t = clamp(s, 0.0, 1.0) * 6.0;
  int i = int(min(floor(t), 5.0));
  float f = t - float(i);
  vec2 a = J[max(i - 1, 0)], b = J[i], c = J[i + 1], d = J[min(i + 2, 6)];
  vec2 m0 = i == 0 ? c - b : (c - a) * 0.5, m1 = i == 5 ? c - b : (d - b) * 0.5;
  float f2 = f * f, f3 = f2 * f;
  vec2 p = (2.0 * f3 - 3.0 * f2 + 1.0) * b + (f3 - 2.0 * f2 + f) * m0 + (3.0 * f2 - 2.0 * f3) * c + (f3 - f2) * m1;
  if (s > 1.0) p += normalize(J[6] - J[5] + 1e-5) * (s - 1.0) * L;
  if (s < 0.0) p += normalize(J[0] - J[1] + 1e-5) * (-s) * L;
  return p;
}
float ell(float s, float c, float h) { float q = (s - c) / h; return sqrt(max(0.0, 1.0 - q * q)); }
// how far the body swings to the side, in body lengths
float swing(float s) {
  float k = 6.2831853 / 1.05, A = 0.0, go = 0.28 + eff;
  if (F == 1) { A = (0.02 + 0.055 * s) * (0.5 + 0.7 * eff); k = 8.0; }        // the electric eel keeps rather straight; its long fin does the work
  else if (F == 2) A = 0.10 * smoothstep(0.55, 1.05, s) * go * (1.0 - 0.8 * var);
  else if (F == 5) A = (0.01 + 0.10 * s * s) * go;
  else if (F == 7) A = 0.03 * s * go;
  else if (F == 8) A = (0.01 + 0.07 * s * s) * go;
  else if (F == 10 || F == 14) { A = (0.025 + 0.10 * s) * (0.5 + 0.7 * eff); k = 8.7; }
  else if (F == 11) { A = (0.025 + 0.045 * s) * (0.6 + 0.6 * eff); k = 14.0; }
  else if (F == 16) A = 0.075 * smoothstep(0.62, 1.05, s) * go;                 // stiff as a tuna: only the tail beats
  else if (F == 17) A = (0.02 - 0.0825 * s + 0.1625 * s * s) * go * (1.0 - 0.7 * act);
  float bend = aHunt.y * 0.10 * sin(6.2831853 * (s * 0.95 - 0.06)) * (aLook.w > 0.5 ? 1.0 : -1.0);
  if (F == 3 || F == 4 || F == 12 || F == 15 || F == 2) bend *= 0.2;
  return A * live * sin(ph - s * k) + bend;
}
vec2 mid(float s) {
  vec2 t = normalize(curve(s + 0.05) - curve(s - 0.05) + 1e-5);
  return curve(s) + vec2(-t.y, t.x) * L * swing(s);
}
float pulse() { return 0.5 + 0.5 * sin(F == 12 ? aMore.w * 1.9 + aLook.w * 6.28 : ph); }
// half-width of the outline in body radii, and in core the share of it that is solid
float outline(float s, out float core) {
  core = 1.0;
  float x = clamp(s, 0.0, 1.0), W = 0.3;
  if (F == 1) {
    W = 0.36 * pow(min(1.0, (s + 0.034) / 0.09), 0.55) * (1.0 - 0.72 * x * x) * pow(min(1.0, (1.003 - x) / 0.05), 0.5);
    float fin = 0.15 * smoothstep(0.2, 0.32, x) * pow(min(1.0, (1.0 - x) / 0.12), 0.5);
    core = W / (W + fin); W += fin;
  } else if (F == 2) {
    float tail = 0.25 * (1.0 - 0.62 * x) * (1.0 - 0.72 * var);
    float disc = var < 0.5 ? 1.16 * ell(s, 0.30, 0.33) : 1.5 * (s < 0.36 ? pow(max(0.0, (s + 0.03) / 0.39), 0.95) : pow(max(0.0, 1.0 - (s - 0.36) / 0.27), 0.7));
    // a wave runs back along the edge of the disc
    disc *= 1.0 + (0.02 + 0.05 * var) * sin(ph * 0.8 - s * 14.0) * smoothstep(0.1, 0.3, s);
    W = max(disc, tail * step(0.1, s));
    core = 1.0 - 0.10 * smoothstep(0.3, 0.8, disc);
  } else if (F == 3) {
    float squeeze = 1.0 - 0.14 * eff * pulse();
    W = max(0.66 * ell(s, 0.215, 0.245) * squeeze, max(0.27 * step(0.2, s), 0.43 * ell(s, 0.52, 0.12)));
  } else if (F == 4) {
    float squeeze = 1.0 - 0.12 * eff * pulse();
    if (var < 0.5) W = max((s < 0.34 ? 0.42 * pow(max(0.0, (s + 0.03) / 0.37), 0.72) : 0.42 * (1.0 - smoothstep(0.55, 0.57, s))) * squeeze, 0.31 * ell(s, 0.62, 0.12) + 0.05 * step(0.3, s));
    else {
      W = max(0.62 * ell(s, 0.27, 0.31) * squeeze, 0.34 * step(0.3, s) * (1.0 - 0.3 * smoothstep(0.62, 0.7, s)));
      float fin = 0.17 * smoothstep(-0.02, 0.1, s) * (1.0 - smoothstep(0.46, 0.55, s)) * (1.0 + 0.3 * sin(ph * 1.4 - s * 26.0));
      core = W / (W + fin); W += fin;
    }
  } else if (F == 5) W = 1.0 * pow(min(1.0, (s + 0.03) / 0.26), 0.36) * mix(1.0, 0.17, smoothstep(0.26, 0.93, x));
  else if (F == 6) W = 0.13 * pow(min(1.0, (s + 0.03) / 0.05), 0.5) + 0.40 * smoothstep(0.075, 0.24, x) - 0.45 * smoothstep(0.38, 1.0, x);
  else if (F == 7) {
    W = 1.02 * pow(max(0.0, sin(3.1416 * pow(clamp((s + 0.03) / 1.03, 0.0, 1.0), 0.86))), 0.72);
    float in_ = max(0.16, W - 0.25);
    W = max(W, 0.17);
    core = min(1.0, in_ / max(W, 0.01));
    W *= 1.0 + 0.03 * sin(ph - s * 17.0);
  } else if (F == 8) W = 0.5 * pow(min(1.0, (s + 0.03) / 0.27), 0.6) * mix(1.0, 0.24, smoothstep(0.3, 1.0, x));
  else if (F == 9 || F == 13) {
    float m = F == 13 ? 1.0 : 0.0;
    W = mix(0.40, 0.37, m) * pow(min(1.0, (s + 0.03) / 0.15), 0.6) * mix(1.0, mix(0.5, 0.95, m), smoothstep(0.4, 1.0, x));
    if (x > 0.40) W *= 0.90 + 0.12 * pow(abs(sin((x - 0.40) * 3.1416 * mix(9.0, 12.0, m))), 0.5);
  } else if (F == 10) {
    float open = aHunt.x;
    W = max((0.66 + 0.4 * open) * ell(s, 0.115, 0.15) * (0.75 + 0.25 * smoothstep(0.0, 0.1, s)), 0.22 * (1.0 - 0.9 * pow(x, 0.7)) + 0.012);
  } else if (F == 11) {
    W = 0.30 * pow(min(1.0, (s + 0.034) / 0.1), 0.5) * (1.0 - 0.75 * smoothstep(0.45, 1.0, x)) * (0.92 + 0.1 * abs(sin(x * 88.0)));
    float feet = 0.2 * smoothstep(0.05, 0.14, x) * (1.0 - 0.6 * smoothstep(0.6, 1.0, x));
    core = W / (W + feet); W += feet;
  } else if (F == 12) {
    float c = pulse(), q = clamp((s + 0.03) / 0.45, 0.0, 1.0);
    W = 1.02 * sqrt(max(0.0, 1.0 - (1.0 - q) * (1.0 - q))) * mix(1.08, 0.80, c * smoothstep(0.2, 1.0, q));
    core = 1.0;
  } else if (F == 14) W = 0.27 * pow(min(1.0, (s + 0.03) / 0.05), 0.5) * (1.0 - 0.35 * x * x);
  else if (F == 15) {
    float shell = 1.02 * ell(s, 0.55, 0.41) * (1.0 + 0.10 * (0.55 - s));
    shell *= 1.0 - 0.22 * smoothstep(0.7, 0.96, s);
    W = max(shell, 0.27 * ell(s, mix(0.085, 0.24, act), 0.115));
    W = max(W, 0.05 * step(0.5, s));
  } else if (F == 16) {
    float bill = 0.035 + 0.10 * smoothstep(0.0, 0.27, x);
    W = max(bill, 0.58 * pow(max(0.0, smoothstep(0.20, 0.48, x)), 0.7)) * mix(1.0, 0.13, smoothstep(0.45, 0.97, x));
  } else W = 0.42 * pow(min(1.0, (s + 0.03) / 0.3), 0.62) * mix(1.0, 0.2, smoothstep(0.33, 1.0, x)); // 17
  return W;
}
float bodyEnd() { return F == 3 ? 0.635 : F == 4 ? (var < 0.5 ? 0.735 : 0.72) : F == 12 ? 0.42 : 1.0; }
float halfWidth(float s, out float core) {
  float b = (s - aHunt.w) / 0.1, W = outline(s, core) * R * aLook.x * mix(1.0, 1.3, aMore.x);
  float jaws = F == 3 || F == 4 || F == 12 || F == 6 || F == 16 || F == 10 || F == 9 || F == 13 || F == 15 ? 0.0 : aHunt.x;
  return W * (1.0 + 0.35 * aWear.x * exp(-b * b)) + jaws * R * 0.18 * (1.0 - smoothstep(0.0, 0.2, s));
}
vec2 turned(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(d.x * c - d.y * s, d.x * s + d.y * c); }
void main() {
  J[0] = aS0.xy; J[1] = aS0.zw; J[2] = aS1.xy; J[3] = aS1.zw; J[4] = aS2.xy; J[5] = aS2.zw; J[6] = aS3.xy;
  F = int(aGift.x + 0.5); act = aGift.y; var = aGift.z;
  R = aS3.z; ph = aS3.w; eff = clamp(aForm.x, 0.0, 1.2); live = 1.0 - 0.94 * aWear.z;
  float time = aMore.w * live, seed = aLook.w * 6.28;
  L = 0.001;
  for (int i = 0; i < 6; i++) L += distance(J[i], J[i + 1]);
  vec2 trail = normalize(J[6] - J[3] + 1e-5);
  if (F == 3 || F == 4 || F == 12 || F == 15 || F == 9 || F == 13 || F == 6 || F == 16 || F == 7 || F == 2 || F == 5) {
    // shells, bells and stiff backs do not bend with a turn (or only a little)
    float stiff = F == 6 || F == 9 || F == 13 || F == 7 || F == 2 || F == 5 ? 0.55 : F == 16 ? 0.75 : 1.0;
    vec2 d = normalize(J[3] - J[0] + 1e-5);
    for (int i = 1; i < 7; i++) J[i] = mix(J[i], J[0] + d * L * float(i) / 6.0, stiff);
  }
  float part = aMesh.x, u = aMesh.y, v = aMesh.z, side = aMesh.w;
  vec2 pos, nrm;
  float w = 1.0, off = 0.0, core = 1.0, spare = 0.0;
  bool gone = false;
  if (part < 0.5) {
    float s = mix(-0.03, bodyEnd(), u);
    vec2 t = normalize(mid(s + 0.02) - mid(s - 0.02) + 1e-5);
    nrm = vec2(-t.y, t.x);
    w = halfWidth(s, core);
    off = v * (w + 1.2);
    pos = mid(s) + nrm * off;
    if (F == 12) pos += t * R * 0.09 * smoothstep(0.93, 1.0, u) * (0.5 + 0.5 * cos(v * 28.0)) * (1.0 - 0.5 * v * v);
    u = s;
  } else if (part < 1.5) {
    float T = 0.0, span = 0.0, grow = 0.8;
    if (F == 2) { T = 0.17; span = 0.42; gone = var > 0.5; }
    else if (F == 5) { T = 0.27; span = 0.46; }
    else if (F == 6) { T = 0.15 * (0.74 + 0.26 * live * sin(ph)); span = 0.92 * (0.93 + 0.07 * live * cos(ph)); grow = 0.55; } // flukes lie flat and beat up and down
    else if (F == 7) { T = 0.19; span = 0.44; }
    else if (F == 8) { T = 0.27; span = 0.55; }
    else if (F == 9) { T = 0.20; span = 0.60; grow = 0.6; }
    else if (F == 13) { T = 0.17; span = 0.66; grow = 0.5; }
    else if (F == 14) { T = 0.09; span = 0.27; grow = 0.5; }
    else if (F == 16) { T = 0.13; span = 1.05; grow = 0.55; }
    else if (F == 17) { T = 0.25; span = 0.62; }
    else gone = true;
    float s = 0.955 + u * T, c0;
    vec2 t = normalize(mid(s + 0.03) - mid(s - 0.03) + 1e-5);
    nrm = vec2(-t.y, t.x);
    w = mix(halfWidth(0.955, c0) * 0.85, span * R, pow(u, grow));
    off = v * w;
    pos = mid(s) + nrm * off;
  } else if (part < 3.5) {
    bool front = part < 2.5;
    // where it sits, how long, how far it stands out, how wide its fan is
    float s = 0.27, len = 0.0, open = 1.0, fan = 0.35, in_ = 0.78, curl = 0.35, still = 1.0 - eff;
    float scull = sin(time * 2.1 + seed + side * 0.5) * 0.16 * still;
    if (F == 1 && front) { s = 0.12; len = 0.42; open = 0.95 + scull; fan = 0.5; }
    else if (F == 2 && !front) { s = 0.62; len = var < 0.5 ? 0.55 : 0.42; open = 0.6; fan = 0.55; }
    else if (F == 5) { s = front ? 0.5 : 0.72; len = front ? 0.62 : 0.4; open = (front ? 1.15 : 0.7) + scull * 1.5; fan = 0.6; }
    else if (F == 6 && front) { s = 0.27; len = 0.92; open = 0.78 - 0.2 * eff + 0.06 * sin(ph * 0.5); fan = 0.2; curl = 0.55; }
    else if (F == 8) {
      // the lionfish's great fans, held wide and slowly beating
      s = front ? 0.26 : 0.5; len = front ? 1.75 : 1.0;
      open = (front ? 1.28 : 0.72) - 0.45 * eff + 0.09 * live * sin(time * 1.3 + seed + side); fan = front ? 0.92 : 0.5; curl = 0.15; in_ = 0.6;
    } else if (F == 10 && front) { s = 0.27; len = 0.22; open = 1.0; fan = 0.4; }
    else if (F == 15) {
      // front flippers row like wings, hind ones steer
      float stroke = live * sin(ph * 0.5);
      s = front ? 0.27 : 0.86; len = (front ? 1.75 : 0.72) * (1.0 - 0.75 * act);
      open = front ? 1.2 - 0.38 * stroke + 0.8 * act : 0.62 + 0.18 * live * cos(ph * 0.5); fan = front ? 0.24 : 0.36; curl = front ? 0.7 : 0.2; in_ = 0.8;
      spare = stroke;
    } else if (F == 16 && front) { s = 0.42; len = 1.0; open = 0.62 - 0.25 * eff; fan = 0.15; curl = 0.4; }
    else if (F == 17) {
      // wings when it flies, folded along the body when it swims
      s = front ? 0.26 : 0.62;
      len = front ? mix(1.55, 2.35, act) : mix(0.6, 1.05, act);
      open = front ? mix(0.42 + scull, 1.38, act) : mix(0.4, 1.15, act); fan = front ? mix(0.13, 0.36, act) : mix(0.2, 0.4, act); curl = 0.28; in_ = 0.7;
    } else if (F == 4 && front && var < 0.5) {
      // arrow fins at the tip of the mantle, rippling
      float x = v * 0.5 + 0.5, c0;
      s = mix(0.0, 0.30, x);
      vec2 t = normalize(mid(s - 0.03) - mid(s + 0.03) + 1e-5);
      nrm = vec2(-t.y, t.x);
      float reach = 0.66 * R * (x < 0.55 ? pow(x / 0.55, 0.8) : pow(max(0.0, 1.0 - (x - 0.55) / 0.45), 0.75));
      reach *= 1.0 + 0.13 * live * sin(time * 3.2 - x * 5.0 + side);
      float base = halfWidth(s, c0) * 0.6;
      pos = mid(s) + nrm * side * (base + u * reach) - t * u * u * R * 0.12;
      w = max(reach, 0.01);
      spare = 1.0; // (its edge is where the mesh ends)
    } else gone = true;
    if (spare != 1.0 || F == 15) if (!gone) {
      float c0;
      vec2 t = normalize(mid(s - 0.03) - mid(s + 0.03) + 1e-5); // forward
      nrm = vec2(-t.y, t.x);
      len *= R;
      float a = open + v * fan;
      vec2 dir = -t * cos(a) + nrm * side * sin(a);
      dir = normalize(dir - t * u * u * curl);
      pos = mid(s) + nrm * side * halfWidth(s, c0) * c0 * in_ + dir * u * len;
      if (F == 15 || F == 6 || F == 16) pos += t * (1.0 - u) * v * R * (F == 15 ? 0.16 : 0.12); // a broad root
      w = len;
    }
  } else {
    // limbs: arms, tentacles, feelers, legs, claws, spines
    float k = side, s = 0.0, at = 0.0, a = 0.0, len = 0.0, hw = 0.05, bend = 0.0, wob = 0.0, wk = 4.5, ws = 1.1, lag = 0.0;
    vec2 root; bool fwd = false, placed = false;
    bool top = part > 4.5;
    float sd = mod(k, 2.0) < 0.5 ? 1.0 : -1.0, j = 0.0;
    if (F == 3 && !top && k < 7.5) {
      // eight arms: trailing together when it jets, spread and curling when it creeps
      j = (k - 3.5) / 3.5;
      float shut = smoothstep(0.1, 0.75, eff);
      s = 0.6; at = j * 0.33;
      a = j * mix(1.75, 0.22, shut) * (1.0 + 0.10 * (0.5 - pulse()));
      bend = -j * mix(0.2, 0.15, shut) + sin(k * 2.4 + seed) * 0.8 * (1.0 - shut);
      wob = mix(0.95, 0.22, shut); len = mix(1.95, 2.35, shut) * (0.92 + 0.12 * sin(k * 5.1 + seed));
      hw = 0.175 * pow(1.0 - u, 0.8) + 0.02; lag = 1.0;
    } else if (F == 4 && !top) {
      if (k < 7.5) { j = (k - 3.5) / 3.5; s = 0.70; at = j * 0.22; a = j * mix(0.30, 0.12, eff); bend = -j * 0.25; wob = 0.18; len = (var < 0.5 ? 0.95 : 0.72) * (1.0 - 0.15 * abs(j)); hw = 0.085 * pow(1.0 - u, 0.6) + 0.012; }
      else { s = 0.70; at = sd * 0.1; a = sd * 0.10; wob = 0.35; len = var < 0.5 ? 1.95 : 0.9; hw = 0.032 + 0.055 * smoothstep(0.72, 0.84, u) * (1.0 - smoothstep(0.9, 1.0, u)); }
      lag = 1.0;
    } else if (F == 5 && top && k < 0.5) {
      // the angler's rod and its lure (scene-gl.js lights the same spot)
      float sway = sin(aMore.w * 1.3 + seed) * 0.35;
      vec2 e = J[0] + vec2(cos(aGift.w + sway * 0.5), sin(aGift.w + sway * 0.5)) * R * 0.95, o = mid(0.2);
      vec2 d = e - o; nrm = normalize(vec2(-d.y, d.x) + 1e-5);
      root = o + d * u + nrm * sin(3.1416 * u) * R * 0.10 * (sway + 0.3);
      hw = 0.028 + 0.10 * smoothstep(0.86, 0.95, u) * sqrt(max(0.0, 1.0 - pow((u - 0.95) / 0.06, 2.0) * step(0.95, u)));
      placed = true;
    } else if (F == 8 && top && k < 5.5) { s = 0.20 + 0.075 * k; a = sd * (0.28 + 0.03 * k) + 0.05 * sin(time * 1.1 + k); len = 0.66 - 0.05 * k; hw = 0.035 * (1.0 - 0.7 * u) + 0.006; }
    else if ((F == 9 || F == 13) && !top) {
      float man = F == 13 ? 1.0 : 0.0;
      if (k < 1.5) { s = 0.02; at = sd * 0.12; fwd = true; a = sd * 0.35; bend = sd * mix(1.9, 1.3, man); wob = 0.22; ws = 1.6; len = mix(2.7, 1.6, man); hw = 0.026 * (1.0 - 0.6 * u); }
      else if (k < 3.5) {
        bool big = (k < 2.5) == (aLook.w > 0.5);
        fwd = true; sd = k < 2.5 ? 1.0 : -1.0;
        if (man > 0.5) {
          // raptorial clubs, folded under the head until they fly out
          float hit = clamp(aHunt.x * 1.6 + aHunt.y * 0.4, 0.0, 1.0);
          s = 0.13; at = sd * 0.26; a = sd * mix(0.95, 0.12, hit); bend = -sd * mix(2.3, 0.15, hit); len = mix(1.0, 1.35, hit);
          hw = 0.085 + 0.095 * ell(u, 0.86, 0.15);
        } else {
          s = 0.16; at = sd * 0.26; a = sd * (big ? 0.42 : 0.62) + 0.05 * sin(time * 0.9 + k); bend = -sd * (big ? 0.45 : 0.8);
          len = big ? 1.65 : 0.95;
          hw = big ? max(0.08, 0.33 * pow(ell(u, 0.70, 0.31), 0.8)) * step(u, 0.995) : max(0.05, 0.11 * ell(u, 0.76, 0.25));
        }
      } else {
        float i = floor((k - 4.0) * 0.5), beat = sin(ph + i * 1.3 + sd * 0.8) * 0.32 * live * smoothstep(0.02, 0.2, eff);
        s = 0.22 + 0.10 * i; at = sd * 0.28; a = sd * (1.35 - 0.22 * i + beat); bend = -sd * 0.9; len = 0.72; hw = 0.042 * (1.0 - 0.6 * u);
      }
    } else if (F == 11 && k < 3.5 && !top) { s = 0.02; at = (k - 1.5) * 0.1; fwd = true; a = (k - 1.5) * 0.5; wob = 0.3; ws = 2.0; len = 0.42; hw = 0.035 * (1.0 - 0.6 * u); }
    else if (F == 12 && !top) {
      float c = pulse();
      if (k < 5.5) { j = (k - 2.5) / 2.5; s = 0.385; at = j * mix(0.96, 0.74, c); a = j * mix(0.05, 0.22, c); wob = 0.42; wk = 7.0; ws = 1.3; len = 2.9 + 0.5 * sin(k * 3.3 + seed); hw = 0.024; }
      else { j = (k - 7.5) / 1.5; s = 0.30; at = j * 0.27; a = j * 0.10; wob = 0.36; wk = 5.0; len = 1.75 + 0.25 * sin(k * 2.0); hw = (0.13 + 0.035 * sin(u * 34.0 + k)) * (1.0 - 0.8 * u); }
      lag = 1.2;
    } else if (F == 14 && k < 5.5 && !top) { j = (k - 2.5) / 2.5; s = -0.015; at = j * 0.17; fwd = true; a = j * 0.8; len = 0.27; wob = 0.25; ws = 1.7; hw = 0.032 * (1.0 - 0.5 * u); }
    else gone = true;
    if (!gone && !placed) {
      vec2 t = normalize(mid(s + 0.03) - mid(s - 0.03) + 1e-5), n0 = vec2(-t.y, t.x), d0 = fwd ? -t : t;
      float ca = fwd ? -1.0 : 1.0;
      // (what trails keeps to where the animal has come from)
      float slack = lag * clamp(asin(clamp(t.x * trail.y - t.y * trail.x, -1.0, 1.0)) * 2.0, -1.3, 1.3);
      root = mid(s) + n0 * at * R * (F == 9 || F == 13 || F == 14 || F == 11 || F == 4 ? aLook.x : 1.0);
      vec2 d = d0;
      for (int i = 0; i < 7; i++) {
        float q = (float(i) + 0.5) / 7.0 * u;
        d = turned(d0, ca * (a + bend * q) + slack * q + wob * live * q * sin(q * wk - aMore.w * ws + k * 1.7 + seed));
        root += d * len * R * u / 7.0;
      }
      nrm = vec2(-d.y, d.x);
    }
    if (!gone) {
      w = max(hw * R, 0.001);
      off = v * (w + 0.9);
      pos = root + nrm * off;
      spare = len * R;
    }
  }
  if (gone) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); pos = J[0]; nrm = vec2(0.0, 1.0); }
  if (uShadow > 0.5) pos += (vec2(0.42, 0.62) * R + vec2(1.0, 1.6) * min(uCam.z, 3.0)) * (F == 17 ? 1.0 + 3.2 * act : 1.0);
  vP = vec4(part, u, v, side);
  vOff = vec2(off, w);
  vN = nrm;
  vWp = worldOf(pos);
  vEx = vec2(core, spare);
  fForm = aForm; fLook = aLook; fBase = aBase; fMark = aMark; fState = aState; fMore = aMore; fHunt = aHunt; fWear = aWear; fGift = aGift;
  fSize = vec2(R, L);
  if (!gone) gl_Position = clip(pos);
}`;

// The skin. With ANIMALS defined it also knows the gifted ones.
const SKIN = COMMON + NOISE + `
in vec4 vP;
in vec2 vOff;
in vec2 vN;
in vec2 vWp;
flat in vec4 fForm, fLook, fBase, fMark, fState, fMore, fHunt, fWear;
flat in vec2 fSize;
#ifdef ANIMALS
in vec2 vEx;
flat in vec4 fGift;
#endif
uniform float uShadow;
out vec4 o;
void main() {
  float r = fSize.x, L = fSize.y, u = vP.y, v = vP.z;
#ifdef ANIMALS
  int F = int(fGift.x + 0.5);
  bool other = fGift.z > 0.5;
#endif
  float a = fBase.a;
  vec3 base = fBase.rgb, mark = fMark.rgb;
  float sick = fState.z, poison = fState.x, armour = fState.y;
  vec3 light = lightAt(vWp);
  vec3 col;
  float limp = fWear.z, flesh = 0.0, bone = 0.0;
  // what is already down a hunter's throat
  if (fHunt.z > 0.001) {
    float s = vP.x < 0.5 ? u : vP.x < 1.5 ? 0.94 + u * 0.3 : (vP.x < 2.5 ? 0.27 : 0.58) + u * 0.22;
    a *= clamp((s - fHunt.z) * L + 0.5, 0.0, 1.0);
  }
  // bites taken out of it
  bool dead = fWear.w < 1.5;
  float eaten = dead ? 1.0 - fWear.w : fWear.y;
  if (vP.x < 0.5 && eaten > 0.02 && r > 1.6) {
    float who = dead ? fHunt.w : fWear.w, w = max(vOff.y, 0.01), ragged = (vnoise(vec2(u * L, vOff.x) / r * 3.1 + who * 31.0) - 0.5) * r * 0.22;
    float hole = -1e3;
    for (int i = 0; i < 7; i++) {
      float fi = float(i), h1 = hash(vec2(fi, who * 91.0)), h2 = hash(vec2(fi + 11.0, who * 57.0));
      float grown = smoothstep(0.0, 0.3, eaten * 1.3 - (fi + h2) / 7.0);
      if (grown <= 0.0) continue;
      vec2 at = vec2((u - 0.24 - 0.62 * h1) * L, vOff.x - (h2 > 0.5 ? 1.0 : -1.0) * w * 1.05);
      float deep = r * (dead ? 0.42 : 0.26);
#ifdef ANIMALS
      deep = min(deep, w * (dead ? 1.2 : 0.75)); // (a bite does not cut a slender body in two)
#endif
      hole = max(hole, deep * grown - length(at * vec2(0.8, 1.0)) + ragged * grown);
    }
    if (dead) {
      // toward the end only the head, the backbone and the ribs are left
      float bare = smoothstep(0.35, 0.95, eaten) * smoothstep(0.17, 0.25, u);
      hole = max(hole, abs(vOff.x) - w * (1.08 - 1.08 * bare) + ragged * bare * 0.8 - (1.0 - step(0.01, bare)) * 1e3);
      float rib = smoothstep(0.42, 0.3, abs(fract(u * 15.0 - abs(vOff.x) / w * 0.35) - 0.5) * 2.0) * step(abs(vOff.x), w * 0.62) * step(u, 0.72);
      bone = max(rib * 0.85, 1.0 - smoothstep(0.05 * r, 0.05 * r + 1.0, abs(vOff.x) - 0.3)) * step(0.17, u);
      bone *= clamp(hole + 0.5, 0.0, 1.0);
#ifdef ANIMALS
      if (F == 3 || F == 4 || F == 9 || F == 11 || F == 12 || F == 13 || F == 14) { bone = 0.0; a *= smoothstep(0.0, 0.3, fWear.w); } // (no bones to leave)
#endif
    }
    flesh = smoothstep(-r * 0.17 - 0.6, -0.2, hole);
    a *= max(clamp(0.5 - hole, 0.0, 1.0), bone);
  }
  if (a < 0.004) discard;
#ifdef ANIMALS
  if (vP.x > 3.5) {
    // limbs
    float w = vOff.y, q = clamp(vOff.x / max(w, 0.01), -1.0, 1.0);
    a *= clamp(w - abs(vOff.x) + 0.5, 0.0, 1.0) * clamp(w * 1.5, 0.0, 1.0) * clamp((1.0 - u) * vEx.y + 0.5, 0.0, 1.0);
    if (a < 0.004) discard;
    if (uShadow > 0.5) { o = vec4(0.0, 0.02, 0.05, 1.0) * a * uShadow * 0.16; return; }
    float close = smoothstep(3.0, 7.0, r), nz = sqrt(max(0.0, 1.0 - q * q * 0.94));
    col = mix(base, mark, 0.15);
    if (F == 3) {
      // mottled, with a pale row of suckers showing along one edge
      col = mix(base, mark, 0.55 * smoothstep(0.45, 0.65, vnoise(vec2(u * 9.0, q * 1.5 + vP.w * 7.0))));
      float cup = length(vec2(fract(u * 15.0) - 0.5, (q * (vP.w < 3.5 ? -1.0 : 1.0) - 0.68) * 1.3));
      col = mix(col, mix(base, vec3(1.0, 0.93, 0.86), 0.7), close * 0.85 * smoothstep(0.42, 0.26, cup) * step(u, 0.9));
    } else if (F == 4) { col = mix(col, mark, 0.35 * step(0.5, vnoise(vec2(u * 22.0, q * 2.0 + vP.w)))); a *= 0.93; }
    else if (F == 5) col = mix(base * 0.95, vec3(1.0, 0.93, 0.72), smoothstep(0.84, 0.93, u) * 0.85);
    else if (F == 8) col = mix(vec3(0.97, 0.92, 0.86), mark, smoothstep(0.3, 0.6, sin(u * 24.0)));
    else if (F == 9 || F == 13) {
      if (vP.w < 1.5) col = mark * 1.1;
      else if (vP.w < 3.5) {
        col = mix(base, mark, F == 13 ? smoothstep(0.55, 0.8, u) * 0.9 : 0.45 * smoothstep(0.35, 0.95, u));
        // the gap between the fingers of a claw
        if (F == 9) col *= 1.0 - 0.6 * smoothstep(0.03, 0.0, abs(q * w / r - 0.05 + (u - 0.7) * 0.12) - 0.012) * smoothstep(0.62, 0.68, u);
        col *= 1.0 - 0.25 * close * smoothstep(0.05, 0.0, abs(u - (F == 9 ? 0.38 : 0.5)));
      } else col = mix(base, mark, 0.5 + 0.4 * sin(u * 16.0));
    } else if (F == 12) { col = mix(base, vec3(1.0), 0.35); a *= vP.w < 5.5 ? 0.62 : 0.55 * (1.0 - 0.6 * u); }
    else if (F == 11 || F == 14) col = mix(base, vec3(1.0, 0.85, 0.8), 0.25);
    vec3 N = normalize(vec3(vN * q, nz + 0.12));
    col *= 0.62 + 0.5 * max(dot(N, normalize(vec3(-0.45, -0.62, 0.72))), 0.0) + 0.08 * nz;
    if (sick > 0.0) col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(1.0, 1.06, 0.86), 0.55 * sick);
    if (limp > 0.0) col = mix(col, mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), vec3(0.62, 0.64, 0.6), 0.35), 0.55 * limp);
    if (dead) a *= smoothstep(0.0, 0.5, fWear.w * 1.4 - 0.2 * fract(vP.w * 0.37));
    col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))) * 0.8, col, 0.5 + 0.5 * smoothstep(0.02, 0.4, fState.w));
    col *= light;
    col += base * fMark.a * (0.05 + 0.2 * (1.0 - uLight));
    o = vec4(col * a, a);
    return;
  }
#endif
  if (vP.x > 0.5) {
    // fins: thin, translucent, with rays
    float edge, T;
    if (vP.x < 1.5) {
      T = L * 0.33 * fForm.w;
      float av = abs(v);
      edge = fForm.z < 0.5 ? 0.52 + 0.46 * pow(av, 1.3) : fForm.z < 1.5 ? 1.0 - 0.32 * av * av : fForm.z < 2.5 ? 0.36 + 0.62 * pow(av, 1.7) : 1.0 - 0.7 * av * av;
      a *= clamp((1.0 - av) * vOff.y + 0.4, 0.0, 1.0);
    } else {
      T = vOff.y;
      edge = 1.0 - 0.3 * v * v - 0.12 * v;
      a *= clamp((1.0 - abs(v)) * u * T * 0.42 + 0.3, 0.0, 1.0);
    }
#ifdef ANIMALS
    if (vP.x > 1.5) {
      float av = abs(v);
      if (F == 4) edge = 1.0; // (the mesh is the shape)
      else if (F == 8) {
        // long rays, free at their tips
        float ray = abs(fract(v * (vP.x < 2.5 ? 5.5 : 3.0) + 0.5) - 0.5) * 2.0;
        edge = (1.0 - 0.16 * v * v) * (1.0 - 0.42 * smoothstep(0.25, 0.85, ray));
      } else if (F == 6 || F == 15 || F == 16) edge = 1.0 - 0.45 * av * av;
      else if (F == 17) edge = 1.0 - 0.25 * v * v - 0.2 * v;
    } else if (F == 9 || F == 13) {
      // the plates of a tail fan
      float plate = abs(fract(v * 2.5 + 0.5) - 0.5) * 2.0;
      edge = (1.0 - 0.3 * v * v) * (1.0 - 0.22 * smoothstep(0.5, 1.0, plate));
    }
#endif
    a *= clamp((edge - u) * T + 0.5, 0.0, 1.0);
    if (a < 0.004) discard;
    float k = u / max(edge, 0.01);
    if (uShadow > 0.5) { o = vec4(0.0, 0.02, 0.05, 1.0) * a * uShadow * 0.11; return; }
    float rays = 0.5 + 0.5 * cos(v * (vP.x < 1.5 ? 25.0 : 17.0));
    rays = mix(0.5, rays, smoothstep(4.0, 10.0, r));
    col = mix(base, mix(base, vec3(1.0), 0.45), k * 0.7);
    col = mix(col, mark, (fLook.y > 0.5 ? 0.35 : 0.12) * smoothstep(0.55, 1.0, k));
    col *= 0.86 + 0.24 * rays;
    a *= mix(0.92, 0.46, k) * (0.88 + 0.2 * rays);
#ifdef ANIMALS
    float solid = 0.0;
    if (F == 8) {
      float band = smoothstep(-0.1, 0.35, sin(k * (vP.x < 1.5 ? 15.0 : 21.0) + v * 1.5));
      col = mix(vec3(0.98, 0.93, 0.87), mark, band * 0.92) * (0.88 + 0.2 * rays);
      a = min(1.0, a * 1.5);
    } else if (F == 6 || F == 15 || F == 16 || (F == 4 && vP.x > 1.5)) {
      // flippers and flukes: thick, no rays
      solid = F == 4 ? 0.8 : 1.0;
      col = mix(base * 0.8, base, 0.5 + 0.5 * v);
      if (F == 15) {
        // scales with pale seams
        vec2 g = vec2(u * 5.0, v * 1.3 + 0.5); g.x += 0.5 * mod(floor(g.y), 2.0);
        vec2 f = abs(fract(g) - 0.5);
        col = mix(mix(base, vec3(0.93, 0.9, 0.7), 0.55), mix(base, mark, 0.75), smoothstep(0.47, 0.36, max(f.x, f.y)));
      } else if (F == 16) col = mix(base, mark, 0.7);
      else if (F == 6) col = mix(base, mark, 0.55);
    } else if (F == 9 || F == 13) {
      solid = 0.9;
      col = mix(base, mark, smoothstep(0.35, 0.8, k)) * (0.9 + 0.15 * cos(v * 15.7));
    } else if (F == 17 && vP.x > 1.5) {
      col = mix(mix(base, mark, 0.4), vec3(0.86, 0.95, 1.0), 0.35 + 0.4 * k) * (0.8 + 0.3 * rays);
      a *= 0.92;
    } else if (F == 5 || F == 2 || F == 7) a = min(1.0, a * 1.25);
    if (solid > 0.0) a = mix(a, fBase.a * clamp((edge - u) * T + 0.5, 0.0, 1.0) * clamp((1.0 - abs(v)) * (vP.x < 1.5 ? vOff.y : u * T * 0.3) + 0.4, 0.0, 1.0), solid);
    if (limp > 0.0) col = mix(col, mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), vec3(0.62, 0.64, 0.6), 0.35), 0.55 * limp);
    if (fHunt.z > 0.001) a *= clamp(((vP.x < 1.5 ? 0.94 + u * 0.3 : (vP.x < 2.5 ? 0.27 : 0.58) + u * 0.22) - fHunt.z) * L + 0.5, 0.0, 1.0);
#endif
    col *= light;
  } else {
    float w = max(vOff.y, 0.01), q = clamp(vOff.x / w, -1.0, 1.0), aq = abs(q);
    a *= clamp(w - abs(vOff.x) + 0.5, 0.0, 1.0) * clamp(w * 1.6, 0.0, 1.0);
    if (a < 0.004) discard;
    if (uShadow > 0.5) { o = vec4(0.0, 0.02, 0.05, 1.0) * a * uShadow * 0.24 * (1.0 - 0.6 * q * q); return; }
#ifdef ANIMALS
    // the thin fringe outside the body proper
    float qf = q, fringe = smoothstep(vEx.x - 0.02, vEx.x + 0.02, abs(q)) * step(vEx.x, 0.985);
    q = clamp(q / vEx.x, -1.0, 1.0);
    aq = abs(q);
    w *= vEx.x;
#endif
    float close = smoothstep(2.5, 6.0, r), fine = smoothstep(8.0, 16.0, r);
    vec2 bp = vec2(u * L / max(r, 0.01), q * w / max(r, 0.01)); // place on the body, in body radii
    float seed = fLook.w * 57.0;
    // countershading: a deeper back, paler flanks, as in real fish
    col = mix(base * vec3(0.72, 0.74, 0.8), mix(base, vec3(0.97, 0.98, 0.95), 0.34), smoothstep(0.12, 0.95, aq));
    // markings
    float m = 0.0, n = vnoise(bp * 2.3 + seed);
    int pat = int(fLook.y + 0.5);
    if (pat == 0) m = 0.22 * smoothstep(0.5, 0.75, n);
    else if (pat == 1) m = smoothstep(0.1, 0.45, sin(u * fLook.z * 6.2832 + (n - 0.5) * 1.6 - aq * 0.9)) * smoothstep(0.12, 0.2, u);
    else if (pat == 2) {
      vec2 g = vec2(bp.x * 2.7, abs(bp.y) * 2.7 + 0.5), id = floor(g);
      vec2 c = fract(g) - 0.5 - (vec2(hash(id + seed), hash(id + seed + 9.0)) - 0.5) * 0.4;
      m = 1.0 - smoothstep(0.2, 0.34, length(c));
      m *= smoothstep(0.14, 0.24, u);
    } else if (pat == 3) m = 1.0 - smoothstep(0.1, 0.24, abs(aq - 0.5 - 0.1 * sin(u * 9.0 + seed)));
    else m = smoothstep(0.48, 0.6, vnoise(bp * vec2(1.1, 0.9) + seed)); // koi-like patches
#ifdef ANIMALS
    float fishy = 0.0, strong = 1.0;
    {
      float fineN = vnoise(bp * 6.5 + seed);
      if (F == 1) { m = 0.0; col = mix(mix(base * 0.72, mark, smoothstep(0.55, 1.0, aq) * smoothstep(0.42, 0.05, u) * 0.75), base, smoothstep(0.2, 0.9, aq) * 0.5) * (0.92 + 0.16 * n); }
      else if (F == 2) {
        // blotches and pale spots; the electric organs show as two kidney shapes beside the head
        m = other ? 0.35 * smoothstep(0.4, 0.7, n) : 0.55 * smoothstep(0.5, 0.62, vnoise(bp * 2.0 + seed));
        vec2 g = bp * 2.6, id = floor(g), c = fract(g) - 0.5 - (vec2(hash(id + seed), hash(id + seed + 9.0)) - 0.5) * 0.5;
        col = mix(col, mix(base, vec3(1.0, 0.96, 0.86), 0.55), smoothstep(0.24, 0.14, length(c)) * step(0.45, hash(id + 3.0)) * close * 0.8);
        if (!other) col *= 1.0 - 0.20 * close * smoothstep(0.13, 0.06, abs(length(vec2((u - 0.27) * L / r * 0.62, abs(bp.y) - 0.62)) - 0.29));
      } else if (F == 3) { m = 0.6 * smoothstep(0.42, 0.62, vnoise(bp * 3.0 + seed)); col *= 0.86 + 0.28 * fineN; }
      else if (F == 4) {
        if (other) m = smoothstep(0.1, 0.5, sin(u * 46.0 + n * 3.0)) * 0.7 * step(u, 0.55); // a cuttlefish's zebra stripes
        else { vec2 g = bp * 5.5, id = floor(g), c = fract(g) - 0.5 - (vec2(hash(id), hash(id + 5.0)) - 0.5) * 0.5; m = 0.8 * smoothstep(0.26, 0.12, length(c)) * (0.4 + 0.6 * hash(id + 2.0)) + 0.35 * smoothstep(0.35, 0.0, aq); }
      } else if (F == 5) { m = 0.7 * smoothstep(0.42, 0.66, vnoise(bp * 3.2 + seed)); col *= 0.8 + 0.4 * smoothstep(0.5, 0.75, fineN); }
      else if (F == 6) {
        // a dark cape, pale flanks
        m = 0.85 * smoothstep(0.72, 0.45, aq + 0.12 * sin(u * 7.0));
        col = mix(col, vec3(0.93, 0.96, 0.98), 0.45 * smoothstep(0.7, 0.95, aq));
        fishy = 0.0;
      } else if (F == 7) { m = 0.75 * smoothstep(0.52, 0.66, vnoise(bp * 2.8 + seed)); col = mix(col, mix(base, vec3(1.0, 0.72, 0.4), 0.7), smoothstep(0.72, 0.8, vnoise(bp * 3.7 + 17.0)) * close); col *= 0.9 + 0.2 * fineN; fishy = 1.0; }
      else if (F == 8) { m = smoothstep(-0.15, 0.25, sin(u * 34.0 + aq * 1.2 + (n - 0.5))) * 0.95; col = mix(col, vec3(0.97, 0.92, 0.86), 0.5); strong = 1.15; }
      else if (F == 9 || F == 13) {
        float seg = u > 0.40 ? abs(sin((u - 0.40) * 3.1416 * (F == 9 ? 9.0 : 12.0))) : 1.0;
        m = F == 9 ? 0.55 * smoothstep(0.75, 0.2, seg) + 0.35 * smoothstep(0.45, 0.7, n) : 0.8 * smoothstep(0.55, 0.15, seg) + 0.7 * smoothstep(0.75, 0.95, aq);
        col *= 0.75 + 0.25 * smoothstep(0.0, 0.3, seg);
        col *= 1.0 - 0.35 * close * smoothstep(0.012, 0.0, abs(u - 0.395 + aq * aq * 0.03));
      } else if (F == 10) { m = 0.0; col = mix(col, mix(base, vec3(0.75, 0.55, 0.6), 0.4), smoothstep(0.26, 0.1, u) * smoothstep(0.3, 0.9, aq) * 0.8); col *= 1.0 - 0.18 * close * smoothstep(0.35, 0.0, abs(sin(aq * 9.0))) * smoothstep(0.24, 0.12, u); }
      else if (F == 11) { float seg = abs(sin(u * 88.0)); m = 0.55 * smoothstep(0.5, 0.0, seg); col += vec3(0.05, 0.16, 0.2) * smoothstep(0.7, 0.1, aq) * (0.5 + 0.5 * sin(u * 30.0 + q * 3.0)) * close; }
      else if (F == 12) {
        // clear jelly: radial canals, a bright rim, four pale lobes inside
        float x = clamp(u / 0.42, 0.0, 1.0);
        m = 0.30 * smoothstep(0.80, 1.0, abs(cos(q * 11.0))) * x + 0.55 * smoothstep(0.35, 0.15, abs(length(vec2((x - 0.52) * 1.5, abs(aq - 0.30) * 2.4)) - 0.32));
        col = mix(base, vec3(1.0), 0.3);
        a *= 0.50 + 0.38 * smoothstep(0.55, 1.0, aq) + 0.25 * smoothstep(0.86, 1.0, x) + 0.2 * m;
      } else if (F == 14) { m = 0.0; col *= 0.94 + 0.12 * n; col = mix(col, vec3(0.98, 0.9, 0.86), 0.5 * smoothstep(0.045, 0.02, length(vec2(fract(u * 26.0) - 0.5, (aq - 0.72) * w / L * 26.0)) * 0.2) * close); }
      else if (F == 15) {
        float head = 1.0 - smoothstep(0.155, 0.17, u);
        if (head < 0.5) {
          // scutes: a row down the middle, a row each side, small ones round the rim
          float y = q, sx = (u - 0.15) / 0.8, line = 1.0;
          if (aq < 0.34) line = min(abs(fract(sx * 5.0) - 0.5) * -2.0 + 1.0, (0.34 - aq) * 4.0);
          else if (aq < 0.8) line = min(1.0 - abs(fract(sx * 4.0 + 0.1 * aq) - 0.5) * 2.0, min(aq - 0.34, 0.8 - aq) * 4.0);
          else line = min(1.0 - abs(fract(sx * 11.0) - 0.5) * 2.0, (aq - 0.8) * 5.0);
          float seam = smoothstep(0.16, 0.04, line);
          float rays = vnoise(vec2(atan(y, fract(sx * 5.0) - 0.5) * 3.0, 2.0) + seed);
          col = mix(mark, base, 0.35 + 0.5 * rays) * (0.9 + 0.25 * line);
          col = mix(col, vec3(0.90, 0.85, 0.62), seam * 0.6 * close);
        } else {
          vec2 f = abs(fract(vec2(u * 30.0, q * 2.0)) - 0.5);
          col = mix(mix(base, vec3(0.93, 0.9, 0.7), 0.5), mix(base, mark, 0.7), smoothstep(0.48, 0.34, max(f.x, f.y)));
        }
        m = 0.0;
      } else if (F == 16) { m = 0.9 * smoothstep(0.85, 0.35, aq); col = mix(col, vec3(0.88, 0.93, 0.97), 0.4 * smoothstep(0.6, 0.95, aq)); fishy = 0.5; }
      else { m = 0.85 * smoothstep(0.75, 0.4, aq); col = mix(col, vec3(0.92, 0.97, 1.0), 0.5 * smoothstep(0.65, 0.95, aq)); fishy = 1.0; }
    }
    col = mix(col, mark, clamp(m * mix(0.45, 0.88, close) * strong, 0.0, 1.0) * (1.0 - 0.5 * sick));
#else
    const float fishy = 1.0;
    col = mix(col, mark, m * mix(0.45, 0.88, close) * (1.0 - 0.5 * sick));
#endif
    // scales
    if (fine * fishy > 0.0 && u > 0.2) {
      vec2 g = vec2(bp.x * 6.2, bp.y * 7.5);
      g.y += mod(floor(g.x), 2.0) * 0.5;
      vec2 f = fract(g) - vec2(0.0, 0.5);
      col *= 1.0 + fine * 0.11 * (smoothstep(0.62, 0.2, length(f)) - 0.55) * smoothstep(0.2, 0.32, u) * (1.0 - aq * 0.6);
    }
    // a rounded body in light from the upper left
    float nz = sqrt(max(0.0, 1.0 - q * q * 0.94));
    vec3 N = normalize(vec3(vN * q, nz + 0.12));
    float dif = dot(N, normalize(vec3(-0.45, -0.62, 0.72)));
    col *= 0.6 + 0.5 * max(dif, 0.0) + 0.08 * nz;
    // the ridge of the back, the gill covers
    col *= 1.0 - 0.16 * close * (1.0 - smoothstep(0.0, 0.16, aq)) * smoothstep(0.2, 0.4, u);
    float gill = abs((u - 0.235 + aq * aq * 0.045) * L);
    col *= 1.0 - 0.3 * fishy * close * (1.0 - smoothstep(0.0, max(0.9, r * 0.07), gill)) * smoothstep(0.3, 0.6, aq);
    if (armour > 0.1) {
      float pl = abs(fract(u * 8.0 - aq * aq * 0.35) - 0.5) * 2.0;
      col = mix(col, mix(col, vec3(0.62, 0.66, 0.68), 0.5) * (0.72 + 0.42 * pl), armour * step(0.18, u) * close);
    }
    if (poison > 0.1) col = mix(col, mix(vec3(1.0, 0.78, 0.25), mark, 0.25) * 1.05, poison * 0.75 * smoothstep(0.66, 0.92, aq) * (0.5 + 0.5 * step(0.5, fract(u * 9.0))));
    if (sick > 0.0) {
      col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))) * vec3(1.0, 1.06, 0.86), 0.55 * sick);
      col = mix(col, vec3(0.83, 0.86, 0.62), 0.5 * sick * smoothstep(0.62, 0.74, vnoise(bp * 3.4 + 3.0)));
    }
    if (fMore.z > 0.25) col = mix(col, vec3(0.13, 0.09, 0.06), 0.75 * close * smoothstep(0.80 - 0.1 * fMore.z, 0.86, vnoise(bp * 4.6 + 40.0)));
#ifdef ANIMALS
    // a dorsal fin seen edge on, for those that have one
    if (F == 6 || F == 16) {
      float fin = F == 6 ? smoothstep(0.40, 0.44, u) * smoothstep(0.62, 0.52, u) : smoothstep(0.40, 0.42, u) * smoothstep(0.60, 0.46, u);
      col = mix(col, mark * 0.72, fin * close * smoothstep(0.10 + 0.05 * (0.6 - u), 0.03, abs(bp.y)));
    }
    if (F == 6) col *= 1.0 - 0.6 * close * smoothstep(0.05, 0.02, length(vec2((u - 0.215) * L / r, bp.y))); // blowhole
    if (F == 5) col *= 1.0 - 0.5 * close * smoothstep(0.05, 0.0, abs(u - 0.03 - 0.06 * aq * aq)); // the wide mouth
    if (F == 5) {
      // long teeth that never quite fit inside
      float at = (u - 0.03 - 0.06 * aq * aq) * L / r, tooth = 1.0 - 2.0 * abs(fract(bp.y * 5.0) - 0.5);
      col = mix(col, vec3(0.93, 0.91, 0.82), smoothstep(8.0, 14.0, r) * step(aq, 0.8) * step(0.0, at) * smoothstep(0.0, 0.05, tooth * 0.17 - at) * (1.0 - smoothstep(0.02, 0.2, fHunt.x)));
    }
    // fringe: rays of fin, or bristles
    if (fringe > 0.0) {
      float thin = (abs(qf) - vEx.x) / max(0.02, 1.0 - vEx.x), rays = 0.5 + 0.5 * cos(u * L / r * (F == 11 ? 34.0 : 20.0) - (F == 1 ? 0.6 : 0.2) * thin * 4.0);
      vec3 f = mix(base, vec3(1.0), F == 11 ? 0.45 : 0.22 + 0.2 * thin);
      if (F == 1) { float wave = sin(fMore.w * 5.0 + u * 34.0 - 9.0 * fForm.x); f *= 0.86 + 0.2 * wave; }
      if (F == 2) f = mix(base, mark, 0.35);
      if (F == 7) f = mix(f, mark, 0.4 * smoothstep(0.55, 0.7, vnoise(bp * 2.8 + seed)));
      if (F == 11) {
        // feet step in waves from tail to head
        float row = sin(u * 44.0 + fMore.w * (2.0 + 5.0 * fForm.x)); a *= 1.0 - fringe * (1.0 - smoothstep(0.3, 0.7, 0.5 + 0.5 * cos(u * 176.0)) * step(thin, 0.72 + 0.28 * row));
      }
      col = mix(col, f * (0.84 + 0.26 * rays), fringe);
      if (F != 2 && F != 11) a *= 1.0 - fringe * (0.22 + 0.3 * thin);
    }
#endif
    // tiny in the distance, a fish is a glint: brighter and simpler
    col = mix(mix(base, vec3(1.0), 0.3) * 1.12, col, smoothstep(1.8, 4.5, r));
    if (limp > 0.0) col = mix(col, mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), vec3(0.62, 0.64, 0.6), 0.35), 0.55 * limp);
    if (flesh > 0.0) col = mix(col, vec3(0.62, 0.27, 0.25) * (0.8 + 0.4 * n), 0.8 * flesh);
    if (bone > 0.0) col = mix(col, vec3(0.86, 0.83, 0.74), bone);
    // the hungry fade
    col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))) * 0.8, col, 0.5 + 0.5 * smoothstep(0.02, 0.4, fState.w));
    col *= light;
    // wet highlight, and the water's glow around the edge
    float sp = pow(max(0.0, dot(N, normalize(vec3(-0.32, -0.45, 1.25)))), 34.0);
    col += vec3(0.85, 0.95, 1.0) * sp * 0.24 * close * (0.35 + 0.65 * uLight) * (0.7 + 0.6 * n) * smoothstep(0.03, 0.2, u);
    col += vec3(0.16, 0.42, 0.5) * pow(1.0 - nz, 2.0) * 0.42 * (0.4 + 0.6 * uLight);
    // between open jaws, the dark of the throat
#ifdef ANIMALS
    if (fHunt.x > 0.03 && F != 3 && F != 4 && F != 9 && F != 12 && F != 13 && F != 15 && F != 16 && F != 6) {
#else
    if (fHunt.x > 0.03) {
#endif
      float gape = 0.86 * fHunt.x * (1.0 - u / 0.15), in_ = clamp((gape - aq) * w + 0.5, 0.0, 1.0) * step(u, 0.15);
      a *= 1.0 - in_ * clamp((0.035 - u) * L + 0.5, 0.0, 1.0);
      col = mix(col, vec3(0.16, 0.05, 0.06) * (0.4 + 0.6 * light), in_ * 0.92);
      // teeth along the lips of a meat-eater, seen from close by
      float seen = smoothstep(7.0, 13.0, r) * smoothstep(0.35, 0.6, fForm.y);
      float bite = (gape - aq) * w, tooth = r * 0.13 * (1.0 - abs(2.0 * fract(u * L / (r * 0.13)) - 1.0)) * smoothstep(0.15, 0.09, u);
      float ivory = in_ * seen * clamp(tooth - bite + 0.5, 0.0, 1.0);
      // prey locked in the jaws shows between them
      a *= 1.0 - in_ * (1.0 - ivory) * 0.8 * max(0.0, -fHunt.z);
      col = mix(col, vec3(0.88, 0.87, 0.8) * light, ivory * 0.9);
    }
    // eyes
    if (r > 2.2) {
      float er = max(0.75, r * (0.088 + 0.045 * fMore.y));
#ifdef ANIMALS
      // along, across (share of the half-width), size
      vec3 E = F == 1 ? vec3(0.05, 0.6, 0.55) : F == 2 ? vec3(other ? 0.19 : 0.13, 0.24, 0.8) : F == 3 ? vec3(0.525, 0.72, 1.35) : F == 4 ? vec3(other ? 0.6 : 0.625, 0.72, 1.35)
        : F == 5 ? vec3(0.17, 0.42, 0.75) : F == 6 ? vec3(0.17, 0.82, 0.62) : F == 8 ? vec3(0.13, 0.66, 1.0) : F == 9 ? vec3(0.035, 0.7, 0.85) : F == 10 ? vec3(0.02, 0.45, 0.5)
        : F == 11 ? vec3(0.03, 0.5, 0.5) : F == 13 ? vec3(0.02, 0.78, 1.35) : F == 15 ? vec3(mix(0.05, 0.2, fGift.y), 0.62, 0.62) : F == 16 ? vec3(0.315, 0.74, 1.05) : vec3(0.1, 0.72, 1.2);
      er *= E.z;
      vec2 e = vec2((u - E.x) * L, (aq - E.y) * w);
      if (F == 7) {
        // both eyes have wandered to the upper side
        float up = fLook.w > 0.5 ? 1.0 : -1.0;
        vec2 e1 = vec2((u - 0.10) * L, bp.y * r * up + 0.02 * r), e2 = vec2((u - 0.155) * L, bp.y * r * up - 0.30 * r);
        e = length(e1) < length(e2) ? e1 : e2;
      }
      if (F == 12 || F == 14 || (F == 15 && fGift.y > 0.6)) e = vec2(1e3);
#else
      vec2 e = vec2((u - 0.115) * L, (aq - 0.66) * w);
#endif
      float d = length(e);
      float on = smoothstep(2.2, 3.4, r);
      // the eyes of the dead cloud over: milky to the rim, the pupil a faint
      // shade behind it, and no glint
      float fog = dead ? smoothstep(0.1, 0.8, limp) : 0.0;
      vec3 milk = vec3(0.80, 0.86, 0.87) * (0.35 + 0.65 * light);
      col = mix(col, mix(mix(vec3(0.95, 0.9, 0.72), base, 0.25) * light, milk * 0.9, fog), on * clamp(er * 1.35 - d + 0.5, 0.0, 1.0) * smoothstep(4.0, 6.0, r));
      col = mix(col, mix(vec3(0.02, 0.035, 0.05), milk * (1.0 - (0.2 * (1.0 - smoothstep(0.0, 1.0, d / er)) + 0.14 * vnoise(e / er * 1.6 + 7.0)) * smoothstep(5.0, 9.0, r)), fog), on * clamp(er - d + 0.5, 0.0, 1.0));
      col += vec3(0.9) * (1.0 - fog) * clamp(er * 0.34 - length(e - vec2(-er * 0.3, er * 0.3)) + 0.4, 0.0, 1.0) * smoothstep(6.0, 9.0, r);
    }
  }
  // photophores: beads of light along the flanks (they bloom)
  float glow = fMark.a;
  if (glow > 0.08) {
    vec3 gc = mix(base, vec3(1.0), 0.35);
    if (vP.x < 0.5 && r > 3.0) {
      vec2 b = vec2(fract(u * 9.0) - 0.5, (abs(vOff.x) / max(vOff.y, 0.01) - 0.62) * vOff.y / L * 9.0);
      float beads = 0.9;
#ifdef ANIMALS
      if (F == 6 || F == 7 || F == 8 || F == 15 || F == 16 || F == 9) beads = 0.0; // (these have none: the whole skin shines faintly)
#endif
      col += gc * smoothstep(0.24, 0.04, length(b)) * glow * beads * step(0.14, u) * step(u, 0.92);
    }
    // (up close the light gathers in the beads, and the markings stay readable)
    col += base * glow * (0.05 + 0.2 * (1.0 - uLight)) * mix(1.0, 0.3, smoothstep(4.0, 14.0, r));
  }
  o = vec4(col * a, a);
}`;
export const FISH_FS = HEAD + SKIN;
export const ANIMAL_FS = HEAD + '#define ANIMALS\n' + SKIN;

// ---------------------------------------------------------------- plants
// Blades bend with slow gusts that travel across the bed, lean with the
// current, and part when something swims through them.
export const BLADE_VS = HEAD + COMMON + `
in vec2 aStrip;   // u from root to tip, side
in vec4 aB0;      // root (world), angle, length
in vec4 aB1;      // phase, width, shade, kind (0 seagrass, 1 kelp)
uniform sampler2D uLife;
uniform vec2 uFlow;
uniform float uFade;
out vec3 vB;      // u, across, shade
out float vA;
out vec2 vWp;
flat out float fKind;
void main() {
  bool kelp = aB1.w > 0.5;
  float z = uCam.z, u = aStrip.x;
  float stand = clamp(texture(uLife, aB0.xy / uWorld).g * 63.75 / (kelp ? 12.0 : 9.0), 0.0, 1.0);
  vec2 root = (aB0.xy - uCam.xy) * z + uCenter;
  float len = aB0.w * (0.35 + 0.65 * stand);
  // gusts: long waves of several speeds that never line up twice
  float t = uTime, ph = aB1.x;
  float gust = sin(dot(aB0.xy, vec2(0.0105, 0.0072)) - t * 0.62) * 0.5 + sin(dot(aB0.xy, vec2(-0.0041, 0.0133)) - t * 0.39 + 1.7) * 0.34;
  float own = sin(t * 0.83 + ph) * 0.13 + sin(t * 1.37 + ph * 2.3) * 0.06;
  float flow = min(1.0, length(uFlow) * 0.7);
  float lean = atan(uFlow.y, uFlow.x);
  float a0 = aB0.z;
  float da = mod(lean - a0 + 3.14159, 6.28318) - 3.14159;
  a0 += da * (kelp ? 0.28 : 0.55) * (0.4 + 0.6 * flow);
  float bend = (gust * (kelp ? 0.85 : 0.6) + own * 2.0);
  float a = a0 + bend * u * 0.7;
  vec2 dir = vec2(cos(a), sin(a)), nrm = vec2(-dir.y, dir.x);
  vec2 p = dir * u * len;
  if (kelp) p += nrm * sin(u * 7.0 - t * 0.9 + ph) * len * 0.045 * u;
  vec2 css = root + p * z;
  vec2 wk = textureLod(uWake, css / uView * vec2(1.0, -1.0) + vec2(0.0, 1.0), 0.0).rg;
  float wl = length(wk);
  css += wk / (1.0 + wl * 0.09) * u * u * 1.5;
  float w = aB1.y * (kelp ? (0.55 + 0.45 * abs(sin(u * 11.0 + ph))) * sin(3.1416 * pow(clamp(u * 0.92 + 0.05, 0.0, 1.0), 0.7)) : (0.45 + 0.55 * smoothstep(0.0, 0.35, u)) * (1.0 - 0.92 * u * u));
  css += nrm * aStrip.y * max(w * z, 0.4);
  vB = vec3(u, aStrip.y, aB1.z);
  vA = smoothstep(0.08, 0.3, stand) * uFade;
  vWp = worldOf(css);
  fKind = aB1.w;
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : clip(css);
}`;
export const BLADE_FS = HEAD + COMMON + `
in vec3 vB;
in float vA;
in vec2 vWp;
flat in float fKind;
out vec4 o;
void main() {
  float u = vB.x, across = abs(vB.y);
  vec3 lo, hi;
  if (fKind > 0.5) { lo = vec3(0.16, 0.25, 0.10); hi = mix(vec3(0.44, 0.50, 0.17), vec3(0.62, 0.56, 0.22), vB.z); }
  else { lo = vec3(0.13, 0.31, 0.21); hi = mix(vec3(0.30, 0.54, 0.31), vec3(0.55, 0.70, 0.40), vB.z); }
  vec3 col = mix(lo, hi, pow(u, 0.8));
  col *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 0.35, across)) - 0.1 * across;
  col *= lightAt(vWp);
  float a = vA * (fKind > 0.5 ? 0.84 : 0.82) * (fKind > 0.5 ? 1.0 : smoothstep(0.0, 0.22, u)) * (1.0 - smoothstep(0.75, 1.0, across) * 0.55);
  o = vec4(col * a, a);
}`;

// ---------------------------------------------------------------- small things
// stones, coral, motes of food, bubbles, smoke, bones, clouds in the water
export const SPRITE_VS = HEAD + COMMON + `
in vec2 aPos;
in vec4 aR;   // centre (css px), half-size x, y (px)
in vec4 aK;   // angle, kind, additive 0..1, seed
in vec4 aC;   // colour, opacity
out vec2 vQ;
out vec2 vWp;
flat out vec4 fK, fC;
flat out vec2 fR;
void main() {
  vec2 h = aR.zw + 1.0;
  vQ = aPos * h / aR.zw;
  float c = cos(aK.x), s = sin(aK.x);
  vec2 p = aPos * h;
  vec2 css = aR.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vWp = worldOf(css);
  fK = aK; fC = aC; fR = aR.zw;
  gl_Position = clip(css);
}`;
export const SPRITE_FS = HEAD + COMMON + NOISE + `
in vec2 vQ;
in vec2 vWp;
flat in vec4 fK, fC;
flat in vec2 fR;
out vec4 o;
void main() {
  int kind = int(fK.y + 0.5);
  float d = length(vQ), a = fC.a;
  vec3 col = fC.rgb;
  float px = min(fR.x, fR.y);
  if (kind == 0) { // a soft light
    float g = max(0.0, 1.0 - d);
    a *= g * g * (3.0 - 2.0 * g);
  } else if (kind == 1) { // a stone
    float ang = atan(vQ.y, vQ.x);
    float e = 0.9 + 0.08 * sin(ang * 3.0 + fK.w) + 0.05 * sin(ang * 5.0 + fK.w * 2.3);
    a *= clamp((e - d) * px + 0.5, 0.0, 1.0);
    float q = d / e, c = cos(fK.x), s = sin(fK.x);
    vec2 n = vec2(vQ.x * c - vQ.y * s, vQ.x * s + vQ.y * c);
    float lit = dot(normalize(vec3(n * q, sqrt(max(0.05, 1.0 - q * q)))), normalize(vec3(-0.5, -0.65, 0.7)));
    col *= (0.55 + 0.6 * max(lit, 0.0)) * (0.86 + 0.28 * vnoise(vWp * 1.3 + fK.w));
    col *= lightAt(vWp);
  } else if (kind == 2) { // a branch of coral, with pale growing tips
    float ang = atan(vQ.y, vQ.x);
    float e = 0.86 + 0.06 * sin(ang * 3.0 + fK.w * 1.7) + 0.05 * sin(ang * 7.0 + fK.w) + 0.03 * sin(ang * 11.0 - fK.w);
    a *= clamp((e - d) * px + 0.5, 0.0, 1.0);
    float q = d / e, c = cos(fK.x), s = sin(fK.x);
    vec2 n = vec2(vQ.x * c - vQ.y * s, vQ.x * s + vQ.y * c);
    float lit = dot(normalize(vec3(n * q, sqrt(max(0.05, 1.0 - q * q)))), normalize(vec3(-0.5, -0.65, 0.7)));
    float pol = smoothstep(2.0, 7.0, px) * smoothstep(0.42, 0.1, length(fract(vQ * 2.6 + fK.w) - 0.5));
    // grooves wind over it like those of brain coral
    float gr = abs(vnoise(vQ * 2.6 + fK.w + 0.35 * vnoise(vQ * 5.0)) - 0.5) * 2.0;
    col *= 0.86 + 0.2 * smoothstep(0.0, 0.55, gr) * smoothstep(5.0, 12.0, px) + 0.12 * (1.0 - smoothstep(5.0, 12.0, px));
    col = mix(col * (0.6 + 0.55 * max(lit, 0.0)), vec3(1.0, 0.95, 0.88), 0.16 * pol + 0.1 * smoothstep(0.6, 0.0, d));
    col *= lightAt(vWp);
  } else if (kind == 3) { // a drifting mote
    a *= smoothstep(1.0, 0.25, d);
  } else if (kind == 4) { // a bubble: a bright rim and a glint
    float rim = smoothstep(0.55, 0.9, d) * clamp((1.0 - d) * px + 0.5, 0.0, 1.0);
    float glint = smoothstep(0.34, 0.1, length(vQ - vec2(-0.34, -0.38)));
    a *= max(max(rim * 0.8, glint), 0.12 * step(d, 0.95));
  } else if (kind == 5) { // a cloud in the water, frayed by noise
    float n = vnoise(vQ * 2.1 + fK.w + vec2(uTime * 0.05, -uTime * 0.04)) * 0.6 + vnoise(vQ * 4.7 - fK.w + uTime * 0.03) * 0.4;
    float g = clamp(1.0 - d - (n - 0.35) * 0.75, 0.0, 1.0) * smoothstep(1.0, 0.72, d);
    a *= g * g * (3.0 - 2.0 * g);
  } else { // a rounded bar: bones, wakes
    vec2 p = abs(vQ * fR) - vec2(max(0.0, fR.x - fR.y), 0.0);
    a *= clamp(fR.y - length(max(p, 0.0)) + 0.5, 0.0, 1.0);
    if (fK.z > 0.0) a *= 0.5 - 0.5 * vQ.x;
    else col *= (0.85 + 0.3 * (1.0 - abs(vQ.y))) * lightAt(vWp);
  }
  if (a < 0.002) discard;
  o = vec4(col * a, a * (1.0 - fK.z));
}`;

// ---------------------------------------------------------------- the wake
// A small map of how the water is being pushed: every swimmer stirs it, and it
// settles in about a second. Plants, motes and the view itself respond to it.
export const WAKE_FADE_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec4 uShift; // where this view was in the last frame: scale xy, offset xy
uniform float uKeep;
uniform vec2 uPx;
out vec4 o;
void main() {
  vec2 p = vUv * uShift.xy + uShift.zw;
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) { o = vec4(0.0); return; }
  vec4 c = texture(uTex, p) * 0.6;
  c += (texture(uTex, p + vec2(uPx.x, 0.0)) + texture(uTex, p - vec2(uPx.x, 0.0)) + texture(uTex, p + vec2(0.0, uPx.y)) + texture(uTex, p - vec2(0.0, uPx.y))) * 0.1;
  o = c * uKeep;
}`;
export const SPLAT_VS = HEAD + `
in vec2 aPos;
in vec4 aR; // centre (css), radius, unused
in vec2 aV; // push, css px
uniform vec2 uView;
out vec2 vQ;
flat out vec2 fV;
void main() {
  vQ = aPos;
  fV = aV;
  gl_Position = vec4((aR.xy + aPos * aR.z) / uView * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
export const SPLAT_FS = HEAD + `
in vec2 vQ;
flat in vec2 fV;
out vec4 o;
void main() {
  float g = max(0.0, 1.0 - dot(vQ, vQ));
  g *= g;
  // pushed along, and aside
  float sp = length(fV);
  vec2 aside = vQ * sp * 0.55;
  o = vec4((fV + aside) * g, 0.0, 0.0);
}`;

// ---------------------------------------------------------------- finishing
export const BLUR_DOWN_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uPx;
uniform float uCut;
out vec4 o;
vec3 pick(vec2 p) {
  vec3 c = min(texture(uTex, p).rgb, vec3(4.0));
  if (uCut <= 0.0) return c;
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(uCut, uCut + 0.55, l);
}
void main() {
  vec3 c = pick(vUv) * 4.0;
  c += pick(vUv + uPx) + pick(vUv - uPx) + pick(vUv + vec2(uPx.x, -uPx.y)) + pick(vUv + vec2(-uPx.x, uPx.y));
  o = vec4(c / 8.0, 1.0);
}`;
export const BLUR_UP_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uPx;
out vec4 o;
void main() {
  vec2 h = uPx;
  vec3 c = texture(uTex, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture(uTex, vUv + vec2(h.x * 2.0, 0.0)).rgb;
  c += texture(uTex, vUv + vec2(0.0, h.y * 2.0)).rgb + texture(uTex, vUv - vec2(0.0, h.y * 2.0)).rgb;
  c += 2.0 * (texture(uTex, vUv + h).rgb + texture(uTex, vUv - h).rgb + texture(uTex, vUv + vec2(h.x, -h.y)).rgb + texture(uTex, vUv + vec2(-h.x, h.y)).rgb);
  o = vec4(c / 12.0, 1.0);
}`;
export const FINISH_FS = HEAD + NOISE + `
in vec2 vUv;
uniform sampler2D uTex, uBloom, uWake;
uniform vec2 uView;
uniform float uTime, uLight, uDusk, uBloomK, uShafts;
out vec4 o;
void main() {
  // water bends what is seen through it where something has just swum
  vec2 wk = texture(uWake, vUv).rg;
  vec2 uv = vUv + wk / (1.0 + length(wk) * 0.25) * 0.55 * vec2(1.0, -1.0) / uView;
  vec3 c = texture(uTex, uv).rgb;
  c += texture(uBloom, vUv).rgb * uBloomK;
  // sunlight slanting down in broad, slow shafts
  vec2 p = vec2(vUv.x * uView.x / uView.y, vUv.y);
  float s = p.x * 0.86 + p.y * 0.42;
  float sh = vnoise(vec2(s * 3.1 + uTime * 0.021, uTime * 0.045)) * 0.6 + vnoise(vec2(s * 7.3 - uTime * 0.034, 9.0 + uTime * 0.06)) * 0.4;
  sh = smoothstep(0.42, 0.86, sh) * smoothstep(0.0, 1.0, vUv.y);
  c += mix(vec3(0.55, 0.85, 0.88), vec3(1.0, 0.76, 0.52), uDusk * 0.7) * sh * uShafts;
  // quieter toward the corners
  c *= 1.0 - 0.3 * pow(length(vUv - 0.5) * 1.25, 2.6);
  // highlights roll off instead of clipping, keeping their colour
  float m = max(c.r, max(c.g, c.b));
  if (m > 0.82) c *= (0.82 + 0.18 * (1.0 - exp(-(m - 0.82) / 0.18))) / m;
  // a grain too fine to see keeps the dark gradients from banding
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

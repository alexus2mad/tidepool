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

export const FISH_FS = HEAD + COMMON + NOISE + `
in vec4 vP;
in vec2 vOff;
in vec2 vN;
in vec2 vWp;
flat in vec4 fForm, fLook, fBase, fMark, fState, fMore, fHunt, fWear;
flat in vec2 fSize;
uniform float uShadow;
out vec4 o;
void main() {
  float r = fSize.x, L = fSize.y, u = vP.y, v = vP.z;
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
      hole = max(hole, r * (dead ? 0.42 : 0.26) * grown - length(at * vec2(0.8, 1.0)) + ragged * grown);
    }
    if (dead) {
      // toward the end only the head, the backbone and the ribs are left
      float bare = smoothstep(0.35, 0.95, eaten) * smoothstep(0.17, 0.25, u);
      hole = max(hole, abs(vOff.x) - w * (1.08 - 1.08 * bare) + ragged * bare * 0.8 - (1.0 - step(0.01, bare)) * 1e3);
      float rib = smoothstep(0.42, 0.3, abs(fract(u * 15.0 - abs(vOff.x) / w * 0.35) - 0.5) * 2.0) * step(abs(vOff.x), w * 0.62) * step(u, 0.72);
      bone = max(rib * 0.85, 1.0 - smoothstep(0.05 * r, 0.05 * r + 1.0, abs(vOff.x) - 0.3)) * step(0.17, u);
      bone *= clamp(hole + 0.5, 0.0, 1.0);
    }
    flesh = smoothstep(-r * 0.17 - 0.6, -0.2, hole);
    a *= max(clamp(0.5 - hole, 0.0, 1.0), bone);
  }
  if (a < 0.004) discard;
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
    col *= light;
  } else {
    float w = max(vOff.y, 0.01), q = clamp(vOff.x / w, -1.0, 1.0), aq = abs(q);
    a *= clamp(w - abs(vOff.x) + 0.5, 0.0, 1.0) * clamp(w * 1.6, 0.0, 1.0);
    if (a < 0.004) discard;
    if (uShadow > 0.5) { o = vec4(0.0, 0.02, 0.05, 1.0) * a * uShadow * 0.24 * (1.0 - 0.6 * q * q); return; }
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
    col = mix(col, mark, m * mix(0.45, 0.88, close) * (1.0 - 0.5 * sick));
    // scales
    if (fine > 0.0 && u > 0.2) {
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
    col *= 1.0 - 0.3 * close * (1.0 - smoothstep(0.0, max(0.9, r * 0.07), gill)) * smoothstep(0.3, 0.6, aq);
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
    if (fHunt.x > 0.03) {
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
      vec2 e = vec2((u - 0.115) * L, (aq - 0.66) * w);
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
      col += gc * smoothstep(0.24, 0.04, length(b)) * glow * 0.9 * step(0.14, u) * step(u, 0.92);
    }
    // (up close the light gathers in the beads, and the markings stay readable)
    col += base * glow * (0.05 + 0.2 * (1.0 - uLight)) * mix(1.0, 0.3, smoothstep(4.0, 14.0, r));
  }
  o = vec4(col * a, a);
}`;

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

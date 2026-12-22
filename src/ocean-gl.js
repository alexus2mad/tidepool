// The sea floor and the water above it, drawn on the GPU: habitat colours,
// sand ripples, rock relief, depth, caustics in the sunlit shallows, surf on
// the shores, the light of day and night, and a dark margin beyond the sea.
// The living water shows in it: algae green the floor (bare beds are bleached),
// plankton clouds the water, detritus browns the deep.
const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uView;      // canvas size, css px
uniform float uScale;    // device px per css px (of this canvas)
uniform vec3 uCam;       // camera x, y (world px), zoom
uniform vec2 uCenter;    // where the camera point sits on screen, css px
uniform vec2 uWorld;     // world size, px
uniform float uTime;     // seconds
uniform float uLight;    // daylight, 0..1
uniform float uDusk;     // warmth of dawn and dusk, 0..1
uniform float uOcean;    // 1: a sea with a floor; 0: its floor has not arrived yet
uniform sampler2D uTer;  // r depth, g habitat, b distance to rock, a enclosure
uniform vec2 uTerSize;   // cells
uniform float uCell;     // px per cell
uniform sampler2D uTemp; // temperature (r)
uniform sampler2D uLife; // plankton, algae, detritus, nutrients
uniform vec2 uLifeSize;  // its size, px of the world
uniform float uShowTemp;
uniform float uContours;
uniform sampler2D uAlb;   // the baked colours of the floor
uniform sampler2D uCaus;  // caustics: brightness, slope of the surface
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// the caustics seen from very close by: a smooth curve through their pixels, not straight lines between them
float causNear(vec2 uv, float lod) {
  float n = 512.0 / exp2(lod);
  vec2 p = uv * n - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, q0 = (i - 0.5 + w1 / a) / n, q1 = (i + 1.5 + w3 / b) / n;
  return a.y * (a.x * textureLod(uCaus, vec2(q0.x, q0.y), lod).r + b.x * textureLod(uCaus, vec2(q1.x, q0.y), lod).r)
    + b.y * (a.x * textureLod(uCaus, vec2(q0.x, q1.y), lod).r + b.x * textureLod(uCaus, vec2(q1.x, q1.y), lod).r);
}
vec4 ter(vec2 wp) { return texture(uTer, wp / (uTerSize * uCell)); }
float depthOf(vec4 t) { return t.r * 1.6 - 0.6; }
float sdfOf(vec4 t) { return t.b * 127.5 - 64.0; }

vec3 waterCol(float d) {
  vec3 shallow = vec3(0.22, 0.70, 0.69), mid = vec3(0.06, 0.38, 0.51), deep = vec3(0.025, 0.16, 0.29), abyss = vec3(0.012, 0.06, 0.13);
  return d < 0.3 ? mix(shallow, mid, d / 0.3) : d < 0.65 ? mix(mid, deep, (d - 0.3) / 0.35) : mix(deep, abyss, clamp((d - 0.65) / 0.35, 0.0, 1.0));
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uView.y * uScale - gl_FragCoord.y) / uScale;
  vec2 wp = (css - uCenter) / uCam.z + uCam.xy;
  // beyond the sea: the margin of the chart
  if (wp.x < 0.0 || wp.y < 0.0 || wp.x > uWorld.x || wp.y > uWorld.y) {
    outColor = vec4(0.014, 0.05, 0.072, 1.0);
    return;
  }
  vec3 col;
  if (uOcean < 0.5) {
    // deep water, until the sea floor arrives
    float g = clamp(length((css - uView * vec2(0.5, 0.35)) / max(uView.x, uView.y)) / 0.8, 0.0, 1.0);
    col = mix(vec3(0.043, 0.165, 0.235), vec3(0.012, 0.043, 0.078), g);
  } else {
    vec4 t = ter(wp);
    float d = depthOf(t);
    // the moving surface bends the view of the floor a little
    float close = smoothstep(0.35, 1.1, uCam.z);
    vec2 slope = texture(uCaus, wp / 300.0).gb - 0.5;
    if (d > 0.0) {
      wp += slope * 5.0 * close * smoothstep(0.0, 0.12, d);
      t = ter(wp);
      d = depthOf(t);
    }
    float sd = sdfOf(t);
    float n1 = vnoise(wp * 0.07) * 0.65 + vnoise(wp * 0.21) * 0.35;
    float n2 = vnoise(wp * 0.2) * 0.75 + vnoise(wp * 0.62) * 0.25;
    vec4 alb = texture(uAlb, wp / uWorld);
    // grain at every scale the eye can settle on: broad drifts, clumps, grit
    float grain = vnoise(wp * 0.016 + 3.0) * 0.4 + n1 * 0.32 + n2 * 0.18 + vnoise(wp * 1.7) * 0.10 * close + 0.05;
    vec3 hc = alb.rgb * (0.80 + 0.42 * grain);
    // ripples in the sand, curving with the drifts, only from close by
    float rp = sin(dot(wp, vec2(0.34, 0.20)) + 7.0 * vnoise(wp * 0.011) + 1.6 * vnoise(wp * 0.05));
    hc *= 1.0 + 0.05 * rp * smoothstep(0.55, 1.0, alb.a) * close;
    // relief from the distance field (rock) and the depth (land)
    float e = uCell;
    float sx = sdfOf(ter(wp + vec2(e, 0.0))) - sdfOf(ter(wp - vec2(e, 0.0)));
    float sy = sdfOf(ter(wp + vec2(0.0, e))) - sdfOf(ter(wp - vec2(0.0, e)));
    if (d < 0.0) {
      // land: beach, then scrub and rock, lit from the north-west
      float h = -d;
      float dx = depthOf(ter(wp + vec2(e * 2.0, 0.0))) - depthOf(ter(wp - vec2(e * 2.0, 0.0)));
      float dy = depthOf(ter(wp + vec2(0.0, e * 2.0))) - depthOf(ter(wp - vec2(0.0, e * 2.0)));
      vec3 nrm = normalize(vec3(dx * 22.0, dy * 22.0, 1.0));
      float lit = clamp(0.62 + 0.55 * dot(nrm, normalize(vec3(-0.6, -0.7, 0.6))), 0.35, 1.25);
      vec3 sand = mix(vec3(0.86, 0.79, 0.60), vec3(0.93, 0.87, 0.69), n2);
      // treetops: rounded clumps, lit from the same side as everything else
      float tree = vnoise(wp * 0.085) * 0.6 + vnoise(wp * 0.19 + 3.0) * 0.4, tree2 = vnoise((wp + vec2(2.6, 3.0)) * 0.085) * 0.6 + vnoise((wp + vec2(2.6, 3.0)) * 0.19 + 3.0) * 0.4;
      vec3 scrub = mix(vec3(0.27, 0.38, 0.25), vec3(0.47, 0.54, 0.33), clamp(0.5 + (tree - 0.5) * 0.9 + (tree - tree2) * 3.2, 0.0, 1.0));
      vec3 rock = mix(vec3(0.47, 0.44, 0.40), vec3(0.62, 0.58, 0.52), n2);
      col = mix(sand, scrub, smoothstep(0.03, 0.09, h + (n1 - 0.5) * 0.03));
      col = mix(col, rock, smoothstep(0.22, 0.42, h + (n2 - 0.5) * 0.06));
      col *= lit;
      // wet sand at the waterline
      col = mix(col * 0.78, col, smoothstep(0.0, 0.012, h));
    } else {
      vec3 floorCol = hc;
      vec4 life = texture(uLife, (wp + (vec2(n1, n2) - 0.5) * 34.0) / uLifeSize);
      float alg = clamp(life.g * 2.2, 0.0, 1.0);
      float bare = smoothstep(0.0, 0.09, alb.g - alb.r) * (1.0 - smoothstep(0.02, 0.2, life.g));
      floorCol = mix(floorCol, vec3(0.55, 0.53, 0.42) * (0.8 + 0.3 * n2), bare * 0.7);
      floorCol = mix(floorCol, mix(vec3(0.16, 0.36, 0.17), vec3(0.36, 0.52, 0.2), n2), alg * (0.25 + 0.3 * n1));
      floorCol = mix(floorCol, vec3(0.34, 0.27, 0.19), clamp(life.b * 0.7, 0.0, 0.45));
      // a submerged boulder: lit from the north-west, melting into the floor
      // around it, with a soft contact shadow at its foot
      float rockK = 1.0 - smoothstep(-5.0, 2.0, sd + (n2 - 0.5) * 6.0);
      vec3 rn = normalize(vec3(-sx, -sy, 7.0));
      float rlit = 0.6 + 0.5 * max(0.0, dot(rn, normalize(vec3(-0.6, -0.7, 0.7))));
      vec3 boulder = mix(vec3(0.38, 0.36, 0.33), vec3(0.50, 0.48, 0.43), n2) * rlit;
      floorCol = mix(floorCol * (0.7 + 0.3 * smoothstep(0.0, 14.0, sd)), boulder, rockK);
      float sun = 0.5 + 0.5 * uLight;
      float absorb = 1.0 - exp(-3.6 * (d + 0.04));
      col = mix(floorCol * sun, waterCol(d), absorb);
      // plankton: a green haze in the water, in wisps; algae show faintly even through deep water
      float bloom = clamp(life.r * 1.25, 0.0, 1.0);
      col = mix(col, vec3(0.30, 0.62, 0.40) * (0.55 + 0.45 * uLight), bloom * bloom * (0.32 + 0.4 * n1));
      col = mix(col, vec3(0.12, 0.30, 0.22), alg * smoothstep(0.35, 0.7, d) * 0.45);
      // caustics in the sunlit shallows
      float cs = pow(max(0.0, 1.0 - d * 1.5), 3.0) * uLight;
      if (cs > 0.003) {
        // two sheets of light at different scales, so the tiling never shows.
        // From far away only a broad, faint dapple is left.
        // (from close by a softer copy is used, or its pixels would show)
        float soft = 1.0 + 1.5 * smoothstep(1.5, 4.0, uCam.z);
        float c1 = texture(uCaus, wp / 210.0, soft).r, c2 = texture(uCaus, wp.yx / 337.0 + 0.37, soft).r;
        float nearer = smoothstep(4.0, 7.0, uCam.z);
        if (nearer > 0.0) {
          c1 = mix(c1, causNear(wp / 210.0, 1.0), nearer);
          c2 = mix(c2, causNear(wp.yx / 337.0 + 0.37, 1.0), nearer);
        }
        float far = texture(uCaus, wp / 1300.0 + 0.2).r;
        float net = mix(clamp(far - 0.7, 0.0, 1.2) * 0.16, clamp(c1 * 0.62 + c2 * 0.38 - 0.62, 0.0, 2.2) * 0.52, close);
        col += (col * vec3(0.85, 1.0, 0.92) + vec3(0.05, 0.09, 0.08)) * net * 0.85 * cs;
      }
      // surf where the sea meets the land
      float shore = 1.0 - smoothstep(0.03, 0.12, d);
      float edge = sd + (n1 - 0.5) * 7.0;
      // a wash that slides up and back, leaving lace behind it
      float reach = 5.0 + 3.0 * sin(uTime * 0.5 + vnoise(wp * 0.012) * 9.0);
      float wash = (1.0 - smoothstep(reach - 5.0, reach, edge)) * (0.35 + 0.65 * smoothstep(0.3, 0.75, vnoise(wp * 0.21 + vec2(uTime * 0.12, 0.0)) * 0.6 + vnoise(wp * 0.55 - vec2(0.0, uTime * 0.1)) * 0.4)) * smoothstep(-7.0, -1.0, sd);
      float line = 1.0 - smoothstep(0.0, 1.8, abs(edge - reach));
      col = mix(col, vec3(0.88, 0.96, 0.96), clamp(wash * 0.42 + line * 0.5, 0.0, 1.0) * shore * (0.4 + 0.5 * uLight));
      // depth contours (a layer)
      if (uContours > 0.5) {
        float k = d * 10.0;
        float w = fwidth(k);
        float line = 1.0 - smoothstep(0.0, 1.3, abs(fract(k + 0.5) - 0.5) / max(w, 1e-4));
        col = mix(col, vec3(0.78, 0.92, 0.96), line * 0.4);
      }
    }
    // the light of day and night
    vec3 tint = mix(vec3(0.34, 0.43, 0.64), vec3(1.0), uLight);
    tint = mix(tint, vec3(1.1, 0.86, 0.7), uDusk * 0.45);
    col *= tint;
  }
  // the land fades into the margin of the chart
  vec2 rim = min(wp, uWorld - wp);
  col = mix(vec3(0.014, 0.05, 0.072), col, smoothstep(0.0, 70.0, min(rim.x, rim.y)));
  // temperature (a layer): cold blue, hot red
  if (uShowTemp > 0.5) {
    float tt = texture(uTemp, wp / uWorld).r;
    vec3 tc = tt < 0.45 ? mix(vec3(0.15, 0.35, 0.95), vec3(0.5, 0.8, 0.9), tt / 0.45) : mix(vec3(0.95, 0.85, 0.45), vec3(0.95, 0.22, 0.12), (tt - 0.45) / 0.55);
    col = mix(col, tc, 0.42);
  }
  outColor = vec4(col, 1.0);
}`;

// Draws the floor into whatever framebuffer is bound (scene-gl.js owns the context).
// Once per world: the colours of the sea floor, each habitat melting into the
// next. rgb: colour; a: how sandy it is (for ripples).
const BAKE_FS = `#version 300 es
precision highp float;
uniform sampler2D uTer;
uniform vec2 uSize;
out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec4 hab(int h, vec2 p) {
  float n = vnoise(p * 0.045) * 0.6 + vnoise(p * 0.13 + 9.0) * 0.4;
  if (h == 1) return vec4(mix(vec3(0.78, 0.73, 0.57), vec3(0.88, 0.83, 0.67), n), 1.0);
  if (h == 2) return vec4(mix(vec3(0.19, 0.37, 0.25), vec3(0.33, 0.50, 0.29), n), 0.0);
  if (h == 3) return vec4(mix(mix(vec3(0.72, 0.45, 0.42), vec3(0.86, 0.66, 0.50), n), vec3(0.62, 0.50, 0.64), smoothstep(0.45, 0.8, vnoise(p * 0.07 + 31.0)) * 0.6), 0.15);
  if (h == 4) return vec4(mix(vec3(0.38, 0.37, 0.35), vec3(0.50, 0.48, 0.44), n), 0.1);
  if (h == 5) return vec4(mix(vec3(0.23, 0.33, 0.23), vec3(0.34, 0.43, 0.28), n), 0.0);
  if (h == 6) return vec4(mix(vec3(0.27, 0.29, 0.27), vec3(0.35, 0.36, 0.32), n), 0.4);
  if (h == 7) return vec4(0.84, 0.78, 0.61, 1.0);
  if (h == 8) return vec4(mix(vec3(0.41, 0.40, 0.38), vec3(0.52, 0.50, 0.46), n), 0.1);
  return vec4(mix(vec3(0.42, 0.46, 0.44), vec3(0.52, 0.54, 0.49), n), 0.5);
}
void main() {
  vec2 c = gl_FragCoord.xy;
  ivec2 lim = ivec2(uSize) - 1;
  // the borders wander before they are blurred, so they look grown, not drawn
  vec2 wob = (vec2(vnoise(c * 0.09), vnoise(c * 0.09 + 17.0)) - 0.5) * 9.0 + (vec2(vnoise(c * 0.3 + 5.0), vnoise(c * 0.3 + 41.0)) - 0.5) * 4.0;
  vec4 sum = vec4(0.0);
  float W = 0.0;
  for (int k = 0; k < 40; k++) {
    float r = sqrt((float(k) + 0.5) / 40.0), a = float(k) * 2.399963;
    vec2 q = c + wob + vec2(cos(a), sin(a)) * r * 5.5;
    float w = exp(-r * r * 1.6);
    sum += hab(int(texelFetch(uTer, clamp(ivec2(q), ivec2(0), lim), 0).g * 255.0 + 0.5), c) * w;
    W += w;
  }
  o = sum / W;
}`;

export class OceanGL {
  constructor(gl) {
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const link = (fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    };
    const p = link(FS);
    this.prog = p;
    gl.useProgram(p);
    this.bake = link(BAKE_FS);
    gl.useProgram(p);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uView', 'uScale', 'uCam', 'uCenter', 'uWorld', 'uTime', 'uLight', 'uDusk', 'uOcean', 'uTer', 'uTerSize', 'uCell', 'uTemp', 'uLife', 'uLifeSize', 'uShowTemp', 'uContours', 'uCaus', 'uAlb']) this.u[n] = gl.getUniformLocation(p, n);
    this.terTex = this.makeTex();
    this.tempTex = this.makeTex();
    this.albTex = this.makeTex();
    this.lifeTex = this.makeTex();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.lifeSize = [1, 1];
    this.lifeKey = null;
    gl.bindTexture(gl.TEXTURE_2D, this.terTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([120, 0, 255, 0]));
    gl.bindTexture(gl.TEXTURE_2D, this.tempTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([128]));
    this.terSize = [1, 1];
    this.cell = 4;
    this.terKey = null;
    this.tempKey = null;
  }
  makeTex() {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  setTerrain(t) {
    if (!t || this.terKey === t) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.terTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.C, t.R, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.rgba);
    this.terSize = [t.C, t.R];
    this.cell = t.cell;
    this.terKey = t;
    // bake the floor's colours
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.C, t.R, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.albTex, 0);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, t.C, t.R);
    gl.useProgram(this.bake);
    gl.bindTexture(gl.TEXTURE_2D, this.terTex);
    gl.uniform1i(gl.getUniformLocation(this.bake, 'uTer'), 0);
    gl.uniform2f(gl.getUniformLocation(this.bake, 'uSize'), t.C, t.R);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }
  setFields(f) {
    if (this.lifeKey === f) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.lifeTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, f.C, f.R, 0, gl.RGBA, gl.UNSIGNED_BYTE, f.px);
    this.lifeSize = [f.C * f.cell, f.R * f.cell];
    this.lifeKey = f;
  }
  setTemperature(T, cols, rows, version) {
    if (!T || this.tempKey === version) return;
    const gl = this.gl;
    const b = new Uint8Array(cols * rows);
    for (let i = 0; i < b.length; i++) b[i] = Math.max(0, Math.min(255, Math.round(T[i] * 255)));
    gl.bindTexture(gl.TEXTURE_2D, this.tempTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cols, rows, 0, gl.RED, gl.UNSIGNED_BYTE, b);
    this.tempKey = version;
  }
  // s: the view; w x h: the target's size in pixels; caustics: their texture
  draw(s, w, h, caustics) {
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, w, h);
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.prog);
    gl.uniform2f(u.uView, s.vw, s.vh);
    gl.uniform1f(u.uScale, h / s.vh);
    gl.uniform3f(u.uCam, s.camX, s.camY, s.zoom);
    gl.uniform2f(u.uCenter, s.cx, s.cy);
    gl.uniform2f(u.uWorld, s.W, s.H);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uLight, s.light);
    gl.uniform1f(u.uDusk, s.dusk);
    gl.uniform1f(u.uOcean, s.ocean ? 1 : 0);
    gl.uniform2f(u.uTerSize, this.terSize[0], this.terSize[1]);
    gl.uniform1f(u.uCell, this.cell);
    gl.uniform1f(u.uShowTemp, s.showTemp ? 1 : 0);
    gl.uniform1f(u.uContours, s.contours ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.terTex);
    gl.uniform1i(u.uTer, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tempTex);
    gl.uniform1i(u.uTemp, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.lifeTex);
    gl.uniform1i(u.uLife, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, caustics);
    gl.uniform1i(u.uCaus, 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.albTex);
    gl.uniform1i(u.uAlb, 4);
    gl.uniform2f(u.uLifeSize, this.lifeSize[0], this.lifeSize[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

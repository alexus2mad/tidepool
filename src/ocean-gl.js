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
// light gathers along the borders of slowly moving cells (two layers)
float caustic(vec2 p, float t) {
  float c = 0.0;
  for (int l = 0; l < 2; l++) {
    float sc = l == 0 ? 1.0 : 1.75;
    vec2 q = p * sc + float(l) * 7.31;
    vec2 i = floor(q), f = fract(q);
    float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 h = vec2(hash(i + g), hash(i + g + 31.7));
        vec2 o = 0.5 + 0.42 * sin(t * (0.55 + 0.45 * h) + 6.2831 * h);
        float d = length(g + o - f);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
      }
    }
    float e = d2 - d1;
    c += pow(1.0 - smoothstep(0.0, 0.2, e), 3.0) * (l == 0 ? 0.6 : 0.4);
  }
  return c;
}
vec4 ter(vec2 wp) { return texture(uTer, wp / (uTerSize * uCell)); }
float depthOf(vec4 t) { return t.r * 1.6 - 0.6; }
float sdfOf(vec4 t) { return t.b * 127.5 - 64.0; }

vec3 habColor(int h, float n1, float n2, float rip) {
  if (h == 1) return mix(vec3(0.74, 0.69, 0.53), vec3(0.86, 0.80, 0.62), clamp(rip * 0.55 + n2 * 0.35, 0.0, 1.0));
  if (h == 2) return mix(vec3(0.15, 0.33, 0.19), vec3(0.29, 0.50, 0.26), clamp(n1 * 0.7 + n2 * 0.4, 0.0, 1.0));
  if (h == 3) {
    vec3 a = mix(vec3(0.80, 0.42, 0.38), vec3(0.93, 0.68, 0.44), n1);
    return mix(a, vec3(0.58, 0.40, 0.68), smoothstep(0.58, 0.8, n2));
  }
  if (h == 4) return mix(vec3(0.36, 0.34, 0.31), vec3(0.50, 0.47, 0.42), n2);
  if (h == 5) return mix(vec3(0.20, 0.30, 0.19), vec3(0.33, 0.42, 0.25), n1);
  if (h == 6) return mix(vec3(0.25, 0.26, 0.22), vec3(0.33, 0.33, 0.28), n1);
  if (h == 8) return mix(vec3(0.40, 0.38, 0.35), vec3(0.52, 0.49, 0.44), n2);
  if (h == 7) return vec3(0.84, 0.77, 0.58);
  return mix(vec3(0.42, 0.45, 0.42), vec3(0.52, 0.53, 0.47), n1);
}
vec3 waterCol(float d) {
  vec3 shallow = vec3(0.22, 0.70, 0.69), mid = vec3(0.06, 0.38, 0.51), deep = vec3(0.025, 0.16, 0.29), abyss = vec3(0.012, 0.06, 0.13);
  return d < 0.3 ? mix(shallow, mid, d / 0.3) : d < 0.65 ? mix(mid, deep, (d - 0.3) / 0.35) : mix(deep, abyss, clamp((d - 0.65) / 0.35, 0.0, 1.0));
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uView.y * uScale - gl_FragCoord.y) / uScale;
  vec2 wp = (css - uCenter) / uCam.z + uCam.xy;
  vec2 suv = css / uView;
  float vig = 1.0 - 0.28 * pow(length(suv - 0.5) * 1.25, 2.4);
  // beyond the sea: the margin of the chart
  if (wp.x < 0.0 || wp.y < 0.0 || wp.x > uWorld.x || wp.y > uWorld.y) {
    float n = vnoise(css * 0.5) * 0.012;
    outColor = vec4(vec3(0.018, 0.04, 0.058) + n, 1.0);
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
    float sd = sdfOf(t);
    // habitat colours, blended between the four nearest cells, edges roughened by noise
    vec2 jit = (vec2(vnoise(wp * 0.035), vnoise(wp * 0.035 + 17.0)) - 0.5) * uCell * 5.0 + (vec2(vnoise(wp * 0.16 + 5.0), vnoise(wp * 0.16 + 41.0)) - 0.5) * uCell * 1.6;
    vec2 cp = (wp + jit) / uCell - 0.5;
    ivec2 c0 = ivec2(floor(cp));
    vec2 fr = fract(cp);
    ivec2 lim = ivec2(uTerSize) - 1;
    float n1 = vnoise(wp * 0.07) * 0.65 + vnoise(wp * 0.21) * 0.35;
    float n2 = vnoise(wp * 0.2) * 0.75 + vnoise(wp * 0.62) * 0.25;
    float rip = 0.5 + 0.5 * sin(dot(wp, vec2(0.21, 0.13)) + 4.0 * vnoise(wp * 0.012));
    vec3 hc = vec3(0.0);
    for (int k = 0; k < 4; k++) {
      ivec2 o = ivec2(k & 1, k >> 1);
      ivec2 cc = clamp(c0 + o, ivec2(0), lim);
      int h = int(texelFetch(uTer, cc, 0).g * 255.0 + 0.5);
      float wgt = (o.x == 1 ? fr.x : 1.0 - fr.x) * (o.y == 1 ? fr.y : 1.0 - fr.y);
      hc += habColor(h, n1, n2, rip) * wgt;
    }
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
      vec3 scrub = mix(vec3(0.36, 0.47, 0.27), vec3(0.50, 0.55, 0.32), n1);
      vec3 rock = mix(vec3(0.47, 0.44, 0.40), vec3(0.62, 0.58, 0.52), n2);
      col = mix(sand, scrub, smoothstep(0.03, 0.09, h + (n1 - 0.5) * 0.03));
      col = mix(col, rock, smoothstep(0.22, 0.42, h + (n2 - 0.5) * 0.06));
      col *= lit;
      // wet sand at the waterline
      col = mix(col * 0.78, col, smoothstep(0.0, 0.012, h));
    } else {
      vec3 floorCol = hc;
      vec4 life = texture(uLife, (wp + (vec2(n1, n2) - 0.5) * 26.0) / uLifeSize);
      float alg = clamp(life.g * 2.2, 0.0, 1.0);
      float bare = hc.g > hc.r ? 1.0 - smoothstep(0.02, 0.2, life.g) : 0.0;
      floorCol = mix(floorCol, vec3(0.55, 0.53, 0.42) * (0.8 + 0.3 * n2), bare * 0.7);
      floorCol = mix(floorCol, mix(vec3(0.16, 0.36, 0.17), vec3(0.36, 0.52, 0.2), n2), alg * (0.25 + 0.3 * n1));
      floorCol = mix(floorCol, vec3(0.34, 0.27, 0.19), clamp(life.b * 0.7, 0.0, 0.45));
      if (sd < 0.0) {
        // a submerged boulder: lit from the north-west, darker in its cracks
        vec3 nrm = normalize(vec3(-sx, -sy, 3.2));
        float lit = 0.55 + 0.6 * max(0.0, dot(nrm, normalize(vec3(-0.6, -0.7, 0.7))));
        floorCol = mix(vec3(0.38, 0.36, 0.33), vec3(0.50, 0.48, 0.43), n2) * lit;
      } else {
        // contact shadow at the foot of rocks and shores
        floorCol *= 0.62 + 0.38 * smoothstep(0.0, 14.0, sd);
      }
      float sun = 0.5 + 0.5 * uLight;
      float absorb = 1.0 - exp(-3.6 * (d + 0.04));
      col = mix(floorCol * sun, waterCol(d), absorb);
      // plankton: a green haze in the water, in wisps; algae show faintly even through deep water
      float bloom = clamp(life.r * 1.25, 0.0, 1.0);
      col = mix(col, vec3(0.30, 0.62, 0.40) * (0.55 + 0.45 * uLight), bloom * bloom * (0.32 + 0.4 * n1));
      col = mix(col, vec3(0.12, 0.30, 0.22), alg * smoothstep(0.35, 0.7, d) * 0.45);
      // caustics in the sunlit shallows
      float cs = pow(max(0.0, 1.0 - d * 1.5), 3.0) * uLight;
      if (cs > 0.003) col += vec3(0.55, 0.75, 0.72) * caustic(wp * 0.018, uTime * 0.9) * 0.3 * cs;
      // surf where the sea meets the land
      float near = 1.0 - smoothstep(0.0, 10.0, sd);
      float shallowShore = 1.0 - smoothstep(0.02, 0.1, d);
      float foam = near * shallowShore * (0.45 + 0.55 * sin(sd * 1.3 - uTime * 1.7 + n1 * 7.0));
      col = mix(col, vec3(0.9, 0.96, 0.97), clamp(foam, 0.0, 1.0) * (0.35 + 0.35 * uLight));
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
  // temperature (a layer): cold blue, hot red
  if (uShowTemp > 0.5) {
    float tt = texture(uTemp, wp / uWorld).r;
    vec3 tc = tt < 0.45 ? mix(vec3(0.15, 0.35, 0.95), vec3(0.5, 0.8, 0.9), tt / 0.45) : mix(vec3(0.95, 0.85, 0.45), vec3(0.95, 0.22, 0.12), (tt - 0.45) / 0.55);
    col = mix(col, tc, 0.42);
  }
  outColor = vec4(col * vig, 1.0);
}`;

export class OceanGL {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('no WebGL2');
    this.gl = gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ['uView', 'uScale', 'uCam', 'uCenter', 'uWorld', 'uTime', 'uLight', 'uDusk', 'uOcean', 'uTer', 'uTerSize', 'uCell', 'uTemp', 'uLife', 'uLifeSize', 'uShowTemp', 'uContours']) this.u[n] = gl.getUniformLocation(p, n);
    this.terTex = this.makeTex();
    this.tempTex = this.makeTex();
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
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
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
  resize(cssW, cssH, scale) {
    const w = Math.max(1, Math.round(cssW * scale)), h = Math.max(1, Math.round(cssH * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.cssW = cssW;
    this.cssH = cssH;
    this.scale = scale;
  }
  draw(s) {
    if (this.lost) return false;
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.uniform2f(u.uView, this.cssW, this.cssH);
    gl.uniform1f(u.uScale, this.scale);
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
    gl.uniform2f(u.uLifeSize, this.lifeSize[0], this.lifeSize[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }
}

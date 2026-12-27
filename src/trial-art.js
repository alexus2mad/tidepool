// One still patch of water for both tanks and every replay. As in the sea
// shader, the light gathers where neighbouring rays land close together.
let water;
function makeWater() {
  const tile = document.createElement('canvas');
  const w = tile.width = 300, h = tile.height = 200;
  const ctx = tile.getContext('2d'), image = ctx.createImageData(w, h);
  const rays = new Float32Array(w * h);
  for (let y = -16; y < h + 16; y += 0.5) {
    for (let x = -16; x < w + 16; x += 0.5) {
      const a = Math.cos(0.09 * x + 0.06 * y), b = Math.cos(0.05 * x - 0.16 * y + 2);
      const c = Math.cos(0.14 * x - 0.04 * y + 4), d = Math.cos(0.11 * x + 0.23 * y);
      const u = x + 5 * a + b + 3 * c + d, v = y + 3 * a - 4 * b - c + 2 * d;
      if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) continue;
      const i = Math.floor(u), j = Math.floor(v), k = i + j * w;
      const dx = u - i, dy = v - j;
      rays[k] += (1 - dx) * (1 - dy);
      rays[k + 1] += dx * (1 - dy);
      rays[k + w] += (1 - dx) * dy;
      rays[k + w + 1] += dx * dy;
    }
  }
  for (let i = 0; i < rays.length; i++) {
    const x = i % w, y = Math.floor(i / w);
    const sun = (1 - 0.45 * x / w) * (1 - 0.86 * y / h);
    const light = sun * (1 + 0.045 * Math.sin(0.11 * x - 0.055 * y) + 0.024 * Math.min(16, rays[i]));
    image.data[4 * i] = 5 + 10 * light;
    image.data[4 * i + 1] = 29 + 44 * light;
    image.data[4 * i + 2] = 49 + 42 * light;
    image.data[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return tile;
}

// Sample in trial ticks, not frames. A single tapered ribbon stays smooth
// through a turn, even if the fish doubles back over its own track.
const WAKE = 48;
function wake(ctx, c, s, tick) {
  const path = s.path;
  if (c.heldBy) {
    path.length = 0;
    return;
  }
  while (path.length && tick - path[0].t > WAKE) path.shift();
  if (!path.length || tick - path[path.length - 1].t >= 3) path.push({ x: c.x, y: c.y, t: tick });
  if (path.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y);
  for (let i = path.length - 1; i >= 0; i--) {
    const p = path[i], a = path[i - 1] || p, b = path[i + 1] || c;
    const dx = b.x - a.x, dy = b.y - a.y;
    const taper = Math.min(1 - (tick - p.t) / WAKE, (p.t - path[0].t) / 12);
    const width = (s.hunter ? 2.4 : 1.9) * taper;
    const scale = width / Math.max(1, Math.hypot(dx, dy));
    p.nx = -dy * scale;
    p.ny = dx * scale;
    ctx.lineTo(p.x + p.nx, p.y + p.ny);
  }
  for (const p of path) ctx.lineTo(p.x - p.nx, p.y - p.ny);
  ctx.closePath();
  ctx.fillStyle = s.hunter ? '#ff996e' : '#75eddb';
  ctx.globalAlpha = s.hunter ? 0.35 : 0.4 + 0.2 * s.school;
  ctx.fill();
  ctx.globalAlpha = 1;
}

// At phone size the whole fish may be ten pixels long. Keep the bright
// shoulder, paired eyes and fork legible, with a longer nose on hunters.
const MAGNIFY = 2.2;
function fish(ctx, c, s) {
  const r = c.radius * MAGNIFY, hunt = s.hunter;
  const nose = hunt ? 2.05 : 1.45, root = hunt ? -1.9 : -1.55;
  const bend = s.turn + 0.32 * s.effort * Math.sin(s.phase);
  const swing = 0.55 * s.turn + 0.54 * s.effort * Math.sin(s.phase - 0.9);
  const span = hunt ? 0.98 : 0.75;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(c.angle);
  ctx.scale(r, r);
  ctx.globalAlpha = c.heldBy ? 0.42 : 1;
  ctx.fillStyle = hunt ? '#ff986b' : '#60cfbf';
  ctx.beginPath();
  ctx.save();
  ctx.translate(root, bend);
  ctx.rotate(-swing);
  ctx.moveTo(0.14, -0.12);
  ctx.quadraticCurveTo(-0.39, -0.22, -1.06, -span);
  ctx.quadraticCurveTo(-0.15, 0, -1.06, span);
  ctx.quadraticCurveTo(-0.39, 0.22, 0.14, 0.12);
  ctx.closePath();
  ctx.restore();
  for (const side of [-1, 1]) {
    ctx.moveTo(0.56, side * 0.39);
    ctx.quadraticCurveTo(0.23, side * 0.95, -0.56, side * 1.06);
    ctx.lineTo(-0.18, side * 0.38);
  }
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(nose, 0);
  ctx.bezierCurveTo(1.12, -0.89, 0.02, -0.82, root, bend - 0.1);
  ctx.lineTo(root, bend + 0.1);
  ctx.bezierCurveTo(0.02, 0.82, 1.12, 0.89, nose, 0);
  ctx.closePath();
  ctx.fillStyle = hunt ? '#ff795d' : '#54d8be';
  ctx.strokeStyle = hunt ? '#943e39' : '#0b696c';
  ctx.lineWidth = 0.14;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();

  // The silver stripe brightens for the largest measured school.
  ctx.fillStyle = hunt ? '#ffe2a1' : '#edfff0';
  ctx.globalAlpha *= hunt ? 0.72 : 0.38 + 0.58 * s.school;
  ctx.beginPath();
  ctx.moveTo(nose - 0.16, 0);
  ctx.bezierCurveTo(0.82, -0.64, -0.36, -0.34, root, bend);
  ctx.bezierCurveTo(-0.38, -0.12, 0.52, 0.49, nose - 0.16, 0);
  ctx.fill();
  ctx.globalAlpha = c.heldBy ? 0.42 : 1;
  ctx.fillStyle = hunt ? '#502f31' : '#08384a';
  const eye = hunt ? 1.15 : 0.91;
  ctx.beginPath();
  ctx.arc(eye, -0.24, 0.13, 0, Math.PI * 2);
  ctx.moveTo(eye + 0.13, 0.24);
  ctx.arc(eye, 0.24, 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Resample the food for the donor's main feeding guild on a tiny tile.
// Both plates show the live field, including patches already grazed away.
function foodMap(trial) {
  const { fields: f, W, H } = trial.world, mouth = trial.prey[0].genome.mouth ?? 0.5;
  const [layer, full] = mouth < 1 / 3 ? [f.P, 7] : mouth < 2 / 3 ? [f.A, 22] : [f.D, 15];
  const tile = document.createElement('canvas');
  tile.width = f.C;
  tile.height = f.R;
  const brush = tile.getContext('2d'), data = brush.createImageData(f.C, f.R);
  let last = -10;
  return (ctx, tick) => {
    if (tick - last >= 4) {
      last = tick;
      for (let k = 0, j = 0; k < layer.length; k++, j += 4) {
        data.data[j] = 130;
        data.data[j + 1] = 211;
        data.data[j + 2] = 130;
        const i = k % f.C, y = Math.floor(k / f.C);
        const edge = Math.min(i, y, f.C - 1 - i, f.R - 1 - y, 2) / 2;
        data.data[j + 3] = 62 * edge * Math.min(1, layer[k] / full);
      }
      brush.putImageData(data, 0, 0);
    }
    ctx.drawImage(tile, 0, 0, W, H);
  };
}

export function trialArt(canvas, trial) {
  const ctx = canvas.getContext('2d'), w = trial.world;
  const food = trial.foraging && foodMap(trial);
  const scale = (canvas.height - 44) / w.H;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const swimmers = new Map();
  water ??= makeWater();
  let last = 0;
  return (zoom = 1) => {
    const tick = trial.elapsed, dt = tick - last;
    const ease = 1 - Math.exp(-dt / 5), still = reduced.matches;
    last = tick;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(water, 0, 0, canvas.width, canvas.height);
    const factor = scale * zoom;
    ctx.setTransform(factor, 0, 0, factor, (canvas.width - factor * w.W) / 2, (canvas.height - factor * w.H) / 2);
    if (food) food(ctx, tick);
    for (const c of w.creatures) {
      let s = swimmers.get(c.id);
      if (!s) {
        s = { hunter: c.genome.diet > 0.3, path: [], phase: c.phase, effort: 0, turn: 0, school: 0 };
        swimmers.set(c.id, s);
      }
      const member = trial.meter?.members.includes(c.id) ?? false;
      s.school = c.heldBy ? 0 : s.school + (Number(member) - s.school) * ease;
      s.turn += (Math.max(-0.55, Math.min(0.55, c.turn * 4)) - s.turn) * ease;
      s.effort += ((still ? 0 : c.thrust) - s.effort) * ease;
      // Distance per beat is about two thirds of a drawn body length.
      const stride = 0.67 * c.radius * MAGNIFY * (s.hunter ? 5 : 4);
      s.phase += dt * Math.min(0.36, 2 * Math.PI * Math.hypot(c.vx, c.vy) / stride);
      wake(ctx, c, s, tick);
    }
    // Keep every track below every silhouette, including at crossings.
    for (const c of w.creatures) fish(ctx, c, swimmers.get(c.id));
  };
}

// The almanac: a small dial where the sun (or the moon) travels over the
// horizon, in a sky coloured by the hour, and words for the time and season.
const TAU = Math.PI * 2;

// 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight
export function partOfDay(p) {
  if (p < 0.04 || p > 0.97) return 'Dawn';
  if (p < 0.19) return 'Morning';
  if (p < 0.31) return 'Noon';
  if (p < 0.46) return 'Afternoon';
  if (p < 0.54) return 'Dusk';
  if (p < 0.66) return 'Evening';
  if (p < 0.86) return 'Night';
  return 'Before dawn';
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function drawAlmanac(canvas, p, light) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h - 4, R = Math.min(w / 2 - 3, h - 7);
  // the sky, by the light
  const night = [12, 22, 44], day = [72, 150, 190], warm = [222, 130, 84];
  const dusk = 1 - Math.abs(2 * light - 1);
  const top = mix(mix(night, day, light), warm, dusk * 0.35);
  const low = mix(mix(night, [40, 90, 120], light), warm, dusk * 0.8);
  const g = ctx.createLinearGradient(0, cy - R, 0, cy);
  g.addColorStop(0, rgb(top));
  g.addColorStop(1, rgb(low));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();
  // stars at night
  if (light < 0.5) {
    ctx.fillStyle = `rgba(230,240,255,${(0.5 - light) * 1.4})`;
    for (const [sx, sy] of [[-0.5, 0.45], [-0.18, 0.75], [0.25, 0.55], [0.55, 0.3], [0.05, 0.3], [-0.7, 0.2]]) {
      ctx.fillRect(cx + sx * R, cy - sy * R, 1.2, 1.2);
    }
  }
  // the sun by day, the moon by night, on their arcs
  const isSun = p < 0.5;
  const q = isSun ? p / 0.5 : (p - 0.5) / 0.5;
  const ang = Math.PI + q * Math.PI;
  const bx = cx + Math.cos(ang) * R * 0.78, by = cy + Math.sin(ang) * R * 0.78;
  if (isSun) {
    const sg = ctx.createRadialGradient(bx, by, 0, bx, by, 9);
    sg.addColorStop(0, 'rgba(255,228,150,0.9)');
    sg.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(bx, by, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe39a';
    ctx.beginPath();
    ctx.arc(bx, by, 4, 0, TAU);
    ctx.fill();
  } else {
    ctx.fillStyle = '#dfe8f0';
    ctx.beginPath();
    ctx.arc(bx, by, 3.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgb(top);
    ctx.beginPath();
    ctx.arc(bx + 1.8, by - 1, 3.2, 0, TAU);
    ctx.fill();
  }
  // the horizon: the sea's surface
  ctx.strokeStyle = 'rgba(160,214,220,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - R - 2, cy + 0.5);
  ctx.lineTo(cx + R + 2, cy + 0.5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,214,220,0.22)';
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI, TAU);
  ctx.stroke();
}

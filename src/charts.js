import { INPUT_LABELS, OUTPUT_LABELS, N_IN, N_HID, N_OUT, inputWeight, outputWeight } from './brain.js';

function fit(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: r.width, h: r.height };
}

// Stream graph ("river of life"): each band is one species; its thickness is population.
export class SpeciesRiver {
  constructor(canvas) {
    this.canvas = canvas;
    this.layout = null;
  }

  draw(world, hoverSpecies) {
    const { ctx, w, h } = fit(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const hist = world.history;
    if (hist.length < 2) {
      ctx.fillStyle = 'rgba(200,230,240,0.35)';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('The river of life fills in as time passes…', 12, h / 2 + 4);
      this.layout = null;
      return;
    }

    // collect species that ever reached a meaningful size, ordered by birth (id)
    const peak = new Map();
    let maxPop = 1;
    for (const s of hist) {
      let total = 0;
      for (let k = 0; k < s.sp.length; k += 2) {
        const id = s.sp[k];
        const n = s.sp[k + 1];
        total += n;
        if ((peak.get(id) || 0) < n) peak.set(id, n);
      }
      if (total > maxPop) maxPop = total;
    }
    const ids = [...peak.keys()].filter((id) => peak.get(id) >= 4).sort((a, b) => a - b);
    const idIndex = new Map(ids.map((id, i) => [id, i]));
    const N = hist.length;
    const S = ids.length;

    // counts[i][j]
    const counts = new Float32Array(N * S);
    const totals = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const sp = hist[i].sp;
      for (let k = 0; k < sp.length; k += 2) {
        const j = idIndex.get(sp[k]);
        if (j !== undefined) {
          counts[i * S + j] = sp[k + 1];
          totals[i] += sp[k + 1];
        }
      }
    }

    const padY = 6;
    const scaleY = (h - padY * 2) / maxPop;
    const xs = (i) => (i / (N - 1)) * w;
    const base = new Float32Array(N);
    for (let i = 0; i < N; i++) base[i] = h / 2 - (totals[i] * scaleY) / 2;

    const bands = [];
    const lower = new Float32Array(base);
    for (let j = 0; j < S; j++) {
      const id = ids[j];
      const sp = world.species.get(id);
      let first = -1, last = -1;
      for (let i = 0; i < N; i++) {
        if (counts[i * S + j] > 0) {
          if (first < 0) first = i;
          last = i;
        }
      }
      const top = new Float32Array(N);
      for (let i = 0; i < N; i++) top[i] = lower[i] + counts[i * S + j] * scaleY;
      if (first >= 0) {
        const f0 = Math.max(0, first - 1);
        const l1 = Math.min(N - 1, last + 1);
        ctx.beginPath();
        ctx.moveTo(xs(f0), lower[f0]);
        for (let i = f0; i <= l1; i++) ctx.lineTo(xs(i), top[i]);
        for (let i = l1; i >= f0; i--) ctx.lineTo(xs(i), lower[i]);
        ctx.closePath();
        const hue = sp ? sp.hue : 200;
        const alive = sp && sp.extinct === null;
        const dim = hoverSpecies !== null && hoverSpecies !== id;
        ctx.fillStyle = `hsla(${hue},${alive ? 70 : 45}%,${alive ? 58 : 45}%,${dim ? 0.18 : alive ? 0.92 : 0.6})`;
        ctx.fill();
      }
      bands.push({ id, lower: new Float32Array(lower), top });
      lower.set(top);
    }
    this.layout = { bands, N, w, h };

    // time axis
    ctx.fillStyle = 'rgba(200,230,240,0.45)';
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`t=${hist[N - 1].tick.toLocaleString()}`, w - 4, h - 3);
    ctx.textAlign = 'left';
    ctx.fillText(`t=${hist[0].tick.toLocaleString()}`, 4, h - 3);
  }

  speciesAt(x, y) {
    const L = this.layout;
    if (!L) return null;
    const i = Math.round((x / L.w) * (L.N - 1));
    if (i < 0 || i >= L.N) return null;
    for (const b of L.bands) if (y >= b.lower[i] && y <= b.top[i] && b.top[i] > b.lower[i]) return b.id;
    return null;
  }
}

// Live view of a creature's neural network.
export function drawBrain(canvas, c, hue) {
  const { ctx, w, h } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  if (!c) return;
  const wts = c.genome.w;
  const labelW = 62;
  const colX = [labelW + 6, w * 0.6, w - 58];
  const ys = (n, i) => 8 + ((h - 16) * (i + 0.5)) / n;

  const act = (v) => {
    const a = Math.min(1, Math.abs(v));
    return v >= 0 ? `rgba(120,230,255,${0.15 + a * 0.85})` : `rgba(255,140,110,${0.15 + a * 0.85})`;
  };

  // edges input->hidden, weighted by signal flowing through them
  for (let hI = 0; hI < N_HID; hI++) {
    for (let i = 0; i < N_IN; i++) {
      const wt = inputWeight(wts, i, hI);
      const sig = wt * c.input[i];
      const a = Math.min(0.9, Math.abs(sig) * 0.6);
      if (a < 0.03) continue;
      ctx.strokeStyle = sig >= 0 ? `rgba(120,230,255,${a})` : `rgba(255,140,110,${a})`;
      ctx.lineWidth = 0.5 + Math.min(2, Math.abs(wt));
      ctx.beginPath();
      ctx.moveTo(colX[0], ys(N_IN, i));
      ctx.lineTo(colX[1], ys(N_HID, hI));
      ctx.stroke();
    }
  }
  for (let o = 0; o < N_OUT; o++) {
    for (let hI = 0; hI < N_HID; hI++) {
      const wt = outputWeight(wts, hI, o);
      const sig = wt * c.hid[hI];
      const a = Math.min(0.9, Math.abs(sig) * 0.6);
      if (a < 0.03) continue;
      ctx.strokeStyle = sig >= 0 ? `rgba(120,230,255,${a})` : `rgba(255,140,110,${a})`;
      ctx.lineWidth = 0.5 + Math.min(2, Math.abs(wt));
      ctx.beginPath();
      ctx.moveTo(colX[1], ys(N_HID, hI));
      ctx.lineTo(colX[2], ys(N_OUT, o));
      ctx.stroke();
    }
  }
  ctx.lineWidth = 1;

  const node = (x, y, v, r) => {
    ctx.fillStyle = act(v);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
  };

  ctx.font = '9.5px ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < N_IN; i++) {
    const y = ys(N_IN, i);
    node(colX[0], y, c.input[i], 3.5);
    ctx.fillStyle = 'rgba(200,230,240,0.6)';
    ctx.textAlign = 'right';
    ctx.fillText(INPUT_LABELS[i], colX[0] - 7, y);
  }
  for (let i = 0; i < N_HID; i++) node(colX[1], ys(N_HID, i), c.hid[i], 4.5);
  for (let o = 0; o < N_OUT; o++) {
    const y = ys(N_OUT, o);
    node(colX[2], y, c.out[o], 6);
    ctx.fillStyle = `hsl(${hue},70%,75%)`;
    ctx.textAlign = 'left';
    ctx.fillText(OUTPUT_LABELS[o], colX[2] + 10, y);
  }
}

export function sparkline(canvas, values, color) {
  const { ctx, w, h } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  if (values.length < 2) return;
  let max = 1;
  for (const v of values) if (v > max) max = v;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - 2 - (v / max) * (h - 4);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

import { tint } from './color.js?v=202612262339';
import { INPUT_LABELS, INPUT_GROUPS, INPUT_GROUP_NAMES, OUTPUT_LABELS, N_IN, N_HID, N_OUT, inputWeight, outputWeight } from './brain.js?v=202612262339';
import { INSTINCTS } from './probe.js?v=202612262339';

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

const MARK_STYLE = {
  meteor: { glyph: '☄', color: '#ffb86b' },
  eruption: { glyph: '▲', color: '#ff8a4c' },
  plague: { glyph: '✷', color: '#c4dc5a' },
  crash: { glyph: '▼', color: '#ff7a6b' },
  milestone: { glyph: '★', color: '#ffe17a' },
};

// Legends in as many columns as their lines need to stay readable.
function legendGrid(w, h, n, colW) {
  const rows = Math.max(1, Math.floor((h - 6) / 13.5));
  const cols = Math.max(1, Math.min(Math.ceil(n / rows), Math.floor((w * 0.5) / colW)));
  const x0 = w - cols * colW;
  return { x0, plotW: x0 - 14, at: (k) => (k < rows * cols ? { x: x0 + Math.floor(k / rows) * colW, y: 9 + (k % rows) * Math.min(18, (h - 6) / rows) } : null) };
}
function legendLine(ctx, at, colW, color, label, value, off) {
  ctx.globalAlpha = off ? 0.42 : 1;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(at.x + 4, at.y, off ? 2 : 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '12px "Alegreya Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(214,234,240,0.85)';
  ctx.fillText(label, at.x + 13, at.y);
  ctx.fillStyle = '#e8f6f8';
  ctx.textAlign = 'right';
  ctx.fillText(value, at.x + colW - 16, at.y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
}
// the legend entry under the pointer, if any
function legendHit(L, x, y) {
  if (!L || !L.legend) return null;
  for (const e of L.legend) if (Math.abs(e.y - y) < 7.5 && x >= e.x && x < e.x + L.colW) return e.key;
  return null;
}

// Notable moments drawn along the top edge of a time axis.
export function drawMarks(ctx, world, t0, t1, xOf, h) {
  if (!world.marks || t1 <= t0) return [];
  const placed = [];
  ctx.font = '11px "Alegreya Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const m of world.marks) {
    if (m.tick < t0 || m.tick > t1) continue;
    const st = MARK_STYLE[m.kind] || MARK_STYLE.milestone;
    const x = xOf(m.tick);
    ctx.strokeStyle = st.color;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.moveTo(x, 11);
    ctx.lineTo(x, h);
    ctx.stroke();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = st.color;
    ctx.fillText(st.glyph, x, 0);
    ctx.globalAlpha = 1;
    placed.push({ x, m });
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return placed;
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
      ctx.font = '12.5px "Alegreya Sans", system-ui, sans-serif';
      ctx.fillText('The river of life fills in as time passes…', 12, h / 2 + 4);
      this.layout = null;
      return;
    }

    // history entries list species as (id, count, hue) triplets; older saves as (id, count) pairs
    const rows = hist.map((s) => {
      if (s.s3) return s.s3;
      const out = [];
      const sp = s.sp || [];
      for (let k = 0; k < sp.length; k += 2) out.push(sp[k], sp[k + 1], world.species.get(sp[k])?.hue ?? 200);
      return out;
    });
    // collect species that ever reached a meaningful size, ordered by birth (id)
    const peak = new Map();
    const hueOf = new Map();
    let maxPop = 1;
    for (const r of rows) {
      let total = 0;
      for (let k = 0; k < r.length; k += 3) {
        const id = r[k];
        const n = r[k + 1];
        total += n;
        if ((peak.get(id) || 0) < n) peak.set(id, n);
        hueOf.set(id, r[k + 2]);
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
      const r = rows[i];
      for (let k = 0; k < r.length; k += 3) {
        const j = idIndex.get(r[k]);
        if (j !== undefined) {
          counts[i * S + j] = r[k + 1];
          totals[i] += r[k + 1];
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
        const hue = sp ? sp.hue : hueOf.get(id) ?? 200; // forgotten species keep their colour
        const alive = sp && sp.extinct === null;
        const dim = hoverSpecies !== null && hoverSpecies !== id;
        ctx.fillStyle = tint(hue, alive ? 0.72 : 0.5, alive ? 0.11 : 0.05, dim ? 0.16 : alive ? 0.95 : 0.65);
        ctx.fill();
      }
      bands.push({ id, lower: new Float32Array(lower), top });
      lower.set(top);
    }
    const marks = drawMarks(ctx, world, hist[0].tick, hist[N - 1].tick, (t) => ((t - hist[0].tick) / Math.max(1, hist[N - 1].tick - hist[0].tick)) * w, h);
    this.layout = { bands, N, w, h, marks };

    // time axis
    ctx.fillStyle = 'rgba(200,230,240,0.45)';
    ctx.font = '11px "Alegreya Sans", system-ui, sans-serif';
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
export function markAt(layout, x, y) {
  if (!layout || !layout.marks || y > 16) return null;
  let best = null;
  let bd = 7;
  for (const p of layout.marks) {
    const d = Math.abs(p.x - x);
    if (d < bd) {
      bd = d;
      best = p.m;
    }
  }
  return best;
}

export function drawBrain(canvas, c, hue) {
  const { ctx, w, h } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  if (!c) return;
  const wts = c.w || c.genome.w; // the live brain, including anything it has learned
  const labelW = 62;
  const extra = c.genome.extra;
  const left = labelW + 6, right = w - 58;
  const colX = [left, extra ? left + (right - left) * 0.40 : w * 0.6, right];
  const second = left + (right - left) * 0.71;
  const ys = (n, i) => 8 + ((h - 16) * (i + 0.5)) / n;
  // inputs are drawn in groups (food, peer, threat, prey, self, kin, mate & body)
  const gap = 7;
  const inY = new Float32Array(N_IN);
  const reads = c.samples && c.genome.ear != null;
  const step = (h - 16 - (reads ? 16 : 0) - gap * (INPUT_GROUPS.length - 1)) / N_IN;
  {
    let i = 0;
    let y = 8 + step / 2;
    for (const n of INPUT_GROUPS) {
      for (let k = 0; k < n; k++, i++) inY[i] = y + k * step;
      y += n * step + gap;
    }
  }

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
      ctx.moveTo(colX[0], inY[i]);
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

  ctx.font = '10.5px "Alegreya Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  // label each input when there is room, otherwise each group of senses
  const roomy = step >= 9;
  for (let i = 0; i < N_IN; i++) {
    const y = inY[i];
    node(colX[0], y, c.input[i], roomy ? 3.2 : 2.6);
    if (!roomy) continue;
    ctx.fillStyle = 'rgba(200,230,240,0.6)';
    ctx.textAlign = 'right';
    ctx.fillText(INPUT_LABELS[i], colX[0] - 7, y);
  }
  if (!roomy) {
    ctx.textAlign = 'right';
    ctx.strokeStyle = 'rgba(200,230,240,0.25)';
    let i = 0;
    INPUT_GROUPS.forEach((n, g) => {
      const y0 = inY[i], y1 = inY[i + n - 1];
      ctx.beginPath();
      ctx.moveTo(colX[0] - 6, y0 - 1);
      ctx.lineTo(colX[0] - 6, y1 + 1);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200,230,240,0.65)';
      ctx.fillText(INPUT_GROUP_NAMES[g], colX[0] - 10, (y0 + y1) / 2);
      i += n;
    });
  }
  if (reads) {
    const y = h - 10;
    ctx.fillStyle = 'rgba(200,230,240,0.85)';
    ctx.textAlign = 'right';
    ctx.fillText('forecast', left - 10, y);
    ctx.strokeStyle = act(c.estimate);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(colX[1], ys(N_HID, c.genome.ear));
    ctx.stroke();
    ctx.lineWidth = 1;
    node(left, y, c.estimate, 3.4);
  }
  if (extra) {
    // These paths supplement the direct connections. Keep even quiet
    // pathways traceable, including units with a very small initial gain.
    const wire = (x0, y0, x1, y1, signal) => {
      const dx = (x1 - x0) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(x0 + dx, y0, x1 - dx, y1, x1, y1);
      ctx.strokeStyle = 'rgba(3,21,31,0.7)';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.strokeStyle = act(signal);
      ctx.lineWidth = 1.1 + Math.min(1, Math.abs(signal));
      ctx.stroke();
    };
    for (let i = 0; i < extra.length; i++) {
      const e = extra[i], y = ys(extra.length, i);
      wire(colX[1], ys(N_HID, e.a), second, y, c.hid[e.a] * e.u);
      wire(colX[1], ys(N_HID, e.b), second, y, c.hid[e.b] * e.v);
      wire(second, y, right, ys(N_OUT, e.out), c.hid[N_HID + i] * e.weight);
    }
    ctx.lineWidth = 1;
    for (let i = 0; i < extra.length; i++) {
      const y = ys(extra.length, i);
      ctx.beginPath();
      ctx.moveTo(second, y - 6);
      ctx.lineTo(second + 6, y);
      ctx.lineTo(second, y + 6);
      ctx.lineTo(second - 6, y);
      ctx.closePath();
      ctx.fillStyle = '#061e29';
      ctx.fill();
      ctx.fillStyle = act(c.hid[N_HID + i]);
      ctx.fill();
      ctx.strokeStyle = '#f0d7a0';
      ctx.stroke();
    }
  }
  for (let i = 0; i < N_HID; i++) node(colX[1], ys(N_HID, i), c.hid[i], 4.5);
  for (let o = 0; o < N_OUT; o++) {
    const y = ys(N_OUT, o);
    node(colX[2], y, c.out[o], 6);
    ctx.fillStyle = tint(hue, 0.82, 0.1);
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

// Phylogenetic tree: each species is a horizontal line from its birth to its
// extinction (or now); a vertical tick joins it to the species it split from.
export class TreeOfLife {
  constructor(canvas) {
    this.canvas = canvas;
    this.layout = null;
  }

  draw(world, hoverSpecies) {
    const { ctx, w, h } = fit(this.canvas);
    ctx.clearRect(0, 0, w, h);
    let nodes = [...world.species.values()].filter((s) => s.peak >= 6);
    // Too many rows to read? Keep every living lineage plus its ancestry,
    // then fill the remaining rows with the most successful extinct species.
    const maxRows = Math.max(8, Math.floor((h - 12) / 3.5));
    if (nodes.length > maxRows) {
      const all = new Map(nodes.map((s) => [s.id, s]));
      const keep = new Set();
      for (const s of nodes) {
        if (s.extinct !== null) continue;
        let cur = s;
        while (cur && !keep.has(cur.id)) {
          keep.add(cur.id);
          let p = cur.parent;
          while (p !== null && !all.has(p)) p = world.species.get(p)?.parent ?? null;
          cur = p !== null ? all.get(p) : null;
        }
      }
      const rest = nodes.filter((s) => !keep.has(s.id)).sort((a, b) => b.peak - a.peak);
      for (const s of rest) {
        if (keep.size >= maxRows) break;
        keep.add(s.id);
      }
      nodes = nodes.filter((s) => keep.has(s.id));
    }
    if (!nodes.length) {
      ctx.fillStyle = 'rgba(200,230,240,0.35)';
      ctx.font = '12.5px "Alegreya Sans", system-ui, sans-serif';
      ctx.fillText('The tree of life grows as species establish themselves…', 12, h / 2 + 4);
      this.layout = null;
      return;
    }
    const byId = new Map(nodes.map((s) => [s.id, s]));
    const parentOf = (s) => {
      let p = s.parent;
      while (p !== null && !byId.has(p)) {
        const ps = world.species.get(p);
        p = ps ? ps.parent : null;
      }
      return p;
    };
    const kids = new Map();
    const roots = [];
    for (const s of nodes) {
      const p = parentOf(s);
      if (p === null) roots.push(s);
      else {
        if (!kids.has(p)) kids.set(p, []);
        kids.get(p).push(s);
      }
    }
    const order = [];
    const parentRow = new Map();
    const visit = (s, depth) => {
      order.push(s);
      const ch = (kids.get(s.id) || []).sort((a, b) => a.born - b.born);
      for (const c of ch) {
        parentRow.set(c.id, s.id);
        visit(c, depth + 1);
      }
    };
    roots.sort((a, b) => a.born - b.born).forEach((r) => visit(r, 0));

    const labelW = Math.min(150, w * 0.18);
    const t1 = Math.max(1, world.tick);
    const x = (t) => 6 + (t / t1) * (w - labelW - 12);
    const rowH = Math.min(9, (h - 12) / order.length);
    const rowOf = new Map();
    order.forEach((s, i) => rowOf.set(s.id, 6 + rowH * (i + 0.5)));
    const rows = [];

    // connectors first
    ctx.lineWidth = 1;
    for (const s of order) {
      const pid = parentRow.get(s.id);
      if (pid === undefined) continue;
      const dim = hoverSpecies !== null && hoverSpecies !== s.id && hoverSpecies !== pid;
      ctx.strokeStyle = tint(s.hue, 0.66, 0.07, dim ? 0.12 : 0.45);
      ctx.beginPath();
      ctx.moveTo(x(s.born), rowOf.get(pid));
      ctx.lineTo(x(s.born), rowOf.get(s.id));
      ctx.stroke();
    }
    for (const s of order) {
      const y = rowOf.get(s.id);
      const alive = s.extinct === null;
      const x0 = x(s.born);
      const x1 = x(alive ? world.tick : s.extinct);
      const dim = hoverSpecies !== null && hoverSpecies !== s.id;
      ctx.strokeStyle = tint(s.hue, alive ? 0.76 : 0.56, alive ? 0.12 : 0.06, dim ? 0.2 : alive ? 1 : 0.7);
      ctx.lineWidth = Math.max(1, Math.min(rowH * 0.8, alive ? 1.5 + s.count / 25 : 1 + s.peak / 60));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(Math.max(x0 + 1, x1), y);
      ctx.stroke();
      if (alive) {
        ctx.fillStyle = tint(s.hue, 0.8, 0.12);
        ctx.beginPath();
        ctx.arc(x1, y, Math.min(3, rowH * 0.5 + 1), 0, Math.PI * 2);
        ctx.fill();
      }
      rows.push({ id: s.id, y, x0, x1 });
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1;

    // labels for the living, where there is room
    ctx.font = 'italic 11.5px Alegreya, Georgia, serif';
    ctx.textBaseline = 'middle';
    let lastY = -99;
    const living = order.filter((s) => s.extinct === null).sort((a, b) => rowOf.get(a.id) - rowOf.get(b.id));
    for (const s of living) {
      const y = rowOf.get(s.id);
      if (y - lastY < 11) continue;
      lastY = y;
      ctx.fillStyle = tint(s.hue, 0.82, 0.1, hoverSpecies !== null && hoverSpecies !== s.id ? 0.3 : 0.95);
      ctx.fillText(s.name, x(world.tick) + 8, y);
    }
    const marks = drawMarks(ctx, world, 0, t1, x, h);
    this.layout = { rows, rowH, marks };
  }

  speciesAt(px, py) {
    const L = this.layout;
    if (!L) return null;
    let best = null;
    let bd = Math.max(4, L.rowH / 2 + 1);
    for (const r of L.rows) {
      const d = Math.abs(py - r.y);
      if (d < bd && px >= r.x0 - 6 && px <= r.x1 + 140) {
        bd = d;
        best = r.id;
      }
    }
    return best;
  }
}

// Trait drift: population means of key genes over time, each on its own scale.
export const TRAITS = [
  { key: 'size', label: 'adult body size', color: '#ffb86b', fmt: (v) => v.toFixed(2) },
  { key: 'sense', label: 'sense range', color: '#78e6ff', fmt: (v) => v.toFixed(0) },
  { key: 'diet', label: 'meat in diet', color: '#ff7a6b', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'mouth', label: 'mouth (0 filter, 1 sift)', color: '#7fe0b0', fmt: (v) => v.toFixed(2) },
  { key: 'speed', label: 'top speed', color: '#c3a6ff', fmt: (v) => v.toFixed(2) },
  { key: 'glow', label: 'signalling', color: '#fff17a', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'sex', label: 'births by mating', color: '#ff8fd0', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'tox', label: 'toxin resistance', color: '#d6e05a', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'learn', label: 'learning', color: '#8fb8ff', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'poison', label: 'poison', color: '#b8ff6a', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'armour', label: 'armour', color: '#9fb3c8', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'eyes', label: 'keen eyes', color: '#9fe3ff', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'memory', label: 'memory (slow neurons)', color: '#c8b6ff', fmt: (v) => v.toFixed(1) },
  { key: 'grow', label: 'food spent on growing', color: '#ffcf8f', fmt: (v) => `${Math.round(v * 100)}%` },
  { key: 'bigness', label: 'size, times adult', color: '#ffa36b', fmt: (v) => `${v.toFixed(2)}×` },
  { key: 'tOpt', label: 'liked temperature', color: '#ff9d5c', fmt: (v) => `${Math.round(2 + v * 38)}°C` },
];

export class TraitChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.hidden = new Set(['speed', 'glow', 'sense', 'tOpt']); // click the legend to show them
  }
  // clicking a legend entry toggles that line
  click(x, y) {
    const best = legendHit(this.layout, x, y);
    if (!best) return false;
    if (this.hidden.has(best)) this.hidden.delete(best);
    else this.hidden.add(best);
    return true;
  }
  draw(world) {
    const { ctx, w, h } = fit(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const hist = world.history.filter((s) => s.tr);
    if (hist.length < 2) {
      ctx.fillStyle = 'rgba(200,230,240,0.35)';
      ctx.font = '12.5px "Alegreya Sans", system-ui, sans-serif';
      ctx.fillText('Trait drift appears after a few hundred ticks…', 12, h / 2 + 4);
      return;
    }
    const N = hist.length;
    const t0 = hist[0].tick;
    const t1 = hist[N - 1].tick;
    const colW = 178;
    const grid = legendGrid(w, h, TRAITS.length, colW);
    const plotW = grid.plotW;
    const xT = (t) => ((t - t0) / Math.max(1, t1 - t0)) * plotW;

    // winters shaded
    const L = world.opts.seasonLength;
    ctx.fillStyle = 'rgba(120,170,255,0.1)';
    for (let y0 = Math.floor(t0 / L) * L; y0 < t1; y0 += L) {
      const a = Math.max(t0, y0 + L * 0.5);
      const b = Math.min(t1, y0 + L);
      if (b > a) ctx.fillRect(xT(a), 0, xT(b) - xT(a), h);
    }

    const marks = drawMarks(ctx, world, t0, t1, xT, h);
    const legend = [];
    this.layout = { marks, legend, colW };

    // population as a soft area
    let maxPop = 1;
    for (const s of hist) maxPop = Math.max(maxPop, s.pop);
    ctx.fillStyle = 'rgba(200,230,240,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    hist.forEach((s) => ctx.lineTo(xT(s.tick), h - (s.pop / maxPop) * (h - 8)));
    ctx.lineTo(plotW, h);
    ctx.fill();

    ctx.font = '11.5px "Alegreya Sans", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    // centred moving average: instantaneous behaviours like glow are noisy
    const win = Math.max(1, Math.round(N / 80));
    const smooth = (key) => {
      const out = new Float32Array(N);
      let acc = 0;
      let cnt = 0;
      for (let i = 0; i < N + win; i++) {
        if (i < N) {
          acc += hist[i].tr[key] ?? 0; // older saves lack newer traits
          cnt++;
        }
        if (i - 2 * win - 1 >= 0) {
          acc -= hist[i - 2 * win - 1].tr[key] ?? 0;
          cnt--;
        }
        const c = i - win;
        if (c >= 0 && c < N) out[c] = acc / cnt;
      }
      return out;
    };
    TRAITS.forEach((tr, k) => {
      const at = grid.at(k);
      if (at) legend.push({ key: tr.key, ...at });
      const off = this.hidden.has(tr.key);
      const vals = smooth(tr.key);
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of vals) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const span = Math.max(hi - lo, Math.abs(hi) * 0.15, 1e-3);
      const mid = (hi + lo) / 2;
      const y = (v) => h / 2 - ((v - mid) / span) * (h - 14);
      if (!off) {
        ctx.strokeStyle = tr.color;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        hist.forEach((s, i) => (i ? ctx.lineTo(xT(s.tick), y(vals[i])) : ctx.moveTo(xT(s.tick), y(vals[i]))));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (at) legendLine(ctx, at, colW, tr.color, tr.label, tr.fmt(hist[N - 1].tr[tr.key] ?? 0), off);
    });
    ctx.lineWidth = 1;
  }
}


// Instinct prevalence: what share of the population shows each probed behaviour.
const INSTINCT_COLORS = {
  forage: '#7be38f',
  flee: '#78e6ff',
  bolt: '#5fb4ff',
  hunt: '#ff7a6b',
  mob: '#ff4f7a',
  ambush: '#c48bff',
  intercept: '#ff9a5a',
  wary: '#c8f06a',
  hide: '#5fd08a',
  dash: '#7ad7ff',
  smell: '#9be08a',
  spare: '#7fd6c2',
  fight: '#ff5f5f',
  retaliate: '#ff8f6b',
  help: '#a6e36f',
  cleaner: '#6fd3ff',
  crowd: '#8fd18a',
  cannibal: '#d65a7a',
  puff: '#ffd36b',
  carry: '#b8c4c8',
  blood: '#e0505a',
  nocturnal: '#8fa8ff',
  shallows: '#7fe0b0',
  drift: '#7cc8ff',
  school: '#c3a6ff',
  align: '#6fffd2',
  court: '#ff8fd0',
  share: '#b7f07a',
  detox: '#d6e05a',
  thermo: '#ff9d5c',
  scare: '#ffa45a',
  alarm: '#ffe17a',
  beacon: '#ffb86b',
};

export class InstinctChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.hidden = null; // chosen when first drawn; the rest are a click away
  }
  draw(world) {
    const { ctx, w, h } = fit(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const hist = world.history.filter((s) => s.ins);
    if (hist.length < 2) {
      ctx.fillStyle = 'rgba(200,230,240,0.35)';
      ctx.font = '12.5px "Alegreya Sans", system-ui, sans-serif';
      ctx.fillText('Instincts appear as brains are probed over time…', 12, h / 2 + 4);
      this.layout = null;
      return;
    }
    const N = hist.length;
    const t0 = hist[0].tick;
    const t1 = hist[N - 1].tick;
    const colW = 176;
    const grid = legendGrid(w, h, INSTINCTS.length, colW);
    const plotW = grid.plotW;
    if (!this.hidden) {
      // thirty lines at once say nothing: start with the eight that changed most
      const span = (key) => {
        let lo = 1, hi = 0;
        for (const s of hist) if (s.ins[key] !== null && s.ins[key] !== undefined) (lo = Math.min(lo, s.ins[key])), (hi = Math.max(hi, s.ins[key]));
        return hi - lo;
      };
      this.hidden = new Set(INSTINCTS.map((i) => i.key).sort((a, b) => span(b) - span(a)).slice(8));
    }
    const xT = (t) => ((t - t0) / Math.max(1, t1 - t0)) * plotW;
    const y = (v) => h - 4 - v * (h - 18);

    // gridlines at 25/50/75%
    ctx.strokeStyle = 'rgba(200,230,240,0.07)';
    ctx.fillStyle = 'rgba(200,230,240,0.3)';
    ctx.font = '10.5px "Alegreya Sans", system-ui, sans-serif';
    for (const g of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.moveTo(0, y(g));
      ctx.lineTo(plotW, y(g));
      ctx.stroke();
      ctx.fillText(`${g * 100}%`, 2, y(g) - 2);
    }
    const marks = drawMarks(ctx, world, t0, t1, xT, h);
    const legend = [];
    const win = Math.max(1, Math.round(N / 80));
    INSTINCTS.forEach((ins, k) => {
      const key = ins.key;
      const color = INSTINCT_COLORS[key];
      const at = grid.at(k);
      if (at) legend.push({ key, ...at });
      const off = this.hidden.has(key);
      // smoothed series, with gaps where the instinct is undefined
      if (!off) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < N; i++) {
          let acc = 0, cnt = 0;
          for (let j = Math.max(0, i - win); j <= Math.min(N - 1, i + win); j++) {
            const v = hist[j].ins[key];
            if (v !== null && v !== undefined) {
              acc += v;
              cnt++;
            }
          }
          if (!cnt || hist[i].ins[key] === null) {
            pen = false;
            continue;
          }
          const px = xT(hist[i].tick);
          const py = y(acc / cnt);
          if (pen) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
          pen = true;
        }
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      const last = hist[N - 1].ins[key];
      if (at) legendLine(ctx, at, colW, color, ins.short, last === null || last === undefined ? '—' : `${Math.round(last * 100)}%`, off);
    });
    this.layout = { marks, legend, colW };
  }
  // clicking a legend entry toggles that line
  click(x, y) {
    const best = legendHit(this.layout, x, y);
    if (!best) return false;
    if (this.hidden.has(best)) this.hidden.delete(best);
    else this.hidden.add(best);
    return true;
  }
}

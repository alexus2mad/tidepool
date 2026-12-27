// Diagnostic only. How well do a swimmer's current signals predict its
// next 24 ticks of income? No fitted weight ever goes back into the sea.
// node tools/forecast.mjs sea.json.gz [ticks=600]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World } from '../src/sim.js';
import { N_HID } from '../src/brain.js';
import { mulberry32 } from '../src/rng.js';

const clamp = x => Math.max(-1, Math.min(1, x));

// Record disjoint windows from an initial cohort. Keep only complete
// windows, so this is a prediction conditional on still making decisions.
export function windows(w, ticks) {
  const rows = [], cohort = new Map(), rng = mulberry32(w.seed ^ 0x3579d);
  for (const c of w.creatures) {
    if (c.gen && c.age >= 150 && !c.heldBy && c.genome.diet <= 0.3 && !c.genome.gift)
      cohort.set(c.id, { fold: Math.floor(4 * rng()), row: null });
  }
  const decide = w.decide;
  w.decide = function(c, every) {
    const f = cohort.get(c.id);
    if (!f) return decide.call(this, c, every);
    const past = c.gain / every / (0.03 * c.cap);
    const row = f.row;
    const dt = row && this.tick - row.t;
    if (row && dt === row.length + every) {
      row.y[0] += past * every / 24;
      if (dt > 12) row.y[1] += past * every / 12;
      row.y[2] += clamp(past - 10 * c.pain / every / (0.03 * c.cap)) * every / 24;
      row.length = dt;
      if (dt === 24) rows.push(row);
    } else f.row = null;
    decide.call(this, c, every);
    if (!f.row || dt >= 24) {
      f.row = { fold: f.fold, id: c.id, t: this.tick, y: [0, 0, 0], length: 0,
        prior: [past, c.intake / (0.03 * c.cap)], input: c.input.slice(), hidden: c.hid.slice(0, N_HID) };
    }
  };
  for (let i = 0; i < ticks; i++) w.step();
  return rows;
}

// Multi-response linear ridge fit. An unpenalised intercept, other
// coefficients regularised on the original bounded signal scale.
function fit(rows, signal, ridge) {
  const n = rows[0][signal].length + 1, d = n + 3;
  const m = Array.from({ length: n }, () => new Float64Array(d));
  const x = new Float64Array(d);
  x[0] = 1;
  for (const row of rows) {
    x.set(row[signal], 1);
    x.set(row.y, n);
    for (let i = 0; i < n; i++) {
      const u = x[i];
      if (!u) continue;
      const r = m[i];
      for (let j = i; j < d; j++) r[j] += u * x[j];
    }
  }
  for (let i = 1; i < n; i++) {
    m[i][i] += rows.length * ridge;
    for (let j = 0; j < i; j++) m[i][j] = m[j][i];
  }
  for (let k = 0; k < n; k++) {
    const scale = m[k][k];
    for (let j = k; j < d; j++) m[k][j] /= scale;
    for (let i = 0; i < n; i++) if (i !== k) {
      const factor = m[i][k];
      for (let j = k; j < d; j++) m[i][j] -= factor * m[k][j];
    }
  }
  return (row, j) => {
    let y = m[0][n + j];
    for (let i = 1; i < n; i++) y += m[i][n + j] * row[signal][i - 1];
    return y;
  };
}

export function crossValidate(rows, signal, ridge = 0.001) {
  const err = [0, 0, 0], base = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const train = rows.filter(row => row.fold !== k);
    const test = rows.filter(row => row.fold === k);
    if (!train.length || !test.length) continue;
    const predict = fit(train, signal, ridge);
    for (let j = 0; j < 3; j++) {
      const average = train.reduce((s, row) => s + row.y[j], 0) / train.length;
      for (const row of test) {
        err[j] += (predict(row, j) - row.y[j]) ** 2;
        base[j] += (average - row.y[j]) ** 2;
      }
    }
  }
  return err.map((s, j) => base[j] > 0 ? 1 - s / base[j] : null);
}

// Same slots can mean different things to different species. Fit only
// to an animal's own past and predict the last third of its windows.
// Both training and testing require it to survive the observation span.
export function withinAnimal(rows, ridge = 0.1) {
  const animals = new Map();
  for (const row of rows) {
    if (!animals.has(row.id)) animals.set(row.id, []);
    animals.get(row.id).push(row);
  }
  let n = 0;
  const base = [0, 0, 0];
  const scores = { prior: [0, 0, 0], input: [0, 0, 0], hidden: [0, 0, 0] };
  for (const series of animals.values()) {
    if (series.length < 15) continue;
    n++;
    const split = Math.floor(series.length * 2 / 3);
    const train = series.slice(0, split), test = series.slice(split);
    for (let j = 0; j < 3; j++) {
      const average = train.reduce((s, row) => s + row.y[j], 0) / train.length;
      for (const row of test) base[j] += (average - row.y[j]) ** 2;
    }
    for (const [signal, err] of Object.entries(scores)) {
      const predict = fit(train, signal, ridge);
      for (const row of test) for (let j = 0; j < 3; j++) err[j] += (predict(row, j) - row.y[j]) ** 2;
    }
  }
  for (const [key, err] of Object.entries(scores))
    scores[key] = err.map((s, j) => base[j] > 0 ? 1 - s / base[j] : null);
  return { n, ...scores };
}

export function forecast(save, ticks = 600) {
  if (24 % save.opts.thinkEvery !== 0 || ticks < 48) throw new Error('Need complete 24-tick windows');
  const rows = windows(World.deserialize(save), ticks);
  const donors = new Set(rows.map(r => r.id)).size;
  return { seed: save.seed, start: save.tick, ticks, donors, samples: rows.length,
    targets: ['food 1–24', 'food 13–24', 'reward 1–24'], within: withinAnimal(rows),
    prior: crossValidate(rows, 'prior'), input: crossValidate(rows, 'input'), hidden: crossValidate(rows, 'hidden') };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, ticks = '600'] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  console.log(JSON.stringify(forecast(JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data), +ticks)));
}

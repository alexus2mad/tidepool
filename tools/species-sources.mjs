// Run one independent, pre-sized source experiment or summarize a batch.
// node tools/species-sources.mjs 401 > trial401.json
// node tools/species-sources.mjs --summary trial401.json trial402.json ...
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { World, SCENARIOS } from '../src/sim.js';
import { compare } from './experience-replay.mjs';

const arms = ['live', 'individual', 'constant', 'foreign'];
const schedule = { sourceTest: true, warmup: 1800, enrol: 3600, follow: 3000 };
const sum = a => a.reduce((s, x) => s + x, 0);
const mean = a => sum(a) / a.length;

// Use the same JSON checkpoint boundary as the independent birth trials.
// A sea that evolved no readable forecast supplies no four-way contrast.
export function sourceTrial(seed, progress = () => {}) {
  if (!Number.isSafeInteger(seed)) throw new TypeError('Invalid sea seed');
  const w = new World(seed, SCENARIOS.shared.opts);
  for (let t = 1; t <= 30000; t++) {
    w.step();
    if (!(t % 5000)) progress(t, w.creatures.length);
  }
  const start = { seed, pop: w.creatures.length, spawns: w.stats.spawns };
  try {
    const trial = compare(JSON.parse(JSON.stringify(w.serialize())), schedule);
    const absent = arms.filter(k => !trial.totals[k].litters);
    const unavailable = absent.length ? 'Empty arms ' + absent.join(', ') : null;
    return { ...start, ...trial, unavailable };
  } catch (err) {
    if (err instanceof RangeError && ['Insufficient forecast variation',
      'No paired observations during warmup'].includes(err.message)) {
      return { ...start, unavailable: err.message };
    }
    throw err;
  }
}

// t = sqrt(df) tan(theta). In theta coordinates, density is proportional
// to cos(theta)^(df-1). Integrate by parts and bisect the central 95%.
export function critical(df) {
  if (!Number.isSafeInteger(df) || df < 1) throw new RangeError('Need at least two paired seas');
  function integral(theta) {
    let v = df % 2 ? theta : Math.sin(theta);
    const s = Math.sin(theta), c = Math.cos(theta);
    for (let n = df % 2 ? 2 : 3; n < df; n += 2) v = (s * c ** (n - 1) + (n - 1) * v) / n;
    return v;
  }
  let lo = 0, hi = Math.PI / 2;
  const target = 0.95 * integral(hi);
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (integral(mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.sqrt(df) * Math.tan((lo + hi) / 2);
}

export function paired(a, b) {
  if (a.length !== b.length || a.length < 2) throw new RangeError('Incomplete pairs');
  const d = a.map((v, i) => v - b[i]);
  if (!d.every(Number.isFinite)) throw new Error('Non-finite comparison');
  const delta = mean(d);
  const radius = critical(d.length - 1) * Math.sqrt(sum(d.map(x => (x - delta) ** 2)) / ((d.length - 1) * d.length));
  return { delta, low: delta - radius, high: delta + radius, wins: d.filter(x => x > 0).length };
}

export function summarize(trials) {
  if (new Set(trials.map(r => r.seed)).size !== trials.length) throw Error('Duplicate sea');
  const omitted = [], seas = [];
  for (const r of trials) {
    if (r.unavailable) {
      omitted.push({ seed: r.seed, reason: r.unavailable });
      continue;
    }
    if (r.start !== 30000 || r.salt !== 0x727a2 || r.conditions.join() !== arms.join() ||
        ['enrol', 'warmup', 'follow'].some(k => r[k] !== schedule[k])) throw Error('Mixed trial designs');
    const groups = {};
    for (const k of arms) {
      const s = r.totals[k], l = s.litters, counts = r.rows.filter(x => x.key === k).map(x => x.descendants);
      if (!l || counts.length !== l || sum(counts) !== s.descendants) throw Error('Missing litter observations');
      groups[k] = {
        litters: l, n: s.n, descendants: s.descendants / l, eitherParent: s.eitherParent / l,
        splitCredit: s.splitCredit / l, crossArm: s.crossArm, earlyFood: s.food / s.n,
        firstBirth: s.firstBirth / s.n, trimmed: l < 2 ? null : (s.descendants - Math.max(...counts)) / (l - 1),
      };
    }
    seas.push({ seed: r.seed, groups });
  }
  const summaries = {};
  for (const name of ['descendants', 'eitherParent', 'splitCredit', 'earlyFood', 'firstBirth', 'trimmed']) {
    const selected = seas.filter(r => arms.every(k => r.groups[k][name] != null));
    if (selected.length < 2) continue;
    const values = k => selected.map(s => s.groups[k][name]);
    const means = {}, contrasts = {};
    for (const k of arms) {
      means[k] = mean(values(k));
      if (k !== 'live') contrasts[k] = paired(values('live'), values(k));
    }
    summaries[name] = { n: selected.length, means, contrasts };
  }
  return { omitted, seas, summaries };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [arg, ...rest] = process.argv.slice(2);
  if (arg === '--summary') {
    if (rest.length < 2) throw new Error('Supply at least two source files');
    console.log(JSON.stringify(summarize(rest.map(f => JSON.parse(fs.readFileSync(f, 'utf8'))))));
  } else {
    console.log(JSON.stringify(sourceTrial(+arg, (t, pop) => console.error(t, pop))));
  }
}

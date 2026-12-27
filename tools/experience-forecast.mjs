// node tools/experience-forecast.mjs sea.gz [optionsJSON]
// Predict intake under the actual policy. The intervention on behaviour is
// a separate experiment (experience-replay). No fitted control goes to sea.
// All fits freeze at hatch. "live" includes silent genes, "held" refits
// without family. Early means age < 150 at the decision. firstPerFamily
// takes the first scored window per primary parent, as keyed by Experience.
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { IN } from '../src/brain.js';
import { Experience, WINDOW, fitExperience, ownForecast, forecast as predict } from '../src/experience.js';
import { mulberry32 } from '../src/rng.js';
import { World } from '../src/sim.js';

const label = (gain, cap) => Math.max(0, Math.min(1, gain / (0.10 * cap)));
const ema = c => label(c.intake * WINDOW, c.cap);
const family = c => c.parentId ?? -c.id;

// Partial Fisher-Yates on private arrays. Large oceans only need a prefix.
function draw(a, rng, n = a.length) {
  for (let i = 0; i < n && i < a.length - 1; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

// teach() expires records and caches fits. Give it private arrays even for
// silent hatchlings and donors, so observing cannot change a later save.
function snapshot(w) {
  const copy = new Experience();
  for (const [id, b] of w.experience.books) {
    copy.books.set(id, { rows: b.rows.slice(), model: b.model });
    copy.teach(id, w.tick);
  }
  return copy.books;
}

// Saved history has a family key, but no reporter id or second parent.
// Only receipts witnessed here can certify exclusion of both parents and
// every sibling (including half siblings through either parent).
function outsideFamily(c, reports) {
  const parents = new Set([c.parentId, c.mateId].filter(id => id != null));
  return r => {
    const a = reports.get(r);
    return a && !parents.has(a.id) && !parents.has(r.family) && !parents.has(a.mateId);
  };
}

function ancestor(w, id, other) {
  for (let p = w.species.get(id)?.parent; p != null; p = w.species.get(p)?.parent)
    if (p === other) return true;
  return false;
}

function models(w, books, c, reports, held, rng) {
  const keep = held && outsideFamily(c, reports);
  const select = b => keep ? b.rows.filter(keep) : b.rows;
  const book = books.get(c.species);
  if (!book?.model) return null;
  const rows = select(book);
  const own = held ? fitExperience(rows) : c.shared?.model ?? book.model;
  if (!own) return null;

  // Foreign control: no direct lineage or sister species. Among similar
  // diets match evidence volume first, then diet. Never match on outcomes.
  const others = [];
  let foreign = null, gap = Infinity;
  for (const [id, b] of books) {
    if (id === c.species) continue;
    const a = select(b);
    others.push(...a);
    const sp = w.species.get(id);
    const diet = Math.abs(c.genome.diet - sp.diet);
    const distance = Math.abs(a.length - rows.length) + diet;
    if (!b.model || diet >= 0.3 || distance >= gap ||
        (sp.parent != null && sp.parent === w.species.get(c.species).parent) ||
        ancestor(w, id, c.species) || ancestor(w, c.species, id)) continue;
    const candidate = held ? fitExperience(a) : b.model;
    if (candidate) { foreign = candidate; gap = distance; }
  }
  // Same number of reports without replacement from other species.
  const across = others.length >= own.n ? fitExperience(draw(others, rng, own.n)) : null;
  const y = draw(rows.map(r => r.y), rng);
  const shuffled = fitExperience(rows.map((r, i) => ({ ...r, y: y[i] })));

  const ocean = fitExperience(draw(others.concat(rows), rng, 512));
  return { own, across, foreign, shuffled, ocean };
}

// Let each comparator see exactly the same personal experience. At age
// zero we can assess the prior but it is not used by the living animal.
function predictions(fits, c, mass, fixed) {
  const d = c.input[IN.dense];
  const values = { ema: ema(c), prior: predict(fits.own, d) };
  const individual = ownForecast(c.intake, c.cap, mass);
  if (mass) values.personal = individual;
  function blend(m) {
    const p = predict(m, d);
    return mass ? (individual + p) * 0.5 : p;
  }
  if (fixed) values.fixed = blend(fixed);
  for (const [key, m] of Object.entries(fits)) if (m) values[key] = blend(m);
  return values;
}

// Advance a private world. Expose scalar observations for alignment tests,
// but keep per-animal data out of the CLI summary.
export function observe(w, { warmup = 1560, enrol = 720, follow = 576, salt = 0x38bc5, fixed = null } = {}) {
  if (!w.experience) throw new Error('A v6 sea with opts.collective enabled is required');
  if (fixed !== null && !(Array.isArray(fixed) && fixed.length === 2 && fixed.every(Number.isFinite)))
    throw new RangeError('Expected fixed coefficients [base, slope] fitted on independent seas');
  const reference = fixed && { base: fixed[0], slope: fixed[1] };
  const start = w.tick, opened = start + warmup, closed = opened + enrol;
  if (![warmup, enrol, follow, salt, closed + follow].every(Number.isSafeInteger) ||
      warmup < 0 || enrol < 1 || follow < WINDOW) throw new RangeError('Invalid forecast window or salt');
  const reports = new WeakMap(), enrolled = new WeakMap(), due = new Map();
  const rows = [], residents = [];
  const coverage = { newborns: 0, attuned: 0, qualified: 0, readers: 0, held: 0, censored: 0 };
  const undo = [];
  function wrap(obj, key, hook) {
    const old = obj[key], own = Object.hasOwn(obj, key);
    obj[key] = hook(old.bind(obj));
    undo.push(() => { if (own) obj[key] = old; else delete obj[key]; });
  }

  // Experience carries the same report object from pending to completed, even
  // after death. Attach provenance externally, before actions or growth.
  wrap(w.experience, 'sample', sample => world => {
    sample(world);
    if (w.tick > closed) return;
    for (const r of w.experience.pending)
      reports.set(r, { id: r.c.id, mateId: r.c.mateId });
  });

  let books, date;
  wrap(w, 'spawnCreature', spawn => (g, opts) => {
    const c = spawn(g, opts);
    if (w.tick <= opened || w.tick > closed || c.age) return c;
    coverage.newborns++;
    coverage.attuned += +!!g.attune;
    coverage.readers += +!!c.shared;
    if (date !== w.tick) { date = w.tick; books = snapshot(w); }
    const seed = w.seed ^ salt ^ c.id;
    const live = models(w, books, c, reports, false, mulberry32(seed));
    if (live) {
      coverage.qualified++;
      const held = models(w, books, c, reports, true, mulberry32(seed));
      coverage.held += +!!held;
      enrolled.set(c, { live, held, mass: 0, species: c.species, until: w.tick + follow });
    }
    return c;
  });

  wrap(w, 'decide', decide => (c, every) => {
    const s = enrolled.get(c);
    if (s?.window) s.window.gain += c.gain;
    decide(c, every); // clears prior earnings and updates intake before movement
    if (!s) return;
    s.mass += (1 - s.mass) * 0.02 * Math.min(c.age, every ?? 1);
    if (s.window || w.tick > s.until) return;
    const end = w.tick + WINDOW - 1;
    if (end > s.until) {
      // Decline a short final interval up front, even if it would end in death.
      if (!s.resident) coverage.censored++;
      enrolled.delete(c);
      return;
    }
    s.window = { t: w.tick, age: c.age, id: c.id, species: s.species, family: family(c),
      reader: !!c.shared, first: !s.started, cap: c.cap, gain: 0,
      live: predictions(s.live, c, s.mass, reference), held: s.held && predictions(s.held, c, s.mass, reference) };
    s.started = true;
    if (!due.has(end)) due.set(end, []);
    due.get(end).push(c);
  });

  try {
    while (w.tick < opened) w.step();
    // Separate cross-section of actual readers already alive at opening.
    // Their old hatch models are available, their birth books are not.
    const readers = w.creatures.filter(c => c.shared);
    const sample = draw(readers, mulberry32(w.seed ^ salt), 256);
    const atOpen = { population: w.creatures.length, readers: readers.length, sampled: sample.length };
    for (const c of sample) enrolled.set(c, { live: { own: c.shared.model }, mass: c.shared.mass, resident: true,
      species: c.species, until: opened + follow });

    while (w.tick < closed + follow) {
      w.step();
      // Close after exactly 24 action ticks, whether or not the next tick
      // is a decision. Removed animals retain their final unflushed gain.
      for (const c of due.get(w.tick) || []) {
        const s = enrolled.get(c), r = s.window;
        r.gain += c.gain;
        r.y = label(r.gain, r.cap);
        r.terminal = !c.alive;
        (s.resident ? residents : rows).push(r);
        s.window = null;
      }
      due.delete(w.tick);
    }
    return { seed: w.seed, start, warmup, enrol, follow, salt, fixed, window: WINDOW,
      collective: w.opts.collective, birthTicks: [opened + 1, closed], end: w.tick,
      atOpen, coverage, rows, residents };
  } finally {
    for (const restore of undo) restore();
  }
}

// Each comparison uses the very same outcomes on both sides. Report the
// paired species score when a missing control changes the denominator.
function score(rows, group, names) {
  const sum = f => rows.reduce((s, r) => s + f(r), 0);
  const distinct = key => new Set(rows.map(r => r[key])).size;
  const n = rows.length, scores = {};
  for (const key of names) {
    let count = 0, mean = 0, variance = 0, error = 0, own = 0, live = 0;
    for (const r of rows) {
      const p = r[group];
      if (p[key] == null) continue;
      const d = r.y - mean;
      mean += d / ++count;
      variance += d * (r.y - mean);
      error += (r.y - p[key]) ** 2;
      own += (r.y - p.own) ** 2;
      if (group === 'held' && key === 'own') live += (r.y - r.live.own) ** 2;
    }
    const r2 = s => variance > 0 ? 1 - s / variance : null;
    scores[key] = { n: count, r2: r2(error), error, variance, ownError: own };
    if (count && count !== n) scores[key].pairedOwnR2 = r2(own);
    if (group === 'held' && key === 'own') scores[key].pairedLiveR2 = r2(live);
  }
  return { n, animals: distinct('id'), families: distinct('family'), species: distinct('species'),
    terminal: sum(r => +r.terminal), meanGain: n ? sum(r => r.gain) / n : null,
    meanY: n ? sum(r => r.y) / n : null, scores };
}

function strata(rows, group) {
  const summarize = a => score(a, group, ['own', 'ema', 'personal', 'prior', 'fixed', 'across', 'foreign', 'shuffled', 'ocean']);
  const families = new Map();
  for (const r of rows) if (!families.has(r.family)) families.set(r.family, r);
  return { all: summarize(rows), first: summarize(rows.filter(r => r.first)),
    early: summarize(rows.filter(r => r.age < 150)),
    active: summarize(rows.filter(r => r.age > 0 && r.age < 150)),
    later: summarize(rows.filter(r => r.age >= 150)),
    firstPerFamily: summarize([...families.values()]), readers: summarize(rows.filter(r => r.reader)),
    silent: summarize(rows.filter(r => !r.reader)) };
}

export function forecast(save, options) {
  const { rows, residents, ...run } = observe(World.deserialize(structuredClone(save)), options);
  return { ...run, live: strata(rows, 'live'), held: strata(rows.filter(r => r.held), 'held'),
    residents: score(residents, 'live', ['own', 'ema', 'personal', 'prior', 'fixed']) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, opts = '{}'] = process.argv.slice(2);
  const data = fs.readFileSync(file === '-' ? 0 : file);
  const raw = data[0] === 31 && data[1] === 139 ? gunzipSync(data) : data;
  console.log(JSON.stringify(forecast(JSON.parse(raw), JSON.parse(opts))));
}

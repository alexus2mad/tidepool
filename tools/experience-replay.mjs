// Randomise whole litters before they can sense or act. Treatment differs
// only in the experience available at birth. Count each litter once, keep
// all assignments, and use independent oceans as the unit of replication.
// node tools/experience-replay.mjs sea.gz [optionsJSON]
import fs from 'node:fs';
import os from 'node:os';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { World } from '../src/sim.js';
import { fitExperience } from '../src/experience.js';
import { mulberry32 } from '../src/rng.js';
import { calibrate } from './forecast-source.mjs';

const CONDITIONS = ['live', 'constant', 'old', 'foreign', 'shuffled', 'individual'];
// 'constant' holds the learned input at zero. 'flat' keeps the mean
// species estimate. 'fixed' takes a calibration from independent seas.
const ARMS = [...CONDITIONS, 'flat', 'fixed'];
const shuffle = (values, rng) => {
  for (let i = values.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
};

// The main measure follows the first parent. For source trials, also
// count both parents, once per founding litter even at a cousin mating.
// A survivor may belong to several litters. Record that overlap and a
// fractional count in which all the founding litters divide one credit.
// Each litter closes on its own date. Shares across different observation
// dates need not sum to one, even when they concern the same descendant.
export class Ancestry {
  constructor(follow) {
    this.follow = follow;
    this.lines = new Map();
    this.founders = new Map();
  }

  enter(row, children) {
    const family = { row, offspring: [] };
    row.anyFirstBirth = 0;
    for (const c of children) {
      this.lines.set(c.id, [family]);
      this.founders.set(c.id, row);
    }
    return family;
  }

  inherit(p, mate, children, tick) {
    const a = this.lines.get(p.id), b = mate && this.lines.get(mate.id);
    if (!a && !b) return false;
    const family = a && b && a !== b ? [...new Set([...a, ...b])] : a || b;
    for (const c of [p, mate]) {
      const row = c && this.founders.get(c.id);
      if (row && tick <= row.t + this.follow) {
        row.anyFirstBirth++;
        this.founders.delete(c.id);
      }
    }
    // Never re-enrol descendants of a cohort whose follow-up ended.
    for (const c of children) this.lines.set(c.id, family);
    for (const f of family) if (tick <= f.row.t + this.follow) f.offspring.push(...children);
    return true;
  }

  close({ row, offspring }) {
    row.eitherParent = row.splitCredit = row.overlap = row.crossArm = 0;
    for (const c of offspring) if (c.alive) {
      const families = this.lines.get(c.id);
      row.eitherParent++;
      row.splitCredit += 1 / families.length;
      if (families.length > 1) row.overlap++;
      if (families.some(f => f.row.key !== row.key)) row.crossArm++;
    }
    offspring.length = 0;
  }
}

export function aggregate(rows, conditions = CONDITIONS) {
  const totals = {};
  for (const key of conditions) {
    const selected = rows.filter(r => r.key === key);
    const stats = { litters: selected.length };
    for (const name of ['readers', 'n', 'fed', 'food', 'hurt', 'alive', 'firstBirth', 'offspring',
      'grandchildren', 'descendants', 'liveGrandchildren', 'sensitive',
      ...(rows[0]?.eitherParent != null ? ['anyFirstBirth', 'eitherParent', 'overlap', 'crossArm', 'splitCredit'] : [])]) {
      stats[name] = selected.reduce((s, r) => s + r[name], 0);
    }
    totals[key] = stats;
  }
  return totals;
}

export function compare(save, {
  salt = 0x727a2, warmup = 1800, enrol = 2000, follow = 3000, sourceTest = false,
  conditions = sourceTest ? ['live', 'individual', 'constant', 'foreign'] : CONDITIONS, fixed = null,
} = {}) {
  if (!conditions.length || new Set(conditions).size !== conditions.length ||
      !conditions.every(k => ARMS.includes(k)) || ![warmup, enrol, follow].every(Number.isSafeInteger) ||
      warmup < 0 || enrol < 1 || follow < 150) throw new RangeError('Invalid assignment or time window');
  if (conditions.includes('fixed') && !(Array.isArray(fixed) && fixed.length === 2 && fixed.every(Number.isFinite)))
    throw new RangeError('Supply fixed coefficients from independent seas');
  if (sourceTest && (conditions.length !== 4 || !['live', 'individual', 'constant', 'foreign'].every(k => conditions.includes(k))))
    throw new RangeError('Source test requires species, personal, silent and foreign conditions');
  const w = World.deserialize(structuredClone(save));
  if (!w.experience) throw new Error('A sea with shared experience is required');
  const start = w.tick;
  const old = new Map(w.living.map(sp => [sp.id, w.experience.teach(sp.id, start)?.model]));
  const calibration = sourceTest ? calibrate(w, warmup) : null;
  const ancestry = sourceTest ? new Ancestry(follow) : null;
  if (!sourceTest) for (let i = 0; i < warmup; i++) w.step();
  const opened = w.tick, closed = opened + enrol;
  const blocks = new Map(), rng = mulberry32(w.seed ^ salt);
  const labels = new Map(), rows = [], visits = new Map(), finish = new Map();
  const schedule = (map, tick, x) => {
    if (!map.has(tick)) map.set(tick, []);
    map.get(tick).push(x);
  };
  const decide = w.decide;
  w.decide = function(c, every) {
    const label = labels.get(c.id);
    if (label && !label.depth) {
      const r = label.row;
      if (w.tick - r.t <= 150) {
        r.fed += c.gain;
        r.hurt += c.pain;
      }
    }
    decide.call(this, c, every);
  };

  function intervention(key, c, rng) {
    const m = c.shared?.model;
    if (!m || key === 'live') return m;
    if (key === 'constant') return null;
    if (key === 'individual') return null;
    if (key === 'fixed') return { base: fixed[0], slope: fixed[1], n: m.n };
    if (key === 'flat') {
      const a = w.experience.books.get(c.species).rows;
      return { base: a.reduce((s, r) => s + r.y, 0) / a.length, slope: 0, n: a.length };
    }
    if (key === 'old') return old.get(c.species);
    if (key === 'shuffled') {
      const a = w.experience.books.get(c.species).rows;
      const b = shuffle(a.map(r => r.y), rng);
      return fitExperience(a.map(({ x, family }, i) => ({ x, family, y: b[i] })));
    }
    // Keep evidence volume close. Choose independently of the result.
    const others = w.living.filter(s => s.id !== c.species && s.extinct === null &&
      Math.abs(s.diet - c.genome.diet) < 0.3);
    let other, gap = Infinity;
    for (const s of shuffle(others, rng)) {
      const alt = w.experience.teach(s.id, w.tick)?.model;
      if (alt && Math.abs(alt.n - m.n) < gap) {
        gap = Math.abs(alt.n - m.n);
        other = alt;
        if (gap === 0) break;
      }
    }
    return other;
  }

  let missingLesson = 0, missingMatch = 0;
  const spawn = w.reproduce;
  w.reproduce = function(p, mate) {
    const first = this.creatures.length;
    spawn.call(this, p, mate);
    const children = this.creatures.slice(first);
    if (!children.length) return;
    const related = ancestry?.inherit(p, mate, children, w.tick);
    const parent = labels.get(p.id);
    if (parent) {
      const { row, family, depth } = parent;
      if (w.tick > row.t + follow) return;
      if (!depth) {
        row.offspring += children.length;
        if (!parent.reproduced) { row.firstBirth++; parent.reproduced = true; }
      } else if (depth === 1) row.grandchildren += children.length;
      for (const c of children) {
        labels.set(c.id, { row, family, depth: depth + 1 });
        family.push(c);
      }
      return;
    }
    if (related || w.tick > closed) return;
    const sample = children[0], species = sample.species;
    // The source study admits a litter only if all four conditions are
    // possible. Find its alternative before drawing an assignment, using
    // randomness independent of the treatment, weather and other births.
    const draw = mulberry32(salt ^ sample.id ^ w.seed);
    let foreign;
    if (sourceTest) {
      if (!sample.shared?.model) { missingLesson++; return; }
      foreign = intervention('foreign', sample, draw);
      if (!foreign) { missingMatch++; return; }
    }
    // Block on pre-assignment covariates. Do not let unexposed litters
    // or a different clutch size displace a control in a reader block.
    const block = species + '/' + children.length + '/' + !!sample.shared;
    if (!blocks.get(block)?.length) blocks.set(block, shuffle(conditions.slice(), rng));
    const key = blocks.get(block).pop();
    const teachers = sourceTest && key === 'foreign' ? foreign : intervention(key, sample, draw);
    const row = { t: w.tick, species, key, offered: !!teachers, n: children.length, readers: 0, sensitive: 0, fed: 0, food: 0,
      hurt: 0, alive: 0, firstBirth: 0, offspring: 0, grandchildren: 0, descendants: 0, liveGrandchildren: 0 };
    const family = [];
    for (const c of children) {
      row.sensitive += +!!c.genome.attune;
      row.readers += +!!c.shared;
      if (c.shared) {
        if (teachers || key === 'individual') c.shared.model = teachers;
        else c.shared = null;
        if (sourceTest && c.shared) {
          c.shared.source = key === 'individual' ? calibration.personal : calibration.species;
        }
      }
      labels.set(c.id, { row, family, depth: 0 });
    }
    rows.push(row);
    schedule(visits, w.tick + 150, { row, children });
    schedule(finish, w.tick + follow, { row, family, both: ancestry?.enter(row, children) });
  };

  while (w.tick < closed + follow) {
    w.step();
    const aged = visits.get(w.tick);
    if (aged) for (const { row, children } of aged) {
      for (const c of children) {
        row.alive += +c.alive;
        row.food += c.eaten;
        row.fed += c.gain;
        row.hurt += c.pain;
      }
    }
    visits.delete(w.tick);
    const done = finish.get(w.tick);
    if (done) for (const { row, family, both } of done) {
      if (both) ancestry.close(both);
      for (const c of family) if (c.alive) {
        row.descendants++;
        row.liveGrandchildren += +(labels.get(c.id).depth === 2);
      }
    }
    finish.delete(w.tick);
  }
  return { seed: w.seed, start, warmup, enrol, follow, salt, conditions, fixed,
    ...(sourceTest ? { calibration, missingLesson, missingMatch } : {}),
    totals: aggregate(rows, conditions), exposed: aggregate(rows.filter(r => r.readers), conditions), rows };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
  const [file, opts = '{}'] = process.argv.slice(2);
  const data = fs.readFileSync(file);
  const result = compare(JSON.parse(file.endsWith('.gz') ? gunzipSync(data) : data), JSON.parse(opts));
  console.log(JSON.stringify(result));
}

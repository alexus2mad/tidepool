// Measures schooling from the outside: it only reads positions and swimming
// velocities, so it can neither steer nor reward anything in the sea.
//
//   const meter = new SchoolMeter();
//   every 10 ticks: meter.sample(world);      // one meter per world
//   meter.members;                            // ids of the largest school right now, or []
//   meter.report();                           // plain JSON; reset() starts a new period
//
// An observation is one eligible prey (diet <= maxDiet, alive, not in a
// hunter's jaws) at one sample. It counts as
//   grouped    when it sits in a cluster of >= minGroup prey, moving or not;
//   schooling  when it swims in a group of >= minGroup that heads one way, has
//              had the same >= minGroup - 1 companions within 1.5 radii for
//              most of the window, and has got somewhere by its own swimming
//              in that time. The companions must be schooling too, so a
//              school never has fewer than minGroup members.
// Own swimming (vx, vy) excludes the current, so being carried along together
// is not schooling. The first window of a life, or of a new school, never
// counts: the fraction is a slight underestimate, the same for every sea.
export const SCHOOL_DEFAULTS = {
  every: 10, // ticks between samples
  maxDiet: 0.3,
  minGroup: 4,
  radius: 50, // px between neighbours
  minSpeed: 0.25, // px per tick of own swimming (a small fish does up to ~2.5)
  minAlign: 0.7, // mean cosine with all moving neighbours, and with each linked one
  window: 12, // samples looked back on (110 ticks from first to last)
  minShared: 10, // of those, samples spent in the same moving group
  minTravel: 40, // px covered in the window, over ground and by own swimming
};

const find = (p, i) => {
  while (p[i] !== i) i = p[i] = p[p[i]];
  return i;
};
const join = (p, a, b) => {
  a = find(p, a);
  b = find(p, b);
  if (a !== b) p[b] = a;
};
const ratio = (a, b) => (b > 0 ? a / b : 0);

export class SchoolMeter {
  constructor(options = {}) {
    this.o = { ...SCHOOL_DEFAULTS, ...options };
    this.tracks = new Map(); // creature id -> what it did in the last window
    this.k = 0; // samples since tracking (re)started
    this.group = 0; // the last group number given out
    this.lastTick = null;
    this.members = []; // ids of the largest school at the latest sample
    this.reset();
  }

  // forget the counts, keep the tracks: periods can follow each other without a gap
  reset() {
    this.n = { samples: 0, gaps: 0, prey: 0, mature: 0, moving: 0, grouped: 0, schooling: 0, plain: 0, plainSchooling: 0, oneSpecies: 0, neighbours: 0, pairs: 0, align: 0, sizeSum: 0, schools: 0, largest: 0 };
    this.bySpecies = new Map();
    this.adultPlain = 0;
    this.firstTick = null;
  }

  sample(world) {
    const { every, maxDiet, minGroup, radius, minSpeed, minAlign, window: W, minShared, minTravel } = this.o;
    const n = this.n, tick = world.tick;
    if (tick === this.lastTick) return;
    if (this.lastTick !== null && tick !== this.lastTick + every) {
      // samples were missed, or this is another world: continuity is unknown
      this.tracks.clear();
      this.k = 0;
      n.gaps++;
    }
    this.lastTick = tick;
    this.firstTick ??= tick;
    n.samples++;

    const prey = world.creatures.filter((c) => c.alive !== false && !c.heldBy && c.genome.diet <= maxDiet);
    const N = prey.length;
    const near = prey.map((_, i) => i); // clusters by distance alone
    const flock = near.slice(); // groups that also swim the same way
    const ux = new Float64Array(N), uy = new Float64Array(N), moves = new Uint8Array(N);
    const sum = new Float64Array(N), cnt = new Uint32Array(N);
    const cells = new Map();
    const pairs = [];
    for (let i = 0; i < N; i++) {
      const c = prey[i], v = Math.hypot(c.vx, c.vy);
      if (v >= minSpeed) {
        moves[i] = 1;
        ux[i] = c.vx / v;
        uy[i] = c.vy / v;
      }
      const gx = Math.floor(c.x / radius), gy = Math.floor(c.y / radius);
      for (let ax = gx - 1; ax <= gx + 1; ax++) {
        for (let ay = gy - 1; ay <= gy + 1; ay++) {
          for (const j of cells.get(ax + ',' + ay) ?? []) {
            const dx = prey[j].x - c.x, dy = prey[j].y - c.y;
            if (dx * dx + dy * dy > radius * radius) continue;
            join(near, i, j);
            n.neighbours += 2;
            if (!moves[i] || !moves[j]) continue;
            const dot = ux[i] * ux[j] + uy[i] * uy[j];
            sum[i] += dot;
            sum[j] += dot;
            cnt[i]++;
            cnt[j]++;
            n.pairs++;
            n.align += dot;
            if (dot >= minAlign) pairs.push(i, j);
          }
        }
      }
      const key = gx + ',' + gy;
      if (cells.has(key)) cells.get(key).push(i);
      else cells.set(key, [i]);
    }
    // In a dense crowd some neighbours always happen to point the same way, so
    // both must agree with everyone moving around them, not just each other.
    for (let p = 0; p < pairs.length; p += 2) {
      const i = pairs[p], j = pairs[p + 1];
      if (sum[i] >= minAlign * cnt[i] && sum[j] >= minAlign * cnt[j]) join(flock, i, j);
    }
    const nearSize = new Uint32Array(N), members = new Map();
    for (let i = 0; i < N; i++) {
      nearSize[find(near, i)]++;
      const r = find(flock, i);
      if (members.has(r)) members.get(r).push(i);
      else members.set(r, [i]);
    }

    // write this sample into everyone's track
    const slot = this.k % W;
    const track = prey.map((c) => {
      let t = this.tracks.get(c.id);
      if (!t || t.last !== this.k - 1) {
        t = { from: this.k, last: 0, group: new Float64Array(W), x: new Float64Array(W), y: new Float64Array(W), vx: new Float64Array(W), vy: new Float64Array(W) };
        this.tracks.set(c.id, t);
      }
      t.last = this.k;
      t.group[slot] = 0;
      t.x[slot] = c.x;
      t.y[slot] = c.y;
      t.vx[slot] = c.vx;
      t.vy[slot] = c.vy;
      return t;
    });
    for (const g of members.values()) {
      if (g.length < minGroup) continue;
      this.group++;
      for (const i of g) track[i].group[slot] = this.group;
    }

    const oldest = (this.k + 1) % W;
    const travelled = (t) => {
      if (this.k - t.from + 1 < W) return false;
      let sx = 0, sy = 0;
      for (let s = 0; s < W; s++) {
        if (s === oldest) continue; // (W samples span W - 1 steps)
        sx += t.vx[s] * every;
        sy += t.vy[s] * every;
      }
      return Math.hypot(sx, sy) >= minTravel && Math.hypot(t.x[slot] - t.x[oldest], t.y[slot] - t.y[oldest]) >= minTravel;
    };
    const together = (a, b) => {
      let misses = W - minShared;
      for (let q = 0; q < W; q++) {
        if (a.group[q] > 0 && a.group[q] === b.group[q] && Math.hypot(a.x[q] - b.x[q], a.y[q] - b.y[q]) <= 1.5 * radius) continue;
        if (--misses < 0) return false; // (most pairs are strangers: settled at once)
      }
      return true;
    };

    const schooling = new Uint8Array(N), visited = new Uint8Array(N);
    this.members = [];
    for (const g of members.values()) {
      if (g.length < minGroup) continue;
      const mates = new Map();
      for (const i of g) if (travelled(track[i])) mates.set(i, []);
      const fit = [...mates.keys()];
      for (let a = 0; a < fit.length; a++) {
        for (let b = a + 1; b < fit.length; b++) {
          if (!together(track[fit[a]], track[fit[b]])) continue;
          mates.get(fit[a]).push(fit[b]);
          mates.get(fit[b]).push(fit[a]);
        }
      }
      // Companions only count if they are schooling themselves: whoever has too
      // few drops out, which may leave others with too few, until all that
      // remain keep each other. What remains is therefore never below minGroup.
      const out = fit.filter((i) => mates.get(i).length < minGroup - 1);
      const left = new Map(fit.map((i) => [i, mates.get(i).length]));
      for (const i of out) left.delete(i);
      while (out.length) {
        for (const j of mates.get(out.pop())) {
          if (!left.has(j)) continue;
          left.set(j, left.get(j) - 1);
          if (left.get(j) >= minGroup - 1) continue;
          left.delete(j);
          out.push(j);
        }
      }
      // one moving crowd may hold several schools with separate histories
      for (const first of left.keys()) {
        if (visited[first]) continue;
        const school = [first];
        visited[first] = 1;
        let hx = 0, hy = 0, dx = 0, dy = 0, same = 0;
        for (let q = 0; q < school.length; q++) {
          const i = school[q], t = track[i];
          hx += ux[i];
          hy += uy[i];
          dx += t.x[slot] - t.x[oldest];
          dy += t.y[slot] - t.y[oldest];
          let own = 0;
          for (const j of mates.get(school[q])) {
            if (!left.has(j)) continue;
            if (prey[j].species === prey[school[q]].species) own++;
            if (visited[j]) continue;
            visited[j] = 1;
            school.push(j);
          }
          if (own >= minGroup - 1) same++;
        }
        // Neighbours can agree all the way round a mill. Require a shared
        // heading and net travel of these same animals' centre as well.
        if (Math.hypot(hx, hy) < minAlign * school.length || Math.hypot(dx, dy) < minTravel * school.length) continue;
        for (const i of school) schooling[i] = 1;
        n.oneSpecies += same;
        n.schools++;
        n.sizeSum += school.length * school.length;
        n.largest = Math.max(n.largest, school.length);
        if (school.length > this.members.length) this.members = school.map((i) => prey[i].id);
      }
    }

    for (let i = 0; i < N; i++) {
      const c = prey[i], s = schooling[i];
      n.prey++;
      n.moving += moves[i];
      n.schooling += s;
      if (nearSize[find(near, i)] >= minGroup) n.grouped++;
      if (this.k - track[i].from + 1 >= W) n.mature++;
      if (!c.genome.gift) {
        n.plain++;
        n.plainSchooling += s;
        if (s && c.age > 150) this.adultPlain++;
      }
      const sp = this.bySpecies.get(c.species) ?? { observations: 0, schooling: 0 };
      sp.observations++;
      sp.schooling += s;
      this.bySpecies.set(c.species, sp);
    }
    for (const [id, t] of this.tracks) if (t.last !== this.k) this.tracks.delete(id);
    this.k++;
  }

  report() {
    const n = this.n;
    return {
      fromTick: this.firstTick,
      toTick: this.firstTick === null ? null : this.lastTick,
      samples: n.samples,
      gaps: n.gaps, // times continuity was lost by irregular sampling
      observations: n.prey,
      grouped: ratio(n.grouped, n.prey),
      schooling: ratio(n.schooling, n.prey),
      schoolingOfTracked: ratio(n.schooling, n.mature), // only prey watched for a whole window
      schoolingUngifted: ratio(n.plainSchooling, n.plain), // exclude all special defensive reflexes
      observationsUngifted: n.plain,
      oneSpecies: ratio(n.oneSpecies, n.schooling), // of the schooling, with enough companions of their own kind
      moving: ratio(n.moving, n.prey),
      neighbours: ratio(n.neighbours, n.prey), // prey within the radius
      alignment: ratio(n.align, n.pairs), // mean cosine of moving neighbours; 0 = random
      schoolsPerSample: ratio(n.schools, n.samples),
      schoolSize: ratio(n.sizeSum, n.schooling), // as met by the average schooling prey
      largest: n.largest,
      species: [...this.bySpecies]
        .filter(([, s]) => s.schooling > 0)
        .sort((a, b) => b[1].schooling - a[1].schooling)
        .map(([id, s]) => ({ id, observations: s.observations, schooling: ratio(s.schooling, s.observations) })),
      options: { ...this.o },
    };
  }
}

// Smooth playback. The simulation sends snapshots at uneven moments; the screen
// refreshes at its own steady rate. Everything alive is therefore played back a
// few hundredths of a second in the past, on a clock that runs evenly: each
// frame finds where a creature was at that exact moment, between two snapshots,
// and a critically damped spring rounds off the corners. Position and speed are
// both continuous, so nothing stops, jumps or shakes.
//
// Swimming is worked out here too, from the distance really swum. A fish moves
// about two thirds of its length with each beat of its tail (a Strouhal number
// near 0.3), and it beats in bursts and glides in between.
const TAU = Math.PI * 2;
const RING = 6; // snapshots remembered per creature
const STRIDE = 0.67; // body lengths swum per tail beat
const MAX_BEAT = 3.6; // beats per second: faster only flickers
const BIRTH_MS = 650;
const DEATH_MS = 800;

// One step of a critically damped spring, exact for any time step.
// s is { x, v }; omega sets how quickly it gets there (about 4 / omega seconds).
export function spring(s, target, omega, dt) {
  const d = s.x - target, e = Math.exp(-omega * dt), t = (s.v + omega * d) * dt;
  s.x = target + (d + t) * e;
  s.v = (s.v - omega * t) * e;
  return s.x;
}
// The share of the way to go in dt seconds with time constant tau.
export const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};

export class Motion {
  constructor() {
    this.reset();
  }

  reset() {
    this.arrivals = []; // { t: ms, tick }
    this.play = null; // the tick on screen now (a fraction)
    this.rate = 0.06; // ticks per ms
    this.last = 0;
    this.ghosts = []; // the newly dead, fading
    this.first = true;
  }

  // A snapshot has arrived; its raw positions are in list (c.rx, c.ry, c.ra).
  receive(tick, list, dead, now) {
    const A = this.arrivals;
    if (A.length && tick < A[A.length - 1].tick) this.reset();
    this.arrivals.push({ t: now, tick });
    while (this.arrivals.length > 2 && now - this.arrivals[0].t > 700) this.arrivals.shift();
    for (const c of list) {
      let m = c.m;
      if (!m) {
        m = c.m = {
          tick: new Float64Array(RING), x: new Float32Array(RING), y: new Float32Array(RING), a: new Float32Array(RING), n: 0, head: 0,
          sx: { x: c.rx, v: 0 }, sy: { x: c.ry, v: 0 }, sa: { x: c.ra, v: 0 },
          beat: c.phase || 0, effort: 0, born: this.first ? -1e9 : now, size: c.rr,
        };
        c.x = c.rx;
        c.y = c.ry;
        c.angle = c.ra;
        c.radius = c.size = c.rr;
      }
      if (m.n && m.tick[m.head] === tick) continue; // paused: the same moment again
      m.head = m.n ? (m.head + 1) % RING : 0;
      m.n = Math.min(RING, m.n + 1);
      m.tick[m.head] = tick;
      m.x[m.head] = c.rx;
      m.y[m.head] = c.ry;
      m.a[m.head] = c.ra;
    }
    if (!this.first) {
      for (const c of dead) {
        if (!c.m || this.ghosts.length > 260) continue;
        c.diedAt = now;
        this.ghosts.push(c);
      }
    }
    this.first = false;
  }

  // Move everything to where it belongs in this frame.
  update(list, now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const A = this.arrivals;
    if (!A.length) return;
    const newest = A[A.length - 1], oldest = A[0];
    const span = newest.t - oldest.t;
    if (span > 60) this.rate += ((newest.tick - oldest.tick) / span - this.rate) * ease(dt, 0.25);
    // stay two snapshots behind the newest, so there is always one ahead to move toward
    const gap = A.length > 1 ? Math.min(120, span / (A.length - 1)) : 33;
    const aim = newest.tick + this.rate * (now - newest.t) - this.rate * gap * 2;
    if (this.play === null || Math.abs(aim - this.play) > Math.max(12, this.rate * 500)) this.play = aim;
    else this.play += this.rate * dt * 1000 + (aim - this.play - this.rate * dt * 1000) * ease(dt, 0.4);
    if (this.play > newest.tick) this.play = newest.tick;
    const play = this.play;

    for (const c of list) this.place(c, play, dt, now);
    // the dead drift on a little and fade
    let k = 0;
    for (const c of this.ghosts) {
      const age = (now - c.diedAt) / DEATH_MS;
      if (age >= 1) continue;
      const m = c.m, slow = Math.exp(-dt / 0.35);
      m.sx.v *= slow;
      m.sy.v *= slow;
      c.x += m.sx.v * dt;
      c.y += m.sy.v * dt;
      m.effort *= slow;
      c.fade = (1 - age) * (1 - age);
      this.ghosts[k++] = c;
    }
    this.ghosts.length = k;
  }

  place(c, play, dt, now) {
    const m = c.m;
    if (!m || !m.n) return;
    // the two snapshots around this moment
    let i1 = m.head, i0 = i1;
    for (let k = 1; k < m.n && m.tick[i0] > play; k++) {
      i1 = i0;
      i0 = (i0 + RING - 1) % RING;
    }
    const span = m.tick[i1] - m.tick[i0];
    const f = span > 0 ? Math.max(0, Math.min(1, (play - m.tick[i0]) / span)) : 1;
    const tx = m.x[i0] + (m.x[i1] - m.x[i0]) * f, ty = m.y[i0] + (m.y[i1] - m.y[i0]) * f;
    if (Math.abs(tx - m.sx.x) > 400 || Math.abs(ty - m.sy.x) > 400) {
      m.sx.x = tx;
      m.sy.x = ty;
      m.sx.v = m.sy.v = 0;
    }
    c.x = spring(m.sx, tx, 34, dt);
    c.y = spring(m.sy, ty, 34, dt);
    // heading: brains twitch, bodies have inertia
    const ta = m.a[i0] + wrapAngle(m.a[i1] - m.a[i0]) * f;
    m.sa.x = ta - wrapAngle(ta - m.sa.x);
    c.angle = spring(m.sa, ta, 16, dt);
    m.size += (c.rr - m.size) * ease(dt, 0.3);
    const born = Math.min(1, (now - m.born) / BIRTH_MS);
    c.fade = born;
    c.radius = c.size = m.size * (born < 1 ? 0.25 + 0.75 * (1 - (1 - born) ** 3) : 1);
    // the tail beats with the distance swum, harder with more effort, and rests in a glide
    const v = Math.hypot(m.sx.v, m.sy.v);
    const L = c.radius * (2.6 + 1.1 * c.genome.diet);
    const beats = Math.min(MAX_BEAT, v / (STRIDE * L));
    const want = Math.min(1, (c.thrust || 0) * 0.75 + (c.sprinting ? 0.35 : 0)) * Math.min(1, 0.25 + beats);
    m.effort += (want - m.effort) * ease(dt, want > m.effort ? 0.16 : 0.5);
    m.beat += dt * TAU * (0.28 + beats * (0.45 + 0.55 * m.effort));
    c.phase = m.beat;
    c.effort = m.effort;
    c.speed = v;
  }
}

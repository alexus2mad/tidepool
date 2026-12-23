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
//
// Hunting is played on the same clock: a hunter's jaws, the bend of its body
// and the prey between its teeth all follow the moment on screen.
import { fishLength, speciesLook, JOINTS } from './bodies.js?v=202612230033';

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

// how far down a body (0 nose, 1 tail) teeth that bit at -1 (tail) to 1 (head) are
const biteAt = (at) => 0.03 + (1 - at) * 0.4;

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
          tick: new Float64Array(RING), x: new Float32Array(RING), y: new Float32Array(RING), a: new Float32Array(RING), st: new Uint8Array(RING), w: new Float64Array(RING), sh: new Float32Array(RING), hg: new Float32Array(RING), at: new Float32Array(RING), n: 0, head: 0,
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
      m.st[m.head] = c.rStrike || 0;
      m.w[m.head] = c.rWith || 0;
      m.sh[m.head] = c.rShare || 0;
      m.hg[m.head] = c.rHold || 0;
      m.at[m.head] = c.rAt || 0;
    }
    if (!this.first) {
      for (const c of dead) {
        if ((!c.m && !c.isBody) || this.ghosts.length > 260) continue;
        c.diedAt = now;
        if (c.eater && c.eater.m && Math.hypot(c.eater.x - c.x, c.eater.y - c.y) < 160) {
          // it goes down its hunter's throat, and is not seen to fade
          if (!c.grip) c.grip = { by: c.eater, k: 0, share: 0 };
          c.grip.by = c.eater;
        } else c.grip = null;
        this.ghosts.push(c);
      }
    }
    this.first = false;
  }

  // Move everything to where it belongs in this frame.
  update(list, now, byId, bodies = []) {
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

    this.now = now;
    for (const c of list) this.place(c, play, dt, now);
    for (const c of list) if (c.strike === 4 || c.grip) this.hold(c, byId && byId.get(c.strikeWith), dt);
    for (const c of list) if (c.strike === 5 || c.pulling) this.pull(c, byId && byId.get(c.strikeWith), dt);
    // bodies drift, go pale, and dwindle as they are eaten
    for (const b of bodies) {
      const k = ease(dt, 0.35);
      if (b.m) b.m.n = 0;
      b.x += (b.rx - b.x) * k;
      b.y += (b.ry - b.y) * k;
      b.limp = (b.limp || 0) + (1 - (b.limp || 0)) * ease(dt, 0.7);
      b.left += (b.rLeft - b.left) * ease(dt, 0.12);
      b.effort = (b.effort || 0) * (1 - ease(dt, 0.25));
      b.fade = 1;
      b.jaw = (b.jaw || 0) + (0.12 - (b.jaw || 0)) * k;
      b.bend = b.bulge = 0;
      b.grip = null;
      b.strike = 0;
    }
    // the dead drift on a little and fade
    let k = 0;
    for (const c of this.ghosts) {
      const age = (now - c.diedAt) / DEATH_MS;
      if (c.grip) {
        const g = c.grip;
        g.share += dt / 0.22;
        if (g.share >= 1 || age >= 1) {
          c.grip = null;
          continue;
        }
        c.fade = 1;
        this.hold(c, g.by, dt, g.share);
        this.ghosts[k++] = c;
        continue;
      }
      if (age >= 1) continue;
      if (c.isBody) {
        c.fade = 1 - age;
        this.ghosts[k++] = c;
        continue;
      }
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

  // How far its mouth is open, how its body bends for the strike, and the lump
  // of a meal on its way down.
  jaws(c, play, dt) {
    const s = c.strike, m = c.m;
    let jaw = 0, bend = 0, quick = 0.05;
    if (s === 1) (jaw = 0.1), (bend = 1);
    else if (s === 2) (jaw = 1), (quick = 0.035);
    else if (s === 3 || s === 5) {
      const full = m.mouthful || 0.5, worry = c.thrashing || 0;
      if (s === 3 && c.stage === 2) jaw = 0.35 + 0.65 * full;
      else if (c.stage === 1) jaw = 0.4 + 0.3 * full + 0.2 * Math.sin((play * TAU) / 7); // (turning it, a jerk at a time)
      else {
        // teeth sunk in; it shakes its head as the prey thrashes, and bites down again after
        if (worry > 0.12) m.rebite = 0.2;
        else if (m.rebite > 0) m.rebite = Math.max(0, m.rebite - dt);
        const again = worry > 0.12 ? 0 : (m.rebite || 0) / 0.2;
        jaw = 0.26 + 0.3 * full + 0.4 * Math.sin(Math.PI * again);
        bend = 0.95 * worry * Math.sin(this.now * 0.0135 + c.id);
        quick = 0.045;
      }
    }
    else {
      const since = (play - c.snapTick) / 60; // seconds of sea time
      if (c.snapKind && since >= 0 && since < 0.3) jaw = 0.75 * Math.sin(Math.PI * Math.min(1, since / 0.3));
      m.eat = (m.eat || 0) + (((c.foodKind ? c.foodRate : 0) || 0) - (m.eat || 0)) * ease(dt, 0.5);
      if (c.foodKind) m.eats = c.foodKind;
      if (m.eat > 0.05) {
        m.peck = (m.peck || 0) + dt * TAU * (m.eats === 2 ? 1.5 : 0.8);
        if (m.eats === 1) jaw = Math.max(jaw, 0.6 * m.eat); // filtering: the mouth stays open
        else {
          const p = Math.max(0, Math.sin(m.peck)) ** 3 * m.eat;
          jaw = Math.max(jaw, 0.55 * p);
          bend = 0.22 * p;
        }
      }
      quick = 0.07;
    }
    c.feeding = m.eat || 0;
    c.feedsOn = m.eats || 0;
    c.jaw = (c.jaw || 0) + (jaw - (c.jaw || 0)) * ease(dt, quick);
    // the bend builds up slowly and is let go like a spring
    c.bend = (c.bend || 0) + (bend - (c.bend || 0)) * ease(dt, bend > (c.bend || 0) || s === 3 || s === 5 ? 0.07 : 0.045);
    c.clench = (c.clench || 0) + ((s === 5 || (s === 3 && c.stage < 2) ? 1 : 0) - (c.clench || 0)) * ease(dt, 0.08);
    if (s === 3) {
      c.bulgeAt = 0.1 + 0.22 * c.share;
      c.bulge = (c.bulge || 0) + ((m.mouthful || 0.5) * Math.min(1, c.share * 2.5) - (c.bulge || 0)) * ease(dt, 0.08);
    } else if (c.bulge > 0.01) {
      c.bulgeAt += (0.5 - c.bulgeAt) * ease(dt, 0.9);
      c.bulge *= Math.exp(-dt / 1.1);
    } else c.bulge = 0;
  }

  // Where the tip of a hunter's jaws is drawn: its head, swung by the bend of its body.
  mouth(h) {
    const hx = Math.cos(h.angle), hy = Math.sin(h.angle), look = speciesLook(h.species, h.gift), L = fishLength(h, look);
    const swing = (h.bend || 0) * 0.13 * Math.sin(-TAU * 0.06) * (look.nose > 0.5 ? 1 : -1) * L;
    return [h.x + hx * L * 0.435 + hy * swing, h.y + hy * L * 0.435 - hx * swing];
  }

  // Prey in the jaws hangs from where the teeth are: it is posed from the bite
  // outward, whipping to and fro while it thrashes. When it is swallowed, the bite
  // slides from its nose to its tail.
  hold(c, by, dt, share) {
    const held = share !== undefined || (c.strike === 4 && by && by.m);
    if (!c.grip) {
      if (!held) return;
      c.grip = { by, k: 0, share: 0 };
    }
    const g = c.grip, L = fishLength(c);
    if (g.x === undefined) Object.assign(g, { x: 0, y: 0, ox: 0, oy: 0, u: biteAt(c.biteAt || 0), swing: 0, pts: null });
    const taken = held && g.by !== by && g.pts;
    if (held) g.by = by;
    g.k += ((held ? 1 : 0) - g.k) * ease(dt, held ? 0.05 : 0.12);
    if (!held && g.k < 0.02) {
      c.grip = null;
      return;
    }
    const h = g.by;
    if (share === undefined) g.share = held ? c.share : g.share * (1 - ease(dt, 0.08));
    if (h.m) h.m.mouthful = Math.min(1, c.radius / h.radius);
    const thrash = c.alive && held ? c.thrashing || 0 : 0;
    // limp once it has given up
    c.limp = (c.limp || 0) + ((c.alive && held && c.stage === 0 ? 0 : 0.7) - (c.limp || 0)) * ease(dt, 0.25);
    const u1 = share === undefined && held ? biteAt(c.biteAt) : biteAt(1);
    if (taken) g.u = u1;
    else g.u += (u1 - g.u) * ease(dt, 0.05);
    const beat = this.now * 0.0215 + c.id;
    const rel = wrapAngle(c.angle - h.angle - Math.PI) * (1 - Math.min(1, g.share * 4)) + Math.sin(beat) * 0.24 * thrash;
    const a = h.angle + Math.PI + rel, flex = 2.1 * thrash * Math.sin(beat - 0.9) * (1 - Math.min(1, g.share * 4));
    const u = Math.min(1, g.u + g.share * 0.97), [mx, my] = this.mouth(h);
    const P = g.next || (g.next = new Float32Array(JOINTS * 2)), step = 1 / (JOINTS - 1);
    // an even curve through the bite
    for (let i = 0; i < JOINTS; i++) {
      const s = u - i * step, t = a + flex * s * 0.5, d = s * L * (1 - (flex * s) ** 2 / 24);
      P[2 * i] = mx + Math.cos(t) * d;
      P[2 * i + 1] = my + Math.sin(t) * d;
    }
    if (taken) (g.ox = g.pts[6] - P[6]), (g.oy = g.pts[7] - P[7]); // (snatched: it slides over to the other's jaws)
    const off = 1 - ease(dt, 0.09);
    g.ox *= off;
    g.oy *= off;
    for (let i = 0; i < JOINTS; i++) (P[2 * i] += g.ox), (P[2 * i + 1] += g.oy);
    g.next = g.pts || new Float32Array(JOINTS * 2);
    g.pts = P;
    const head = a + flex * u;
    c.x += (P[0] - Math.cos(head) * L * 0.42 - c.x) * g.k;
    c.y += (P[1] - Math.sin(head) * L * 0.42 - c.y) * g.k;
    c.angle += wrapAngle(head - c.angle) * g.k;
    if (c.m) {
      c.effort = held ? 0.12 + 0.75 * thrash : c.effort;
      c.m.beat += dt * TAU * 2.2 * thrash;
      c.phase = c.m.beat;
    }
  }

  // A rival pulling at the same prey: its jaws stay on its end of it.
  pull(c, o, dt) {
    const on = c.strike === 5 && o && o.grip && o.grip.pts, t = c.pulling || (c.pulling = { x: 0, y: 0, k: 0 });
    t.k += ((on ? 1 : 0) - t.k) * ease(dt, on ? 0.06 : 0.14);
    if (on) {
      if (c.m) c.m.mouthful = Math.min(1, o.radius / c.radius);
      const f = biteAt(c.biteAt) * (JOINTS - 1), i = Math.min(JOINTS - 2, Math.floor(f)), q = f - i, P = o.grip.pts, [mx, my] = this.mouth(c);
      t.x = P[2 * i] + (P[2 * i + 2] - P[2 * i]) * q - mx;
      t.y = P[2 * i + 1] + (P[2 * i + 3] - P[2 * i + 1]) * q - my;
    } else if (t.k < 0.02) {
      c.pulling = null;
      return;
    }
    c.x += t.x * t.k;
    c.y += t.y * t.k;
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
    // (a hunter in the middle of a strike turns as fast as it really does)
    const at = f < 0.5 ? i0 : i1, strike = m.st[at];
    c.angle = spring(m.sa, ta, strike ? 30 : 16, dt);
    c.strike = strike;
    c.strikeWith = m.w[at];
    c.share = m.st[i0] === m.st[i1] ? m.sh[i0] + (m.sh[i1] - m.sh[i0]) * f : m.sh[at];
    const hold = m.hg[at];
    c.stage = Math.floor(hold);
    c.thrashing = (c.thrashing || 0) + ((strike > 2 && c.stage === 0 ? hold : 0) - (c.thrashing || 0)) * ease(dt, 0.07);
    c.biteAt = m.at[at];
    if (c.limp && strike !== 4) c.limp = c.limp < 0.02 ? 0 : c.limp * (1 - ease(dt, 0.2));
    this.jaws(c, play, dt);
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

// Align the mean and standard deviation of the two messages *before*
// assigning any litters. For the foreign control use the very same
// transform as for the species' own estimate, only the model changes.
import { IN } from '../src/brain.js';
import { forecast, ownForecast } from '../src/experience.js';

// Both affine maps must take the full range [0, 1] into [0, 1]. That
// rules out clipping and strong amplification of an almost flat signal.
// Match to the weaker spread and reduce it further only if necessary.
export function equalize(a, b) {
  if (!(a.sd > 1e-8 && b.sd > 1e-8)) throw new RangeError('Insufficient forecast variation');
  const left = Math.max(a.mean / a.sd, b.mean / b.sd);
  const right = Math.max((1 - a.mean) / a.sd, (1 - b.mean) / b.sd);
  const sd = Math.min(a.sd, b.sd, 1 / (left + right));
  const mean = Math.max(sd * left, Math.min(1 - sd * right, (a.mean + b.mean) / 2));
  function map(x) {
    const scale = sd / x.sd;
    return { scale, offset: mean - scale * x.mean };
  }
  return { species: map(a), personal: map(b), mean, sd };
}

export function calibrate(w, ticks) {
  const pairs = [{ x: 0, xx: 0 }, { x: 0, xx: 0 }];
  const decide = w.decide;
  let n = 0;
  function add(stat, value) {
    stat.x += value;
    stat.xx += value * value;
  }
  w.decide = function(c, every) {
    decide.call(this, c, every);
    if (!c.age || !c.shared?.model || !c.shared.mass) return;
    add(pairs[0], forecast(c.shared.model, c.input[IN.dense]));
    add(pairs[1], ownForecast(c.intake, c.cap, c.shared.mass));
    n++;
  };
  try {
    for (let i = 0; i < ticks; i++) w.step();
  } finally {
    w.decide = decide;
  }
  if (n < 2) throw new RangeError('No paired observations during warmup');
  const stats = pairs.map(({ x, xx }) => ({ mean: x / n, sd: Math.sqrt(Math.max(0, xx / n - (x / n) ** 2)) }));
  return { n, stats, ...equalize(...stats) };
}

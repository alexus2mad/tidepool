// Both plates run on the same clock. Only the two isolated tanks advance.
import { Trial, TRIAL_TICKS, trialSeed } from './trial.js?v=202612230113';
import { trialArt } from './trial-art.js?v=202612230113';

const $ = (id) => document.getElementById(id);

function plate(figure, trial) {
  const paint = trialArt(figure.querySelector('canvas'), trial);
  const school = figure.querySelector('b'), free = figure.querySelector('span');
  let lastSample = -1;
  return () => {
    paint();
    if (lastSample !== trial.meter.lastTick || trial.elapsed === TRIAL_TICKS) {
      lastSample = trial.meter.lastTick;
      const stats = trial.result();
      school.textContent = Math.round(stats.schooling * 100) + '% schooling';
      free.textContent = stats.free + ' free';
    }
  };
}

export function showTrial(subject, resume) {
  const dialog = $('trialDialog'), play = $('trialPlay'), clock = $('trialProgress');
  const figures = Array.from(dialog.querySelectorAll('figure'));
  let tanks, draw, last, frame, running, time, position = 0;
  const paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cue = $('trialCue'), hunters = $('trialHunters');
  $('trialSubject').textContent = subject.name + ' · Gen ' + subject.gen;
  cue.value = 'kin';
  hunters.checked = true;
  clock.max = TRIAL_TICKS;
  dialog.querySelector('details').open = false;
  function runningState(on) {
    running = on;
    cancelAnimationFrame(frame);
    last = performance.now();
    play.textContent = on ? 'Pause' : time >= TRIAL_TICKS ? 'Replay' : 'Play';
    if (on) frame = requestAnimationFrame(advance);
  }
  function advance(now) {
    time += Math.max(0, Math.min(70, now - last)) * 0.06;
    last = now;
    const target = Math.min(TRIAL_TICKS, Math.floor(time));
    if (tanks[0].elapsed < target) {
      while (tanks[0].elapsed < target) for (const tank of tanks) tank.step();
      for (const paint of draw) paint();
      clock.value = target;
    }
    if (target === TRIAL_TICKS) runningState(false);
    else frame = requestAnimationFrame(advance);
  }
  function start(on) {
    const seed = trialSeed(subject.seed, position);
    if (!hunters.checked && cue.value === 'threat') cue.value = 'kin';
    cue.querySelector('[value="threat"]').disabled = !hunters.checked;
    const options = { hunters: hunters.checked ? 2 : 0 };
    const change = cue.value === 'rotate' ? { rotate: true } : { mute: cue.value };
    tanks = [new Trial(subject.genome, seed, options), new Trial(subject.genome, seed, { ...options, ...change })];
    draw = figures.map((f, i) => plate(f, tanks[i]));
    for (const paint of draw) paint();
    time = clock.value = 0;
    runningState(on);
  }
  play.onclick = () => time >= TRIAL_TICKS ? start(true) : runningState(!running);
  hunters.onchange = cue.onchange = () => start(running || (!paused && time >= TRIAL_TICKS));
  $('trialNew').onclick = () => { position++; start(!paused); };
  $('trialClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    cancelAnimationFrame(frame);
    hunters.onchange = cue.onchange = null;
    dialog.onclose = play.onclick = $('trialNew').onclick = $('trialClose').onclick = null;
    resume();
  };
  dialog.showModal();
  start(!paused);
}

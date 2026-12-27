// Both plates run on the same clock. Only the two isolated tanks advance.
import { Trial, TRIAL_TICKS, trialSeed, startEncounter } from './trial.js?v=202612262339';
import { trialArt } from './trial-art.js?v=202612262339';

const $ = (id) => document.getElementById(id);

// The exact same encounters as the headless assay. Stop each side on
// death, but let the other finish the whole observation period.
function duel(donor, seed, side, muted, loom) {
  const match = startEncounter(donor.genome, seed, side, muted, loom);
  return {
    ...match, elapsed: 0,
    step() {
      if (this.prey.alive) this.world.step();
      this.elapsed++;
    },
  };
}

function plate(figure, trial) {
  const paint = trialArt(figure.querySelector('canvas'), trial);
  const scores = figure.querySelector('.trial-score');
  const school = scores.querySelector('b'), free = scores.querySelector('span');
  let lastSample = -1;
  return (zoom) => {
    paint(zoom);
    if (trial.hunter) {
      const { prey, hunter } = trial;
      school.textContent = !prey.alive ? (prey.cause === 'eaten' ? 'Eaten' : 'Died') : prey.heldBy ? 'Caught' : 'Free';
      free.textContent = prey.alive ? Math.round(Math.hypot(prey.x - hunter.x, prey.y - hunter.y)) + ' px apart' : '';
      return;
    }
    if (lastSample !== trial.meter.lastTick || trial.elapsed === TRIAL_TICKS) {
      lastSample = trial.meter.lastTick;
      const stats = trial.result();
      school.textContent = trial.foraging || trial.practice ? stats.food.toFixed(1) + ' food per fish' :
        Math.round(stats.schooling * 100) + '% schooling';
      free.textContent = stats.free + ' free';
    }
  };
}

export function showTrial(subject, resume) {
  const dialog = $('trialDialog'), play = $('trialPlay'), clock = $('trialProgress');
  const figures = Array.from(dialog.querySelectorAll('figure'));
  let tanks, draw, last, frame, running, time, zoom, position = 0;
  const paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cue = $('trialCue'), hunters = $('trialHunters');
  const family = $('trialFamily'), source = $('trialSource'), reference = $('trialReference');
  source.value = 'species';
  for (const option of family.options) option.disabled = !subject[option.value];
  family.querySelector('[value="layer"]').hidden = !subject.layer;
  family.querySelector('[value="learner"]').hidden = !subject.learner;
  family.querySelector('[value="student"]').hidden = !subject.student;
  family.value = subject.selected ? 'selected' : subject.last ? 'last' : 'kin';
  cue.value = 'kin';
  hunters.checked = true;
  dialog.querySelector('details').open = false;
  function render() {
    // Start close and widen only when needed, with one scale in both tanks.
    if (tanks[0].hunter) {
      for (const t of tanks) for (const c of [t.prey, t.hunter]) {
        const extent = Math.max(Math.abs(c.x - t.world.W / 2) / 1.5, Math.abs(c.y - t.world.H / 2));
        zoom = Math.min(zoom, t.world.H / (2 * (extent + 42)));
      }
    }
    for (const paint of draw) paint(zoom);
  }
  function runningState(on) {
    running = on;
    cancelAnimationFrame(frame);
    last = performance.now();
    play.textContent = on ? 'Pause' : time >= clock.max ? 'Replay' : 'Play';
    if (on) frame = requestAnimationFrame(advance);
  }
  function advance(now) {
    time += Math.max(0, Math.min(70, now - last)) * (tanks[0].hunter ? 0.04 : 0.06);
    last = now;
    const target = Math.min(clock.max, Math.floor(time));
    if (tanks[0].elapsed < target) {
      while (tanks[0].elapsed < target) for (const tank of tanks) tank.step();
      render();
      clock.value = target;
    }
    if (target === clock.max) runningState(false);
    else frame = requestAnimationFrame(advance);
  }
  function start(on) {
    const seed = trialSeed(subject.seed, position);
    for (const value of ['duel', 'threat']) {
      if (!hunters.checked && cue.value === value) cue.value = 'kin';
      cue.querySelector('[value="' + value + '"]').disabled = !hunters.checked;
    }
    const donor = subject[family.value];
    const units = donor.genome.extra;
    const slow = units?.some(e => e.slow);
    const available = {
      layer: !!units, slow, experience: !!donor.lesson, personal: !!donor.lesson,
      freeze: subject.plastic && donor.genome.learn > 0.005,
    };
    for (const [value, enabled] of Object.entries(available)) {
      const option = cue.querySelector('[value="' + value + '"]');
      option.hidden = option.disabled = !enabled;
      if (cue.value === value && option.disabled) cue.value = 'kin';
    }
    $('trialLayerHelp').hidden = !subject.layer && !units;
    const memory = cue.value === 'experience' || cue.value === 'personal';
    const practice = cue.value === 'freeze';
    $('trialLearnHelp').hidden = !practice;
    $('trialMemoryHelp').hidden = !memory;
    reference.hidden = memory;
    source.hidden = !memory;
    reference.textContent = practice ? 'Learning' : 'Inherited brain';
    $('trialSubject').title = $('trialSubject').textContent = donor.name + ' · Gen ' + donor.gen;
    if (cue.value === 'duel') {
      const approach = trialSeed(subject.seed, Math.floor(position / 2));
      tanks = [false, true].map(muted => duel(donor, approach, position % 2 ? -1 : 1, muted, subject.loom));
      clock.max = 240;
      zoom = 4;
    } else {
      // The open-ocean assay uses neutral water, with no drafting reward.
      const options = {
        hunters: hunters.checked ? 2 : 0, loom: subject.loom, lateral: subject.lateral,
        drafting: !subject.lateral, visualLock: subject.visualLock,
        plastic: practice ? subject.plastic : null,
        lesson: memory ? donor.lesson : null, collective: subject.collective,
      };
      const change = cue.value === 'rotate' ? { rotate: true } : { mute: cue.value };
      const speciesOnly = memory && source.value === 'species';
      tanks = [new Trial(donor.genome, seed, { ...options, speciesOnly }),
        new Trial(donor.genome, seed, { ...options, ...change })];
      clock.max = TRIAL_TICKS;
      zoom = 1;
    }
    draw = figures.map((f, i) => plate(f, tanks[i]));
    render();
    time = clock.value = 0;
    runningState(on);
  }
  play.onclick = () => time >= clock.max ? start(true) : runningState(!running);
  hunters.onchange = cue.onchange = source.onchange = () => start(running || (!paused && time >= clock.max));
  family.onchange = () => {
    hunters.checked = family.value !== 'learner' && family.value !== 'student';
    cue.value = family.value === 'escape' ? 'duel' : family.value === 'layer' ? 'layer' :
      family.value === 'student' ? 'personal' : family.value === 'learner' ? 'freeze' : 'kin';
    start(!paused);
  };
  $('trialNew').onclick = () => { position++; start(!paused); };
  $('trialClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    cancelAnimationFrame(frame);
    family.onchange = hunters.onchange = cue.onchange = source.onchange = null;
    dialog.onclose = play.onclick = $('trialNew').onclick = $('trialClose').onclick = null;
    resume();
  };
  dialog.showModal();
  start(!paused);
}

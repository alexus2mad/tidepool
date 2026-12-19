// A quiet generative soundscape: a low ocean wash, plus chimes when species
// rise (pitched by their colour on a pentatonic scale), soft low tones when
// they die out, and a rumble for meteors. Created lazily on first user gesture.
const PENTA = [0, 2, 4, 7, 9];

export class Soundscape {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  init() {
    if (this.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // reverb-ish feedback delay for space
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.37;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 1800;
    delay.connect(damp).connect(fb).connect(delay);
    delay.connect(this.master);
    this.fx = ctx.createGain();
    this.fx.connect(this.master);
    this.fx.connect(delay);

    // ocean: brown noise through a slowly breathing low-pass filter
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(lp.frequency);
    const oceanGain = ctx.createGain();
    oceanGain.gain.value = 0.22;
    noise.connect(lp).connect(oceanGain).connect(this.master);
    noise.start();
    lfo.start();
  }

  toggle() {
    this.init();
    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const g = this.master.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(this.enabled ? 0.55 : 0, this.ctx.currentTime, 0.4);
    return this.enabled;
  }

  tone(freq, { type = 'sine', dur = 1.6, vol = 0.12, delay = 0 } = {}) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.fx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hueToFreq(hue, octave = 0) {
    const step = Math.floor((hue / 360) * 10);
    const semis = PENTA[step % 5] + 12 * (Math.floor(step / 5) + octave);
    return 392 * Math.pow(2, semis / 12); // from G4
  }

  event(ev) {
    if (!this.enabled || !this.ctx) return;
    const hue = ev.hue ?? 180;
    if (ev.kind === 'birth') {
      const f = this.hueToFreq(hue);
      this.tone(f, { vol: 0.09 });
      this.tone(f * 1.5, { vol: 0.05, delay: 0.09 });
      this.tone(f * 2, { vol: 0.03, delay: 0.18, dur: 2.2 });
    } else if (ev.kind === 'death') {
      const f = this.hueToFreq(hue, -2);
      this.tone(f, { type: 'triangle', vol: 0.08, dur: 2.6 });
      this.tone(f * 0.75, { type: 'sine', vol: 0.05, dur: 3, delay: 0.25 });
    } else if (ev.kind === 'plague') {
      // a dissonant, wavering cluster
      const f = this.hueToFreq(hue, -1);
      this.tone(f, { type: 'triangle', vol: 0.06, dur: 2.4 });
      this.tone(f * 1.06, { type: 'triangle', vol: 0.05, dur: 2.6, delay: 0.05 });
    } else if (ev.kind === 'milestone') {
      const f = this.hueToFreq(hue);
      [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(f * m, { vol: 0.06, delay: i * 0.12, dur: 2.4 }));
    } else if (ev.kind === 'meteor') {
      this.tone(55, { type: 'sawtooth', vol: 0.12, dur: 1.4 });
      this.tone(41, { type: 'sine', vol: 0.2, dur: 2.2 });
    }
  }
}

// What a gifted line is born knowing. The first of a line gets, besides its
// gift, the habits of the animal it takes after: three of its quietest hidden
// neurons are rewired into instincts, and a few body genes are nudged. What it
// already knew stays, and from then on mutation and selection may keep,
// sharpen or lose all of it.
import { N_IN, N_HID, N_OUT, IN, OUT, outputBiasIndex } from './brain.js?v=202612271347';

// go: what it turns toward (+) or away from (-); act: what makes it swim harder
// (+) or lie still (-), rest being its usual pace; dash: what makes it sprint.
const NATURE = {
  1: { go: { cover: 1.2, threat: -1.2 }, act: { rest: -0.25, inCover: -0.5, threat: 0.5 }, body: { armour: 0.25, eyes: 0.3 } }, // pistol shrimp: keeps to its shelter
  2: { go: { food: 0.4 }, act: { rest: -0.45, threat: -1.4 } }, // flatfish: lies still, stiller when watched
  3: { go: { prey: 1.2, threat: -0.5 }, act: { rest: -0.25, light: -0.5, prey: 0.5 }, body: { eyes: 0.05 } }, // electric eel, torpedo ray: idle by day, about at night
  4: { go: { prey: 0.8, shallows: -0.6 }, act: { rest: -0.7 }, body: { eyes: 0.1 } }, // anglerfish: hangs in the deep and waits
  5: { go: { prey: 1.3 }, act: { rest: -0.3, prey: 0.5, light: -0.25 }, body: { poison: 0.3 } }, // lionfish: a slow stalker of the dusk
  6: { go: { kin: 0.7, kinHeading: 1.2, threat: -1.3 }, act: { rest: 0.2, threat: 0.8 }, dash: { rest: -0.6, threat: 1.8 }, body: { eyes: 0.4 } }, // squid: a wary shoal
  7: { go: { food: 0.6, cover: 0.8 }, act: { rest: -0.2, light: -0.4 }, body: { mouth: 0.9, eyes: 0 } }, // bristle worm: sifts the floor by night
  8: { go: { prey: 1.2, shallows: -0.8 }, act: { rest: -0.35, prey: 0.5 } }, // gulper eel: a slow hunter of the deep
  9: { go: { prey: 1.3, kin: 1, kinHeading: 1.2 }, act: { rest: 0.25, prey: 0.7 }, dash: { rest: -0.8, prey: 1.5 } }, // dolphin: fast, and never alone
  10: { go: { cover: 1.2, threat: -1.2, kin: -0.7 }, act: { rest: -0.15, inCover: -0.5, threat: 0.8 }, body: { eyes: 0.5 } }, // octopus: a loner with a den
  11: { go: { current: 0.7 }, act: { rest: -0.5, pulse: 0.7 }, body: { mouth: 0.1, eyes: 0 } }, // jellyfish: drifts, and pulses
  12: { go: { prey: 1.4, cover: 0.9, threat: -0.5 }, act: { rest: -0.1, inCover: -0.4, prey: 0.7 }, dash: { rest: -0.8, prey: 1.3 }, body: { armour: 0.3, eyes: 0.6 } }, // mantis shrimp: strikes from its burrow
  13: { go: { blood: 1.6, smell: 0.7, shallows: -0.5 }, act: { rest: -0.1, blood: 0.8 }, body: { mouth: 0.9, eyes: 0 } }, // hagfish: finds the dead by smell
  14: { go: { food: 0.7, shallows: 0.7 }, act: { rest: 0.1 }, body: { mouth: 0.5, armour: 0.45 } }, // sea turtle: a steady grazer of the meadows
  15: { go: { prey: 1.6, kin: -0.5 }, act: { rest: 0.45, prey: 0.8 }, dash: { rest: -0.8, prey: 1.6 }, body: { eyes: 0.4 } }, // swordfish: cruises alone, and fast
  16: { go: { kin: 0.8, kinHeading: 1.1, threat: -1.3 }, act: { rest: 0.35, threat: 0.8 }, dash: { rest: -0.6, threat: 1.8 } }, // flying fish: a quick shoal near the surface
};
// where each sense is: the sine of its bearing (+ on one side, - on the other), or its strength
const BEARING = { food: IN.food, prey: IN.prey, threat: IN.threat, kin: IN.kin + 1, kinHeading: IN.kinHead, cover: IN.cover + 1, blood: IN.blood + 1, smell: IN.smell + 1, current: IN.current, shallows: IN.shallows };
const LEVEL = { rest: IN.bias, threat: IN.threat + 2, prey: IN.prey + 2, light: IN.light, inCover: IN.cover, pulse: IN.bias - 1, blood: IN.blood };

export const natureOf = (gift) => NATURE[gift];

// how much each hidden neuron has to say
function loudness(w, h) {
  let i2 = 0, o2 = 0;
  for (let i = 0; i < N_IN; i++) i2 += w[h * N_IN + i] ** 2;
  for (let o = 0; o < N_OUT; o++) o2 += w[outputBiasIndex(o) + 1 + h] ** 2;
  return i2 * o2;
}

export function instil(g, freeResponses = false) {
  const n = NATURE[g.gift];
  if (!n) return g;
  const w = g.w, quiet = Array.from({ length: N_HID }, (_, h) => h).sort((a, b) => loudness(w, a) - loudness(w, b) || a - b);
  const wire = (senses, table, out, strength) => {
    if (!senses) return;
    // Leave inherited social and danger responses to evolution. A new
    // anatomy can still change diet, resting metabolism or foraging.
    const keys = Object.keys(senses).filter(k => !freeResponses || !['kin', 'kinHeading', 'threat'].includes(k));
    if (!keys.length) return;
    const h = quiet.shift();
    for (let i = 0; i < N_IN; i++) w[h * N_IN + i] = 0;
    for (let o = 0; o < N_OUT; o++) w[outputBiasIndex(o) + 1 + h] = 0;
    for (const k of keys) w[h * N_IN + table[k]] = senses[k];
    w[outputBiasIndex(out) + 1 + h] = strength;
    if (g.leak) g.leak[h] = 0;
  };
  wire(n.go, BEARING, OUT.turn, 1.4);
  wire(n.act, LEVEL, OUT.thrust, 1.2);
  wire(n.dash, LEVEL, OUT.sprint, 2);
  const b = n.body || {};
  if (b.mouth !== undefined && g.diet < 0.5) g.mouth = b.mouth;
  if (b.eyes !== undefined) g.eyes = b.eyes;
  if (b.armour) g.armour = Math.max(g.armour ?? 0, b.armour);
  if (b.poison) g.poison = Math.max(g.poison ?? 0, b.poison);
  g._probe = undefined;
  return g;
}

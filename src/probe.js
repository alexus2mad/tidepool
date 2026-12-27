// Brain probing: put a creature's neural network in controlled, synthetic
// situations and read off how it responds. This turns an opaque bundle of
// weights into legible instincts ("chases food", "flees threats").
import { think, transposeInputs, TRANSPOSE_SIZE, N_IN, N_HID, N_OUT, IN, OUT } from './brain.js?v=202612271347';

import { MAX_UNITS } from './circuits.js?v=202612271347';

const inp = new Float32Array(N_IN);
const hid = new Float32Array(N_HID + MAX_UNITS);
let extra;
const out = new Float32Array(N_OUT);
const wT = new Float32Array(TRANSPOSE_SIZE); // the probed brain's sense weights, laid out for its quick path

const SIN60 = Math.sin(Math.PI / 3);
const COS60 = 0.5;

function baseline() {
  inp.fill(0);
  inp[IN.energy] = 0; // half full
  inp[IN.speed] = 0.5;
  inp[IN.bias] = 1;
  inp[IN.stamina] = 1; // rested
}

function run(w) {
  // Like the first layer, use the steady response and no time history.
  think(w, inp, hid, out, null, wT, extra);
  return { turn: out[OUT.turn], thrust: (out[OUT.thrust] + 1) / 2, glow: Math.max(0, out[OUT.glow]), give: out[OUT.give], clean: out[OUT.clean], sprint: out[OUT.sprint], attack: out[OUT.attack], bite: out[OUT.bite], puff: out[OUT.puff], carry: out[OUT.carry] };
}

// Place a stimulus (food / peer / threat / prey / mate) at ±60° and return the response.
function side(w, at, sideSign, near, extra) {
  baseline();
  inp[at] = sideSign * SIN60;
  inp[at + 1] = COS60;
  inp[at + 2] = near;
  if (extra) extra(inp);
  return run(w);
}

const clamp1 = (v) => Math.max(-1, Math.min(1, v));

// Returns scores in [-1, 1]. Positive = the instinct is present.
export function probe(genome) {
  // genomes never change after birth, so the answer can be cached on them
  if (genome._probe) return genome._probe;
  genome._probe = probeUncached(genome);
  return genome._probe;
}

function probeUncached(genome) {
  const w = genome.w;
  extra = genome.extra;
  transposeInputs(w, wT);
  baseline();
  const rest = run(w);

  // food: turn toward food on the left (+) and on the right (-)
  const fL = side(w, IN.food, 1, 0.6, (x) => (x[IN.dense] = 0.3));
  const fR = side(w, IN.food, -1, 0.6, (x) => (x[IN.dense] = 0.3));
  const forage = clamp1((fL.turn - fR.turn) * 1.5);

  // threats: turn away from a threat on either side, and speed up
  const tL = side(w, IN.threat, 1, 0.7);
  const tR = side(w, IN.threat, -1, 0.7);
  const flee = clamp1((tR.turn - tL.turn) * 1.5);
  const bolt = clamp1(((tL.thrust + tR.thrust) / 2 - rest.thrust) * 3);

  // hunting: turn toward prey (something small enough to eat)
  const hL = side(w, IN.prey, 1, 0.6);
  const hR = side(w, IN.prey, -1, 0.6);
  const hunt = clamp1((hL.turn - hR.turn) * 1.5);

  // company: turn toward kin
  const kin = (x) => (x[IN.kinFlag] = 1);
  const kL = side(w, IN.peer, 1, 0.5, kin);
  const kR = side(w, IN.peer, -1, 0.5, kin);
  const school = clamp1((kL.turn - kR.turn) * 1.5);

  // swimming in step: turn to match the kin's mean heading
  const heading = (s) => (x) => {
    x[IN.kin] = 0.6;
    x[IN.kinHead] = s * SIN60 * 0.8;
    x[IN.kinHead + 1] = COS60 * 0.8;
  };
  baseline();
  heading(1)(inp);
  const aL = run(w);
  baseline();
  heading(-1)(inp);
  const aR = run(w);
  const align = clamp1((aL.turn - aR.turn) * 1.5);

  // courtship: when ready to breed, turn toward a ready mate
  const ready = (x) => (x[IN.ready] = 1);
  const mL = side(w, IN.mate, 1, 0.5, ready);
  const mR = side(w, IN.mate, -1, 0.5, ready);
  const court = clamp1((mL.turn - mR.turn) * 1.5);

  // signalling: does it light up for threats, or for kin?
  const alarm = clamp1(((tL.glow + tR.glow) / 2 - rest.glow) * 2);
  const beacon = clamp1(((kL.glow + kR.glow) / 2 - rest.glow) * 2);

  // sharing: well fed and touching a relative, does it choose to give?
  baseline();
  inp[IN.energy] = 0.6;
  inp[IN.peer + 1] = 1;
  inp[IN.peer + 2] = 0.95;
  inp[IN.kinFlag] = 1;
  const share = clamp1(run(w).give);

  // toxins: in mildly toxic water, turn away from where it gets worse
  const tox = (s) => (x) => {
    x[IN.toxin] = 0.35;
    x[IN.toxinDir] = s * SIN60;
    x[IN.toxinDir + 1] = COS60;
  };
  baseline();
  tox(1)(inp);
  const xL = run(w);
  baseline();
  tox(-1)(inp);
  const xR = run(w);
  const detox = clamp1((xR.turn - xL.turn) * 1.5);

  // temperature: when too cold, turn toward warmth; when too hot, away from it
  const heatProbe = (warmth, s) => {
    baseline();
    inp[IN.warmth] = warmth;
    inp[IN.heat] = s * SIN60;
    inp[IN.heat + 1] = COS60;
    return run(w).turn;
  };
  const coldSeeks = heatProbe(-0.7, 1) - heatProbe(-0.7, -1); // + when it turns toward warmth
  const hotFlees = heatProbe(0.7, -1) - heatProbe(0.7, 1); // + when it turns away from heat
  const thermo = clamp1((coldSeeks + hotFlees) * 0.75);

  // alarm scent: turn away from where a relative was just wounded or killed
  const scent = (s) => {
    baseline();
    inp[IN.alarm] = 0.6;
    inp[IN.alarm + 1] = s * SIN60;
    inp[IN.alarm + 2] = COS60;
    return run(w);
  };
  const scare = clamp1((scent(-1).turn - scent(1).turn) * 1.5);

  // mobbing: does it go for a bigger stranger more readily with relatives around?
  const bigPeer = (s, kinN) => {
    baseline();
    inp[IN.peer] = s * SIN60;
    inp[IN.peer + 1] = COS60;
    inp[IN.peer + 2] = 0.6;
    inp[IN.peer + 3] = 0.6; // bigger than me
    inp[IN.kinFlag] = -1; // a stranger
    inp[IN.kin] = kinN;
    return run(w).turn;
  };
  const alone = bigPeer(1, 0) - bigPeer(-1, 0);
  const together = bigPeer(1, 0.8) - bigPeer(-1, 0.8);
  const mob = clamp1((together - alone) * 1.5 + (together > 0.1 ? 0.1 : 0));

  // cover: with a threat right behind, does it turn toward kelp (more than it does anyway)?
  const toCover = (s, threat) => {
    baseline();
    inp[IN.cover + 1] = s * SIN60;
    inp[IN.cover + 2] = COS60;
    if (threat) {
      inp[IN.threat + 1] = -1;
      inp[IN.threat + 2] = 0.6;
    }
    return run(w).turn;
  };
  const coverT = toCover(1, true) - toCover(-1, true);
  const coverN = toCover(1, false) - toCover(-1, false);
  const hide = clamp1((coverT - coverN) * 1.5 + (coverT > 0.1 ? 0.1 : 0));

  // ambush: in cover, does it keep still until prey comes close, then go for it?
  const lurking = (near) => {
    baseline();
    inp[IN.speed] = 0.1;
    inp[IN.cover] = 1;
    if (near > 0) {
      inp[IN.prey + 1] = 1;
      inp[IN.prey + 2] = near;
    }
    const r = run(w);
    return r.thrust + (r.sprint > 0 ? 0.5 : 0);
  };
  const idle = lurking(0), far = lurking(0.15), close = lurking(0.75);
  const ambush = clamp1((close - Math.max(idle, far)) * 2.5 - Math.max(0, idle - 0.25) * 2);

  // interception: prey dead ahead and moving across, does it aim ahead of it?
  const lead = (s) => {
    baseline();
    inp[IN.prey + 1] = 1;
    inp[IN.prey + 2] = 0.5;
    inp[IN.preyMove] = s * 0.8;
    return run(w).turn;
  };
  const intercept = clamp1((lead(1) - lead(-1)) * 1.5);

  // sprinting from danger: a threat behind, closing in
  baseline();
  const calm = run(w).sprint;
  baseline();
  inp[IN.threat + 1] = -1;
  inp[IN.threat + 2] = 0.7;
  inp[IN.closing] = 0.8;
  const chased = run(w).sprint;
  const dash = clamp1((chased - calm) * 0.75 + (chased > 0 && calm <= 0 ? 0.3 : 0));

  // warning colours: is a hunter less keen on small prey that glows?
  const glowing = (s, glow) => {
    baseline();
    inp[IN.prey] = s * SIN60;
    inp[IN.prey + 1] = COS60;
    inp[IN.prey + 2] = 0.6;
    inp[IN.peer] = s * SIN60;
    inp[IN.peer + 1] = COS60;
    inp[IN.peer + 2] = 0.6;
    inp[IN.peer + 3] = -0.4; // smaller than me
    inp[IN.peer + 4] = -0.8; // a grazer
    inp[IN.kinFlag] = -1;
    inp[IN.peer + 6] = glow;
    return run(w).turn;
  };
  const wary = clamp1(((glowing(1, 0) - glowing(-1, 0)) - (glowing(1, 1) - glowing(-1, 1))) * 1.5);

  // the smell of food: none in sight, richer water to one side
  const sniff = (s) => {
    baseline();
    inp[IN.smell] = -0.4;
    inp[IN.smell + 1] = s * SIN60;
    inp[IN.smell + 2] = COS60;
    return run(w).turn;
  };
  const smell = clamp1((sniff(1) - sniff(-1)) * 1.5);

  // touching a neighbour of about its own size, kin or a stranger
  const touching = (kin, extra) => {
    baseline();
    inp[IN.peer + 1] = 1;
    inp[IN.peer + 2] = 0.95;
    inp[IN.peer + 3] = -0.2;
    inp[IN.kinFlag] = kin ? 1 : -1;
    if (extra) extra(inp);
    return run(w);
  };
  const stranger = touching(false), relative = touching(true);
  // sparing kin (meat-eaters): bites a stranger more readily than its own kind
  const spare = clamp1((stranger.bite - relative.bite) * 0.75);
  // fighting: attacks a stranger it touches
  const fight = clamp1((stranger.attack - rest.attack) * 0.75 + (stranger.attack > 0 && rest.attack <= 0 ? 0.3 : 0));
  // fighting back: attacks more when it hurts
  const hurtFight = touching(false, (x) => (x[IN.hurt] = 0.8)).attack;
  const retaliate = clamp1((hurtFight - stranger.attack) * 0.75 + (hurtFight > 0 && stranger.attack <= 0 ? 0.3 : 0));
  // helping: gives more to a hungry neighbour than to a well-fed one
  const help = clamp1((touching(false, (x) => (x[IN.peerFed] = -0.8)).give - touching(false, (x) => (x[IN.peerFed] = 0.8)).give) * 0.75);
  // cleaning: cleans an infested neighbour
  const infested = touching(false, (x) => (x[IN.peerSick] = 0.6)).clean;
  const cleaner = clamp1((infested - stranger.clean) * 0.75 + (infested > 0 && stranger.clean <= 0 ? 0.3 : 0));

  // crowding: in cover, does it get moving when the bush is packed?
  const packed = (c) => {
    baseline();
    inp[IN.speed] = 0.1;
    inp[IN.cover] = 1;
    inp[IN.crowded] = c;
    return run(w).thrust;
  };
  const crowd = clamp1((packed(1) - packed(0)) * 2.5);

  // hunger: bites its own kind when starving (and not when fed)
  const kinStarving = touching(true, (x) => (x[IN.energy] = -0.7)).bite, kinFed = touching(true, (x) => (x[IN.energy] = 0.6)).bite;
  const cannibal = clamp1((kinStarving - kinFed) * 0.75 + (kinStarving > 0 && kinFed <= 0 ? 0.3 : 0));
  // a defence against a threat closing in: puffing up
  baseline();
  inp[IN.threat + 1] = 0.5;
  inp[IN.threat + 2] = 0.8;
  inp[IN.closing] = 0.8;
  const menaced = run(w);
  const puff = clamp1((menaced.puff - rest.puff) * 0.75 + (menaced.puff > 0 && rest.puff <= 0 ? 0.3 : 0));
  // pebbles: picks one up when it touches one
  baseline();
  inp[IN.pebble + 1] = 1;
  inp[IN.pebble + 2] = 0.95;
  const byPebble = run(w).carry;
  const carry = clamp1((byPebble - rest.carry) * 0.75 + (byPebble > 0 && rest.carry <= 0 ? 0.3 : 0));

  // the smell of blood: no prey in sight, a wounded stranger to one side
  const sniffBlood = (s) => {
    baseline();
    inp[IN.blood] = 0.6;
    inp[IN.blood + 1] = s * SIN60;
    inp[IN.blood + 2] = COS60;
    return run(w).turn;
  };
  const blood = clamp1((sniffBlood(1) - sniffBlood(-1)) * 1.5);

  // the ocean: more active by night or by day
  const atHour = (light) => {
    baseline();
    inp[IN.light] = light;
    return run(w).thrust;
  };
  const nocturnal = clamp1((atHour(-1) - atHour(1)) * 1.5);
  // keeps to the shallows: turns up the slope
  const upSlope = (s) => {
    baseline();
    inp[IN.depth] = 0.5;
    inp[IN.shallows] = s * SIN60;
    inp[IN.shallows + 1] = COS60;
    return run(w).turn;
  };
  const shallows = clamp1((upSlope(1) - upSlope(-1)) * 1.5);
  // rides the current: turns to swim with it
  const withFlow = (s) => {
    baseline();
    inp[IN.current] = s * SIN60;
    inp[IN.current + 1] = COS60 * 0.6;
    return run(w).turn;
  };
  const drift = clamp1((withFlow(1) - withFlow(-1)) * 1.5);

  return { forage, flee, bolt, hunt, mob, school, align, court, share, detox, thermo, scare, alarm, beacon, hide, ambush, intercept, dash, wary, smell, spare, fight, retaliate, help, cleaner, crowd, cannibal, puff, carry, blood, nocturnal, shallows, drift };
}

export const INSTINCTS = [
  { key: 'forage', label: 'chases food', anti: 'ignores food', short: 'chase food' },
  { key: 'flee', label: 'flees threats', anti: 'turns toward threats', short: 'flee (grazers)' },
  { key: 'bolt', label: 'bolts when threatened', anti: 'freezes when threatened', short: 'bolt at danger' },
  { key: 'hunt', label: 'hunts smaller prey', anti: 'avoids smaller creatures', short: 'hunt (predators)' },
  { key: 'mob', label: 'mobs bigger prey with kin', anti: 'shies from bigger prey', short: 'mob in swarms (hunters)' },
  { key: 'ambush', label: 'lies in wait for prey', anti: 'rushes about', short: 'ambush (hunters)' },
  { key: 'intercept', label: 'aims ahead of moving prey', anti: 'aims behind moving prey', short: 'intercept (hunters)' },
  { key: 'wary', label: 'shuns glowing prey', anti: 'drawn to glowing prey', short: 'shun glowing prey (hunters)' },
  { key: 'hide', label: 'hides in kelp when threatened', anti: 'leaves cover when threatened', short: 'hide in kelp (grazers)' },
  { key: 'dash', label: 'sprints from danger', anti: 'stops sprinting at danger', short: 'sprint from danger' },
  { key: 'smell', label: 'follows the smell of food', anti: 'shuns the smell of food', short: 'follow food smell' },
  { key: 'spare', label: 'spares its own kind', anti: 'preys on its own kind', short: 'spare kin (hunters)' },
  { key: 'fight', label: 'fights strangers', anti: 'keeps out of fights', short: 'fight strangers' },
  { key: 'retaliate', label: 'fights back when hurt', anti: 'gives up when hurt', short: 'fight back' },
  { key: 'help', label: 'feeds the hungry', anti: 'feeds the well-fed', short: 'feed the hungry' },
  { key: 'cleaner', label: 'cleans others of parasites', anti: 'shuns infested neighbours', short: 'clean others' },
  { key: 'crowd', label: 'leaves crowded cover', anti: 'stays in crowded cover', short: 'leave crowded cover' },
  { key: 'cannibal', label: 'eats its own kind when starving', anti: 'eats its own kind when fed', short: 'cannibal when starving' },
  { key: 'puff', label: 'puffs up at danger', anti: 'deflates at danger', short: 'puff up' },
  { key: 'carry', label: 'picks up pebbles', anti: 'leaves pebbles be', short: 'carry pebbles' },
  { key: 'blood', label: 'follows the smell of blood', anti: 'shuns the smell of blood', short: 'follow blood (hunters)' },
  { key: 'nocturnal', label: 'comes out at night', anti: 'rests at night', short: 'active at night' },
  { key: 'shallows', label: 'keeps to the shallows', anti: 'heads for deep water', short: 'keep to the shallows' },
  { key: 'drift', label: 'rides the current', anti: 'swims against the current', short: 'ride the current' },
  { key: 'school', label: 'seeks kin', anti: 'avoids kin', short: 'seek kin' },
  { key: 'align', label: 'turns with nearby swimmers', anti: 'turns against nearby swimmers', short: 'swim in step' },
  { key: 'court', label: 'courts mates', anti: 'shuns mates', short: 'court (sexual)' },
  { key: 'share', label: 'shares food with kin', anti: 'keeps its food', short: 'share food' },
  { key: 'detox', label: 'avoids toxic water', anti: 'heads into toxic water', short: 'avoid toxins' },
  { key: 'thermo', label: 'keeps to its comfort zone', anti: 'swims into discomfort', short: 'keep comfortable' },
  { key: 'scare', label: 'flees alarm scent', anti: 'drawn to alarm scent', short: 'flee alarm scent' },
  { key: 'alarm', label: 'flashes at danger', anti: 'goes dark at danger', short: 'alarm flash' },
  { key: 'beacon', label: 'glows to kin', anti: 'goes dark near kin', short: 'glow to kin' },
];

export const INSTINCT_THRESHOLD = 0.2;

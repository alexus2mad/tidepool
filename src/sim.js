// tidepool — simulation core. Pure logic, no DOM: runs in the browser and in Node.
import { mulberry32, gauss, f32ToB64, b64ToF32, quantToB64, b64ToQuant } from './rng.js?v=202612262339';
import { Experience, WINDOW, evidence } from './experience.js?v=202612262339';
import { cloneUnits, inheritUnits, mutateUnits, decodeUnits, encodeUnits, UNIT_COST } from './circuits.js?v=202612262339';
import { think, transposeInputs, migrateWeights, branchSense, splitCircuit, N_IN, N_HID, N_OUT, N_WEIGHTS, IN, OUT, DEFAULT_BIAS, V2_INPUTS, V2_OUTPUTS, outputBiasIndex, N_BLOCKS, BLOCK_OF } from './brain.js?v=202612262339';
import { instil } from './nature.js?v=202612262339';
import { makeSpeciesName } from './names.js?v=202612262339';
import { probe, INSTINCT_THRESHOLD } from './probe.js?v=202612262339';
import { Terrain, Flow, HAB } from './terrain.js?v=202612262339';
import { Fields, F_CELL } from './fields.js?v=202612262339';

export const DEFAULTS = {
  width: 4800,
  height: 2700,
  fertility: 1, // how fast plants grow and nutrients flow in (1 = the usual sea)
  mutation: 1.0,
  origin: 'cell', // 'cell' starts from one cell, 'soup' from strangers, 'nursery' from families
  originCells: 1,
  ventBirth: false,
  satiety: 0.7, // predators only kill below this fraction of their capacity
  meatGain: 1,
  plagues: true, // dominant, crowded species suffer outbreaks of disease
  plagueTransmit: 0.18,
  plagueDrain: 0.00045, // energy lost per tick while sick (times capacity): about a third of a body's reserves over an illness
  // (it used to be 0.0013, nine tenths: in a sea where one species was nearly everyone, a plague killed nearly everyone)
  plagueShare: 0.35,
  plagueWindow: 3000,
  seasons: 0.5, // amplitude of the seasonal plankton cycle, 0..1
  seasonLength: 9000, // ticks per year
  initialPop: 240, // 'soup' origin only (tested: 160 founders let 2/10 seeds starve to the floor, 240 none)
  minPop: 20,
  vents: 5,
  sex: true, // creatures whose 'sexual' gene says so can mate (false = control: the gene drifts but does nothing)
  coop: true, // schools confuse predators, wakes save energy, packs hunt big prey, relatives can share food
  parasites: true,
  parasiteTransmit: 0.3, // per touching contact, scaled by load and immune match
  parasiteGrowth: 0.004, // logistic growth of the load inside a host
  parasiteDrain: 0.025, // energy per tick at full load (basal metabolism is ~0.05)
  parasiteSpawn: 0.00002, // new infections from the water, per creature per tick
  environment: true, // temperature and toxic plumes
  plumes: 6, // toxic seeps drifting through the pool
  climate: 0, // shifts the whole pool warmer (+) or colder (-), in 0..1 temperature units
  thinkEvery: 2, // each creature senses and decides every second tick (half of them at a time), and acts on it in between
  learning: true, // creatures whose 'learn' gene allows it adapt their brains during life (false = control)
  blooms: 5, // rich patches drifting in open water, away from the vents (one is a krill swarm)
  redTides: false, // blooms sometimes spoil into toxic red tides (the Red tides scenario; tested: learning did not evolve faster with them, and they made some worlds die out)
  gut: true, // meat is digested over time: a big kill is not wasted, and a full gut stops the killing
  restSaving: 0.5, // a meat-eater lying still saves up to this share of its upkeep, so it can wait out the gaps between meals
  evenMatch: false, // (strikes were also harder on prey near the hunter's own size: hunters lasted no longer with it)
  barrens: true, // kelp and seagrass hide a creature only while their algae stand; grazed bare, they hide nothing
  preySense: true, // the sense of food covers all a creature can eat: a meat-eater's points at live prey too, so a new hunter's oldest instinct already hunts
  leaps: 0.015, // chance per birth of a leap in diet or mouth: small steps alone rarely crossed the poor ground between two ways of life
  refuge: true, // the last of a cell's food is hard to get at, so grazers cannot strip the sea bare and crash
  seasonal: 0.45, // how much of the light the seasons swing (times the seasons slider)
  bigFilter: 1, // how much a filter feeder's sweep gains from size
  meatExp: 1.6, // meat pays as diet^1.6: specialists gain far more from a kill than part-time hunters
  grazeExp: 1.6, // grazing efficiency = 1 - diet^1.6
  compat: 1.0, // partners closer than this (genetic distance) can breed
  mateEnergy: 0.4, // a partner must have this share of its capacity to be fertile
  mateMood: 0.55, // energy at which a sexual creature starts looking for a partner
  plagueCooldown: true, // a species just struck by plague is spared for a while, and newborns of immune parents are protected
  growth: true, // creatures are born small and grow up; only the grown breed
  escape: true, // a strike can fail: prey fleeing fast often get away, wounded
  strikes: true, // a hunter winds up, lunges and must really reach its prey, which is then held and swallowed; bodies stay whole and are eaten bite by bite
  alarm: true, // the wounded and the killed leave an alarm scent their kin can smell
  scavenging: true, // the bodies of the dead become meat, worth most to meat-eaters
  torpor: true, // a starving creature's upkeep slows
  cannibalism: true, // a starving meat-eater may eat a smaller member of its own species
  kleiber: true, // upkeep grows with size^1.5, not size^2: big bodies are more economical
  bergmann: true, // small bodies lose heat faster: cold hurts them more, heat hurts big ones more
  krill: true, // one bloom is a krill swarm: big, rich food that only large mouths eat well
  collisions: true, // bodies push each other apart; bigger ones push harder
  swarms: true, // bites on bigger creatures add up, so a swarm can bring down a giant
  kelp: 9, // kelp forests: cover where strangers can hardly see you, and swimming is slower
  stealth: true, // a creature that barely moves is hard to see
  sprint: true, // a burst of speed from a stamina reserve that refills slowly
  agility: true, // small bodies turn faster than big ones
  defences: true, // poison and armour genes work (they always cost upkeep)
  ventCycles: true, // vents wax and wane over long cycles, so the richest places move
  upwellings: 3, // regions where rich water wells up at their own time of year
  smell: true, // creatures can smell where food is richer, far beyond sight
  bushes: 24, // dense thickets to hide in, on the reefs (tested: with everything else
  // switched off, bushes alone cut hunters from 0.4% to 0.1% and shrank bodies 2.76 -> 2.30, the strongest single effect)
  kinHunger: true, // only hunger forces a creature to eat its own kind (a well-fed one cannot bring itself to)
  kinReflex: true, // the first cell is born sparing its own kind unless starving (an instinct evolution can drop)
  keepGrowing: true, // a grown creature keeps putting a share of what it eats into its body (up to twice its adult size)
  longLife: true, // a creature that eats steadily ages more slowly
  shrink: true, // a starving body feeds on itself: it shrinks and burns the lost mass
  gifts: true, // now and then a child is born with a gift (see GIFTS) and founds a species
  puffing: true, // a creature may puff itself up: too big to swallow for a while, but slow and costly
  pebbles: 380, // loose stones on the seabed: solid, and a creature may carry them
  blood: true, // the smell of blood: wounded or killed strangers nearby
  eyesGene: true, // a costly gene for keen eyes, which see partly into cover and spot the still
  bumpDrag: false, // (bumping into pebbles and leaves also cost speed, which big bodies paid most often)
  attacks: true, // any creature may choose to fight whoever it touches
  cleaning: true, // a creature may choose to pick parasites off whoever it touches, and eat them
  speciesThreshold: 1.35, // how far a clone line drifts before it counts as a new species (tested: 1.6 did not make species live longer, only fewer)
  // The sea has coasts, islands, depths and habitats, all worked out from the seed
  // (basin: true gives plain open water instead, for tests)
  dayLength: 1800, // ticks from one dawn to the next (ocean): light, sight and plankton follow the sun
  nightSight: 0.45, // in the dark, eyes see strangers at this share of their daylight range (glowing ones stay visible;
  // tested: 0.65 doubled hunters, median 0.8% -> 1.5%, but darkness is a refuge for prey: without it one world in
  // seven or ten was eaten bare and crashed to a few dozen creatures, even with plagues deadlier for crowding species)
  geysers: 4, // geysers on the sea floor (ocean): they rumble, then erupt in a burst of heat and nutrients
  whaleFalls: true, // now and then a whale's carcass sinks into deep water and feeds scavengers for a long time
  youngGraze: true, // the young of every species graze like grazers, taking on their adult diet as they grow
};

const SPECIES_THRESHOLD = 1.35;
const TREE_WORTHY = 6; // species reaching this population are kept forever for the tree of life
const CELL = 64;
const COVER_CELL = 80; // lookup grid for kelp and bushes
const TAU = Math.PI * 2;
const SAVE_VERSION = 6; // v6: living water (older worlds ran on other rules and are not loaded)
const PLAGUE_DURATION = 700;
const IMMUNITY = 3000;
// infection risk by number of immune loci that differ from the strain's target
const IMM_RISK = [1, 0.4, 0.12, 0.04, 0.02];
// Sex is broadcast spawning, as in most marine life: a ready creature that
// "chooses" sex is fertilised by any willing, fertile relative close by.
// Tested: requiring two seekers to meet made sex a dead end while rare
// (a lone seeker just lost time), so the gene was selected away.
const MATE_MOOD = 0.65; // energy (share of capacity) at which a sexual creature starts looking
const SPAWN_REACH = 70; // how far gametes carry beyond the two bodies (tested: 30 left sex too rare to be selected)
// Partners must be close relatives: crossing distant brains scrambles circuits
// that work (tested: a looser limit selected the sexual gene down further).
const COMPAT = 0.7;
// Cooperation: what working together buys.
const SCHOOL_R2 = 36 * 36; // radius for a confusing crowd, independent of the school detector
const MOTION_R2 = 60 * 60;
const MAX_WAKE = 36;
const CONFUSION = 0.6; // each schooling neighbour cuts a predator's strike chance: 1 / (1 + 0.6 n)
const MISS_COOLDOWN = 25; // ticks a predator needs after a missed strike
const DRAFT_SAVING = 0.5; // legacy profile and Nursery, in a relative's wake
// Endemic parasites: each strain is adapted to one immune type and adapts to
// the hosts it infects, so common types carry the heaviest burden.
const PARASITE_CLEAR = 1 / 2500; // chance per tick that a host clears its infection
// The environment: temperature (0 icy .. 1 scalding; vents are hot) and
// toxicity (drifting seeps). Discomfort drains energy and makes offspring
// mutate more; tolerance genes exist but cost metabolism.
const ENV_CELL = 50; // resolution of the temperature and toxicity maps
const ENV_EVERY = 30; // ticks between map updates (they change slowly)
const HEAT_COST = 0.06; // energy per tick per unit of temperature outside your comfort band
const TOX_COST = 0.08; // energy per tick in fully toxic water, without resistance
const TOLERANCE_COST = 0.03; // basal cost per unit of comfort-band width (generalists pay)
const RESIST_COST = 0.014; // basal cost of full toxin resistance
const STRESS_MUTAGEN = 1.2; // offspring mutation rate x (1 + 1.2 x the parent's exposure)
// Growing up: newborns are this share of adult size and grow by spending
// surplus energy (about 3.5 x adult size^2 to grow up fully).
const BIRTH_SIZE = 0.65;
const GROW_RATE = 0.002; // at most this share of adult size per tick
const GROW_COST = 2; // energy per unit of size^2 gained (tested: at 5, growing up cost so much that adults evolved smaller)
// Strikes: the chance to land one rises with how fast the attacker closes in;
// a prey fleeing at full speed is hit about a third of the time.
const STRIKE_BASE = 0.5; // (tested: at 0.3 predators faded to 1%; at 0.5 prey still escaped often and fleeing evolved further)
// A strike in the open: coil, lunge, and either a miss or a prey in the jaws.
export const HUNT = { coil: 1, lunge: 2, hold: 3, tug: 4 };
export const HOLD = { lock: 0, turn: 1, swallow: 2 }; // the stages of holding prey
const COIL = 8, COIL_BIG = 4; // ticks of winding up (a bite at something big needs less)
const LUNGE = 2.3; // speed of the lunge, in top speeds
const LUNGE_TICKS = 14;
const LUNGE_TURN = 0.05; // radians per tick: a lunge can barely be steered
const STRIKE_REACH = 3.2; // it strikes from this many of its radii away
const STRIKE_CONE = 0.35; // cosine: its prey must be roughly ahead
const MOUTH = 1.5; // the mouth is this many radii ahead of a body's middle
const GULP = 0.45; // prey smaller than this share of the hunter is sucked in at once
const LOCK = 90, LOCK_BIG = 90; // ticks in the teeth (plus so many for prey nearly its own size)
const TURN = 21, JERK = 7; // ticks to turn limp prey head first, a jerk of the jaws at a time
const THRASH = 0.03; // how much of the grip a tick of the hardest thrashing works loose
const REGRIP = 0.003; // how much of it a tick's pause wins back
const TIRE = 1 / 220; // stamina a tick of thrashing costs the prey
const TUG = 50, TUG_MORE = 40; // ticks two hunters pull at one prey
const TORN = 0.06; // pulling this evenly, they tear it in two
const BEATEN = 150; // ticks before the one that lost a tug strikes again
const DROP_BITE = 0.05; // a blow worth this share of its capacity makes a hunter drop its prey
const BITE_REST = 5; // ticks between bites, on top of coil and lunge
const MOUTHFUL = 4, CHEW = 14; // meat per bite off a body (at size 3.4), and ticks between bites
const BODY_WHOLE = 420, BODY_WHOLE_SIZE = 60; // ticks (plus so many per unit of size) before a body falls apart into scraps
const HEAL = 1 / 2400; // how fast the marks of bites close
const WOUND = 0.12; // share of capacity a wounded prey loses
// Alarm scent (Schreckstoff): left where a creature was wounded or killed.
const SCENT_TTL = 150;
const SCENT_RANGE = 110;
const GUT_ROOM = 1.2; // a gut holds this many times what the body's reserves do
const DIGEST = 0.003; // of its capacity per tick
const GUT_FULL = 0.35; // with more than this (of capacity) in its gut, a hunter does not strike
const STAND_KELP = 12, STAND_GRASS = 9; // algae per cell at which a bed hides as well as it can
const MEAT_ROT = 2500; // ticks before a carcass's meat rots away
const TORPOR_LEVEL = 0.25; // below this share of capacity, upkeep slows...
const TORPOR_SAVING = 0.35; // ...by this much, and swimming is sluggish
const CANNIBAL_HUNGER = 0.2; // only creatures this starved turn on their own kind
const CANNIBAL_GAIN = 0.6; // and a cannibal meal gives less
// Swarms: a bite on a bigger creature takes a mouthful that grows with the
// biter's size; bites add up, so many small biters can bring down a giant.
const BITE_DAMAGE = 0.8; // energy per bite, per unit of the biter's size^2
const BITE_COOLDOWN = 12; // ticks between bites
const KRILL_ENERGY = 24; // a krill pellet: rich, but small mouths can't handle it well
// Cover and stealth: kelp hides what's inside it from strangers and slows
// swimming; a creature that barely moves can only be seen from close by.
const KELP_HIDE = 0.35; // inside kelp, strangers see you at this share of their range
const KELP_DRAG = 0.8; // swimming in kelp is slower
const STILL_HIDE = 0.45; // a motionless creature is seen at this share of the range
// Sprinting: a burst of speed that drains a stamina reserve, costs energy,
// and makes turning harder; the reserve refills slowly at an easy pace.
const SPRINT_BOOST = 1.8; // acceleration (and top speed) while sprinting
const SPRINT_DRAIN = 1 / 75; // stamina per tick of sprinting (a full reserve lasts 75 ticks)
const SPRINT_REFILL = 1 / 480; // stamina per tick at rest
const SPRINT_TURN = 0.6; // turning while sprinting
// Defences, each with a price (both genes start at zero).
const VENOM = 1.0; // eating a fully poisonous body costs this share of its capacity (biting: of the mouthful)
const VENOM_COST = 0.016; // upkeep of full poison, at size 3.4 (scales like the body's upkeep)
const ARMOUR_DODGE = 0.5; // full armour turns away this share of strikes
const ARMOUR_BLOCK = 0.6; // and blunts this share of a bite
const ARMOUR_COST = 0.01; // upkeep of full armour, at size 3.4
const ARMOUR_SLOW = 0.3; // full armour costs this share of top speed
const NAUSEA = 200; // ticks a poisoned eater feels it (and the inspector shows it)
// behaviours announced in the chronicle when they spread: [instinct, among whom, what they do]
const SPREADS = [
  ['mob', 'hunters', 'mob bigger prey together'],
  ['ambush', 'hunters', 'lie in wait for prey'],
  ['intercept', 'hunters', 'aim ahead of moving prey'],
  ['wary', 'hunters', 'shun glowing prey'],
  ['hide', 'grazers', 'hide in kelp when threatened'],
  ['dash', 'creatures', 'sprint away from danger'],
  ['smell', 'creatures', 'follow the smell of food'],
  ['spare', 'hunters', 'spare their own kind'],
  ['fight', 'creatures', 'fight strangers'],
  ['help', 'creatures', 'feed the hungry'],
  ['cleaner', 'creatures', 'clean others of parasites'],
  ['crowd', 'creatures', 'leave crowded cover'],
  ['puff', 'creatures', 'puff themselves up at danger'],
  ['carry', 'creatures', 'pick up pebbles'],
  ['blood', 'hunters', 'follow the smell of blood'],
];
// Nutrients flowing into the water, per tick in all
const VENT_FEED = 3; // each vent, at full activity
const VENT_MAT = 38; // the bacterial mat around it (algae a cell can hold), living on its chemistry, not on light
const UPWELL_FEED = 8; // each upwelling, at its peak
const BLOOM_FEED = 3; // each drifting bloom, at its peak
const GEYSER_FEED = 5; // a geyser that has just erupted
const KRILL_RATE = 0.12; // krill hatching per tick in the krill swarm, at its peak
const KRILL_MAX = 160;
const MEAT_ENERGY = 12; // a scrap of whale
// Feeding on the living layers. A mouth is good at one thing: filtering plankton
// (0.1), scraping algae (0.5) or sifting detritus (0.9); halfway between two it is
// worse at both than a specialist at either, so guilds can pull apart.
const MOUTHS = [0.1, 0.5, 0.9];
const MOUTH_WIDTH = 0.16;
const FILTER = 4, SCRAPE = 0.18, SIFT = 0.13; // how much each way of feeding takes in
const FULL_P = 20, HALF_A = 8, HALF_D = 5; // where it levels off
const SCARCE_P = 1, SCARCE_A = 3, SCARCE_D = 2; // below about this much in a cell, food is hard to get at
const ASSIMILATE = 0.75; // the rest falls as detritus
const VENT_FLOOR = 0.15; // a vent at the low point of its cycle still gives this share
// The ocean
const SEAGRASS_HIDE = 0.55; // a small body in seagrass is seen at this share of the range
const SEAGRASS_MAX = 3; // bodies this big stick out of the grass
const CREVICE_HIDE = 0.15; // deep in a crevice between rocks
const CREVICE_ENCL = 0.38; // how enclosed by rock a spot must be to count as a crevice
const GEYSER_RUMBLE = 420; // ticks of rumbling before a geyser erupts
const GEYSER_BURST = 140; // ticks an eruption lasts
const GEYSER_CORE = 46; // the scalding core of an erupting geyser
const GEYSER_REACH = 150; // how far its blast pushes
const WHALE_EVERY = 15000; // mean ticks between whale falls
const WHALE_LIFE = 18000; // ticks a carcass keeps feeding scavengers
const WHALE_MEAT = 0.7; // meat pellets per tick a fresh carcass gives off
const SMELL_BLUR = 3; // box-blur radius of the smell of food, in map cells (three passes)
// Bushes: dense cover
const BUSH_HIDE = 0.12; // inside a bush, strangers see you at this share of their range (less if you keep still)
const BUSH_STRIKE = 0.5; // strikes and bites into a bush land this much as often / as hard
const BUSH_ROOM = 0.04; // a bush holds bodies filling this share of it; half full it hides them fully, at one and a half times full not at all
const LEAF_GAP = 7; // the gaps between a bush's leaves: bodies narrower than this slip through, bigger ones cannot get in
const LEAF_R = 5.5; // a leaf's radius (each varies a little)
const CROWD_COST = 0.002; // energy per tick (per unit of capacity) of being packed into an overfull bush, felt as pain
// Fighting and cleaning
const ATTACK_DAMAGE = 0.5; // energy an attack takes, per unit of the attacker's size^2
const ATTACK_COST = 0.2; // energy it costs the attacker, per unit of size^2 (fights stay common: ~35,000 per world)
const ATTACK_COOLDOWN = 15;
const CLEAN_RATE = 0.02; // parasite load picked off per tick of cleaning
const CLEAN_FOOD = 30; // energy a cleaner gets per unit of parasites it eats
// Growing as they eat
const MAX_GROWTH = 2; // a grown creature may keep growing to this many times its adult size
const LONG_LIFE = 3; // eating steadily, a creature can live up to this many times its natural lifespan
// (tested: growing on only above 70% energy left almost no time for it, since
// creatures breed as soon as they pass 80%; a fixed 15% of every meal made
// everyone grow big at once and whole populations starved: it is a gene now)
// Defences
// Gifts: rare inborn powers that mark out whole species. Each has its price.
export const GIFTS = ['', 'bubble burst', 'camouflage', 'electric shock', 'glowing lure', 'venom spit', 'jet escape', 'tail decoy', 'suction gulp', 'echo sense', 'ink cloud', 'stinging veil', 'hammer punch', 'choking slime', 'shell', 'spear lunge', 'flying leap'];
export const GIFT = { bubbles: 1, mask: 2, shock: 3, lure: 4, venom: 5, jet: 6, tail: 7, suction: 8, echo: 9, ink: 10, sting: 11, punch: 12, slime: 13, shell: 14, spear: 15, leap: 16 };
const GIFT_RATE = 0.006; // births by a lone parent that bring a new gift
const CLUTCH = 8; // born together with a new gift (a single newborn mostly dies by chance before it has young)
const GIFT_KNOWN = 6; // a gift this many already have is not given anew
const GIFT_RATE_MEAT = 0.03; // (hunters are few, and so are their young)
const GIFT_APART = 1.5; // how far a gift sets its bearer apart (more than the species threshold)
const GIFT_COST = 0.012; // upkeep of any gift, at size 3.4
const BURST_COST = 0.05, BURST_REST = 480, BURST_SURE = 0.8; // bubbles: energy (of its capacity), ticks between bursts, share of hunters startled
const SPOOK = 55; // ticks a startled hunter swims away
const MASK_HIDE = 0.7; // camouflaged, it is seen from this much closer by
const SHOCK_COST = 0.07, SHOCK_REST = 420, STUN = 75;
const ZAP_STUN = 40, ZAP_R = 3.4; // a hunter's own shock: how long prey is numbed, and how far it reaches, in its radii
const SPIT_R = 80, SPIT_COST = 0.04, SPIT_REST = 330, SPIT_HIT = 0.75;
const JET_COST = 0.035, JET_REST = 300, JET = 3.2; // a jet: energy, rest, times top speed
const TAIL_SHARE = 0.14, TAIL_REST = 1100; // a shed tail: this share of its reserves goes with it; ticks to grow another
const SUCK = 1.1, SUCK_R = 4; // suction: px a tick, reaching this many of the hunter's radii
const ECHO = 0.9; // with echoes, the best hidden are found from this share of full range
const INK_COST = 0.05, INK_REST = 460, INK_TIME = 110, INK_HIDE = 0.2; // ticks hidden behind the ink, and from how near it is then seen
const STING_COST = 0.02, STING_REST = 160, STING = 45, STING_R = 2.4; // a veil of tentacles: ticks of being stunned, reach in its radii
const PUNCH_COST = 0.03, PUNCH_REST = 260, PUNCH_STUN = 50, CRACK = 400; // a punch: ticks until cracked armour is whole again
const SLIME_COST = 0.05, SLIME_REST = 420, SLIME_CLOG = 260; // ticks until clogged jaws are clean
const SHELL_TIME = 170, SHELL_REST = 260; // ticks it can stay withdrawn, and until it can hide again
const SPEAR = 1.4, SPEAR_COST = 0.006; // reach and speed of a spear lunge, against a common one
const LEAP_COST = 0.05, LEAP_REST = 420, AIR = 42, LEAP = 2.5; // ticks out of the water, times top speed
const giftState = () => ({
  giftAt: 0, // its gift is spent until this tick
  stun: 0, spook: 0, spookX: 0, spookY: 0, // ticks of being stunned, or startled and swimming from there
  mask: 0, // how well it blends in, 0..1
  luring: false, lureT: 0, lureX: 0, lureY: 0, lured: 0, lureRest: 0, // its own light is lit; and drawn to another's
  venom: 0, ink: 0, crack: 0, shell: 0, air: 0, // ticks left: weak with venom, behind ink, armour cracked, withdrawn, out of the water
});
const VENOM_TIME = 260, VENOM_SLOW = 0.6, VENOM_DRAIN = 0.0005; // spat venom: ticks, speed left, energy lost per tick (of its capacity)
const LURE_R = 85, LURE_TIME = 90, LURE_REST = 700; // how far the light draws; how long until the curious lose interest, and for how long
const PUFF_SIZE = 1.5; // puffed up, a creature counts (and looks) this much bigger
const PUFF_COST = 0.003; // energy per tick of being puffed (times capacity)
const PUFF_SLOW = 0.5; // and it swims this much slower
const PEBBLE_CELL = 100; // lookup grid for pebbles (one cell each; queries look at the 3x3 around)
const PEBBLE_CARRY_COST = 0.0015; // energy per tick of carrying one (times capacity)
const PEBBLE_SENSE = 40; // how far a pebble can be made out (only up close: an always-on sense adds noise)
// Keen eyes: a costly gene; at full strength it sees through 60% of what
// cover and stillness hide
const EYES_GAIN = 0.6;
const EYES_COST = 0.012; // upkeep of full keen eyes, at size 3.4 (scales with the body)
const POISON = 0.5; // eating a fully toxic body costs this share of the prey's capacity
// Learning by trial and error: a creature that learns adds a small random
// wobble to its turning and swimming. When things go better than usual
// (food) or worse (pain: toxins, heat or cold, poisonous meals, parasites,
// a predator's strike), the connections behind the recent wobble are nudged
// toward or away from it (node perturbation, a gradient-following rule).
// How much is a gene that starts at zero; exploring costs efficiency and the
// plastic brain costs upkeep; nothing learned is inherited.
// (Tested: plain reward-modulated Hebbian learning, with no exploration, could
// only amplify what a creature already did; the learning gene stayed neutral
// on the decision layer and was selected against on the whole brain.)
const LEARN_RATE = 0.1; // weight change per unit of surprise and trace, at learn = 1 (0.06 before the brains grew)
const EXPLORE = 0.3; // wobble (sd, in output units) at learn = 1
const TRACE_DECAY = 0.9; // eligibility traces remember the last ~10 ticks of activity
const PAIN_WEIGHT = 10; // energy lost to the world hurts more than food pleases
const FORGET = 0.0005; // learned changes fade back toward instinct (half-life ~1400 ticks)
const LEARN_COST = 0.005; // basal cost of a fully plastic brain
// Plastic weights: the bias and hidden connections of the turn, thrust, sprint and bite
// outputs (when to dash and what to bite can be learned too, as well as where to swim)
const LEARN_OUTS = [OUT.turn, OUT.thrust, OUT.sprint, OUT.bite];
// cheap wobbles for learners: a table of normal deviates, picked at random
const GAUSS_TABLE = (() => {
  const r = mulberry32(20261220);
  return Float32Array.from({ length: 1024 }, () => gauss(r));
})();
const WREF = 863; // weights counted for genetic distance as in the brain before it grew (so species split as before)
const PLASTIC = Int32Array.from(LEARN_OUTS.flatMap((o) => Array.from({ length: N_HID + 1 }, (_, k) => outputBiasIndex(o) + k)));
// Scratch space for one decision. The history itself is private to each
// animal, in the tail of its eligibility trace.
const CHANGE = new Float64Array(N_HID);
const traceLength = opts => PLASTIC.length + (opts.centered ? N_HID : 0) +
  LEARN_OUTS.length * ((opts.persistence ? 1 : 0) + (opts.efference ? 1 : 0));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// round an object's numbers to 3 decimals (history entries are kept for the whole run)
const round3 = (o) => {
  for (const k in o) if (typeof o[k] === 'number') o[k] = Math.round(o[k] * 1000) / 1000;
  return o;
};

// Why a species died out, from how its last members died.
function extinctionReason(lastCauses) {
  if (!lastCauses || !lastCauses.length) return 'its last members vanished';
  const tally = {};
  for (const c of lastCauses) tally[c] = (tally[c] || 0) + 1;
  const top = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
  return (
    {
      eaten: 'hunted to the last',
      mobbed: 'torn apart by swarms',
      eruption: 'buried by an eruption',
      attacked: 'killed in fights',
      'toxic prey': 'poisoned by what it ate',
      plague: 'wiped out by plague',
      poisoned: 'poisoned by the water',
      heat: 'killed off by the heat',
      cold: 'killed off by the cold',
      meteor: 'destroyed by a meteor',
      'old age': 'it stopped having young',
      starved: 'starved, outcompeted for food',
    }[top] || 'its last members vanished'
  );
}

// History is saved column by column: the same keys in every entry made it
// the second-largest part of a save.
const H_TOP = ['tick', 'pop', 'food', 'herb', 'omni', 'carn'];
function packHistory(hist) {
  const tr = [...new Set(hist.flatMap((h) => Object.keys(h.tr || {})))];
  const ins = [...new Set(hist.flatMap((h) => Object.keys(h.ins || {})))];
  const rows = hist.map((h) => [...H_TOP.map((k) => h[k]), ...tr.map((k) => h.tr?.[k] ?? null), ...ins.map((k) => h.ins?.[k] ?? null), h.s3 || null, h.s3 ? null : h.sp || null]);
  return { packed: 1, tr, ins, rows };
}
function unpackHistory(o) {
  if (!o || Array.isArray(o)) return o || []; // older saves stored entries as they are
  return o.rows.map((r) => {
    const h = {};
    let i = 0;
    for (const k of H_TOP) h[k] = r[i++];
    h.tr = {};
    for (const k of o.tr) h.tr[k] = r[i++];
    h.ins = {};
    for (const k of o.ins) h.ins[k] = r[i++];
    const s3 = r[i++], sp = r[i++];
    if (s3) h.s3 = s3;
    else if (sp) h.sp = sp;
    return h;
  });
}

// ---------------------------------------------------------------- genomes

// Genome: body traits, a brain, and v3 genes:
//  sexual — the chance of seeking a mate instead of splitting alone (starts at 0)
//  imm    — an immune type: 4 loci with 4 alleles each, packed into 8 bits
//  tOpt   — preferred temperature (0..1); tWidth — half-width of the comfort band
//  tox    — toxin resistance (0..1, starts at 0)
//  mouth  — what plant food it is built for: 0.1 filters plankton, 0.5 scrapes algae, 0.9 sifts detritus
//  learn  — how much the brain adapts during life (0..1, starts at 0)
export function randomGenome(rng) {
  const w = new Float32Array(N_WEIGHTS);
  const scale = randomGenome.scale ?? 0.35;
  // the senses and outputs that predate v3 start random; the new ones start switched off
  for (let h = 0; h < N_HID; h++) for (let i = 0; i < V2_INPUTS; i++) w[h * N_IN + i] = gauss(rng) * scale;
  for (let o = 0; o < V2_OUTPUTS; o++) {
    const base = outputBiasIndex(o);
    for (let k = 0; k <= N_HID; k++) w[base + k] = gauss(rng) * scale;
  }
  for (let o = V2_OUTPUTS; o < N_OUT; o++) w[outputBiasIndex(o)] = DEFAULT_BIAS[o] ?? 0;
  return {
    w,
    size: 3 + rng() * 3,
    sense: 60 + rng() * 80,
    diet: rng() < (randomGenome.predatorShare ?? 0.3) ? 0.4 + rng() * 0.5 : rng() * 0.3,
    osc: 0.01 + rng() * 0.08,
    sexual: 0,
    imm: (rng() * 256) | 0,
    tOpt: 0.35 + rng() * 0.3,
    tWidth: 0.18,
    tox: 0,
    learn: 0,
    poison: 0,
    armour: 0,
    grow: 0.04,
    eyes: 0,
    mouth: rng(),
    gift: 0,
    leak: new Float32Array(N_HID),
  };
}

// The first cell: faint random wiring for evolution to work with, and the one
// instinct life starts with: steer toward food and keep moving.
export function firstCellGenome(rng) {
  const w = new Float32Array(N_WEIGHTS);
  for (let h = 0; h < N_HID; h++) for (let i = 0; i < V2_INPUTS; i++) w[h * N_IN + i] = gauss(rng) * 0.06;
  for (let o = 0; o < V2_OUTPUTS; o++) {
    const base = outputBiasIndex(o);
    for (let k = 0; k <= N_HID; k++) w[base + k] = gauss(rng) * 0.06;
  }
  for (let o = V2_OUTPUTS; o < N_OUT; o++) w[outputBiasIndex(o)] = DEFAULT_BIAS[o] ?? 0;
  w[0 * N_IN + IN.food] = 2.2; // hidden neuron 0 reads the bearing of the nearest food
  w[outputBiasIndex(OUT.turn) + 1 + 0] = 1.6; // and steers toward it
  w[1 * N_IN + IN.bias] = 0.8; // hidden neuron 1 is always on
  w[outputBiasIndex(OUT.thrust) + 1 + 1] = 0.9; // and keeps the cell swimming
  // a primordial reflex, as in bacteria: turn away from rising toxins
  // (tested: without it, avoidance never evolved within 60k ticks although
  // poison killed ~1300 creatures per world; evolution can still drop it)
  w[2 * N_IN + IN.toxinDir] = 2.0;
  w[outputBiasIndex(OUT.turn) + 1 + 2] = -1.0;
  // born by a hot vent, it is comfortable in warm water
  return { w, size: 3.4, sense: 95, diet: 0.08, osc: 0.03 + rng() * 0.03, sexual: 0, imm: (rng() * 256) | 0, tOpt: 0.65, tWidth: 0.2, tox: 0, learn: 0, poison: 0, armour: 0, grow: 0.04, eyes: 0, mouth: 0.5, gift: 0, leak: new Float32Array(N_HID) };
}

export function cloneGenome(g) {
  return { w: new Float32Array(g.w), size: g.size, sense: g.sense, diet: g.diet, osc: g.osc, sexual: g.sexual, imm: g.imm, tOpt: g.tOpt, tWidth: g.tWidth, tox: g.tox, learn: g.learn, explore: g.explore, attune: g.attune, ear: g.ear, extra: cloneUnits(g.extra), poison: g.poison ?? 0, armour: g.armour ?? 0, grow: g.grow ?? 0.04, eyes: g.eyes ?? 0, mouth: g.mouth ?? 0.5, gift: g.gift ?? 0, leak: g.leak ? Float32Array.from(g.leak) : new Float32Array(N_HID) };
}

// The pedigree audit needs the same exposure as the real litter, taken
// before either parent invests energy in it.
export function mutationRate(p, opts) {
  const exposure = opts.environment ? Math.min(1.5, p.toxHere * (1 - 0.5 * p.genome.tox) + p.heatStress * 1.5) : 0;
  return opts.mutation * (1 + STRESS_MUTAGEN * exposure);
}

export function mutate(g, rng, rate, variation = {}, neural = rng) {
  const c = cloneGenome(g);
  const w = c.w;
  // A lower point scale keeps more of a working circuit intact between
  // larger variations. Body variation has an independent step size.
  const point = rate * (variation.pointScale ?? 1);
  const p = 0.06 * point;
  for (let i = 0; i < N_WEIGHTS; i++) {
    if (rng() < p) w[i] += gauss(rng) * 0.4;
    else if (rng() < 0.002 * point) w[i] = gauss(rng) * 0.8;
  }
  if (variation.branching && rng() < variation.branching * rate) {
    if (variation.context && neural() < variation.context) splitCircuit(c, neural, false, true);
    else branchSense(w, rng);
  }
  if (variation.splitCircuit && rng() < variation.splitCircuit * rate) splitCircuit(c, rng);
  if (variation.mirror && rng() < variation.mirror * rate) splitCircuit(c, rng, true);
  const step = rate * (variation.traitScale ?? 1);
  c.size = clamp(c.size + gauss(rng) * 0.22 * step, 2, 12);
  c.sense = clamp(c.sense + gauss(rng) * 6 * step, 30, 200);
  c.diet = clamp(c.diet + gauss(rng) * 0.035 * step, 0, 1);
  c.mouth = clamp(c.mouth + gauss(rng) * 0.03 * step, 0, 1);
  c.osc = clamp(c.osc + gauss(rng) * 0.004 * rate, 0.004, 0.2);
  if (rng() < 0.08 * rate) c.sexual = clamp(c.sexual + gauss(rng) * 0.08, 0, 1);
  c.tOpt = clamp(c.tOpt + gauss(rng) * 0.02 * step, 0, 1);
  c.tWidth = clamp(c.tWidth + gauss(rng) * 0.01 * step, 0.05, 0.5);
  if (rng() < 0.3 * rate) c.tox = clamp(c.tox + gauss(rng) * 0.04, 0, 1);
  if (rng() < 0.15 * rate) c.learn = clamp(c.learn + gauss(rng) * 0.06, 0, 1);
  // Trying something new and changing a decision after the outcome
  // are separate heritable traits. An older ocean consumes no extra draws.
  if (variation.exploration != null) {
    c.explore ??= variation.exploration;
    if (neural() < 0.15 * rate) c.explore = clamp(c.explore + gauss(neural) * 0.06, 0, 1);
  }
  if (rng() < 0.2 * rate) c.poison = clamp(c.poison + gauss(rng) * 0.05, 0, 1);
  if (rng() < 0.2 * rate) c.armour = clamp(c.armour + gauss(rng) * 0.05, 0, 1);
  if (rng() < 0.2 * rate) c.grow = clamp(c.grow + gauss(rng) * 0.02, 0, 0.3);
  if (rng() < 0.2 * rate) c.eyes = clamp((c.eyes ?? 0) + gauss(rng) * 0.05, 0, 1);
  // a hidden neuron may become slower or quicker (a short memory)
  if (rng() < 0.25 * rate) {
    const h = (rng() * N_HID) | 0;
    c.leak[h] = clamp(c.leak[h] + gauss(rng) * 0.15, 0, 0.95);
  }
  if (rng() < 0.02 * rate) {
    const k = ((rng() * 4) | 0) * 2;
    c.imm = (c.imm & ~(3 << k)) | (((rng() * 4) | 0) << k);
  }
  if (variation.circuits && rate > 0) mutateUnits(c, neural, rate, variation);
  // A single link may appear, change sign or destination, or disappear.
  // Its sensory calibration is acquired independently of its inherited wiring.
  if (variation.collective && rate > 0) {
    if (c.ear != null && neural() < 0.012 * rate) {
      c.attune = c.ear = undefined;
    } else if (neural() < 0.04 * rate) {
      c.attune = clamp((c.attune || 0) + 0.42 * gauss(neural), -1, 1);
      if (c.ear == null || neural() < 0.25) c.ear = (neural() * N_HID) | 0;
    }
  }
  return c;
}

// Sexual offspring: each hidden neuron (with its incoming and outgoing
// weights) comes whole from one parent, so working circuits stay intact;
// each body trait and each immune locus also comes from one parent or the other.
export function crossover(a, b, rng, mode = 'blocks', neural = rng) {
  const w = new Float32Array(N_WEIGHTS);
  const aw = a.w, bw = b.w;
  let pick = null;
  if (mode === 'blend') {
    // polygenic inheritance: each weight near the parents' midpoint, with
    // scatter that grows with how much the parents differ
    for (let i = 0; i < N_WEIGHTS; i++) {
      const d = aw[i] - bw[i];
      w[i] = (aw[i] + bw[i]) * 0.5 + (d === 0 ? 0 : gauss(rng) * Math.abs(d) * 0.25);
    }
  } else {
    pick = new Uint8Array(N_BLOCKS);
    for (let k = 0; k < N_BLOCKS; k++) pick[k] = rng() < 0.5 ? 1 : 0;
    for (let i = 0; i < N_WEIGHTS; i++) w[i] = pick[BLOCK_OF[i]] ? bw[i] : aw[i];
  }
  const either = (x, y) => (rng() < 0.5 ? x : y);
  let imm = 0;
  for (let k = 0; k < 8; k += 2) imm |= ((rng() < 0.5 ? a.imm : b.imm) >> k & 3) << k;
  return {
    w,
    size: either(a.size, b.size),
    sense: either(a.sense, b.sense),
    diet: either(a.diet, b.diet),
    osc: either(a.osc, b.osc),
    sexual: either(a.sexual, b.sexual),
    imm,
    tOpt: either(a.tOpt, b.tOpt),
    tWidth: either(a.tWidth, b.tWidth),
    tox: either(a.tox, b.tox),
    learn: either(a.learn, b.learn),
    extra: inheritUnits(a.extra, b.extra, neural),
    // Segregate with an ordinary heritable block. A neutral marker
    // must not reroll any of the other traits or their mutations.
    ear: pick ? (pick[N_HID] ? b.ear : a.ear) : (a.ear ?? b.ear),
    attune: pick ? (pick[N_HID] ? b.attune : a.attune) :
      (a.attune == null && b.attune == null ? undefined : ((a.attune ?? 0) + (b.attune ?? 0)) * 0.5),
    explore: a.explore == null && b.explore == null ? undefined :
      (neural() < 0.5 ? a.explore ?? a.learn : b.explore ?? b.learn),
    poison: either(a.poison ?? 0, b.poison ?? 0),
    armour: either(a.armour ?? 0, b.armour ?? 0),
    grow: either(a.grow ?? 0.04, b.grow ?? 0.04),
    eyes: either(a.eyes ?? 0, b.eyes ?? 0),
    mouth: either(a.mouth ?? 0.5, b.mouth ?? 0.5),
    gift: (a.gift ?? 0) === (b.gift ?? 0) ? a.gift ?? 0 : either(a.gift ?? 0, b.gift ?? 0),
    leak: Float32Array.from({ length: N_HID }, (_, h) => {
      const la = a.leak ? a.leak[h] : 0, lb = b.leak ? b.leak[h] : 0;
      return pick ? (pick[h] ? lb : la) : (la + lb) / 2;
    }),
  };
}

// immune loci that differ between two immune types (0..4)
export function immMismatch(a, b) {
  const x = a ^ b;
  return (x & 3 ? 1 : 0) + (x & 12 ? 1 : 0) + (x & 48 ? 1 : 0) + (x & 192 ? 1 : 0);
}

function leakDistance(a, b) {
  if (!a.leak || !b.leak) return 0;
  let d = 0;
  for (let h = 0; h < N_HID; h++) d += Math.abs(a.leak[h] - b.leak[h]);
  return (d / N_HID) * 0.6;
}

// A cheaper estimate (every third weight) for comparing whole populations.
function quickDistance(a, b) {
  const aw = a.w, bw = b.w;
  let s = 0;
  let n = 0;
  for (let i = 0; i < N_WEIGHTS; i += 3, n++) s += Math.abs(aw[i] - bw[i]);
  return (s / (WREF / 3)) * 2.2 + leakDistance(a, b) + Math.abs(a.size - b.size) / 2.5 + Math.abs(a.sense - b.sense) / 70 + Math.abs(a.diet - b.diet) * 3 + Math.abs(a.tOpt - b.tOpt) * 2 + Math.abs(a.tox - b.tox) * 1.5 + Math.abs((a.poison ?? 0) - (b.poison ?? 0)) * 1.5 + Math.abs((a.armour ?? 0) - (b.armour ?? 0)) * 1.5 + Math.abs((a.eyes ?? 0) - (b.eyes ?? 0)) * 1.5 + Math.abs((a.mouth ?? 0.5) - (b.mouth ?? 0.5)) * 2 + ((a.gift ?? 0) !== (b.gift ?? 0) ? GIFT_APART : 0);
}

export function geneticDistance(a, b) {
  let s = 0;
  for (let i = 0; i < N_WEIGHTS; i++) s += Math.abs(a.w[i] - b.w[i]);
  return (s / WREF) * 2.2 + leakDistance(a, b) + Math.abs(a.size - b.size) / 2.5 + Math.abs(a.sense - b.sense) / 70 + Math.abs(a.diet - b.diet) * 3 + Math.abs(a.tOpt - b.tOpt) * 2 + Math.abs(a.tox - b.tox) * 1.5 + Math.abs((a.poison ?? 0) - (b.poison ?? 0)) * 1.5 + Math.abs((a.armour ?? 0) - (b.armour ?? 0)) * 1.5 + Math.abs((a.eyes ?? 0) - (b.eyes ?? 0)) * 1.5 + Math.abs((a.mouth ?? 0.5) - (b.mouth ?? 0.5)) * 2 + ((a.gift ?? 0) !== (b.gift ?? 0) ? GIFT_APART : 0);
}

export function encodeGenome(g) {
  // weights as 16-bit steps of 1/2048 (half the size of float32; older saves use w)
  const r4 = (v) => Math.round(v * 10000) / 10000;
  return { q: quantToB64(g.w), size: r4(g.size), sense: r4(g.sense), diet: r4(g.diet), osc: r4(g.osc), s: r4(g.sexual), m: g.imm, tO: r4(g.tOpt), tW: r4(g.tWidth), tx: r4(g.tox), l: r4(g.learn), ex: g.explore == null ? undefined : r4(g.explore), ear: g.ear, atn: g.attune == null ? undefined : r4(g.attune), circuits: encodeUnits(g.extra), po: r4(g.poison ?? 0), ar: r4(g.armour ?? 0), gr: r4(g.grow ?? 0.04), ey: r4(g.eyes ?? 0), mo: r4(g.mouth ?? 0.5), ...(g.gift ? { gi: g.gift } : {}), ...(g.leak && g.leak.some((v) => v > 0) ? { lk: Array.from(g.leak, (v) => Math.round(v * 1000) / 1000) } : {}) };
}
export function decodeGenome(o) {
  const w = migrateWeights(o.q ? b64ToQuant(o.q) : b64ToF32(o.w));
  return { w, size: +o.size, sense: +o.sense, diet: +o.diet, osc: +o.osc, sexual: clamp(+(o.s ?? 0), 0, 1), imm: (o.m ?? 0) & 255, tOpt: clamp(+(o.tO ?? 0.5), 0, 1), tWidth: clamp(+(o.tW ?? 0.18), 0.05, 0.5), tox: clamp(+(o.tx ?? 0), 0, 1), learn: clamp(+(o.l ?? 0), 0, 1), ear: Number.isInteger(o.ear) && o.ear >= 0 && o.ear < N_HID ? o.ear : undefined, attune: Number.isFinite(o.atn) ? clamp(o.atn, -1, 1) : undefined, extra: decodeUnits(o.circuits), explore: Number.isFinite(o.ex) ? clamp(o.ex, 0, 1) : undefined, poison: clamp(+(o.po ?? 0), 0, 1), armour: clamp(+(o.ar ?? 0), 0, 1), grow: clamp(+(o.gr ?? 0.04), 0, 0.3), eyes: clamp(+(o.ey ?? 0), 0, 1), mouth: clamp(+(o.mo ?? 0.5), 0, 1), gift: GIFTS[o.gi] ? +o.gi : 0, leak: Float32Array.from({ length: N_HID }, (_, h) => clamp(+((o.lk && o.lk[h]) ?? 0), 0, 0.95)) };
}

// Shareable DNA codes: a creature's genome plus its species' name and colour.
export function genomeToDNA(g, sp) {
  const payload = JSON.stringify({ v: 3, n: sp?.name, h: sp?.hue, g: encodeGenome(g) });
  return 'TIDEPOOL-DNA:' + btoa(unescape(encodeURIComponent(payload)));
}
export function dnaToGenome(code) {
  const m = String(code).trim().match(/^TIDEPOOL-DNA:([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('That does not look like a tidepool DNA code.');
  let o;
  try {
    o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
  } catch {
    throw new Error('That DNA code is damaged.');
  }
  if (o.v !== 2 && o.v !== 3) throw new Error('That DNA comes from an unknown version of tidepool.');
  return { genome: decodeGenome(o.g), name: o.n, hue: o.h };
}

// Derived physiology — the trade-offs that make evolution interesting.
// The body follows its current size (creatures grow up); lifespan follows adult size.
// With Kleiber scaling, upkeep grows with size^1.5 like real animals' (mass^0.75),
// so a big body is cheaper per unit of mass; the two agree at size 4.
export function physiology(g, size = g.size, kleiber = true) {
  const s = size;
  const sizeCost = kleiber ? 0.0048 * Math.pow(s, 1.5) : 0.0024 * s * s;
  return {
    radius: s,
    cap: 30 + s * s * 5,
    maxSpeed: 2.7 * Math.pow(4 / s, 0.45) * (1 - ARMOUR_SLOW * (g.armour ?? 0)),
    // tolerance is not free: a wide comfort band and toxin resistance cost upkeep
    basal: 0.014 + sizeCost + g.sense * 0.00022 + (g.tWidth ?? 0.18) * TOLERANCE_COST + (g.tox ?? 0) * RESIST_COST + (g.learn ?? 0) * LEARN_COST + (g.extra ? g.extra.length * UNIT_COST : 0) + ((g.poison ?? 0) * VENOM_COST + (g.armour ?? 0) * ARMOUR_COST + (g.eyes ?? 0) * EYES_COST + (g.gift ? GIFT_COST : 0)) * Math.pow(s / 3.4, 1.5),
    lifespan: 2600 + g.size * 320,
    agility: clamp(Math.pow(3.4 / s, 0.3), 0.85, 1.2), // (tested: sqrt within 0.7..1.35 shrank adults to the minimum size)
  };
}

// Curated starting conditions. `opts` override DEFAULTS; `setup` runs once
// on a brand-new world (before the first tick).
// New open seas opt in at creation. Existing seas keep their saved rules.
export const OCEAN = {
  freeResponses: true, localMotion: true, lateral: 2, contrast: 4.5, roughWater: true,
  pointScale: 0.002, branching: 0.55, mirror: 0.46, traitScale: 2, visualLock: 2.5,
  fronts: true, loom: true, batch: 5,
};
const NURSERY = {
  origin: 'nursery', branching: 0.5, pointScale: 0.1, localMotion: true, gifts: false, brood: 4,
  width: 2000, height: 1200, islands: 1, boulderFields: 6, atoll: false,
  kelp: 2, bushes: 4, pebbles: 64, vents: 2, plumes: 1, geysers: 1,
  fertility: 1.6, inlet: 1.5, upwellings: 5, minPop: 0, krill: false,
};
// Learning and its species-wide variant differ by one condition. Neither
// replaces the viewer's regular sea or changes the rules of an old save.
const LEARNING = {
  ...OCEAN, exploration: 0.15, credit: 30, learningCap: 0.05,
  centered: true, circuits: 0.025, context: 0,
};
export const SCENARIOS = {
  open: { name: 'Open ocean', blurb: 'One cell by a vent. Everything else evolves.', opts: OCEAN },
  learning: {
    name: 'Learning ocean',
    blurb: 'Evolve a second layer and test how a family learns.',
    labOnly: true,
    opts: LEARNING,
  },
  shared: {
    name: 'Species memory',
    blurb: 'Young may use a food forecast fitted to their species’ meals.',
    labOnly: true,
    opts: { ...LEARNING, collective: true },
  },
  nursery: {
    name: 'Nursery',
    blurb: 'Hunters among young filter feeders. Will schools evolve?',
    opts: NURSERY,
  },
  estuary: {
    name: 'Tidal estuary',
    blurb: 'Three ways to feed as the tide brings fresh plankton.',
    opts: { ...NURSERY, localInlet: true, tides: true, splitCircuit: 0.2, niches: true },
  },
  soup: {
    name: 'Primordial soup',
    blurb: 'Hundreds of random organisms at once.',
    opts: { origin: 'soup', initialPop: 380 },
  },
  divided: {
    name: 'Divided ocean',
    blurb: 'Two walls split the sea into separate worlds.',
    opts: {},
    setup: (w) => w.splitOcean(),
  },
  archipelago: {
    name: 'Archipelago',
    blurb: 'Seven islands with narrow straits between.',
    opts: { islands: 7 },
  },
  volcanic: {
    name: 'Volcanic vents',
    blurb: 'Hot, toxic water breeds mutants and specialists.',
    opts: { vents: 7, plumes: 10, geysers: 7, climate: 0.05 },
  },
  ice: {
    name: 'Ice age',
    blurb: 'Cold everywhere but around the vents.',
    opts: { climate: -0.2 },
  },
  redtides: {
    name: 'Red tides',
    blurb: 'Plankton blooms that sometimes turn toxic.',
    opts: { redTides: true },
  },
  lean: {
    name: 'Lean times',
    blurb: 'Scarce food and harsh winters.',
    opts: { fertility: 0.45, seasons: 0.9 },
  },
  hothouse: {
    name: 'Hothouse',
    blurb: 'Rich water and fast mutation.',
    opts: { fertility: 1.4, mutation: 2 },
  },
  still: {
    name: 'Still waters',
    blurb: 'No seasons, no plagues.',
    opts: { seasons: 0, plagues: false },
  },
};

// what a creature lives on
export const guildWord = (d, mouth = 0.5) => (d > 0.6 ? 'predator' : d > 0.3 ? 'omnivore' : mouth < 1 / 3 ? 'filter feeder' : mouth < 2 / 3 ? 'grazer' : 'sifter');

// A moving body shelters water behind and beside it. (dx, dy) points
// from the recipient to the source. Only the source's size, motion and
// separation enter this calculation. No steering or species information.
export function wakeCover(o, dx, dy, d2) {
  const reach = Math.min(MAX_WAKE, 10 * o.size);
  if (d2 >= reach * reach || o.heldBy) return 0;
  const v2 = o.vx * o.vx + o.vy * o.vy;
  const along = dx * o.vx + dy * o.vy;
  if (along < 0 && along * along > 0.12 * d2 * v2) return 0;
  return (1 - d2 / (reach * reach)) * Math.min(1, v2 / 2.25);
}

// Charge only for extra effort in uneven flow, most at high power.
// Even completely sheltered swimming pays the full still-water cost.
export function swimmingLoad(work, shear, shelter) {
  return 1 + 1.6 * Math.min(1, work) * shear * (1 - shelter);
}

// How hard is it to single out one image? A distractor must occupy
// nearby visual space, have a similar apparent size and move similarly.
// Positions and velocities are relative to the observer. No kin, diet,
// school membership or motor instructions enter the calculation.
export function visualOverlap(eye, target, other) {
  const x = target.x - eye.x, y = target.y - eye.y;
  const u = other.x - eye.x, v = other.y - eye.y;
  const r2 = x * x + y * y, s2 = u * u + v * v;
  if (x * u + y * v <= 0 || s2 < 1 || r2 < 1) return 0;
  const scale = Math.sqrt(r2 / s2);
  const relativeSize = scale * other.radius / target.radius;
  if (relativeSize < 0.45 || relativeSize > 2.2) return 0;
  const spread = (x * v - y * u) ** 2 / (r2 * s2);
  const du = target.vx - eye.vx - (other.vx - eye.vx) * scale;
  const dv = target.vy - eye.vy - (other.vy - eye.vy) * scale;
  const size = Math.min(relativeSize, 1 / relativeSize);
  return size * size / ((1 + 4 * spread) * (1 + 2 * (du * du + dv * dv)));
}

// ---------------------------------------------------------------- spatial hash

// Flat grid rebuilt every tick with a counting sort into typed arrays:
// no per-cell arrays to allocate or clear (that was ~11% of a tick).
class Grid {
  constructor(w, h) {
    this.cols = Math.ceil(w / CELL);
    this.rows = Math.ceil(h / CELL);
    const n = this.cols * this.rows;
    this.start = new Int32Array(n + 1);
    this.fill = new Int32Array(n);
    this.items = new Int32Array(256);
    this.cellOf = new Int32Array(256);
  }
  build(list) {
    const { cols, rows, start, fill } = this;
    const n = list.length;
    if (this.items.length < n) {
      this.items = new Int32Array(n * 2);
      this.cellOf = new Int32Array(n * 2);
    }
    const { items, cellOf } = this;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      const o = list[i];
      const c = Math.min(rows - 1, (o.y / CELL) | 0) * cols + Math.min(cols - 1, (o.x / CELL) | 0);
      cellOf[i] = c;
      start[c + 1]++;
    }
    for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
    fill.set(start.subarray(0, cols * rows));
    for (let i = 0; i < n; i++) items[fill[cellOf[i]]++] = i;
  }
  // Calls fn(idx) for each item in cells overlapping a radius around (x, y).
  query(x, y, r, fn) {
    const { cols, rows, start, items } = this;
    const x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(cols - 1, Math.floor((x + r) / CELL));
    const y0 = Math.max(0, Math.floor((y - r) / CELL)), y1 = Math.min(rows - 1, Math.floor((y + r) / CELL));
    for (let gy = y0; gy <= y1; gy++) {
      for (let k = start[gy * cols + x0], e = start[gy * cols + x1 + 1]; k < e; k++) fn(items[k]);
    }
  }
}

// ---------------------------------------------------------------- world

export class World {
  constructor(seed = 1, opts = OCEAN, { empty = false } = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.W = this.opts.width;
    this.H = this.opts.height;
    this.tick = 0;
    this.nextId = 1;
    this.nextSpeciesId = 1;
    this.creatures = [];
    this.food = []; // meat and krill adrift: {x, y, e, alive, t: 2 meat, 3 krill}
    this.species = new Map();
    this.living = [];
    this.experience = this.opts.collective ? new Experience() : null;
    this.events = [];
    this.eventSeq = 0;
    this.history = [];
    this.historyEvery = 25;
    this.archive = [];
    this.stats = { births: 0, deaths: 0, spawns: 0, kills: 0, maxGen: 0 };
    this.rocks = []; // reefs: solid circles {x, y, r} that block movement
    this.rockCells = new Map();
    this.rockCols = Math.ceil(this.W / CELL);
    this.marks = []; // notable moments, drawn on the history charts
    this.flags = {}; // one-off milestones already announced
    this.strikes = []; // recent strikes and how they ended, for the renderer (not saved)
    this.flashes = []; // recent matings, for the renderer (not saved)
    this.scents = []; // alarm scents (not saved)
    this.records = {
      oldest: null, // {value, name, hue, id}
      prolific: null,
      deadliest: null,
      dynasty: null, // longest-lived species
    };
    this.creatureGrid = new Grid(this.W, this.H);
    this.foodGrid = new Grid(this.W, this.H);
    this.thinkers = [];
    this.inBush = [];
    this.vents = [];
    // environment maps: temperature and toxicity, with their gradients
    this.envCols = Math.ceil(this.W / ENV_CELL);
    this.envRows = Math.ceil(this.H / ENV_CELL);
    const nEnv = this.envCols * this.envRows;
    this.envT = new Float32Array(nEnv);
    this.envX = new Float32Array(nEnv);
    this.envTgx = new Float32Array(nEnv);
    this.envTgy = new Float32Array(nEnv);
    this.envXgx = new Float32Array(nEnv);
    this.envXgy = new Float32Array(nEnv);
    this.plumes = [];
    this.blooms = [];
    this.kelp = []; // kelp forests {x, y, r}
    this.bushes = []; // dense thickets {x, y, r, age, life}
    this.upwellings = []; // {x, y, r, peak}: rich water wells up once a year
    this.coverVersion = 0;
    this.leaves = []; // every bush leaf {x, y, r}: solid
    this.leafCells = [];
    this.leafCache = new WeakMap(); // bush -> its leaves (worked out from the bush, not saved)
    this.pebbles = []; // loose stones {x, y, r, held}
    this.pebbleCells = new Map();
    this.pebblesDirty = true;
    this.smell = null; // smells far beyond sight: plankton, algae, detritus, meat
    this.envPhase = [0, 0, 0];
    // the ocean: a seascape worked out from the seed, never saved
    this.geysers = [];
    this.whales = [];
    this.nextWhale = 0;
    this.terrain = new Terrain(this.seed, this.W, this.H, this.opts);
    this.flow = new Flow(this.terrain, this.opts);
    this.flow.update(0);
    this.fields = new Fields(this.terrain, this.flow, { empty, suspension: this.opts.suspension });
    this.light = this.daylight();
    if (empty) return;
    for (let i = 0; i < this.opts.vents; i++) {
      this.vents.push({
        x: this.rng() * this.W,
        y: this.rng() * this.H,
        a: this.rng() * TAU,
        r: 90 + this.rng() * 90,
        per: 40000 + this.rng() * 50000, // its long cycle of activity
        ph: i === 0 ? Math.PI / 2 : this.rng() * TAU, // (the first vent, where life begins, starts at its peak)
      });
      // in the ocean the vents line the trench
      const spots = this.terrain.ventSpots;
      if (spots.length) {
        const v = this.vents[this.vents.length - 1];
        v.x = spots[i % spots.length].x;
        v.y = spots[i % spots.length].y;
      }
    }
    for (const g of this.terrain.geyserSpots.slice(0, this.opts.geysers | 0)) {
      const per = Math.round(2600 + this.rng() * 2600);
      this.geysers.push({ x: g.x, y: g.y, per, next: Math.round(1500 + this.rng() * per), burst: -1 });
    }
    this.nextWhale = Math.round(WHALE_EVERY * (0.5 + this.rng()));
    this.seedEnvironment(this.rng);
    for (let i = 0; i < (this.opts.kelp | 0); i++) this.kelp.push(this.newKelp(this.rng));
    for (let i = 0; i < (this.opts.upwellings | 0); i++) this.upwellings.push(this.newUpwelling(this.rng, i));
    for (let i = 0; i < (this.opts.bushes | 0); i++) this.bushes.push(this.newBush(this.rng, true));
    this.rebuildLeaves();
    for (let i = 0; i < (this.opts.pebbles | 0); i++) this.pebbles.push(this.newPebble(this.rng));
    for (let i = 0; i < (this.opts.blooms | 0); i++) this.blooms.push(this.newBloom(this.rng, true, i === 0 && this.opts.krill !== false));
    this.rebuildSources();
    this.fields.settle();
    this.rebuildSmell();
    if (this.opts.origin === 'nursery') {
      this.seedNursery();
    } else if (this.opts.origin === 'cell') {
      // Life begins once: a single cell by a vent. Everything descends from it.
      this.firstCell = firstCellGenome(this.rng);
      if (this.opts.exploration != null) this.firstCell.explore = this.opts.exploration;
      if (this.opts.freeResponses) {
        // Remove even the founder's faint random reactions to other animals.
        for (let h = 0; h < N_HID; h++) this.firstCell.w.fill(0, h * N_IN + IN.peer, h * N_IN + IN.energy);
      }
      const v = this.vents[0];
      // it is born comfortable at its own vent (tested: a warm-loving first cell nearly froze in the ice age)
      this.envSample(v.x, v.y);
      this.firstCell.tOpt = clamp(this.eT, 0.15, 0.85);
      // its other instinct: it does not bite its own kind. It only matters once a lineage eats
      // meat, and evolution can drop it (without it, a hunter's first instinct, to bite whatever
      // it touches, falls on its own young)
      if (this.opts.kinReflex !== false) {
        if (this.opts.freeResponses) {
          // The kin marker can inhibit biting, never steer the founder.
          for (let o = 0; o < N_OUT; o++) this.firstCell.w[outputBiasIndex(o) + 4] = 0;
        }
        this.firstCell.w[3 * N_IN + IN.kinFlag] = 2.0;
        this.firstCell.w[3 * N_IN + IN.energy] = 1.6; // (unless it is starving)
        this.firstCell.w[3 * N_IN + IN.bias] = -0.2;
        this.firstCell.w[outputBiasIndex(OUT.bite) + 1 + 3] = -2.0;
      }
      const n = Math.max(1, this.opts.originCells | 0);
      for (let i = 0; i < n; i++) {
        const g = i === 0 ? cloneGenome(this.firstCell) : mutate(this.firstCell, this.rng, 1);
        this.spawnCreature(g, { x: this.clampX(v.x + gauss(this.rng) * 15), y: this.clampY(v.y + gauss(this.rng) * 15), energy: physiology(g).cap * 0.6 });
      }
      this.log(
        n === 1
          ? 'Life begins. A single cell drifts in the warm water by a vent. Everything that will ever live here descends from it.'
          : `Life begins. ${n} cells drift in the warm water by a vent. Everything that will ever live here descends from them.`,
        'milestone',
      );
    } else {
      for (let i = 0; i < this.opts.initialPop; i++) this.spawnCreature(randomGenome(this.rng), this.ventSpot());
      this.log(`Life floods a new sea. ${this.creatures.length} random organisms drift in the water, each the seed of its own lineage.`, 'info');
    }
  }

  seedNursery() {
    this.flags.firstPredator = true; // present from the start
    // Each line begins with the same foraging reflex as the first cell.
    // Clear even the faint random responses to neighbours and danger.
    // All animals start scattered independently, with random headings.
    for (let line = 0; line < 5; line++) {
      const g = firstCellGenome(this.rng), hunter = line === 4;
      for (let h = 0; h < N_HID; h++) g.w.fill(0, h * N_IN + IN.peer, h * N_IN + IN.energy);
      g.mouth = this.opts.niches && !hunter ? [0.1, 0.1, 0.5, 0.9][line] : 0.1;
      g.size = hunter ? 5.2 : 3.2;
      g.diet = hunter ? 0.9 : 0.05;
      g.tOpt = 0.5;
      const sp = this.newSpecies(g, null, (line * 137.5 + 28) % 360);
      sp.announced = true;
      const founders = hunter ? 3 : 32;
      this.stats.spawns += founders;
      for (let i = 0; i < founders; i++) {
        this.spawnCreature(cloneGenome(g), { species: sp, ...this.terrain.waterSpot(this.rng, 0.08, 0.55, 15) });
      }
    }
    this.updateSpecies();
    this.log(this.opts.niches ? 'Filter feeders, grazers, sifters and hunters enter the estuary.' : 'Four filter-feeding families and a line of hunters enter the nursery.', 'milestone');
  }

  log(text, kind = 'info', extra = {}) {
    this.events.push({ seq: ++this.eventSeq, tick: this.tick, text, kind, ...extra });
    if (this.events.length > 400) this.events.shift();
  }

  // the sea has shores: positions stay inside its rim
  clampX(x) {
    return x < 1 ? 1 : x > this.W - 1 ? this.W - 1 : x;
  }
  clampY(y) {
    return y < 1 ? 1 : y > this.H - 1 ? this.H - 1 : y;
  }

  // ---- the ocean
  // daylight now, 0 (night) .. 1 (day): dawn at the start of each day, dusk halfway
  daylight() {
    const p = (this.tick % this.opts.dayLength) / this.opts.dayLength;
    const s = Math.sin(p * TAU);
    const t = clamp((s + 0.22) / 0.5, 0, 1);
    return t * t * (3 - 2 * t);
  }
  // the time of day, 0..1 (0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight)
  dayPhase() {
    return (this.tick % this.opts.dayLength) / this.opts.dayLength;
  }
  // how well eyes see strangers here and now (1 in daylight near the surface)
  sightAt(x, y, depth = this.terrain.depthAt(x, y)) {
    const ns = this.opts.nightSight ?? 0.45;
    return ns + (1 - ns) * this.light * (1 - 0.55 * depth);
  }

  // the current at (x, y), into cx, cy
  currentAt(x, y) {
    this.flow.at(x, y);
    this.cx = this.flow.fx;
    this.cy = this.flow.fy;
  }

  // Seasons: -1 (deep winter) .. +1 (high summer). Year starts in spring.
  seasonPhase() {
    return (this.tick % this.opts.seasonLength) / this.opts.seasonLength;
  }
  seasonValue() {
    return Math.sin(this.seasonPhase() * TAU);
  }
  seasonName() {
    const p = this.seasonPhase();
    return p < 0.25 ? 'spring' : p < 0.5 ? 'summer' : p < 0.75 ? 'autumn' : 'winter';
  }
  year() {
    return Math.floor(this.tick / this.opts.seasonLength) + 1;
  }
  // the light plants grow by: more in summer, a little more by day (about 1)
  sun() {
    const day = 0.85 + 0.3 * (this.light - 0.5);
    return Math.max(0, day * (1 + this.opts.seasons * this.opts.seasonal * this.seasonValue()));
  }
  // plankton and algae in the whole sea
  foodStock() {
    const { P, A, n } = this.fields;
    let t = 0;
    for (let k = 0; k < n; k++) t += P[k] + A[k];
    return Math.round(t);
  }

  // Life begins at the vents: founders and newly arisen organisms start in
  // the nutrient-rich upwellings, where even a random brain bumps into food.
  ventSpot() {
    if (!this.opts.ventBirth || !this.vents.length) return {};
    const v = this.vents[Math.floor(this.rng() * this.vents.length)];
    const rr = v.r * Math.abs(gauss(this.rng)) * 0.7;
    const aa = this.rng() * TAU;
    return { x: this.clampX(v.x + Math.cos(aa) * rr), y: this.clampY(v.y + Math.sin(aa) * rr) };
  }

  // The dead leave a body: meat in one piece, eaten bite by bite.
  leaveBody(c, e) {
    if (e <= 0) return;
    const x = this.clampX(c.x), y = this.clampY(c.y);
    if (this.terrain.sdfAt(x, y) < 2) {
      this.fields.add('D', x, y, e);
      return;
    }
    this.food.push({ x, y, e, alive: true, t: 4, born: this.tick, id: c.id, e0: e, size: c.size, species: c.species, angle: c.angle, diet: c.genome.diet });
  }
  // What nobody has eaten in time comes loose in scraps, which drift off and rot.
  fallApart(f) {
    f.alive = false;
    const n = Math.max(1, Math.round(f.e / 6));
    for (let i = 0; i < n; i++) {
      const k = this.food.length;
      this.spawnPellet(f.x + gauss(this.rng) * f.size * 1.2, f.y + gauss(this.rng) * f.size * 1.2, f.e / n, 2);
      if (this.food.length > k) this.food[k].born = f.born;
    }
  }
  // a scrap of meat or a krill, adrift
  spawnPellet(x, y, e, t) {
    x = this.clampX(x);
    y = this.clampY(y);
    if (this.terrain.sdfAt(x, y) < 2 || (this.rocks.length && this.insideRock(x, y, 1)) || (this.leaves.length && this.insideLeaf(x, y, 1))) {
      this.fields.add('D', x, y, e);
      return;
    }
    this.food.push({ x, y, e, alive: true, t, born: this.tick });
  }

  newSpecies(genome, parentId, hue, name) {
    const id = this.nextSpeciesId++;
    const sp = {
      id,
      name: name || makeSpeciesName(this.rng, genome),
      hue: ((hue % 360) + 360) % 360,
      rep: cloneGenome(genome),
      parent: parentId,
      born: this.tick,
      extinct: null,
      count: 0,
      peak: 0,
      diet: genome.diet,
      size: genome.size,
      mouth: genome.mouth ?? 0.5,
      announced: false,
      invader: false,
    };
    this.species.set(id, sp);
    this.living.push(sp);
    return sp;
  }

  spawnCreature(genome, opts = {}) {
    let sp = opts.species;
    if (!sp) {
      sp = this.newSpecies(genome, null, this.rng() * 360);
      this.stats.spawns++;
    }
    const size = opts.size ?? genome.size;
    const ph = physiology(genome, size, this.opts.kleiber !== false);
    const c = {
      id: this.nextId++,
      x: opts.x ?? (this._spot = this.terrain.waterSpot(this.rng, 0.02, 0.7, 20)).x,
      y: opts.y ?? this._spot.y,
      angle: opts.angle ?? this.rng() * TAU,
      vx: 0,
      vy: 0,
      genome,
      size,
      ...ph,
      physSize: size,
      gDiet: 0, // its diet at its present age (the young graze)
      kP: 0, kA: 0, kD: 0, krill: 0, // how much it takes in of plankton, algae and detritus
      gut: opts.gut ?? 0, // meat swallowed, not yet digested
      stand: 1,
      wantsMeat: false,
      wantsKrill: false,
      cover: 0, covered: false, bushIdx: -1, crowd: 0, cdx: 0, cdy: 0, cd: Infinity, vis: 1, vis2: 1,
      pushX: 0, pushY: 0, upX: 0, upY: 0, pebIdx: -1, pebD: Infinity, mateD2: 0, seeMate: null,
      carryOn: false, attack: false, attackCool: 0, nausea: 0, baseLife: 0,
      envG: new Float32Array(4),
      smellG: new Float32Array(3),
      fresh: true, // (its slow senses have not been read yet)
      lifespan: opts.lifespan ?? ph.lifespan * (0.85 + this.rng() * 0.3),
      energy: opts.energy ?? ph.cap * 0.5,
      age: opts.age ?? 0,
      gen: opts.gen ?? 0,
      species: sp.id,
      parentId: opts.parentId ?? null,
      children: opts.children ?? 0,
      kills: opts.kills ?? 0,
      eaten: opts.eaten ?? 0,
      alive: true,
      input: new Float32Array(N_IN),
      hid: new Float32Array(N_HID + (genome.extra?.length ?? 0)),
      wT: transposeInputs(genome.w), // its sense weights laid out sense by sense (for a quicker brain)
      out: new Float32Array(N_OUT),
      thrust: 0,
      turn: 0,
      glow: 0,
      stamina: 1, // sprint reserve, 0..1
      hurt: 0, // recent pain, fading
      intake: opts.intake ?? 0,
      fed: 0.5,
      carrying: -1, // the pebble it carries
      puffed: false,
      look: size, // how big it looks (puffed up, bigger)
      winded: false, // spent: no sprinting until it has caught its breath
      sprinting: false,
      still: 0, // ticks spent lying still
      lurkUntil: -1, // a kill before this tick is an ambush
      phase: this.rng() * TAU,
      seeFood: null,
      seePeer: null,
      seeThreat: null,
      seePrey: null,
      sick: opts.sick ?? 0,
      immune: opts.immune ?? 0,
      cause: null,
      hx: 1, // heading as a unit vector, kept in step with angle
      hy: 0,
      seeking: opts.seeking ?? 0, // 1 while looking for a partner this breeding cycle
      moodFor: opts.moodFor ?? -1, // the breeding cycle (children count) the decision was made for
      parasites: opts.parasites ?? 0, // parasite load, 0..1
      pStrain: opts.pStrain ?? 0, // the immune type the infecting strain is adapted to
      sexSign: opts.sexSign ?? 0, // -1 male, +1 female, 0 neither
      mateId: opts.mateId ?? null, // second parent, for sexually conceived creatures
      bite: true,
      mateOk: true,
      give: 0,
      clean: 0,
      kinN: 0,
      kinClose: 0,
      draft: 0,
      strikeCool: 0,
      hunt: null, // a strike or a meal under way: { phase, t, o, gain, share, ... }
      fx: giftState(), // what gifts, its own and others', are doing to it (one object: with more than 128 fields of its own a creature becomes slow to read)
      heldBy: null, // whose jaws it is in
      rival: null, // a second hunter that has hold of it
      killer: null, // who killed it
      marks: 0, // bite marks, 0..1 (they heal)
      snapAt: -1000, snapKind: 0, // its last snap of the jaws: 1 krill, 2 a scrap, 3 a body, 4 a nip in a fight, 5 a bite of something bigger
      foodKind: 0, foodRate: 0, // what it is grazing (1 plankton, 2 algae, 3 detritus), how fast (0..1)
      temp: genome.tOpt, // water temperature where it is
      toxHere: 0, // toxicity where it is
      heatStress: 0, // how far outside its comfort band
      toxStress: 0, // toxicity it actually suffers (after resistance)
      burden: opts.burden ?? 0, // toxins accumulated in its body
      w: genome.w, // the working brain: shared with the genome until it starts to learn
      trace: null, // eligibility traces of the plastic weights
      lesson: null, // one pending sample, available to future hatchlings only
      shared: genome.attune && genome.ear != null && this.experience ? this.experience.teach(sp.id, this.tick, genome) : null,
      rAvg: 0, // the reward it usually gets
      gain: 0, // energy from food since its last thought
      pain: 0, // energy lost to the world since its last thought
    };
    c.hx = Math.cos(c.angle);
    c.hy = Math.sin(c.angle);
    c.baseLife = opts.baseLife ?? c.lifespan; // its natural lifespan (eating steadily stretches it)
    this.measure(c);
    this.creatures.push(c);
    return c;
  }

  // One parent splits alone, or (with a mate) bears a recombinant child.
  reproduce(p, mate = null) {
    // harsh water is mutagenic: the young of stressed parents mutate more
    const rate = mutationRate(p, this.opts);
    // Extra genetic draws must not reroll a sibling's body, the weather
    // or a hunt. One private stream per unique birth (shared by twins).
    const neural = this.opts.circuits || this.opts.exploration != null || this.opts.context || this.opts.collective
      ? mulberry32(this.seed ^ Math.imul(this.nextId, 0x9e3779b1) ^ 0x4a5b39d1) : this.rng;
    const parent = mate ? crossover(p.genome, mate.genome, this.rng, this.opts.inherit, neural) : p.genome;
    const g = mutate(parent, this.rng, rate, this.opts, neural);
    if (this.opts.leaps > 0 && this.rng() < this.opts.leaps) {
      // a leap: a whole new way of feeding at once (most fail; now and then one founds a guild)
      if (this.rng() < 0.5) g.diet = this.rng();
      else g.mouth = this.rng();
    }
    let clutch = 1;
    // (hunters are few and often breed in pairs, so theirs come from pairs as well)
    const hunts = g.diet > 0.3;
    // A nursery brood shares a single mutation *and* the parent's investment.
    // A rare new response can meet peers with it before a whole line spreads.
    const eggs = this.opts.brood;
    // At every third birth, an asexual prey spawn can invest more, divided among
    // siblings with independent headings. No extra energy for the litter.
    const batch = this.opts.batch && !hunts && !mate && p.children % 3 === 2;
    const brood = !hunts && (eggs > 1 || batch);
    if (brood) clutch = batch ? this.opts.batch : eggs;
    if ((!mate || hunts) && !g.gift && this.opts.gifts !== false && this.rng() < (hunts ? GIFT_RATE_MEAT : GIFT_RATE) * rate) {
      const pool = hunts ? [GIFT.lure, GIFT.shock, GIFT.venom, GIFT.suction, GIFT.echo, GIFT.mask, GIFT.sting, GIFT.punch, GIFT.spear] : [GIFT.bubbles, GIFT.mask, GIFT.shock, GIFT.jet, GIFT.tail, GIFT.ink, GIFT.sting, GIFT.slime, GIFT.shell, GIFT.leap];
      // one the sea does not have yet, so that many kinds live side by side
      const have = new Array(GIFTS.length).fill(0);
      for (const c of this.creatures) if (c.alive) have[c.genome.gift || 0]++;
      const fresh = pool.filter((k) => have[k] < GIFT_KNOWN);
      if (fresh.length) {
        g.gift = fresh[(this.rng() * fresh.length) | 0];
        if (this.opts.nature !== false) instil(g, this.opts.freeResponses);
        clutch = CLUTCH;
      }
    }
    const parentSp = this.species.get(p.species);
    let sp = parentSp;
    // a clone line that drifts far from its species founds a new one; sexual
    // populations stay one species until they can no longer interbreed (splitSpecies)
    if ((!mate || clutch > 1) && geneticDistance(g, parentSp.rep) > (this.opts.speciesThreshold ?? SPECIES_THRESHOLD)) {
      sp = this.newSpecies(g, parentSp.id, parentSp.hue + (this.rng() < 0.5 ? -1 : 1) * (40 + this.rng() * 80));
    }
    // Parents share the cost of the young equally, as with equal-sized gametes:
    // each gives half as much as a lone parent, for half the child's genes.
    // (Tested: when the partner gave its genes for free, the cost of sex fell
    // entirely on the spawning parent and the sexual gene was selected away.)
    let invest;
    if (mate) {
      const a = p.energy * 0.25;
      const b = mate.energy * 0.25;
      p.energy -= a;
      mate.energy -= b;
      mate.children++;
      invest = a + b;
    } else {
      invest = p.energy * (batch ? 0.82 : 0.5);
      p.energy -= invest;
    }
    this.fields.add('D', p.x, p.y, invest * 0.2);
    const back = p.angle + Math.PI;
    p.children++;
    this.stats.births++;
    parentSp.sexEma = (parentSp.sexEma || 0) * 0.97 + (mate ? 0.03 : 0);
    if (mate) this.stats.sexBirths = (this.stats.sexBirths || 0) + 1;
    // the young are born small and grow up; energy they can't hold goes back to the parent
    const childSize = this.opts.growth ? Math.max(1.6, g.size * (this.opts.birthSize ?? BIRTH_SIZE)) : g.size;
    const childCap = 30 + childSize * childSize * 5;
    const shares = brood ? clutch : 1;
    let childEnergy = invest * 0.8 / shares;
    if (childEnergy > childCap * 0.9) {
      p.energy = Math.min(p.cap, p.energy + (childEnergy - childCap * 0.9) * shares / 0.8);
      childEnergy = childCap * 0.9;
    }
    const child = this.spawnCreature(g, {
      species: sp,
      size: childSize,
      x: this.clampX(p.x + Math.cos(back) * p.radius * 2),
      y: this.clampY(p.y + Math.sin(back) * p.radius * 2),
      energy: childEnergy,
      gen: Math.max(p.gen, mate ? mate.gen : 0) + 1,
      // antibodies pass to the young for a while (tested: without it, a second outbreak right after the first could wipe out a species)
      immune: this.opts.plagueCooldown && p.immune > 0 ? Math.min(1500, p.immune) : 0,
      parentId: p.id,
      mateId: mate ? mate.id : null,
    });
    if (child.gen > this.stats.maxGen) this.stats.maxGen = child.gen;
    // its brothers and sisters, all alike
    for (let i = 1; i < clutch; i++) {
      const a = (i / clutch) * TAU, d = p.radius * 2 + childSize * 2;
      const twin = this.spawnCreature(cloneGenome(g), {
        species: sp,
        size: childSize,
        x: this.clampX(p.x + Math.cos(a) * d),
        y: this.clampY(p.y + Math.sin(a) * d),
        energy: brood ? childEnergy : childCap * 0.6,
        gen: child.gen,
        parentId: p.id,
        mateId: brood ? child.mateId : null,
        immune: brood ? child.immune : 0,
      });
      if (!brood) twin.angle = a;
      this.stats.births++;
    }
  }

  withinReach(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const r = a.radius + b.radius + SPAWN_REACH;
    return dx * dx + dy * dy < r * r;
  }

  // A ready creature spawns and a nearby relative fertilises the young. (Only
  // relatives close enough to interbreed are sensed as mates at all.)
  mate(a, b) {
    this.stats.matings = (this.stats.matings || 0) + 1;
    this.reproduce(a, b);
    this.flashes.push({ x: a.x, y: a.y, tick: this.tick });
    if (this.flashes.length > 80) this.flashes.shift();
    if (!this.flags.firstMating) {
      this.flags.firstMating = true;
      const sp = this.species.get(a.species);
      this.mark('milestone', sp.hue, 'first mating');
      this.log(`💞 <b>A milestone:</b> two <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> mate, the first sexual reproduction in the sea. Their young mix both parents' genes.`, 'milestone', { hue: sp.hue, sp: sp.id });
    }
    return true;
  }

  die(c, cause, killer = null) {
    if (c.lesson) this.experience.finish(c);
    c.killer = killer;
    if (c.carrying >= 0) this.dropPebble(c);
    if (c.hunt) this.endHunt(c);
    if (c.rival) this.letGo(c.rival);
    if (c.heldBy) {
      c.heldBy.hunt = null;
      c.heldBy.strikeCool = MISS_COOLDOWN;
      c.heldBy = null;
    }
    if (cause === 'starved' && c.nausea > 0) cause = 'toxic prey';
    if (c.sick > 0 && cause === 'starved') cause = 'plague';
    else if (cause === 'starved' && this.opts.environment) {
      // was it the water that killed it?
      const tox = c.toxStress * TOX_COST, heat = c.heatStress * HEAT_COST;
      if (tox > 0.012 && tox >= heat) cause = 'poisoned';
      else if (heat > 0.008) cause = c.temp > c.genome.tOpt ? 'heat' : 'cold';
      if (cause !== 'starved') this.stats[cause] = (this.stats[cause] || 0) + 1;
    }
    if (cause === 'plague') {
      const sp = this.species.get(c.species);
      if (sp) sp.plagueDeaths = (sp.plagueDeaths || 0) + 1;
    }
    c.alive = false;
    c.cause = cause;
    const causes = this.stats.causes || (this.stats.causes = {});
    causes[cause] = (causes[cause] || 0) + 1;
    const csp = this.species.get(c.species);
    if (csp) {
      const lc = csp.lastCauses || (csp.lastCauses = []);
      lc.push(cause);
      if (lc.length > 16) lc.shift();
    }
    this.stats.deaths++;
    this.checkRecords(c);
    if (c.children >= 2) {
      this.archive.push({ genome: c.genome, species: c.species, score: c.children + c.age / 2000 });
      if (this.archive.length > 60) {
        this.archive.sort((a, b) => b.score - a.score);
        this.archive.length = 40;
      }
    }
    if ((cause === 'eaten' || cause === 'mobbed') && this.opts.alarm !== false) this.addScent(c); // a kill leaves alarm scent too
    if (cause !== 'eaten') {
      // the body becomes meat (worth most to meat-eaters, rotting after a while), and what it still held, detritus
      if (this.opts.scavenging !== false) {
        const n = Math.round(c.size * 1.2);
        if (this.opts.strikes) this.leaveBody(c, n * 6 * (1 - (c.eatenShare || 0)));
        else for (let i = 0; i < n; i++) this.spawnPellet(c.x + gauss(this.rng) * c.radius * 2, c.y + gauss(this.rng) * c.radius * 2, 6, 2);
      }
      this.fields.add('D', c.x, c.y, Math.max(0, c.energy) * 0.7);
    }
  }

  checkRecords(c) {
    const sp = this.species.get(c.species);
    const name = sp ? sp.name : '?';
    const hue = sp ? sp.hue : 0;
    const R = this.records;
    const beat = (key, value, label) => {
      if (value > 0 && (!R[key] || value > R[key].value)) R[key] = { value, name, hue, id: c.id, label };
    };
    beat('oldest', c.age, `${c.age.toLocaleString()} ticks`);
    beat('prolific', c.children, `${c.children} children`);
    beat('deadliest', c.kills, `${c.kills} kills`);
  }

  // ------------------------------------------------------------ main step
  step() {
    const { rng } = this;
    this.tick++;
    const T = this.terrain;
    this.light = this.daylight();

    // vents wander (in the ocean, only along deep water)
    for (const v of this.vents) {
      v.a += gauss(rng) * 0.02;
      const nx = v.x + Math.cos(v.a) * 0.12, ny = v.y + Math.sin(v.a) * 0.12;
      if (T.depthAt(nx, ny) > 0.5 && T.sdfAt(nx, ny) > 40) {
        v.x = nx;
        v.y = ny;
      } else v.a += Math.PI * 0.6;
    }
    if (this.tick % 150 === 0) this.flow.update(this.tick);
    for (const wh of this.whales) {
      if (wh.age < wh.life && rng() < WHALE_MEAT * (1 - wh.age / wh.life)) {
        const a = rng() * TAU, rr = Math.abs(gauss(rng)) * wh.len * 0.35;
        this.spawnPellet(wh.x + Math.cos(a) * rr, wh.y + Math.sin(a) * rr, MEAT_ENERGY, 2);
      }
    }
    if (this.geysers.length) this.advanceGeysers();

    // geysers' plumes, bushes, nutrient sources and smells
    if (this.tick % ENV_EVERY === 0) this.advanceWorld();

    // the water itself: seeps drift, and the maps follow vents, seeps and seasons
    if (this.opts.environment && this.tick % ENV_EVERY === 0) {
      this.advancePlumes();
      this.rebuildEnvMaps();
    }
    if (this.blooms.length && this.tick % ENV_EVERY === 0) this.advanceBlooms();
    if (this.pebblesDirty && this.pebbles.length) this.rebuildPebbles();
    if (this.scents.length && this.tick % 10 === 0) this.scents = this.scents.filter((sc) => this.tick - sc.t < SCENT_TTL);

    // the living water: a few rows of plankton, algae, detritus and nutrients each tick
    this.fields.step(this.tick, this.sun(), this.opts.fertility, this.opts.fronts);
    if (this.opts.inlet) {
      const stock = this.opts.inlet * this.opts.fertility * this.tide();
      if (this.opts.localInlet) this.fields.mixLocal(stock);
      else this.fields.mixPlankton(stock);
    }

    // meat and krill drift in the current (update a rotating slice to keep it cheap)
    const food = this.food;
    for (let i = this.tick & 3; i < food.length; i += 4) {
      const f = food[i];
      if (this.tick - f.born > MEAT_ROT) {
        f.alive = false; // it rots away
        this.fields.add('D', f.x, f.y, f.e);
        continue;
      }
      this.currentAt(f.x, f.y);
      if (f.t === 4 && this.tick - f.born > BODY_WHOLE + BODY_WHOLE_SIZE * f.size) this.fallApart(f);
      const adrift = f.t === 4 ? 0.5 : 1.2; // (a whole body is heavier)
      f.x += this.cx * adrift;
      f.y += this.cy * adrift;
      if (!f.alive) continue;
      if (T.sdfAt(f.x, f.y) < 1) f.alive = false; // washed up on the rocks
      else if (this.rocks.length) this.collideRocks(f, 1); // (it drifts through foliage)
    }

    // rebuild spatial grids
    const cs = this.creatures;
    this.foodGrid.build(food);
    this.creatureGrid.build(cs);

    // how visible each creature is this tick: cover and stillness hide it
    const every = Math.max(1, this.opts.thinkEvery | 0);
    const stealth = this.opts.stealth !== false, barrens = this.opts.barrens, F = this.fields;
    const nb = this.bushes.length;
    const load = this.bushLoad && this.bushLoad.length === nb ? this.bushLoad.fill(0) : (this.bushLoad = new Float32Array(nb));
    // Only occupants need a second pass for crowding. Queue decisions in creature order.
    const thinkers = this.thinkers, inBush = this.inBush;
    let nThink = 0, nBush = 0;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      const due = c.fresh || (this.tick + c.id) % every === 0;
      if (c.alive && !c.heldBy) {
        if (due) thinkers[nThink++] = i;
        else c.pushX = c.pushY = 0;
      }
      // (looked up on the ticks it thinks: a body moves only a few px in between)
      if (due || c.bushIdx >= nb) {
        c.cover = this.coverAt(c.x, c.y);
        if (c.cover === 0) {
          // between the rocks, or (for a small body) down in the seagrass
          if (T.enclAt(c.x, c.y) >= CREVICE_ENCL) c.cover = 3;
          else if (c.size < SEAGRASS_MAX && T.habAt(c.x, c.y) === HAB.SEAGRASS) c.cover = 4;
        }
        // kelp and seagrass hide only while their algae stand
        c.stand = 1;
        if (barrens && (c.cover === 1 || c.cover === 4)) {
          c.stand = Math.min(1, F.A[F.index(c.x, c.y)] / (c.cover === 1 ? STAND_KELP : STAND_GRASS));
          if (c.stand < 0.15) c.cover = 0;
        }
        c.covered = c.cover > 0;
        c.bushIdx = c.cover === 2 ? this.coverBush : -1;
        c.cdx = this.coverDx;
        c.cdy = this.coverDy;
        c.cd = this.coverD;
      }
      if (c.bushIdx >= 0) {
        load[c.bushIdx] += c.radius * c.radius;
        inBush[nBush++] = i;
      } else {
        c.crowd = 0;
        this.setVisibility(c, stealth, BUSH_HIDE);
      }
    }
    for (let i = 0; i < nBush; i++) {
      const c = cs[inBush[i]];
      // how full its bush is (1 = full); an overfull bush gives its occupants away, and is uncomfortable
      const b = this.bushes[c.bushIdx];
      c.crowd = load[c.bushIdx] / (BUSH_ROOM * b.r * b.r);
      const bushHide = BUSH_HIDE + (1 - BUSH_HIDE) * clamp(c.crowd - 0.5, 0, 1);
      if (c.crowd > 1) {
        const hurt = (c.crowd - 1) * CROWD_COST * c.cap;
        c.energy -= hurt;
        c.pain += hurt;
      }
      this.setVisibility(c, stealth, bushHide);
    }
    if (this.scents.length) this.gridScents();
    // (half the creatures at a time; a body acts on its last decision in between)
    for (let j = 0; j < nThink; j++) {
      const i = thinkers[j];
      this.senseAndThink(cs[i], i, every);
    }
    if (this.experience && this.tick % WINDOW === 0) this.experience.sample(this);
    for (let i = 0; i < cs.length; i++) if (cs[i].alive && !cs[i].heldBy) this.act(cs[i], i);

    // reproduction & death
    const n = cs.length;
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      if (!c.alive || c.heldBy) continue;
      c.age++;
      if (this.opts.longLife !== false && c.fed > 0.45 && c.lifespan < c.baseLife * LONG_LIFE) c.lifespan += (c.fed - 0.45) * 2.5; // eating steadily, it ages more slowly
      if (c.energy <= 0) this.die(c, 'starved');
      else if (c.age > c.lifespan) this.die(c, 'old age');
      else if (c.age > 150 && c.sick === 0 && c.size >= c.genome.size * 0.98 && c.energy > c.cap * (this.opts.mateMood ?? MATE_MOOD)) {
        // Once per breeding cycle, on the way to full, a creature decides
        // whether to look for a partner. A willing, fertile relative within
        // reach fertilises the young; without one it simply splits alone when
        // full, so looking costs nothing. (Tested: when a failed search cost
        // waiting time, sex could never get started while rare and was selected
        // away, although sexually born young turned out slightly fitter than clones.)
        if (c.moodFor !== c.children) {
          c.moodFor = c.children;
          c.seeking = this.opts.sex && c.genome.sexual > 0 && rng() < c.genome.sexual ? 1 : 0;
        }
        const m = c.seeMate;
        if (c.seeking > 0 && m && m.alive && c.mateOk && this.withinReach(c, m) && this.mate(c, m)) c.seeking = 0;
        else if (c.energy > c.cap * 0.8) {
          c.seeking = 0;
          this.reproduce(c);
        }
      } else if (c.seeking > 0 && (c.energy < c.cap * 0.55 || c.sick > 0)) c.seeking = 0;
    }

    this.compact();

    // keep life going: reseed from the archive of successful genomes
    if (this.opts.origin === 'nursery') {
      if (cs.length === 0) {
        this.stats.restarts = (this.stats.restarts || 0) + 1;
        this.log('The nursery fell silent. A new generation of founders has arrived.', 'death');
        this.seedNursery();
      }
    } else if (this.firstCell) {
      // A single-origin world never invents new life: only if everything dies
      // does life restart, from its own best descendant (or the first cell).
      if (cs.length === 0) this.rekindle();
    } else if (cs.length < this.opts.minPop) {
      if (this.archive.length > 0 && rng() < 0.7) {
        const a = this.archive[Math.floor(rng() * this.archive.length)];
        const sp = this.species.get(a.species);
        const g = mutate(a.genome, rng, 1.5);
        if (sp && sp.extinct === null && sp.count > 0) this.spawnCreature(g, { species: sp });
        else this.spawnCreature(g);
      } else {
        this.spawnCreature(randomGenome(rng), this.ventSpot());
      }
    }

    if (this.tick % 4 === 0) this.updateSpecies(); // (the books of the species can lag a few ticks behind)
    if (this.tick % 1000 === 0) this.splitSpecies();
    if (this.tick % this.opts.seasonLength === 0) this.yearSummary();
    if (this.opts.plagues && this.tick % 250 === 0) this.maybeOutbreak();
    if (this.tick % this.historyEvery === 0) {
      this.recordHistory();
      this.detectCrash();
    }
  }

  setVisibility(c, stealth, bushHide) {
    let vis = c.cover === 2 ? bushHide : c.cover === 1 ? 1 - (1 - KELP_HIDE) * c.stand : c.cover === 3 ? CREVICE_HIDE : c.cover === 4 ? 1 - (1 - SEAGRASS_HIDE) * c.stand : 1;
    if (stealth) {
      const sp = Math.sqrt(c.vx * c.vx + c.vy * c.vy) / (c.maxSpeed * 0.35);
      vis *= STILL_HIDE + (1 - STILL_HIDE) * (sp > 1 ? 1 : sp);
    }
    if (c.genome.gift === GIFT.mask) {
      // over a floor to copy, and all but still, it takes on its colours
      const calm = c.vx * c.vx + c.vy * c.vy < c.maxSpeed * c.maxSpeed * 0.05 && this.terrain.habAt(c.x, c.y) !== HAB.DEEP;
      c.fx.mask = clamp(c.fx.mask + (calm ? 0.04 : -0.06), 0, 1);
      vis *= 1 - MASK_HIDE * c.fx.mask;
    }
    if (c.fx.ink > 0) vis *= INK_HIDE;
    c.vis = vis;
    c.vis2 = vis * vis;
  }

  // Two incoming plankton pulses per day. No changes to a swimmer's controls.
  tide() {
    return this.opts.tides ? 1 + 0.4 * Math.sin(2 * TAU * this.dayPhase()) : 1;
  }

  // ------------------------------------------------------------ environment
  seedEnvironment(rng) {
    this.envPhase = [rng() * TAU, rng() * TAU, rng() * TAU];
    this.plumes = [];
    // the first seep is always a brine pool
    for (let i = 0; i < this.opts.plumes; i++) this.plumes.push(this.newPlume(rng, true, i === 0));
    this.rebuildEnvMaps();
  }

  // A toxic seep: it swells, fades over tens of thousands of ticks, and drifts.
  // The first seeps keep their distance from the first vent, where life begins.
  newPlume(rng, initial, forceBrine = false) {
    // a third are brine pools: still, small, intensely toxic and lasting for ages,
    // so specialists can settle there (tested: drifting, short-lived seeps let
    // resistance spread pool-wide instead of forming seep fauna)
    const roll = rng();
    const brine = forceBrine || roll < 0.34;
    const life = brine ? 300000 + rng() * 200000 : 80000 + rng() * 120000;
    const v = this.vents[0];
    let x = 0, y = 0;
    for (let tries = 0; tries < 30; tries++) {
      // cold seeps and brine pools lie in deep water
      const p = this.terrain.waterSpot(rng, 0.55, 1.01, 60);
      x = p.x;
      y = p.y;
      if (!initial || !v || Math.hypot(x - v.x, (y - v.y)) > 450) break;
    }
    const r = brine ? 70 + rng() * 60 : 90 + rng() * 130;
    const peak = brine ? 0.75 + rng() * 0.25 : 0.55 + rng() * 0.45;
    return { x, y, a: rng() * TAU, r, peak, life, brine, age: initial ? (brine ? (0.3 + rng() * 0.4) * life : rng() * life * 0.8) : 0 };
  }

  // A plankton bloom out in open water: it drifts with the current, swells and
  // fades. Now and then it spoils into a red tide: its plankton turns toxic
  // for a while. Creatures can tell bloom plankton from ordinary plankton,
  // but not whether it has spoiled, and that changes within a lifetime, so
  // only learning from experience can track it.
  newBloom(rng, initial, krill = false) {
    // out in open water, away from the vents
    let p = null;
    for (let tries = 0; tries < 30; tries++) {
      p = this.terrain.waterSpot(rng, 0.12, 0.75, 160);
      if (this.vents.every((v) => Math.hypot(p.x - v.x, p.y - v.y) > 380)) break;
    }
    const life = 8000 + rng() * 12000;
    return { x: p.x, y: p.y, r: 110 + rng() * 90, life, age: initial ? rng() * life * 0.5 : 0, spoiled: false, krill };
  }

  // Where nutrients flow into the water now (pure: it follows the vents'
  // cycles, the blooms, the seasons and the geysers).
  rebuildSources() {
    const src = [];
    for (const v of this.vents) {
      const a = this.ventActivity(v);
      src.push({ x: v.x, y: v.y, r: v.r, w: VENT_FEED * a, mat: VENT_MAT * a });
    }
    for (const b of this.blooms) src.push({ x: b.x, y: b.y, r: b.r, w: BLOOM_FEED * this.bloomStrength(b) });
    for (const u of this.upwellings) src.push({ x: u.x, y: u.y, r: u.r, w: UPWELL_FEED * this.upwellingStrength(u) });
    // (a geyser's nutrients spread outward over its first few thousand ticks)
    for (const g of this.geysers) if (g.fed) src.push({ x: g.x, y: g.y, r: 50 + 90 * Math.min(1, g.fed.age / 2500), w: GEYSER_FEED * this.eruptionStrength(g.fed) });
    this.fields.setSources(src);
  }

  // how active a vent is now (0.15..1), over its own long cycle
  ventActivity(v) {
    if (this.opts.ventCycles === false || v.per === undefined) return 1;
    const f = this.opts.ventFloor ?? VENT_FLOOR;
    return f + (1 - f) * (0.5 + 0.5 * Math.sin(v.ph + (TAU * this.tick) / v.per));
  }

  // A region of open ocean where rich water wells up at one time of year.
  newUpwelling(rng, i) {
    const n0 = Math.max(1, this.opts.upwellings | 0);
    // on the steep slopes where deep water meets the shelf
    const p = this.terrain.upwellSpots[i] || this.terrain.waterSpot(rng, 0.25, 0.5, 120);
    return { x: Math.round(p.x), y: Math.round(p.y), r: Math.round(150 + rng() * 80), peak: (i / n0 + rng() * 0.1) % 1 };
  }

  // how strongly an upwelling flows now (0..1): once a year, at its own season
  upwellingStrength(u) {
    const c = Math.cos(TAU * (this.seasonPhase() - u.peak));
    return c > 0 ? c * c : 0;
  }

  // how much food an eruption gives off now (0..1): a fast rise, a long fade
  eruptionStrength(e) {
    return e.age < 400 ? e.age / 400 : Math.exp(-(e.age - 400) / (e.life * 0.35));
  }

  // A dense bush: small, mostly near where plankton grows, some anywhere.
  newBush(rng, initial) {
    // the thickets are coral heads, on the reefs
    const p = this.terrain.spotIn(HAB.REEF, rng) || this.terrain.waterSpot(rng, 0.03, 0.3, 40);
    const life = 40000 + rng() * 50000;
    return { x: Math.round(p.x), y: Math.round(p.y), r: Math.round(26 + rng() * 30), life: Math.round(life), age: initial ? Math.round(rng() * life) : 0 };
  }

  // What cover is at (x, y): 0 none, 1 kelp, 2 a bush. Also leaves coverDx/coverDy
  // (toward the nearest cover's centre) and coverD (the distance to its edge).
  // (Each map cell keeps a short list of the patches that could matter inside it.)
  coverAt(x, y) {
    if (this.coverFor !== this.coverVersion || this.coverKelp !== this.kelp || this.coverBushes !== this.bushes) this.gridCover();
    const near = this.coverCells[Math.min(this.coverRows - 1, Math.floor(y / COVER_CELL)) * this.coverCols + Math.min(this.coverCols - 1, Math.floor(x / COVER_CELL))];
    let kind = 0, best = Infinity;
    for (const k of near.kelp) {
      const dx = k.x - x, dy = k.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < k.r && kind === 0) kind = 1;
      if (d - k.r < best) {
        best = d - k.r;
        this.coverDx = dx;
        this.coverDy = dy;
      }
    }
    this.coverBush = -1;
    for (const i of near.bushes) {
      const b = this.bushes[i];
      const dx = b.x - x, dy = b.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < b.r && kind !== 2) {
        kind = 2;
        this.coverBush = i;
      }
      if (d - b.r < best) {
        best = d - b.r;
        this.coverDx = dx;
        this.coverDy = dy;
      }
    }
    this.coverD = best;
    return kind;
  }

  gridCover() {
    this.coverFor = this.coverVersion;
    this.coverKelp = this.kelp;
    this.coverBushes = this.bushes;
    const C = (this.coverCols = Math.ceil(this.W / COVER_CELL)), R = (this.coverRows = Math.ceil(this.H / COVER_CELL));
    const half = COVER_CELL * Math.SQRT1_2 + 1; // from a cell's centre to its corner
    this.coverCells = [];
    for (let j = 0; j < R; j++) {
      for (let i = 0; i < C; i++) {
        const x = (i + 0.5) * COVER_CELL, y = (j + 0.5) * COVER_CELL;
        const edge = (o) => Math.hypot(o.x - x, o.y - y) - o.r;
        const ke = this.kelp.map(edge), be = this.bushes.map(edge);
        // the nearest edge anywhere in the cell is one of these; so is any patch that reaches into it
        const lim = Math.max(half, Math.min(...ke, ...be) + 2 * half);
        const bushes = [];
        be.forEach((e, k) => e <= lim && bushes.push(k));
        this.coverCells.push({ kelp: this.kelp.filter((_, k) => ke[k] <= lim), bushes });
      }
    }
  }

  // A bush's leaves: solid discs on a slightly jittered honeycomb, with gaps of
  // about LEAF_GAP between neighbours. Worked out from the bush itself.
  bushLeaves(b) {
    let leaves = this.leafCache.get(b);
    if (leaves) return leaves;
    const rnd = mulberry32(((Math.round(b.x) * 73856093) ^ (Math.round(b.y) * 19349663) ^ (Math.round(b.r) * 83492791)) >>> 0);
    const D = 2 * LEAF_R + (this.opts.leafGap ?? LEAF_GAP);
    const rowH = (D * Math.sqrt(3)) / 2;
    const n = Math.ceil(b.r / rowH) + 1;
    leaves = [];
    for (let j = -n; j <= n; j++) {
      const oy = j * rowH;
      const shift = (j & 1) * (D / 2);
      for (let i = -n - 1; i <= n + 1; i++) {
        const lr = LEAF_R * (0.95 + rnd() * 0.1);
        const x = i * D + shift + (rnd() - 0.5) * 1.5;
        const y = oy + (rnd() - 0.5) * 1.5;
        const lim = b.r - lr * 0.5;
        if (x * x + y * y > lim * lim) continue;
        leaves.push({ x: this.clampX(b.x + x), y: this.clampY(b.y + y), r: lr });
      }
    }
    this.leafCache.set(b, leaves);
    return leaves;
  }

  // every leaf, and a lookup grid for collisions (rebuilt when the bushes change)
  rebuildLeaves() {
    const cols = this.rockCols, rows = Math.ceil(this.H / CELL);
    const cells = new Array(cols * rows);
    const all = [];
    for (const b of this.bushes) for (const l of this.bushLeaves(b)) all.push(l);
    all.forEach((l, i) => {
      const m = l.r + 12; // the widest body that could touch it
      const x0 = Math.floor((l.x - m) / CELL), x1 = Math.floor((l.x + m) / CELL);
      const y0 = Math.floor((l.y - m) / CELL), y1 = Math.floor((l.y + m) / CELL);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const key = (((gy % rows) + rows) % rows) * cols + (((gx % cols) + cols) % cols);
          const list = cells[key] || (cells[key] = []);
          list.push(i);
        }
      }
    });
    this.leaves = all;
    this.leafCells = cells;
    this.leavesFor = this.coverVersion;
  }
  leavesNear(x, y) {
    return this.leafCells[Math.floor(y / CELL) * this.rockCols + Math.floor(x / CELL)];
  }
  insideLeaf(x, y, pad = 0) {
    const list = this.leavesNear(x, y);
    if (!list) return false;
    for (const i of list) {
      const l = this.leaves[i];
      const dx = x - l.x;
      const dy = y - l.y;
      if (dx * dx + dy * dy < (l.r + pad) * (l.r + pad)) return true;
    }
    return false;
  }
  // push a body out of any leaf it overlaps (nothing passes through a leaf)
  collideLeaves(o, radius) {
    const list = this.leavesNear(o.x, o.y);
    if (!list) return false;
    let hit = false;
    for (const i of list) {
      const l = this.leaves[i];
      const dx = o.x - l.x;
      const dy = o.y - l.y;
      const min = l.r + radius;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.01;
        o.x = this.clampX(l.x + (dx / d) * min);
        o.y = this.clampY(l.y + (dy / d) * min);
        hit = true;
      }
    }
    return hit;
  }

  // The world's slow changes, every ENV_EVERY ticks: geysers' plumes fade,
  // bushes wither and new ones sprout, and the nutrient sources and
  // the smells are brought up to date.
  advanceWorld() {
    this.maybeWhaleFall();
    for (let i = this.whales.length - 1; i >= 0; i--) {
      const wh = this.whales[i];
      wh.age += ENV_EVERY;
      if (wh.age > wh.life + 60000) this.whales.splice(i, 1); // the bones last a while longer
    }
    for (let i = 0; i < this.bushes.length; i++) {
      const b = this.bushes[i];
      b.age += ENV_EVERY;
      if (b.age > b.life) {
        this.bushes[i] = this.newBush(this.rng, false);
        this.coverVersion++;
      }
    }
    if (this.leavesFor !== this.coverVersion) this.rebuildLeaves();
    if (this.tick % 120 === 0) this.rebuildSources();
    this.rebuildSmell((this.tick / ENV_EVERY) & 3);
  }

  // Geysers: each sleeps through its own period, rumbles, then erupts. The blast
  // scalds whatever is at its core, throws everything near it outward, and
  // leaves the water rich with nutrients that fade slowly.
  advanceGeysers() {
    for (const g of this.geysers) {
      if (g.burst < 0) {
        if (this.tick < g.next) continue;
        g.burst = 0;
        g.count = (g.count || 0) + 1;
        g.killed = 0;
        g.fed = { x: g.x, y: g.y, r: 60, age: 0, life: 5200, power: 1 };
        this.stats.geysers = (this.stats.geysers || 0) + 1;
        if (!this.flags.firstGeyser) {
          this.flags.firstGeyser = true;
          this.mark('eruption', 30, 'first geyser');
          this.log(`⛲ <b>A geyser erupts</b> in the ${this.region(g.x, g.y)}: scalding water bursts from the sea floor and nutrients pour out around it. It will erupt again and again, every few thousand ticks.`, 'eruption');
        }
      }
      g.burst++;
      const f = 1 - g.burst / GEYSER_BURST;
      for (const c of this.creatures) {
        if (!c.alive) continue;
        const dx = c.x - g.x, dy = c.y - g.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > GEYSER_REACH * GEYSER_REACH) continue;
        const d = Math.sqrt(d2) || 1;
        const push = 1.1 * f * (1 - d / GEYSER_REACH);
        c.vx += (dx / d) * push;
        c.vy += (dy / d) * push;
        if (d < GEYSER_CORE + c.radius) {
          const hurt = c.cap * 0.01 * f;
          c.energy -= hurt;
          c.pain += hurt;
          if (c.energy <= 0) {
            g.killed++;
            this.die(c, 'eruption');
          }
        }
      }
      if (g.burst >= GEYSER_BURST) {
        g.burst = -1;
        g.next = this.tick + Math.round(g.per * (0.8 + 0.4 * this.rng()));
        if (g.killed >= 3) this.log(`⛲ A geyser erupts in the ${this.region(g.x, g.y)}, scalding ${g.killed} creatures.`, 'eruption');
        this.compact();
      }
    }
    // the nutrients fade
    if (this.tick % ENV_EVERY === 0) {
      for (const g of this.geysers) {
        if (!g.fed) continue;
        g.fed.age += ENV_EVERY;
        if (g.fed.age > g.fed.life) g.fed = null;
      }
    }
  }
  // how far a geyser is from erupting: 0 asleep, 0..1 rumbling, 1 erupting
  geyserState(g) {
    if (g.burst >= 0) return 1;
    const left = g.next - this.tick;
    return left < GEYSER_RUMBLE ? 1 - left / GEYSER_RUMBLE : 0;
  }

  // Now and then a whale dies far above and its carcass settles in deep water:
  // its meat feeds scavengers for months, and its bones stay long after.
  maybeWhaleFall() {
    if (this.opts.whaleFalls === false || this.tick < this.nextWhale) return;
    this.nextWhale = this.tick + Math.round(WHALE_EVERY * (0.6 + 0.8 * this.rng()));
    const p = this.terrain.waterSpot(this.rng, 0.45, 1.01, 90);
    const wh = { x: Math.round(p.x), y: Math.round(p.y), a: Math.round(this.rng() * TAU * 100) / 100, len: Math.round(110 + this.rng() * 60), age: 0, life: WHALE_LIFE };
    this.whales.push(wh);
    this.stats.whaleFalls = (this.stats.whaleFalls || 0) + 1;
    this.mark('milestone', 210, 'whale fall');
    this.log(`🐋 <b>A whale's carcass</b> sinks to the sea floor in the ${this.region(wh.x, wh.y)}. Scavengers will feed on it for a long time.`, 'milestone');
  }

  // the largest living species descended from this one, if any
  livingDescendant(id) {
    let best = null;
    for (const s of this.species.values()) {
      if (s.extinct !== null || s.count <= 0 || s.id === id) continue;
      for (let p = s.parent, d = 0; p !== null && p !== undefined && d < 300; d++) {
        if (p === id) {
          if (!best || s.count > best.count) best = s;
          break;
        }
        const ps = this.species.get(p);
        p = ps ? ps.parent : null;
      }
    }
    return best;
  }

  // a rough name for a place in the pool
  region(x, y) {
    const v = y < this.H / 3 ? 'north' : y > (2 * this.H) / 3 ? 'south' : '';
    const h = x < this.W / 3 ? 'west' : x > (2 * this.W) / 3 ? 'east' : '';
    return v && h ? `${v}-${h}` : v || h || 'middle';
  }

  // Smells, far beyond sight: plankton, algae, detritus and meat per map cell,
  // blurred over a few hundred pixels (three box blurs), with their gradients.
  // One of the four is brought up to date at a time (or all of them).
  rebuildSmell(which) {
    const C = this.envCols, R = this.envRows, n = C * R;
    if (!this.smell) {
      this.smell = Array.from({ length: 4 }, () => ({ S: new Float32Array(n), gx: new Float32Array(n), gy: new Float32Array(n), mean: 1 }));
      this.smellTmp = new Float32Array(n);
    }
    if (which === undefined) {
      for (let k = 0; k < 4; k++) this.rebuildSmell(k);
      return;
    }
    const L = this.smell[which], S = L.S;
    S.fill(0);
    if (which < 3) {
      const F = this.fields, src = which === 0 ? F.P : which === 1 ? F.A : F.D, half = ENV_CELL / F_CELL;
      for (let j = 0, k = 0; j < F.R; j++) {
        const row = Math.min(R - 1, (j / half) | 0) * C;
        for (let i = 0; i < F.C; i++, k++) S[row + Math.min(C - 1, (i / half) | 0)] += src[k];
      }
    } else for (const f of this.food) if (f.alive) S[Math.min(R - 1, (f.y / ENV_CELL) | 0) * C + Math.min(C - 1, (f.x / ENV_CELL) | 0)] += f.e;
    const T = this.smellTmp, rad = SMELL_BLUR, norm = 1 / (2 * rad + 1);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < R; j++) {
        const row = j * C;
        let acc = 0;
        for (let k = 0; k <= rad; k++) acc += S[row + k];
        for (let i = 0; i < C; i++) {
          T[row + i] = acc * norm;
          if (i + rad + 1 < C) acc += S[row + i + rad + 1];
          if (i - rad >= 0) acc -= S[row + i - rad];
        }
      }
      for (let i = 0; i < C; i++) {
        let acc = 0;
        for (let k = 0; k <= rad; k++) acc += T[k * C + i];
        for (let j = 0; j < R; j++) {
          S[j * C + i] = acc * norm;
          if (j + rad + 1 < R) acc += T[(j + rad + 1) * C + i];
          if (j - rad >= 0) acc -= T[(j - rad) * C + i];
        }
      }
    }
    let sum = 0;
    for (let k = 0; k < n; k++) sum += S[k] = S[k] < 1e-6 ? 0 : S[k];
    L.mean = sum / n || 1e-6;
    for (let j = 0; j < R; j++) {
      const up = Math.max(0, j - 1) * C, down = Math.min(R - 1, j + 1) * C, row = j * C;
      for (let i = 0; i < C; i++) {
        L.gx[row + i] = (S[row + Math.min(C - 1, i + 1)] - S[row + Math.max(0, i - 1)]) * 0.5;
        L.gy[row + i] = (S[down + i] - S[up + i]) * 0.5;
      }
    }
  }

  // What the water smells of to this creature, by what it can eat (1 = the
  // sea's average): sets sS and its gradient sGx, sGy.
  smellSample(c) {
    if (!this.smell) this.rebuildSmell();
    const C = this.envCols, R = this.envRows;
    const fx = clamp(c.x / ENV_CELL - 0.5, 0, C - 1.001), fy = clamp(c.y / ENV_CELL - 0.5, 0, R - 1.001);
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, a = j * C + i;
    const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
    const w0 = c.kP * 6, w1 = c.kA, w2 = c.kD, w3 = c.wantsMeat ? 0.12 * c.size * c.genome.diet : 0, tot = w0 + w1 + w2 + w3 || 1;
    let s = 0, gx = 0, gy = 0;
    for (let l = 0; l < 4; l++) {
      const L = this.smell[l], w = (l === 0 ? w0 : l === 1 ? w1 : l === 2 ? w2 : w3) / tot / L.mean;
      if (w === 0) continue;
      s += w * (L.S[a] * wa + L.S[a + 1] * wb + L.S[a + C] * wc + L.S[a + C + 1] * wd);
      gx += w * (L.gx[a] * wa + L.gx[a + 1] * wb + L.gx[a + C] * wc + L.gx[a + C + 1] * wd);
      gy += w * (L.gy[a] * wa + L.gy[a + 1] * wb + L.gy[a + C] * wc + L.gy[a + C + 1] * wd);
    }
    this.sS = s;
    this.sGx = gx;
    this.sGy = gy;
  }

  // A fight: the attacker pays for it, the one attacked is hurt (armour, a bush
  // and the attacker's size matter); if it dies, its body becomes food.
  // (tested: letting the one attacked hit back, harder the bigger it is, cut
  // fights by 40-60% but changed neither hunters nor body size, and creatures
  // kept picking on bigger foes as often as before)
  fight(c, o) {
    c.attackCool = ATTACK_COOLDOWN;
    const s2 = c.size * c.size;
    c.energy -= (this.opts.attackCost ?? ATTACK_COST) * s2;
    // a fight favours the bigger body: a small attacker barely scratches a big one
    const ratio = c.size / o.size;
    const dmg = Math.min(Math.max(0, o.energy), (this.opts.attackDamage ?? ATTACK_DAMAGE) * s2 * Math.min(2, ratio * ratio) * (1 - ARMOUR_BLOCK * this.armourOf(o)) * (o.cover === 2 ? BUSH_STRIKE : 1));
    o.energy -= dmg;
    o.pain += dmg;
    c.snapAt = this.tick;
    c.snapKind = 4;
    this.jolt(o, dmg);
    this.sting(c, o, dmg);
    this.stats.attacks = (this.stats.attacks || 0) + 1;
    if (this.opts.alarm !== false) this.addScent(o);
    if (o.energy <= 0 && o.alive) {
      c.kills++;
      this.stats.attackKills = (this.stats.attackKills || 0) + 1;
      if (!this.flags.firstFight) {
        this.flags.firstFight = true;
        const sp = this.species.get(c.species), foe = this.species.get(o.species);
        this.mark('milestone', sp.hue, 'first deadly fight');
        this.log(`⚔ <b>A milestone:</b> a <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> fights ${o.species === c.species ? 'one of its own kind' : `a <i style="color:hsl(${foe.hue},60%,65%)">${foe.name}</i>`} to the death, the first deadly fight.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
      this.die(o, 'attacked', c);
    }
  }

  // A kelp forest, on the cool, rocky middle depths
  newKelp(rng) {
    let p = null;
    for (let tries = 0; tries < 20; tries++) {
      p = this.terrain.spotIn(HAB.KELP, rng) || this.terrain.waterSpot(rng, 0.25, 0.55, 60);
      if (this.kelp.every((k) => Math.hypot(p.x - k.x, p.y - k.y) > 260)) break;
    }
    return { x: Math.round(p.x), y: Math.round(p.y), r: Math.round(80 + rng() * 70) };
  }

  bloomStrength(b) {
    return Math.sin(Math.PI * Math.min(1, b.age / b.life));
  }

  advanceBlooms() {
    for (let i = 0; i < this.blooms.length; i++) {
      const b = this.blooms[i];
      this.currentAt(b.x, b.y);
      // it drifts with the current, but not up onto the shore
      const nx = this.clampX(b.x + this.cx * 1.2 * ENV_EVERY), ny = this.clampY(b.y + this.cy * 1.2 * ENV_EVERY);
      if (this.terrain.sdfAt(nx, ny) > 60) {
        b.x = nx;
        b.y = ny;
      }
      b.age += ENV_EVERY;
      // spoiled about a fifth of the time: fresh for ~12k ticks, a red tide for ~3k
      if (this.opts.redTides && this.rng() < ENV_EVERY / (b.spoiled ? 3000 : 12000)) {
        b.spoiled = !b.spoiled;
        if (b.spoiled && !this.flags.firstRedTide && this.tick > 2000) {
          this.flags.firstRedTide = true;
          this.mark('milestone', 0, 'first red tide');
          this.log('🟥 A plankton bloom spoils into a red tide: its plankton turns toxic. Creatures that learn can tell good blooms from bad.', 'milestone');
        }
      }
      if (b.krill) {
        // krill hatch in the swarm
        let there = 0;
        for (const f of this.food) if (f.t === 3) there++;
        let hatch = KRILL_RATE * ENV_EVERY * this.bloomStrength(b) * this.opts.fertility + this.rng();
        for (; hatch >= 1 && there < KRILL_MAX; hatch--, there++) {
          const rr = b.r * Math.abs(gauss(this.rng)) * 0.7, aa = this.rng() * TAU;
          this.spawnPellet(b.x + Math.cos(aa) * rr, b.y + Math.sin(aa) * rr, KRILL_ENERGY, 3);
        }
      }
      if (b.age > b.life) this.blooms[i] = this.newBloom(this.rng, false, b.krill);
    }
  }

  plumeStrength(p) {
    return p.peak * Math.sin(Math.PI * Math.min(1, p.age / p.life));
  }

  advancePlumes() {
    for (let i = 0; i < this.plumes.length; i++) {
      const p = this.plumes[i];
      p.a += gauss(this.rng) * 0.15;
      const v = p.brine ? 0 : 0.02;
      const nx = this.clampX(p.x + Math.cos(p.a) * v * ENV_EVERY), ny = this.clampY(p.y + Math.sin(p.a) * v * ENV_EVERY);
      if (this.terrain.depthAt(nx, ny) > 0.45) {
        p.x = nx;
        p.y = ny;
      }
      p.age += ENV_EVERY;
      if (p.age > p.life) this.plumes[i] = this.newPlume(this.rng, false);
    }
  }

  // Recompute the maps from the current vents, seeps and season (pure: no randomness).
  rebuildEnvMaps() {
    this.envVersion = (this.envVersion || 0) + 1;
    const { W, H, envCols: C, envRows: R, envT: T, envX: X } = this;
    const ph = this.envPhase;
    const plumes = this.plumes.map((p) => ({ x: p.x, y: p.y, s: this.plumeStrength(p), k: 1 / (2 * p.r * p.r) })).filter((p) => p.s > 0.01);
    const vents = this.vents.map((v) => ({ x: v.x, y: v.y, k: 1 / (2 * (v.r * 1.3) ** 2) }));
    const erupts = this.geysers.filter((g) => g.fed).map((g) => g.fed).map((e) => ({ x: e.x, y: e.y, h: 0.45 * Math.exp(-e.age / 2500), t: 0.85 * Math.exp(-e.age / 3500), k: 1 / (2 * (e.r * 1.6) ** 2) }));
    for (let j = 0; j < R; j++) {
      const y = (j + 0.5) * ENV_CELL;
      for (let i = 0; i < C; i++) {
        const x = (i + 0.5) * ENV_CELL;
        const d = this.terrain.depthAt(x, y);
        const sea = this.opts.seasons ? 0.12 * this.seasonValue() * (1 - d) : 0;
        let t = 0.5 + (this.opts.climate || 0) + sea + 0.2 * (y / H - 0.5) - 0.26 * (d - 0.35) + 0.05 * Math.sin((TAU * x) / W + ph[0]) * Math.cos((TAU * y) / H + ph[1]);
        for (const v of vents) {
          const dx = x - v.x;
          const dy = y - v.y;
          t += 0.3 * Math.exp(-(dx * dx + dy * dy) * v.k); // vents are hot
        }
        let clean = 1;
        for (const e of erupts) {
          const dx = x - e.x;
          const dy = y - e.y;
          const g = Math.exp(-(dx * dx + dy * dy) * e.k);
          t += e.h * g;
          clean *= 1 - e.t * g;
        }
        for (const p of plumes) {
          const dx = x - p.x;
          const dy = y - p.y;
          clean *= 1 - p.s * Math.exp(-(dx * dx + dy * dy) * p.k);
        }
        const k = j * C + i;
        T[k] = clamp(t, 0, 1);
        X[k] = 1 - clean;
      }
    }
    // gradients by central differences
    for (let j = 0; j < R; j++) {
      const up = Math.max(0, j - 1) * C, down = Math.min(R - 1, j + 1) * C, row = j * C;
      for (let i = 0; i < C; i++) {
        const l = Math.max(0, i - 1), r = Math.min(C - 1, i + 1), k = row + i;
        this.envTgx[k] = (T[row + r] - T[row + l]) * 0.5;
        this.envTgy[k] = (T[down + i] - T[up + i]) * 0.5;
        this.envXgx[k] = (X[row + r] - X[row + l]) * 0.5;
        this.envXgy[k] = (X[down + i] - X[up + i]) * 0.5;
      }
    }
  }

  // Bilinear sample of the maps at (x, y): sets eT, eX and the gradients.
  envSample(x, y) {
    const C = this.envCols, R = this.envRows;
    const fx = x / ENV_CELL - 0.5;
    const fy = y / ENV_CELL - 0.5;
    let i0 = Math.floor(fx);
    let j0 = Math.floor(fy);
    const tx = fx - i0, ty = fy - j0;
    i0 = ((i0 % C) + C) % C;
    j0 = ((j0 % R) + R) % R;
    const i1 = (i0 + 1) % C, j1 = (j0 + 1) % R;
    const a = j0 * C + i0, b = j0 * C + i1, c = j1 * C + i0, d = j1 * C + i1;
    const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
    const T = this.envT, X = this.envX;
    this.eT = T[a] * wa + T[b] * wb + T[c] * wc + T[d] * wd;
    this.eX = X[a] * wa + X[b] * wb + X[c] * wc + X[d] * wd;
    let g = this.envTgx;
    this.eTgx = g[a] * wa + g[b] * wb + g[c] * wc + g[d] * wd;
    g = this.envTgy;
    this.eTgy = g[a] * wa + g[b] * wb + g[c] * wc + g[d] * wd;
    g = this.envXgx;
    this.eXgx = g[a] * wa + g[b] * wb + g[c] * wc + g[d] * wd;
    g = this.envXgy;
    this.eXgy = g[a] * wa + g[b] * wb + g[c] * wc + g[d] * wd;
  }

  // temperature as degrees, for people
  static celsius(t) {
    return Math.round(2 + t * 38);
  }

  rekindle() {
    let g = this.firstCell;
    let parent = null;
    if (this.archive.length) {
      const best = this.archive.reduce((a, b) => (b.score > a.score ? b : a));
      g = best.genome;
      parent = this.species.has(best.species) ? best.species : null;
    }
    const v = this.vents[Math.floor(this.rng() * this.vents.length)] || { x: this.W / 2, y: this.H / 2 };
    const sp = this.newSpecies(g, parent, this.rng() * 360);
    for (let i = 0; i < 3; i++) {
      this.spawnCreature(mutate(g, this.rng, 0.5), { species: sp, x: this.clampX(v.x + gauss(this.rng) * 15), y: this.clampY(v.y + gauss(this.rng) * 15), energy: physiology(g).cap * 0.6 });
    }
    this.stats.spawns += 3;
    this.mark('crash', 0, 'life rekindled');
    this.log('💀 Every living thing has died. Life rekindles from the hardiest lineage on record.', 'death');
  }

  compact() {
    if (this.tick % 2 === 0) {
      const food = this.food;
      let j = 0;
      for (let i = 0; i < food.length; i++) if (food[i].alive) food[j++] = food[i];
      food.length = j;
    }
    const cs = this.creatures;
    let j = 0;
    for (let i = 0; i < cs.length; i++) if (cs[i].alive) cs[j++] = cs[i];
    cs.length = j;
  }

  // every: how many ticks its decision has to last (rates per tick are scaled to match)
  senseAndThink(c, idx, every = 1) {
    const inp = c.input;
    const sense = c.genome.sense;
    const s2 = sense * sense;
    const food = this.food;
    const cs = this.creatures;
    const x = c.x;
    const y = c.y;
    // Relative bearing of a stimulus at offset (dx, dy), without trig: rotate
    // the offset into the creature's frame using its heading's sin and cos.
    const ch = c.hx;
    const sh = c.hy;

    // Food. Plants: which way the water gets richer in what this creature's mouth can
    // take in, and how rich it is here. Meat (and krill) come first for those who want them.
    let best = s2;
    let bi = -1;
    let bdx = 0;
    let bdy = 0;
    let dense = 0;
    // (the grid loops are written out inline: calling a function per neighbour
    // was about a quarter of all simulation time)
    const gCols = this.creatureGrid.cols, gRows = this.creatureGrid.rows;
    // only the cells the sense circle touches
    const gx0 = Math.max(0, Math.floor((x - sense) / CELL)), gx1 = Math.min(gCols - 1, Math.floor((x + sense) / CELL));
    const gy0 = Math.max(0, Math.floor((y - sense) / CELL)), gy1 = Math.min(gRows - 1, Math.floor((y + sense) / CELL));
    if (c.wantsMeat || c.wantsKrill) {
      const start = this.foodGrid.start, items = this.foodGrid.items;
      for (let gy = gy0; gy <= gy1; gy++) {
        for (let k = start[gy * gCols + gx0], e = start[gy * gCols + gx1 + 1]; k < e; k++) {
          const j = items[k];
          const f = food[j];
          if (!f.alive || !(f.t === 3 ? c.wantsKrill : c.wantsMeat)) continue;
          const dx = f.x - x, dy = f.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < s2) {
            dense += f.t === 4 ? Math.ceil(f.e / 6) : 1;
            if (d2 < best) {
              best = d2;
              bi = j;
              bdx = dx;
              bdy = dy;
            }
          }
        }
      }
    }
    c.seeFood = bi >= 0 ? food[bi] : null;
    if (bi >= 0) {
      const d = Math.sqrt(best) || 1e-6;
      inp[0] = (bdy * ch - bdx * sh) / d;
      inp[1] = (bdx * ch + bdy * sh) / d;
      inp[2] = 1 - d / sense;
      inp[3] = dense > 15 ? 1 : dense / 15;
      inp[41] = food[bi].t === 3 ? 0.5 : -1;
    } else {
      const { P, A, D, C, R } = this.fields;
      let fx = x / F_CELL - 0.5, fy = y / F_CELL - 0.5;
      fx = fx < 0 ? 0 : fx > C - 1.001 ? C - 1.001 : fx;
      fy = fy < 0 ? 0 : fy > R - 1.001 ? R - 1.001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, a = j * C + i;
      const kP = c.kP * 1.3, kA = c.kA, kD = c.kD;
      const va = kP * P[a] + (kA * A[a]) / (A[a] + HALF_A) + (kD * D[a]) / (D[a] + HALF_D);
      const vb = kP * P[a + 1] + (kA * A[a + 1]) / (A[a + 1] + HALF_A) + (kD * D[a + 1]) / (D[a + 1] + HALF_D);
      const vc = kP * P[a + C] + (kA * A[a + C]) / (A[a + C] + HALF_A) + (kD * D[a + C]) / (D[a + C] + HALF_D);
      const vd = kP * P[a + C + 1] + (kA * A[a + C + 1]) / (A[a + C + 1] + HALF_A) + (kD * D[a + C + 1]) / (D[a + C + 1] + HALF_D);
      const here = (va * (1 - tx) + vb * tx) * (1 - ty) + (vc * (1 - tx) + vd * tx) * ty;
      const gx = (vb - va) * (1 - ty) + (vd - vc) * ty, gy = (vc - va) * (1 - tx) + (vd - vb) * tx;
      const g = Math.sqrt(gx * gx + gy * gy);
      const steep = g / (here + 0.02 * c.size); // how much richer one cell further on, relative to here
      // Chemical contrast sensitivity matures over the first breeding cycle.
      // A shallow gradient is a weak signal, especially just after hatching.
      let threshold = this.opts.freeResponses && c.gen > 0
        ? Math.max(this.opts.contrast ?? 0.15, c.age < 150 ? 0.15 + 1.35 * (1 - c.age / 150) : 0.15) : 0.15;
      // Mixing weakens the local bearing alone. Do not tell the brain
      // which other cues to use, or even when the water has clouded.
      const silt = this.fields.silt;
      if (silt) {
        const near = silt[a] + (silt[a + 1] - silt[a]) * tx;
        const far = silt[a + C] + (silt[a + C + 1] - silt[a + C]) * tx;
        threshold *= 1 + this.opts.suspension * (near + (far - near) * ty);
      }
      const pull = g > 1e-9 ? (steep > threshold ? 1 : steep / threshold) / g : 0;
      inp[0] = (gy * ch - gx * sh) * pull;
      inp[1] = (gx * ch + gy * sh) * pull;
      inp[2] = steep > 1 ? 1 : steep;
      inp[3] = here / (here + 0.05 * c.size);
      inp[41] = 0;
    }

    // nearest peer, nearest threat (could eat me), nearest prey (I could eat)
    const foodD2 = bi >= 0 ? best : s2;
    best = s2;
    let tbest = s2;
    let pbest = s2;
    let peer = null;
    let threat = null;
    let prey = null;
    let tdx = 0, tdy = 0, qdx = 0, qdy = 0;
    // Kin position, number and light stay distinct from local swimming.
    let kinN = 0, kx = 0, ky = 0, khx = 0, khy = 0, kglow = 0;
    const motion = this.opts.localMotion;
    const lateral = this.opts.lateral; // 1 = kin only, 2 = include visible swimmers close in size
    const rough = this.opts.roughWater;
    let vxSum = 0, vySum = 0, speedSum = 0, shelter = 0;
    let kinWeight = 0;
    // Dense kin can confuse a hunter. Older seas also use kin for drafting.
    let kinClose = 0, draft = 0;
    // while I'm ready to breed: the nearest fertile, willing kin of a compatible sex
    let mbest = s2, mate = null, mdx = 0, mdy = 0;
    const seeking = c.seeking > 0;
    const compat = this.opts.compat ?? COMPAT;
    const mateEnergy = this.opts.mateEnergy ?? 0.5;
    const mySex = c.sexSign;
    const mySp = c.species;
    const mySize = c.size;
    const spreading = c.sick > 0 && this.tick < (this.species.get(mySp).plagueUntil || 0);
    const para = c.parasites;
    const collide = this.opts.collisions !== false;
    const keen = this.opts.eyesGene !== false ? (c.genome.eyes ?? 0) * EYES_GAIN : 0;
    const depth = this.terrain.depthAt(x, y);
    const dark = this.sightAt(x, y, depth); // (1 in daylight)
    const echo = c.genome.gift === GIFT.echo ? ECHO : 0;
    let pushX = 0, pushY = 0;
    const cg = this.creatureGrid;
    {
      const start = cg.start, items = cg.items;
      for (let gy = gy0; gy <= gy1; gy++) {
        // Counting sort puts consecutive cells in one span, in the same visit order.
        const row = gy * gCols;
        for (let k = start[row + gx0], e = start[row + gx1 + 1]; k < e; k++) {
          const j = items[k];
          if (j === idx) continue;
          const o = cs[j];
          const dx = o.x - x;
          const dy = o.y - y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= s2 || !o.alive) continue;
          const foreign = o.species !== mySp;
          // a stranger hidden in kelp, or keeping still, is only seen from close by
          let seen = true;
          if (foreign) {
            const ov = o.vis ?? 1;
            let v = keen > 0 && ov < 1 ? ov + (1 - ov) * keen : ov;
            // in the dark a stranger is seen from closer by, unless it glows (keen eyes help)
            if (dark < 1) v *= dark + (1 - dark) * (o.glow > keen ? o.glow : keen);
            if (v < echo) v = echo;
            seen = d2 < s2 * v * v;
          }
          // bodies that overlap push apart; the lighter one gives way more
          if (collide) {
            const rr = c.radius + o.radius;
            if (d2 < rr * rr && d2 > 1e-6) {
              const d = Math.sqrt(d2);
              const share = (o.size * o.size) / (c.size * c.size + o.size * o.size);
              const push = ((rr - d) * 0.5 * share) / d;
              pushX -= dx * push;
              pushY -= dy * push;
            }
          }
          // parasites pass between touching bodies (less readily to other species)
          if (para > 0.2 && o.parasites < 0.02) {
            const r = c.radius + o.radius + 4;
            if (d2 < r * r) {
              const risk = IMM_RISK[immMismatch(o.genome.imm, c.pStrain)] * (o.species === mySp ? 1 : 0.25);
              if (this.rng() < this.opts.parasiteTransmit * para * risk * every) this.infect(o, c.pStrain);
            }
          }
          // The two motion channels can include nearby lookalikes.
          // Kin identity and mating still use the original signals.
          if (rough && d2 < MAX_WAKE * MAX_WAKE) shelter += wakeCover(o, dx, dy, d2);
          if (lateral && d2 < MOTION_R2 && (!foreign || (lateral > 1 && seen && o.size > mySize * 0.68 && o.size * 0.68 < mySize))) {
            const weight = 1 - d2 / MOTION_R2;
            vxSum += weight * o.vx;
            vySum += weight * o.vy;
            speedSum += weight * Math.sqrt(o.vx * o.vx + o.vy * o.vy);
          }
          if (seen && d2 < best) {
            best = d2;
            peer = o;
            bdx = dx;
            bdy = dy;
          }
          // disease spreads between touching members of the same species
          if (spreading && !foreign && o.sick === 0 && o.immune <= 0) {
            const r = c.radius + o.radius + 8;
            if (d2 < r * r && this.rng() < this.opts.plagueTransmit * this.susceptibility(o) * every) o.sick = PLAGUE_DURATION;
          }
          if (!foreign) {
            kinN++;
            if (motion) {
              // Near swimmers make stronger signals. Measure actual swimming
              // in the water, so drift and a stationary body's pose are silent.
              const weight = (1 - d2 / s2) ** 2;
              kinWeight += weight;
              kx += dx * weight;
              ky += dy * weight;
              if (!lateral) {
                khx += o.vx * weight;
                khy += o.vy * weight;
              }
            } else {
              kx += dx;
              ky += dy;
              khx += o.hx;
              khy += o.hy;
            }
            kglow += o.glow;
            if (d2 < SCHOOL_R2) {
              kinClose++;
              // in the wake: ahead of me, heading roughly my way
              const along = dx * ch + dy * sh;
              if (!rough && along > 0 && along * along > d2 * 0.7 && o.hx * ch + o.hy * sh > 0.7) draft = 1;
            }
            if (
              seeking && d2 < mbest && o.mateOk && o.age > 150 && o.sick === 0 && o.size >= o.genome.size * 0.98 && o.energy > o.cap * mateEnergy &&
              (mySex === 0 || o.sexSign !== mySex) && quickDistance(c.genome, o.genome) < compat
            ) {
              mbest = d2;
              mate = o;
              mdx = dx;
              mdy = dy;
            }
            continue;
          }
          if (!seen) continue;
          if (d2 < pbest && o.look * 1.05 < mySize) {
            pbest = d2;
            prey = o;
            qdx = dx;
            qdy = dy;
          }
          if (d2 < tbest && o.genome.diet > 0.3 && (o.look > mySize * 1.05 || (this.opts.loom && o.look > mySize * 0.72 && dx * o.hx + dy * o.hy < 0))) {
            tbest = d2;
            threat = o;
            tdx = dx;
            tdy = dy;
          }
        }
      }
    }
    c.pushX = pushX;
    c.pushY = pushY;
    c.seePeer = peer;
    c.seeThreat = threat;
    c.seePrey = prey;
    if (peer) {
      const d = Math.sqrt(best) || 1e-6;
      inp[4] = (bdy * ch - bdx * sh) / d;
      inp[5] = (bdx * ch + bdy * sh) / d;
      inp[6] = 1 - d / sense;
      inp[7] = clamp((peer.look - c.size) / c.size, -1, 1);
      inp[8] = peer.genome.diet * 2 - 1;
      inp[9] = peer.species === c.species ? 1 : -1;
      inp[10] = peer.glow;
    } else inp[4] = inp[5] = inp[6] = inp[7] = inp[8] = inp[9] = inp[10] = 0;
    if (threat) {
      const d = Math.sqrt(tbest) || 1e-6;
      // Apparent expansion and aspect distinguish a closing hunter from
      // one passing in the distance. No access to its goal or intentions.
      let strength = 1;
      if (this.opts.loom) {
        const closing = -((threat.vx - c.vx) * tdx + (threat.vy - c.vy) * tdy) / d;
        const toward = -(threat.hx * tdx + threat.hy * tdy) / d;
        strength = clamp((threat.look * 10 / d) * (0.4 + 0.45 * toward + 0.4 * closing / c.maxSpeed), 0.06, 1);
      }
      inp[11] = (tdy * ch - tdx * sh) / d * strength;
      inp[12] = (tdx * ch + tdy * sh) / d * strength;
      inp[13] = 1 - d / sense;
    } else inp[11] = inp[12] = inp[13] = 0;
    if (prey) {
      const d = Math.sqrt(pbest) || 1e-6;
      inp[14] = (qdy * ch - qdx * sh) / d;
      inp[15] = (qdx * ch + qdy * sh) / d;
      inp[16] = 1 - d / sense;
      // to a meat-eater with room in its gut, live prey nearer than any scrap is food
      if (this.opts.preySense && c.genome.diet > 0.3 && c.gut < c.cap * GUT_FULL && pbest < foodD2) {
        inp[0] = inp[14];
        inp[1] = inp[15];
        inp[2] = inp[16];
        inp[41] = -1;
      }
    } else inp[14] = inp[15] = inp[16] = 0;

    inp[17] = (c.energy / c.cap) * 2 - 1;
    inp[18] = Math.hypot(c.vx, c.vy) / c.maxSpeed;
    inp[19] = c.out[2];
    inp[20] = c.out[3];
    inp[21] = Math.sin(c.age * c.genome.osc);
    inp[22] = 1;

    // social senses
    c.kinN = kinN;
    c.kinClose = kinClose;
    c.draft = rough ? shelter / (shelter + 0.65) : draft;
    inp[23] = kinN >= 6 ? 1 : kinN / 6;
    if (kinN > 0) {
      const kd = Math.sqrt(kx * kx + ky * ky);
      if (kd > 1e-3) {
        const strength = motion ? Math.min(1, kinWeight) : 1;
        inp[24] = ((ky * ch - kx * sh) / kd) * strength;
        inp[25] = ((kx * ch + ky * sh) / kd) * strength;
      } else inp[24] = inp[25] = 0;
      inp[28] = kglow / kinN;
    } else inp[24] = inp[25] = inp[28] = 0;
    if (lateral) {
      // Weak signals fade to silence, opposing velocities cancel.
      const strength = 1 / Math.max(0.42, speedSum);
      inp[26] = (vySum * ch - vxSum * sh) * strength;
      inp[27] = (vxSum * ch + vySum * sh) * strength;
    } else if (!kinN) {
      inp[26] = inp[27] = 0;
    } else if (motion) {
      const norm = Math.max(1, kinWeight) * c.maxSpeed;
      inp[26] = clamp((khy * ch - khx * sh) / norm, -1, 1);
      inp[27] = clamp((khx * ch + khy * sh) / norm, -1, 1);
    } else {
      // Legacy mean heading in my frame.
      inp[26] = (khy * ch - khx * sh) / kinN;
      inp[27] = (khx * ch + khy * sh) / kinN;
    }
    c.seeMate = mate;
    c.mateD2 = mbest;
    if (mate) {
      const d = Math.sqrt(mbest) || 1e-6;
      inp[29] = (mdy * ch - mdx * sh) / d;
      inp[30] = (mdx * ch + mdy * sh) / d;
      inp[31] = 1 - d / sense;
    } else inp[29] = inp[30] = inp[31] = 0;
    inp[32] = seeking ? 1 : 0;
    inp[33] = c.parasites;
    inp[34] = c.sexSign;

    const sample = ((this.tick + c.id) & 3) === 0 || c.fresh;
    // the water: warmth relative to my comfort, toxicity, and which way each rises
    if (this.opts.environment) {
      // the maps change only every 30 ticks, so each creature re-reads them every
      // 4 ticks (staggered); its gradients still turn with it every tick
      if (sample) {
        this.envSample(x, y);
        c.temp = this.eT;
        c.toxHere = this.eX;
        const g = c.envG;
        g[0] = this.eTgx;
        g[1] = this.eTgy;
        g[2] = this.eXgx;
        g[3] = this.eXgy;
      }
      const g = c.envG;
      inp[35] = clamp((c.temp - c.genome.tOpt) / 0.3, -1, 1);
      inp[36] = clamp((g[1] * ch - g[0] * sh) * 12, -1, 1);
      inp[37] = clamp((g[0] * ch + g[1] * sh) * 12, -1, 1);
      inp[38] = c.toxHere;
      inp[39] = clamp((g[3] * ch - g[2] * sh) * 10, -1, 1);
      inp[40] = clamp((g[2] * ch + g[3] * sh) * 10, -1, 1);
    } else inp[35] = inp[36] = inp[37] = inp[38] = inp[39] = inp[40] = 0;

    // alarm scent: the strongest trace of a wounded or killed relative nearby
    // (and the smell of blood: a wounded or killed stranger, which a hunter can follow)
    let al = 0, adx = 0, ady = 0, bl = 0, bdx2 = 0, bdy2 = 0;
    if (this.scents.length) {
      const R2 = SCENT_RANGE * SCENT_RANGE;
      const blood = this.opts.blood !== false;
      const C = this.scentCols, R = this.scentRows, head = this.scentHead, next = this.scentNext;
      const sx = Math.floor(x / SCENT_RANGE), sy = Math.floor(y / SCENT_RANGE);
      for (let gy = Math.max(0, sy - 1); gy <= sy + 1 && gy < R; gy++) for (let gx = Math.max(0, sx - 1); gx <= sx + 1 && gx < C; gx++) for (let q = head[gy * C + gx]; q >= 0; q = next[q]) {
        const sc = this.scents[q];
        const own = sc.sp === mySp;
        if (!own && !blood) continue;
        const dx = sc.x - x;
        const dy = sc.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R2) continue;
        const str = (1 - Math.sqrt(d2) / SCENT_RANGE) * (1 - (this.tick - sc.t) / SCENT_TTL);
        if (own) {
          if (str > al) {
            al = str;
            adx = dx;
            ady = dy;
          }
        } else if (str > bl) {
          bl = str;
          bdx2 = dx;
          bdy2 = dy;
        }
      }
    }
    inp[63] = bl;
    if (bl > 0) {
      const d = Math.sqrt(bdx2 * bdx2 + bdy2 * bdy2) || 1e-6;
      inp[64] = (bdy2 * ch - bdx2 * sh) / d;
      inp[65] = (bdx2 * ch + bdy2 * sh) / d;
    } else inp[64] = inp[65] = 0;
    // the ocean: daylight, depth, the current (against my heading) and the way up the slope
    {
      const Tr = this.terrain;
      inp[66] = this.light * 2 - 1;
      inp[67] = depth;
      this.currentAt(x, y);
      const fx = this.cx, fy = this.cy, fm = Math.sqrt(fx * fx + fy * fy);
      const fk = fm > 1e-6 ? Math.min(1, fm / 0.5) / fm : 0;
      inp[68] = (fy * ch - fx * sh) * fk;
      inp[69] = (fx * ch + fy * sh) * fk;
      if (sample) {
        c.upX = Tr.depthAt(x - 30, y) - Tr.depthAt(x + 30, y);
        c.upY = Tr.depthAt(x, y - 30) - Tr.depthAt(x, y + 30);
      }
      const gx = c.upX, gy = c.upY;
      const gm = Math.sqrt(gx * gx + gy * gy);
      if (gm > 1e-4) {
        inp[70] = (gy * ch - gx * sh) / gm;
        inp[71] = (gx * ch + gy * sh) / gm;
      } else inp[70] = inp[71] = 0;
    }
    if (this.kelp.length || this.bushes.length) {
      inp[45] = c.covered ? 1 : 0;
      const kd = Math.sqrt(c.cdx * c.cdx + c.cdy * c.cdy) || 1e-6;
      const near = c.cd < sense ? 1 : 0;
      inp[46] = near * ((c.cdy * ch - c.cdx * sh) / kd);
      inp[47] = near * ((c.cdx * ch + c.cdy * sh) / kd);
    } else inp[45] = inp[46] = inp[47] = 0;
    // the smell of food: where plankton is richer, far beyond sight
    if (this.opts.smell !== false) {
      if (sample) {
        this.smellSample(c);
        const g = c.smellG;
        g[0] = this.sS;
        g[1] = this.sGx;
        g[2] = this.sGy;
      }
      const g = c.smellG;
      inp[52] = clamp(Math.log2(g[0] + 0.05) / 3, -1, 1);
      const k = 3 / (g[0] + 0.2);
      inp[53] = clamp((g[2] * ch - g[1] * sh) * k, -1, 1);
      inp[54] = clamp((g[1] * ch + g[2] * sh) * k, -1, 1);
    } else inp[52] = inp[53] = inp[54] = 0;
    // how it feels: hurt, and how fed and how infested its nearest neighbour looks
    inp[55] = c.hurt || 0;
    // how well fed and how infested a neighbour is can only be told up close (touching);
    // senses that are on all the time add noise to every decision as mutations wire
    // them in (tested: always on, they cost hunters most: specialist predators fell
    // from about 2.6% to 1%)
    let touch = false;
    if (peer) {
      const tr = c.radius + peer.radius + 6;
      touch = best < tr * tr;
    }
    if (touch) {
      inp[56] = (peer.energy / peer.cap) * 2 - 1;
      inp[57] = peer.parasites;
    } else inp[56] = inp[57] = 0;
    inp[58] = c.crowd ? Math.min(1, c.crowd / 1.5) : 0;
    // the nearest loose pebble, and whether it is carrying one
    if (this.pebbles.length) {
      // look for the nearest loose pebble every fourth tick (staggered); follow it in between
      if (sample) {
        let pb = PEBBLE_SENSE * PEBBLE_SENSE;
        c.pebIdx = -1;
        for (const list of this.pebbleLists(x, y)) {
          for (const i of list) {
            const p = this.pebbles[i];
            const dx = p.x - x, dy = p.y - y;
            const d2 = dx * dx + dy * dy;
            if (d2 < pb) {
              pb = d2;
              c.pebIdx = i;
            }
          }
        }
      }
      const p = c.pebIdx >= 0 ? this.pebbles[c.pebIdx] : null;
      if (p && !p.held) {
        const dx = p.x - x, dy = p.y - y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        c.pebD = d;
        inp[59] = (dy * ch - dx * sh) / d;
        inp[60] = (dx * ch + dy * sh) / d;
        inp[61] = d < PEBBLE_SENSE ? 1 - d / PEBBLE_SENSE : 0;
      } else {
        c.pebD = Infinity;
        inp[59] = inp[60] = inp[61] = 0;
      }
    } else inp[59] = inp[60] = inp[61] = 0;
    inp[62] = c.carrying >= 0 ? 1 : 0;
    // the chase: my stamina, which way my prey is moving (in my frame, so a
    // hunter can learn to aim ahead of it), and how fast the threat closes in
    inp[48] = c.stamina;
    if (prey) {
      const pv = 1 / c.maxSpeed;
      inp[49] = clamp((prey.vy * ch - prey.vx * sh) * pv, -1, 1);
      inp[50] = clamp((prey.vx * ch + prey.vy * sh) * pv, -1, 1);
    } else inp[49] = inp[50] = 0;
    if (threat) {
      const d = Math.sqrt(tbest) || 1e-6;
      inp[51] = clamp((-(threat.vx - c.vx) * tdx - (threat.vy - c.vy) * tdy) / d / c.maxSpeed, -1, 1);
    } else inp[51] = 0;
    inp[42] = al;
    if (al > 0) {
      const d = Math.sqrt(adx * adx + ady * ady) || 1e-6;
      inp[43] = (ady * ch - adx * sh) / d;
      inp[44] = (adx * ch + ady * sh) / d;
    } else inp[43] = inp[44] = 0;

    this.decide(c, every);
  }

  // The lab and the ocean use the same decision, exploration and learning
  // code. Outcomes belong to the previous decision, never the next one.
  decide(c, every = 1, noise = this.rng) {
    const start = !c.trace;
    if (c.lesson) c.lesson.gain += c.gain;
    if (this.opts.learning && c.genome.learn > 0.005) this.learn(c, every);
    c.hurt = Math.max(Math.min(1, c.pain / every / (0.04 * c.cap)), (c.hurt || 0) * Math.pow(0.92, every));
    c.intake += (c.gain / every - c.intake) * 0.02 * every; // what it eats, on average (energy per tick)
    c.fed += (c.energy / c.cap - c.fed) * 0.005 * every; // how well fed it has been, lately
    c.gain = 0;
    c.pain = 0;
    c.fresh = false;
    const lesson = c.shared && this.opts.collective !== 'muted' ? evidence(c, every) : null;
    think(c.w, c.input, c.hid, c.out, c.genome.leak, c.wT, c.genome.extra, lesson);
    if (c.trace) {
      // Only centre the credit assignment. Innate decisions still have
      // access to tonic (persistent) signals and the full range of motion.
      const tr = c.trace, out = c.out;
      let hid = c.hid;
      const centered = this.opts.centered;
      if (centered) {
        for (let h = 0; h < N_HID; h++) {
          const k = PLASTIC.length + h;
          const avg = start ? hid[h] : tr[k];
          CHANGE[h] = hid[h] - avg;
          tr[k] = avg + 0.01 * every * CHANGE[h];
        }
        hid = CHANGE;
      }
      const sd = EXPLORE * (c.genome.explore ?? c.genome.learn), decay = Math.pow(TRACE_DECAY, every);
      let k = 0, cursor = PLASTIC.length + (centered ? N_HID : 0);
      const rho = this.opts.persistence, feedback = this.opts.efference;
      const scale = rho && !start ? Math.sqrt(1 - rho * rho) : 1;
      for (const o of LEARN_OUTS) {
        let xi = GAUSS_TABLE[(noise() * 1024) | 0] * sd;
        // Correlated exploration changes course over several decisions
        // at the same marginal variance and with the same random draws.
        if (rho) {
          xi = rho * tr[cursor] + scale * xi;
          tr[cursor++] = xi;
        }
        let tag = xi;
        // Optional efference copy. Credit changes in the animal's own
        // motor commands as well as the perturbations. This is a biased
        // estimator and can reinforce a habit, so test it against yoking.
        if (feedback) {
          const avg = start ? out[o] : tr[cursor];
          tag += feedback * (out[o] - avg);
          tr[cursor++] = avg + 0.01 * every * (out[o] - avg);
        }
        out[o] = clamp(out[o] + xi, -1, 1);
        tr[k] = tr[k] * decay + (centered ? 0.1 * xi : xi);
        k++;
        for (let h = 0; h < N_HID; h++, k++) tr[k] = tr[k] * decay + tag * hid[h];
      }
    }
    const out = c.out;
    c.sprinting = this.opts.sprint !== false && out[OUT.sprint] > 0 && !c.winded;
    c.turn = out[OUT.turn] * 0.16 * (this.opts.agility !== false ? c.agility : 1) * (c.sprinting ? SPRINT_TURN : 1);
    c.thrust = (out[OUT.thrust] + 1) * 0.5;
    // glow only switches on above a threshold, so "dark" is the easy default
    c.glow = Math.max(0, out[OUT.glow]);
    // choices
    c.bite = out[OUT.bite] > 0;
    c.mateOk = out[OUT.mate] > 0;
    c.give = out[OUT.give] > 0 ? out[OUT.give] : 0;
    c.clean = out[OUT.clean] > 0 ? out[OUT.clean] : 0;
    c.puffed = this.opts.puffing !== false && out[OUT.puff] > 0;
    c.look = c.puffed ? c.size * PUFF_SIZE : c.size;
    c.carryOn = this.pebbles.length > 0 && out[OUT.carry] > 0;
    c.attack = out[OUT.attack] > 0;
  }

  // Reward recent perturbations relative to the animal's own running
  // average. A zero learning rate freezes the weights but keeps the
  // exploratory actions and random stream for a matched control.
  learn(c, every = 1) {
    if (c.w === c.genome.w) {
      c.w = new Float32Array(c.genome.w);
      c.trace = new Float32Array(traceLength(this.opts));
      return;
    }
    const rate = this.opts.credit ?? 1;
    if (!rate) return;
    const reward = clamp((c.gain - PAIN_WEIGHT * c.pain) / every / (0.03 * c.cap), -1, 1);
    // learn from surprises: outcomes better or worse than this creature usually gets
    const surprise = reward - c.rAvg;
    c.rAvg += (reward - c.rAvg) * 0.01 * every;
    const w = c.w, innate = c.genome.w, tr = c.trace;
    const eta = LEARN_RATE * c.genome.learn * surprise * every * rate;
    const forget = FORGET * every;
    // Bound drift per motor, including its bias. The unit floor lets a
    // previously silent output still learn. Never change the germ line.
    const cap = this.opts.learningCap;
    if (cap) {
      for (let k = 0; k < PLASTIC.length; k += N_HID + 1) {
        const first = PLASTIC[k], end = first + N_HID + 1;
        let shift = 0, norm = 0;
        for (let i = first; i < end; i++) {
          const g = innate[i];
          let v = w[i] + eta * tr[k + i - first];
          v += (g - v) * forget;
          w[i] = v > 4 ? 4 : v < -4 ? -4 : v;
          shift += (w[i] - g) ** 2;
          norm += g * g;
        }
        const limit = cap * cap * Math.max(1, norm);
        if (shift > limit) {
          const scale = Math.sqrt(limit / shift);
          for (let i = first; i < end; i++) w[i] = innate[i] + (w[i] - innate[i]) * scale;
        }
      }
      return;
    }
    for (let k = 0; k < PLASTIC.length; k++) {
      const i = PLASTIC[k];
      let v = w[i] + eta * tr[k];
      v += (innate[i] - v) * forget;
      w[i] = v > 4 ? 4 : v < -4 ? -4 : v;
    }
  }

  // How far learning has moved a creature's decisions from its instincts (0..1).
  learnedShift(c) {
    if (c.w === c.genome.w) return 0;
    let d = 0, n = 0;
    for (const i of PLASTIC) {
      d += Math.abs(c.w[i] - c.genome.w[i]);
      n += Math.abs(c.genome.w[i]);
    }
    return Math.min(1, d / (n || 1));
  }

  // A new parasite infection. The strain often adapts to its new host (one
  // mismatched immune locus shifts to match), and occasionally mutates.
  infect(o, strain) {
    let s = strain;
    const imm = o.genome.imm;
    if (this.rng() < 0.3 && s !== imm) {
      const loci = [];
      for (let k = 0; k < 8; k += 2) if (((s ^ imm) >> k) & 3) loci.push(k);
      const k = loci[Math.floor(this.rng() * loci.length)];
      s = (s & ~(3 << k)) | (imm & (3 << k));
    }
    if (this.rng() < 0.03) {
      const k = ((this.rng() * 4) | 0) * 2;
      s = (s & ~(3 << k)) | (((this.rng() * 4) | 0) << k);
    }
    o.parasites = 0.05;
    o.pStrain = s;
  }

  // How likely a creature is to catch its species' current plague: the strain
  // is adapted to the commonest immune type, so rarer types mostly escape.
  susceptibility(o) {
    const sp = this.species.get(o.species);
    if (!sp || sp.plagueImm === undefined) return 1;
    return IMM_RISK[immMismatch(o.genome.imm, sp.plagueImm)];
  }

  act(c, idx) {
    const { W, H, terrain: T } = this;
    const had = c.energy + c.gut - c.gain;
    if (c.marks > 0) c.marks = Math.max(0, c.marks - HEAL);
    if (c.genome.gift) this.useGift(c, idx);
    if (c.fx.venom > 0) {
      c.fx.venom--;
      c.sprinting = false;
      c.energy -= VENOM_DRAIN * c.cap;
    }
    if (c.fx.ink > 0) c.fx.ink--;
    if (c.fx.crack > 0) c.fx.crack--;
    if (c.fx.air > 0) {
      // in the air nothing slows it, and it cannot turn
      c.fx.air--;
      c.turn = 0;
      c.vx = c.hx * c.maxSpeed * LEAP;
      c.vy = c.hy * c.maxSpeed * LEAP;
    } else if (c.fx.shell > 0) {
      c.fx.shell--;
      c.thrust = c.turn = 0;
      c.vx *= 0.9;
      c.vy *= 0.9;
      c.sprinting = false;
    } else if (c.fx.stun > 0) {
      c.fx.stun--;
      c.thrust = c.turn = 0;
      c.sprinting = false;
    } else if (c.hunt) this.steerHunt(c);
    else if (c.fx.spook > 0) {
      c.fx.spook--;
      this.headFor(c, c.x * 2 - c.fx.spookX, c.y * 2 - c.fx.spookY, 0.14, 1);
    } else if (c.fx.lureT > 0) {
      c.fx.lureT--;
      this.headFor(c, c.fx.lureX, c.fx.lureY, 0.09, 0);
      c.thrust = 0.3;
      c.sprinting = false;
    }
    const lunging = c.hunt !== null && c.hunt.phase === HUNT.lunge;
    c.angle += c.turn;
    if (c.angle > Math.PI) c.angle -= TAU;
    else if (c.angle < -Math.PI) c.angle += TAU;
    const boost = (lunging ? LUNGE * (c.genome.gift === GIFT.spear ? SPEAR : 1) : c.sprinting ? SPRINT_BOOST : 1) * (c.puffed ? PUFF_SLOW : 1) * (c.fx.venom > 0 ? VENOM_SLOW : 1) * (c.carrying >= 0 ? 0.85 : 1);
    // a spent creature is winded until it has caught its breath (30% of its stamina)
    if (c.sprinting) {
      c.stamina -= SPRINT_DRAIN;
      if (c.stamina <= 0) {
        c.stamina = 0;
        c.winded = true;
      }
    } else if (c.stamina < 1) {
      c.stamina = Math.min(1, c.stamina + SPRINT_REFILL);
      if (c.winded && c.stamina >= 0.3) c.winded = false;
    }
    const acc = (c.maxSpeed / 10) * c.thrust * boost * (this.opts.torpor !== false && c.energy < c.cap * TORPOR_LEVEL ? 0.75 : 1) * (c.cover === 2 ? clamp(1.25 - c.size * 0.12, 0.35, 1) : c.cover === 1 ? KELP_DRAG : 1); // small bodies slip through a bush at full speed; big ones must dig through
    const hx = Math.cos(c.angle);
    const hy = Math.sin(c.angle);
    c.hx = hx;
    c.hy = hy;
    if (lunging) {
      const v = c.maxSpeed * LUNGE * (c.genome.gift === GIFT.spear ? SPEAR : 1) * (c.hunt.t < 2 ? 0.6 : 1);
      c.vx = hx * v;
      c.vy = hy * v;
    } else {
      c.vx = (c.vx + hx * acc) * 0.9;
      c.vy = (c.vy + hy * acc) * 0.9;
    }
    this.currentAt(c.x, c.y);
    const shear = this.opts.roughWater ? this.flow.shear : 0;
    let nx = c.x + c.vx + this.cx * 0.5 + (c.pushX || 0), ny = c.y + c.vy + this.cy * 0.5 + (c.pushY || 0);
    const d = T.sdfAt(nx, ny), r = c.radius;
    if (d < r) {
      // pushed back out of the rock, sliding along it
      T.sdfGrad(nx, ny);
      nx += T.gx * (r - d);
      ny += T.gy * (r - d);
      const vn = c.vx * T.gx + c.vy * T.gy;
      if (vn < 0) {
        c.vx -= vn * T.gx;
        c.vy -= vn * T.gy;
      }
    }
    c.x = nx < 1 ? 1 : nx > W - 1 ? W - 1 : nx;
    c.y = ny < 1 ? 1 : ny > H - 1 ? H - 1 : ny;
    // (only a creature whose nearest pebble is within reach of the next few ticks checks for bumps)
    if (this.pebbles.length && c.pebD < c.radius + 10 + c.maxSpeed * 8 && this.collidePebbles(c, c.radius) && this.opts.bumpDrag) {
      c.vx *= 0.7;
      c.vy *= 0.7;
    }
    // pebbles: carry one, pick one up, or put it down (the creature's own choice)
    if (this.pebbles.length) {
      if (c.carrying >= 0) {
        const p = this.pebbles[c.carrying];
        if (!c.carryOn || !p) this.dropPebble(c);
        else {
          p.x = this.clampX(c.x + c.hx * (c.radius + p.r + 0.5));
          p.y = this.clampY(c.y + c.hy * (c.radius + p.r + 0.5));
          c.energy -= PEBBLE_CARRY_COST * c.cap;
        }
      } else if (c.carryOn && c.size >= 2.4 && c.pebD < c.radius + 12) {
        let take = -1;
        for (const list of this.pebbleLists(c.x, c.y)) {
          for (const i of list) {
            const p = this.pebbles[i];
            const dx = p.x - c.x, dy = p.y - c.y;
            const r = c.radius + p.r + 2;
            if (dx * dx + dy * dy < r * r) {
              take = i;
              break;
            }
          }
          if (take >= 0) break;
        }
        if (take >= 0) {
          this.pebbles[take].held = c.id;
          c.carrying = take;
          this.pebblesDirty = true;
          this.stats.pickups = (this.stats.pickups || 0) + 1;
          if (!this.flags.firstCarry && this.stats.pickups > 20) {
            this.flags.firstCarry = true;
            const sp = this.species.get(c.species);
            this.mark('milestone', sp.hue, 'first pebble carriers');
            this.log(`🪨 <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> pick up pebbles and carry them about, the first to move the seabed around.`, 'milestone', { hue: sp.hue, sp: sp.id });
          }
        }
      }
    }
    // puffed up: costly
    if (c.puffed) c.energy -= PUFF_COST * c.cap;
    if (this.leaves.length && this.collideLeaves(c, c.radius) && this.opts.bumpDrag) {
      c.vx *= 0.7;
      c.vy *= 0.7;
    }
    if (this.rocks.length && this.collideRocks(c, c.radius)) {
      c.vx *= 0.5; // scraping along rock bleeds off speed
      c.vy *= 0.5;
    }
    c.phase += 0.15 + c.thrust * 0.5;
    const speed2 = c.vx * c.vx + c.vy * c.vy;
    if (speed2 < c.maxSpeed * c.maxSpeed * 0.04) {
      if (++c.still >= 90) c.lurkUntil = this.tick + 45;
    } else c.still = 0;
    if (c.nausea > 0) c.nausea--;

    const shelter = this.opts.coop && this.opts.drafting !== false ? c.draft : 0;
    const work = c.thrust * c.thrust * boost * boost;
    const swim = work * c.size * 0.012 * (this.opts.roughWater
      ? swimmingLoad(work, shear, shelter)
      : shelter ? 1 - DRAFT_SAVING : 1);
    // a starving creature slows its metabolism (torpor)
    const torpid = this.opts.torpor !== false && c.energy < c.cap * TORPOR_LEVEL;
    let upkeep = c.basal * (torpid ? 1 - TORPOR_SAVING : 1);
    const speed = Math.sqrt(speed2);
    if (c.gDiet > 0.3 && this.opts.restSaving > 0) {
      const v = speed / (c.maxSpeed * 0.35);
      if (v < 1) upkeep *= 1 - this.opts.restSaving * c.gDiet * (1 - v);
    }
    c.energy -= upkeep + swim + Math.abs(c.turn) * 0.02 + c.glow * 0.006;
    if (this.opts.growth) this.grow(c);
    if (this.opts.shrink !== false && c.energy < c.cap * 0.1) this.shrink(c);
    // discomfort: water outside the comfort band, and toxins (less so if resistant)
    if (this.opts.environment) {
      const g = c.genome;
      const heat = Math.max(0, Math.abs(c.temp - g.tOpt) - g.tWidth);
      const tox = c.toxHere * (1 - g.tox);
      c.heatStress = heat;
      c.toxStress = tox;
      // small bodies lose heat faster (more surface for their volume): cold hurts
      // them more and heat hurts big bodies more (Bergmann's rule)
      const scale = this.opts.bergmann !== false ? clamp(c.temp < g.tOpt ? 4 / c.size : c.size / 4, 0.5, 2) : 1;
      const hurt = heat * HEAT_COST * scale + tox * TOX_COST;
      c.energy -= hurt;
      c.pain += hurt;
      c.burden += (c.toxHere - c.burden) * 0.003; // toxins build up in the body, and slowly clear
    }

    // parasites grow inside the host and drain it, until the host clears them
    if (c.parasites > 0) {
      const p = c.parasites;
      c.energy -= p * this.opts.parasiteDrain;
      c.pain += p * this.opts.parasiteDrain;
      c.parasites = p + this.opts.parasiteGrowth * p * (1 - p);
      if (this.rng() < PARASITE_CLEAR) c.parasites = 0;
    } else if (this.opts.parasites && this.rng() < this.opts.parasiteSpawn) {
      this.infect(c, c.genome.imm); // picked up from the water, already adapted to this host
    }
    if (c.sick > 0) {
      c.energy -= c.cap * this.opts.plagueDrain;
      if (--c.sick === 0) c.immune = IMMUNITY;
    } else if (c.immune > 0) c.immune--;

    const diet = c.genome.diet;
    const k = this.fields.index(c.x, c.y);
    this.eat(c, k, speed);

    // what its body burned goes back to the water as nutrients
    if (c.gut > 0) {
      const d = Math.min(c.gut, DIGEST * c.cap, c.cap - c.energy);
      if (d > 0) {
        c.gut = c.gut - d < 1e-6 ? 0 : c.gut - d;
        c.energy += d;
      }
    }
    const burned = had + c.gain - c.energy - c.gut;
    if (burned > 0) {
      if (this.fields.water[k]) {
        this.fields.N[k] += burned * 0.9;
        this.fields.gained += burned * 0.9;
      }
    }

    // predation: only when the brain chooses to bite, and a sated predator
    // doesn't kill (no surplus killing)
    const coop = this.opts.coop;
    if (this.opts.strikes) {
      if (c.hunt) this.advanceHunt(c);
      else if (c.strikeCool > 0) c.strikeCool--;
      else if (c.bite) this.aim(c, idx);
    } else if (c.strikeCool > 0) c.strikeCool--;
    else if ((diet > 0.3 || (this.opts.cannibalism !== false && c.energy < c.cap * CANNIBAL_HUNGER)) && c.bite && c.energy < c.cap * this.opts.satiety && c.gut < c.cap * GUT_FULL) {
      const cs = this.creatures;
      this.creatureGrid.query(c.x, c.y, c.radius + 10, (j) => {
        if (j === idx || !c.alive || c.strikeCool > 0 || c.gut >= c.cap * GUT_FULL) return;
        const o = cs[j];
        if (!o.alive) return;
        // its own kind: only hunger forces a creature to eat one (then whether it
        // does is up to its brain); a well-fed one cannot bring itself to
        // (tested: when any hunter could eat its kind, hunters were mostly eaten by their own kind, 270 of
        // 341 in one world, and 4% of creatures ate meat; with this rule, 14%)
        const kin = o.species === c.species;
        const kinRule = this.opts.kinHunger !== false;
        if (kin && kinRule && !(this.opts.cannibalism !== false && c.energy < c.cap * CANNIBAL_HUNGER)) return;
        const big = o.look * 1.05 > c.size; // (puffed up, it is too big to swallow)
        if (diet <= 0.3 && !(kin && !big)) return; // a starving grazer can only eat a smaller member of its own kind
        if (big && kin && kinRule) return; // (cannibals only take smaller kin)
        const dx = o.x - c.x;
        const dy = o.y - c.y;
        const r = c.radius + o.radius + 2; // touching (bodies push apart, so allow a hair's gap)
        if (dx * dx + dy * dy >= r * r) return;
        // a tight school confuses the attacker
        if (coop && this.opts.confusion !== false && o.kinClose > 0 && this.rng() * (1 + CONFUSION * o.kinClose) > 1) {
          c.strikeCool = MISS_COOLDOWN;
          o.pain += o.cap * 0.05; // a narrow escape hurts, so the prey can learn from it
          this.stats.misses = (this.stats.misses || 0) + 1;
          if (this.opts.alarm !== false) this.addScent(o);
          return;
        }
        // the strike can fail: the faster the attacker closes in, the likelier it lands
        if (this.opts.escape !== false) {
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const closing = ((c.vx - o.vx) * dx + (c.vy - o.vy) * dy) / d;
          if (this.rng() > clamp((this.opts.strikeBase ?? STRIKE_BASE) + (1.1 * closing) / Math.max(0.5, c.maxSpeed), 0.15, 0.95) * (1 - ARMOUR_DODGE * this.armourOf(o)) * (o.cover === 2 ? BUSH_STRIKE : 1) * (this.opts.evenMatch ? clamp(0.3 + (c.size / o.look - 1.05) * 1.6, 0.3, 1) : 1)) {
            if (o.sprinting) this.outran(c, o);
            this.wound(c, o);
            return;
          }
        }
        if (big && o.puffed && o.size * 1.05 <= c.size) {
          this.puffSaved(c, o);
        }
        // a bigger creature: take a bite (many biters can bring it down)
        if (big) {
          this.biteBig(c, o, diet);
          return;
        }
        const gain = this.mealOf(c, o, kin);
        this.swallow(c, gain);
        this.fields.add('D', o.x, o.y, (this.nutrition(o) - gain) * 0.5); // the scraps
        this.poisoned(c, o);
        if (this.tick <= c.lurkUntil) this.ambushed(c, o);
        if (o.covered) this.stats.killsInCover = (this.stats.killsInCover || 0) + 1;
        c.kills++;
        this.stats.kills++;
        this.die(o, 'eaten', c);
      });
    }

    // fighting: any creature may choose to attack whoever it touches, a stranger
    // or its own kind, bigger or smaller; it costs energy and feeds nobody
    if (c.attackCool > 0) c.attackCool--;
    else if (c.attack && this.opts.attacks !== false) {
      const o = c.seePeer;
      if (o && o.alive) {
        const dx = o.x - c.x;
        const dy = o.y - c.y;
        const r = c.radius + o.radius + 3;
        if (dx * dx + dy * dy < r * r) this.fight(c, o);
      }
    }

    // cleaning: a creature that chooses to clean picks parasites off whoever it
    // touches, and eats them (cleaners can catch what they clean)
    if (c.clean > 0.5 && this.opts.cleaning !== false && c.alive) {
      const o = c.seePeer;
      if (o && o.alive && o.parasites > 0.02) {
        const dx = o.x - c.x;
        const dy = o.y - c.y;
        const r = c.radius + o.radius + 4;
        if (dx * dx + dy * dy < r * r) {
          const take = Math.min(o.parasites, CLEAN_RATE);
          o.parasites -= take;
          const got = take * CLEAN_FOOD;
          c.energy = Math.min(c.cap, c.energy + got);
          c.gain += got;
          if (c.parasites < 0.02 && this.rng() < 0.02 * IMM_RISK[immMismatch(c.genome.imm, o.pStrain)]) this.infect(c, o.pStrain);
          this.stats.cleaned = (this.stats.cleaned || 0) + take;
          if (!this.flags.firstCleaner && this.stats.cleaned > 5) {
            this.flags.firstCleaner = true;
            const sp = this.species.get(c.species);
            this.mark('milestone', sp.hue, 'first cleaners');
            this.log(`🧽 <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> pick parasites off others and eat them, the first cleaners in the sea.`, 'milestone', { hue: sp.hue, sp: sp.id });
          }
        }
      }
    }

    // sharing: a creature that chooses to give feeds whoever it touches, kin or
    // not, hungry or not (the brain decides; food given to the full is wasted).
    if (coop && this.opts.sharing !== false && c.give > 0.5 && c.energy > c.cap * 0.4 && c.alive) {
      const o = c.seePeer;
      if (o && o.alive) {
        const dx = o.x - c.x;
        const dy = o.y - c.y;
        const r = c.radius + o.radius + 4;
        if (dx * dx + dy * dy < r * r) {
          const amt = Math.min(c.cap * 0.015, c.energy - c.cap * 0.4);
          c.energy -= amt;
          const got = Math.min(amt * 0.8, Math.max(0, o.cap - o.energy));
          o.energy += got;
          o.gain += got;
          this.stats.shared = (this.stats.shared || 0) + amt;
          if (o.species !== c.species) {
            this.stats.sharedOut = (this.stats.sharedOut || 0) + amt;
            if (!this.flags.firstStrangerShare && this.stats.sharedOut > 100) {
              this.flags.firstStrangerShare = true;
              const sp = this.species.get(c.species), other = this.species.get(o.species);
              this.mark('milestone', sp.hue, 'feeding strangers');
              this.log(`🤝 <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> feed <i style="color:hsl(${other.hue},60%,65%)">${other.name}</i>, another species.`, 'milestone', { hue: sp.hue, sp: sp.id });
            }
          }
          if (!this.flags.firstShare && this.stats.shared > 200) {
            this.flags.firstShare = true;
            const sp = this.species.get(c.species);
            this.mark('milestone', sp.hue, 'food sharing');
            this.log(`🤝 <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> feed others, the first sharing in the sea.`, 'milestone', { hue: sp.hue, sp: sp.id });
          }
        }
      }
    }
  }

  // What a whole prey is worth to its eater (and what else it catches from its own kind).
  mealOf(c, o, kin) {
    const diet = c.genome.diet;
    let gain = this.nutrition(o) * Math.pow(kin ? Math.max(diet, 0.4) : diet, this.opts.meatExp ?? 1) * this.opts.meatGain;
    if (kin) {
      gain *= CANNIBAL_GAIN; // its own kind is worth less to it
      // eating your own kind passes on their diseases
      if (o.parasites > 0.05 && c.parasites < 0.05) this.infect(c, o.pStrain);
      if (o.sick > 0 && c.sick === 0 && c.immune <= 0) c.sick = PLAGUE_DURATION;
      this.stats.cannibal = (this.stats.cannibal || 0) + 1;
      if (!this.flags.firstCannibal) {
        this.flags.firstCannibal = true;
        const sp = this.species.get(c.species);
        this.mark('milestone', sp.hue, 'cannibalism');
        this.log(`🩸 <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> eat one of their own kind, the first cannibalism.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
    }
    return gain;
  }

  poisoned(c, o) {
    // toxins built up in the prey's body poison whoever eats it
    const toxic = o.burden * POISON + this.poisonOf(o) * VENOM;
    if (toxic > 0.01) {
      const dose = toxic * o.cap;
      const worst = dose * (1 - c.genome.tox);
      c.energy -= worst;
      c.pain += worst;
      if (worst > 1) c.nausea = NAUSEA;
      if (worst > 8 && this.poisonOf(o) > 0.3 && !this.flags.firstVenom) {
        this.flags.firstVenom = true;
        const sp = this.species.get(o.species);
        this.mark('milestone', sp.hue, 'poison evolves');
        this.log(`☠ <b>A milestone:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> have evolved poison: a predator that eats one is sickened.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
      if (worst > 8 && o.burden > 0.1 && !this.flags.firstPoison) {
        this.flags.firstPoison = true;
        const sp = this.species.get(o.species);
        this.mark('milestone', sp.hue, 'poisonous prey');
        this.log(`☠ <b>A milestone:</b> eating <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> poisons a predator. Toxins build up in creatures that live in polluted water.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
    }
  }

  // ---------------------------------------------------------------- the strike
  // Choose whom to strike: the nearest it may eat (or bite) that is within
  // reach, in sight and roughly ahead. The rules of who eats whom are the same
  // as ever; the brain has already chosen to bite.
  aim(c, idx) {
    const starved = this.opts.cannibalism !== false && c.energy < c.cap * CANNIBAL_HUNGER;
    const diet = c.genome.diet;
    if (!(diet > 0.3 || starved) || c.energy >= c.cap * this.opts.satiety || c.gut >= c.cap * GUT_FULL || c.stamina < 0.08) return;
    if (c.fx.air > 0 || c.fx.shell > 0) return;
    const cs = this.creatures, reach = c.radius * STRIKE_REACH * (c.genome.gift === GIFT.spear ? SPEAR : 1), kinRule = this.opts.kinHunger !== false, sense = c.genome.sense;
    let best = Infinity, pick = null, pickBig = false;
    this.creatureGrid.query(c.x, c.y, c.radius + reach + 8, (j) => {
      if (j === idx) return;
      const o = cs[j];
      if (!o.alive || o.fx.air > 0 || (o.heldBy && !this.canGrab(c, o))) return;
      const dx = o.x - c.x, dy = o.y - c.y, d = Math.sqrt(dx * dx + dy * dy), gap = d - c.radius - o.radius;
      if (gap > reach || gap >= best) return;
      const kin = o.species === c.species;
      if (kin && kinRule && !starved) return;
      const big = o.look * 1.05 > c.size; // (puffed up, it is too big to swallow)
      if (diet <= 0.3 && !(kin && !big)) return; // a starving grazer can only eat a smaller member of its own kind
      if (big && ((kin && kinRule) || this.opts.swarms === false)) return;
      if (gap > 4 && d > sense * (c.genome.gift === GIFT.echo ? Math.max(ECHO, o.vis) : o.vis)) return; // hidden
      if (dx * c.hx + dy * c.hy < d * (gap < 3 ? -0.2 : STRIKE_CONE)) return;
      best = gap;
      pick = o;
      pickBig = big;
    });
    if (!pick) return;
    let wait = pickBig ? COIL_BIG : COIL;
    if (this.opts.visualLock && this.opts.coop && this.opts.confusion !== false) {
      let clutter = 0;
      this.creatureGrid.query(c.x, c.y, Math.min(sense, 70), j => {
        const o = cs[j];
        if (o === pick || o === c || !o.alive || o.heldBy || o.fx.air > 0) return;
        const d2 = (o.x - c.x) ** 2 + (o.y - c.y) ** 2;
        if (d2 < Math.min(4900, (sense * o.vis) ** 2)) clutter += visualOverlap(c, pick, o);
      });
      wait += Math.round(wait * this.opts.visualLock * clutter / (0.28 + clutter));
    }
    c.hunt = { phase: HUNT.coil, t: 0, wait, o: pick, near: Infinity, gain: 0, share: 0, hold: 0, slip: 0, rate: 0, lurked: this.tick <= c.lurkUntil };
    this.stats.strikes = (this.stats.strikes || 0) + 1;
  }

  // ---------------------------------------------------------------- gifts
  // Reflexes, not choices: the brain knows nothing of them, so a lineage that
  // is born with one can use it at once.
  headFor(c, x, y, most, thrust) {
    let to = Math.atan2(y - c.y, x - c.x) - c.angle;
    to -= TAU * Math.round(to / TAU);
    c.turn = clamp(to * 0.3, -most, most);
    if (thrust) c.thrust = thrust;
  }

  useGift(c, idx) {
    const gift = c.genome.gift, t = c.seeThreat, cs = this.creatures;
    if (gift === GIFT.lure) {
      c.fx.luring = c.gDiet > 0.3 && !c.hunt && c.fx.stun === 0 && c.fx.spook === 0 && c.strikeCool === 0 && c.energy < c.cap * this.opts.satiety && c.gut < c.cap * GUT_FULL;
      if (!c.fx.luring || (this.tick + c.id) % 4) return;
      // the darker, the further its light is seen
      const R = LURE_R * (1.4 - 0.4 * this.light), nx = c.x + c.hx * c.radius * 2.2, ny = c.y + c.hy * c.radius * 2.2;
      let any = false;
      this.creatureGrid.query(c.x, c.y, R, (j) => {
        const o = cs[j];
        if (j === idx || !o.alive || o.heldBy || o.hunt || o.species === c.species || o.look * 1.05 >= c.size || o.fx.lureRest > this.tick || (o.genome.eyes ?? 0) > 0.4) return;
        const dx = o.x - c.x, dy = o.y - c.y;
        if (dx * dx + dy * dy > R * R) return;
        any = true;
        o.fx.lureT = 5;
        o.fx.lureX = nx;
        o.fx.lureY = ny;
        if ((o.fx.lured += 4) >= LURE_TIME) {
          o.fx.lured = 0;
          o.fx.lureRest = this.tick + LURE_REST; // (it has seen enough)
        }
      });
      if (any) {
        c.thrust *= 0.35; // it hangs back and lets them come
        this.gifted(c, 'lures');
      }
      return;
    }
    if (c.fx.stun > 0) return;
    if (gift === GIFT.venom) return this.spit(c);
    if (gift === GIFT.shock) return this.zap(c, idx);
    if (gift === GIFT.suction) return this.suck(c);
    if (gift === GIFT.sting) return this.veil(c, idx);
    if (gift === GIFT.spear || gift === GIFT.punch) return;
    if (gift === GIFT.echo) {
      if (c.hunt && c.hunt.phase === HUNT.coil && c.hunt.t === 1 && c.hunt.o.vis < 0.4) this.gifted(c, 'echoes');
      return;
    }
    if (!t || !t.alive) return;
    const gap = Math.hypot(t.x - c.x, t.y - c.y) - c.radius - t.radius;
    const aimed = t.hunt && t.hunt.o === c && t.hunt.phase !== HUNT.hold;
    if (gift === GIFT.mask) {
      if (this.opts.freeResponses) {
        if (c.fx.mask > 0.6) this.gifted(c, 'masked');
        return;
      }
      // unless it has been singled out, it freezes and trusts its colours
      if (!aimed && gap > t.radius * 1.5 && c.energy > c.cap * 0.3 && this.terrain.habAt(c.x, c.y) !== HAB.DEEP) {
        c.thrust *= 0.05;
        c.turn *= 0.2;
        c.sprinting = false;
        if (c.fx.mask > 0.6) this.gifted(c, 'masked');
      }
    } else if (gift === GIFT.bubbles && this.tick >= c.fx.giftAt && c.energy > c.cap * 0.15 && (aimed || gap < t.radius)) this.burst(c, idx);
    else if (gift === GIFT.ink && this.tick >= c.fx.giftAt && c.energy > c.cap * 0.15 && (aimed || gap < t.radius)) this.squirt(c, idx, t);
    else if (gift === GIFT.shell && this.tick >= c.fx.giftAt && c.fx.shell === 0 && (aimed || gap < t.radius * 1.5)) {
      c.fx.shell = SHELL_TIME;
      c.fx.giftAt = this.tick + SHELL_TIME + SHELL_REST;
    } else if (gift === GIFT.leap && aimed && t.hunt.phase === HUNT.lunge && this.tick >= c.fx.giftAt && c.energy > c.cap * 0.15) this.leap(c, t);
    else if (gift === GIFT.jet && aimed && this.tick >= c.fx.giftAt && c.energy > c.cap * 0.15) this.jet(c, t);
  }

  // A curtain of bubbles in the hunters' faces: they shy away, and it is gone.
  burst(c, idx) {
    c.fx.giftAt = this.tick + BURST_REST;
    c.energy -= BURST_COST * c.cap;
    const R = c.radius * 5 + 26, cs = this.creatures;
    let n = 0;
    this.creatureGrid.query(c.x, c.y, R, (j) => {
      const o = cs[j];
      if (j === idx || !o.alive || o.heldBy || o.species === c.species || o.genome.diet <= 0.3) return;
      const dx = o.x - c.x, dy = o.y - c.y;
      if (dx * dx + dy * dy > R * R || (o.hunt && (o.hunt.phase === HUNT.hold || o.hunt.phase === HUNT.tug)) || this.rng() > BURST_SURE) return;
      o.hunt = null;
      o.fx.spook = SPOOK;
      o.fx.spookX = c.x;
      o.fx.spookY = c.y;
      o.strikeCool = Math.max(o.strikeCool, SPOOK);
      n++;
    });
    const t = c.seeThreat, d = Math.hypot(t.x - c.x, t.y - c.y) || 1;
    if (!this.opts.freeResponses) {
      c.vx -= ((t.x - c.x) / d) * c.maxSpeed;
      c.vy -= ((t.y - c.y) / d) * c.maxSpeed;
    }
    this.noteStrike('bubbles', c, c);
    if (n) this.gifted(c, 'bursts');
  }

  // A cloud of ink where it was: those who hunt it lose it.
  squirt(c, idx, t) {
    c.fx.giftAt = this.tick + INK_REST;
    c.fx.ink = INK_TIME;
    c.energy -= INK_COST * c.cap;
    this.creatureGrid.query(c.x, c.y, 70, (j) => {
      const o = this.creatures[j], h = o.hunt;
      if (!h || h.o !== c || h.phase === HUNT.hold || h.phase === HUNT.tug) return;
      o.hunt = null;
      o.strikeCool = Math.max(o.strikeCool, 60);
    });
    this.noteStrike('ink', c, c);
    this.gifted(c, 'inks');
    const d = Math.hypot(c.x - t.x, c.y - t.y) || 1;
    c.vx += (this.opts.freeResponses ? c.hx : (c.x - t.x) / d) * c.maxSpeed * 2;
    c.vy += (this.opts.freeResponses ? c.hy : (c.y - t.y) / d) * c.maxSpeed * 2;
  }

  // Out of the water and over the hunter's head: nothing reaches it there.
  leap(c, t) {
    c.fx.giftAt = this.tick + LEAP_REST;
    c.fx.air = AIR;
    c.energy -= LEAP_COST * c.cap;
    if (!this.opts.freeResponses) c.angle = Math.atan2(c.y - t.y, c.x - t.x) + (this.rng() - 0.5) * 1.2;
    this.noteStrike('leap', c, c);
    this.gifted(c, 'leaps');
  }

  // Whatever brushes its tentacles is paralysed.
  veil(c, idx) {
    if (this.tick < c.fx.giftAt || (this.tick + c.id) % 3 || c.energy < c.cap * 0.1) return;
    const R = c.radius * STING_R;
    let hit = null;
    this.creatureGrid.query(c.x, c.y, R + 14, (j) => {
      const o = this.creatures[j];
      if (hit || j === idx || !o.alive || o.heldBy || o.fx.stun > 0 || o.fx.air > 0 || o.fx.shell > 0 || o.species === c.species || o.genome.gift === GIFT.sting) return;
      // (the tentacles trail behind it)
      const dx = o.x - c.x + c.hx * c.radius, dy = o.y - c.y + c.hy * c.radius;
      if (Math.hypot(dx, dy) - o.radius > R * 0.7 || (o.hunt && o.hunt.phase >= HUNT.hold)) return;
      hit = o;
    });
    if (hit) this.stung(c, hit);
  }

  stung(c, hit) {
    c.fx.giftAt = this.tick + STING_REST;
    c.energy -= STING_COST * c.cap;
    hit.hunt = null;
    hit.fx.stun = Math.round(STING * Math.min(1.5, c.size / hit.size));
    hit.strikeCool = Math.max(hit.strikeCool, hit.fx.stun + 120); // (and it thinks twice)
    hit.pain += hit.cap * 0.08;
    this.noteStrike('sting', c, hit);
    this.gifted(c, 'stings');
  }

  // Faster than the eye: the blow stuns, and breaks any armour.
  punch(c, o) {
    c.fx.giftAt = this.tick + PUNCH_REST;
    c.energy -= PUNCH_COST * c.cap;
    o.fx.stun = PUNCH_STUN;
    o.fx.crack = CRACK;
    if (o.hunt && o.hunt.phase < HUNT.hold) o.hunt = null;
    this.noteStrike('punch', c, o);
    this.gifted(c, 'punches');
  }

  // A mouthful of slime: it lets go and cannot bite until its jaws are clean.
  slimed(c, o) {
    o.fx.giftAt = this.tick + SLIME_REST;
    o.energy -= SLIME_COST * o.cap;
    c.hunt = null;
    c.strikeCool = SLIME_CLOG;
    c.vx *= 0.3;
    c.vy *= 0.3;
    c.pain += c.cap * 0.05;
    this.noteStrike('slime', c, o);
    this.gifted(o, 'slimes');
  }

  // Away like a squid, to the side of the coming lunge.
  jet(c, t) {
    c.fx.giftAt = this.tick + JET_REST;
    c.energy -= JET_COST * c.cap;
    const d = Math.hypot(c.x - t.x, c.y - t.y) || 1, ux = (c.x - t.x) / d, uy = (c.y - t.y) / d, side = this.rng() < 0.5 ? -0.7 : 0.7;
    const a = this.opts.freeResponses ? c.angle : Math.atan2(uy + ux * side, ux - uy * side);
    c.angle = a;
    c.vx = Math.cos(a) * c.maxSpeed * JET;
    c.vy = Math.sin(a) * c.maxSpeed * JET;
    this.noteStrike('jet', c, c);
    this.gifted(c, 'jets');
  }

  // Its tail comes off in the hunter's teeth, a mouthful for a life.
  shedTail(c, o) {
    o.fx.giftAt = this.tick + TAIL_REST;
    const lost = Math.max(0, o.energy) * TAIL_SHARE;
    o.energy -= lost;
    o.marks = Math.min(1, o.marks + 0.3);
    this.swallow(c, lost * 0.7);
    this.fields.add('D', o.x, o.y, lost * 0.3);
    c.hunt = null;
    c.strikeCool = CHEW + 60;
    o.vx = c.hx * o.maxSpeed * 1.6 - c.hy * o.maxSpeed;
    o.vy = c.hy * o.maxSpeed * 1.6 + c.hx * o.maxSpeed;
    this.noteStrike('tail', c, o);
    this.gifted(o, 'tails');
  }

  // Its throat opens and the water rushes in, with whatever swims there.
  suck(c) {
    const h = c.hunt, o = h && h.o;
    if (!h || h.phase !== HUNT.lunge || !o.alive || o.heldBy) return;
    const mx = c.x + c.hx * c.radius, my = c.y + c.hy * c.radius, dx = mx - o.x, dy = my - o.y, d = Math.hypot(dx, dy) || 1;
    if (d > c.radius * SUCK_R) return;
    const pull = Math.min(d, SUCK * Math.min(2, c.size / o.size));
    const nx = this.clampX(o.x + (dx / d) * pull), ny = this.clampY(o.y + (dy / d) * pull);
    if (this.terrain.sdfAt(nx, ny) > o.radius) (o.x = nx), (o.y = ny);
    if (h.t === 1) {
      c.energy -= 0.008 * c.cap;
      this.noteStrike('suck', c, o);
      this.gifted(c, 'sucks');
    }
  }

  // A hunter with a shock numbs what it is about to strike, and all near it.
  zap(c, idx) {
    const h = c.hunt;
    if (!h || h.phase !== HUNT.coil || h.t < h.wait - 2 || this.tick < c.fx.giftAt || c.energy < c.cap * 0.15) return;
    c.fx.giftAt = this.tick + SHOCK_REST;
    c.energy -= SHOCK_COST * c.cap;
    const R = c.radius * ZAP_R, cs = this.creatures;
    this.creatureGrid.query(c.x, c.y, R + 14, (j) => {
      const o = cs[j];
      if (j === idx || !o.alive || o.heldBy || o.species === c.species || o.genome.gift === GIFT.shock || Math.hypot(o.x - c.x, o.y - c.y) - o.radius > R) return;
      if (o.hunt) {
        if (o.hunt.phase === HUNT.hold || o.hunt.phase === HUNT.tug) return;
        o.hunt = null;
      }
      o.fx.stun = Math.max(o.fx.stun, ZAP_STUN);
      o.strikeCool = Math.max(o.strikeCool, ZAP_STUN);
    });
    this.noteStrike('shock', c, c);
    this.gifted(c, 'zaps');
  }

  // A hunter that spits: venom from a distance leaves its prey slow and weak.
  spit(c) {
    const o = c.seePrey;
    if (!o || !o.alive || o.heldBy || o.fx.venom > 0 || !c.bite || c.hunt || this.tick < c.fx.giftAt || c.gDiet <= 0.3 || c.energy >= c.cap * this.opts.satiety || c.energy < c.cap * 0.1 || c.gut >= c.cap * GUT_FULL) return;
    const dx = o.x - c.x, dy = o.y - c.y, d = Math.hypot(dx, dy) || 1;
    if (d > SPIT_R + c.radius || d < c.radius * 2 || dx * c.hx + dy * c.hy < d * 0.8) return;
    c.fx.giftAt = this.tick + SPIT_REST;
    c.energy -= SPIT_COST * c.cap;
    const hit = this.rng() < SPIT_HIT;
    if (hit) {
      o.fx.venom = VENOM_TIME;
      o.pain += o.cap * 0.05;
    }
    this.noteStrike(hit ? 'venom' : 'spat', c, o);
    if (hit) this.gifted(c, 'spits');
  }

  // Whoever bites it lets go at once and hangs there stunned.
  shocked(c, o) {
    o.fx.giftAt = this.tick + SHOCK_REST;
    o.energy -= SHOCK_COST * o.cap;
    c.hunt = null;
    c.fx.stun = STUN;
    c.strikeCool = STUN + BITE_COOLDOWN;
    c.vx *= 0.2;
    c.vy *= 0.2;
    c.pain += c.cap * 0.1;
    this.noteStrike('shock', o, o);
    this.gifted(o, 'shocks');
  }

  // counts the uses, and tells of the first by a species that has caught on
  gifted(c, what) {
    this.stats[what] = (this.stats[what] || 0) + 1;
    const g = c.genome.gift, sp = this.species.get(c.species), flag = 'gift' + g;
    if (this.flags[flag] || !sp || sp.count < 5) return;
    this.flags[flag] = true;
    const does = ['', 'startle their hunters with a burst of bubbles', 'take on the colours of the sea floor and vanish', sp.diet > 0.5 ? 'numb their prey with a shock before they strike' : 'stun whoever bites them', 'draw small prey to a light of their own', 'spit venom at prey from a distance', 'shoot away on a jet of water', 'leave their tails in the jaws of their hunters', 'suck their prey out of the water', 'find hidden prey by its echo', 'vanish behind a cloud of ink', 'paralyse whatever brushes their tentacles', 'punch hard enough to crack armour', 'choke the jaws of their hunters with slime', 'withdraw into their shells', 'run their prey down with a spear', 'leap out of the water'][g];
    this.mark('milestone', sp.hue, GIFTS[g]);
    this.log(`✦ <b>A gift:</b> <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> ${does}.`, 'milestone', { hue: sp.hue, sp: sp.id });
  }

  // Its body obeys the strike, not the brain: braking and bending while it
  // coils, all but straight ahead in the lunge, slow with prey in its jaws.
  steerHunt(c) {
    const h = c.hunt, o = h.o;
    c.sprinting = false;
    if (h.phase === HUNT.hold) {
      c.thrust *= 0.4;
      c.turn *= 0.4;
      // thrashing prey drags its hunter about, a big one more
      if (h.stage === HOLD.lock && h.thrash) c.turn += h.side * 0.022 * (o.size / c.size);
      return;
    }
    if (h.phase === HUNT.tug) {
      c.thrust = 0;
      c.vx *= 0.6;
      c.vy *= 0.6;
      let to = Math.atan2(o.y - c.y, o.x - c.x) - c.angle;
      to -= TAU * Math.round(to / TAU);
      c.turn = clamp(to * 0.3, -0.12, 0.12);
      return;
    }
    const lead = h.phase === HUNT.coil ? h.wait - h.t + 3 : 2;
    const dx = o.x + o.vx * lead - c.x, dy = o.y + o.vy * lead - c.y;
    let turn = Math.atan2(dy, dx) - c.angle;
    turn -= TAU * Math.round(turn / TAU);
    if (h.phase === HUNT.coil) {
      c.thrust = 0.05;
      c.vx *= 0.82;
      c.vy *= 0.82;
      const most = 0.2 * (this.opts.agility !== false ? c.agility : 1);
      c.turn = clamp(turn * 0.45, -most, most);
    } else {
      c.thrust = 1;
      c.turn = clamp(turn, -LUNGE_TURN, LUNGE_TURN);
    }
  }

  // How far the hunter's jaws are from the prey's body (0 or less: they have it).
  jawGap(c, o) {
    let best = Infinity;
    const hx = Math.cos(c.angle), hy = Math.sin(c.angle), ox = Math.cos(o.angle), oy = Math.sin(o.angle);
    for (let k = -2; k <= 2; k++) {
      const s = k * 0.65 * o.radius;
      const dx = o.x + ox * s - c.x, dy = o.y + oy * s - c.y;
      const along = clamp(dx * hx + dy * hy, c.radius * 0.5, c.radius * MOUTH);
      const ex = dx - hx * along, ey = dy - hy * along, d = Math.sqrt(ex * ex + ey * ey);
      if (d < best) {
        best = d;
        this.bitAt = k / 2; // -1 at the tail, 1 at the head
      }
    }
    return best - o.radius * 0.5 - c.radius * 0.35 - 1;
  }

  advanceHunt(c) {
    const h = c.hunt, o = h.o;
    if (h.phase === HUNT.hold) return this.advanceMeal(c);
    if (h.phase === HUNT.tug) return; // (the one who caught it first settles it)
    if (!o.alive || (o.heldBy && !this.canGrab(c, o))) {
      c.hunt = null;
      c.strikeCool = BITE_COOLDOWN;
      return;
    }
    h.t++;
    if (h.phase === HUNT.coil) {
      if (h.t < h.wait) return;
      const far = Math.hypot(o.x - c.x, o.y - c.y) - c.radius - o.radius;
      if (far > c.radius * STRIKE_REACH * 1.6 * (c.genome.gift === GIFT.spear ? SPEAR : 1)) {
        // it got away before the lunge
        c.hunt = null;
        c.strikeCool = BITE_COOLDOWN;
        return;
      }
      h.phase = HUNT.lunge;
      h.t = 0;
      if (c.genome.gift === GIFT.spear) {
        c.energy -= SPEAR_COST * c.cap;
        this.gifted(c, 'spears');
      }
      return;
    }
    c.stamina = Math.max(0, c.stamina - SPRINT_DRAIN * 2);
    const gap = this.jawGap(c, o);
    if (gap <= 0) return o.fx.air > 0 ? this.missed(c, o, false) : this.contact(c, o);
    h.near = Math.min(h.near, gap);
    if (h.t >= LUNGE_TICKS || (h.t > 2 && (o.x - c.x) * c.hx + (o.y - c.y) * c.hy < 0)) this.missed(c, o, h.near < c.radius * 0.6);
  }

  // the jaws snap shut on nothing; a near miss still tears the prey
  missed(c, o, torn) {
    c.hunt = null;
    if (o.sprinting) this.outran(c, o);
    if (torn) this.wound(c, o);
    else {
      c.strikeCool = MISS_COOLDOWN;
      o.pain += o.cap * 0.05; // a narrow escape hurts, so the prey can learn from it
      this.stats.misses = (this.stats.misses || 0) + 1;
      if (this.opts.alarm !== false) this.addScent(o);
    }
    this.noteStrike(torn ? 'graze' : 'miss', c, o);
  }

  contact(c, o) {
    const h = c.hunt, big = o.look * 1.05 > c.size;
    if (o.genome.gift === GIFT.shock && this.tick >= o.fx.giftAt && o.energy > o.cap * 0.15 && !o.heldBy) return this.shocked(c, o);
    if (o.genome.gift === GIFT.tail && !big && !o.heldBy && this.tick >= o.fx.giftAt) return this.shedTail(c, o);
    if (o.fx.shell > 0) {
      // teeth slide off the shell
      this.gifted(o, 'shells');
      return this.missed(c, o, false);
    }
    if (o.genome.gift === GIFT.sting && this.tick >= o.fx.giftAt && o.energy > o.cap * 0.1 && !o.heldBy) return this.stung(o, c);
    if (o.genome.gift === GIFT.slime && this.tick >= o.fx.giftAt && o.energy > o.cap * 0.15 && !o.heldBy) return this.slimed(c, o);
    if (c.genome.gift === GIFT.punch && this.tick >= c.fx.giftAt && c.energy > c.cap * 0.12) this.punch(c, o);
    // Older oceans roll for crowd confusion here. Hunters using visual
    // overlap have already spent the extra time aiming.
    if (!this.opts.visualLock && this.opts.coop && this.opts.confusion !== false && o.kinClose > 0 && this.rng() * (1 + CONFUSION * o.kinClose) > 1) return this.missed(c, o, false);
    // plates turn teeth away, and a thicket gets in the way
    if (this.opts.escape !== false && this.rng() > (this.opts.strikeSure ?? 0.9) * (1 - ARMOUR_DODGE * this.armourOf(o)) * (o.cover === 2 ? BUSH_STRIKE : 1)) return this.missed(c, o, true);
    if (big) {
      if (o.puffed && o.size * 1.05 <= c.size) this.puffSaved(c, o);
      c.hunt = null;
      this.noteStrike('bite', c, o);
      this.biteBig(c, o, c.genome.diet);
      c.strikeCool = BITE_REST;
      // it rebounds off the bigger body
      c.vx = -c.hx * c.maxSpeed * 0.7;
      c.vy = -c.hy * c.maxSpeed * 0.7;
      return;
    }
    if (o.heldBy) return this.grab(c, o);
    if (o.hunt) this.endHunt(o);
    if (o.carrying >= 0) this.dropPebble(o);
    const q = o.size / c.size, room = clamp((q - GULP) / (0.95 - GULP), 0, 1);
    h.phase = HUNT.hold;
    h.t = 0;
    h.stage = q < GULP ? HOLD.swallow : HOLD.lock;
    h.lock = q < GULP ? 0 : Math.round(LOCK + LOCK_BIG * room);
    h.room = room;
    h.at = this.bitAt; // the teeth close where they hit
    h.rel = o.angle - c.angle;
    h.rel -= TAU * Math.round(h.rel / TAU);
    h.grip = 0.6 + 0.4 * this.rng(); // a good bite or a poor one
    h.thrash = 0;
    h.bout = 6 + Math.round(this.rng() * 8); // (stunned for a moment)
    h.side = this.rng() < 0.5 ? -1 : 1;
    h.rate = 1 / (q < GULP ? 7 : 14 + 26 * room);
    h.share = 0;
    o.heldBy = c;
    c.vx *= 0.35;
    c.vy *= 0.35;
    this.noteStrike(q < GULP ? 'gulp' : 'seize', c, o);
    this.carry(c, o);
  }

  // Prey in the jaws. Locked in the teeth it struggles in bouts, each working the
  // grip a little looser, while the hunter bites down again in the pauses. Either
  // the grip gives, or the prey tires and hangs limp; then it is turned head first
  // and goes down.
  advanceMeal(c) {
    const h = c.hunt, o = h.o;
    h.t++;
    if (h.stage === HOLD.lock) {
      if (--h.bout <= 0) {
        const fit = clamp(o.stamina, 0, 1);
        if (h.thrash > 0) {
          h.thrash = 0;
          h.bout = 10 + Math.round(this.rng() * 16 + 14 * (1 - fit));
        } else {
          // how hard: some bouts are feeble, a few are desperate
          h.thrash = (0.25 + 0.75 * this.rng() ** 1.5) * (0.35 + 0.65 * fit);
          h.bout = 14 + Math.round(this.rng() * 18);
          h.side = -h.side;
          this.noteStrike('thrash', c, o);
        }
      }
      c.stamina = Math.max(0, c.stamina - 1 / 700);
      if (h.thrash > 0) {
        o.stamina = Math.max(0, o.stamina - TIRE);
        const fed = 0.55 + 0.45 * clamp(o.energy / (o.cap * 0.6), 0, 1);
        const pull = THRASH * h.thrash * (0.4 + 0.6 * h.room) * fed * (1 + 0.4 * this.armourOf(o));
        if (this.opts.escape !== false) {
          h.grip -= pull * (o.rival ? 1.3 : 1);
          if (o.rival) o.rival.hunt.grip -= pull * 1.3;
        }
      } else h.grip = Math.min(1, h.grip + REGRIP);
      if (o.rival && this.tug(c, o)) return;
      if (h.grip <= 0) {
        if (o.rival) this.handOver(c, o);
        else this.breakFree(c, o);
        return;
      }
      if (h.t >= h.lock && !o.rival) {
        h.stage = HOLD.turn;
        h.t = 0;
        h.thrash = 0;
      }
    } else if (h.stage === HOLD.turn) {
      if (h.t >= TURN) h.stage = HOLD.swallow;
    } else {
      if (h.share === 0) h.gain = this.mealOf(c, o, o.species === c.species);
      const part = Math.min(h.rate, 1 - h.share);
      h.share += part;
      this.swallow(c, h.gain * part);
      if (h.share > 1 - 1e-9) {
        c.hunt = null;
        o.heldBy = null;
        c.strikeCool = BITE_COOLDOWN;
        this.fields.add('D', o.x, o.y, (this.nutrition(o) - h.gain) * 0.5); // the scraps
        this.poisoned(c, o);
        if (h.lurked) this.ambushed(c, o);
        if (o.covered) this.stats.killsInCover = (this.stats.killsInCover || 0) + 1;
        c.kills++;
        this.stats.kills++;
        this.die(o, 'eaten', c);
        return;
      }
    }
    this.carry(c, o);
  }

  // it tears loose, wounded, and darts off to the side
  breakFree(c, o) {
    if (o.rival) this.letGo(o.rival);
    this.endHunt(c);
    this.wound(c, o);
    o.vx = -c.hy * o.maxSpeed * 1.4 + c.hx * o.maxSpeed;
    o.vy = c.hx * o.maxSpeed * 1.4 + c.hy * o.maxSpeed;
    this.stats.brokeFree = (this.stats.brokeFree || 0) + 1;
    this.noteStrike('free', c, o);
  }

  // ---- two hunters, one prey
  // May c take hold of prey already in another's teeth? Only while it still hangs there.
  canGrab(c, o) {
    const by = o.heldBy, h = by && by.hunt;
    return !!h && by !== c && !o.rival && h.stage === HOLD.lock && h.t < h.lock - 15 && this.opts.rivals !== false && o.look * 1.05 <= c.size;
  }
  grab(c, o) {
    const h = c.hunt, first = o.heldBy.hunt;
    h.phase = HUNT.tug;
    h.t = 0;
    h.grip = 0.6 + 0.4 * this.rng();
    h.at = Math.abs(this.bitAt - first.at) < 0.8 ? (first.at > 0 ? -1 : 1) : this.bitAt; // (its other end)
    first.tug = TUG + Math.round(this.rng() * TUG_MORE);
    o.rival = c;
    c.vx *= 0.3;
    c.vy *= 0.3;
    this.stats.tugs = (this.stats.tugs || 0) + 1;
    this.noteStrike('seize', c, o);
  }
  // Both pull. Returns true when the prey is no longer c's.
  tug(c, o) {
    const r = o.rival, h = c.hunt;
    if (r.hunt.grip <= 0) {
      this.letGo(r); // it lost its hold
      return false;
    }
    if (--h.tug > 0) return false;
    const might = (x) => x.size * (0.6 + 0.4 * x.stamina) * (0.6 + 0.4 * x.hunt.grip);
    const a = might(c), b = might(r), edge = (a - b) / (a + b) + (this.rng() - 0.5) * 0.4;
    if (Math.abs(edge) < TORN) {
      // torn: neither has it whole, and both can feed on what is left
      this.stats.torn = (this.stats.torn || 0) + 1;
      this.stats.kills++;
      c.kills++;
      this.noteStrike('bite', c, o);
      this.die(o, 'mobbed', c);
      c.strikeCool = r.strikeCool = BITE_COOLDOWN;
      return true;
    }
    if (edge > 0) {
      this.letGo(r);
      return false;
    }
    this.handOver(c, o);
    return true;
  }
  // the rival has it now
  handOver(c, o) {
    const r = o.rival, h = c.hunt, g = r.hunt;
    c.hunt = null;
    c.strikeCool = BEATEN;
    o.rival = null;
    o.heldBy = r;
    const room = clamp((o.size / r.size - GULP) / (0.95 - GULP), 0, 1);
    let rel = o.angle - r.angle;
    rel -= TAU * Math.round(rel / TAU);
    Object.assign(g, { phase: HUNT.hold, stage: HOLD.lock, t: Math.min(h.t, Math.round(LOCK * 0.6)), lock: Math.round(LOCK + LOCK_BIG * room), room, rel, thrash: 0, bout: 10, side: h.side, rate: 1 / (14 + 26 * room), share: 0, gain: 0 });
    g.grip = Math.max(0.35, g.grip);
    this.stats.stolen = (this.stats.stolen || 0) + 1;
  }
  letGo(r) {
    const o = r.hunt && r.hunt.o;
    if (o && o.rival === r) o.rival = null;
    r.hunt = null;
    r.strikeCool = BEATEN;
  }

  // Held prey hangs from the teeth by where they bit it: out by the tail, across
  // by the flank, nose in by the head. Limp, it is turned head first.
  carry(c, o) {
    const h = c.hunt, near = (a, b) => a - b - TAU * Math.round((a - b) / TAU);
    if (h.stage === HOLD.lock) {
      const hang = h.at < -0.6 ? 0 : h.at > 0.6 ? Math.PI : h.rel < 0 ? -Math.PI / 2 : Math.PI / 2;
      h.rel += near(hang, h.rel) * 0.09;
    } else {
      const k = h.lock === 0 ? 0.3 : h.stage === HOLD.swallow ? 0.25 : h.t % JERK < 4 ? 0.2 : 0;
      h.rel += near(Math.PI, h.rel) * k;
      h.at += (1 - h.at) * k;
    }
    o.angle = c.angle + h.rel;
    o.angle -= TAU * Math.round(o.angle / TAU);
    o.hx = Math.cos(o.angle);
    o.hy = Math.sin(o.angle);
    o.vx = c.vx;
    o.vy = c.vy;
    o.phase += 0.7;
    o.thrust = h.stage === HOLD.lock ? h.thrash : 0;
    const hx = Math.cos(c.angle), hy = Math.sin(c.angle), out = c.radius * MOUTH - o.radius * 3 * h.share, along = h.at * o.radius * 1.5;
    const x = this.clampX(c.x + hx * out - o.hx * along), y = this.clampY(c.y + hy * out - o.hy * along);
    if (this.terrain.sdfAt(x, y) > 1) {
      o.x = x;
      o.y = y;
    } else {
      o.x = c.x;
      o.y = c.y;
    }
    const r = o.rival;
    if (r) {
      // the rival's jaws stay at its end
      const e = r.hunt.at * o.radius * 1.5, tx = o.x + o.hx * e - Math.cos(r.angle) * r.radius * MOUTH, ty = o.y + o.hy * e - Math.sin(r.angle) * r.radius * MOUTH;
      const nx = this.clampX(r.x + (tx - r.x) * 0.3), ny = this.clampY(r.y + (ty - r.y) * 0.3);
      if (this.terrain.sdfAt(nx, ny) > r.radius) {
        r.x = nx;
        r.y = ny;
      }
    }
  }

  // A strike or meal is cut short. Prey already on its way down does not survive it.
  endHunt(c) {
    const h = c.hunt;
    if (h && h.phase === HUNT.tug) return this.letGo(c);
    if (h && h.phase === HUNT.hold && h.o.rival && h.o.alive) return this.handOver(c, h.o);
    c.hunt = null;
    if (!h || h.phase !== HUNT.hold) return;
    const o = h.o;
    o.heldBy = null;
    c.strikeCool = MISS_COOLDOWN;
    if (h.share > 0.3 && o.alive && c.alive) {
      this.stats.kills++;
      c.kills++;
      o.eatenShare = h.share;
      this.die(o, 'mobbed', c);
    }
  }

  // a blow in the middle of a meal can make a hunter drop its prey
  jolt(o, blow) {
    if (o.hunt && o.hunt.phase === HUNT.hold && blow > o.cap * DROP_BITE) {
      const prey = o.hunt.o;
      this.endHunt(o);
      this.stats.dropped = (this.stats.dropped || 0) + 1;
      if (!prey.heldBy) this.noteStrike('free', o, prey); // (or a rival has it now)
    }
  }

  noteStrike(kind, c, o) {
    this.strikes.push({ kind, x: o.x, y: o.y, tick: this.tick, by: c.id, of: o.id, r: o.radius, sp: o.species, a: c.angle });
    if (this.strikes.length > 80) this.strikes.shift();
  }

  puffSaved(c, o) {
    this.stats.puffSaves = (this.stats.puffSaves || 0) + 1;
    if (!this.flags.firstPuff) {
      this.flags.firstPuff = true;
      const sp = this.species.get(o.species), hunter = this.species.get(c.species);
      this.mark('milestone', sp.hue, 'puffing up');
      this.log(`🐡 <b>A milestone:</b> a puffed-up <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> is too big for a <i style="color:hsl(${hunter.hue},60%,65%)">${hunter.name}</i> to swallow.`, 'milestone', { hue: sp.hue, sp: sp.id });
    }
  }

  // Feeding. Its mouth takes in what is in the water around it: plankton as it
  // swims through it, algae and detritus off the floor (best when it is not
  // rushing). Meat and krill are swallowed whole on touch.
  eat(c, k = this.fields.index(c.x, c.y), v = Math.sqrt(c.vx * c.vx + c.vy * c.vy)) {
    const F = this.fields;
    c.foodRate = 0;
    if (c.hunt) return; // (its jaws are busy)
    if (c.energy < c.cap && F.water[k]) {
      const slow = 1 - 0.5 * Math.min(1, v / c.maxSpeed);
      const p = F.P[k], a = F.A[k], d = F.D[k];
      let ip = c.kP * v * p / (1 + p / FULL_P), ia = (c.kA * slow * a) / (a + HALF_A), id = (c.kD * slow * d) / (d + HALF_D);
      if (this.opts.refuge) {
        ip *= (1.3 * p) / (p + SCARCE_P);
        ia *= (1.3 * a) / (a + SCARCE_A);
        id *= (1.3 * d) / (d + SCARCE_D);
      }
      if (ip > p * 0.3) ip = p * 0.3;
      if (ia > a * 0.3) ia = a * 0.3;
      if (id > d * 0.3) id = d * 0.3;
      const all = ip + ia + id;
      if (all > 0) {
        const got = all * ASSIMILATE;
        F.P[k] = p - ip;
        F.A[k] = a - ia;
        F.D[k] = d - id + all - got;
        F.lost += got;
        c.gain += got;
        c.energy = Math.min(c.cap, c.energy + got);
        c.eaten += all;
        c.foodKind = ip >= ia ? (ip >= id ? 1 : 3) : ia >= id ? 2 : 3;
        c.foodRate = all / (all + 0.012 * c.size);
        if (this.opts.redTides && ip > 0 && c.kP > 0) this.redTide(c, ip);
      }
    }
    if (!this.food.length) return;
    const reach = c.radius + 2, fg = this.foodGrid, food = this.food;
    const x0 = Math.max(0, Math.floor((c.x - reach - 2) / CELL)), x1 = Math.min(fg.cols - 1, Math.floor((c.x + reach + 2) / CELL));
    const y0 = Math.max(0, Math.floor((c.y - reach - 2) / CELL)), y1 = Math.min(fg.rows - 1, Math.floor((c.y + reach + 2) / CELL));
    for (let gy = y0; gy <= y1; gy++) {
      for (let q = fg.start[gy * fg.cols + x0], e = fg.start[gy * fg.cols + x1 + 1]; q < e; q++) {
        const f = food[fg.items[q]];
        if (!f.alive) continue;
        const dx = f.x - c.x, dy = f.y - c.y;
        if (f.t === 4) {
          this.gnaw(c, f, dx * dx + dy * dy);
          continue;
        }
        if (dx * dx + dy * dy >= reach * reach) continue;
        c.snapAt = this.tick;
        c.snapKind = f.t === 3 ? 1 : 2;
        f.alive = false;
        c.eaten += f.e;
        // meat is worth far more to a meat-eater than to a grazer; krill, small prey, to
        // hunters and filter feeders with a mouth big enough to handle it
        const diet = c.genome.diet;
        const got = f.t === 3 ? f.e * clamp((c.size - 2.5) / 3, 0.15, 1) * Math.max(0.3, c.krill) : f.e * (0.25 + 1.5 * Math.pow(diet, this.opts.meatExp ?? 1));
        this.swallow(c, got);
        F.add('D', c.x, c.y, Math.max(0, f.e - got));
      }
    }
  }

  // A whole body is eaten bite by bite, by all who gather round it and like meat.
  gnaw(c, f, d2) {
    if (!c.wantsMeat || c.gut > c.cap * 0.6) return;
    const r = c.radius * 1.3 + f.size + 1;
    if (d2 >= r * r) return;
    // it stays with its mouth at the body, not on top of it
    c.vx *= 0.75;
    c.vy *= 0.75;
    if (d2 < c.radius * c.radius * 1.7) {
      c.vx -= c.hx * c.maxSpeed * 0.12;
      c.vy -= c.hy * c.maxSpeed * 0.12;
    }
    if (c.strikeCool > 0) return;
    const bite = Math.min(f.e, MOUTHFUL * Math.pow(c.size / 3.4, 1.5));
    f.e -= bite;
    if (f.e < 0.5) f.alive = false;
    c.eaten += bite;
    c.strikeCool = CHEW;
    c.snapAt = this.tick;
    c.snapKind = 3;
    const got = bite * (0.25 + 1.5 * Math.pow(c.genome.diet, this.opts.meatExp ?? 1));
    this.swallow(c, got);
    this.fields.add('D', f.x, f.y, Math.max(0, bite - got));
  }

  // Meat goes into the gut, and from there into the body over time.
  swallow(c, e) {
    c.gain += e;
    if (this.opts.gut) c.gut = Math.min(c.cap * GUT_ROOM, c.gut + e);
    else c.energy = Math.min(c.cap, c.energy + e);
  }

  // plankton in a spoiled bloom is toxic, and looks like any other
  redTide(c, taken) {
    for (const b of this.blooms) {
      if (!b.spoiled) continue;
      const dx = c.x - b.x, dy = c.y - b.y;
      if (dx * dx + dy * dy > b.r * b.r) continue;
      const hurt = taken * 1.2;
      c.energy -= hurt;
      c.pain += hurt;
      c.burden = Math.min(1, c.burden + 0.002);
      return;
    }
  }

  // Everything about a body that follows its size (measured again every 0.02 of growth).
  measure(c) {
    const g = c.genome, s = c.size;
    c.physSize = s;
    const ph = physiology(g, s, this.opts.kleiber !== false);
    c.radius = ph.radius;
    c.cap = ph.cap;
    c.maxSpeed = ph.maxSpeed;
    c.basal = ph.basal;
    c.agility = ph.agility;
    if (!c.puffed) c.look = s;
    // the young graze like grazers and take on their adult diet as they grow: born at
    // 65% of their size they eat plants as well as anyone, and grown they eat as
    // their genes say (tested: most young predators starved before they could hunt)
    c.gDiet = this.opts.youngGraze !== false && s < g.size * 0.98 ? g.diet * clamp((s / g.size - 0.65) / 0.33, 0, 1) : g.diet;
    const plant = c.gDiet >= 0.92 ? 0 : 1 - Math.pow(c.gDiet, this.opts.grazeExp);
    const at = (o) => Math.exp(-0.5 * ((g.mouth - o) / MOUTH_WIDTH) ** 2) * plant;
    const filter = at(MOUTHS[0]);
    // a filter feeder sweeps a strip as wide as its mouth; big ones gape wider
    c.kP = ((FILTER * 2 * (s + 2)) / (F_CELL * F_CELL)) * Math.pow(s / 3.4, this.opts.bigFilter) * filter;
    c.kA = SCRAPE * s * at(MOUTHS[1]);
    c.kD = SIFT * Math.pow(s, 1.25) * at(MOUTHS[2]);
    c.krill = Math.max(filter, g.diet);
    c.wantsMeat = g.diet > 0.25;
    c.wantsKrill = s > 3 && c.krill > 0.35;
  }

  // Growing up, and (for a well-fed adult) growing on: bigger bodies need more food.
  grow(c) {
    if (c.energy < c.cap * 0.5) return;
    const adult = c.genome.size;
    const k = this.opts.growCost ?? GROW_COST;
    if (c.size < adult - 1e-6) {
      // the young grow on their surplus
      const ds = Math.min(adult - c.size, GROW_RATE * adult);
      const cost = ((c.size + ds) ** 2 - c.size ** 2) * k;
      if (c.energy - cost < c.cap * 0.4) return;
      c.energy -= cost;
      c.size = adult - c.size - ds < 1e-6 ? adult : c.size + ds;
    } else {
      // the grown keep putting a share of what they eat into their bodies
      if (this.opts.keepGrowing === false) return;
      const max = adult * MAX_GROWTH;
      if (c.size >= max - 1e-6) return;
      const budget = Math.min((c.intake || 0) * (c.genome.grow ?? 0.04), c.energy - c.cap * 0.5);
      if (!(budget > 1e-4)) return;
      const next = Math.min(max, Math.sqrt(c.size * c.size + budget / k));
      c.energy -= (next * next - c.size * c.size) * k;
      c.size = next;
    }
    if (Math.abs(c.size - (c.physSize || 0)) < 0.02) return; // (the body is re-measured every 0.02 of growth)
    this.measure(c);
  }

  // A starving body feeds on itself: it shrinks, and the lost mass is burned.
  shrink(c) {
    const floor = c.genome.size * 0.6;
    if (c.size <= floor) return;
    const ds = Math.min(c.size - floor, GROW_RATE * c.size * 0.5);
    const got = (c.size * c.size - (c.size - ds) * (c.size - ds)) * (this.opts.growCost ?? GROW_COST) * 0.5;
    c.size -= ds;
    c.energy += got;
    this.measure(c);
  }

  // What a creature is worth to whoever eats it: its body and the energy it holds.
  nutrition(o) {
    return o.size * o.size * 4 + Math.max(0, o.energy) * 0.7;
  }

  // ---------------------------------------------------------------- pebbles
  newPebble(rng) {
    let x = 0, y = 0;
    for (let tries = 0; tries < 20; tries++) {
      // shells and stones on the shallow floor
      const p = this.terrain.waterSpot(rng, 0.02, 0.4, 10);
      x = p.x;
      y = p.y;
      if (!(this.leaves.length && this.insideLeaf(x, y, 6)) && !(this.rocks.length && this.insideRock(x, y, 6))) break;
    }
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: Math.round((4 + rng() * 2) * 10) / 10, held: 0 };
  }
  // a lookup grid of the pebbles lying loose (rebuilt when one is picked up or dropped)
  rebuildPebbles() {
    const cols = Math.ceil(this.W / PEBBLE_CELL), rows = Math.ceil(this.H / PEBBLE_CELL);
    const cells = new Map();
    this.pebbles.forEach((p, i) => {
      if (p.held) return;
      const key = (Math.floor(p.y / PEBBLE_CELL) % rows) * cols + (Math.floor(p.x / PEBBLE_CELL) % cols);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(i);
    });
    this.pebbleCells = cells;
    this.pebbleHoods = new Array(cols * rows);
    this.pebbleCols = cols;
    this.pebbleRows = rows;
    this.pebblesDirty = false;
  }
  // Cache the ordered 3x3 lists until the grid is rebuilt. Positions stay live.
  pebbleLists(x, y) {
    const cols = this.pebbleCols, rows = this.pebbleRows;
    if (!cols || !rows) return [];
    const cx = Math.floor(x / PEBBLE_CELL), cy = Math.floor(y / PEBBLE_CELL);
    const key = (((cy % rows) + rows) % rows) * cols + (((cx % cols) + cols) % cols);
    if (this.pebbleHoods[key]) return this.pebbleHoods[key];
    const out = this.pebbleHoods[key] = [];
    for (let oy = -1; oy <= 1; oy++) {
      const row = (((cy + oy) % rows) + rows) % rows;
      for (let ox = -1; ox <= 1; ox++) {
        const list = this.pebbleCells.get(row * cols + ((((cx + ox) % cols) + cols) % cols));
        if (list) out.push(list);
      }
    }
    return out;
  }
  collidePebbles(o, radius) {
    let hit = false;
    for (const list of this.pebbleLists(o.x, o.y)) for (const i of list) {
      const p = this.pebbles[i];
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const min = p.r + radius;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.01;
        o.x = this.clampX(p.x + (dx / d) * min);
        o.y = this.clampY(p.y + (dy / d) * min);
        hit = true;
      }
    }
    return hit;
  }
  dropPebble(c) {
    const p = this.pebbles[c.carrying];
    if (p) p.held = 0;
    c.carrying = -1;
    this.pebblesDirty = true;
  }

  // A bite on a creature bigger than the biter: a mouthful that grows with the
  // biter's size. Alone it barely hurts a giant; a swarm's bites add up, and
  // the carcass feeds them all. Nothing tells creatures to swarm: whether
  // biting giants pays is up to their evolved brains.
  biteBig(c, o, diet) {
    c.strikeCool = BITE_COOLDOWN;
    const dmg = Math.min(Math.max(0, o.energy), BITE_DAMAGE * c.size * c.size * (1 - ARMOUR_BLOCK * this.armourOf(o)) * (o.cover === 2 ? BUSH_STRIKE : 1));
    o.energy -= dmg;
    o.pain += dmg;
    o.marks = Math.min(1, o.marks + (1.5 * dmg) / o.cap);
    c.snapAt = this.tick;
    c.snapKind = 5;
    this.jolt(o, dmg);
    const got = dmg * Math.pow(diet, this.opts.meatExp ?? 1) * this.opts.meatGain;
    this.swallow(c, got);
    this.sting(c, o, dmg);
    this.stats.bites = (this.stats.bites || 0) + 1;
    if (this.opts.alarm !== false) this.addScent(o);
    if (o.energy <= 0 && o.alive) {
      c.kills++;
      this.stats.kills++;
      this.stats.mobKills = (this.stats.mobKills || 0) + 1;
      if (!this.flags.firstMob && o.size > c.size * 1.5) {
        this.flags.firstMob = true;
        const sp = this.species.get(c.species);
        const big = this.species.get(o.species);
        this.mark('milestone', sp.hue, 'first swarm kill');
        this.log(`🐟 <b>A milestone:</b> a swarm of <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> brings down a <i style="color:hsl(${big.hue},60%,65%)">${big.name}</i> ${(o.size / c.size).toFixed(1)} times their size.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
      this.die(o, 'mobbed', c); // the carcass becomes meat for the swarm
    }
  }

  // A strike that didn't land: the prey gets away wounded and in pain (so it
  // can learn), and leaves an alarm scent for its kin.
  wound(c, o) {
    c.strikeCool = MISS_COOLDOWN;
    const hurt = o.cap * WOUND * (1 - ARMOUR_BLOCK * this.armourOf(o));
    o.energy -= hurt;
    o.pain += hurt + o.cap * 0.05;
    o.marks = Math.min(1, o.marks + 0.35);
    this.sting(c, o, hurt);
    // the attacker still takes a bite of flesh
    if (this.opts.woundBite !== false) {
      const bite = hurt * Math.pow(c.genome.diet, this.opts.meatExp ?? 1) * this.opts.meatGain;
      c.energy = Math.min(c.cap, c.energy + bite);
      c.gain += bite;
    }
    this.stats.escapes = (this.stats.escapes || 0) + 1;
    if (this.opts.alarm !== false) this.addScent(o);
  }

  // Defences only work while the defences option is on (they always cost).
  poisonOf(o) {
    return this.opts.defences === false ? 0 : o.genome.poison ?? 0;
  }
  armourOf(o) {
    return this.opts.defences === false || o.fx.crack > 0 ? 0 : o.genome.armour ?? 0;
  }

  // Biting a poisonous creature stings: a dose in proportion to the mouthful.
  sting(c, o, mouthful) {
    const p = this.poisonOf(o);
    if (p < 0.01) return;
    const hurt = p * VENOM * mouthful * (1 - c.genome.tox);
    c.energy -= hurt;
    c.pain += hurt;
    if (hurt > 0.5) c.nausea = NAUSEA;
  }

  ambushed(c, o) {
    this.stats.ambushKills = (this.stats.ambushKills || 0) + 1;
    if (this.flags.firstAmbush) return;
    this.flags.firstAmbush = true;
    const sp = this.species.get(c.species), prey = this.species.get(o.species);
    this.mark('milestone', sp.hue, 'first ambush');
    this.log(`🐊 <b>A milestone:</b> a <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> lying in wait${c.covered ? ' in the kelp' : ''} ambushes a <i style="color:hsl(${prey.hue},60%,65%)">${prey.name}</i>, the first ambush.`, 'milestone', { hue: sp.hue, sp: sp.id });
  }

  outran(c, o) {
    this.stats.sprintEscapes = (this.stats.sprintEscapes || 0) + 1;
    if (this.flags.firstSprint) return;
    this.flags.firstSprint = true;
    const sp = this.species.get(o.species), hunter = this.species.get(c.species);
    this.mark('milestone', sp.hue, 'first sprint escape');
    this.log(`⚡ <b>A milestone:</b> a sprinting <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> outruns a <i style="color:hsl(${hunter.hue},60%,65%)">${hunter.name}</i>.`, 'milestone', { hue: sp.hue, sp: sp.id });
  }

  addScent(o) {
    this.scents.push({ x: o.x, y: o.y, sp: o.species, t: this.tick });
    if (this.scents.length > 200) this.scents.shift();
  }

  // the scents by cell (linked lists in typed arrays), so a creature only smells the ones around it
  gridScents() {
    const C = (this.scentCols = Math.ceil(this.W / SCENT_RANGE)), R = (this.scentRows = Math.ceil(this.H / SCENT_RANGE));
    const head = this.scentHead || (this.scentHead = new Int32Array(C * R));
    const next = this.scentNext || (this.scentNext = new Int32Array(256));
    head.fill(-1);
    for (let i = 0; i < this.scents.length; i++) {
      const sc = this.scents[i];
      const k = Math.min(R - 1, Math.floor(sc.y / SCENT_RANGE)) * C + Math.min(C - 1, Math.floor(sc.x / SCENT_RANGE));
      next[i] = head[k];
      head[k] = i;
    }
  }

  mark(kind, hue, text) {
    this.marks.push({ tick: this.tick, kind, hue, text });
    if (this.marks.length > 300) this.marks.shift();
  }

  // Kill-the-winner: a species that crowds the pool becomes a target for disease.
  maybeOutbreak() {
    const total = this.creatures.length;
    // give a young pool time to find its feet, and never kick a small one
    if (this.tick < 6000 || total < 100) return;
    let top = null;
    for (const sp of this.living) if (!top || sp.count > top.count) top = sp;
    if (!top || top.plagueActive || (this.opts.plagueCooldown && this.tick < (top.plagueCooldown || 0))) return;
    const share = top.count / total;
    if (share < this.opts.plagueShare || top.count < 40 || this.rng() > (share - this.opts.plagueShare + 0.1) * 1.5) return;
    const members = this.creatures.filter((c) => c.species === top.id && c.sick === 0 && c.immune <= 0);
    if (members.length < 10) return;
    // the strain is adapted to the species' commonest immune type
    const tally = new Map();
    for (const c of members) tally.set(c.genome.imm, (tally.get(c.genome.imm) || 0) + 1);
    let target = members[0].genome.imm;
    for (const [imm, n] of tally) if (n > tally.get(target)) target = imm;
    top.plagueImm = target;
    const seeds = Math.max(3, Math.round(members.length * 0.06));
    for (let i = 0; i < seeds; i++) members[Math.floor(this.rng() * members.length)].sick = PLAGUE_DURATION;
    top.plagueActive = true;
    top.plagueUntil = this.tick + this.opts.plagueWindow; // an outbreak runs its course, then stops spreading
    top.plagueDeaths = 0;
    top.plagues = (top.plagues || 0) + 1;
    this.mark('plague', top.hue, `plague: ${top.name}`);
    this.log(`🦠 A plague breaks out among <b style="color:hsl(${top.hue},75%,68%)">${top.name}</b>, which makes up ${Math.round(share * 100)}% of the sea.`, 'plague', { hue: top.hue, sp: top.id });
  }

  detectCrash() {
    const h = this.history;
    if (h.length < 8) return;
    const now = h[h.length - 1];
    let peak = 0;
    for (let i = Math.max(0, h.length - 60); i < h.length; i++) {
      if (now.tick - h[i].tick <= 2500 && h[i].pop > peak) peak = h[i].pop;
    }
    if (peak >= 120 && now.pop < peak * 0.5 && now.tick - (this.flags.lastCrash || -1e9) > 5000) {
      this.flags.lastCrash = now.tick;
      this.mark('crash', 0, `crash ${peak}→${now.pop}`);
      this.log(`📉 Population crash: the sea fell from ${peak} to ${now.pop} organisms.`, 'death');
    }
  }

  updateSpecies() {
    let gone = false;
    for (const sp of this.living) {
      sp._n = 0;
      sp._diet = 0;
      sp._size = 0;
      sp._sick = 0;
      sp._tOpt = 0;
      sp._tox = 0;
      sp._toxic = 0;
      sp._learn = 0;
      sp._mouth = 0;
    }
    for (const c of this.creatures) {
      const sp = this.species.get(c.species);
      sp._n++;
      sp._diet += c.genome.diet;
      sp._size += c.size;
      sp._tOpt += c.genome.tOpt;
      sp._tox += c.genome.tox;
      sp._learn += c.genome.learn;
      sp._mouth += c.genome.mouth;
      if (c.toxHere > 0.35) sp._toxic++;
      if (c.sick > 0) sp._sick++;
    }
    for (const sp of this.living) {
      sp.count = sp._n;
      if (sp._n > 0) {
        // species stats follow the living population, not the founder
        sp.diet = sp._diet / sp._n;
        sp.size = sp._size / sp._n;
        sp.tOpt = sp._tOpt / sp._n;
        sp.tox = sp._tox / sp._n;
        sp.learn = sp._learn / sp._n;
        sp.mouth = sp._mouth / sp._n;
      }
      if (!sp.learnAnnounced && sp._n >= 15 && sp.learn > 0.35) {
        sp.learnAnnounced = true;
        this.mark('milestone', sp.hue, `${sp.name} learns`);
        this.log(`🧠 <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> has evolved to learn from experience: their brains rewire as they find food and feel pain.`, 'milestone', { hue: sp.hue, sp: sp.id });
      }
      if (!sp.toxAnnounced && sp._n >= 12 && sp._toxic > sp._n * 0.6) {
        sp.toxAnnounced = true;
        this.mark('milestone', sp.hue, `${sp.name} lives in toxic water`);
        this.log(`☣ <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> has colonised the toxic water of a seep: most of them now live where others would be poisoned.`, 'birth', { hue: sp.hue, sp: sp.id });
      }
      sp.sick = sp._sick;
      if (sp.count > sp.peak) sp.peak = sp.count;
      if (sp.plagueActive && sp.sick === 0) {
        sp.plagueActive = false;
        sp.plagueCooldown = this.tick + this.opts.plagueWindow * 2; // survivors and their young get a respite
        const dead = sp.plagueDeaths || 0;
        if (sp.count > 0) {
          this.log(`The plague among <i style="color:hsl(${sp.hue},60%,65%)">${sp.name}</i> has burned out. ${dead} died, ${sp.count} survive with immunity.`, 'info', { hue: sp.hue, sp: sp.id });
        }
      }
      if (!sp.sexAnnounced && sp.sexEma > 0.5 && sp.count >= 15) {
        sp.sexAnnounced = true;
        this.mark('milestone', sp.hue, `${sp.name} takes to sex`);
        this.log(`💞 <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> has taken to sex: most of its young now have two parents.`, 'birth', { hue: sp.hue, sp: sp.id });
      }
      if (!sp.century && sp.count >= 100) {
        sp.century = true;
        this.mark('milestone', sp.hue, `${sp.name} reaches 100`);
        this.log(`👑 <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> dominates the sea with 100 individuals.`, 'birth', { hue: sp.hue, sp: sp.id });
      }
      if (!sp.announced && sp.count >= 15) {
        sp.announced = true;
        const parent = sp.parent !== null ? this.species.get(sp.parent) : null;
        const kind = (sp.tox > 0.45 ? 'toxin-proof ' : '') + (sp.tOpt > 0.75 ? 'heat-loving ' : sp.tOpt < 0.3 ? 'cold-water ' : '') + guildWord(sp.diet, sp.mouth);
        if (sp.diet > 0.6 && !this.flags.firstPredator) {
          this.flags.firstPredator = true;
          this.mark('milestone', sp.hue, 'first predators');
          this.log(`🦈 <b>A milestone:</b> the sea's first true predators have evolved.`, 'milestone', { hue: sp.hue, sp: sp.id });
        }
        this.log(
          `<b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b>, ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}, is thriving` +
            (parent ? ` — descended from <i>${parent.name}</i>.` : '.'),
          'birth',
          { hue: sp.hue, sp: sp.id },
        );
      }
      if (sp.count === 0) {
        sp.extinct = this.tick;
        this.experience?.forget(sp.id);
        gone = true;
        sp.rep = null; // only living species need a reference genome
        const span = this.tick - sp.born;
        if (sp.announced) {
          // a species whose line lives on in a descendant species has changed, not ended
          const heir = this.livingDescendant(sp.id);
          if (heir) this.log(`<i style="color:hsl(${sp.hue},40%,60%)">${sp.name}</i> is gone after ${span.toLocaleString()} ticks (peak ${sp.peak}), but its line lives on in <i style="color:hsl(${heir.hue},60%,65%)">${heir.name}</i>.`, 'death', { hue: sp.hue, sp: heir.id });
          else this.log(`<i style="color:hsl(${sp.hue},40%,60%)">${sp.name}</i> went extinct after ${span.toLocaleString()} ticks (peak ${sp.peak}): ${extinctionReason(sp.lastCauses)}.`, 'death', { hue: sp.hue, sp: sp.id });
        }
        if (sp.peak >= TREE_WORTHY) this.stats.extinctions = (this.stats.extinctions || 0) + 1;
        sp.lastCauses = undefined; // not needed once it is gone
        if (sp.peak >= TREE_WORTHY && (!this.records.dynasty || span > this.records.dynasty.value)) {
          this.records.dynasty = { value: span, name: sp.name, hue: sp.hue, label: `${span.toLocaleString()} ticks` };
        }
      }
    }
    if (gone) this.living = this.living.filter((sp) => sp.extinct === null);
    if (this.tick % 500 === 0) this.pruneSpecies();
  }

  // The Chronicle's yearly summary: what changed since the last one.
  yearSummary() {
    const st = this.stats;
    const prev = this.yearMark || { births: 0, sexBirths: 0, nextSpeciesId: 1, extinctions: 0, causes: {} };
    const causes = st.causes || {};
    const dc = {};
    for (const k in causes) dc[k] = causes[k] - (prev.causes[k] || 0);
    this.yearMark = { births: st.births, sexBirths: st.sexBirths || 0, nextSpeciesId: this.nextSpeciesId, extinctions: st.extinctions || 0, causes: { ...causes } };
    const n = this.creatures.length;
    if (this.tick < this.opts.seasonLength || !n) return;
    const live = this.livingSpecies().filter((sp) => sp.count >= 3);
    const top = live[0];
    const born = [...this.species.values()].filter((sp) => sp.born >= this.tick - this.opts.seasonLength && sp.peak >= TREE_WORTHY).length;
    const lost = (st.extinctions || 0) - prev.extinctions;
    const births = st.births - prev.births;
    const sex = births > 0 ? ((st.sexBirths || 0) - prev.sexBirths) / births : 0;
    const preds = this.creatures.filter((c) => c.genome.diet > 0.5).length / n;
    let worst = null;
    for (const k in dc) if (dc[k] > 0 && (!worst || dc[k] > dc[worst])) worst = k;
    const DEATH = { eruption: 'an eruption', attacked: 'fights', 'toxic prey': 'poisonous prey', mobbed: 'swarms', eaten: 'being eaten', starved: 'starvation', 'old age': 'old age', plague: 'plague', poisoned: 'poison', heat: 'heat', cold: 'cold', meteor: 'a meteor' };
    const bits = [
      `${live.length} species (${born} new, ${lost} lost)`,
      `${n} organisms`,
      top ? `<b style="color:hsl(${top.hue},75%,68%)">${top.name}</b> leads with ${Math.round((top.count / n) * 100)}%` : null,
      `${Math.round(preds * 100)}% predators`,
      sex >= 0.05 ? `${Math.round(sex * 100)}% of the young had two parents` : null,
      worst ? `most deaths: ${DEATH[worst] || worst}` : null,
    ].filter(Boolean);
    this.log(`📜 <b>Year ${this.year() - 1} in brief:</b> ${bits.join(' · ')}.`, 'era', top ? { hue: top.hue, sp: top.id } : {});
  }

  // Sexual species split only when part of the population can no longer
  // interbreed with the rest: separate groups in the "could mate" graph.
  splitSpecies() {
    const bySp = new Map();
    for (const c of this.creatures) {
      let list = bySp.get(c.species);
      if (!list) bySp.set(c.species, (list = []));
      list.push(c);
    }
    let changed = false;
    for (const [id, members] of bySp) {
      const sp = this.species.get(id);
      if (!sp || !(sp.sexEma > 0.25)) continue;
      // a sexual species drifts as a whole, so keep its reference genome current
      sp.rep = cloneGenome(members[Math.floor(this.rng() * members.length)].genome);
      const n = members.length;
      if (n < 2 * TREE_WORTHY || n > 400) continue;
      const comp = new Int32Array(n).fill(-1);
      const sizes = [];
      for (let i = 0; i < n; i++) {
        if (comp[i] >= 0) continue;
        const k = sizes.length;
        comp[i] = k;
        let size = 1;
        const stack = [i];
        while (stack.length) {
          const gu = members[stack.pop()].genome;
          for (let v = 0; v < n; v++) {
            if (comp[v] < 0 && quickDistance(gu, members[v].genome) < (this.opts.compat ?? COMPAT)) {
              comp[v] = k;
              size++;
              stack.push(v);
            }
          }
        }
        sizes.push(size);
      }
      if (sizes.length < 2) continue;
      let main = 0;
      for (let k = 1; k < sizes.length; k++) if (sizes[k] > sizes[main]) main = k;
      for (let k = 0; k < sizes.length; k++) {
        if (k === main || sizes[k] < TREE_WORTHY) continue;
        const group = members.filter((_, i) => comp[i] === k);
        const nsp = this.newSpecies(group[0].genome, sp.id, sp.hue + (this.rng() < 0.5 ? -1 : 1) * (40 + this.rng() * 80));
        nsp.sexEma = sp.sexEma;
        nsp.announced = true;
        for (const c of group) c.species = nsp.id;
        changed = true;
        this.log(
          `🧬 <b style="color:hsl(${nsp.hue},75%,68%)">${nsp.name}</b> splits from <i style="color:hsl(${sp.hue},60%,65%)">${sp.name}</i>: ${group.length} of them can no longer interbreed with the rest.`,
          'birth',
          { hue: nsp.hue, sp: nsp.id },
        );
      }
    }
    if (changed) this.updateSpecies();
  }

  // Keep species memory bounded: every living species and its ancestry (so
  // the tree of life stays connected), the archive's lineages, and then the
  // most successful extinct species. The history charts carry their own
  // colours, so forgotten species still draw. (Before, history kept every
  // sampled species alive: 6-9k records after 800k ticks, growing forever.)
  pruneSpecies() {
    const MAX = this.opts.maxSpecies ?? 800;
    if (this.species.size <= MAX) return;
    const keep = new Set();
    for (const sp of this.species.values()) {
      if (sp.extinct !== null) continue;
      let cur = sp;
      for (let g = 0; cur && !keep.has(cur.id) && g < 100000; g++) {
        keep.add(cur.id);
        cur = cur.parent !== null ? this.species.get(cur.parent) : null;
      }
    }
    for (const a of this.archive) keep.add(a.species);
    const rest = [];
    for (const sp of this.species.values()) if (!keep.has(sp.id)) rest.push(sp);
    rest.sort((x, y) => y.peak - x.peak || y.born - x.born);
    for (let i = 0, room = MAX - keep.size; i < room && i < rest.length; i++) keep.add(rest[i].id);
    const doomed = new Set();
    for (const id of this.species.keys()) if (!keep.has(id)) doomed.add(id);
    if (!doomed.size) return;
    const resolve = (pid) => {
      while (pid !== null && doomed.has(pid)) pid = this.species.get(pid).parent;
      return pid;
    };
    for (const sp of this.species.values()) if (sp.parent !== null && doomed.has(sp.parent)) sp.parent = resolve(sp.parent);
    for (const id of doomed) this.species.delete(id);
  }

  // A new behaviour spreading is news: the first time one is found in a fifth
  // of the creatures it matters to, name the species that has it most.
  announceSpreads(ins) {
    if (this.creatures.length < 30) return;
    for (const [k, who, text] of SPREADS) {
      const v = ins[k];
      if (v == null || v < 0.2 || this.flags['spread_' + k]) continue;
      this.flags['spread_' + k] = true;
      const tally = new Map();
      for (const c of this.creatures) if (probe(c.genome)[k] > INSTINCT_THRESHOLD) tally.set(c.species, (tally.get(c.species) || 0) + 1);
      let top = null, best = 0;
      for (const [id, m] of tally) if (m > best) (best = m), (top = id);
      const sp = this.species.get(top);
      if (!sp) continue;
      this.mark('milestone', sp.hue, text);
      this.log(`🧠 <b>A behaviour spreads:</b> ${Math.round(v * 100)}% of ${who} now ${text}, most of all <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b>.`, 'milestone', { hue: sp.hue, sp: sp.id });
    }
  }

  recordHistory() {
    let herb = 0, omni = 0, carn = 0;
    let size = 0, sense = 0, diet = 0, speed = 0, glow = 0, toxR = 0, tOpt = 0, learnG = 0, poisonG = 0, armourG = 0, growG = 0, bigness = 0, eyesG = 0, memG = 0, mouthG = 0;
    // instinct prevalence, from probing every brain (cached per genome)
    const ins = { forage: 0, flee: 0, bolt: 0, hunt: 0, mob: 0, school: 0, align: 0, court: 0, share: 0, detox: 0, thermo: 0, scare: 0, alarm: 0, beacon: 0, hide: 0, ambush: 0, intercept: 0, dash: 0, wary: 0, smell: 0, spare: 0, fight: 0, retaliate: 0, help: 0, cleaner: 0, crowd: 0, cannibal: 0, puff: 0, carry: 0, blood: 0, nocturnal: 0, shallows: 0, drift: 0 };
    let grazers = 0, hunters = 0, sexuals = 0;
    const T = INSTINCT_THRESHOLD;
    for (const c of this.creatures) {
      const p = probe(c.genome);
      if (p.forage > T) ins.forage++;
      if (p.bolt > T) ins.bolt++;
      if (p.school > T) ins.school++;
      if (p.align > T) ins.align++;
      if (p.share > T) ins.share++;
      if (p.alarm > T) ins.alarm++;
      if (p.beacon > T) ins.beacon++;
      if (c.genome.sexual > 0.25) {
        sexuals++;
        if (p.court > T) ins.court++;
      }
      if (c.genome.diet < 0.3) {
        grazers++;
        if (p.flee > T) ins.flee++;
        if (p.hide > T) ins.hide++;
      } else if (c.genome.diet > 0.4) {
        hunters++;
        if (p.hunt > T) ins.hunt++;
        if (p.mob > T) ins.mob++;
        if (p.ambush > T) ins.ambush++;
        if (p.intercept > T) ins.intercept++;
        if (p.wary > T) ins.wary++;
        if (p.spare > T) ins.spare++;
        if (p.blood > T) ins.blood++;
      }
      const d = c.genome.diet;
      if (d < 0.3) herb++;
      else if (d < 0.6) omni++;
      else carn++;
      size += c.genome.size;
      sense += c.genome.sense;
      diet += d;
      speed += c.maxSpeed;
      glow += c.glow;
      toxR += c.genome.tox;
      tOpt += c.genome.tOpt;
      learnG += c.genome.learn;
      poisonG += c.genome.poison ?? 0;
      armourG += c.genome.armour ?? 0;
      growG += c.genome.grow ?? 0.04;
      eyesG += c.genome.eyes ?? 0;
      if (c.genome.leak) for (let h = 0; h < N_HID; h++) if (c.genome.leak[h] > 0.3) memG++;
      bigness += c.size / c.genome.size;
      mouthG += c.genome.mouth;
      if (p.detox > T) ins.detox++;
      if (p.thermo > T) ins.thermo++;
      if (p.scare > T) ins.scare++;
      if (p.dash > T) ins.dash++;
      if (p.smell > T) ins.smell++;
      if (p.fight > T) ins.fight++;
      if (p.retaliate > T) ins.retaliate++;
      if (p.help > T) ins.help++;
      if (p.cleaner > T) ins.cleaner++;
      if (p.crowd > T) ins.crowd++;
      if (p.cannibal > T) ins.cannibal++;
      if (p.puff > T) ins.puff++;
      if (p.carry > T) ins.carry++;
      if (p.nocturnal > T) ins.nocturnal++;
      if (p.shallows > T) ins.shallows++;
      if (p.drift > T) ins.drift++;
    }
    const n = Math.max(1, this.creatures.length);
    for (const k of ['forage', 'bolt', 'school', 'align', 'share', 'detox', 'thermo', 'scare', 'alarm', 'beacon', 'dash', 'smell', 'fight', 'retaliate', 'help', 'cleaner', 'crowd', 'cannibal', 'puff', 'carry', 'nocturnal', 'shallows', 'drift']) ins[k] /= n;
    ins.flee = grazers >= 5 ? ins.flee / grazers : null;
    ins.hunt = hunters >= 5 ? ins.hunt / hunters : null;
    ins.mob = hunters >= 5 ? ins.mob / hunters : null;
    for (const k of ['ambush', 'intercept', 'wary', 'spare', 'blood']) ins[k] = hunters >= 5 ? ins[k] / hunters : null;
    ins.hide = grazers >= 5 ? ins.hide / grazers : null;
    this.announceSpreads(ins);
    ins.court = sexuals >= 5 ? ins.court / sexuals : null;
    // species with at least two members, as (id, count, hue) triplets
    const s3 = [];
    for (const s of this.living) if (s.count > 1) s3.push(s.id, s.count, Math.round(s.hue));
    // share of births since the last record that had two parents
    const births = this.stats.births;
    const sexB = this.stats.sexBirths || 0;
    const dB = births - (this._lastBirths ?? births);
    const dS = sexB - (this._lastSexBirths ?? sexB);
    this._lastBirths = births;
    this._lastSexBirths = sexB;
    this.history.push({
      tick: this.tick,
      pop: this.creatures.length,
      food: this.foodStock(),
      herb, omni, carn,
      tr: round3({ size: size / n, sense: sense / n, diet: diet / n, speed: speed / n, glow: glow / n, sex: dB > 0 ? dS / dB : 0, tox: toxR / n, tOpt: tOpt / n, learn: learnG / n, poison: poisonG / n, armour: armourG / n, grow: growG / n, bigness: bigness / n, eyes: eyesG / n, memory: memG / n, mouth: mouthG / n }),
      ins: round3(ins),
      s3,
    });
    // Adaptive resolution: keep the whole history, halving resolution when it gets long.
    if (this.history.length > 720) {
      this.history = this.history.filter((_, i) => i % 2 === 0);
      this.historyEvery *= 2;
    }
  }

  // ------------------------------------------------------------ interventions
  livingSpecies() {
    return this.living.filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  }

  creatureAt(x, y, slop = 8) {
    let best = null;
    let bd = Infinity;
    for (const c of this.creatures) {
      const d = Math.hypot(c.x - x, (c.y - y)) - c.radius;
      if (d < slop && d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  // The Feed tool: plankton, and nutrients for more. What the water cannot hold
  // dies back and rots, like any other bloom.
  feed(x, y, n = 12) {
    for (let i = 0; i < n; i++) {
      const fx = this.clampX(x + gauss(this.rng) * 24), fy = this.clampY(y + gauss(this.rng) * 24);
      this.fields.add('P', fx, fy, 6);
      this.fields.add('N', fx, fy, 3);
    }
  }

  // ------------------------------------------------------------ reefs
  rebuildRocks() {
    const cells = new Map();
    const cols = Math.ceil(this.W / CELL);
    const rows = Math.ceil(this.H / CELL);
    this.rocks.forEach((r, i) => {
      const x0 = Math.floor((r.x - r.r - 10) / CELL);
      const x1 = Math.floor((r.x + r.r + 10) / CELL);
      const y0 = Math.floor((r.y - r.r - 10) / CELL);
      const y1 = Math.floor((r.y + r.r + 10) / CELL);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          const key = (((gy % rows) + rows) % rows) * cols + (((gx % cols) + cols) % cols);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(i);
        }
      }
    });
    this.rockCells = cells;
    this.rockCols = cols;
  }
  rocksNear(x, y) {
    const key = Math.floor(y / CELL) * this.rockCols + Math.floor(x / CELL);
    return this.rockCells.get(key);
  }
  insideRock(x, y, pad = 0) {
    const list = this.rocksNear(x, y);
    if (!list) return false;
    for (const i of list) {
      const r = this.rocks[i];
      const dx = x - r.x;
      const dy = y - r.y;
      if (dx * dx + dy * dy < (r.r + pad) * (r.r + pad)) return true;
    }
    return false;
  }
  // push a body (anything with x, y) out of any rock it overlaps
  collideRocks(o, radius) {
    const list = this.rocksNear(o.x, o.y);
    if (!list) return false;
    let hit = false;
    for (const i of list) {
      const r = this.rocks[i];
      const dx = o.x - r.x;
      const dy = o.y - r.y;
      const min = r.r + radius;
      const d2 = dx * dx + dy * dy;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.01;
        o.x = this.clampX(r.x + (dx / d) * min);
        o.y = this.clampY(r.y + (dy / d) * min);
        hit = true;
      }
    }
    return hit;
  }
  addRock(x, y, r = 16) {
    x = this.clampX(x);
    y = this.clampY(y);
    // don't stack rocks on top of each other
    for (const k of this.rocks) {
      if (Math.hypot(k.x - x, (k.y - y)) < Math.min(k.r, r) * 0.7) return false;
    }
    if (this.rocks.length >= 1500) return false;
    this.rocks.push({ x, y, r });
    this.rebuildRocks();
    this.settleIntoRocks();
    return true;
  }
  eraseRocks(x, y, radius = 30) {
    const before = this.rocks.length;
    this.rocks = this.rocks.filter((k) => Math.hypot(k.x - x, (k.y - y)) > radius + k.r * 0.5);
    if (this.rocks.length !== before) this.rebuildRocks();
    return before - this.rocks.length;
  }
  clearRocks() {
    this.rocks = [];
    this.rebuildRocks();
  }
  // Two walls of reef from shore to shore.
  splitOcean() {
    // jittered stones look like reef, and still overlap enough to be watertight
    for (const fx of [0.25, 0.75]) {
      for (let y = 0; y < this.H; y += 20) {
        this.rocks.push({ x: this.clampX(this.W * fx + (this.rng() - 0.5) * 8), y, r: 15 + this.rng() * 7 });
        if (this.rng() < 0.35) this.rocks.push({ x: this.clampX(this.W * fx + (this.rng() < 0.5 ? -1 : 1) * (12 + this.rng() * 8)), y: y + 10, r: 7 + this.rng() * 6 });
      }
    }
    this.rebuildRocks();
    this.settleIntoRocks();
    this.mark('milestone', 200, 'the ocean is divided');
    this.log('🪨 The ocean is divided in two. Isolated populations may drift apart into new species.', 'milestone');
  }
  // anything caught inside new rock is pushed out; drifting meat is crushed
  settleIntoRocks() {
    for (const c of this.creatures) this.collideRocks(c, c.radius);
    for (const f of this.food) if (f.alive && this.insideRock(f.x, f.y, 1)) f.alive = false;
  }

  // A meteor: everything inside the blast radius dies and becomes detritus.
  cull(x, y, r = 70) {
    let n = 0;
    for (const c of this.creatures) {
      if (!c.alive) continue;
      if (Math.hypot(c.x - x, (c.y - y)) < r + c.radius) {
        this.die(c, 'meteor');
        n++;
      }
    }
    for (const f of this.food) {
      if (f.alive && Math.hypot(f.x - x, (f.y - y)) < r * 0.6) f.alive = false;
    }
    this.fields.scour(x, y, r * 0.8);
    this.compact();
    this.updateSpecies();
    this.mark('meteor', 30, `meteor: ${n} killed`);
    if (n > 0) this.log(`☄ A meteor strikes. ${n} organism${n === 1 ? '' : 's'} perish${n === 1 ? 'es' : ''}.`, 'meteor');
    return n;
  }

  // Release creatures from a DNA code as an invasive species.
  introduce({ genome, name, hue }, x, y, n = 8) {
    const sp = this.newSpecies(genome, null, hue ?? this.rng() * 360, name ? `${name}` : undefined);
    sp.invader = true;
    for (let i = 0; i < n; i++) {
      this.spawnCreature(mutate(genome, this.rng, 0.2), {
        species: sp,
        x: this.clampX(x + gauss(this.rng) * 30),
        y: this.clampY(y + gauss(this.rng) * 30),
        energy: physiology(genome).cap * 0.7,
      });
    }
    this.stats.spawns += n;
    this.updateSpecies();
    this.log(`🧬 <b style="color:hsl(${sp.hue},75%,68%)">${sp.name}</b> released into the sea as an invasive species.`, 'birth', { hue: sp.hue, sp: sp.id });
    return sp;
  }

  // ------------------------------------------------------------ persistence
  serialize() {
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;
    const food = [];
    const bodies = [];
    for (const f of this.food) if (f.alive && f.t === 4) bodies.push([r1(f.x), r1(f.y), r1(f.e), f.born, f.id, r1(f.e0), r4(f.size), f.species, r4(f.angle), r4(f.diet)]);
    for (const f of this.food) if (f.alive && f.t !== 4) food.push(r1(f.x), r1(f.y), r1(f.e), f.t, f.born);
    return {
      v: SAVE_VERSION,
      seed: this.seed,
      opts: this.opts,
      rng: this.rng.getState(),
      tick: this.tick,
      nextId: this.nextId,
      nextSpeciesId: this.nextSpeciesId,
      historyEvery: this.historyEvery,
      stats: this.stats,
      records: this.records,
      marks: this.marks,
      flags: this.flags,
      events: this.events.slice(-150),
      eventSeq: this.eventSeq,
      history: packHistory(this.history),
      vents: this.vents,
      firstCell: this.firstCell ? encodeGenome(this.firstCell) : null,
      plumes: this.plumes,
      blooms: this.blooms,
      kelp: this.kelp,
      bushes: this.bushes,
      upwellings: this.upwellings,
      pebbles: this.pebbles.flatMap((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, p.r]),
      envPhase: this.envPhase,
      rocks: this.rocks.flatMap((k) => [Math.round(k.x), Math.round(k.y), k.r]),
      geysers: this.geysers,
      whales: this.whales,
      nextWhale: this.nextWhale,
      food,
      bodies,
      fields: this.fields.serialize(),
      experience: this.experience?.serialize(),
      // species records without their per-tick scratch fields (_n, _diet...), numbers rounded
      species: [...this.species.values()].map(({ rep, ...s }) => {
        const o = {};
        for (const k in s) if (k[0] !== '_') o[k] = typeof s[k] === 'number' && !Number.isInteger(s[k]) ? Math.round(s[k] * 1000) / 1000 : s[k];
        o.rep = rep ? encodeGenome(rep) : null;
        return o;
      }),
      archive: this.archive.slice(0, 40).map((a) => ({ g: encodeGenome(a.genome), species: a.species, score: a.score })),
      creatures: this.creatures.map((c) => ({
        g: encodeGenome(c.genome),
        // Preserve running neural state separately from inheritable DNA.
        intake: this.experience ? c.intake : undefined,
        shared: c.shared ? { ...c.shared } : undefined,
        neural: this.experience || c.genome.extra || this.opts.circuits || this.opts.exploration != null || this.opts.centered ?
          [f32ToB64(c.hid), c.out[2], c.out[3], c.rAvg, c.gain, c.pain] : undefined,
        id: c.id, size: r4(c.size), x: r1(c.x), y: r1(c.y), angle: r4(c.angle), energy: r4(c.energy), age: c.age, lifespan: r1(c.lifespan), baseLife: r1(c.baseLife ?? c.lifespan), sick: c.sick, immune: c.immune,
        gen: c.gen, species: c.species, parentId: c.parentId, children: c.children, kills: c.kills, eaten: c.eaten,
        seeking: c.seeking, moodFor: c.moodFor, burden: r4(c.burden), gut: r4(c.gut), learned: c.w !== c.genome.w ? f32ToB64(Float32Array.from(PLASTIC, (i) => c.w[i])) : null, trace: c.trace ? f32ToB64(c.trace) : null, parasites: r4(c.parasites), pStrain: c.pStrain, sexSign: c.sexSign, mateId: c.mateId,
        fx: c.fx.giftAt > this.tick || c.fx.stun || c.fx.spook || c.fx.mask || c.fx.lureT || c.fx.lured || c.fx.lureRest > this.tick || c.fx.venom || c.fx.ink || c.fx.crack || c.fx.shell || c.fx.air ? { ...c.fx } : undefined,
        marks: c.marks > 0 ? r4(c.marks) : undefined, hunt: c.hunt && c.hunt.o.alive ? { ...c.hunt, o: c.hunt.o.id, near: Math.min(1e6, c.hunt.near), stamina: r4(c.stamina), preyStamina: c.hunt.phase === HUNT.hold ? r4(c.hunt.o.stamina) : undefined } : undefined,
      })),
    };
  }

  static deserialize(o) {
    if (!o || o.v !== SAVE_VERSION) throw new Error('it comes from an older sea, with other rules');
    const w = new World(o.seed, o.opts, { empty: true });
    w.rng.setState(o.rng);
    Object.assign(w, {
      tick: o.tick,
      nextSpeciesId: o.nextSpeciesId,
      historyEvery: o.historyEvery,
      stats: o.stats,
      records: o.records,
      marks: o.marks || [],
      flags: o.flags || {},
      events: o.events,
      eventSeq: o.eventSeq,
      history: unpackHistory(o.history),
      vents: o.vents,
      rocks: [],
    });
    if (o.firstCell) w.firstCell = decodeGenome(o.firstCell);
    w.plumes = o.plumes.map((p) => ({ ...p }));
    w.envPhase = o.envPhase;
    for (let i = 0; i < o.rocks.length; i += 3) w.rocks.push({ x: o.rocks[i], y: o.rocks[i + 1], r: o.rocks[i + 2] });
    w.rebuildRocks();
    for (let i = 0; i < o.food.length; i += 5) w.food.push({ x: o.food[i], y: o.food[i + 1], e: o.food[i + 2], alive: true, t: o.food[i + 3], born: o.food[i + 4] });
    for (const [x, y, e, born, id, e0, size, species, angle, diet] of o.bodies || []) w.food.push({ x, y, e, alive: true, t: 4, born, id, e0, size, species, angle, diet });
    w.fields.restore(o.fields);
    w.blooms = o.blooms.map((b) => ({ ...b }));
    w.kelp = o.kelp.map((k) => ({ ...k }));
    w.upwellings = o.upwellings.map((u) => ({ ...u }));
    w.bushes = o.bushes.map((b) => ({ ...b }));
    w.geysers = o.geysers.map((g) => ({ ...g, fed: g.fed ? { ...g.fed } : null }));
    w.whales = o.whales.map((wh) => ({ ...wh }));
    w.nextWhale = o.nextWhale;
    w.rebuildLeaves();
    for (let i = 0; i < o.pebbles.length; i += 3) w.pebbles.push({ x: o.pebbles[i], y: o.pebbles[i + 1], r: o.pebbles[i + 2], held: 0 });
    w.light = w.daylight();
    w.flow.update(w.tick);
    w.rebuildEnvMaps();
    w.rebuildSources();
    for (const s of o.species) w.species.set(s.id, { ...s, rep: s.rep ? decodeGenome(s.rep) : null });
    w.living = [...w.species.values()].filter((s) => s.extinct === null);
    w.archive = o.archive.map((a) => ({ genome: decodeGenome(a.g), species: a.species, score: a.score }));
    for (const c of o.creatures) {
      const sp = w.species.get(c.species);
      const cr = w.spawnCreature(decodeGenome(c.g), { ...c, species: sp });
      cr.id = c.id;
      cr.marks = c.marks ?? 0;
      if (w.experience && c.shared) cr.shared = { ...c.shared };
      if (c.neural) {
        const [hidden, a, b, avg, gain, pain] = c.neural;
        const hid = b64ToF32(hidden);
        if (hid.length === cr.hid.length) cr.hid.set(hid);
        cr.out[2] = a;
        cr.out[3] = b;
        cr.rAvg = avg;
        cr.gain = gain;
        cr.pain = pain;
      }
      if (c.fx) Object.assign(cr.fx, c.fx);
      if (c.learned) {
        const lw = b64ToF32(c.learned);
        if (lw.length === PLASTIC.length) {
          cr.w = new Float32Array(cr.genome.w);
          PLASTIC.forEach((i, k) => (cr.w[i] = lw[k]));
          const tr = c.trace ? b64ToF32(c.trace) : null;
          const n = traceLength(w.opts);
          cr.trace = tr && tr.length === n ? tr : new Float32Array(n);
          if (tr && tr.length === PLASTIC.length && n > tr.length) cr.trace.set(tr);
        }
      }
    }
    // strikes and meals that were under way
    const byId = new Map(w.creatures.map((c) => [c.id, c]));
    if (w.experience && o.experience) w.experience.restore(o.experience, byId);
    o.creatures.forEach((c, i) => {
      const prey = c.hunt && byId.get(c.hunt.o);
      if (!prey) return;
      const cr = w.creatures[i];
      if (c.hunt.phase !== HUNT.coil) cr.stamina = c.hunt.stamina ?? 1;
      if (c.hunt.preyStamina !== undefined) prey.stamina = c.hunt.preyStamina;
      cr.hunt = { ...c.hunt, o: prey };
      if (cr.hunt.phase === HUNT.tug) prey.rival = cr;
      if (cr.hunt.phase === HUNT.hold) {
        prey.heldBy = cr;
        // (a meal from before prey was held in the teeth: it goes straight down)
        if (cr.hunt.stage === undefined) Object.assign(cr.hunt, { stage: HOLD.swallow, lock: 0, at: 1, rel: Math.PI, grip: 1, thrash: 0, bout: 0, side: 1, room: 0.5 });
      }
    });
    w.nextId = o.nextId;
    w.updateSpecies();
    w.rebuildSmell();
    return w;
  }
}

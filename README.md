# tidepool

**An ocean that evolves.** An artificial-life ecosystem that runs in your browser: an enclosed sea of islands, coral reefs, seagrass meadows, kelp forests, boulder fields, geysers and a deep trench. Life begins as a single cell by a vent. Its descendants grow neural-network brains that filter, graze, sift, hunt, hide, school, mate, learn, catch parasites, endure toxic water and split into new species as you watch.

### ▶ [Dive in: alexus2mad.github.io/tidepool](https://alexus2mad.github.io/tidepool/)

![tidepool in its fourth year: fish over a seagrass meadow in sunlit shallows, light playing on the floor. The field guide on the left lists the species with their portraits, habitats and trends; the inspector on the right follows one creature; the river of life below shows how the species rose and fell.](docs/screenshot.jpg)

In the open ocean, one cell starts with food seeking and toxin avoidance. Its descendants inherit a small recurrent brain. They can sense relatives swimming nearby and hunters closing in. The founder has no steering response to either. Over generations, some families turn together or dodge a hunter. Others ignore the same signals or turn the wrong way.

## What you can do

- **Explore a sea.** Each world grows from its name: coasts and islands, an atoll, reefs and meadows in the sunlit shallows, kelp on the cooler slopes, boulder fields, a deep basin and the trench where the vents smoke. The whole sea fits on screen; zoom in to watch a single fish. The **minimap** shows where everyone is, and **layers** show the water's temperature and depth.
- **Just watch.** *Watch* (`V`) slips every panel away and lets the camera wander from creature to creature, by day over dappled sand and by night among glowing schools.
- **Read the field guide.** Every established species gets a plate: its portrait (each species has its own body, tail and pattern), what it eats, where it lives, whether it is rising or falling, and a line of its numbers. Hover one to see its members in the sea; click it to follow its eldest.
- **Look inside a mind.** Click any creature to follow it and watch its neural network fire live. Its **instincts** are found by *probing* its brain with test situations (food on the left, a predator on the right, rising toxins ahead) and reading how it reacts: *chases food*, *flees threats*, *turns with nearby swimmers*, *courts mates*, *avoids toxic water*… The inspector shows how it breeds, its parents, its parasites, the water it is in, and how much it has learned.
- **Read the history of life** in five views below the pool:
  - **River of life:** every species as a band, thickness = population. A single-origin world starts as one stream that branches.
  - **Tree of life:** who descended from whom, from the first cell to today
  - **Trait drift:** body size, senses, diet, speed, signalling, births by mating, toxin resistance, liked temperature, learning
  - **Instincts:** how common each evolved behaviour is across the population
  - **Chronicle:** the pool's written history by year and season: who arose, what they achieved, why they died out, and a short summary of every year. Click any entry to follow that species.

  Markers along the top of the charts record meteors ☄, plagues ✷, crashes ▼ and milestones ★ (the first mating, the first pack hunt, a species colonising toxic water…).
- **Start from a scenario:** *Open ocean* (one cell by a vent), *Primordial soup* (hundreds of random organisms at once), *Divided ocean*, *Archipelago* (seven islands and their straits), *Volcanic vents* (hot, with restless geysers and many toxic seeps), *Ice age*, *Red tides* (blooms that sometimes spoil into toxic plankton), *Lean times*, *Hothouse*, and *Still waters*. The two experiments below each have a separate autosave. Use **Return to regular sea** in the world menu to reopen your usual save.
- **Play god.** *Feed* sprinkles plankton and the nutrients it grows from. *Meteor* causes a local mass extinction. *Reef* builds rock nothing can cross (Shift-drag erases). *Split the sea* walls it into isolated parts. *Follow the action* lets the camera go wherever the Chronicle's latest news is, and to hunts close by. *Follow the food chain* (on at first) passes from a creature that is eaten to its eater, and on to whoever eats that one. When the creature you follow dies, the camera stays a few seconds to see what becomes of it, then zooms out, flies to the next one and zooms in again. The frame around the creature you follow and the lines to its targets can be switched off, all under *Layers*.
- **Share life between worlds.** *Copy DNA* turns any creature into a text code. *Release DNA* in another pool introduces its kind as an invasive species.
- **Come back later.** Your pool saves itself in the browser and keeps evolving where you left it. Links carry the seed and scenario, so anyone can reproduce your world from the start.

**Navigation:** scroll or pinch to zoom, drag to pan, double-click to dive in, click the minimap to look elsewhere. Zoom all the way out to see the whole sea, framed like a chart with a grid reference along its edges; nothing repeats beyond them.
**Keys:** `Space` pause · `1`–`4` speed · `I` `F` `M` `R` tools · `T` temperature · `C` depth lines · `A` follow the action · `V` just watch · `G` field guide · `H` history · `L` layers · `W` this world · `+` `−` `0` zoom · `Esc` stop following · `?` help

## Can a school emerge?

Choose a **new Open ocean** to watch from a single cell. Older saves retain their original rules. Prey sometimes hatch in small broods, each with a shared inherited brain and independent starting directions. Moving bands of plankton give relatives reasons both to meet and to compete. Mutations can copy a pathway between directional senses with either sign, or mirror one neuron across the animal’s midline. Nearby swimmers can shelter one another from the extra effort of swimming in uneven flow. The neural network decides how to turn and how hard to swim. Nothing in the simulation rewards a school detection.

Hunters take longer to aim when similar swimmers move together in their field of view. Offspring can vary more in body traits while preserving successful neural circuits. In ten 100,000-tick runs, schooling rose from 322 to 1,440 observations per million free prey. The average number of species with at least three members rose from 61.7 to 92.7 in the final 20,000 ticks. A separate family experiment left the reproductive advantage of schooling unresolved.

Choose **Nursery** in the world menu for four families of filter feeders and three hunters. **Tidal estuary** adds grazers, sifters and local plankton patches with two pulses of fresh food each day. Neither sea gives its founders a steering response to other animals. Both retain the basic feeding reflex. Each brood starts with four copies of a newly mutated prey brain, independent headings and one shared energy budget.

In the field guide, **Follow next school** waits for a travelling group of at least four prey. This can take a long time or never happen. **Test a family** pauses the sea and starts two matched tanks. Choose **Following** for the ungifted prey you are watching or **Last school** for an ungifted participant from a recent sighting. That sample lasts until you change seas or reload.

- **Motion response** picks a promising living swimmer by testing its inherited turn. Watch 16 copies with matching starts on each side. Mute local motion or the position of relatives in one tank and compare how often they travel together. Silver markings identify the largest measured school.
- **Threat response** picks the strongest turn away in a probe. One hunter approaches one swimmer. The second copy loses the dedicated threat cues but can still see the hunter as a neighbour. **New positions** alternates the side of approach. **Free** means alive and outside the jaws.

See [schooling, diversity and descendants](docs/selection.md) for the latest comparison, [schools in mature seas](docs/persistence.md), the [first open-ocean trials](docs/open-ocean.md) and [Nursery and estuary experiments](docs/schooling.md) for earlier experiments.

## Can a brain learn from its species?

Open the world menu and choose **Open Learning ocean**. A new sea starts with one cell. Descendants can evolve up to four extra neurons, lose them again, and vary how much they explore independently of how fast they learn. The usual Open ocean keeps its existing rules.

In the same menu, **Open Species memory** starts a separate experiment. A hatchling can inherit a connection that reads a forecast based on recent meals in its species. The animal still has to evolve a use for that information. Each experiment resumes its own save. **Return to regular sea** takes you back.

Open the field guide and choose **Test a family**. As eligible swimmers appear, try **Second layer**, **Lifetime learning** or **Species memory**. The last comparison starts with **Species only** against **Personal only**. Switch to **Species + self** for the original blend or **Silence forecast** to remove the signal in the second tank. The original sea pauses while you watch.

In 80 independent seas, the species forecast showed no clear advantage over personal experience or a silent connection in the number of descendants. See [the experiments, controls and results](docs/learning.md) for the tests of learning, survival and reproduction.

## How it works

**The ocean.** An enclosed sea, 4800 × 2700, worked out from the world's name and never saved, only rebuilt: a coast all around, islands with shallow aprons, an atoll, shoals, a deep basin and a trench, and fields of boulders. The shallows are sunlit and rich: seagrass meadows, and coral reefs in the warm south; kelp forests grow on the cooler, rocky middle depths; mud lines the deep. Rock and shore are solid, worked out as a distance field, so bodies slide along them, and the gaps between boulders are crevices so narrow that only small bodies fit: deep in one, a creature is nearly invisible, and a small body down in the seagrass is hard to see too. Currents are the curl of a slowly drifting stream function, damped to nothing at the shore, so they run along the coasts, speed up through straits and pile nothing up. Day turns to night: in the dark, eyes see strangers from only half as far (less in the deep), unless they glow, and a little less plankton grows. Vents line the trench; geysers sleep, rumble and burst, scalding what is at their core, throwing everything near them outward and leaving the water rich; and now and then a whale's carcass settles in deep water and leaks meat for scavengers for months, its bones staying long after.

**Living water.** Plants are not pellets but fields that cover the whole sea in 25 px cells. *Plankton* drifts with the current through sunlit water and follows the seasons. *Algae* are fixed to the floor: seagrass, reef turf and kelp in the light, bacterial mats at the vents, slow to grow back once grazed. *Detritus*, the waste and the dead, settles toward the deep and feeds the dark sea. All of it grows from *nutrients*, which eating, waste and decay hand back, vents, upwellings and geysers add, and burial takes away; the budget is nearly closed, and it is what limits life. Growth is limited cell by cell, so food left uneaten in one place never stops growth in another. Kelp and seagrass hide creatures only while their algae stand: grazed bare, they hide nothing.

**Mouths.** A `mouth` gene runs from filtering plankton through scraping algae to sifting detritus, and a specialist beats a generalist at its own food. Filtering pays with size and speed, scraping suits small and middling bodies, sifting is slow and steady. The first cell sits in the middle, on a vent's bacterial mat, so the guilds have to evolve, and they do, in every sea measured.

**Genome.** Body `size` (bigger is slower and hungrier, but can eat more kinds of creature), `sense` range, `diet` from plants to meat, the `mouth`, an internal pulse, the weights of a 72 → 16 → 13 recurrent neural network whose hidden neurons can each be slow (an evolvable leak, so a creature can hold on to what it sensed a moment ago), and genes that all start switched off: `sexual` (how often to look for a mate), an immune type, preferred temperature and comfort-band width, toxin resistance, how much the brain `learn`s during life, `poison`, `armour`, keen `eyes`, and how much of what it eats a grown creature keeps putting into its body (`grow`). Tolerance, learning, defences and keen eyes have upkeep costs; armour also slows.

**Senses (72 inputs):** where there is more of the food it can eat, and how much is here (for a meat-eater, live prey counts too); the nearest neighbour (bearing, distance, size, diet, kinship, glow); the nearest threat and the nearest prey; the kin around it (how many, where their centre is, which way they swim, how bright); when it is ready to breed, the nearest willing mate; its own energy, speed, parasites and two memory cells; the water's warmth relative to its own comfort, its toxicity, and which way each rises; the alarm scent of a wounded or killed relative, and which way it comes from; whether it is in cover, and which way the nearest kelp or bush lies; for a chase, its stamina, which way its prey is moving, and how fast a threat closes in; the smell of food, and which way it gets richer, far beyond sight; how it feels: hurt, how crowded its bush is, and how well fed and how infested its nearest neighbour looks; the nearest loose pebble, and whether it is carrying one; the smell of blood: where a creature of another species was just wounded or killed, and which way; and in the ocean, daylight, depth, the current against its heading, and which way the water gets shallower.

**Choices (13 outputs):** turn, thrust, **sprint**, two memory values fed back next tick, **glow** (a signal neighbours can see), and seven choices: **bite** (eat what it touches), **attack** whoever it touches, **mate**, **give** food to whoever it touches, **clean** parasites off them, **puff** itself up, and **carry** a pebble. New senses start at zero weight and new choices in their old default (bite on, the rest off), so evolution has to discover them.

**Growing up, and growing on.** Creatures are born at 65% of their adult size and grow by spending surplus energy; only the grown breed. The young of every species graze like grazers and take on their adult diet as they grow, as most fish larvae eat plankton, so a young predator does not starve before it is big enough to hunt. A grown creature keeps putting a share of what it eats into its body (its `grow` gene decides how much), up to twice its adult size, and one that eats steadily ages more slowly, living up to three times its natural lifespan; a starving one shrinks, burning the lost mass. The young are the easy prey, and adults can outgrow their predators. Upkeep scales like real animals' (Kleiber: size^1.5), so the bigger a body grows, the more it must eat, and cold hurts small bodies more (Bergmann). Every creature has a nutrition value, its body plus the energy it holds: what a hunter gets from eating it.

**Hunting and escape.** A hunter whose brain chooses to bite first coils: it brakes, bends into an S and takes aim. Then it lunges, at more than twice its top speed but barely able to turn, and its jaws must really reach the prey. A prey that dodges or outruns the lunge gets away; a near miss still tears it. Armour or a thicket can spoil the strike at the last moment. Small prey is sucked in at once. Bigger prey is locked in the teeth where they hit it, by the head, flank or tail, for one and a half to three seconds. It thrashes in bouts, each working the grip looser, and the hunter bites down again in the pauses. Either it tears loose, wounded, or it tires, goes limp, is turned head first and swallowed bit by bit. Until then the hunter is slow and exposed: a hard blow makes it drop its catch, and a hungry rival may seize the other end. Then they pull, until the stronger has it, it tears in two, or it slips away from both. The wounded, and the killed, leave an alarm scent their kin can smell, so one creature's close call can send a whole school fleeing.

**Bodies.** Whatever dies without being swallowed leaves its body, which drifts and is eaten bite by bite by all who gather and like meat. What nobody eats in time falls apart into scraps, which rot.

**A gut.** Meat is digested over time, so a big kill is not wasted, and a hunter with a full gut stops killing. One that lies still saves up to half of its upkeep, so it can wait out the gap between meals.

**Swarms.** A meat-eater can bite a creature bigger than itself. The bite grows with the biter's size, so alone it barely hurts a giant, but many biters together can bring one down, and the carcass feeds them all. Nothing tells creatures to swarm; whether it pays is up to their brains.

**Hiding and ambush.** Kelp forests hide whatever is inside from strangers (they see it only from close by) and slow swimming. A creature that barely moves is hard to see too. So prey can hide or freeze, and a hunter can lie still in cover until prey comes close. Keen eyes, a costly gene, see partly through cover and stillness: a hunter can find hidden prey, and prey can spot a hidden ambusher.

**Bushes (in the ocean, coral heads on the reefs).** Dense thickets on the reefs. Their leaves are solid: nothing passes through a leaf, and the gaps between them are about 7 px wide, so small bodies (and the young of big species) slip in, while big hunters cannot get in at all and have to wait outside. No rule decides who enters; the geometry does. Inside, a stranger sees you only from very close, and if you keep still not even then. The algae in the gaps are sheltered from big grazers, but each bush holds only a few: half full it hides its occupants fully, then less and less, and packed it hides no one and being jammed among the branches hurts. So when a population grows, the food inside runs out, the bushes give their occupants away, and hunger and discomfort push creatures out, where hunters get their chance. Nothing tells anyone to hide or to leave: creatures sense cover, crowding, hunger and threats, and their brains decide. Bushes wither and new ones sprout near food.

**Chases.** A sprint gives a burst of speed from a stamina reserve that lasts a moment and refills slowly; a spent creature is winded until it has caught its breath. Sprinting costs energy and makes turning harder, and small bodies turn faster than big ones, so a zigzag can beat a sprinter.

**Defences.** Poison makes a creature hurt whoever eats or bites it (toxin resistance protects); armour turns away strikes and blunts bites. Both cost upkeep and armour slows, so defended and undefended prey can coexist. A creature can puff itself up, like a pufferfish: it then looks and counts half as big again, too big for a slightly bigger hunter to swallow (a swarm can still bite it), but it swims slowly and burns energy. Loose pebbles lie on the seabed: solid, and any creature can choose to pick one up, carry it and put it down anywhere, so walls and enclosures are possible. Hunters can see a neighbour's glow, so warning colours (and mimics) can evolve if hunters learn to shun glowing prey; at night a glow gives its owner away.

**Gifts.** Occasionally a clutch founds a species with the body and power of a real animal. Gifts work as reflexes and cost upkeep. Most need energy and a rest after use. In new open oceans, a gift can change anatomy or foraging. It supplies no new steering toward kin or away from a hunter. An animal may still deploy ink or leap automatically. Other scenarios and older saves can have inborn social and defensive turns.

| To escape | To hunt | Either |
|---|---|---|
| *Pistol shrimp*: a burst of bubbles startles hunters | *Anglerfish*: a light draws small prey | *Flatfish*: takes on the colours of the floor |
| *Squid*: shoots away on a jet | *Lionfish*: spits venom that slows prey | *Electric eel*: stuns what bites it, numbs what it strikes |
| *Octopus*: vanishes behind ink | *Gulper eel*: sucks prey in | *Jellyfish*: paralyses what touches its tentacles |
| *Bristle worm*: leaves its tail in the jaws | *Dolphin*: finds the hidden by echo | |
| *Hagfish*: chokes the jaws with slime | *Mantis shrimp*: a punch that stuns and cracks armour | |
| *Sea turtle*: withdraws into its shell | *Swordfish*: strikes from farther away | |
| *Flying fish*: leaps out of the water | | |

**Lean times.** The bodies of the dead are meat, worth most to meat-eaters, and rot after a while. A starving creature's upkeep slows. Only hunger can turn a creature on its own kind: below a fifth of its energy, any creature, even a grazer, may eat a smaller member of its own kind if its brain says bite. A meal of its own kind is worth 60% as much and passes on its diseases.

**Sex.** Broadcast spawning, as in most marine life: a creature "in the mood" is fertilised by a willing, fertile close relative within reach, and partners share the cost of the young. The child's brain is crossed over neuron by neuron, so a mutant breeding with a non-mutant passes on about half of its changes. Looking costs nothing: without a partner, it splits alone. Sexual species split only when part of the population can no longer interbreed with the rest.

**Parasites and plagues.** Endemic parasites spread by touch; each strain is adapted to an immune type and adapts to new hosts, so common types carry the heaviest burden. Crowded, dominant species also risk plagues aimed at their commonest immune type. A plague weakens more than it kills: the sick cannot breed until they recover and lose about a third of their reserves, and survivors are immune for a while.

**Cooperation and competition, by choice.** In new open oceans, hunters can struggle to single out a target among similar moving bodies of any species. A moving animal also shelters water to its sides and behind it. Any swimmer there can save effort in rough water. Earlier seas keep their original rules. The brain also makes social decisions. For instance, a starving creature may eat a smaller one of its own kind or spare it (it can tell kin from strangers), any creature may attack whoever it touches (it costs energy and feeds nobody, but the loser may die; a fight favours the bigger body, so a small attacker barely scratches a big one), give food to anyone (wasted on the well fed), or pick parasites off others and eat them, like cleaner fish. Swarms of small hunters can still bring down a giant. Whether any lineage does these things is up to evolution.

**Environment.** Rich places move, so staying put stops paying: vents wax and wane over long cycles and wander along the trench; blooms drift through open water (one of them a krill swarm: big, rich food that only large mouths eat well); upwellings well up at their own time of year; and geysers erupt, each on its own rhythm: what is at the centre dies, the water turns hot for a while, and nutrients pour out around it and slowly fade. Creatures can smell where food is richer, far beyond sight. Bodies push each other apart, the heavier giving way less. Temperature varies across the water (vents are hot, the deep is cold, the ocean's south is warmer than its north; seasons shift the shallows most). Toxic seeps drift, swell and fade, and some are permanent brine pools. Water outside a creature's comfort band, or toxic water, drains energy; the young of stressed parents mutate more; toxins build up in bodies and poison predators that eat them.

**Learning.** A creature whose `learn` gene allows it wobbles its turning, swimming, sprinting and biting a little, and nudges the connections behind each wobble toward what worked: food is good; toxins, heat, cold, poisonous meals, parasites and a predator's near miss are bad. Changes to a swimmer’s own weights never enter inherited DNA. In the optional Species memory experiment, hatchlings can also receive a separate estimate from other members’ observations.

**Speciation.** A clone line that drifts far from its species' founder starts a new species; a sexual species splits when it stops interbreeding. Every new species gets a colour and a generated binomial name (*Trydrax stellata*, *Geuxogia stellata*…).

## How it looks, and why

The sea should be pleasant to look at for a long time. The research on what people find smooth, calm and beautiful, with how strong each piece of evidence is, became seven rules in [docs/feel.md](docs/feel.md). In short: nothing jumps, the world is slow and life is quick, every effect marks a real event, and panels get out of the way.

- **Motion.** The simulation sends snapshots; the page plays them back slightly late, blended for the exact moment of each frame, at the screen's own refresh rate. The camera and panels move like critically damped springs: they answer at once and never overshoot.
- **Fish.** A wave travels down each body with the measured shape of real swimmers, and the tail beats once per two thirds of a body length swum, so tails never slip through the water.
- **Light.** Caustics are traced: a sheet of light passes a surface of real water waves, each ray is bent, and the floor is bright where rays crowd together.
- **Colour.** Species colours have equal perceived lightness (OKLCH), so no species glares and none sinks into the water.
- **Slower machines** get less detail before they get fewer frames, and without WebGL2 there is a simpler picture. The system's reduced-motion setting is honoured.

## Tuned by experiment

The rules weren't guessed. Each mechanic was measured headlessly over many seeds against a control world where it is switched off, and several plausible versions were rejected because the numbers said no:

| change | measured effect |
|---|---|
| plagues on dominant species | effective species 4.7 → 5.6, top species' share 41% → 33% |
| prey sense + predator satiation | predators that steer toward prey ~0% → 53%; overshoot crashes 3/8 → 1/8 seeds |
| life from a single cell | 10/10 worlds take off (100 creatures by tick 670–1,740), no collapses (random soup: 2/10 hit the floor); predators evolve from grazers by tick 20k |
| sex (broadcast spawning, shared costs, free search) | sexually born young ~8% more prolific than clones; over 300k ticks sex takes hold in some worlds, not others |
| *rejected:* seekers must meet; partners give genes for free; failed searches cost time; loose partner limits | each made the sexual gene a dead end, selected below neutral drift |
| cooperation | creatures pack 2.5× tighter; with the first, stronger packs, species diversity halved (8.7 → 4.5), so packs were weakened |
| environment (temperature, toxic seeps) | effective species 6.0 → 10.2, 20% more speciation; prey in seeps eaten ~15% less; heat near food-rich vents tolerated rather than avoided |
| learning by exploration | learning gene no longer selected against (plain Hebbian learning: neutral or selected away); still no clear advantage, even with red tides |
| simulation in a Web Worker, inlined neighbour loops | browser max speed ~280 → ~404 ticks/s; the page stays smooth |
| compact, compressed saves in IndexedDB | 2.1 MB → 1.2 MB of JSON at 120k ticks; stored gzip-compressed (45 KB for a 195 KB pool); no more full storage |
| bounded species memory | 6–9k species records after 800k ticks → at most 800 |
| plankton blooms in open water | creatures crowding the vents 67% → 55%; population 178 → 232 |
| new diet trade-off (meat ∝ diet^1.6) | keeps part-time hunters from crashing the bloom ecology (old rules: 7/8 worlds fell below 40); specialist predators stayed rare |
| growing up (born at 65%, growth costs energy) | adult body size rose over time (3.0 → 3.6 by 100k ticks; flat at 3.25 before); at a higher growth cost, adults evolved smaller instead |
| strikes that can fail + alarm scent | fleeing among grazers 50% → 65%; fleeing alarm scent evolved in 44% of creatures; when misses gave the attacker nothing (and strikes landed less often), specialist predators faded to 1% |
| scavenging, torpor, cannibalism | predators starve far less often; cannibal meals happen in lean times; specialist predators are still rarer than before these changes (1.7% vs 3.9%) |
| bigger ocean, krill swarms, body collisions, swarm bites | population +23%, wider spread of body sizes (biggest adults 7.0 → 8.5), predators 2% → 3%; species did not rise by themselves (15.0 → 14.7) |
| cover, stillness, sprinting, poison, armour, chase senses | established species 15.0 → 23.1 (peaks 47 → 53); aiming ahead of prey (39% of hunters), shunning glowing prey (45%) and hiding in kelp (29% of grazers) evolved in all 8 worlds, sprinting from danger in 7; ~56 ambushes and ~390 sprint escapes per world |
| *rejected:* agility at full strength (small bodies turning up to 35% faster) | adults shrank to the minimum size and specialist predators fell to 1.4% |
| *rejected:* the original ocean size with all of the above | fewer species (20.9 vs 23.1) and small adults (2.7 vs 3.5), for half the simulation cost |
| drawing capped at ~60 frames a second, glow sprites, batched plankton and dots | a 165 Hz screen made the page repaint 165 times a second, keeping the GPU busy; now at most ~60, at 1–2.5 ms each. The fuller ocean simulates ~290 ticks/s at max speed (the previous release: ~800, with a third of the creatures) |
| food from events, the smell of food, solid-leaf bushes, social choices, growing as they eat, hunger cannibalism, puffing, pebbles | established species 23.1 → 33.7 (peaks 53 → 65), effective species 23.9 → 37.4 (8 seeds × 100k ticks); following the smell of food (55% of creatures), hiding (31%), fighting (20%), carrying pebbles (17%) and leaving crowded bushes (15%) spread on their own; a quarter of all creatures live in bushes, where the kill rate is a third lower; but specialist predators fell from 2.6% to 0.1% and adults shrank from 3.5 to 2.3 |
| *finding:* why hunters vanished and bodies shrank | no single feature: switching off the bushes, food events, the smell, the social choices, the kin reflex, growth, defences or cannibalism one at a time changed nothing; only switching off nearly all of them together brought bodies back (3.4). Senses that are always on cost hunters most (how fed a neighbour looks: specialist predators 2.6% → 1%), so they now work only up close |
| *rejected:* a fixed share of every meal into growth | everyone grew at once and whole populations starved; it is an evolvable gene now (it evolved down to ~1.5%: being small pays in this world) |
| *rejected:* ink clouds | squirted ~4,500 times per world, covering the pool in dark spots |
| the smell of blood, keen eyes (a costly gene), no slowdown from bumping into pebbles and leaves, fights that favour the bigger body | on their own, no measurable change (specialist hunters 0.1–0.3%, adults 2.4; 6 seeds × 60k ticks); kept as natural tools: following the smell of blood evolved in a quarter to four fifths of hunters |
| *finding:* switching features on one at a time, from all off | bushes alone cut specialist hunters from 0.4% to 0.1% and adults from 2.76 to 2.30, and the open social rules alone cut hunters to 0.1%; every other feature was neutral or helped (puffing: adults 3.36; pebbles: 3.14) (6 seeds × 60k) |
| *finding:* who eats the hunters | in one world, 270 of the 341 meat-eaters that were eaten were eaten by their own kind; in some worlds fights killed more creatures than hunting did |
| eating its own kind only when hunger forces it (below a fifth of its energy), for every creature | creatures that eat meat 4% → 14%, specialist hunters 0.5% → 0.8% (4 seeds × 60k) |
| half as many bushes (15), each as rich as before | a seventh of all plankton grows in bushes instead of a quarter |
| *finding:* where the release's big bodies and hunters came from | a few worlds: in one, a giant omnivore lineage took over (adults 8.7) and only 6 species were left; at 100k ticks hunters made up 1% or more in 6 of 8 release worlds, which had 6–28 species; the other two had 34–36 |
| *rejected:* the vents back to half of all plankton | no change at 100k ticks (hunters 0.6% vs 0.7%, adults 2.4 either way), and less reason to migrate |
| all of this round | at 100k ticks (the same 5 seeds): specialist hunters 0.06% → 0.7% (one world above 1%), 14% of creatures eat meat; established species 33.6 → 28.6 (the release: 23.0); adults unchanged at 2.4 |
| *rejected:* fights that hurt both sides (the one attacked hits back, harder the bigger it is) | fights fell by 40–60%, but specialist hunters stayed at 0.4–0.6% (0.6% without it) and adults at 2.5 (7 seeds × 100k); creatures kept picking on bigger foes as often as before (half of all fights). When the attacker took back part of its own blow instead, hunters fell to 0.2% |
| *finding:* who fights whom | 86% of fights are grazers fighting grazers, a third of them within their own species; hunters take part in under 1% of fights, and 7% of hunters die in one. With fights switched off, specialist hunters were 0.8% against 0.7% (10 seeds × 100k; 4 seeds had suggested 1.4%, all from one world): fights are not what keeps hunters rare |
| *finding:* hunters, bigger bodies and fewer species go together | across 41 worlds at 100k ticks, the share of meat-eaters tracks the number of species (r = −0.88) and body size (r = +0.65), not the number of fights (r = +0.03). A world either grows a meat-eating guild, which thins out the species (24 on average where a fifth or more eat meat) and makes bodies a little bigger, or stays a diverse pool of small grazers (34 species where under a tenth eat meat) |
| the ocean (an enclosed sea: shores, islands, depths and habitats, crevices, currents along the coasts, day and night, geysers, whale falls, six new senses) | against the classic pool at 100k ticks (10 seeds each): established species 29.9 → 39.5, effective species 34 → 48.5, specialist hunters 0.7% → 3.0% (worlds with 1% or more: 3 → 6 of 10), creatures that eat meat 12% → 15%, bodies of size 5 or more 0.4% → 1.2%; species keep more to their own habitats (their centres drift 1580 → 1160 px per 10k ticks). Hunters and diversity no longer trade off as hard: the varied sea has room for both. One world in ten was taken over by hunters (17% of creatures, 18 species) and dipped below 40 creatures before recovering |
| *finding:* the ocean's cost | 13 µs per creature per tick against 14 in the classic pool; a grown sea holds ~450–550 creatures (6 ms a tick), the pool ~350–450 |
| *fixed:* feeding switched off the sea's own plankton | natural plankton only grows while the sea holds less than its cap, and the Feed tool ignored the cap, so a big enough pile of fed plankton stopped growth everywhere else; now only the sea's own plankton counts, and fed plankton decays after a few thousand ticks if nothing eats it. (Heavy feeding of a young sea still brings a boom and a hard crash, ~2000 → ~250, as the extra mouths starve) |
| gentler plagues | a plague drains a third of a body's reserves over its course instead of nine tenths (the sick still cannot breed): over 10 seeds × 100k, established species 39.5 → 41.7, and the one world hunters had taken over (17% of creatures, 18 species) no longer was (2.3%, 25 species); specialist hunters 3.0% → 1.3% on average, median 1.6% → 1.3% |
| bigger, quicker brains (16 hidden neurons instead of 10, each able to evolve to be slow; learning also on sprinting and biting) and young that graze (measured together) | established species 41.7 → 44.2, effective species 52 → 63, adults 2.57 → 2.62 (10 seeds × 100k); three times as many predator species arose (17 → 52 over 4 seeds × 60k) and earlier (from tick 13k instead of 19k), but they still die out within ~2,000 ticks, half of dead hunters eaten by bigger meat-eaters, and specialist hunters stayed at a median 1.25%. The brain costs the same per thought (~2 µs: silent senses are skipped, and each creature keeps its sense weights laid out for one tight loop); a whole tick costs ~5% more per creature |
| *finding:* do predators really die out? | yes, and they look shorter-lived than they are: in 8 worlds (ticks 10k–80k) at least 3 hunters were alive only 22–56% of the time, 2–6 on average, and hunters vanished and evolved again 2–11 times per world. While they last, a hunting line can go on for up to 27,500 ticks, but its species name changes every ~2,000 ticks; the chronicle now says when a species' line lives on in a descendant instead of calling it extinct |
| *rejected:* the full value of a kill for specialist hunters (meat worth diet² instead of 0.8 × diet^1.6) | hunters 1.2% → 0.9% on average, established species 38.6 → 32.9, and one world of seven nearly died out (7 seeds × 100k) |
| *rejected:* keener eyes at night (0.65 of the daylight range instead of 0.45), alone and with plagues deadlier for species that crowd the sea | hunters doubled (median 0.8% → 1.4–1.7%; worlds with 1% or more 2 → 5 of 7) and bodies grew (2.75 → 2.99), but darkness is a refuge for prey: without it one world was eaten bare (hunters 63% of creatures, then about 20 creatures in all), and with the plague brake it still crashed to ~120 creatures and 10 species. A plague scaled to crowding would also have been deadly again in young seas, where one species is nearly everyone |
| **living fields** (plankton, algae, detritus, nutrients), the mouth gene, food refuges, guts, cheap resting, barrens, a prey sense and rare leaps in diet, thinking every second tick | against the build before, the same 10 seeds × 100k ticks: seas that fell below 100 creatures after tick 20k 3 → 0 of 10; seas with 3 or more hunters alive at least 80% of the time 1 → 10; seas with three plant-eating guilds of at least 8% each 0 → 10; swings of the population over the last 20k ticks, median 0.30 → 0.17; established species 44 → 82; hunters 0.4% → 4.0% of creatures; mean population 380 → 860 (two of the old seas had all but died) |
| *missed:* bigger bodies | a tenth of creatures at size 5 or more was the goal; only 1 sea of 10 got there (90th percentile 3.4 → 4.2, the biggest 5.1 → 7.2) |
| *finding:* why a sea could die and stay dead | the cap on food was one number for the whole sea: plankton nobody was near filled it, and nothing grew anywhere, not even at the vents. Growth is now limited cell by cell |
| exact speedups (scanning only the cells the sense circle touches, grids for scents and cover, only living species), fields instead of pellets, thinking every second tick | 45.5 → 13.7 µs per creature per tick (slices of the two builds taken in turns on the same machine), so a sea with nearly twice the creatures costs about half as much per tick |
| *rejected:* strikes that are harder the nearer the prey is to the hunter's own size | hunters lasted no longer with it (4 seeds × 60k) |
| playback between snapshots, drawing on the GPU | frame-to-frame jitter in a creature's speed 0.26 → 0.03 and in its turning 1.55 → 0.16; frames in which a moving creature stands still 2.9% → 1.2%; 55 → 165 frames a second on a 165 Hz screen, with 3.7 → 1.1 ms of drawing work on the processor (part of the lower jitter comes from the shorter frames) |
| *rejected:* discarding weak blooms' plankton | lost ~11% of all food; worlds died out (found by switching changes off one at a time) |
| *rejected:* red tides by default; a higher species threshold | some worlds died out with no gain in learning; species lived no longer, there were just fewer |
| *rejected:* 8 founding lineages; cached ocean current | more crashes and less diversity; ~1% approximation error starved more worlds |
| strikes that must really reach their prey, prey held and swallowed bit by bit, bodies eaten bite by bite | against the release before it (10 seeds × 100k): specialist hunters the same (4.0% → 3.8%, never gone for long in any sea), all who eat meat 15.6% → 7.6% of creatures (two seas had over 30% before, none now), living species 82 → 91, population 860 → 912, kills 7,850 → 6,170 per sea; 2–5% more computing per creature on the same seas |
| prey locked in the teeth for 1.5–3 s, struggling in bouts, with rivals pulling at it; meat worth its full energy (was 80%) | 4 seeds × 60k: hunting got rarer, kills about 3,650 → 1,720 per sea and meat-eaters 12% → 6% of creatures (they swing widely between seas); without the richer meat only 600–900 kills; population 806 → 956, species per sea 56–93 → 63–88, hunters present in at least 93% of samples in every sea |

## Running locally

There is no build step and no dependencies. Serve the folder with any static file server:

```sh
python -m http.server 8000
# open http://localhost:8000
```

The simulation core (`src/sim.js`) has no DOM code, so it also runs headless in Node:

```sh
npm test        # long-run ecology check + feature tests (save/load, determinism,
                # DNA codes, brain migration, reefs, meteors, single origin, learning,
                # and the ocean: bounds, shores, crevices, currents, day and night, geysers, whale falls)
npm run bump    # refresh the modules' version tags before a release
```

In the browser console, `tidepool.world` is the page's mirror of the simulation (which itself runs in a Web Worker); `tidepool.engine` sends it commands.

## Code map

```
src/
  sim.js      world, genomes, senses, physiology, sex, parasites, cooperation,
              environment, learning, speciation, scenarios, save/load (pure logic)
  brain.js    the recurrent neural network (+ migration of older brains)
  circuits.js optional second layer, inheritance and DNA validation
  experience.js food forecasts from recent observations within a species
  probe.js    brain probing: instincts from synthetic test situations
  names.js    pseudo-Latin species names
  terrain.js  the seascape from the seed: depth, habitats, distance field, crevices, currents
  fields.js   the living water: plankton, algae, detritus and nutrients
  motion.js   smooth playback between snapshots; springs
  render.js   the camera, the followed creature's marks and the chart frame (and the simpler
              picture for machines without WebGL2)
  scene-gl.js everything alive on the GPU: fish, plants, coral, vents, wakes, bloom, portraits
  gift-fx.js  what gifts look like at work: bubbles, shocks, ink, slime, splashes
  shaders.js  its shaders: swimming bodies, light rays, sprites
  ocean-gl.js the sea floor and water: habitats, relief, surf, day and night
  color.js    species colours of equal perceived lightness
  bodies.js   creature bodies as jointed chains
  almanac.js  the sun and moon dial
  fieldguide.js the species plates
  nature.js     what each gifted line is born knowing
  gift-fx.js    gifts at work: ink, sparks, slime, splashes
  phone.js      phones: the strip of species, the card of the one you follow, sheets and swipes
  minimap.js  the whole sea at a glance
  charts.js   river, tree, trait drift, instincts, brain visualiser
  sound.js    generative WebAudio soundscape
  host.js     runs the World, answers the page with snapshots, saves the pool
  worker.js   hosts the simulation in a Web Worker
  view.js     the page's mirror of the world, and the engine that talks to the host
  store.js    IndexedDB + gzip saves
  main.js     input, frame loop, panels, layers, the world sheet, chronicle, tutorial
test/
  headless.mjs  long-run ecology check
  schools.mjs, nursery.mjs, invasion.mjs  detector, paired tanks and lineage control tests
  evasion.mjs, open-ocean.mjs  matched hunts, neutral origin, inheritance and sightings
  features.mjs  feature and persistence tests, in parallel (or one part by name)
  bodies.html   a page of creature bodies, for working on how they look
tools/
  bump.mjs      fresh module versions for a release
  measure.mjs   many seas at once, with a table of ecological measures
  open-ocean.mjs   observe one full sea and challenge selected families
  families.mjs     compare descendants in matched copies of a sea
  lock.mjs         replay the same approaches under three aiming rules
  rewind.mjs       replay a real group with one sense muted
  holdout.mjs      sample before probing and test against mirrored approaches
```

---

Designed and built start to finish by Claude (Anthropic's AI) with complete creative freedom: the idea, the ecology, the experiments, and every line of code. MIT licensed.

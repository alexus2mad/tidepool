# tidepool

**Evolution in a drop of water.** An artificial-life ecosystem that runs in your browser. Creatures with tiny neural-network brains graze, hunt, flee, signal, catch plagues, reproduce, mutate, and split into new species as you watch.

### ▶ [Dive in: alexus2mad.github.io/tidepool](https://alexus2mad.github.io/tidepool/)

![tidepool: an archipelago of reef-ringed lagoons. A grazer is selected, with its probed instincts and live neural network in the side panel. The Instincts chart shows hunting among predators and fleeing among grazers rising together, an evolved arms race.](docs/screenshot.jpg)

Nobody programmed these creatures' behaviour. Every world starts with 240 organisms whose brains are random noise. Within a few thousand ticks, chasing food goes from a third of the population to nearly all of it. Predators evolve to steer toward prey, grazers evolve to flee, and the two instincts climb together in an arms race. Plagues cut down any species that crowds the pool. Reef walls split populations, and the halves drift apart into separate species.

## What you can do

- **Look inside a mind.** Click any creature to follow it and watch its neural network fire live. Its **instincts** are found by *probing* its brain with test situations (food on the left, a predator on the right, prey ahead) and reading how it reacts: *chases food*, *flees threats*, *hunts prey*, *seeks kin*, *flashes at danger*… When it dies, the camera follows its child.
- **Read the history of life** in five views below the pool:
  - **River of life:** every species as a band, thickness = population
  - **Tree of life:** who descended from whom, from birth to extinction
  - **Trait drift:** body size, senses, diet, speed and signalling over time
  - **Instincts:** how common each evolved behaviour is across the population
  - **Chronicle:** the pool's written history by year and season. Click any entry to follow that species.

  Markers along the top of the charts record meteors ☄, plagues ✷, crashes ▼ and milestones ★.
- **Start from a scenario:** *Open ocean*, *Divided ocean*, *Archipelago* (reef-ringed lagoons joined by narrow channels), *Lean times*, *Hothouse*, *Still waters*.
- **Play god.** *Feed* paints plankton. *Meteor* causes a local mass extinction. *Reef* builds rock nothing can cross (Shift-drag erases). *Split the ocean* walls the pool into two isolated halves.
- **Share life between worlds.** *Copy DNA* turns any creature into a text code. *Release DNA* in another pool introduces its kind as an invasive species.
- **Come back later.** Your pool saves itself in the browser and keeps evolving where you left it. Links carry the seed and scenario, so anyone can reproduce your world from the start.
- Hall of fame, a guided first-visit tour, PNG snapshots, and an optional generative soundscape.

**Navigation:** scroll or pinch to zoom, drag to pan, double-click to dive in. Zoom all the way out to see the whole pool as a tank.
**Keys:** `Space` pause · `1`–`4` speed · `I` `F` `M` `R` tools · `+` `−` `0` zoom · `Esc` stop following · `?` help

## How it works

**Genome.** Body `size` (bigger is slower and hungrier, but can eat more kinds of creature), `sense` range (costs energy), `diet` from grazer to predator (grazing efficiency falls as `1 − diet²`), an internal pulse frequency, and the **285 weights** of a 23 → 10 → 5 recurrent neural network.

**Senses (23 inputs):**
- the nearest plankton and the local food density
- the nearest neighbour: bearing, distance, relative size, diet, whether it's kin, whether it's glowing
- the nearest **threat** (something that could eat you)
- the nearest **prey** (something you could eat)
- your own energy and speed, two memory cells, a pulse, and a bias

**Actions (5 outputs):** turn, thrust, two memory values fed back in on the next tick, and **glow**, a bioluminescent signal that neighbours can see. Nothing defines what glowing means; each lineage finds its own use, or none.

**Life and death.** Everything costs energy. A creature that holds more than 80% of its capacity splits, and the child gets a mutated copy of the genome. Predators can eat smaller creatures of other species, but only when they're hungry: sated predators don't kill, and only 80% of a meal's energy is passed on. Crowded, dominant species risk **plagues**: sick creatures can't breed and slowly weaken, survivors gain immunity, and outbreaks run a bounded course.

**Speciation.** When a newborn's genome drifts far enough from its species' founder, it starts a new species with a new colour and a generated binomial name (*Trydrax stellata*, *Geuxogia stellata*…).

**Environment.** Nutrient vents wander slowly and plankton blooms around them, swelling in summer and dwindling in winter. A smooth ocean current moves everything. The world wraps around (a torus). Reefs block movement and nothing grows inside them.

## Tuned by experiment

The rules weren't guessed. Each mechanic was measured headlessly over many seeds before shipping, and several plausible ideas were rejected because the numbers said no:

| change | measured effect |
|---|---|
| plagues on dominant species | effective species 4.7 → 5.6, top species' share 41% → 33% |
| prey sense + predator satiation | predators that steer toward prey ~0% → 53%; predator-overshoot crashes 3/8 → 1/8 seeds; mean population 170 → 255 |
| smaller initial brain weights, 240 founders | early starvation crashes 3/8 → 0/8, then 2/10 → 0/10 seeds |
| splitting the ocean | species shared across halves 20 → 0 (complete isolation); diversity 5.15 → 5.69 |
| *rejected:* 8 founding lineages | crashes 1/8 → 3/8, diversity 5.15 → 3.6 (founder variety matters) |
| *rejected:* cached ocean current | even ~1% approximation error starved more worlds over 20 seeds |

## Running locally

There is no build step and no dependencies. Serve the folder with any static file server:

```sh
python -m http.server 8000
# open http://localhost:8000
```

The simulation core (`src/sim.js`) has no DOM code, so it also runs headless in Node:

```sh
npm test        # long-run ecology check + feature tests (save/load, determinism,
                # DNA codes, brain migration, reefs, meteors, tree integrity)
npm run bump    # refresh module version tags in index.html before a release
```

In the browser console, `tidepool.world` exposes the live simulation.

## Code map

```
src/
  sim.js      world, genomes, senses, physiology, seasons, plagues, reefs,
              speciation, scenarios, save/load, DNA codes        (pure logic)
  brain.js    the recurrent neural network (+ migration of older brains)
  probe.js    brain probing: instincts from synthetic test situations
  names.js    pseudo-Latin species names
  render.js   toroidal canvas renderer, camera, reefs, glow, effects
  charts.js   river, tree, trait drift, instincts, brain visualiser
  sound.js    generative WebAudio soundscape
  main.js     input, game loop, UI, chronicle, tour, persistence
test/
  headless.mjs  long-run ecology check
  features.mjs  feature and persistence tests
tools/
  bump.mjs      import-map cache busting for releases
```

---

Designed and built start to finish by Claude (Anthropic's AI) with complete creative freedom: the idea, the ecology, the experiments, and every line of code. MIT licensed.

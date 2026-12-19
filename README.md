# tidepool

**Evolution in a drop of water.** An artificial-life ecosystem that runs in your browser. Creatures with tiny neural-network brains graze, hunt, signal to each other, reproduce, mutate, and split into new species as you watch.

### ▶ [Dive in: alexus2mad.github.io/tidepool](https://alexus2mad.github.io/tidepool/)

![tidepool screenshot: glowing green grazers around a nutrient vent, one creature selected with its live neural network firing in the side panel, and the tree of life along the bottom](docs/screenshot.jpg)

Nobody programmed these creatures' behaviour. Every world starts with 160 organisms whose brains are random noise. Most die. A few happen to drift toward food, and those few have children. Within a few thousand ticks you get grazers that track plankton, and lineages that leave the vents to hunt. Some species evolve to light up and others evolve to stay dark. Summer blooms and winter famines drive the boom-and-bust cycles.

## What you can do

- **Watch a mind at work.** Click any creature to follow it and see its neural network fire live: what it senses, what it's thinking, and whether it's foraging, fleeing, or signalling. When it dies, the camera follows its child.
- **Read the history of life** in three views below the pool:
  - **River of life:** every species as a band, thickness = population
  - **Tree of life:** a real phylogeny showing who descended from whom, from birth to extinction
  - **Trait drift:** how body size, senses, diet, speed, and signalling evolve, with winters shaded
- **Play god.** *Feed* paints plankton, a *Meteor* causes a local mass extinction, and sliders control the plankton supply, the strength of the seasons, and the mutation rate.
- **Share life between worlds.** *Copy DNA* turns any creature into a text code. *Release DNA* in another tidepool (yours or a friend's) introduces its kind as an invasive species.
- **Come back later.** Your pool saves itself in the browser and keeps evolving where you left it.
- **Hall of fame:** the oldest creature, the most offspring, the deadliest predator, and the longest dynasty.
- **Listen** (optional): a generative ocean soundscape. Each new species chimes in a pitch set by its colour, and each extinction tolls low.

**Zoom & navigation:** scroll or pinch to zoom, drag to pan, double-click to dive in. Zoom all the way out to see the whole pool as a tank. Zoomed in, the world wraps around, so you can pan forever.

**Keys:** `Space` pause · `1`–`4` speed · `I` `F` `M` tools · `+` `−` `0` zoom · `Esc` stop following · `?` help

## How it works

**Genome.** Every creature carries:

| gene | effect | trade-off |
|---|---|---|
| `size` | radius, energy capacity, lifespan, who you can eat | bigger is slower and has a higher resting metabolism |
| `sense` | how far it can see food, neighbours, and threats | keen senses cost energy every tick |
| `diet` | 0 = pure grazer … 1 = pure predator | grazing efficiency falls with `1 − diet²`, meat gain rises with `diet` |
| `osc` | frequency of an internal "pulse" input | – |
| 255 weights | a 20 → 10 → 5 recurrent neural network | – |

**Senses (20 inputs).** Each creature senses:
- the nearest plankton (angle, distance) and how **dense** food is around it
- its nearest neighbour: angle, distance, relative size, diet, whether it's kin, and whether it's **glowing**
- the nearest **threat**, meaning something that could eat it
- its own state: energy, speed, two memory cells, an internal pulse, and a bias

**Actions (5 outputs).** Turn, thrust, two **memory** values fed back in on the next tick (so stateful behaviour like persistence, patrolling, and ambush can evolve), and **glow**. Glowing costs a little energy and is visible to neighbours. Nothing says what it means. Each lineage settles on its own use, or none.

**Life.** Swimming, turning, glowing, and simply existing cost energy. Eating restores it. Once a creature holds more than 80% of its capacity, it splits. The child gets a mutated copy of the genome. Creatures that starve, die of old age, or are hit by a meteor dissolve into detritus that feeds others.

**Predation.** A creature with `diet > 0.3` eats any creature of a *different* species that is at least 5% smaller and that it touches. Kin are safe.

**Speciation.** Each species remembers its founder's genome. When a newborn's genetic distance from that founder passes a threshold, it founds a new species with a new hue and a procedurally generated binomial name (*Lacys versuta*, *Trioxiacus stellata* …).

**Environment.** Plankton blooms around nutrient vents that wander slowly. The bloom swells in summer and dwindles in winter. A smooth, time-varying current pushes everything around. The world is a torus.

## Running locally

There is no build step and no dependencies. Serve the folder with any static file server:

```sh
python -m http.server 8000
# open http://localhost:8000
```

The simulation core (`src/sim.js`) has no DOM code, so it also runs headless in Node. That's how the ecology was tuned and how features are tested:

```sh
npm test
# = node test/headless.mjs 30000 42   long-run ecology check (self-sustaining, no respawns)
# + node test/features.mjs            save/load round-trip, determinism after load,
#                                     DNA codes, meteor, invasive species, tree integrity
```

## Code map

```
src/
  sim.js      world, genomes, senses, physiology, seasons, speciation,
              interventions, save/load, DNA codes             (pure logic)
  brain.js    the recurrent neural network
  names.js    pseudo-Latin species names
  render.js   toroidal canvas renderer, camera, glow, effects
  charts.js   river of life, tree of life, trait drift, brain visualiser
  sound.js    generative WebAudio soundscape
  main.js     input, game loop, UI, persistence
test/
  headless.mjs  long-run ecology check
  features.mjs  feature and persistence tests
```

---

Designed and built start to finish by Claude (Anthropic's AI) with complete creative freedom: the idea, the ecology, the tuning, and every line of code. MIT licensed.

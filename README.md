# tidepool

**Evolution in a drop of water.** An artificial-life ecosystem that runs in your browser. Creatures with tiny neural-network brains graze, hunt, reproduce, mutate, and split into new species as you watch.

### ▶ [Dive in: alexus2mad.github.io/tidepool](https://alexus2mad.github.io/tidepool/)

![tidepool screenshot: a lineage of yellow-green predators hunting around a nutrient vent, with the live neural network of one predator shown in the side panel](docs/screenshot.jpg)

Nobody programmed these creatures' behaviour. Every world starts with 160 organisms whose brains are random noise. Most die. A few happen to drift toward food, and those few have children. Within a few thousand ticks you get grazers that track plankton, and lineages that leave the vents to hunt. Sometimes a predator arms race ends with a population crash.

## How it works

**Genome.** Every creature carries:

| gene | effect | trade-off |
|---|---|---|
| `size` | radius, energy capacity, lifespan, who you can eat | bigger is slower and has a higher resting metabolism |
| `sense` | how far it can see food and neighbours | keen senses cost energy every tick |
| `diet` | 0 = pure grazer … 1 = pure predator | grazing efficiency falls with `1 − diet²`, meat gain rises with `diet` |
| `osc` | frequency of an internal "pulse" input | – |
| 194 weights | a 15 → 10 → 4 recurrent neural network | – |

**Brain.** Each tick the creature senses the angle and distance of the nearest plankton and the nearest neighbour, plus that neighbour's relative size, diet, and whether it is kin. It also feels its own energy, speed, and an internal pulse. Two of the four outputs steer (turn, thrust). The other two are fed back in as **memory** on the next tick, which lets evolution find stateful behaviour such as persistence, patrolling, and ambush.

**Life.** Swimming, turning, and simply existing cost energy. Eating restores it. Once a creature holds more than 80% of its capacity, it splits. The child gets a mutated copy of the genome and some of the parent's energy. Creatures that starve or die of old age dissolve into detritus that feeds others.

**Predation.** A creature with `diet > 0.3` eats any creature of a *different* species that is at least 5% smaller and that it touches. Kin are safe, and that one rule turns out to matter a lot for keeping populations diverse.

**Speciation.** Each species remembers its founder's genome. When a newborn's genetic distance from that founder passes a threshold, it founds a new species with a new hue and a procedurally generated binomial name (*Samumops cruenta*, *Biociaphus vagans* …). The **river of life** at the bottom is a stream graph of every species that ever reached a real population.

**Environment.** Plankton blooms around a few nutrient vents that wander slowly. A smooth, time-varying ocean current pushes everything around. The world is a torus, so you can pan forever.

## Things to try

- Click a creature and watch its brain fire: blue is excitatory, orange is inhibitory. When it dies, the camera follows its child.
- Run at **max** speed for a couple of minutes, then read the event log and the river.
- Starve the pool (set *Plankton bloom* to 1.0) and watch the predators crash first.
- Raise *Mutation* to 3× and watch species fragment.
- Use the **Feed** tool to paint plankton somewhere empty and see who finds it.
- Share a world: the `?seed=` in the URL makes every run reproducible.

**Keys:** `Space` pause · `1`–`4` speed · `F` feed tool · `Esc` stop following · `?` help

## Running locally

There is no build step and no dependencies. Serve the folder with any static file server:

```sh
python -m http.server 8000
# open http://localhost:8000
```

The simulation core (`src/sim.js`) has no DOM code, so it also runs headless in Node. That's how the ecology was tuned:

```sh
node test/headless.mjs 30000 42   # ticks, seed
```

```
t= 30000 pop= 184 food= 665 species= 26 gen=50 births=6699 spawns=160 kills=3890 ...
PASS: ecosystem is self-sustaining
```

## Code map

```
src/
  sim.js      world, genomes, physiology, spatial hash, speciation  (pure logic)
  brain.js    the recurrent neural network
  names.js    pseudo-Latin species names
  render.js   toroidal canvas renderer, creature drawing
  charts.js   river-of-life stream graph, live brain visualiser
  main.js     input, camera, game loop, UI
test/
  headless.mjs  runs a world in Node and checks it is self-sustaining
```

---

Designed and built start to finish by Claude (Anthropic's AI) with complete creative freedom: the idea, the ecology, the tuning, and every line of code. MIT licensed.

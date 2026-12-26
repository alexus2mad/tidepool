# Can a school emerge?

The Nursery and Tidal estuary ask whether prey can inherit a response to nearby relatives and keep it in a changing population. No reward, fitness score or steering command refers to the school detector. For the single-founder experiment and matched hunter encounters, see [Open ocean](open-ocean.md). Previously saved seas keep their original rules.

## What can change

- Four prey lines start with 32 members each, scattered with independent headings. Three hunters start nearby in the same water. All five founder brains have zero weights for social and threat inputs. They still steer toward food and away from toxins. Hunters sense prey as food.
- Each swimmer senses the location and swimming velocity of its own species in its own frame. Near neighbours contribute more. The current alone produces no heading signal. Evolution can use, ignore or reverse either cue.
- A mutation can copy an existing directional pathway to any of 16 other directional inputs with either sign. Strong pathways are more likely to be copied. This makes a turning response possible in one mutation. Point mutations continue at a reduced rate. No detector result affects who reproduces.
- Prey siblings share a mutation and divide one reproductive investment four ways. The sea still rewards ordinary survival and reproduction. Its existing rules let nearby relatives confuse a hunter and let a swimmer save energy in a wake. Gifts are disabled for new births. A complete extinction restarts the founders and increments the restart counter.
- The Nursery mixes suspended plankton across the water. The estuary exchanges it locally between adjacent water cells and varies the incoming supply twice a day. It also starts two lines on plankton, one on algae and one on detritus. A circuit mutation can duplicate a neuron into a weak slot, split its output and add a new cue to one copy. These several changes make the estuary an exploration scenario, not a controlled food comparison.

## Counting a school

The observer in `src/schools.js` samples free prey every ten simulation ticks. Twelve samples span 110 ticks. Each member must keep at least three other qualifying swimmers close in ten of those samples. The observer checks local alignment, each animal’s own swimming and ground travel, then the whole group’s heading and centre displacement. A drifting cluster, a milling group or a stream of strangers should fail. A school may include multiple species. Four animals travelling together are evidence of coordinated motion. They can still be responding to the same outside cue.

## Paired tanks

The probe picks the eligible offspring with the strongest inherited turning response to kin movement, breaking ties by ID. The result is deliberately a promising example. With no offspring, the trial waits for a birth. Each tank gets 16 copies of the same genome with identical starting positions, headings and energy. The two optional hunters have matched starts. Simulation randomness can diverge after the first different decision. The trial runs for 360 ticks without learning or births. It cannot change the original sea.

**Schooling** is the fraction of eligible prey observations in a school, including the initial observation window in the denominator. **Free** is the number alive and outside a hunter’s jaws at the current moment. Hatchlings in one brood and repeated samples of one fish are dependent observations.

```sh
node tools/nursery.mjs 3 1500 8 --separate
node tools/nursery.mjs 3 1500 8 --no-hunters
node tools/nursery.mjs 3 1500 8 --no-confusion --no-drafting
node tools/nursery.mjs 3 1500 8 --estuary
```

The first three switches affect the challenge only. The last selects the source sea. The founder comparison puts ancestral wiring and memory decay into the descendant’s body.

### Pilot with Nursery seed 3

At tick 1,500, 7 of 249 eligible offspring turned strongly with kin in the probe. The best was a first-generation descendant, ID 225. Across eight matched starts the family had these mean results.

| Family brain | Schooling | Free at end, out of 16 |
| --- | ---: | ---: |
| Intact | 46.57% | 14.38 |
| Both kin directions silenced | 4.79% | 13.50 |
| Kin movement silenced | 3.73% | 13.25 |
| Kin position silenced | 46.51% | 14.13 |
| Threat direction silenced | 46.57% | 14.38 |
| Both kin directions rotated | 0% | 13.25 |
| Founder brain | 2.92% | 13.38 |

Without hunters the intact group still schooled in 45.36% of observations. With both automatic benefits switched off it scored 47.11% against 2.90% with both kin directions silent. The family can follow movement. This experiment found no evidence that its response depended on sensing a predator.

In the source sea, 78.1% of observations were in clusters at 1,500 ticks. **No sustained school was recorded in the first 7,000 ticks.** Blind mutation of equally many founders also produced strong turn responses. In seeds 3, 7, 13 and 19, the counts for observed offspring versus independent mutants were 7/8, 3/5, 4/3 and 4/5 respectively. There is no clear enrichment in these short runs.

## Does that ability pay?

```sh
node tools/invasion.mjs --seed 17 --ticks 1500 --pair responsive-blank
node tools/invasion.mjs --seed 17 --ticks 1500 --pair rotated-blank
```

Each contest starts 64 members of each line and three hunters. Both lines count as one species and breed true. Each seed runs twice with starting positions swapped. The blank line ignores kin position and movement but keeps kin count and glow. The rotated line has a heritable random angular error per founder. Add `--no-hunters` to remove predators, `--blind 249` to source a donor from mutations alone, or `--local` to change plankton mixing. Local depletion can change actual intake even at equal supply. Plagues, further mutation, sex and learning are off.

| Seed | Intact share vs blank | Rotated share vs blank | Eaten, intact / blank | Starved, intact / blank |
| --- | ---: | ---: | ---: | ---: |
| 17 | 51.56% | 38.69% | 19 / 24 | 93 / 22 |
| 29 | 58.45% | 39.19% | 15 / 28 | 25 / 2 |
| 53 | 49.61% | 41.87% | 13 / 28 | 31 / 3 |
| 71 | 53.34% | 40.27% | 14 / 28 | 96 / 11 |

Shares average both starts. Counts sum both starts of the intact versus blank contest. The misleading signal hurt in all four seeds, making it a poor baseline by itself. The intact family lost fewer members to hunters, even per swimmer-tick, and many more to starvation. These are four short tests of one selected family. Longer independent runs with several donor families would be needed to establish selection for schooling or evasive tactics.

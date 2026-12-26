# When schools persist in an older ocean

These experiments and the commands below describe revision `d2cff5e`. See [schooling, diversity and descendants](selection.md) for the follow-up with a visual aiming delay and independent variation in body traits.

**Schools recurred in all ten mature seas.** They remained rare, and many groups could still travel together after the movement signal went silent. In a separate experiment across eight fresh seas, access to the motion signal did not consistently give families more living descendants. We have evidence of persistence and inherited responses. We have yet to establish that selection favours schooling itself.

## Why did the first schools disappear?

We compared the first and last 5,000 ticks of five 30,000-tick runs of the [previous profile](open-ocean.md), seeds 2, 4, 5, 7 and 9. These are equal-weight means across seas. The first two rows are counts at the end of each period. The observer sampled all free prey every ten ticks. The final four rows use ungifted free prey sampled every 100 ticks.

| Measure | Early | Later |
| --- | ---: | ---: |
| Living animals | 71 | 1,065 |
| Living species | 4.6 | 152 |
| In a cluster of at least four | 24.5% | 36.4% |
| Mean cosine between nearby swimming directions | 0.140 | 0.079 |
| At least three close relatives of the same species | 5.5% | 3.2% |
| Strength of the kin motion input | 0.210 | 0.088 |
| Strength of the food direction input | 0.764 | 0.865 |
| Strong positive turn in a motion probe | 6.8% | 25.8% |

There were more opportunities to meet other prey. A particular fish had fewer close neighbours of its own species, the only swimmers that contributed to the old motion signal. More fish could turn with a test signal, but in the wild that signal had weakened while food direction had grown stronger. Those changes suggest a sensory bottleneck. They cannot tell us which change caused any particular school to break up.

## What the research suggested

- **Let speed and spacing matter.** Golden shiners adjusted speed and turning in response to local movements and positions. Aligned swimming could emerge without an explicit rule matching body angles. [Katz et al., 2011](https://pmc.ncbi.nlm.nih.gov/articles/PMC3219116/)
- **Make the cost depend on the water.** Giant danios conserved energy most dramatically at high speeds in turbulent conditions. The authors propose shared shelter from eddies. Robot and trout work also points to distance and tailbeat timing as important for using wakes. [Zhang et al., 2024](https://pubmed.ncbi.nlm.nih.gov/38843284/) [Li et al., 2020](https://www.nature.com/articles/s41467-020-19086-0)
- **Leave room for conflicting cues.** Experiments with two fish species showed that the way social and environmental information interact matters for navigation in a noisy light gradient. Weak food gradients in Tidepool are an analogy. The thresholds here are design choices. [Puckett et al., 2018](https://www.nature.com/articles/s41598-018-26037-9)
- **Measure outcomes for individuals.** Real bluegill rarely attacked coordinated groups of virtual prey. In other studies the predator's attack geometry affected which members were vulnerable. Sailfish chasing sardines attacked peripheral fish toward the rear. A single safety bonus for every member would erase these differences. [Ioannou et al., 2012](https://pubmed.ncbi.nlm.nih.gov/22903520/) [Jolles et al., 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9348852/) [Krause et al., 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5498294/)
- **Test whether the benefits reach descendants.** Models of collective escape show how spatial sorting can separate a group's best performance from the direction of individual selection. [Klamser and Romanczuk](https://arxiv.org/abs/2009.02079)

## What a new open ocean changes

1. **Motion.** Inputs 26 and 27 carry the local swimming vector in the observer's frame. Within 60 pixels and sensory range, bodies of the same species contribute, as do visible strangers between about 0.68 and 1.47 times the observer's size. Weight falls with squared distance. Opposing velocities cancel, weak signals fade, and passive drift produces no signal. Counts, light and position of kin remain separate. Both the original and the new sensor can operate in the same 72-input brain.
2. **Finding food.** Descendants get a weaker bearing on shallow food gradients. The relative contrast that produces a full signal now bottoms out at 1.4 instead of 0.15. This leaves strong contrasts usable. Food supply and energy gained per bite are unchanged.
3. **Inheritance.** The multiplier on neural point mutations falls from 0.65 to 0.04. The chances for redirecting a pathway and for mirroring a neuron fall from 0.40 and 0.18 to 0.20 and 0.16 at unit mutation rate. Either turn sign remains possible. Body genes retain their rates. This preserves more of any working circuit, including solitary foraging.
4. **Swimming effort.** The ocean estimates local variation in current velocity from opposite corners of each flow cell at the existing refresh interval. The extra effort grows with this variation and squared thrust. A moving animal can reduce it for swimmers beside or behind it. Cover falls to zero within ten size units, capped at 36 pixels. It saturates with multiple sources. Neither the identity nor the heading of the benefiting animal enters the calculation. Uniform water has no surcharge. A sheltered swimmer always pays at least the still-water cost. This is a low-cost hypothesis about disturbed water. It does not simulate vortices or tailbeat phase.

The founder still has zero steering response to group movement, kin position or threats. Neither heading nor speed is set by this feature. Existing body contact, crowd confusion during strikes and inherited gift reflexes remain. The [detector](schooling.md#counting-a-school) is unchanged and never feeds the network, energy budget or reproduction. New conditions apply only to newly created Open oceans. The Nursery, other scenarios and saved profiles keep their original rules.

## Experiments that changed the design

Short replays of older seas gave no immediate recovery from changing the sense alone. Removing local depletion produced a population surge. A trial where approaching swimmers pushed plankton sideways sometimes helped a line of filter feeders, but a rare motion-sensitive line struggled to reproduce against controls. That food redistribution was dropped.

These are the 20,001–40,000 tick screening runs. Each value counts schooling prey observations per million free prey observations. Each column uses the same new sensory and mutation settings. The first retains the earlier kin drafting model. The last disables all shelter while keeping the extra cost of rough water.

| Seed | Earlier drafting | Rough water with shelter | Rough water without shelter |
| ---: | ---: | ---: | ---: |
| 2 | 159.2 | 917.0 | 1,012.7 |
| 7 | 154.8 | 55.9 | 632.6 |
| 9 | 1,647.2 | 53.7 | 342.2 |

This screen gives no evidence that shelter alone increases schooling. Seed 2 without shelter restarted three times and supplied just 7,900 eligible observations in this window. A rate based on eight schooling observations in that run is particularly unstable. The new model replaces an explicit saving for matching the heading of a relative with a physical opportunity available to any neighbouring swimmer. We test the whole profile separately below.

## Ten single-founder oceans

We ran seeds 1–10 for 100,000 ticks with the same detector used in the [earlier runs](open-ocean.md). Some of these seeds were used for screening. Treat this as a long evaluation of frozen rules. The eight fresh family checks below use separate seeds.

Across all free prey, the share of observations in schools rose from **1,188 / 76,633,338** (0.00155%) to **21,101 / 65,463,965** (0.0322%). That is a 20.8-fold increase off a small base. The new share still declined from 0.0602% in the first 20,000 ticks to 0.0357% in the last 20,000. More schools can be seen in total even as an individual becomes less likely to swim in one.

The two columns of paired readings compare earlier / new. One reading is a sample time at which the largest school consists entirely of ungifted descendants. A long swim can generate multiple readings. **Late** refers to ticks 80,001–100,000. **Four older** also requires four members older than 150 ticks. **Intervals** counts the 1,000-tick intervals out of the last 20 with any older ungifted swimmer in a school, including mixed groups. The last two columns count all free prey in the late period, one observation per swimmer every ten ticks. The population minimum is measured every tick after the first 20,000. Species counts average the final 20 surveys, counting species of at least three.

| Seed | Restarts | Min. population | Species | All readings | Late readings | Four older, late | Intervals | Late schooling / observed | Late share |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 516 | 89 | 16 / 707 | 0 / 104 | 93 | 15 | 484 / 2,032,908 | 0.0238% |
| 2 | 0 | 392 | 79 | 84 / 187 | 0 / 126 | 110 | 8 | 750 / 2,033,668 | 0.0369% |
| 3 | 1 | 275 | 62 | 16 / 146 | 2 / 47 | 46 | 10 | 199 / 1,568,390 | 0.0127% |
| 4 | 1 | 419 | 53 | 3 / 158 | 0 / 36 | 20 | 8 | 184 / 1,794,478 | 0.0103% |
| 5 | 0 | 340 | 46 | 3 / 296 | 0 / 48 | 43 | 8 | 288 / 1,766,252 | 0.0163% |
| 6 | 0 | 348 | 58 | 2 / 189 | 1 / 121 | 119 | 7 | 810 / 1,920,229 | 0.0422% |
| 7 | 0 | 342 | 60 | 26 / 602 | 0 / 315 | 283 | 19 | 1,617 / 1,754,164 | 0.0922% |
| 8 | 0 | 186 | 59 | 15 / 588 | 0 / 231 | 196 | 19 | 1,054 / 1,309,786 | 0.0805% |
| 9 | 0 | 419 | 51 | 0 / 137 | 0 / 26 | 23 | 10 | 542 / 1,650,159 | 0.0328% |
| 10 | 0 | 520 | 61 | 13 / 171 | 0 / 76 | 68 | 7 | 338 / 1,715,013 | 0.0197% |

Across all ten seas there were **3 / 1,130** late ungifted readings, including **0 / 1,001** with four older members. The new profile produced late sightings with older swimmers in 111 of 200 intervals. A sighting in one interval does not imply a school stayed together until the next one.

**Costs and trade-offs.** Seeds 3 and 4 restarted early, compared with seed 3 previously. All ten stayed above 100 animals after tick 20,000. Average late population went from 1,068 to 1,092, established species from **87.8 to 61.7**, and hunters with diet above 0.5 from 46 to 140. Mean kills per run rose from 5,042 to 10,517. Density, encounters, mutation and food sensing changed together. This comparison cannot assign the shift to any one mechanism. The change in diversity is a reason for caution before release.

### Does a late swimmer use the motion signal?

For each sea we took the first member over 150 ticks old from a qualifying all-ungifted school in the last 20,000 ticks. No turn response was used for ranking. We tested 16 copies of that member's inherited brain in four matching tank starts without learning, hunters, drafting or confusion. In each pair only the local swimming vector was muted. The kin position cue stayed available.

For comparison, 16 independent lines per sampled sea started from that sea's founder and underwent mutation for as many generations as the sampled swimmer, without any survival test, mating, stress or gifts. Lines that ceased to be prey were excluded from both sides. The final column counts the remaining lines. These are percentages of prey observations spent schooling, intact / motion muted. A dash means no eligible donor.

| Sea | Late swimmer | Mutation-only lines | Lines |
| ---: | ---: | ---: | ---: |
| 1 | 22.0 / 0.0 | 6.7 / 8.5 | 13 |
| 2 | 0.3 / 0.0 | 2.7 / 7.1 | 10 |
| 3 | 0.0 / 0.0 | 2.9 / 2.9 | 15 |
| 4 | 30.8 / 36.2 | 7.4 / 10.0 | 14 |
| 5 | 68.4 / 8.9 | 9.1 / 5.1 | 11 |
| 6 | 51.5 / 0.0 | 5.7 / 6.3 | 12 |
| 7 | 9.7 / 0.0 | 14.1 / 12.0 | 11 |
| 8 | 23.8 / 0.0 | 10.2 / 4.8 | 13 |
| 9 | 7.7 / 0.0 | 0.3 / 2.0 | 13 |
| 10 | 61.0 / 0.0 | 14.7 / 7.3 | 13 |

The late swimmers averaged **27.53% / 4.51%** schooling with each sea weighted equally. Eight showed lower schooling when muted, one tied and one did better. Among the 125 eligible mutation-only lines the corresponding means, averaged by sea, were **7.37% / 6.61%**. The tank samples were chosen from actual schools. The comparison lines had no such selection, and lack the wild lineages' shared history, learning environment and mating. These results show that some inherited circuits use motion to maintain a school. They do not measure how common those circuits are in the entire population.

A separate turn probe across all eligible ungifted prey in the late surveys found a strong positive response in 25.2% of observations. In a mutation-only reference matched to generation depths across the full run, 15.4% turned strongly with the signal. This reference is descriptive. A turn in isolation cannot demonstrate group travel.

### The same group twice

For seeds 1–3 we recorded the first all-ungifted school with four members older than 150 ticks between ticks 20,001 and 30,000. We reran each sea to 110 ticks before detection and muted only the participating animals' local motion inputs. With all senses intact, an exact in-memory replay had to reproduce every pose. We also changed each swimmer's starting direction by up to 0.03 radians, using the same offsets in each arm of eight paired repeats. Each pair below is intact / muted.

| Sea | Tick | Species in group | School readings out of 19 | Still a school at the original tick, out of 8 repeats | Total repeat readings out of 152 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 20,200 | 2 | 2 / 2 | 7 / 1 | 15 / 9 |
| 2 | 22,910 | 2 | 5 / 5 | 8 / 8 | 24 / 24 |
| 3 | 20,600 | 1 | 3 / 2 | 8 / 8 | 18 / 14 |

All three original swims still qualified at least once with the cue muted. In the first group three siblings travelled alongside a fish from another species. After small perturbations, those four were more likely to qualify at the original tick with local motion intact. The second group was robust to losing the signal. We conditioned on a sighting in the original run. These are case studies, with shared food cues, position and relatedness still in play.

## Does responding improve reproductive success?

### Siblings in a living ocean

In seeds 2, 7 and 9, we took two random littermates from each eligible five-prey brood born between ticks 10,000 and 33,000. They shared an inherited brain and started at different positions and headings. We muted local movement for one in its own working input weights. This left the genome, learning and descendants' senses intact. The rest of the brood could still respond. We counted survivors and primary-parent descendants 2,000 ticks after birth.

| Seed | Pairs | Survived, intact / muted | Living children | Living grandchildren |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 348 | 201 / 181 | 65 / 90 | 5 / 26 |
| 7 | 287 | 175 / 176 | 117 / 110 | 30 / 36 |
| 9 | 354 | 215 / 218 | 64 / 73 | 9 / 7 |
| All | 989 | 591 / 575 | 246 / 273 | 44 / 69 |

Among the 62 pairs with a positive turn response above 0.3, we counted 27 / 59 living children. Fifty pairs came from sea 7. Neither comparison demonstrates a general reproductive advantage. A muted sibling may still benefit from the behaviour of its relatives.

### Whole families in eight fresh oceans

To test that possibility, we took snapshots at 20,000 ticks in fresh seeds 31–38. We included every species with at least four living members all of whom were ungifted prey. We assigned each entire species at random to intact or muted senses and swapped the assignments in a second copy of the same snapshot. Descendants inherited the intervention through the primary parent even if they changed species, acquired a gift or changed diet. Two more copies repeated both assignments with shelter switched off. All four copies went through the same save and restore process, which rounds some values.

We fixed the decision rule before reading the outcomes. After 4,000 ticks, compare the number of living descendants per starting animal, excluding the original swimmers. Require more descendants with sensing in at least seven of eight seas and a positive pooled difference. To credit shelter, additionally require that sensing improve the difference more with shelter in at least seven seas and in the pooled result. The eight seas are the replicates. This is an exploratory decision rule. The test measures the value of the motion signal across all uses, which include both following and avoiding a neighbour.

Living descendants exclude the original swimmers. Each cell with a pair shows intact / muted. The denominator is identical within each comparison. The last column counts individual observations in the largest travelling school with shelter available. A single group can contribute many observations.

| Sea | Families | Starting animals | Descendants with shelter | Descendants without shelter | School observations with shelter |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 31 | 13 | 544 | 558 / 547 | 508 / 476 | 49 / 0 |
| 32 | 10 | 460 | 316 / 404 | 331 / 383 | 12 / 16 |
| 33 | 16 | 365 | 287 / 307 | 348 / 294 | 194 / 0 |
| 34 | 6 | 315 | 277 / 239 | 298 / 224 | 272 / 0 |
| 35 | 17 | 740 | 454 / 469 | 467 / 470 | 0 / 0 |
| 36 | 9 | 281 | 290 / 240 | 288 / 257 | 876 / 915 |
| 37 | 14 | 449 | 341 / 225 | 277 / 242 | 4 / 0 |
| 38 | 16 | 451 | 218 / 224 | 301 / 237 | 15 / 4 |

Across 101 families and 3,605 starting animals per treatment, sensing gave 2,741 / 2,655 living descendants with shelter, a gain of 2.4 descendants per 100 starting animals. Only four of eight oceans favoured sensing. Without shelter the result was 2,818 / 2,583 and six of eight. The difference was larger with shelter in only two seas. Neither comparison passed the decision rule. Sea 36 alone accounts for 915 of the 935 muted school observations in the shelter condition.

With shelter, 5,346 / 4,914 births led to 1,329 / 1,317 living descendants at least two generations down. In the entire tracked population, starvation deaths numbered 2,093 / 1,951 and deaths by being eaten numbered 1,060 / 1,005. These are cumulative counts across lineages of unequal size. This experiment cannot establish a general survival or reproductive advantage, or explain the increase in schooling as selection for shelter.

## Compatibility and cost

The 40,000-tick seed 42 smoke test reached generation 28 with 1,234 living animals and no restart. The original seed 4 profile reproduced its first sighting at tick 4,360. The new profile first saw one at tick 6,740. Two loads of a saved profile still use its original options. The observer runs in the browser only while searching.

A short interleaved check loaded the same five prior seas at 30,000 ticks with either profile. Each block ran for 180 ticks twice per profile in the order earlier, new, new, earlier. Pooled elapsed time was 9.08 versus 9.33 microseconds per animal per tick under concurrent load. Individual comparisons went in both directions. This checks for a large cost regression and cannot resolve a small difference.

## Reproducing the tests

Use Node in the repository root. Each command writes JSON to standard output. Send each seed to its own file. The `open-ocean` tool also logs a summary every 10,000 ticks to standard error. These studies are offline. They never use browser saves.

```sh
# Repeat for seeds 1 through 10
node tools/open-ocean.mjs 1 100000 > ocean-1.json
node tools/shadow.mjs ocean-1.json 16
# Equivalent earlier profile for comparison
node tools/open-ocean.mjs 1 100000 '{"lateral":0,"roughWater":false,"contrast":0.15,"pointScale":0.65,"branching":0.4,"mirror":0.18}'
# Screen these controls with seeds 2, 7 and 9
node tools/open-ocean.mjs 2 40000 '{"roughWater":false}'
node tools/open-ocean.mjs 2 40000 '{"drafting":false}'
node tools/siblings.mjs 2 35000
# Repeat for seeds 31 through 38
node tools/families.mjs 31 20000 4000
# Repeat for seeds 1, 2 and 3
node tools/rewind.mjs 1 30000 --mature --jitter --frames
npm test
```

**Reading the output.** Subtract cumulative counters at 80,000 ticks from those at 100,000. `seen` and `swimming` count individual free prey observations and the subset schooling. `adultPlain` counts schooling ungifted individuals older than 150 ticks, including those in mixed groups. `plain` counts sample times where the largest school consists entirely of ungifted descendants. `adults` further requires four members older than 150. That age cutoff filters out fresh hatchlings. It does not measure reproductive maturity. In the family test, combine both complementary assignments for each condition before dividing by the starting population. Avoid treating individuals, repeated samples or relatives as independent replicates.

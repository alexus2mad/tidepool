# Schooling, diversity and descendants

**Schooling became 4.47 times as frequent across ten seas.** Mean established species rose from 61.7 to 92.7. Schools still occupied only 0.144% of free prey observations. More descendants survived in the motion-sensing treatment in six of eight separate seas, short of our threshold. The experiment leaves the evolutionary advantage of schooling unresolved.

**Question.** Can a swimmer benefit from moving with neighbours without receiving an instruction to follow them? A coordinated group, an attack survived and additional living descendants are three different outcomes. We measured them separately.

## What changed

- **The hunter takes time to aim.** Once its brain commits to a bite and the hunter picks a target, nearby visible bodies can delay the lunge. Their apparent sizes, bearings and motion relative to the hunter matter. An image more than 90 degrees from the target contributes nothing. A small or distant image can differ too much in apparent size to interfere. A stationary cluster can also be confusing. Every species can contribute.
- **Offspring can vary in body while keeping a working circuit.** At unit mutation rate the multiplier for independent weight noise falls from 0.04 to 0.002. The probabilities of redirecting a sensory pathway and mirroring a neuron rise from 0.20 and 0.16 to 0.55 and 0.46. Either turn sign can result. Mutation steps double for body size, sensory range, diet, mouth, temperature preference and tolerance width. These steps leave the species distance formula and splitting threshold alone. Faster trait drift itself can create more named species, so we also track abundance and feeding roles.
- **Weak food gradients give less direction.** The contrast scale rises from 1.4 to 4.5. The amount of food, energy per bite, shelter in rough currents and the energy budget and frequency of clutches stay fixed. Both solitary foragers and social swimmers face the same conditions.

The aiming delay replaces the old chance of missing because a target has nearby relatives. The simulator sums an image similarity score within sensory range, capped at 70 pixels. The delay in ticks is the normal aiming time multiplied by `2.5 × score / (0.28 + score)`, rounded. This is an inexpensive perceptual model. It approximates motion using relative velocity scaled to the target distance. It does not trace occlusion or simulate a retina. Hunters still have to reach their target. Saved hunts retain the wait they began with.

The founder has no steering response to group movement, kin location or danger. No change sets prey heading or thrust, assigns leaders, hands out energy for alignment or consults a school detector to decide an action. Competition, physical shelter, existing gift reflexes and local senses remain. See [the preceding experiments and research](persistence.md) for background.

## Which settings did we test?

First we separated body variation from circuit variation. Over the last 6,000 ticks of 22,000 on seeds 2, 7 and 9, the previous profile averaged 23.1 established species. Increasing only the body step to 1.5 gave 30.0. Combining a 1.65 step with changes to the three neural mutation rates gave 40.8. The short runs motivated a wider screen.

The next rows use the last 6,000 ticks of each run. Compare A–C within seeds 1, 4, 7 and 9 at 30,000 ticks and D–F within seeds 2, 3, 5 and 8 at 26,000. Columns give mutation settings, contrast, the clutch interval in births, delay strength, mean species with three or more members, effective species and schooling observations per million free prey observations.

| Trial | Body | Point | Redirect | Mirror | Contrast | Clutch | Delay | Species | Effective | Swimming |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 1.65 | .04 | .20 | .16 | 1.4 | 3 | 2 | 53.8 | 32.6 | 356 |
| B | 1.65 | .018 | .35 | .23 | 1.4 | 2 | 2 | 47.2 | 22.5 | 98 |
| C | 1.8 | .008 | .25 | .28 | 2.5 | 2 | 2 | 53.3 | 30.1 | 473 |
| D | 2 | .008 | .35 | .32 | 4.5 | 2 | 2.5 | 37.0 | 20.2 | 1,362 |
| E | 2 | .002 | .55 | .46 | 4.5 | 3 | 2.5 | 36.8 | 23.8 | 4,973 |
| F | 2 | .018 | .35 | .28 | 1.4 | 3 | 2.5 | 41.3 | 33.0 | 1,168 |

We froze E because it yielded the most schooling in that second screen and kept the previous clutch cadence. F had higher species richness. Screening reuses seeds from the long runs, so the ten seas test persistence of the bundle and cannot attribute effects to one setting. The family experiment uses eight separate seeds.

## Do similar neighbours give the prey a chance?

Each row has 256 matched approaches with a fixed hunter brain. Test swimmers have only a straight swimming bias. We vary the formation outside evolution and compare the three rules within each row over 300 ticks. In all three rules the hunter started aiming in 84, 104 and 230 encounters respectively.

| Initial formation | Animals exposed | Eaten without confusion | Eaten under kin rule | Eaten with delay |
| --- | ---: | ---: | ---: | ---: |
| One | 256 | 61 | 61 | 61 |
| Six parallel | 1,536 | 87 | 36 | 56 |
| Six mixed headings | 1,536 | 205 | 179 | 183 |

The delay reduced losses from the no-confusion control by 36% for parallel swimmers and 11% for mixed headings. It left lone swimmers unchanged. Mean first aim rose from 8 ticks to 21.8 for the parallel group and 13.1 for mixed headings. Geometry alone already changes how many approaches turn into attacks. The old kin rule protected these same-species groups more strongly. There is no guarantee the new mechanism makes any particular attack safer.

## Ten open seas from one founder

Before these trials we required more than 322.3 observations per million, with increases in a majority of the ten seeds. For diversity, we set a floor of 87.8 established species on average, the earlier reference before the first persistence changes. Each sea also needs all three plant guilds and at least three specialist predators at each of its final 20 surveys. Seed 42 must pass the separate single-founder test. New Open oceans use E. Existing saves retain the conditions they started with.

The [detector](schooling.md#counting-a-school) takes one observation per free prey every ten ticks. It requires at least four prey swimming together over time and making progress under their own power. Rates are per million free prey observations. The late window covers ticks 80,001–100,000. Species figures average the last 20 surveys at 1,000-tick intervals. Effective species for E is the inverse sum of squared species shares across all living animals, averaged the same way. The older reports did not record that index.

| Seed | Previous rate | E rate | Late previous | Late E | Reference species | Previous species | E species | E effective | E restarts |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 463 | 1221 | 238 | 441 | 103.7 | 89.0 | 114.5 | 80.0 | 0 |
| 2 | 440 | 1775 | 369 | 2195 | 102.8 | 79.3 | 88.3 | 56.6 | 0 |
| 3 | 148 | 488 | 127 | 380 | 91.5 | 61.5 | 84.8 | 56.0 | 2 |
| 4 | 145 | 1807 | 103 | 3939 | 79.0 | 53.1 | 79.8 | 61.0 | 1 |
| 5 | 286 | 5891 | 163 | 50 | 93.3 | 45.9 | 99.0 | 81.1 | 0 |
| 6 | 162 | 1641 | 422 | 909 | 88.5 | 58.4 | 92.7 | 55.5 | 0 |
| 7 | 497 | 443 | 922 | 382 | 78.8 | 59.5 | 99.5 | 70.4 | 0 |
| 8 | 588 | 497 | 805 | 860 | 84.0 | 58.9 | 82.3 | 51.0 | 0 |
| 9 | 365 | 453 | 328 | 325 | 76.3 | 51.2 | 96.8 | 67.5 | 0 |
| 10 | 141 | 367 | 197 | 387 | 80.1 | 60.8 | 89.3 | 65.8 | 0 |

Across all ticks E had 83,065 schooling observations in 57,696,355 free prey observations, or 1,439.7 per million against 322.3 previously. Eight seas improved. Sea 5 supplied 39.7% of the new observations of schooling. Removing that same seed on both sides gives 325.9 → 961.3 per million. Removing each profile’s largest contributor separately gives 302.4 → 961.3. The late rate changed from 357 to 885, increasing in seven seas. Sea 5 had the highest full-run rate but fell to 50 per million in that window. Counting only ungifted swimmers older than 150 ticks in the numerator gave 300 to 539 late. These are repeated samples, so one long-lived group can contribute many readings.

Established species averaged 92.69 against 61.74 previously and 87.81 in the reference. Effective species averaged 64.49. The fewest filter feeders, scrapers, sifters and specialist hunters in any late survey were 68, 163, 131 and 8 respectively. Mean late population changed from 1,092.36 to 1,033.5, with 139.56 to 100.92 specialist predators. Mean kills per ocean over the entire run changed from 10,516.7 to 10,731.5. E had three automatic restarts across two seeds, compared with two restarts previously. Seed 42 reached generation 28 in 40,000 ticks from one founder with no restart. The smallest population after tick 20,000 was 220. Preserving species richness did not preserve the same balance of predators and prey. The mean late specialist predator count fell by about 28%.

In nine seas we could take the first swimmer older than 150 ticks in a late, fully ungifted school. Sea 9 had no qualifying group in that window. We replayed its inherited brain in 16 copies across four starting arrangements without predators. The intact version had more schooling than the version with local movement muted in eight of those seas. This tests a selected sample of swimmers. It does not estimate fitness.

## Which families left descendants?

We repeated the [whole-family experiment](persistence.md#whole-families-in-eight-fresh-oceans) starting at tick 20,000 on separate seeds 41–48. We included every species with at least four members, all ungifted prey. We randomly muted the two movement input columns in the active brain of whole families and reversed assignments in a second copy. Descendants received the same intervention as the primary parent even if they changed species. Another pair ran without the aiming delay, with no kin lottery. All four retained physical shelter. The unit of comparison is the ocean.

Before reading outcomes we required more living descendants with sensing in at least seven of eight oceans and a positive pooled difference after 4,000 ticks. To credit delay, the difference would also have to be larger with delay in at least seven seas and in the pool. Each pair below reports intact / muted and excludes the starting animals. The last column is a supplementary check described below.

| Seed | Families | Starters per arm | Delay | No delay | No new attacks |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 41 | 21 | 353 | 252 / 241 | 253 / 272 | 254 / 288 |
| 42 | 17 | 244 | 159 / 231 | 192 / 186 | 161 / 166 |
| 43 | 13 | 119 | 255 / 232 | 312 / 236 | 306 / 223 |
| 44 | 45 | 435 | 368 / 255 | 254 / 305 | 282 / 357 |
| 45 | 16 | 178 | 235 / 216 | 226 / 236 | 300 / 312 |
| 46 | 29 | 352 | 376 / 360 | 438 / 289 | 379 / 453 |
| 47 | 18 | 306 | 375 / 277 | 292 / 301 | 270 / 349 |
| 48 | 15 | 309 | 323 / 378 | 331 / 347 | 514 / 414 |

The 174 families contributed 2,296 starters per treatment. Sensing led in six seas with delay (2,343 / 2,190 living descendants) and three without (2,298 / 2,172). The difference grew with delay in four seas, by 27 descendants pooled. Neither test met the decision rule. With delay we saw 4,425 / 4,282 births and 1,129 / 984 surviving descendants at least two generations down. Deaths by starvation were 1,370 / 1,420 and deaths by being eaten were 941 / 891. Lineages have unequal exposure times. Those totals are not risks.

The intact families contributed 2,810 observations in the largest travelling group versus 137 muted. The exploratory subset with a mean inherited turn response above 0.3 before assignment comprised only 18 families and 188 starters. It supplied 2,590 / 26 of those observations, yet left 210 / 221 living descendants. Motion cues can also help animals find food or avoid a crowd. A positive effect of the signal would still need a separate test to isolate schooling.

After seeing the primary result, we regenerated the eight checkpoints and verified matching species, starting counts, response scores and assignments. In two further copies we prevented new strikes, including cannibalism, and allowed attacks already under way to finish. Fighting continued. Sensing led in two of eight seas (2,466 / 2,562). The two arms together left 5,028 descendants against 4,533 with normal attacks and delay. The intact lead seen with active hunters disappeared. The difference favouring intact families was larger with attacks in five of eight seas. Ongoing strikes still caused some deaths. Disabling new attacks also changes competition, density and predator nutrition. This leaves a possible role for predators without identifying schooling as the cause.

## Reproduce

Use Node in the repository root. The previous profile is at d2cff5e and the older reference at 645e2f0. Use those revisions for their original measures. The commands below use the new Open ocean settings. The first command writes nine rows and three example trajectories as newline-delimited JSON. The examples are the first parallel approaches with an aim in which fewer, equal or more prey die with delay than under the no-confusion control.

```sh
node tools/lock.mjs 256 2.5 --legacy --examples
# Repeat seeds 1 through 10
node tools/open-ocean.mjs 1 100000
# Repeat seeds 41 through 48
node tools/families.mjs 41 20000 4000 --lock
node tools/families.mjs 41 20000 4000 --no-strikes
npm test
```

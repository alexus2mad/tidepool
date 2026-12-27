# Learning at sea

**What changed in the app.** Open the world menu and choose **Open Learning ocean**. Descendants of a single cell can inherit a second layer. In that world's menu, **Open Species memory** lets the young learn something about food from other members of their species. Each sea resumes its own save. **Return to regular sea** leaves both experiments available for later.

When suitable swimmers have evolved, open the field guide and select **Test a family**. Try **Lifetime learning**, **Second layer** or **Species memory**. Both tanks start with the same inherited brain and positions. In the Species memory comparison, switch the first tank between **Species only** and **Species + self**, and the second between **Personal only** and **Silence forecast**. The raw signals in these short demonstrations can differ in strength. Only the larger source experiment below matches the signal scales. A visible difference between paths is evidence that the intervention can matter to this family. For a survival or reproduction claim we need many families.

**Decision.** Keep both experiments optional. In ten fresh seas the new brains supported similar average diversity. Some families benefited from using their extra neurons. A reversal task showed that swimmers could change a decision after the reward switched sides. Gains in reproduction from lifetime learning were inconsistent. The 80-sea repeat found no clear reproductive advantage from using a species food forecast. Schooling varied widely. The extra neurons can connect to any action. We give no reward for extra neurons, shared information, or school formation.

## Three experiments

### 1. Can experience change a decision?

Open ocean uses the same gene for the strength of exploration and learning. In Learning ocean, a swimmer able to learn can evolve a separate exploration amplitude, initially 0.15. A short trace records which activity accompanied a motor experiment. A better or worse outcome than usual reinforces or weakens recent changes. Credit uses activity relative to each hidden neuron's recent mean. The original activity still drives the animal.

The experimental update multiplies credit by 30. A motor's weight change, including its bias, has an L2 limit of 0.05 times the larger of one and that motor's inherited norm. This limits runaway updates. A swimmer changes its own copy of the weights. An offspring inherits the original wiring. See [decisions and learning](../src/sim.js) and [the reversal test](../tools/plasticity.mjs).

We sampled 48 adult learners without gifts per sea at tick 60,000 for seeds 101–108, separately in each ocean. A bearing of ±0.4 changed randomly. For 160 decisions one relationship between bearing and turning paid. For 320 more, the opposite paid. The test reversed the initial rule and averaged the two orders over three repetitions. Each learner had a copy with frozen updates and the same exploration, plus a learner with independent exploration that received the original's exact reward sequence. During scoring we cleared activity, exploration and rewards. The score is half the turn contrast between opposite bearings, signed toward the rewarding response, in percent of maximum turn.

| Ocean | Initial rule | Replayed rewards | Reversal | Replayed rewards after switch | Seas beating both controls in both phases |
|---|---:|---:|---:|---:|---:|
| Open ocean | 0.038 | −0.003 | 0.047 | 0.009 | 5/8 |
| Learning ocean | 1.163 | −0.083 | 1.852 | −0.104 | 8/8 |

Frozen copies averaged zero by design. The learning criterion was at least seven of eight seas in both phases. These are small changes to one decision. A harder development test requiring smell to reverse the meaning of the bearing did not show reliable learning. We have no evidence of general reasoning or creativity from this task.

### Does practice help on a real swim?

As a separate check after the primary tests, we ran [the second visit](../tools/second-visit.mjs) on 16 adult prey with learning genes from each of the same eight Learning ocean checkpoints. We took their inherited genomes and gave new copies six practice swims. We then kept only the resulting motor weights and scored four unfamiliar starts without further learning or exploration. Frozen copies kept the original weights. The third group practised with the outcomes from a copy approaching from the opposite side. Clean patches and patches over a toxic seep were trained and scored separately.

| Outcome, average of 128 animals | Practice | Frozen | Replayed outcomes | Seas beating both controls |
|---|---:|---:|---:|---:|
| Food from a clean patch, higher is better | 12.382 | 12.358 | 12.392 | 3/8 |
| Harm at a toxic patch, lower is better | 0.572 | 0.568 | 0.572 | 3/8 |

In the frozen group, 127 of 128 genomes initially steered toward a clean patch and 105 away from a toxic patch. The same 104 did both with and without practice. None reversed the sign of its average early turn in either setting. We measured the first 12 ticks across four approaches, with positive output toward the patch. Smaller changes in the strength or timing of a turn are possible.

The [first cell](../src/sim.js) already has connections for approaching food and turning away from rising toxins. The ability of these swimmers to steer in the expected direction before practice cannot be attributed to the new rules. The assay has no known optimal score and does not establish how much room for further learning was available. We found no reliable transfer of the simpler reversal result to more food or less harm.

### 2. Can a second layer evolve?

The original 72 inputs, 16 hidden neurons and 13 outputs remain connected. A new neuron combines two distinct hidden activations plus a bias and adds its result to one output. It can be linear or nonlinear, and instant or slow. A slow neuron retains 85% of its previous activation per decision. Connecting, redirecting, weakening or removing units can all happen through inheritance and mutation. There is no age, generation or species threshold for acquiring them.

A birth can add one neuron with probability 0.025 at standard exposure, up to four. Each occupied slot can disappear independently with probability 0.035. Both rates scale with mutation and parent stress. Each slot comes from one parent at a sexual birth. A brood shares one draw. The cost of each neuron is 0.00015 in basal upkeep. Extra slots alone cannot split a species. Older DNA has none. See [the inherited slots](../src/circuits.js) and [the forward pass](../src/brain.js).

A development screen held the addition probability at 0.055 across five designs. Initial weight scales were matched on a reference grid. The table averages the final 10,000 ticks of eight 30,000-tick runs per arm. We kept the ability to vary both properties, with the lower addition rate in the final experiment.

| Available units | Established species | Effective species |
|---|---:|---:|
| No additional units, reference | 42.50 | 30.22 |
| Linear | 45.64 | 31.48 |
| Nonlinear | 44.54 | 30.49 |
| Slow linear | 43.71 | 29.72 |
| Slow nonlinear | 40.99 | 27.33 |
| All four can evolve | 45.50 | 30.03 |

### 3. Can families put those changes to use?

In [matched ocean replays](../tools/neural-replay.mjs) we drew a random half of the eligible adults, then exchanged assignments in a second run from the same checkpoint. This gives every starting animal a turn on both sides. Conditions follow the primary parent throughout the family. Animals in the same sea can affect each other. Muting a path leaves its upkeep in place. Freezing a learner preserves what it learned before the intervention. Instant units keep the original connections and lose only their delay.

We fixed **101–108** for family tests and **101–110** for whole seas before inspecting outcomes. Adult founders had at least one generation, were at least 150 ticks old, were outside a predator's jaws and had the trait in question. The main endpoint is living descendants per starting adult after 3,500 ticks from tick 60,000. The founder itself never counts. We required a positive pooled difference and a win in at least seven of eight seas. Intervals below are two-sided 95% paired t intervals over sea differences, with each sea weighted equally. They are descriptive across multiple questions.

| Pathway | Founders | Intact, pooled | Changed, pooled | Wins | Mean paired difference [interval] |
|---|---:|---:|---:|---:|---:|
| Extra layer vs silenced | 1,549 | 1.418 | 1.176 | 7/8 | +0.258 [0.016, 0.500] |
| Learning vs frozen | 3,301 | 1.185 | 1.219 | 3/8 | −0.018 [−0.259, 0.222] |
| Slow vs instant | 820 | 1.400 | 1.428 | 4/8 | +0.034 [−0.377, 0.446] |

The same layer comparison on the ten earlier development seas gave 1.172 vs 1.062 in 2,431 founders and seven wins. Its mean paired difference was +0.147 [−0.053, 0.347]. These seas were used for design and are reported separately. In the fresh layer tests 8.84% of intact founders and 8.59% of silenced founders survived. The clearest difference was in descendant counts.

<details>
<summary>Living descendants per founder for each fresh sea</summary>

| Seed | Layer n | Intact | Silent | Learner n | Updating | Frozen | Slow n | Slow | Instant |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 101 | 81 | 0.877 | 0.790 | 389 | 1.095 | 1.370 | 67 | 1.284 | 0.582 |
| 102 | 210 | 2.157 | 1.686 | 441 | 1.379 | 1.542 | 130 | 1.738 | 2.338 |
| 103 | 223 | 1.247 | 0.987 | 433 | 1.233 | 1.268 | 47 | 1.106 | 1.362 |
| 104 | 236 | 0.771 | 0.953 | 529 | 0.641 | 1.000 | 99 | 0.646 | 0.515 |
| 105 | 151 | 1.834 | 1.762 | 442 | 1.353 | 1.324 | 93 | 1.903 | 2.495 |
| 106 | 315 | 1.292 | 1.175 | 507 | 1.219 | 0.901 | 232 | 1.332 | 1.353 |
| 107 | 168 | 2.006 | 1.345 | 285 | 1.382 | 0.905 | 100 | 1.760 | 1.350 |
| 108 | 165 | 1.158 | 0.582 | 275 | 1.440 | 1.578 | 52 | 1.115 | 0.615 |

</details>

**What changed in a hunt?** In a separate [conflict test](../tools/brain-challenge.mjs), a food patch lay behind an approaching hunter. Across 277 eligible adult prey, 307 individual units and both approach directions, silencing one unit changed turn or thrust in 156 of 614 clear approaches. With brief loss of directional cues it changed 145 of 614. “Changed” means a summed absolute difference over 0.00001 in the first 30 ticks.

In 138 of the 614 approaches we could remove as much signal from an original link to the same output. We matched root mean square contributions before the final nonlinearity using two separate approaches. The weakest original link strong enough was attenuated. With clear cues the extra-neuron intervention changed steering 76 times and the original-link control 77 times. In all three groups, including intact prey, 18 of 138 were alive and free at the end. With occlusion those counts were 8, 9 and 9. The subset is small. A family can depend on an extra neuron without that neuron being exceptionally useful in a chase.

**Why keep clear water?** A development test with more suspended material reduced mean established species from 42.5 to 39.0 and effective diversity from 30.2 to 25.8 in eight 30,000-tick runs. One population dipped to two animals and ended at four. We retained the controlled occlusion test. Neither experiment forces the animals into poorer visibility.

## Can shared experience replace personal evidence?

In **Species memory**, six or fewer animals from distinct primary parent lines in a species report every 96 ticks. Each observation pairs sensed food density with the next 24 ticks of energy intake, capped at 10% of capacity and normalized to [0, 1]. Final meals before death count. A species keeps its 64 most recent reports for at most 1,536 ticks. Eight completed reports spanning at least two primary parent lines are required to fit a line with a 0.25 ridge penalty on the slope.

A mutation can connect the estimate to one hidden neuron. The destination and the sign and strength of the link evolve. An eligible hatchling receives a fixed forecast function, evaluated against its own current food density. Its first action gets no forecast. The running experiment blends the estimate with the animal's own corrected running intake, equally. Future siblings can receive a different model. No animal gets other swimmers' locations, weights or actions from this signal. When a species splits, a new species has to gather reports. The model and pending observations survive saving. A DNA code carries only the inherited traits.

In ten development seas over ticks 81,000 to 100,000, 69.2% of living swimmers had a nonzero inherited weight for this signal. Only 49.0% carried a forecast received at birth, ranging from 40.3% to 59.6% by sea. For swimmers younger than 150 ticks the average was 48.5%. Each percentage pools observations within a sea and then gives each sea equal weight. These counts show how widely the information was available. They cannot tell us whether a swimmer made a better decision because of it.

We separated three questions because a good prediction, more food and more offspring can lead to different conclusions.

1. **Can a swimmer predict a meal?** In the earlier eight seas we excluded the focal family from the shared estimates. For 1,166 young animals aged 1–149, across 6,911 windows, prediction scores (pooled R²) were 0.333 with a shared and personal estimate, 0.063 with only personal evidence, 0.313 with a fixed calibration blended with personal evidence, and 0.289 with another species plus personal evidence. A fixed calibration recovered much of the difference.
2. **Did the blended input help?** In the earlier birth experiment, 611 eligible litters with four randomly assigned treatments competed in the same seas. In the first 150 ticks the group with the blend gained 29.88 energy per litter against 22.13 with a silent input, winning in seven seas. After 3,000 ticks its living descendants averaged 0.947 per litter against 1.529 with the link silent, winning in only one sea. This early study used the primary parent for ancestry. The source study below also checks the second parent.
3. **What if we isolate the source?** In a new cohort the same wire could carry the swimmer's own species estimate, just personal intake, no signal, or the estimate of a different species. The four groups kept all other senses and learning. This is a test of one information source in animals that evolved with the blend.

The [source experiment](../tools/experience-replay.mjs) starts from a 30,000-tick checkpoint of Species memory. The first 1,800 ticks match personal and species signal means and standard deviations using only pre-assignment data. The foreign model uses the same transformation as the home model. We require a different species within 0.3 in diet, choosing the closest report count and breaking ties randomly. A close relative can be the donor.

Enrollment runs 3,600 ticks. We randomly permute groups within each block of four arriving litters of the same species and size. Incomplete blocks remain in the analysis. Descendants through either parent cannot re-enter the study. Each litter receives one assignment before acting. Any later generations develop normally. We follow each for 3,000 ticks and count living descendants per assigned litter, including zeros. Founders never count as their own descendants. Siblings and treatment groups share an environment, so competition and indirect effects are possible.

**Pilot.** Seeds 301–308 supplied 702 litters (1,234 hatchlings). Pooled means for own species, personal, silent and other species were 1.849, 1.231, 1.384 and 1.770 descendants per litter. Equal-sea differences versus personal, silent and other species were +0.475 [−0.268, 1.219], +0.348 [−0.354, 1.050] and +0.077 [−1.155, 1.309]. The first two comparisons won seven of eight seas, the third six. Removing the single largest family in each arm in each sea left six wins against either personal or silent. This motivated a larger independent confirmation.

**Independent repeat.** We fixed 80 new seeds (401–480), the same four arms and the same time windows before running. The pilot stays separate. Each sea counts once. We require at least 72 seas with all arms, including any low-population seas that qualify. Both paired 95% intervals against personal and silent must lie above zero, with the same direction when counting either parent and when splitting credit across ancestral litters. For a species-specific claim we require the same against the other species. Early food, first births, group sizes and removal of one largest family per group per sea are secondary checks.

The repeat included 8,198 litters and 13,474 hatchlings in 80 seas. All 80 seas supplied four groups. Seed 464 restarted before enrollment and stayed in the study. Each outcome below is first averaged within each group in its sea, then averaged across the 80 seas. Counts are totals.

| Forecast | Litters | Hatchlings | Living descendants per litter | Food per hatchling, first 150 ticks | Reproduced by 3,000 ticks |
|---|---:|---:|---:|---:|---:|
| Own species | 2,087 | 3,511 | 1.622 | 21.651 | 31.1% |
| Personal | 2,011 | 3,335 | 1.658 | 22.414 | 31.0% |
| Silent | 2,057 | 3,373 | 1.707 | 22.081 | 32.9% |
| Other species | 2,043 | 3,255 | 1.549 | 22.247 | 31.5% |

| Own species minus | Descendants per litter [95% interval] | Sea wins | Via either parent | Split credit | Largest family removed |
|---|---:|---:|---:|---:|---:|
| Personal | −0.036 [−0.357, 0.284] | 38/80 | −0.054 | −0.045 | −0.045 |
| Silent | −0.086 [−0.413, 0.242] | 38/80 | −0.108 | −0.081 | −0.045 |
| Other species | +0.073 [−0.234, 0.380] | 38/80 | +0.066 | +0.070 | +0.082 |

The last three columns give the change in average descendants per litter. Via either parent, we count a descendant once for each ancestral litter. With split credit each descendant divides one point among all its ancestral litters. Because each litter closes on its own date, fractions across different dates need not sum to one. The last column excludes the largest descendant count per group in 80 seas with at least two litters per group. The reproduction percentage counts hatchlings that became the primary parent of at least one litter.

**The independent repeat did not confirm the pilot.** Each of the three comparisons won 38 of 80 seas. The intervals include both benefits and losses. The species forecast also showed no clear advantage for early food intake or the share of hatchlings that reproduced. The sign of each descendant comparison was the same under the two ancestry checks and after trimming.

This tests a specific food forecast delivered at birth to animals whose brain connections evolved with a blend of personal and shared information. A fixed estimate and a personal estimate that updates throughout life differ in timing as well as source. The results leave open other forms of shared learning, including local imitation. No experimental outcome feeds back into rewards or survival.

## The open ocean test

We froze the Learning ocean settings before inspecting seeds 101–110. Each seed started at the same initial cell in the reference (`d760a29`) and the new experiment, with no reseeding by the observer. Every run lasted 100,000 ticks. No sea restarted or fell below 100 animals after tick 20,000. All ten runs in each group had at least three hunters in every final survey.

| Final 20,000 ticks | Open ocean | Learning ocean | Difference across paired seeds [95% interval] |
|---|---:|---:|---:|
| Established species | 94.26 | 97.44 | +3.18 [−7.01, 13.37] |
| Effective species | 70.58 | 73.64 | +3.07 [−7.81, 13.95] |
| Population | 1,010.8 | 1,046.2 | +35.4 [−61.6, 132.3] |
| Hunters | 102.4 | 131.0 | +28.6 [−5.1, 62.3] |
| Population coefficient of variation | 0.192 | 0.193 | +0.001 [−0.031, 0.034] |

The means cleared the diversity targets. The intervals leave room for losses in individual seas and uncertainty about the direction of the true average. In the full 100,000 ticks, kills averaged 12,524 vs 10,793. Schools accounted for 1,233 vs 1,273 observations per million eligible prey. Late schooling averaged 385 vs 553 per million pooled observations, higher in only four of ten seas. Earlier seeds showed the opposite pooled direction. This is insufficient evidence of a schooling improvement.

An established species has at least three living members. Effective species is the reciprocal of the sum of squared population shares. We sample every 1,000 ticks and use the last 20 observations. Hunters have diet above 0.5. The [school meter](../src/schools.js) samples every ten ticks, requires four or more moving companions including the focal animal, and discounts current drift. Its denominator is all observations of free prey with diet at most 0.3. No detection is passed back into the simulation.

<details>
<summary>Fresh paired oceans by seed</summary>

| Seed | Open species | Learning | Open effective | Learning | Open hunters | Learning | Open late schools/M | Learning |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 101 | 82.7 | 87.3 | 60.9 | 46.7 | 111.2 | 204.4 | 237 | 1345 |
| 102 | 92.0 | 108.3 | 68.0 | 92.1 | 120.9 | 86.5 | 363 | 364 |
| 103 | 90.5 | 90.3 | 63.0 | 67.6 | 131.4 | 92.0 | 117 | 741 |
| 104 | 102.5 | 92.7 | 76.5 | 62.9 | 125.0 | 147.3 | 291 | 1619 |
| 105 | 96.7 | 102.4 | 76.2 | 88.8 | 61.8 | 133.7 | 291 | 247 |
| 106 | 115.7 | 110.3 | 89.3 | 83.6 | 141.8 | 126.5 | 44 | 31 |
| 107 | 104.5 | 77.6 | 74.9 | 57.9 | 82.0 | 113.3 | 751 | 315 |
| 108 | 80.0 | 95.8 | 65.4 | 70.1 | 75.2 | 159.3 | 355 | 331 |
| 109 | 97.8 | 113.8 | 70.6 | 94.0 | 102.3 | 130.2 | 519 | 513 |
| 110 | 80.2 | 96.2 | 60.8 | 72.7 | 72.1 | 116.5 | 946 | 217 |

</details>

<details>
<summary>Earlier development seeds, reported separately</summary>

| Final 20,000 ticks | Regular | Learning | Species memory |
|---|---:|---:|---:|
| Established species | 92.69 | 93.12 | 98.25 |
| Effective species | 64.49 | 71.55 | 71.57 |
| Population | 1,033.5 | 1,008.7 | 1,053.8 |
| Late school observations/M | 885 | 480 | 637 |

| Seed | Open species | Learning | Open effective | Learning | Open hunters | Learning | Open late schools/M | Learning |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 114.5 | 108.2 | 80.0 | 79.9 | 95.3 | 43.7 | 441 | 432 |
| 2 | 88.3 | 110.1 | 56.6 | 68.0 | 114.6 | 50.0 | 2195 | 172 |
| 3 | 84.8 | 78.8 | 56.0 | 56.2 | 83.5 | 21.8 | 380 | 393 |
| 4 | 79.8 | 94.3 | 61.0 | 66.5 | 129.4 | 149.1 | 3939 | 212 |
| 5 | 99.0 | 94.5 | 81.1 | 62.2 | 93.1 | 118.7 | 50 | 16 |
| 6 | 92.7 | 89.1 | 55.5 | 83.7 | 183.1 | 70.5 | 909 | 2053 |
| 7 | 99.5 | 93.8 | 70.4 | 78.5 | 40.7 | 81.3 | 382 | 412 |
| 8 | 82.3 | 91.8 | 51.0 | 82.8 | 86.0 | 67.2 | 860 | 287 |
| 9 | 96.8 | 94.5 | 67.5 | 81.7 | 57.8 | 113.6 | 325 | 336 |
| 10 | 89.3 | 76.0 | 65.8 | 56.0 | 125.8 | 92.1 | 387 | 812 |

| Seed | Open species | Shared | Open effective | Shared | Open hunters | Shared | Open late schools/M | Shared |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 114.5 | 113.0 | 80.0 | 80.1 | 95.3 | 142.3 | 441 | 2276 |
| 2 | 88.3 | 120.5 | 56.6 | 85.4 | 114.6 | 147.7 | 2195 | 383 |
| 3 | 84.8 | 97.0 | 56.0 | 75.9 | 83.5 | 93.8 | 380 | 325 |
| 4 | 79.8 | 97.3 | 61.0 | 65.7 | 129.4 | 121.7 | 3939 | 71 |
| 5 | 99.0 | 104.9 | 81.1 | 88.9 | 93.1 | 94.9 | 50 | 752 |
| 6 | 92.7 | 96.2 | 55.5 | 73.1 | 183.1 | 80.5 | 909 | 1301 |
| 7 | 99.5 | 85.3 | 70.4 | 64.8 | 40.7 | 115.6 | 382 | 126 |
| 8 | 82.3 | 80.0 | 51.0 | 58.1 | 86.0 | 58.9 | 860 | 213 |
| 9 | 96.8 | 92.0 | 67.5 | 63.0 | 57.8 | 147.2 | 325 | 48 |
| 10 | 89.3 | 96.4 | 65.8 | 60.7 | 125.8 | 80.3 | 387 | 557 |

</details>

### Would neutral markers spread just as far?

Ablating a path measures dependence in a brain already using it. Even an entirely neutral feature can spread when its bearers happen to have many descendants. We [recorded the actual pedigrees](../tools/neutral-circuits.mjs) and passed four possible neutral markers through each one 4,096 times. Mating, shared siblings, mutation opportunities, loss, slot order and exposure follow the original rules. Only independent random draws determine marker occupancy. Family size and survival are fixed by the original run.

All 1,000 census records matched the original seeds for population, species count, generation, kills, carriers and unit count. All ten final serialized states matched exactly. The trees contained 209,973 litters.

Across the last 20 surveys, **42.57%** of animals had extra neurons, averaging each sea's carrier share equally. The neutral mean was **43.48%**, with a central 95% range of **35.11–52.23%** (two-sided Monte Carlo tail probability 0.840). At this variance, a carrier share would need to fall roughly 8.4 percentage points below or 8.8 points above the neutral mean to fall outside the interval. Those distances depend on this particular set of pedigrees.

The second measure, neurons per animal, was 0.540 against 0.566 [0.435, 0.715] in neutral replays. We found no detectable preference for carrying the layer on these trees. Small or family-specific benefits could be hidden, and inherited traits can travel together. The test cannot predict how different the pedigrees themselves would be in an ocean where no extra neurons ever existed.

<details>
<summary>Proportion of animals carrying extra neurons, by sea</summary>

| Seed | Actual | Neutral mean | Central 95% of neutral replays |
|---:|---:|---:|---:|
| 101 | 49.39% | 43.39% | 20.55–68.96% |
| 102 | 65.65% | 43.49% | 20.80–71.79% |
| 103 | 38.73% | 42.32% | 19.36–70.95% |
| 104 | 29.46% | 44.88% | 16.69–81.81% |
| 105 | 39.93% | 42.85% | 21.47–70.23% |
| 106 | 36.11% | 43.34% | 20.27–71.58% |
| 107 | 39.73% | 43.13% | 20.53–68.15% |
| 108 | 42.50% | 43.26% | 19.48–74.68% |
| 109 | 31.33% | 43.91% | 22.32–71.28% |
| 110 | 52.90% | 44.26% | 21.74–69.49% |

</details>

## Performance and compatibility

We compared the local simulation with the published version (`d760a29`) in Node v22.20.0 using 30 checkpoints at tick 60,000. Regular and Learning oceans used seeds 101–110. Species memory used 1–10. Both versions read each starting checkpoint twice for 500 ticks, reversing the order for the second run and alternating which version started first. The reference ignores the new connections. We warmed up both and requested garbage collection before timing each sample. The benchmark sums elapsed time and divides by total live animal ticks or total world ticks. Each build had to reproduce its workload and final random state on replay. The budget was at most 3% extra simulation time per animal averaged over each group.

| Starting save | Reference µs/animal | New µs/animal | Change | Reference ms/tick | New ms/tick | Change |
|---|---:|---:|---:|---:|---:|---:|
| Regular ocean | 3.151 | 2.842 | −9.81% | 2.282 | 2.058 | −9.81% |
| Learning ocean | 3.224 | 2.958 | −8.27% | 2.382 | 2.176 | −8.63% |
| Species memory | 3.222 | 3.009 | −6.59% | 2.282 | 2.121 | −7.08% |

All three groups cleared the cost budget on average. The local build was faster per swimmer in 22 of 30 checkpoints. Five checkpoints cost more than 3% extra, with the largest increase 11.1%. The speedups include changes to spatial searches and visibility checks in the regular ocean. Comparing whole versions cannot tell us how much a new neuron costs in isolation. The unpaired native comparison in the data uses different oceans for the two builds and does not decide the result.

<details>
<summary>Timing averages for each pair of runs, by sea</summary>

| Starting save | Seed | Reference ms/tick | New ms/tick | Reference µs/animal | New µs/animal |
|---|---:|---:|---:|---:|---:|
| Regular ocean | 101 | 1.768 | 1.640 | 2.778 | 2.577 |
| Regular ocean | 102 | 2.608 | 2.377 | 3.157 | 2.878 |
| Regular ocean | 103 | 2.363 | 1.780 | 3.458 | 2.605 |
| Regular ocean | 104 | 2.358 | 2.177 | 3.193 | 2.947 |
| Regular ocean | 105 | 2.372 | 1.912 | 3.335 | 2.689 |
| Regular ocean | 106 | 2.454 | 2.471 | 3.005 | 3.025 |
| Regular ocean | 107 | 2.723 | 2.300 | 3.448 | 2.913 |
| Regular ocean | 108 | 2.419 | 2.351 | 3.007 | 2.923 |
| Regular ocean | 109 | 1.957 | 1.719 | 3.117 | 2.738 |
| Regular ocean | 110 | 1.795 | 1.851 | 2.959 | 3.051 |
| Learning ocean | 101 | 2.409 | 2.148 | 3.110 | 2.781 |
| Learning ocean | 102 | 2.422 | 2.458 | 3.131 | 3.161 |
| Learning ocean | 103 | 1.902 | 1.630 | 3.326 | 2.825 |
| Learning ocean | 104 | 2.310 | 2.583 | 2.996 | 3.330 |
| Learning ocean | 105 | 2.456 | 1.804 | 3.608 | 2.683 |
| Learning ocean | 106 | 2.348 | 2.271 | 2.972 | 2.900 |
| Learning ocean | 107 | 1.887 | 1.518 | 3.275 | 2.685 |
| Learning ocean | 108 | 1.824 | 1.595 | 3.408 | 2.987 |
| Learning ocean | 109 | 3.465 | 2.976 | 3.350 | 2.894 |
| Learning ocean | 110 | 2.797 | 2.782 | 3.176 | 3.189 |
| Species memory | 1 | 1.983 | 1.926 | 2.995 | 2.930 |
| Species memory | 2 | 2.848 | 2.787 | 3.082 | 3.007 |
| Species memory | 3 | 2.483 | 2.235 | 3.146 | 2.864 |
| Species memory | 4 | 2.116 | 2.266 | 2.940 | 3.160 |
| Species memory | 5 | 2.616 | 2.244 | 3.295 | 2.871 |
| Species memory | 6 | 2.990 | 2.436 | 3.622 | 2.988 |
| Species memory | 7 | 2.118 | 1.842 | 3.272 | 2.861 |
| Species memory | 8 | 1.436 | 1.476 | 3.337 | 3.548 |
| Species memory | 9 | 2.342 | 2.002 | 3.532 | 2.972 |
| Species memory | 10 | 1.889 | 1.992 | 3.006 | 3.139 |

</details>

Performance measurements cover the simulation thread on a single machine, excluding rendering, profiling, save loading and file I/O. The two experiments use separate browser slots, `learning1` and `shared1`. A species model travels with a swimmer's save, never with its DNA. Earlier saves use the existing format (version 6) and retain their original options.

**Regular ocean regression.** We replayed the published Open ocean seeds 101–110 from the first cell on the optimized build. All 30 complete serialized states matched the published build at ticks 20,000, 60,000 and 100,000. In all 1,000 surveys the population, highest generation, births, kills, established species, learner and carrier counts and schooling counters also agreed. A separate check loaded four regular saves into both builds and found identical serialized states after another 500 ticks. These comparisons cover the regular rules on the tested seeds.

## Repeat a test

Run these commands from the repository root in a shell that passes JSON strings unchanged. Use a fresh output directory. An existing checkpoint is never overwritten.

```sh
npm test
node tools/open-ocean.mjs 101 100000 learning ./lab 30000,60000,100000
node tools/open-ocean.mjs 101 100000 open ./lab 30000,60000,100000
node tools/plasticity.mjs ./lab/learning-101-60000.gz 48 30 '{"bearing":0.4,"centered":true,"learningCap":0.05,"repeats":3}'
node tools/plasticity.mjs ./lab/open-101-60000.gz 48 1 '{"bearing":0.4,"repeats":3}'
node tools/second-visit.mjs ./lab/learning-101-60000.gz 16
node tools/neural-replay.mjs ./lab/learning-101-60000.gz units 3500
node tools/neural-replay.mjs ./lab/learning-101-60000.gz learning 3500
node tools/neural-replay.mjs ./lab/learning-101-60000.gz slow 3500
node tools/brain-challenge.mjs ./lab/learning-101-60000.gz 40 matched
node tools/neutral-circuits.mjs 101 100000 4096 ./lab/learning-101-100000.gz > markers101.json
node tools/neutral-circuits.mjs --summary markers101.json
node --expose-gc tools/brain-bench.mjs ../reference/src 500 ./lab/open-101-60000.gz
```

Repeat the Learning ocean and marker commands for 102–110. To combine the ten seas, pass all ten distinct marker files after `--summary`. Save all redirected JSON as UTF-8. In Windows PowerShell 5, redirect from a UTF-8 shell instead of using its default UTF-16 output format.

The reference used the existing Open ocean rules. To repeat the regular-world check, run the two builds from the same seed and compare the JSON values from `world.serialize()` at ticks 20,000, 60,000 and 100,000. Before comparing, round-trip both objects through `JSON.stringify` and `JSON.parse` so optional values that never enter saves are treated alike.

For the prevalence of species forecasts, run the shared preset to 100,000 ticks on seeds 1–10. Over the last 20 surveys divide the sum of `attuned` and the sum of `students` respectively by the sum of `pop`. For the young, divide the sum of `youngTaught` by the sum of `young`. Average the resulting shares across seeds.

For a source comparison, run the standalone trial once per seed. The commands below illustrate the file format with two seeds. Run all 80 for the stated decision rule. An alternative is to generate a shared checkpoint and call the birth test directly.

```sh
node tools/species-sources.mjs 401 > trial401.json
node tools/species-sources.mjs 402 > trial402.json
node tools/species-sources.mjs --summary trial401.json trial402.json
node tools/open-ocean.mjs 301 30000 shared ./lab
node tools/experience-replay.mjs ./lab/shared-301-30000.gz '{"sourceTest":true,"warmup":1800,"enrol":3600,"follow":3000}'
```

Use a separate checkout of `d760a29` for the benchmark's reference directory. Checkpoints from the new experiments contain optional data the reference cannot interpret. Giving both builds the same start controls initial population and geography. Running two different policies can still produce different numbers of animals during the timing interval. The benchmark reports work per animal as well as time per tick.

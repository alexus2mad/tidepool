# What an open-ocean family can inherit

These experiments used the first open-ocean profile at revision `645e2f0`. Use that revision for the reproduction commands below. See [schools in mature seas](persistence.md) for the current profile, changes to motion sensing and the follow-up experiments.

In that **Open ocean** profile, the first animal can find food and avoid rising toxin levels. It has no steering response to the movement of its relatives or the direction of a hunter. The founder can still spare its own kind when it bites. A steering response has to appear in descendants.

## What changed

- Each animal senses the local direction and speed of nearby members of its species. The current alone produces no swimming signal. An approaching meat-eater produces a stronger bearing signal as its apparent size and closing speed grow. The simulation still classifies potential threats by diet, size and aspect. The brain cannot read an attacker's target.
- The recurrent network is still 72 → 16 → 13. An inherited mutation can redirect the input of a working pathway to any other directional sense with either sign. Another can duplicate a neuron across the body's midline, reversing lateral inputs and the turn output while preserving forward inputs and scalar outputs. The copy replaces a weak neuron. Neither mutation knows which direction helps. Point mutation continues at 65% of the previous rate for the network.
- Moving bands redistribute plankton between adjacent water cells without creating it. Young descendants are less sensitive to weak food gradients for 150 ticks. At every third birth, an asexual parent producing plant eaters can invest 82% of its reserves in a brood of five with independent headings. One fifth of that investment returns to detritus. A newly acquired gift can change clutch size.
- Gifts can still trigger ink, leaps or other defensive reflexes. New gifts supply no neural steering toward kin or away from a threat. Existing physical advantages of swimming in a wake and of crowding a hunter's view remain. There is no reward for a school detection. The browser only runs the open-ocean observer during a search.
- Earlier saved oceans keep their rules. In code, `new World(seed)` uses the new open-ocean profile. Callers passing an explicit options object can spread `OCEAN` first. The Nursery and estuary remain [separate experiments](schooling.md).

## Testing a sighting

**Follow next school** starts the observer. A qualifying group has at least four free prey with steady companions, aligned velocity and at least 40 pixels of travel over 110 ticks. The [full criterion](schooling.md#counting-a-school) checks both displacement and the animals' own swimming. In **Test a family**, choose **Last school** for an ungifted participant from a sighting, or **Following** for a swimmer under the camera. These samples are independent of the turn-response ranking.

The tanks test copies of an inherited brain, with learning off. They do not replay that swimmer's lifetime. In a group test, silence either kin movement or kin position. In a duel, the right-hand swimmer loses threat bearing, proximity and closing speed. It can still detect a neighbour. Both sides start identically, then their paths and random draws can diverge.

## Replaying a real group

We also reran the whole sea from its seed. For each of four early examples, the first qualifying ungifted group was observed for 110 ticks leading up to detection and 180 more ticks. We erased only the kin velocity inputs in the working brains of those individuals, leaving their genomes and offspring unchanged. A second detector scored only that cohort every ten ticks. There are 19 possible readings after the initial window.

Choosing a group because it was detected favours the original swim. We repeated the comparison eight times per group with a different heading change of up to 0.03 radians per individual, matched between arms. A control fork had to reproduce the original positions, angles, sizes, velocities and capture flags exactly at every tick. Each table cell lists intact / muted.

| Sea | First tick | Members | Original school readings out of 19 | Repeats with school at first tick out of 8 | All repeat readings out of 152 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 6,660 | 5 | 2 / 0 | 2 / 0 | 5 / 0 |
| 4 | 4,360 | 5 | 3 / 2 | 8 / 8 | 18 / 19 |
| 5 | 11,100 | 4 | 3 / 1 | 8 / 2 | 64 / 38 |
| 7 | 5,380 | 4 | 14 / 16 | 8 / 7 | 105 / 111 |

Sea 5 is the most promising case for responding to kin movement. Sea 2 is sensitive even to small disturbances. The two other groups can travel together with the movement signal muted. Three groups were siblings. Shared instincts, birthplace, the position of kin and a food gradient can all help a group move together. These readings are repeated observations of four groups.

## Testing avoidance without picking good dodgers

Six fresh seeds ran 8,000 ticks. From living ungifted prey older than 150 ticks we sampled up to 16 at random per sea, at most one per primary parent, before scoring any turns. Seed 106 went extinct and restarted once. It had no eligible adult at the sample. We kept the empty result.

Each donor faced four fresh approach geometries from both sides with the same standard hunter. At tick 240, **free** means alive and outside the jaws. A held animal might yet escape. Reversing just the lateral threat signal preserves distance and closing speed. It tests whether turning the correct way matters.

| Sea | Donors | Starts | Free, intact | Free, muted | Free, left and right swapped |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 101 | 16 | 128 | 4 | 5 | 11 |
| 102 | 16 | 128 | 9 | 4 | 8 |
| 103 | 16 | 128 | 18 | 10 | 15 |
| 104 | 16 | 128 | 15 | 15 | 13 |
| 105 | 16 | 128 | 28 | 2 | 11 |
| 106 | 0 | 0 | — | — | — |
| Total | 80 | 640 | 74 | 36 | 58 |

Of 80 donors, 16 finished free more often with full senses, five less often and 59 equally often. Sea 105 supplied 26 of the 38 extra free finishes. A separate probe classifies a strong response by a score above 0.3 or below −0.3. The 24 away-turners finished free in 47 / 10 / 7 of 192 attempts, in table order. For the 14 toward-turners the result reversed to 5 / 13 / 28 of 112. Some wild-born prey have inherited a turn that helps them escape this hunter. Relatives and repeated approaches are dependent observations.

We repeated the entire sample after moving the probe before each challenge and generating 32 mutation-only descendants per donor at the same generation depth. The identities and all encounter outcomes matched exactly. Among 2,560 reference brains, 510 turned strongly away (19.9%) and 490 toward (19.1%). Among the 80 wild samples the counts were 24 (30%) and 14 (17.5%). The reference omits mating, stress, gifts and shared lineage history. Nineteen of the 24 strong away-turners came from just two seas. These differences are not sufficient to attribute the behaviour to natural selection.

## Ten longer seas

The sources were ten single-cell oceans, seeds 1–10, each run for 100,000 ticks with the same rules. The previous exploratory runs included some of these seeds. This is a longer evaluation of frozen rules. Only the separate avoidance sample above used six fresh seeds.

Nine seas produced a qualifying group made entirely of ungifted prey. In eight seas at least four members were older than 150 ticks. Swimming in a school was rare. The detector scored 1,188 of 76,633,338 free prey observations (0.00155%). Of 178 readings where the largest school was entirely ungifted, 122 fell in the first 20,000 ticks and just three in the last 20,000. Sea 3 restarted once before tick 20,000. All ten stayed above 100 animals thereafter.

| Sea | Restarts | Lowest population after 20k | Mean population last 20k | Surveys with ≥3 hunters out of last 20 | First school tick | Largest school | Ungifted readings | Older readings | Schooling % |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 611 | 1248 | 20 | 16930 | 5 | 16 | 12 | 0.00081 |
| 2 | 0 | 570 | 1200 | 20 | 5870 | 7 | 84 | 60 | 0.00483 |
| 3 | 1 | 545 | 1064 | 20 | 20630 | 4 | 16 | 9 | 0.00080 |
| 4 | 0 | 389 | 1050 | 18 | 4360 | 6 | 3 | 1 | 0.00318 |
| 5 | 0 | 456 | 1149 | 20 | 11100 | 4 | 3 | 3 | 0.00015 |
| 6 | 0 | 589 | 1107 | 20 | 9810 | 5 | 2 | 0 | 0.00049 |
| 7 | 0 | 550 | 973 | 20 | 5380 | 8 | 26 | 18 | 0.00257 |
| 8 | 0 | 442 | 973 | 20 | 32250 | 6 | 15 | 15 | 0.00189 |
| 9 | 0 | 498 | 869 | 20 | — | 0 | 0 | 0 | 0.00000 |
| 10 | 0 | 561 | 1047 | 13 | 10390 | 5 | 13 | 11 | 0.00076 |

The population minimum uses every tick. The means and hunter counts use 1,000-tick surveys. Hunters have diet above 0.5. Every ten ticks we inspected the largest qualifying school. **Ungifted** counts readings where every member was an ungifted descendant. **Older** requires at least four of those members older than 150 ticks. A long swim contributes repeated readings. **Schooling %** uses all qualifying schools and all free prey observations, including gifted animals.

### Can a family reproduce the behaviour?

For the first two results columns we took a high-scoring member of an observed ungifted group and, separately, the highest scoring eligible swimmer across all 1,000-tick surveys. We scored their inherited turns toward the motion of kin. Each trial used 16 copies, four starting arrangements and 360 ticks. We disabled hunters, drafting and confusion in these tanks. The values are percentages of prey observations spent schooling, in order with **intact senses / kin motion muted / both kin directions muted**. A dash means no qualifying example.

For the duel we picked the strongest turn away among surveyed ungifted prey that had sensed a threat. We counted free finishes out of 32 mirrored challenges with **intact / muted** sensing. Both tests deliberately pick exemplary donors. Their scores cannot estimate the frequency of a tactic.

| Sea | School member % | High scorer % | Duel free | Align % | Turn away % | Turn toward % |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.5/0.0/1.3 | 46.6/0.0/0.0 | 31/31 | 30.7/26.5 | 47.9/27.3 | 19.9/32.0 |
| 2 | 27.1/9.5/9.9 | 0.0/0.0/0.0 | 21/2 | 51.6/27.3 | 43.1/29.8 | 27.8/28.2 |
| 3 | 6.8/5.1/5.2 | 0.0/0.0/0.0 | 0/0 | 37.3/25.5 | 20.8/26.3 | 58.9/31.3 |
| 4 | 0.0/0.0/0.0 | 0.0/0.0/1.0 | 0/0 | 13.8/24.4 | 24.3/28.7 | 50.0/32.5 |
| 5 | 4.7/4.0/3.8 | 50.7/0.0/0.0 | 2/1 | 34.8/25.3 | 31.4/28.7 | 32.7/28.7 |
| 6 | 0.0/0.0/0.0 | 0.0/0.0/0.0 | 29/18 | 32.6/22.8 | 57.9/30.3 | 19.9/24.8 |
| 7 | 55.6/26.8/36.2 | 35.0/0.0/0.0 | 0/0 | 36.7/23.3 | 35.0/28.0 | 33.9/26.8 |
| 8 | 0.0/0.0/2.9 | 1.8/0.0/0.0 | 27/0 | 22.0/34.3 | 45.7/27.8 | 23.0/30.0 |
| 9 | — | 12.0/0.0/0.0 | 0/0 | 33.8/24.5 | 36.0/26.5 | 35.1/34.3 |
| 10 | 0.0/0.0/15.7 | 0.9/0.0/0.0 | 30/2 | 49.0/25.3 | 45.0/30.3 | 22.7/27.3 |

The final three columns compare wild / mutation-only responses to a probe using the same 0.3 threshold. The wild sample counts all eligible swimmers in each survey and can count an individual more than once. The reference mutates a founder along independent lines to generation depths sampled from that sea. Neither the reference nor the tanks can establish whether a response increases lifetime reproduction.

Two sampled school members stand out. In the tanks, silencing kin motion reduced schooling from 27.1% to 9.5% for the sea 2 donor and from 55.6% to 26.8% for the sea 7 donor. Yet the original sea 7 siblings also travelled together with motion cues muted in the wild replay. Being capable of a response and using it in a particular group are different questions.

The ten deliberately selected duel donors finished free 140 times out of 320 with their senses, versus 54 without threat cues. Five donors benefited and five tied. Those results are much stronger than in the sample chosen before probing. The mean share of strong away turns was 37.0% across the first 20,000 ticks of surveys and 37.7% over the final 20,000, while strong turns in the opposite direction grew from 18.6% to 37.2%. These are pooled swimmer observations. No general tendency toward coordinated predator evasion was established.

## Reproduction

Run from the repository root with Node. These commands print JSON to standard output. Repeat the first command with seeds 1 through 10, the second with 2, 4, 5 and 7, and the third with 101 through 106. The optional `--frames` flag includes the recorded tracks rounded to two decimal places. Scoring uses the original precision.

```sh
node tools/open-ocean.mjs 1 100000
node tools/rewind.mjs 5 12000 --jitter --frames
node tools/holdout.mjs 101 8000
node test/open-ocean.mjs
node test/evasion.mjs
```

**Regression check.** The original 30,000-tick seed 42 test reached exactly 20 generations, one short of its requirement. It had 1,011 living animals and no restart. The smoke test now allows 40,000 ticks, keeps the requirement of more than 20 generations and explicitly fails on a restart. Seed 42 reached generation 25 with 846 living animals. This test checks continued reproduction. A single seed cannot establish an ecological trend.

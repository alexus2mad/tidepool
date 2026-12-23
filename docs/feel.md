# What makes a sea pleasant to watch

The brief for tidepool's look, motion and interface. Research first, then the
rules drawn from it. Each finding says how far it can be trusted, because most
writing about "satisfying" visuals is opinion.

## What the research supports

| Finding | Strength | What it means here |
|---|---|---|
| What is easy to perceive is liked more: contrast, symmetry, clear figure and ground ([Reber, Schwarz & Winkielman 2004](https://pages.ucsd.edu/~pwinkielman/reber-schwarz-winkielman-beauty-PSPR-2004.pdf)) | Good: an established theory with many supporting experiments | A creature must read at a glance against the water. The floor stays quieter than the life above it. |
| Watching fish calms people, and more fish hold attention longer ([Exeter and Plymouth 2015](https://news-archive.exeter.ac.uk/2015/july/title_463208_en.html)) | Mixed: 84 people at one public tank; [another study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6747257) found better mood but no steady change in heart rate | The sea is the product. Panels get out of its way. |
| Of moving noise patterns, the slowest-changing were liked best ([Isherwood et al. 2021](https://www.sciencedirect.com/science/article/pii/S0042698921000158)) | Fair: a direct test, but on abstract noise, and [the loops' real speed was not controlled](https://library.imaging.org/jpi/articles/5/0/jpi0141) | Water, light and plants move slowly, on several overlapping rhythms, never one visible beat. |
| Slow motion lowers perceived arousal ([PLOS ONE 2018](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0199161)) | Fair: film clips of people, not water | Ambient motion is slow. Fast motion is kept for things that really are fast, such as a strike. |
| Curves are preferred to angles ([meta-analysis of 61 studies](https://dspace.uib.es/xmlui/handle/11201/162892?show=full)) | Good, though it weakens for complex real objects | Curved bodies, fins, plants and panel corners. |
| Natural-looking movement is preferred ([study of drawn movements](https://pmc.ncbi.nlm.nih.gov/articles/PMC9292284)) | Fair | Fish swim by real fish kinematics. |
| Mid-complexity fractals (D about 1.3 to 1.5) are preferred ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC8416160)) | Fair for preference; the often quoted 60% faster recovery from stress traces to one author | Layered natural detail in the floor and the plants: neither flat nor busy. |
| Smoother motion looks better: a clear gain from 60 to 120 frames a second, a smaller one to 240 ([Kuroki](https://scite.ai/authors/yoshihiko-kuroki-zLLMrY), [Emoto et al.](https://www.jstage.jst.go.jp/article/itej/65/8/65_8_1208/_article/-char/en)) | Good | Draw at the screen's own rate, and place creatures for that exact moment. |
| Colours are liked for what they recall; clear-water blues do well ([Palmer & Schloss 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2889342)) | Good on average; people differ | Clear blue and teal water. No murky brown washes over it. |
| More feedback is not better. Feedback tied to real success helped; amplifying it hurt ([Kao et al. 2024, 1,699 people](https://spiral.imperial.ac.uk/entities/publication/253c32f5-d124-4a23-88b5-9aaaf114608d)) | Good: large and pre-registered, but an action game | Effects only mark real events. No screen shake, no confetti. |
| Large moving backgrounds can cause discomfort ([web.dev](https://web.dev/learn/accessibility/motion)) | Good; an accessibility rule | Little parallax, no swaying camera, and the reduced-motion setting is honoured. |

There is no direct peer-reviewed study of "oddly satisfying" videos
([Live Science](https://www.livescience.com/62091-oddlysatisfying-videos-satisfying.html)).
The usual explanations (completion, symmetry, repetition) are plausible guesses,
so nothing here rests on them.

## The physics behind it

- **Swimming.** A wave runs from head to tail, with sideways amplitude
  A(s) = 0.02 - 0.0825 s + 0.1625 s² body lengths (s from 0 at the nose to 1 at
  the tail) and a wavelength of about 1.05 body lengths.
- **Tail beat.** Efficient swimmers keep the Strouhal number f·A/U between 0.2
  and 0.4. With a tail sweep of 0.2 body lengths and St = 0.3, a fish moves
  about 0.67 body lengths per beat. So the beat follows distance swum, and tails
  never look disconnected from the water.
- **Burst and coast.** Many fish beat a few times, then glide with a nearly
  straight body ([tetra study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7809443)).
  Amplitude therefore follows effort and fades smoothly.
- **Light in water.** Red is absorbed first and blue last, exponentially with
  distance (Beer-Lambert). Caustics are light gathered by surface waves.
- **Interface motion.** A critically damped spring starts from the current speed
  and never overshoots, so a movement can be redirected midway without a jolt.
  All smoothing uses elapsed time, never a fixed step per frame.
- **Colour.** Species colours are chosen in OKLCH, where equal lightness looks
  equal. In HSL, yellow glares and blue sinks at the same setting.

## Rules

1. **Nothing jumps.** Position, heading, size, light and camera are continuous.
   Creatures grow in at birth and fade at death.
2. **Slow world, quick life.** The ambience drifts; only creatures dart.
3. **One thing stands out.** Life over floor, the followed creature over the rest.
4. **Motion means something.** Every effect marks a real event in the simulation.
5. **The sea comes first.** Panels are quiet, can be hidden together, and answer
   at once.
6. **No rings, circles or dark blots on the map.** Soft, irregular shapes only.
7. **Smoothness beats detail.** When frames run late, detail goes first.

## Eating and hunting

What a strike looks like follows what it is; nothing is staged.

- Predators bend *before* they strike ([pike](https://cob.silverchair.com/jeb/article/207/3/535/15301/Strikes-and-startles-of-northern-pike-Esox-lucius)), so a hunter coils into an S and lets go.
- Forward motion does most of the work, and suction only the last bit ([review](https://experts.nau.edu/en/publications/suction-ram-and-biting-deviations-and-limitations-to-the-capture-/)), so it lunges with open jaws, and small prey is sucked in at the end.
- Big prey mostly goes down head first, and takes longer the deeper its body ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC5590994/)). Prey is hidden from the lips inward, never faded out, and a lump travels down the hunter.
- Between the bite and the swallow, prey hangs from the teeth where they hit it and whips about in bouts, with rests between. The hunter's head shakes with it, and its jaws snap down again after. How hard and how long is what the simulation works out, not a loop. Limp prey stops beating its tail.
- When two hunters hold one prey, both mouths are drawn on it, and when it changes owner it slides across instead of jumping.
- Tearing is our own design: ragged bites missing, a few loose scales, and a thin reddish haze that is gone in about a second. No pools, no clouds.
- The dead stay the same fish, now limp and pale, and are picked down to the ribs. Their eyes cloud over within about two seconds; prey that is only spent keeps clear eyes, so a milky eye always means dead.
- Grazers peck and loosen crumbs of algae, filter feeders swim with open mouths, sifters raise small puffs of silt, each as fast as it is really eating.

## Gifts

One soft event for each use, never a flicker, a ring or a hard dark blot. Each shows what it does without a label, is clear from close by and quiet from afar. A gifted species has the body of the real animal, so it can be told by its shape before it does anything.

- **Pistol shrimp:** the claw snaps one bright bubble that collapses at once; the rest burst out, drift apart and rise, and the hunter visibly turns away.
- **Squid:** a cone of bubbles stays where it was. **Octopus:** brown-violet ink stays where it was let go, swells, frays and thins out in about two seconds.
- **Electric eel:** a single pale glow with thin branching threads, gone in half a second.
- **Jellyfish:** pale threads to what it touched, with a spark running down each. **Hagfish:** a milky film and loose strands on the biter's jaws.
- **Mantis shrimp:** a small bubble at the point of the blow collapses with a spark.
- **Lionfish:** venom flies as a line of droplets and leaves a thin green trace behind the weakened prey.
- **Gulper eel:** the water streaks into its open mouth. **Anglerfish:** a small warm light on a thread that breathes slowly.
- **Flatfish:** the colour of the floor eases in as it settles. The one you follow stays easier to make out.
- **Bristle worm:** the shed tail twists and sinks, and its owner is shorter until it has grown back.
- **Flying fish:** droplets and foam where it leaves the water, and a smaller splash where it comes down.
- **Dolphin, sea turtle, swordfish:** no effect of their own; body and movement show it.

## From one creature to another

When the camera changes creature it zooms out, crosses, and zooms in along the smoothest path (van Wijk and Nuij, *Smooth and efficient zooming and panning*, 2003), aiming at where the creature is now. It takes 1.2 to 2.6 s, across the whole sea too; short hops just glide. With reduced motion it arrives at once.

## How it will be judged

Taste cannot be measured here, but smoothness can: per creature, how often it
stands still for a frame while moving, how much its speed jitters between
frames, frame pacing, and the cost of drawing. These are recorded before and
after on the same sea.

## Words

- **On screen: names, numbers and controls.** What needs explaining is a tooltip, or
  folded under *More* and *How it works*. A fact is shown when there is something to say.
- **The tutorial is three things to do**, one line each: zoom out, speed up, follow.
  A step ends when it is done; *Skip* ends them all; the help can show it again.
- **A newcomer starts with the panels folded:** the sea, one creature, one thing to do.

## On a phone

- **The sea is the screen.** Two rows at the bottom (species, and the one you
  follow) and four round buttons at the top. Everything else is a sheet that
  covers at most about half, one at a time, swiped away or closed by touching the sea.
- **One tap follows a species.** The strip lists the commonest first, and holds
  still for 4 seconds after it is touched, so nothing moves from under a finger.
- **Nothing to press is smaller than 44 px** on the main screen, and a tap finds a
  creature within 24 px of the finger.
- **A pinch never lets go** of the creature you follow.
- **The camera keeps up.** A spring trails a swimmer; on a small screen it may trail
  by a tenth of the screen's shorter side, then it aims ahead.

## What was measured

The same mature sea (seed 4, about 700 moving creatures), 6 seconds per view, on
an RTX 4070 Ti with a 165 Hz screen. "Before" is the old drawing without
playback; "after" is playback, springs and the GPU scene.

| | whole sea, before | after | zoom 3, before | after |
|---|---|---|---|---|
| frames a second | 55 | 165 | 55 | 164 |
| frames where a moving creature stands still | 2.9% | 1.2% | 4% | 0.9% |
| jitter of speed, frame to frame | 0.262 | 0.033 | 0.316 | 0.031 |
| jitter of turning | 1.55 | 0.16 | 1.68 | 0.15 |
| drawing work on the processor | 3.7 ms | 1.1 ms | 0.4 ms | 0.2 ms |

Two cautions. Part of the lower jitter comes from the higher frame rate, whose
steps are shorter. And the drawing times leave out the graphics card's own work:
on a software renderer the scene steps down to its lowest detail by itself, but
ordinary laptops and phones have not been measured.

A third caution, found later: these jitter figures divide by the time a frame's
drawing began, which itself wobbles. Measured on the animation's own clock, speed
jitter is 0.012 and turning 0.11, before and after strikes were added. During
strikes, no seized, freed or swallowed prey moved further in one frame than the
fastest ordinary swimmer (three runs of 40 s, at 1x and 16x).

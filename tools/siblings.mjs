// Randomized loss of a sense in a living ocean. No edits to the genome,
// steering, mating, or inheritance. Only this offline study mutes inputs.
// node tools/siblings.mjs 2 35000
import os from 'node:os';
import { World } from '../src/sim.js';
import { IN, N_HID } from '../src/brain.js';
import { probe } from '../src/probe.js';
import { mulberry32 } from '../src/rng.js';

const seed = Number(process.argv[2] ?? 2), ticks = Number(process.argv[3] ?? 35000);
const follow = 2000;
if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(ticks) || ticks < follow) throw Error('Expected a seed and at least 2000 ticks');
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL);
const rng = mulberry32(seed ^ 0x105e77);
const enrolled = new Map(), descendants = new Map(), queue = [], rows = [];
let step = 0;
class Study extends World {
  reproduce(parent, mate) {
    const start = this.creatures.length;
    super.reproduce(parent, mate);
    const n = this.creatures.length - start;
    if (!n) return;
    // Count via the primary parent only. Keep every focal fish under
    // observation, even if its own parent is already in the experiment.
    const focal = enrolled.get(parent.id), ancestor = descendants.get(parent.id);
    if (focal || ancestor) for (let i = start; i < this.creatures.length; i++) {
      const child = this.creatures[i];
      if (focal) {
        focal.kids.push(child);
        descendants.set(child.id, focal);
      }
      if (ancestor) ancestor.grand.push(child);
    }
    if (n !== 5 || mate || step < 10000 || step > ticks - follow) return;
    const g = this.creatures[start].genome;
    if (g.gift || g.diet > 0.3) return;
    // Two random littermates, one in each arm. Leave the rest alone.
    const a = Math.floor(rng() * n), b = (a + 1 + Math.floor(rng() * (n - 1))) % n;
    const pair = [a, b].map(i => {
      const c = this.creatures[start + i], record = { c, kids: [], grand: [] };
      enrolled.set(c.id, record);
      return record;
    });
    // Only the input cache of the second swimmer. Learning operates on
    // the output layer. Its descendants inherit the original full genome.
    pair[1].c.wT.fill(0, IN.kinHead * N_HID, (IN.kinHead + 2) * N_HID);
    queue.push({ pair, birth: step, align: probe(g).align });
  }
}
const alive = list => list.reduce((sum, c) => sum + Number(c.alive), 0);
function score({ c, kids, grand }) {
  enrolled.delete(c.id);
  for (const k of kids) descendants.delete(k.id);
  return { id: c.id, alive: +c.alive, cause: c.cause, born: kids.length, kids: alive(kids), grand: alive(grand) };
}
const w = new Study(seed);
for (step = 1; step <= ticks; step++) {
  w.step();
  while (queue.length && queue[0].birth + follow <= step) {
    const { pair, birth, align } = queue.shift();
    rows.push({ birth, align, intact: score(pair[0]), muted: score(pair[1]) });
  }
  if (!(step % 5000)) console.error(step, rows.length, w.creatures.length);
}
console.log(JSON.stringify({ seed, ticks, follow, rows }));

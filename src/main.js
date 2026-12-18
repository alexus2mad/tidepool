import { World } from './sim.js';
import { Renderer } from './render.js';
import { SpeciesRiver, drawBrain } from './charts.js';
import { hashString } from './rng.js';

const $ = (id) => document.getElementById(id);
const canvas = $('world');

// ---------------------------------------------------------------- world setup
const WORDS = ['kelp', 'brine', 'reef', 'coral', 'abyss', 'lagoon', 'shoal', 'tide', 'spray', 'drift', 'nacre', 'krill', 'salt', 'foam', 'deep', 'gyre'];
const randomSeedName = () => `${WORDS[(Math.random() * WORDS.length) | 0]}-${(Math.random() * 9000 + 1000) | 0}`;

function seedFromName(name) {
  return /^\d+$/.test(name) ? Number(name) >>> 0 : hashString(name);
}

const params = new URLSearchParams(location.search);
let seedName = params.get('seed') || randomSeedName();
let world = new World(seedFromName(seedName));
const renderer = new Renderer(canvas, world);
const river = new SpeciesRiver($('river'));

let speed = 1;
let tool = 'inspect';
let selected = null;
let followNote = '';
let hoverSpecies = null;
let lastHistoryLen = -1;
let lastRiverHover = null;

function syncUrl() {
  const u = new URL(location.href);
  u.searchParams.set('seed', seedName);
  history.replaceState(null, '', u);
}

function resetWorld(name) {
  seedName = name;
  world = new World(seedFromName(seedName), {
    foodRate: Number($('foodRate').value),
    mutation: Number($('mutation').value),
  });
  renderer.setWorld(world);
  renderer.cam.zoom = 0;
  renderer.clampZoom();
  select(null);
  lastHistoryLen = -1;
  $('seed').value = seedName;
  $('events').innerHTML = '';
  syncUrl();
}

$('seed').value = seedName;
syncUrl();

// start zoomed so the pool fills the screen nicely
renderer.cam.zoom = 0;
renderer.clampZoom();

// ---------------------------------------------------------------- selection
function select(c, note = '') {
  selected = c;
  followNote = note;
  $('inspector').classList.toggle('empty', !c);
  if (!c) return;
  updateInspector();
}

function handleSelectedDeath() {
  if (!selected || selected.alive) return;
  const dead = selected;
  const cause = dead.cause === 'eaten' ? 'was eaten' : dead.cause === 'old age' ? 'died of old age' : 'starved';
  // follow the lineage: a living child first, then any kin
  let heir = world.creatures.find((c) => c.parentId === dead.id);
  let note = '';
  if (heir) note = `parent ${cause}; following its child`;
  else {
    heir = world.creatures.find((c) => c.species === dead.species);
    if (heir) note = `previous one ${cause}; following kin`;
  }
  if (heir) select(heir, note);
  else {
    select(null);
    pushToast(`The creature you followed ${cause}. Its species is gone.`);
  }
}

// ---------------------------------------------------------------- input
const pointers = new Map();
let dragMoved = 0;
let pinchDist = 0;

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragMoved = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
  if (tool === 'feed' && pointers.size === 1) {
    const [wx, wy] = renderer.toWorld(e.clientX, e.clientY);
    world.feed(wx, wy);
  } else canvas.classList.add('dragging');
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) renderer.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinchDist);
    pinchDist = d;
    dragMoved += 10;
    return;
  }
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (tool === 'feed') {
    const [wx, wy] = renderer.toWorld(e.clientX, e.clientY);
    world.feed(wx, wy, 3);
  } else {
    renderer.pan(dx, dy);
    if (dragMoved > 6 && selected) select(null);
  }
});

function endPointer(e) {
  const had = pointers.delete(e.pointerId);
  canvas.classList.remove('dragging');
  if (!had || tool !== 'inspect' || dragMoved > 6 || pointers.size > 0) return;
  const [wx, wy] = renderer.toWorld(e.clientX, e.clientY);
  const c = world.creatureAt(wx, wy, 10 / renderer.cam.zoom + 4);
  select(c);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId);
  canvas.classList.remove('dragging');
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    renderer.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
  },
  { passive: false },
);

window.addEventListener('resize', () => renderer.resize());

function setSpeed(s) {
  speed = s;
  document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s));
}
function setTool(t) {
  tool = t;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  canvas.classList.toggle('feed', t === 'feed');
}
document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));

let speedBeforePause = 1;
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || $('aboutDialog').open) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (speed === 0) setSpeed(speedBeforePause || 1);
    else {
      speedBeforePause = speed;
      setSpeed(0);
    }
  } else if (e.key >= '1' && e.key <= '4') setSpeed([1, 4, 16, 64][Number(e.key) - 1]);
  else if (e.key === 'f' || e.key === 'F') setTool(tool === 'feed' ? 'inspect' : 'feed');
  else if (e.key === 'Escape') select(null);
  else if (e.key === '?') $('aboutDialog').showModal();
});

$('iClose').addEventListener('click', () => select(null));

$('foodRate').addEventListener('input', (e) => {
  world.opts.foodRate = Number(e.target.value);
  $('foodRateOut').textContent = Number(e.target.value).toFixed(1);
});
$('mutation').addEventListener('input', (e) => {
  world.opts.mutation = Number(e.target.value);
  $('mutationOut').textContent = Number(e.target.value).toFixed(1) + '×';
});

$('newWorld').addEventListener('click', () => resetWorld(randomSeedName()));
$('seed').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.value.trim()) {
    resetWorld(e.target.value.trim());
    e.target.blur();
  }
});
$('about').addEventListener('click', () => $('aboutDialog').showModal());
$('panelToggle').addEventListener('click', () => $('panel').classList.toggle('collapsed'));

$('speciesList').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  followSpecies(Number(li.dataset.id));
});
$('speciesList').addEventListener('mouseover', (e) => {
  const li = e.target.closest('li[data-id]');
  hoverSpecies = li ? Number(li.dataset.id) : null;
});
let listHover = false;
$('speciesList').addEventListener('mouseenter', () => (listHover = true));
$('speciesList').addEventListener('mouseleave', () => {
  listHover = false;
  hoverSpecies = null;
});

function followSpecies(id) {
  let best = null;
  for (const c of world.creatures) if (c.species === id && (!best || c.age > best.age)) best = c;
  if (best) select(best, 'eldest of its species');
}

const riverCanvas = $('river');
const tip = $('riverTip');
riverCanvas.addEventListener('mousemove', (e) => {
  const r = riverCanvas.getBoundingClientRect();
  const id = river.speciesAt(e.clientX - r.left, e.clientY - r.top);
  hoverSpecies = id;
  const sp = id !== null ? world.species.get(id) : null;
  if (sp) {
    const fr = riverCanvas.parentElement.getBoundingClientRect();
    const status = sp.extinct === null ? `${sp.count} alive` : `extinct at t=${sp.extinct.toLocaleString()}`;
    tip.innerHTML = `<i style="color:hsl(${sp.hue},75%,70%)">${sp.name}</i> · ${status} · peak ${sp.peak}`;
    tip.style.left = `${e.clientX - fr.left}px`;
    tip.style.top = `${e.clientY - fr.top}px`;
    tip.classList.add('show');
  } else tip.classList.remove('show');
});
riverCanvas.addEventListener('mouseleave', () => {
  hoverSpecies = null;
  tip.classList.remove('show');
});
riverCanvas.addEventListener('click', () => {
  if (hoverSpecies !== null) followSpecies(hoverSpecies);
});

// ---------------------------------------------------------------- UI updates
const fmt = (n) => n.toLocaleString();
const dietWord = (d) => (d > 0.6 ? 'predator' : d > 0.3 ? 'omnivore' : 'grazer');

function updateStats() {
  $('sTick').textContent = fmt(world.tick);
  $('sPop').textContent = fmt(world.creatures.length);
  const live = world.livingSpecies();
  $('sSpecies').textContent = live.length;
  $('sGen').textContent = fmt(world.stats.maxGen);
  $('sFood').textContent = fmt(world.food.length);
  $('sKills').textContent = fmt(world.stats.kills);

  let h = 0, o = 0, c = 0;
  for (const cr of world.creatures) {
    const d = cr.genome.diet;
    if (d < 0.3) h++;
    else if (d < 0.6) o++;
    else c++;
  }
  const n = Math.max(1, world.creatures.length);
  $('dHerb').style.width = `${(h / n) * 100}%`;
  $('dOmni').style.width = `${(o / n) * 100}%`;
  $('dCarn').style.width = `${(c / n) * 100}%`;

  if (listHover) return;
  const list = live.slice(0, 8);
  $('speciesList').innerHTML = list
    .map(
      (s) =>
        `<li data-id="${s.id}"><span class="dot" style="background:hsl(${s.hue},70%,58%);box-shadow:0 0 8px hsl(${s.hue},70%,50%)"></span>` +
        `<span class="nm">${s.name}<small>${dietWord(s.diet)}</small></span><span class="ct">${s.count}</span></li>`,
    )
    .join('');
}

function updateInspector() {
  const c = selected;
  if (!c) return;
  const sp = world.species.get(c.species);
  const hue = sp ? sp.hue : 0;
  $('iSwatch').style.background = `hsl(${hue},70%,58%)`;
  $('iSwatch').style.color = `hsl(${hue},70%,50%)`;
  $('iName').textContent = sp ? sp.name : '—';
  $('iSub').textContent = `#${c.id} · generation ${c.gen} · ${dietWord(c.genome.diet)}` + (followNote ? ` · ${followNote}` : '');
  $('iEnergy').style.width = `${Math.max(0, Math.min(100, (c.energy / c.cap) * 100))}%`;
  const traits = [
    ['size', c.size.toFixed(1)],
    ['sense', c.genome.sense.toFixed(0)],
    ['diet', `${Math.round(c.genome.diet * 100)}% meat`],
    ['age', `${fmt(c.age)}/${fmt(Math.round(c.lifespan))}`],
    ['children', c.children],
    ['meals', c.eaten + c.kills],
  ];
  $('iTraits').innerHTML = traits.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}

function updateEvents() {
  const evs = world.events;
  const last = evs.length ? evs[evs.length - 1] : null;
  const key = last ? last.tick + last.text : '';
  if (key === updateEvents.key) return;
  updateEvents.key = key;
  const recent = evs.slice(-6).reverse();
  $('events').innerHTML = recent
    .map((e, i) => `<li class="${e.kind}" style="opacity:${1 - i * 0.14}"><time>t${fmt(e.tick)}</time>${e.text}</li>`)
    .join('');
}

function pushToast(text) {
  world.log(text, 'death');
}

// ---------------------------------------------------------------- main loop
let lastUi = 0;
function frame(now) {
  if (speed > 0) {
    const budget = performance.now() + 14;
    for (let i = 0; i < speed; i++) {
      world.step();
      if (performance.now() > budget) break;
    }
  }
  handleSelectedDeath();
  if (selected) renderer.follow(selected);
  renderer.draw(selected, hoverSpecies);
  if (selected) {
    const sp = world.species.get(selected.species);
    drawBrain($('brain'), selected, sp ? sp.hue : 0);
  }

  if (now - lastUi > 200) {
    lastUi = now;
    updateStats();
    updateInspector();
    updateEvents();
  }
  if (world.history.length !== lastHistoryLen || hoverSpecies !== lastRiverHover) {
    lastHistoryLen = world.history.length;
    lastRiverHover = hoverSpecies;
    river.draw(world, hoverSpecies);
  }
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  lastHistoryLen = -1;
});

updateStats();
requestAnimationFrame(frame);

// first-visit hint
try {
  if (!localStorage.getItem('tidepool.seenAbout')) {
    localStorage.setItem('tidepool.seenAbout', '1');
    setTimeout(() => $('aboutDialog').showModal(), 600);
  }
} catch {}

import { genomeToDNA, dnaToGenome, guildWord, GIFTS, SCENARIOS } from './sim.js?v=202612271347';
import { Engine } from './view.js?v=202612271347';
import { Renderer } from './render.js?v=202612271347';
import { SpeciesRiver, TreeOfLife, TraitChart, InstinctChart, drawBrain, markAt } from './charts.js?v=202612271347';
import { probe, INSTINCTS, INSTINCT_THRESHOLD } from './probe.js?v=202612271347';
import { Soundscape } from './sound.js?v=202612271347';
import { hashString } from './rng.js?v=202612271347';
import { drawAlmanac, partOfDay } from './almanac.js?v=202612271347';
import { FieldGuide } from './fieldguide.js?v=202612271347';
import { Minimap } from './minimap.js?v=202612271347';
import { Phone, PHONE, swipeDown } from './phone.js?v=202612271347';
import { portrait } from './scene-gl.js?v=202612271347';
import { giftAnimal } from './gift-fx.js?v=202612271347';
import { tint, retint } from './color.js?v=202612271347';
import { showTrial } from './trial-view.js?v=202612271347';

const $ = (id) => document.getElementById(id);
// The app never scrolls as a page; if focus or anything else nudges it sideways, snap back.
window.addEventListener('scroll', () => {
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
});
const canvas = $('world');
const celsius = (t) => Math.round(2 + t * 38);

// ---------------------------------------------------------------- world setup
const WORDS = ['kelp', 'brine', 'reef', 'coral', 'abyss', 'lagoon', 'shoal', 'tide', 'spray', 'drift', 'nacre', 'krill', 'salt', 'foam', 'deep', 'gyre'];
const randomSeedName = () => `${WORDS[(Math.random() * WORDS.length) | 0]}-${(Math.random() * 9000 + 1000) | 0}`;
const seedFromName = (name) => (/^\d+$/.test(name) ? Number(name) >>> 0 : hashString(name));

const params = new URLSearchParams(location.search);
let seedName = params.get('seed');
// The simulation runs in a Web Worker (see host.js); `world` is the page's
// mirror of it, rebuilt from snapshots, with the same fields the UI reads.
const engine = new Engine({
  onReady: (m) => onReady(m),
  onSnap: (m, sel) => onSnap(m, sel),
  onSaved: (m) => onSaved(m),
  onTrial: (m) => {
    if ($('nursery').hidden || $('trialDialog').open || m.seed !== world.seed) return;
    const previous = speed;
    setSpeed(0);
    showTrial(m, () => setSpeed(previous));
  },
  onIntroduced: (m) => (pendingFollow = m.spId),
  onWarn: (msg) => toast(msg),
  onError: (msg) => onEngineError(msg),
});
const world = engine.view;
engine.send({ type: 'init', seedName, fallbackName: randomSeedName(), scenario: params.get('scenario') });

// on small screens the sea gets the screen: the field guide and the history start folded
if (window.matchMedia('(max-width: 1000px)').matches) document.body.classList.add('guide-folded');
if (PHONE.matches) document.body.classList.add('guide-folded', 'dock-folded');
try {
  if (localStorage.getItem('tidepool.guideFolded') === '1') document.body.classList.add('guide-folded');
  if (localStorage.getItem('tidepool.dockFolded') === '1') document.body.classList.add('dock-folded');
} catch {}
$('guideTab').hidden = !document.body.classList.contains('guide-folded');

const renderer = new Renderer(canvas, world);

// keep the camera centred on the part of the screen the panels don't cover
function updateInsets() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (document.body.classList.contains('watching')) return renderer.setInsets({ left: 0, top: 0, right: 0, bottom: 0 });
  if (PHONE.matches) {
    // (heights, not places: a sheet may still be on its way)
    const has = (k) => document.body.classList.contains(k);
    const sheet = !has('guide-folded') ? $('guide') : !has('dock-folded') ? $('dock') : has('m-details') && selected ? $('inspector') : null;
    const low = $('mDock').offsetHeight, side = sheet && vw > vh;
    document.documentElement.style.setProperty('--low', `${low}px`);
    return renderer.setInsets({ left: 0, top: $('mTop').offsetHeight, right: side ? sheet.offsetWidth : 0, bottom: sheet && !side ? sheet.offsetHeight : low + ($('coach').hidden || vw > vh ? 0 : $('coach').offsetHeight) });
  }
  const narrow = vw <= 760;
  const top = $('topbar').getBoundingClientRect().bottom;
  const bottom = vh - $('dock').getBoundingClientRect().top;
  const left = !narrow && !document.body.classList.contains('guide-folded') ? $('guide').getBoundingClientRect().right : 0;
  const right = !narrow && !$('inspector').classList.contains('empty') ? vw - $('inspector').getBoundingClientRect().left : 0;
  renderer.setInsets({ left, top, right, bottom });
}
const charts = {
  river: new SpeciesRiver($('river')),
  tree: new TreeOfLife($('river')),
  traits: new TraitChart($('river')),
  instincts: new InstinctChart($('river')),
};
const sound = new Soundscape();

let view = 'river';
let listHover = false;
let speed = 1;
let tool = 'inspect';
let selected = null;
let followNote = '';
updateInsets();
let hoverSpecies = null;
let chartDirty = true;
let lastHistoryLen = -1;
let lastChartHover = null;
let lastEventSeq = world.eventSeq;

function syncUrl() {
  const u = new URL(location.href);
  u.searchParams.set('seed', seedName);
  const sc = world.opts.scenario;
  if (sc && sc !== 'open') u.searchParams.set('scenario', sc);
  else u.searchParams.delete('scenario');
  history.replaceState(null, '', u);
  $('scenarioName').textContent = sc && sc !== 'open' ? SCENARIOS[sc]?.name ?? sc : '';
  $('worldTitle').textContent = seedName;
  document.title = `${seedName} · tidepool`;
}

function syncSliders() {
  const o = world.opts;
  $('fertility').value = o.fertility;
  $('fertilityOut').textContent = Number(o.fertility).toFixed(1) + '×';
  $('seasons').value = o.seasons;
  $('seasonsOut').textContent = `${Math.round(o.seasons * 100)}%`;
  $('mutation').value = o.mutation;
  $('mutationOut').textContent = Number(o.mutation).toFixed(1) + '×';
  $('plagues').checked = o.plagues !== false;
}

function resetWorld(name, scenarioKey = world.opts.scenario || 'open') {
  seedName = name;
  // a scenario sets its own conditions; the open ocean keeps the viewer's sliders
  const keep =
    scenarioKey === 'open'
      ? { fertility: Number($('fertility').value), seasons: Number($('seasons').value), mutation: Number($('mutation').value), plagues: $('plagues').checked }
      : {};
  engine.send({ type: 'new', seedName, scenario: scenarioKey, keep });
  listHover = false; // never keep showing the old world's species
  select(null);
  chartDirty = true;
  $('seed').value = seedName;
  updateEvents.key = null;
}

// The host has a world ready: a new one, or the saved pool resumed.
let welcomed = false;
let cameraOnLife = false;
let firstVisit = false;
try {
  firstVisit = localStorage.getItem('tidepool.coach') === null && !localStorage.getItem('tidepool.seenAbout');
} catch {
  // storage unavailable: like any other visit
}
if (firstVisit) {
  // a newcomer sees the sea, one creature and one thing to do; the choice is kept until they open a panel
  document.body.classList.add('guide-folded', 'dock-folded');
  $('guideTab').hidden = false;
  try {
    localStorage.setItem('tidepool.guideFolded', '1');
    localStorage.setItem('tidepool.dockFolded', '1');
  } catch {}
}
function onReady(m) {
  school = [];
  seekingSchool = false;
  $('nursery').hidden = m.opts.origin !== 'nursery' && !m.opts.freeResponses;
  $('tidalStock').hidden = !m.opts.tides;
  const lab = m.opts.scenario === 'learning' || m.opts.scenario === 'shared';
  $('returnSea').hidden = m.opts.origin !== 'nursery' && !lab;
  // Opening a lab always resumes it when possible. Only the explicit
  // "Start this world" action should start the experiment over.
  const next = m.opts.scenario === 'learning' ? 'shared' : 'learning';
  $('switchLab').dataset.next = next;
  $('switchLab').textContent = 'Open ' + SCENARIOS[next].name;
  $('switchLab').title = SCENARIOS[next].blurb + ' Each experiment has its own save.';
  $('switchLab').hidden = false;
  $('saved').textContent = '';
  showSchoolChoice();
  seedName = m.seedName;
  $('seed').value = seedName;
  syncSliders();
  syncUrl();
  lastEventSeq = 0;
  newsSeen = -1;
  $('events').textContent = '';
  chronicleKey = null;
  updateEvents.key = null;
  chartDirty = true;
  renderer.cam.zoom = defaultZoom();
  cameraOnLife = !m.resumed; // a new world: open on the first cell
  if (m.resumed && !welcomed) {
    welcomed = true;
    setTimeout(() => toast(`Welcome back. Year ${m.year}, ${m.pop} creatures.`), 400);
  }
  minimapDirty = true;
}

const CAUSES = { vanished: 'had just died', eruption: 'was buried by an eruption', attacked: 'was killed in a fight', 'toxic prey': 'was poisoned by its prey', mobbed: 'was torn apart by a swarm', eaten: 'was eaten', 'old age': 'died of old age', meteor: 'was killed by the meteor', plague: 'died of the plague', poisoned: 'was poisoned', heat: 'died of the heat', cold: 'died of the cold' };
const causeText = (c) => CAUSES[c] || 'starved';
let pendingFollow = null;
function onSnap(m, sel) {
  if (cameraOnLife && world.creatures.length) {
    // The nursery starts scattered. Show it all unless following a founder.
    cameraOnLife = false;
    const c = world.creatures[0];
    if (world.opts.origin === 'nursery' && !firstVisit) {
      renderer.halt();
      renderer.cam.x = world.W / 2;
      renderer.cam.y = world.H / 2;
      renderer.cam.zoom = renderer.fitZoom();
    } else {
      renderer.cam.x = c.x;
      renderer.cam.y = c.y;
      renderer.cam.zoom = renderer.clamp(Math.max(defaultZoom(), firstVisit ? 4 : 2.2));
    }
    if (firstVisit) select(c, world.opts.origin === 'cell' ? 'the first of all' : '');
    firstVisit = false;
  }
  if (pendingFollow !== null && m.sum && world.species.has(pendingFollow)) {
    followSpecies(pendingFollow);
    pendingFollow = null;
  }
  if (m.tide !== undefined) {
    const text = `Plankton supply · ${Math.round(m.tide * 100)}%`;
    if ($('tidalStock').textContent !== text) $('tidalStock').textContent = text;
  }
  if (m.school && (seekingSchool || !world.opts.freeResponses)) {
    const was = school.length;
    school = m.school.map((id) => world.byId.get(id)).filter((c) => c && c.strike !== 4);
    if (school.length < 4) school = [];
    if (seekingSchool && school.length) followSchool();
    else if (was !== school.length) showSchoolChoice();
  }
  if (!sel || sel.n !== choice) return; // (late news of the one followed before is not a death)
  if (sel.gone) {
    if (selected) {
      witness(sel.cause);
      Object.assign(heirNext, { creature: null, up: false, note: `The creature you followed ${causeText(sel.cause)}, and its species is gone.` });
    }
  } else if (heirNext && !sel.heir) toHeir(performance.now());
  else if (selected && sel.creature !== selected) {
    // the one we followed died; the host now follows its child, or its kin
    // (the camera stays to see what becomes of it, and leaves a moment later)
    const cause = causeText(sel.cause), up = sel.heir === 'killer';
    if (up) for (const id of sel.eaten) foodChain.push(world.species.get(id)?.name || 'a lost species');
    else foodChain.length = 0;
    const note = up ? chainNote(sel.cause) : sel.heir === 'child' ? `parent ${cause}; following its child` : `previous one ${cause}; following kin`;
    witness(sel.cause);
    Object.assign(heirNext, { creature: sel.creature, note, up });
    toHeir(performance.now());
  }
}
let heirNext = null;
// Stay with the one that died: its body sinks and is picked at, or its eater swims off with it.
const WITNESS = 3000, WITNESS_EATEN = 2500; // ms
function witness(cause) {
  if (heirNext) return;
  heirNext = { at: performance.now() + (cause === 'eaten' ? WITNESS_EATEN : WITNESS) };
  followNote = causeText(cause);
  updateInspector();
}
// Up the food chain: those followed so far, each eaten by the next.
const foodChain = [];
function chainNote(cause) {
  const n = foodChain.length + 1, last = foodChain.slice(-3).reverse(), did = cause === 'eaten' ? 'ate' : 'killed';
  const nth = n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  return `${did} ${last.join(', which ate ')}${n > 4 ? '…' : ''} · ${nth} in the chain`;
}
function toHeir(now) {
  if (!heirNext || now < heirNext.at) return;
  if (heirNext.up) {
    // (following the action, give the new one at least 8 s)
    directorAt = now;
    huntAt = Math.max(huntAt, now - 6000);
    hunting = null;
  }
  if (!heirNext.creature) {
    const { note } = heirNext;
    select(null, '', true);
    toast(note);
    return;
  }
  selected = heirNext.creature;
  followNote = heirNext.note;
  heirNext = null;
  updateInspector();
}

function onEngineError(msg) {
  console.error('tidepool simulation error', msg);
  setSpeed(0);
  toast(`Something went wrong in the simulation (${msg}). It is paused. Press Space to try to continue.`);
}

// Start close enough that creatures read as creatures, even on huge screens.
function defaultZoom() {
  return renderer.clamp(Math.max(renderer.coverZoom(), Math.min(1.6, renderer.vw / 1500)));
}

// Keep the incoming scenario and seed in the address bar until onReady.
// The initial view has no scenario yet and would erase a shared lab link.
$('seed').value = seedName ?? '';
syncSliders();
renderer.cam.zoom = defaultZoom();

// ---------------------------------------------------------------- persistence
// The host saves the pool itself every 20 s (IndexedDB, compressed); the page
// asks for an extra save when it is hidden or closed.
function saveNow() {
  engine.send({ type: 'save' });
}
function onSaved(m) {
  if (m.ok) {
    $('saved').textContent = `sea saved · tick ${m.tick.toLocaleString()}`;
    $('saved').title = `${Math.round(m.bytes / 1024)} KB stored (${Math.round(m.raw / 1024)} KB uncompressed)`;
  } else $('saved').textContent = `could not save (${m.error})`;
}
document.addEventListener('visibilitychange', () => {
  engine.send({ type: 'visible', visible: !document.hidden });
  if (document.visibilityState === 'hidden') saveNow();
});
window.addEventListener('pagehide', saveNow);

// ---------------------------------------------------------------- selection
let choice = 0; // counts the viewer's choices
let school = [], seekingSchool = false;
function showSchoolChoice() {
  const button = $('findSchool');
  button.classList.toggle('on', seekingSchool);
  button.setAttribute('aria-pressed', String(seekingSchool));
  button.textContent = seekingSchool ? 'Cancel search' : school.length ? `Follow school of ${school.length}` : 'Follow next school';
}
$('testFamily').addEventListener('click', () => engine.send({ type: 'trial' }));
function followSchool() {
  // Pick one near the middle once. Keep following it if the group breaks
  // up, even when a different group becomes the largest on the next tick.
  let x = 0, y = 0;
  for (const c of school) { x += c.x; y += c.y; }
  x /= school.length;
  y /= school.length;
  const distance = (c) => Math.hypot(c.x - x, c.y - y);
  const c = school.reduce((a, b) => distance(a) < distance(b) ? a : b);
  const count = school.length, span = Math.max(60, ...school.map(distance)) + distance(c) + 18;
  select(c);
  renderer.zoomTo(Math.min(4, Math.min(renderer.safeW, renderer.safeH) / (2 * span)));
  toast(`Found a school of ${count}`);
}
$('findSchool').addEventListener('click', () => {
  seekingSchool = !seekingSchool;
  if (world.opts.freeResponses) engine.send({ type: 'watchSchools', on: seekingSchool });
  showSchoolChoice();
  if (!seekingSchool) return toast('School search cancelled');
  closeSheets();
  if (director) setDirector(false);
  if (school.length) followSchool();
  else toast(speed ? 'Watching for a school' : 'Resume to look for a school');
});

function select(c, note = '', automatic = false) {
  if (seekingSchool && !automatic) {
    if (world.opts.freeResponses) {
      engine.send({ type: 'watchSchools', on: false });
      school = [];
    }
    seekingSchool = false;
    showSchoolChoice();
  }
  selected = c;
  heirNext = null;
  foodChain.length = 0;
  followNote = note;
  engine.send({ type: 'select', id: c ? c.id : null, n: ++choice, species: c ? c.species : null });
  $('inspector').classList.toggle('empty', !c);
  if (!c) document.body.classList.remove('m-details');
  if (!c) phone.mark(null);
  document.body.classList.toggle('inspecting', !!c);
  guide.highlight(c ? c.species : null);
  if (c) updateInspector();
  clearTimeout(select.t);
  select.t = setTimeout(updateInsets, 320);
}

function followSpecies(id, note = '') {
  // the nearest one that is well: an old or a starving one would soon be gone
  let best = null, least = Infinity;
  for (const c of world.creatures) {
    if (c.species !== id) continue;
    const d = Math.hypot(c.x - renderer.cam.x, c.y - renderer.cam.y) + (c.energy < 0.25 || c.strike === 4 || c.age > 2600 ? 1e6 : 0);
    if (d < least) (least = d), (best = c);
  }
  if (best) {
    select(best, note);
    if (watching) renderer.zoomTo(2.2 + Math.random() * 1.6);
    else if (renderer.cam.zoom < (PHONE.matches ? 2.5 : 1)) renderer.zoomTo(PHONE.matches ? 3.5 : 1.4);
  } else if (!director) toast('That species is extinct.');
}

// "Follow the action": the camera goes wherever the Chronicle's latest news is
// (a milestone, a plague, a species on the rise), staying at least 12 s on each,
// and checks in on the leading species when nothing happens for a while.
let director = false;
let directorAt = 0;
let directorSeq = 0;
function setDirector(on, quiet = false) {
  director = on;
  $('director').checked = on;
  directorSeq = world.eventSeq;
  directorAt = 0;
  if (on && !quiet) toast('Following the action');
}
// Hunts are worth being there for: when a hunter closes in, follow it until
// its meal is over or its prey has got away.
let hunting = null;
let huntAt = -1e9;
function followHunt(now) {
  if (hunting) {
    const c = hunting.c;
    if (selected !== c) hunting = null; // (the viewer chose someone else, or it died)
    else {
      if (c.strike || world.stalk.some(([id]) => id === c.id)) hunting.busy = now;
      if (now - hunting.busy < 5000 && now - hunting.from < 20000) return true;
      hunting = null;
    }
    huntAt = now;
    return false;
  }
  if (now - huntAt < 14000 || now - directorAt < 6000 || !world.stalk) return false;
  // (one close by: a hunt is over before the camera has crossed the sea)
  let c = null, best = 0.1;
  for (const [id, s] of world.stalk) {
    const o = world.byId.get(id);
    if (!o) continue;
    const v = s * Math.exp(-Math.hypot(o.x - renderer.cam.x, o.y - renderer.cam.y) / 1100);
    if (v > best) (best = v), (c = o);
  }
  if (!c) return false;
  hunting = { c, from: now, busy: now };
  directorAt = now;
  select(c, 'on the hunt');
  renderer.zoomTo(Math.max(3, Math.min(6, 26 / c.radius)));
  return true;
}
function directorTick(now) {
  if (!director || heirNext) return;
  if (followHunt(now)) return;
  let pick = null;
  for (const e of world.events) {
    if (e.seq > directorSeq && e.sp !== undefined && world.species.has(e.sp) && e.kind !== 'death') pick = e;
  }
  if (world.events.length) directorSeq = Math.max(directorSeq, world.events[world.events.length - 1].seq);
  if (pick && now - directorAt > 12000) {
    directorAt = now;
    followSpecies(pick.sp, 'following the news');
  } else if (now - directorAt > (watching ? 20000 : 30000)) {
    // when watching, wander among the ten commonest species
    const top = world.livingSpecies()[watching ? Math.floor(Math.random() * Math.min(10, world.livingSpecies().length)) : 0];
    if (top) {
      directorAt = now;
      followSpecies(top.id, 'checking in on the leading species');
    }
  }
}
$('director').addEventListener('change', (e) => setDirector(e.target.checked));

// ---------------------------------------------------------------- input: canvas
const pointers = new Map();
let reefErase = false;
let dragMoved = 0;
let slop = 6; // how far a click may wander, px
let pinched = false; // two fingers since the first came down
let pinchDist = 0;

function applyTool(sx, sy, dragging) {
  if (!renderer.insidePool(sx, sy)) return;
  const [wx, wy] = renderer.toWorld(sx, sy);
  if (tool === 'feed') {
    engine.cmd('feed', { x: wx, y: wy, n: dragging ? 3 : 12 });
    renderer.addEffect('feed', wx, wy, dragging ? 16 : 34);
  } else if (tool === 'reef') {
    if (reefErase) engine.cmd('eraseRocks', { x: wx, y: wy, r: 26 / Math.max(0.6, renderer.cam.zoom) + 10 });
    else {
      // lay stones every 14 units along the path since the last one, so even a
      // fast flick of the mouse leaves a continuous, watertight reef
      const last = applyTool.lastRock;
      if (!dragging || !last) {
        engine.cmd('addRocks', { list: [[wx, wy, 16]] });
        applyTool.lastRock = [wx, wy];
      } else {
        const dx = wx - last[0];
        const dy = wy - last[1];
        const steps = Math.floor(Math.hypot(dx, dy) / 14);
        const list = [];
        for (let i = 1; i <= steps; i++) list.push([last[0] + (dx * i) / steps, last[1] + (dy * i) / steps, 16]);
        if (list.length) engine.cmd('addRocks', { list });
        if (steps > 0) applyTool.lastRock = [last[0] + dx, last[1] + dy];
      }
    }
  }
  else if (tool === 'meteor' && !dragging) {
    engine.cmd('cull', { x: wx, y: wy, r: 70 });
    renderer.addEffect('meteor', wx, wy, 70);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  if (PHONE.matches && (document.body.classList.contains('m-menu-open') || !document.body.classList.contains('guide-folded') || !document.body.classList.contains('dock-folded'))) return closeSheets(); // a tap on the sea puts the sheet away
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) pinched = false;
  dragMoved = 0;
  slop = e.pointerType === 'touch' ? 14 : 6; // (a finger is never quite still)
  if (pointers.size === 2) {
    pinched = true;
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
  reefErase = e.shiftKey;
  applyTool.lastRock = null;
  if (tool === 'meteor' && e.pointerType === 'touch') return; // (it falls when the finger lifts, unless it was a pinch)
  if (tool !== 'inspect' && pointers.size === 1) applyTool(e.clientX, e.clientY, false);
  else {
    canvas.classList.add('dragging');
    renderer.grab();
  }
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
  if (tool === 'feed' || tool === 'reef') applyTool(e.clientX, e.clientY, true);
  else if (tool === 'inspect') {
    // (after a pinch, the finger still down does not let go of the one followed)
    if (selected && (pinched || dragMoved <= slop)) return;
    renderer.pan(dx, dy);
    if (selected || (seekingSchool && dragMoved > slop)) select(null);
  }
});

canvas.addEventListener('pointerup', (e) => {
  const had = pointers.delete(e.pointerId);
  canvas.classList.remove('dragging');
  if (!pointers.size) renderer.release();
  if (had && tool === 'meteor' && e.pointerType === 'touch' && !pinched && dragMoved <= slop) return applyTool(e.clientX, e.clientY, false);
  if (!had || tool !== 'inspect' || dragMoved > slop || pinched || pointers.size > 0) return;
  if (!renderer.insidePool(e.clientX, e.clientY)) return select(null);
  const [wx, wy] = renderer.toWorld(e.clientX, e.clientY);
  select(world.creatureAt(wx, wy, (e.pointerType === 'touch' ? 24 : 10) / renderer.cam.zoom + 4));
});
canvas.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId);
  canvas.classList.remove('dragging');
  renderer.dragging = false;
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    // trackpads send many small deltas, mouse wheels a few large ones
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    const factor = Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0022);
    const sx = selected ? renderer.cx : e.clientX;
    const sy = selected ? renderer.cy : e.clientY;
    renderer.zoomSmooth(sx, sy, factor);
  },
  { passive: false },
);
canvas.addEventListener('dblclick', (e) => {
  if (tool !== 'inspect') return;
  renderer.zoomSmooth(e.clientX, e.clientY, 2);
});

$('zoomIn').addEventListener('click', () => renderer.zoomSmooth(renderer.cx, renderer.cy, 1.6));
$('zoomOut').addEventListener('click', () => renderer.zoomSmooth(renderer.cx, renderer.cy, 1 / 1.6));
$('zoomFit').addEventListener('click', () => {
  select(null);
  renderer.fit();
});

window.addEventListener('resize', () => {
  renderer.resize();
  updateInsets();
  slideMarks();
  chartDirty = true;
});

// ---------------------------------------------------------------- input: controls
let lastSpeed = 1;
function setSpeed(s) {
  speed = s;
  engine.send({ type: 'speed', speed: s });
  document.querySelectorAll('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === s));
  if (s) lastSpeed = s;
  $('mPause').innerHTML = s ? '<svg viewBox="0 0 16 16"><path d="M5.5 3.500v9M10.500 3.500v9" /></svg>' : '<svg viewBox="0 0 16 16"><path class="fill" d="M5 3l8 5-8 5z" /></svg>';
  $('mPause').setAttribute('aria-label', s ? 'Pause' : 'Go on');
  $('mSpeed').textContent = lastSpeed >= 64 ? 'max' : `${lastSpeed}×`;
  slideMarks();
}
function setTool(t) {
  tool = t;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  canvas.classList.toggle('feed', t === 'feed');
  canvas.classList.toggle('meteor', t === 'meteor');
  canvas.classList.toggle('reef', t === 'reef');
  $('mTool').hidden = t === 'inspect';
  $('mTool').textContent = { feed: 'Feeding', meteor: 'Meteor', reef: 'Reef', inspect: '' }[t] + '  ✕';
  slideMarks();
}
function setView(v) {
  view = v;
  $('river').hidden = v === 'chronicle';
  $('chronicle').hidden = v !== 'chronicle';
  chronicleKey = null;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  slideMarks();
  document.body.classList.toggle('tall-chart', v !== 'river');
  chartDirty = true;
  // the panels animate to their new size; re-measure once they settle
  setTimeout(() => {
    updateInsets();
    chartDirty = true;
  }, 320);
}
// The highlight of a segmented control slides from one choice to the next.
function slideMarks() {
  for (const seg of document.querySelectorAll('.seg, .tabs')) {
    const on = seg.querySelector('button.on');
    if (!on || !on.offsetWidth) continue;
    seg.style.setProperty('--x', `${on.offsetLeft}px`);
    seg.style.setProperty('--w', `${on.offsetWidth}px`);
  }
}
document.fonts?.ready.then(slideMarks);
document.querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

let speedBeforePause = 1;
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || document.querySelector('dialog[open]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (e.code === 'Space') {
    e.preventDefault();
    if (speed === 0) setSpeed(speedBeforePause || 1);
    else {
      speedBeforePause = speed;
      setSpeed(0);
    }
  } else if (k >= '1' && k <= '4') setSpeed([1, 4, 16, 64][Number(k) - 1]);
  else if (k === 'i' || k === 'I') setTool('inspect');
  else if (k === 'f' || k === 'F') setTool(tool === 'feed' ? 'inspect' : 'feed');
  else if (k === 'm' || k === 'M') setTool(tool === 'meteor' ? 'inspect' : 'meteor');
  else if (k === 't' || k === 'T') {
    $('tempMap').checked = !$('tempMap').checked;
    renderer.showTemp = $('tempMap').checked;
    updateLegend();
  }
  else if (k === 'r' || k === 'R') setTool(tool === 'reef' ? 'inspect' : 'reef');
  else if (k === 'c' || k === 'C') setContours(!renderer.showContours);
  else if (k === 'g' || k === 'G') setGuide(document.body.classList.contains('guide-folded'));
  else if (k === 'h' || k === 'H') setDock(document.body.classList.contains('dock-folded'));
  else if (k === 'l' || k === 'L') setLayers(layersPop.hidden);
  else if (k === 'w' || k === 'W') openWorld();
  else if (k === 'a' || k === 'A') setDirector(!director);
  else if (k === '+' || k === '=') renderer.zoomSmooth(renderer.cx, renderer.cy, 1.6);
  else if (k === '-' || k === '_') renderer.zoomSmooth(renderer.cx, renderer.cy, 1 / 1.6);
  else if (k === '0') {
    select(null);
    renderer.fit();
  } else if (k === 'v' || k === 'V') setWatch(!watching);
  else if (k === 'Escape') watching ? setWatch(false) : select(null);
  else if (k === '?') $('aboutDialog').showModal();
});

$('iClose').addEventListener('click', () => select(null));

const slider = (id, key, fmt) =>
  $(id).addEventListener('input', (e) => {
    world.opts[key] = Number(e.target.value);
    engine.cmd('setOpt', { key, value: Number(e.target.value) });
    $(id + 'Out').textContent = fmt(Number(e.target.value));
  });
slider('fertility', 'fertility', (v) => v.toFixed(1) + '×');
slider('seasons', 'seasons', (v) => `${Math.round(v * 100)}%`);
slider('mutation', 'mutation', (v) => v.toFixed(1) + '×');

$('tempMap').addEventListener('change', (e) => {
  renderer.showTemp = e.target.checked;
  updateLegend();
});
$('plagues').addEventListener('change', (e) => {
  world.opts.plagues = e.target.checked;
  engine.cmd('setOpt', { key: 'plagues', value: e.target.checked });
});

// snapshot: download the current view as a PNG
$('snapshot').addEventListener('click', () => {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const octx = out.getContext('2d');
  const gl = document.getElementById('ocean');
  if (gl) octx.drawImage(gl, 0, 0, out.width, out.height);
  octx.drawImage(canvas, 0, 0);
  out.toBlob((blob) => {
    if (!blob) return toast('Could not capture the view.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tidepool-${seedName}-t${world.tick}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Snapshot saved.');
  }, 'image/png');
});

$('splitOcean').addEventListener('click', () => {
  engine.cmd('splitOcean');
  renderer.fit();
  $('worldDialog').close();
  toast('Two walls now divide the sea.');
});
$('clearReefs').addEventListener('click', () => {
  if (!world.rocks.length) return toast('There are no reefs to clear.');
  engine.cmd('clearRocks');
  toast('The reefs are gone.');
});

// New world: pick a scenario
const menu = $('scenarioMenu');
menu.innerHTML = Object.entries(SCENARIOS)
  .filter(([, sc]) => !sc.labOnly)
  .map(([k, sc]) => `<button type="button" role="menuitem" data-scenario="${k}"><b>${sc.name}</b><span>${sc.blurb}</span></button>`)
  .join('');
menu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-scenario]');
  if (!b) return;
  $('worldDialog').close();
  resetWorld(randomSeedName(), b.dataset.scenario);
  renderer.fit();
  toast(SCENARIOS[b.dataset.scenario].name);
});
function openWorld() {
  const sc = world.opts.scenario || 'open';
  menu.querySelectorAll('[data-scenario]').forEach((b) => b.classList.toggle('current', b.dataset.scenario === sc));
  $('worldDialog').showModal();
}
$('worldName').addEventListener('click', openWorld);
function resumeSea(scenario) {
  $('worldDialog').close();
  select(null);
  listHover = false;
  pendingFollow = null;
  engine.send({ type: 'init', scenario, fallbackName: randomSeedName() });
}
$('returnSea').addEventListener('click', () => resumeSea('open'));
$('switchLab').addEventListener('click', () => resumeSea($('switchLab').dataset.next));
const startSeed = () => {
  const v = $('seed').value.trim();
  if (!v) return;
  $('worldDialog').close();
  resetWorld(v);
  renderer.fit();
};
$('seedGo').addEventListener('click', startSeed);
$('seed').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    startSeed();
  }
});
$('about').addEventListener('click', () => $('aboutDialog').showModal());

// the field guide, the history dock and the layers
function setGuide(open) {
  if (open) closeSheets('guide');
  document.body.classList.toggle('guide-folded', !open);
  $('guideTab').hidden = open;
  if (open && world.terrain) guide.update(world);
  try {
    localStorage.setItem('tidepool.guideFolded', open ? '0' : '1');
  } catch {}
  setTimeout(() => {
    updateInsets();
    chartDirty = true;
  }, 320);
}
$('guideToggle').addEventListener('click', () => setGuide(false));
$('guideTab').addEventListener('click', () => setGuide(true));
function setDock(open) {
  if (open) closeSheets('dock');
  document.body.classList.toggle('dock-folded', !open);
  $('dockToggle').setAttribute('aria-expanded', String(open));
  try {
    localStorage.setItem('tidepool.dockFolded', open ? '0' : '1');
  } catch {}
  setTimeout(() => {
    updateInsets();
    chartDirty = true;
  }, 320);
}
// ---- phones: one sheet at a time, each swiped away downward
const phone = new Phone({
  followSpecies: (id) => {
    closeSheets();
    followSpecies(id);
  },
  next: nextOfKind,
  close: () => select(null),
  details: setDetails,
});
function closeSheets(but) {
  if (!PHONE.matches) return;
  if (but !== 'menu') setMenu(false);
  if (but !== 'guide' && !document.body.classList.contains('guide-folded')) setGuide(false);
  if (but !== 'dock' && !document.body.classList.contains('dock-folded')) setDock(false);
  if (but !== 'details') setDetails(false);
}
function setMenu(open) {
  if (open) closeSheets('menu');
  document.body.classList.toggle('m-menu-open', open);
  $('mMenu').setAttribute('aria-hidden', String(!open));
  $('mMenuBtn').setAttribute('aria-expanded', String(open));
  if (open) $('mWhen').textContent = `${$('almanacWhen').textContent} · ${$('almanacSeason').textContent} · ${world.creatures.length.toLocaleString()} creatures`;
}
function setDetails(open) {
  if (open && !selected) return;
  if (open) closeSheets('details');
  document.body.classList.toggle('m-details', open);
  if (open) $('inspector').scrollTop = 0;
  updateInsets();
}
// On to another of the same species, in the order they were born.
function nextOfKind(dir) {
  if (!selected) return;
  const kin = world.creatures.filter((c) => c.species === selected.species && c !== selected && c.energy > 0.2).sort((a, b) => dir * (a.id - b.id));
  const c = kin.find((k) => dir * (k.id - selected.id) > 0) || kin[0];
  if (c) select(c);
  else toast('It is the only one of its kind.');
}
$('mMenuBtn').addEventListener('click', () => setMenu(!document.body.classList.contains('m-menu-open')));
$('mFit').addEventListener('click', () => $('zoomFit').click());
$('mAll').addEventListener('click', () => setGuide(true));
$('mPause').addEventListener('click', () => setSpeed(speed ? 0 : lastSpeed));
$('mSpeed').addEventListener('click', () => setSpeed({ 1: 4, 4: 16, 16: 64 }[lastSpeed] || 1));
$('mTool').addEventListener('click', () => setTool('inspect'));
$('mMenu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  e.stopPropagation(); // (or the view menu would close as it opens)
  setMenu(false);
  if (b.dataset.pick) {
    select(null);
    toast({ feed: 'Draw on the water', meteor: 'Tap where it should fall', reef: 'Draw on the water' }[b.dataset.pick]);
    return setTool(b.dataset.pick);
  }
  ({ history: () => setDock(true), layers: () => setLayers(true), watch: () => setWatch(true), world: () => $('worldName').click() }[b.dataset.go] || (() => $(b.dataset.go).click()))();
});
swipeDown($('guide'), $('guide'), () => setGuide(false));
swipeDown($('inspector'), $('inspector'), () => setDetails(false));
swipeDown($('dock'), $('dock').querySelector('.river-head'), () => setDock(false));
swipeDown($('mMenu'), $('mMenu'), () => setMenu(false));
swipeDown($('layersPop'), $('layersPop'), () => setLayers(false));
const measured = new ResizeObserver(updateInsets);
measured.observe($('mDock')); // (it grows by the card)
measured.observe($('coach'));
PHONE.addEventListener('change', () => {
  document.body.classList.remove('m-details', 'm-menu-open');
  if (PHONE.matches) document.body.classList.add('guide-folded', 'dock-folded');
  $('guideTab').hidden = !document.body.classList.contains('guide-folded');
  setTimeout(updateInsets, 350);
});

// Watch: everything but the sea slips away, and the camera goes by itself.
setSpeed(1); // (the buttons show it)
let watching = false;
let directorBefore = false;
let watchHint = 0;
function setWatch(on) {
  if (on === watching) return;
  watching = on;
  document.body.classList.toggle('watching', on);
  $('watch').setAttribute('aria-pressed', String(on));
  if (on) {
    directorBefore = director;
    setTool('inspect');
    setLayers(false);
    if (!director) setDirector(true, true);
    directorAt = selected ? performance.now() : 0;
    showWatchHint();
  } else {
    setDirector(directorBefore, true);
    $('watchHint').classList.remove('show');
  }
  updateInsets();
}
function showWatchHint() {
  if (!watching) return;
  $('watchHint').classList.add('show');
  document.body.classList.remove('idle');
  clearTimeout(watchHint);
  watchHint = setTimeout(() => {
    $('watchHint').classList.remove('show');
    document.body.classList.add('idle');
  }, 2600);
}
$('watch').addEventListener('click', () => setWatch(true));
$('watchHint').addEventListener('click', () => setWatch(false));
window.addEventListener('pointermove', showWatchHint);
$('dockToggle').addEventListener('click', () => setDock(document.body.classList.contains('dock-folded')));
const layersPop = $('layersPop');
function setLayers(open) {
  layersPop.hidden = !open;
  layersPop.style.top = layersPop.style.left = '';
  $('layersBtn').setAttribute('aria-expanded', String(open));
  if (open && !PHONE.matches) {
    const r = $('layersBtn').getBoundingClientRect();
    layersPop.style.top = `${r.bottom + 8}px`;
    layersPop.style.left = `${Math.max(8, Math.min(window.innerWidth - 290, r.right - 280))}px`;
  }
}
$('layersBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  setLayers(layersPop.hidden);
});
document.addEventListener('click', (e) => {
  if (!layersPop.hidden && !layersPop.contains(e.target) && e.target !== $('layersBtn')) setLayers(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !layersPop.hidden) setLayers(false);
});
function setContours(on) {
  renderer.showContours = on;
  $('contours').checked = on;
  updateLegend();
}
$('contours').addEventListener('change', (e) => setContours(e.target.checked));
// how the creature you follow is followed and marked; each choice is remembered
for (const id of ['foodChain', 'showFrame', 'showSenses']) {
  const set = (on) => {
    if (id === 'foodChain') engine.send({ type: 'foodChain', on });
    else renderer[id] = on;
    $(id).checked = on;
  };
  try {
    set(localStorage.getItem('tidepool.' + id) !== '0');
  } catch {
    set(true); // storage unavailable
  }
  $(id).addEventListener('change', (e) => {
    set(e.target.checked);
    try {
      localStorage.setItem('tidepool.' + id, e.target.checked ? '1' : '0');
    } catch {
      // private mode: only for this visit
    }
  });
}
function updateLegend() {
  const parts = [];
  if (renderer.showTemp) parts.push('<b>Temperature</b><div class="ramp" style="background:linear-gradient(to right,#2659f2,#80ccE6,#f2d873,#f2381f)"></div><div class="ends"><span>2°C</span><span>40°C</span></div>');
  if (renderer.showContours) parts.push('<b>Depth lines</b>a line for every tenth of the way down to the deepest trench');
  $('legend').innerHTML = parts.join('<br>');
  $('legend').hidden = !parts.length;
}
document.querySelectorAll('[data-filter]').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('on', x === b));
    guide.setFilter(b.dataset.filter);
    guide.update(world);
  }),
);

$('sound').addEventListener('click', () => {
  const on = sound.toggle();
  $('sound').setAttribute('aria-pressed', String(on));
});

// DNA sharing
$('copyDna').addEventListener('click', async () => {
  if (!selected || !selected.genome.w) return;
  const code = genomeToDNA(selected.genome, world.species.get(selected.species));
  try {
    await navigator.clipboard.writeText(code);
    toast('DNA copied. Paste it into "Release DNA" in any tidepool.');
  } catch {
    $('dnaInput').value = code;
    $('dnaError').textContent = 'Clipboard unavailable: copy the code above by hand.';
    $('dnaDialog').showModal();
  }
});
$('releaseDna').addEventListener('click', () => {
  $('worldDialog').close();
  $('dnaError').textContent = '';
  $('dnaDialog').showModal();
  $('dnaInput').focus();
});
$('dnaGo').addEventListener('click', (e) => {
  try {
    const code = $('dnaInput').value.trim();
    dnaToGenome(code); // check it here, so a bad code is reported in the dialog
    const [wx, wy] = renderer.toWorld(renderer.cx, renderer.cy);
    engine.cmd('introduce', { dna: code, x: wx, y: wy, n: 8 });
    renderer.addEffect('release', wx, wy, 60);
    $('dnaInput').value = '';
  } catch (err) {
    e.preventDefault();
    $('dnaError').textContent = err.message;
  }
});

// the field guide
const guide = new FieldGuide($('speciesList'), {
  onHover: (id) => (hoverSpecies = id),
  onClick: (id) => {
    closeSheets(); // (on a phone: out of the way of what was chosen)
    followSpecies(id);
  },
  onCount: (est, all) => {
    $('guideCount').textContent = `${est} species`;
    $('sSpecies').textContent = est;
    $('sSpecies').parentElement.title = `${est} established species (3+ members) · ${all} lineages in total`;
  },
});
// the minimap
const minimap = new Minimap($('minimap'), renderer, world);
minimap.onMove = () => (selected || seekingSchool) && select(null);
let minimapDirty = true;

// chart hover / click
const chartCanvas = $('river');
const tip = $('riverTip');
chartCanvas.addEventListener('mousemove', (e) => {
  const chart = charts[view];
  if (!chart.speciesAt) return;
  const r = chartCanvas.getBoundingClientRect();
  const fr0 = chartCanvas.parentElement.getBoundingClientRect();
  const mk = markAt(chart.layout, e.clientX - r.left, e.clientY - r.top);
  if (mk) {
    hoverSpecies = null;
    tip.innerHTML = `t=${mk.tick.toLocaleString()} · ${mk.text}`;
    tip.style.left = `${Math.min(fr0.width - 120, Math.max(120, e.clientX - fr0.left))}px`;
    tip.style.top = `${e.clientY - fr0.top + 34}px`;
    tip.classList.add('show');
    return;
  }
  const id = chart.speciesAt(e.clientX - r.left, e.clientY - r.top);
  hoverSpecies = id;
  const sp = id !== null ? world.species.get(id) : null;
  if (sp) {
    const fr = chartCanvas.parentElement.getBoundingClientRect();
    const status = sp.extinct === null ? `${sp.count} alive` : `extinct at t=${sp.extinct.toLocaleString()}`;
    const parent = sp.parent !== null ? world.species.get(sp.parent) : null;
    tip.innerHTML =
      `<i style="color:${tint(sp.hue, 0.8, 0.11)}">${sp.name}</i> · ${guildWord(sp.diet, sp.mouth)} · ${status} · peak ${sp.peak}` +
      (parent ? ` · from <i>${parent.name}</i>` : '') +
      (sp.invader ? ' · 🧬 invader' : '');
    tip.style.left = `${Math.min(fr.width - 160, Math.max(160, e.clientX - fr.left))}px`;
    tip.style.top = `${e.clientY - fr.top}px`;
    tip.classList.add('show');
  } else tip.classList.remove('show');
});
chartCanvas.addEventListener('mouseleave', () => {
  hoverSpecies = null;
  tip.classList.remove('show');
});
chartCanvas.addEventListener('click', (e) => {
  const chart = charts[view];
  if (chart.click) {
    const r = chartCanvas.getBoundingClientRect();
    if (chart.click(e.clientX - r.left, e.clientY - r.top)) {
      chartDirty = true;
      return;
    }
  }
  if (hoverSpecies !== null) followSpecies(hoverSpecies);
});

// ---------------------------------------------------------------- UI updates
const fmt = (n) => n.toLocaleString();

function updateStats() {
  $('sTick').textContent = fmt(world.tick);
  $('sPop').textContent = fmt(world.creatures.length);
  $('sGen').textContent = fmt(world.stats.maxGen);
  $('sFood').textContent = fmt(world.foodStock);
  $('sKills').textContent = fmt(world.stats.kills);
  updateAlmanac();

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

  guide.update(world, PHONE.matches && document.body.classList.contains('guide-folded'));
  phone.updateStrip(guide.order, selected ? selected.species : null);
  updateRecords();
}
function updateAlmanac() {
  const ocean = !!world.terrain;
  const p = ocean ? world.day : 0.25;
  const light = ocean ? world.light : 1;
  drawAlmanac($('almanacDial'), p, light);
  const dayN = ocean ? Math.floor(world.tick / (world.opts.dayLength || 1800)) + 1 : null;
  $('almanacWhen').textContent = ocean ? `${partOfDay(p)}, day ${dayN}` : 'Endless day';
  const season = world.opts.seasons > 0 ? world.seasonName() : 'eternal spring';
  $('almanacSeason').textContent = `${season[0].toUpperCase()}${season.slice(1)}, year ${world.year()}`;
}

function updateRecords() {
  const R = world.records || {};
  // the living can hold records too
  const L = world.liveRecords || {};
  const fromLive = (r, label) => {
    const sp = r && world.species.get(r.species);
    return r && sp ? { value: r.value, name: sp.name, hue: sp.hue, label: label + ' · alive' } : null;
  };
  const best = (a, b) => (!a ? b : !b ? a : b.value > a.value ? b : a);
  const rows = [
    ['oldest', best(R.oldest, fromLive(L.oldest, `${fmt(L.oldest?.value ?? 0)} ticks`))],
    ['most offspring', best(R.prolific, fromLive(L.prolific, `${L.prolific?.value} children`))],
    ['deadliest', best(R.deadliest, fromLive(L.deadliest, `${L.deadliest?.value} kills`))],
  ];
  // longest-lived species: extinct record vs. the oldest living established species
  let dyn = R.dynasty;
  for (const s of world.livingSpecies()) {
    const span = world.tick - s.born;
    if (s.peak >= 6 && (!dyn || span > dyn.value)) dyn = { value: span, name: s.name, hue: s.hue, label: `${fmt(span)} ticks · alive` };
  }
  rows.push(['longest dynasty', dyn]);
  const html = rows
    .filter(([, r]) => r && r.value > 0)
    .map(([k, r]) => `<dt>${k}</dt><dd title="${r.name}: ${r.label}"><i style="color:${tint(r.hue, 0.8, 0.11)}">${r.name}</i><small>${r.label}</small></dd>`)
    .join('');
  $('records').innerHTML = html || '<span class="none">Legends are still being written…</span>';
}

const mouthWords = (m) => (m < 0.23 ? 'filters plankton' : m < 0.37 ? 'filters, and scrapes a little' : m < 0.63 ? 'scrapes algae off the floor' : m < 0.77 ? 'scrapes, and sifts a little' : 'sifts detritus from the mud');

let portraitFor = null;
function updateInspector() {
  const c = selected;
  if (!c || !c.input) return; // its details arrive with the next snapshot
  const sp = world.species.get(c.species);
  if (sp) portrait($('iPortrait'), sp, { diet: c.genome.diet, size: Math.max(2.2, Math.min(4.6, c.size)), poison: c.genome.poison || 0, armour: c.genome.armour || 0, glow: c.glow, phase: c.phase, effort: c.effort, time: performance.now() / 1000 });
  const hue = sp ? sp.hue : 0;
  $('iSwatch').style.background = tint(hue);
  $('iSwatch').style.color = tint(hue, 0.66);
  $('iName').textContent = sp ? sp.name : '—';
  $('iSub').textContent = `${guildWord(c.genome.diet, c.genome.mouth)} · generation ${c.gen}` + (followNote ? ` · ${followNote}` : '');
  $('iEnergy').style.width = `${Math.max(0, Math.min(100, (c.energy / c.cap) * 100))}%`;
  if (sp) {
    let depth = 0;
    for (let p = sp.parent; p !== null && depth < 500; depth++) p = world.species.get(p)?.parent ?? null;
    const parent = sp.parent !== null ? world.species.get(sp.parent) : null;
    const bits = [
      `species ${fmt(world.tick - sp.born)} ticks old`,
      depth ? `${depth} ancestral species deep` : 'a founding lineage',
      `peak ${sp.peak}`,
    ];
    if (sp.plagues) bits.push(`survived ${sp.plagues} plague${sp.plagues > 1 ? 's' : ''}`);
    $('iSpecies').innerHTML = bits.join(' · ') + (parent ? ` · from <i style="color:${tint(parent.hue, 0.8, 0.1)}">${parent.name}</i>` : '');
  }
  const place = c.crevice ? 'tucked into a crevice' : c.inGrass ? 'down in the seagrass' : null;
  const other = c.strike ? world.byId.get(c.strikeWith) : null, osp = other && world.species.get(other.species), whom = osp ? osp.name : 'its prey';
  const jaws = !c.alive ? (heirNext ? followNote : 'dead') : c.strike === 1 ? `coiling to strike at ${whom}` : c.strike === 2 ? `lunging at ${whom}` : c.strike === 3 ? (c.contested ? `tugging over ${whom} with a rival` : c.stage === 2 ? `swallowing ${whom}` : c.stage === 1 ? `turning ${whom}, gone limp, head first` : c.gripping < 0.3 ? `losing its grip on ${whom}` : `${whom} locked in its jaws`) : c.strike === 5 ? `pulling at another hunter's ${whom}` : c.strike === 4 ? (c.contested ? 'pulled between two hunters' : c.stage > 0 ? `gone limp in the jaws of ${osp ? osp.name : 'a hunter'}` : c.gripping < 0.3 ? `nearly free of ${osp ? osp.name : 'a hunter'}` : `locked in the jaws of ${osp ? osp.name : 'a hunter'}`)
    : world.tick - c.snapTick < 50 ? { 3: 'feeding on a body', 5: 'biting something bigger', 4: 'fighting' }[c.snapKind] : null;
  const mood = jaws ? jaws : c.air ? 'gliding over the water' : c.shelled ? 'withdrawn into its shell' : c.stunned ? 'stunned' : c.spooked ? 'startled by bubbles' : c.lured ? 'drawn to a light' : c.venom ? 'weak with venom' : c.inked ? 'hidden by its ink' : c.mask > 0.6 ? 'blending in' : c.luring ? 'fishing with its light' : c.sick > 0 ? 'sick' : c.puffed ? 'puffed up' : c.carrying ? 'carrying a pebble' : c.nausea ? 'sickened by poisonous prey' : c.sprinting ? (c.seeThreat ? 'sprinting away' : c.seePrey ? 'sprinting after prey' : 'sprinting') : c.seeThreat ? (c.bush ? (c.exposed ? 'exposed in a crowded bush' : 'hiding in a bush from a threat') : c.covered ? 'hiding from a threat' : 'threatened') : c.energy < c.cap * 0.25 ? 'starving, slowed down' : c.toxStress > 0.25 ? 'poisoned by the water' : c.heatStress > 0.12 ? (c.temp > c.genome.tOpt ? 'overheating' : 'chilled') : c.seeking > 0 ? 'looking for a mate' : c.glow > 0.3 ? 'signalling' : c.bush ? (c.exposed ? 'in a crowded bush, exposed' : 'hiding in a bush') : c.covered ? 'in the kelp' : place ? (c.seeThreat ? `hiding, ${place}` : place) : c.seeFood ? 'foraging' : 'wandering';
  const sexual = c.genome.sexual;
  $('iMood').textContent = mood;
  phone.updateCard(c, sp, mood);
  const extra = c.genome.extra;
  const n = extra?.length ?? 0;
  const slow = (extra?.filter(e => e.slow).length ?? 0) +
    (c.genome.leak?.filter(v => v > 0.3).length ?? 0);
  const caption = n ? `· second layer · ${n} neuron${n === 1 ? '' : 's'}` : '';
  if ($('iLayer').textContent !== caption) {
    $('iLayer').textContent = caption;
    $('brain').setAttribute('aria-label', 'Live signals from senses to actions ' + caption);
  }
  const learns = world.opts.learning && c.genome.learn > 0.005 && world.opts.credit !== 0;
  const shift = world.learnedShift(c) * 100;
  // the essentials stay in view; the rest folds away, so the live brain fits on screen
  const vitals = [
    ['size', c.size < c.genome.size * 0.98 ? `${c.size.toFixed(1)}, growing to ${c.genome.size.toFixed(1)}` : c.size.toFixed(1)],
    ['diet', `${Math.round(c.genome.diet * 100)}% meat`],
    ['age', `${fmt(c.age)} of ${fmt(Math.round(c.lifespan))}`],
    ['children', c.children],
  ];
  // (said only when there is something to say)
  if (c.genome.gift) vitals.unshift([giftAnimal(c.species, c.genome.gift), `<b class="gift">${GIFTS[c.genome.gift]}</b>`]);
  const defences = [(c.genome.poison ?? 0) > 0.05 ? `poison ${Math.round(c.genome.poison * 100)}%` : '', (c.genome.armour ?? 0) > 0.05 ? `armour ${Math.round(c.genome.armour * 100)}%` : ''].filter(Boolean).join(' · ');
  if (defences) vitals.push(['defences', defences]);
  if (c.sick > 0 || c.immune > 0) vitals.push(['health', c.sick > 0 ? `sick ${c.sick}` : 'immune']);
  const more = [
    ['number', `#${c.id}`],
    ['adult size', c.genome.size.toFixed(1)],
    ['mouth', mouthWords(c.genome.mouth ?? 0.5)],
    ['eyes', (c.genome.eyes ?? 0) > 0.05 ? `keen, ${Math.round(c.genome.eyes * 100)}%: sees into cover` : 'ordinary'],
    ['worth eaten', c.nutrition ? Math.round(c.nutrition) : '–'],
    ['grows on', `${Math.round((c.genome.grow ?? 0.04) * 100)}% of what it eats, once grown`],
    ['sense', c.genome.sense.toFixed(0)],
    ['eaten', fmt(Math.round(c.eaten))],
    ['kills', c.kills],
    ['glow', `${Math.round(c.glow * 100)}%`],
    ['breeds', sexual < 0.05 ? 'alone (clones)' : sexual > 0.95 ? 'with a mate' : `with a mate ${Math.round(sexual * 100)}% of the time`],
    ['born of', c.mateId !== null ? 'two parents' : c.parentId !== null ? 'one parent' : 'the founding stock'],
    ['parasites', c.parasites > 0.02 ? `${Math.round(c.parasites * 100)}% load` : 'none'],
    ['water', `${celsius(c.temp)}°C` + (c.heatStress > 0.01 ? (c.temp > c.genome.tOpt ? ' · too hot' : ' · too cold') : ' · comfortable')],
    ['likes', `${celsius(c.genome.tOpt - c.genome.tWidth)}–${celsius(c.genome.tOpt + c.genome.tWidth)}°C`],
    ['toxins', `${Math.round(c.toxHere * 100)}% here · resists ${Math.round(c.genome.tox * 100)}%`],
    ['in its body', c.burden > 0.03 ? `${Math.round(c.burden * 100)}% toxic` : 'clean'],
    ['learning', learns ? `${shift > 0 && shift < 0.1 ? '&lt;0.1' : shift.toFixed(1)}% weight change` : 'off'],
    ...(learns && c.genome.explore != null ? [['exploration', `${Math.round(c.genome.explore * 100)}%`]] : []),
    ...(world.opts.collective ? [['species memory', c.samples ? `${c.samples} examples at birth` :
      c.genome.attune ? 'no examples at birth' : 'unused']] : []),
    ['memory', slow ? `${slow} slow neuron${slow > 1 ? 's' : ''}` : 'feedback only'],
  ];
  const dl = (rows) => rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('iTraits').innerHTML = dl(vitals);
  $('iMore').innerHTML = dl(more);
  renderInstincts(c);
}

const INSTINCT_HUES = { forage: 135, flee: 190, bolt: 210, hunt: 5, mob: 345, ambush: 275, intercept: 20, wary: 80, hide: 140, dash: 195, smell: 110, spare: 170, fight: 0, retaliate: 12, help: 95, cleaner: 190, crowd: 150, cannibal: 350, puff: 45, carry: 30, blood: 355, nocturnal: 228, shallows: 150, drift: 205, school: 265, align: 162, court: 322, share: 95, detox: 64, thermo: 24, scare: 30, alarm: 52, beacon: 30 };
let instinctsFor = null;
function renderInstincts(c) {
  if (instinctsFor === c.genome) return; // instincts are fixed for a genome
  instinctsFor = c.genome;
  const p = probe(c.genome);
  const strong = INSTINCTS.map((ins) => ({ ins, v: p[ins.key] }))
    .filter(
      ({ ins, v }) =>
        Math.abs(v) > INSTINCT_THRESHOLD &&
        !(['hunt', 'mob', 'ambush', 'intercept', 'wary', 'spare', 'blood'].includes(ins.key) && c.genome.diet < 0.3) &&
        !(ins.key === 'court' && c.genome.sexual < 0.15) && // courtship only matters to creatures that mate
        !(ins.key === 'share' && v < 0), // keeping your food is the default, not news
    )
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  $('iInstincts').innerHTML = strong.length
    ? strong
        .map(
          ({ ins, v }) =>
            `<span class="chip ${v < 0 ? 'neg' : ''}" style="color:${tint(INSTINCT_HUES[ins.key], 0.82, 0.1)}" title="strength ${Math.round(v * 100)}">` +
            `${v < 0 ? ins.anti : ins.label}<i style="width:${Math.round(Math.abs(v) * 100)}%"></i></span>`,
        )
        .join('')
    : '<span class="none">none yet</span>';
}

function updateEvents() {
  const evs = world.events;
  const last = evs.length ? evs[evs.length - 1] : null;
  const key = last ? last.seq : 0;
  if (key === updateEvents.key) return;
  updateEvents.key = key;
  // News passes over the sea and is gone; the Chronicle keeps it.
  const box = $('events');
  const fresh = evs.filter((e) => e.seq > newsSeen);
  const first = newsSeen < 0;
  newsSeen = key;
  if (first) return; // what happened before the visitor came is history
  for (const e of fresh.slice(-2)) {
    const li = document.createElement('li');
    li.className = e.kind + (e.sp !== undefined ? ' link' : '');
    if (e.sp !== undefined) li.dataset.sp = e.sp;
    li.innerHTML = `<span>${retint(plainNews(e.text))}</span>`;
    box.prepend(li);
    setTimeout(() => dismissNews(li), 9000);
  }
  for (const li of [...box.children].filter((x) => !x.classList.contains('gone')).slice(2)) dismissNews(li);
}
// (a coloured bead marks the kind of news; the text needs no picture in front)
function plainNews(text) {
  return text.replace(/^[^\p{L}\p{N}<]+/u, '');
}
let newsSeen = -1;
function dismissNews(li) {
  li.classList.add('gone');
  setTimeout(() => li.remove(), 600);
}

// ---------------------------------------------------------------- chronicle
let chronicleKey = null;
function seasonOf(tick) {
  const L = world.opts.seasonLength;
  const p = (tick % L) / L;
  return { year: Math.floor(tick / L) + 1, season: p < 0.25 ? 'spring' : p < 0.5 ? 'summer' : p < 0.75 ? 'autumn' : 'winter' };
}
function renderChronicle() {
  const evs = world.events;
  const key = (evs.length ? evs[evs.length - 1].seq : 0) + ':' + world.opts.seasonLength;
  if (key === chronicleKey) return;
  chronicleKey = key;
  const el = $('chronicle');
  const atTop = el.scrollTop < 8;
  let html = '';
  let lastYear = null;
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i];
    const { year, season } = seasonOf(e.tick);
    if (year !== lastYear) {
      html += `<li class="year">Year ${year}</li>`;
      lastYear = year;
    }
    const link = e.sp !== undefined && world.species.has(e.sp);
    html += `<li class="${e.kind}${link ? ' link' : ''}"${link ? ` data-sp="${e.sp}"` : ''}><time>${season} · t${e.tick.toLocaleString()}</time><span>${retint(plainNews(e.text))}</span></li>`;
  }
  el.innerHTML = html || '<li>Nothing has happened yet.</li>';
  if (atTop) el.scrollTop = 0;
}
$('chronicle').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-sp]');
  if (li) followSpecies(Number(li.dataset.sp));
});

function pumpSounds() {
  for (const e of world.events) {
    if (e.seq > lastEventSeq) sound.event(e);
  }
  lastEventSeq = world.eventSeq;
}

let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------------------------------------------------------------- main loop
let lastUi = 0;
let lastChart = 0;
let lastFrame = performance.now();
// Error boundary: if anything throws, pause and explain instead of freezing.
let crashed = false;
function frame(now) {
  try {
    frameInner(now);
  } catch (err) {
    console.error('tidepool frame error', err);
    if (!crashed) {
      crashed = true;
      setSpeed(0);
      toast(`Something went wrong (${err && err.message ? err.message : err}). The simulation is paused. Press Space to try to continue.`);
      setTimeout(() => (crashed = false), 5000);
    }
    requestAnimationFrame(frame);
  }
}
// Every frame is drawn at the screen's own rate: motion looks smoothest when
// each refresh shows a new, exactly timed picture. If drawing takes too much
// of a frame, every second (or third) one is drawn instead, still evenly.
// Snapshots come less often; motion.js fills in between them.
let frameCost = 0;
let framesSkipped = 0;
let refresh = 16.7; // ms between screen refreshes
let lastRaf = 0;
let lastAsked = 0;
// If the graphics card can't keep up, detail goes before smoothness does.
let late = 0;
let lateSince = 0;
function keepPace(gap, now) {
  if (!renderer.gl || gap > 1000 || now < 5000) return; // (a second: the tab was hidden)
  late += ((gap > 22 ? 1 : 0) - late) * 0.03; // under about 45 frames a second
  if (late < 0.4) lateSince = now;
  else if (now - lateSince > 2500 && renderer.gl.quality > 0) {
    renderer.gl.setQuality(renderer.gl.quality - 1);
    document.body.classList.add('lite'); // (blurred panels cost too)
    late = 0;
    lateSince = now;
  }
}
function frameInner(now) {
  if ($('trialDialog').open) {
    requestAnimationFrame(frame);
    return;
  }
  const gap = now - lastRaf;
  lastRaf = now;
  if (gap > 2 && gap < 40) refresh += (gap - refresh) * 0.05;
  const every = Math.min(3, Math.max(1, Math.ceil(frameCost / (refresh * 0.55))));
  if (++framesSkipped < every) {
    requestAnimationFrame(frame);
    return;
  }
  framesSkipped = 0;
  keepPace(gap, now);
  const t0 = performance.now();
  frameInner2(now);
  frameCost += (performance.now() - t0 - frameCost) * 0.1;
}
function frameInner2(now) {
  lastFrame = now;
  if (now - lastAsked > (speed > 4 ? 15 : 30)) {
    lastAsked = now;
    engine.requestFrame(); // the simulation runs in the worker; ask for its latest state
  }
  world.animate(performance.now());
  renderer.bare = watching;
  renderer.draw(selected, hoverSpecies);
  if (!watching) minimap.draw(minimapDirty);
  minimapDirty = false;
  const unseen = PHONE.matches && !document.body.classList.contains('m-details'); // (nothing is drawn for a closed sheet)
  if (!unseen && selected && selected.input && now - (frameInner2.brainAt || 0) > 30) {
    frameInner2.brainAt = now;
    const sp = world.species.get(selected.species);
    drawBrain($('brain'), selected, sp ? sp.hue : 0);
  }
  pumpSounds();

  if (!unseen && selected && selected.alive && now - (frameInner2.portraitAt || 0) > 50) {
    frameInner2.portraitAt = now;
    const sp = world.species.get(selected.species);
    if (sp && selected.input) portrait($('iPortrait'), sp, { diet: selected.genome.diet, size: Math.max(2.2, Math.min(4.6, selected.size)), poison: selected.genome.poison || 0, armour: selected.genome.armour || 0, glow: selected.glow, phase: selected.phase, effort: selected.effort, time: now / 1000 });
  }
  if (now - lastUi > 200) {
    lastUi = now;
    updateStats();
    updateInspector();
    updateEvents();
    toHeir(now);
    directorTick(now);
  }
  if (view === 'chronicle') {
    renderChronicle();
    requestAnimationFrame(frame);
    return;
  }
  const histChanged = world.history.length !== lastHistoryLen || (world.history.length && world.history.at(-1).tick !== lastChart);
  if (chartDirty || hoverSpecies !== lastChartHover || (histChanged && now - (frame.lastChartAt || 0) > 250)) {
    frame.lastChartAt = now;
    chartDirty = false;
    lastHistoryLen = world.history.length;
    lastChart = world.history.length ? world.history.at(-1).tick : 0;
    lastChartHover = hoverSpecies;
    charts[view].draw(world, hoverSpecies);
  }
  requestAnimationFrame(frame);
}

// remember which panel sections the viewer folded
for (const id of ['recordsFold', 'moreFold']) {
  const el = $(id);
  try {
    const v = localStorage.getItem('tidepool.fold.' + id);
    if (v !== null) el.open = v === '1';
  } catch {}
  el.addEventListener('toggle', () => {
    try {
      localStorage.setItem('tidepool.fold.' + id, el.open ? '1' : '0');
    } catch {}
  });
}

// A small console API for the curious: try tidepool.world.creatures in DevTools.
window.tidepool = {
  get world() {
    return world; // the page's mirror; the simulation itself runs in a worker
  },
  engine,
  renderer,
  select: (c) => select(c),
};

updateStats();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- coach
// A short guided tour for first-time visitors. Each step advances when the
// visitor does the thing it suggests, or when they press Next.
// Three things to do, one line each. A step ends when it is done, or with Next;
// Skip ends them all. The control it speaks of glows softly.
const TOUR = [
  { text: 'Watch life evolve. <b>Scroll</b> to zoom out.', phone: 'Watch life evolve. <b>Pinch</b> to zoom out.', at: '.zoom', phoneAt: '#mFit', done: () => zoomedByHand },
  { text: 'Evolution takes time. <b>Speed it up.</b>', at: '.seg.speed', phoneAt: '#mSpeed', done: () => speed >= 4 },
  { text: '<b>Click a creature</b> to follow it.', phone: '<b>Tap a creature</b>, or a species below, to follow it.', phoneAt: '#mStrip', done: () => selected && choice > tourChoice },
];
let tourStep = -1;
let tourChoice = 0; // the viewer's choices before this step
let zoomedByHand = false;
let tourNext = 0;
canvas.addEventListener('wheel', () => (zoomedByHand = true), { passive: true });
canvas.addEventListener('pointermove', () => pinched && (zoomedByHand = true));
for (const id of ['zoomIn', 'zoomOut', 'zoomFit', 'mFit']) $(id).addEventListener('click', () => (zoomedByHand = true));
document.addEventListener('keydown', (e) => '+=-0'.includes(e.key) && (zoomedByHand = true));
function tourShow(i) {
  clearTimeout(tourNext);
  tourNext = 0;
  tourStep = i;
  try {
    localStorage.setItem('tidepool.coach', String(i));
  } catch {}
  document.querySelector('.tour-at')?.classList.remove('tour-at');
  const st = TOUR[i];
  $('coach').hidden = !st;
  if (!st) return;
  zoomedByHand = false;
  tourChoice = choice;
  $('coachStep').textContent = `${i + 1} / ${TOUR.length}`;
  $('coachText').innerHTML = (PHONE.matches && st.phone) || st.text;
  $('coachNext').textContent = i === TOUR.length - 1 ? 'Done' : 'Next';
  $('coachSkip').hidden = i === TOUR.length - 1;
  const at = PHONE.matches ? st.phoneAt : st.at;
  if (at) document.querySelector(at).classList.add('tour-at');
}
setInterval(() => {
  const st = TOUR[tourStep];
  if (st && !tourNext && st.done()) tourNext = setTimeout(() => tourShow(tourStep + 1), 900);
}, 300);
$('coachNext').addEventListener('click', () => tourShow(tourStep + 1));
$('coachSkip').addEventListener('click', () => tourShow(TOUR.length));
$('replayTour').addEventListener('click', () => tourShow(0));
try {
  const saved = localStorage.getItem('tidepool.coach');
  const veteran = localStorage.getItem('tidepool.seenAbout'); // visited before the tour existed
  if (saved === null && !veteran) setTimeout(() => tourShow(0), 1200);
  else if (saved !== null && +saved < TOUR.length) setTimeout(() => tourShow(+saved), 1200);
} catch {}

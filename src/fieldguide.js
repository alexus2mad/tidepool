// The field guide: one plate per established species, with its portrait, its
// name, what it eats, where it lives, whether it is rising or falling, and a
// line of its recent numbers. Plates are kept and updated in place (their
// portraits are drawn once), and reordered as the species rise and fall.
import { portrait } from './scene-gl.js?v=202612230033';
import { giftAnimal } from './gift-fx.js?v=202612230033';
import { tint } from './color.js?v=202612230033';
import { HAB_NAMES } from './terrain.js?v=202612230033';

import { guildWord, GIFTS } from './sim.js?v=202612230033';

export class FieldGuide {
  constructor(list, { onHover, onClick, onCount }) {
    this.list = list;
    this.plates = new Map(); // species id -> {li, ...}
    this.filter = 'all';
    this.onHover = onHover;
    this.onClick = onClick;
    this.onCount = onCount;
    this.frozen = false; // while the pointer is over the list, keep the order still
    this.tiny = document.createElement('li');
    this.tiny.className = 'tiny';
    list.addEventListener('mouseover', (e) => {
      const li = e.target.closest('li[data-id]');
      this.onHover(li ? Number(li.dataset.id) : null);
    });
    // (a finger that taps never 'leaves')
    list.addEventListener('mouseenter', () => (this.frozen = window.matchMedia('(hover: hover)').matches));
    list.addEventListener('mouseleave', () => {
      this.frozen = false;
      this.onHover(null);
    });
    list.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (li) this.onClick(Number(li.dataset.id));
    });
  }

  setFilter(f) {
    this.filter = f;
    this.frozen = false;
  }

  // where each species lives: the commonest habitat under its members
  habitats(world) {
    const out = new Map();
    if (!world.terrain) return out; // (not sent yet)
    const tally = new Map();
    for (const c of world.creatures) {
      const t = world.terrainCell(c.x, c.y);
      if (!t) continue;
      let m = tally.get(c.species);
      if (!m) tally.set(c.species, (m = new Uint16Array(9)));
      m[c.crevice ? 8 : t.hab]++;
    }
    for (const [id, m] of tally) {
      let best = 0;
      for (let h = 1; h < 9; h++) if (m[h] > m[best]) best = h;
      out.set(id, best === 8 ? 'crevices' : HAB_NAMES[best]);
    }
    return out;
  }

  // a species' numbers over the last records of history
  series(world, id, n = 40) {
    const h = world.history;
    const out = [];
    for (let i = Math.max(0, h.length - n); i < h.length; i++) {
      const s3 = h[i].s3;
      let v = 0;
      if (s3) for (let k = 0; k < s3.length; k += 3) if (s3[k] === id) { v = s3[k + 1]; break; }
      out.push(v);
    }
    return out;
  }

  update(world, hidden = false) {
    const live = world.livingSpecies();
    // Ranked by a count that only follows clear changes: neighbours of nearly the
    // same number would otherwise trade places all the time.
    const rank = this.rank || (this.rank = new Map());
    for (const s of live) {
      const r = rank.get(s.id);
      if (r === undefined || Math.abs(s.count - r) > Math.max(3, r * 0.15)) rank.set(s.id, s.count);
    }
    if (rank.size > live.length * 2 + 50) for (const id of rank.keys()) if (!world.species.get(id) || world.species.get(id).extinct !== null) rank.delete(id);
    const established = live.filter((s) => s.count >= 3).sort((a, b) => rank.get(b.id) - rank.get(a.id) || a.id - b.id);
    this.order = established.length ? established : live; // (a young sea has only a few of anything)
    this.onCount(established.length, live.length);
    if (this.frozen || hidden) return;
    const shown = established.filter((s) => this.filter === 'all' || guildWord(s.diet, s.mouth) === this.filter).slice(0, 30);
    const habitat = this.habitats(world);
    const keep = new Set();
    let prev = null;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const before = new Map();
    if (!calm) for (const [id, p] of this.plates) before.set(id, p.li.offsetTop);
    for (const s of shown) {
      keep.add(s.id);
      let p = this.plates.get(s.id);
      if (!p) {
        const li = document.createElement('li');
        li.dataset.id = s.id;
        li.innerHTML = '<canvas class="pp"></canvas><span class="nm"></span><span class="ct"></span><span class="meta"></span><canvas class="spark"></canvas>';
        p = { li, pp: li.children[0], nm: li.children[1], ct: li.children[2], meta: li.children[3], spark: li.children[4], drawn: false, key: '' };
        this.plates.set(s.id, p);
      }
      // keep the plates in order
      const at = prev ? prev.nextSibling : this.list.firstChild;
      if (p.li !== at) this.list.insertBefore(p.li, at);
      prev = p.li;
      if (!p.drawn) {
        // (drawn once it is in the page, so it has a size)
        requestAnimationFrame(() => portrait(p.pp, s, { diet: s.diet, size: Math.max(2.4, Math.min(4.2, s.size || 3)), poison: s.poison || 0, armour: s.armour || 0 }));
        p.drawn = true;
      }
      p.nm.textContent = s.name;
      p.nm.style.color = tint(s.hue, 0.82, 0.1);
      p.ct.textContent = s.count.toLocaleString();
      const ser = this.series(world, s.id);
      const then = ser.length > 12 ? ser[ser.length - 12] : 0;
      const trend = then > 0 && s.count > then * 1.3 ? ' · <span class="trend-up">rising</span>' : then > 0 && s.count < then * 0.7 ? ' · <span class="trend-down">falling</span>' : '';
      const where = habitat.get(s.id);
      const key = `${guildWord(s.diet, s.mouth)}|${where}|${trend}|${s.plagueActive}|${s.invader}|${s.gift}`;
      if (key !== p.key) {
        p.key = key;
        p.meta.innerHTML = `${s.invader ? 'invader · ' : ''}${s.plagueActive ? '<span class="ill">plague</span> · ' : ''}${guildWord(s.diet, s.mouth)}${s.gift ? ` · <b class="gift" title="Its gift: ${GIFTS[s.gift]}">${giftAnimal(s.id, s.gift)}</b>` : ''}${where ? ` · ${where}` : ''}${trend}`;
      }
      sparkline(p.spark, ser, tint(s.hue, 0.76, 0.11));
    }
    for (const [id, p] of this.plates) {
      if (!keep.has(id)) {
        p.li.remove();
        this.plates.delete(id);
      }
    }
    if (!calm) {
      for (const [id, p] of this.plates) {
        const was = before.get(id);
        if (was === undefined) {
          if (before.size) p.li.animate([{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
        } else if (was !== p.li.offsetTop) p.li.animate([{ transform: `translateY(${was - p.li.offsetTop}px)`, opacity: 1 }, { opacity: 0.15, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
    }
    const tiny = live.length - established.length;
    if (tiny > 0) {
      this.tiny.textContent = `+ ${tiny} tiny lineage${tiny > 1 ? 's' : ''} of one or two`;
      this.list.appendChild(this.tiny);
    } else this.tiny.remove();
  }

  highlight(id) {
    for (const [sid, p] of this.plates) p.li.classList.toggle('hot', sid === id);
  }
}

function sparkline(canvas, values, color) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 46, h = canvas.clientHeight || 14;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (values.length < 2) return;
  let max = 1;
  for (const v of values) if (v > max) max = v;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  values.forEach((v, i) => {
    const x = (i / (values.length - 1)) * (w - 2) + 1;
    const y = h - 1.5 - (v / max) * (h - 3);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
}

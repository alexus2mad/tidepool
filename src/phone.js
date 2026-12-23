// On a phone the sea gets the screen. A strip of species runs along the bottom:
// one tap follows one. While following, a slim card says who it is and what it
// is doing; everything else waits in sheets that come up from below and are
// swiped away again. Wider screens never see any of this.
import { portrait } from './scene-gl.js?v=202612230113';
import { tint } from './color.js?v=202612230113';

export const PHONE = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
const $ = (id) => document.getElementById(id);

export class Phone {
  // act: { followSpecies, next, close, details, guide, history }
  constructor(act) {
    this.act = act;
    this.chips = new Map(); // species id -> its button
    this.touched = -1e9;
    const strip = (this.strip = $('mStrip'));
    for (const e of ['pointerdown', 'scroll']) strip.addEventListener(e, () => (this.touched = performance.now()), { passive: true });
    strip.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (b) act.followSpecies(Number(b.dataset.id));
    });
    this.swipeCard($('mCard'));
  }

  // the strip: the established species, commonest first
  updateStrip(order, following) {
    if (!PHONE.matches) return;
    // (never move a button from under a finger)
    const still = performance.now() - this.touched < 4000 && this.chips.size;
    const shown = order.slice(0, 40), keep = new Set();
    let at = this.strip.firstChild;
    for (const s of shown) {
      let b = this.chips.get(s.id);
      if (!b) {
        if (still) continue;
        b = document.createElement('button');
        b.dataset.id = s.id;
        b.innerHTML = '<canvas></canvas><b></b><span></span>';
        b.style.setProperty('--hue', tint(s.hue, 0.8, 0.11));
        b.children[1].textContent = s.name.split(' ')[0];
        this.chips.set(s.id, b);
        requestAnimationFrame(() => portrait(b.firstChild, s, { diet: s.diet, size: Math.max(2.4, Math.min(4.2, s.size || 3)), poison: s.poison || 0, armour: s.armour || 0 }));
      }
      keep.add(s.id);
      if (!still) {
        if (b !== at) this.strip.insertBefore(b, at);
        else at = at.nextSibling;
      }
      const n = s.count.toLocaleString();
      if (b.lastChild.textContent !== n) {
        b.lastChild.textContent = n;
        b.setAttribute('aria-label', `Follow ${s.name}, ${n} alive`);
      }
    }
    if (!still) for (const [id, b] of this.chips) if (!keep.has(id)) b.remove(), this.chips.delete(id);
    this.mark(following);
  }
  mark(id) {
    for (const [sid, b] of this.chips) b.classList.toggle('on', sid === id);
  }

  // the card of the one being followed
  updateCard(c, sp, mood) {
    if (!PHONE.matches || !c || !sp) return;
    $('mName').textContent = sp.name;
    $('mName').style.color = tint(sp.hue, 0.84, 0.1);
    $('mMood').textContent = mood;
    $('mEnergy').style.width = `${Math.max(0, Math.min(100, (c.energy / (c.cap || 1)) * 100))}%`;
    this.mark(c.species);
  }

  // sideways: the next or the previous of its kind; up: more about it
  swipeCard(card) {
    let x = 0, y = 0, on = false, swiped = false;
    card.addEventListener('pointerdown', (e) => {
      (x = e.clientX), (y = e.clientY), (on = true), (swiped = false);
    });
    card.addEventListener('pointerup', (e) => {
      if (!on) return;
      on = false;
      const dx = e.clientX - x, dy = e.clientY - y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) (swiped = true), this.act.next(dx < 0 ? 1 : -1);
      else if (dy < -24) (swiped = true), this.act.details(true);
    });
    card.addEventListener('pointercancel', () => (on = false));
    card.addEventListener('click', (e) => {
      if (swiped) return;
      const b = e.target.closest('button');
      if (b && b.id === 'mNext') this.act.next(1);
      else if (b && b.id === 'mClose') this.act.close();
      else this.act.details(true);
    });
  }
}

// A sheet follows the finger down and goes away when it is let go far enough.
export function swipeDown(sheet, handle, close) {
  let y0 = 0, dy = 0, on = false;
  handle.addEventListener('touchstart', (e) => {
    on = PHONE.matches && e.touches.length === 1 && sheet.scrollTop <= 0;
    y0 = e.touches[0].clientY;
    dy = 0;
  }, { passive: true });
  handle.addEventListener('touchmove', (e) => {
    if (!on) return;
    dy = e.touches[0].clientY - y0;
    if (dy < -4) on = false; // (scrolling it)
    if (dy <= 4) return;
    if (e.cancelable) e.preventDefault();
    sheet.style.transition = 'none';
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: false });
  const end = () => {
    sheet.style.transition = sheet.style.transform = '';
    if (on && dy > 70) close();
    on = false;
  };
  handle.addEventListener('touchend', end);
  handle.addEventListener('touchcancel', end);
}

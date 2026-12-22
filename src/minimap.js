// The minimap: the whole sea at a glance, with every creature as a speck of
// its species' colour and the camera's view outlined. Click or drag to look
// somewhere else.
import { tint } from './color.js?v=202612222159';

export class Minimap {
  constructor(canvas, renderer, world) {
    this.canvas = canvas;
    this.r = renderer;
    this.world = world;
    this.last = 0;
    let down = false;
    const go = (e) => {
      const b = canvas.getBoundingClientRect();
      const w = this.world;
      const x = ((e.clientX - b.left) / b.width) * w.W, y = ((e.clientY - b.top) / b.height) * w.H;
      this.r.vx = this.r.vy = 0;
      this.r.flyTo(Math.max(0, Math.min(w.W, x)), Math.max(0, Math.min(w.H, y)));
      this.onMove && this.onMove();
      this.draw(true);
    };
    canvas.addEventListener('pointerdown', (e) => {
      down = true;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      go(e);
    });
    canvas.addEventListener('pointermove', (e) => down && go(e));
    canvas.addEventListener('pointerup', () => (down = false));
    canvas.addEventListener('pointercancel', () => (down = false));
  }

  draw(force = false) {
    const now = performance.now();
    if (!force && now - this.last < 120) return;
    this.last = now;
    const { canvas, world: w, r } = this;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch) return;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // keep the sea's proportions inside the box
    const s = Math.min(cw / w.W, ch / w.H);
    const ox = (cw - w.W * s) / 2, oy = (ch - w.H * s) / 2;
    ctx.fillStyle = '#05121b';
    ctx.fillRect(0, 0, cw, ch);
    const img = r.terrainImage();
    if (img) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, ox, oy, w.W * s, w.H * s);
      if (w.light < 1) {
        ctx.fillStyle = `rgba(6,14,32,${0.45 * (1 - w.light)})`;
        ctx.fillRect(ox, oy, w.W * s, w.H * s);
      }
    } else {
      ctx.fillStyle = '#0a2433';
      ctx.fillRect(ox, oy, w.W * s, w.H * s);
    }
    // the creatures
    const byHue = new Map();
    for (const c of w.creatures) {
      const sp = w.species.get(c.species);
      const k = sp ? Math.round(sp.hue / 10) * 10 : 0;
      let L = byHue.get(k);
      if (!L) byHue.set(k, (L = []));
      L.push(ox + c.x * s, oy + c.y * s);
    }
    for (const [hue, L] of byHue) {
      ctx.fillStyle = tint(hue, 0.82, 0.11);
      for (let i = 0; i < L.length; i += 2) ctx.fillRect(L[i] - 0.8, L[i + 1] - 0.8, 1.7, 1.7);
    }
    // what the camera sees
    const [x0, y0] = r.toWorldUnwrapped(r.insets.left, r.insets.top);
    const [x1, y1] = r.toWorldUnwrapped(r.vw - r.insets.right, r.vh - r.insets.bottom);
    const rx0 = ox + Math.max(0, x0) * s, ry0 = oy + Math.max(0, y0) * s;
    const rx1 = ox + Math.min(w.W, x1) * s, ry1 = oy + Math.min(w.H, y1) * s;
    if (rx1 - rx0 < w.W * s * 0.98 || ry1 - ry0 < w.H * s * 0.98) {
      ctx.strokeStyle = 'rgba(98,214,198,0.95)';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(rx0 + 0.5, ry0 + 0.5, Math.max(3, rx1 - rx0 - 1), Math.max(3, ry1 - ry0 - 1));
    }
  }
}

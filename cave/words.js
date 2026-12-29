const WIDE = 34, LINES = 4, FAR = 16, SIZE = 17, GAP = 6;
export function wrapped(words) {
  const lines = ['']; for (let w of words.split(' ')) { const at = () => lines.length - 1; let l = [...w]; if (lines[at()] && [...lines[at()]].length + 1 + l.length > WIDE) lines.push(''); while (l.length > WIDE) { lines[at()] += l.splice(0, WIDE).join(''); lines.push(''); } lines[at()] += (lines[at()] ? ' ' : '') + l.join(''); }
  if (lines.length <= LINES) return lines.join('\n'); const cut = lines.slice(0, LINES); cut[LINES - 1] = [...cut[LINES - 1]].slice(0, WIDE - 3).join('').replace(/[\s.,;:!?-]+$/, '') + '...'; return cut.join('\n');
}
export function makeWords(layer, { pins, nameOf, where, clear, inWay }) {
  const all = new Map(); let beat = 0, walls = [];
  const make = () => { const box = document.createElement('div'), words = document.createElement('div'), by = document.createElement('small'); words.dir = by.dir = 'auto'; box.append(words, by); layer.append(box); return { box, words, by, said: '', shift: 0, on: false, free: false }; };
  const hide = t => { if (t.on) { t.on = false; t.box.style.opacity = 0; } };
  function tick(dt, sight, wide, high, touch, off) {
    layer.hidden = off; if (off || !sight) return; const { M, E } = sight, fresh = beat++ % 6 === 0, near = [];
    if (fresh) { walls = inWay().map(e => e.getBoundingClientRect()).filter(r => r.width > 0); const live = new Set(pins); for (const [p, t] of all) if (!live.has(p)) { t.box.remove(); all.delete(p); } }
    for (const p of pins) {
      const q = where(p), far = Math.hypot(q[0] - E[0], q[1] - E[1], q[2] - E[2]); let t = all.get(p); if (far > FAR) { if (t) hide(t); continue; }
      if (!t) all.set(p, t = make()); if (fresh || !t.said) t.free = clear(E, q, far);
      const spot = up => { const y = q[1] + up, w = M[3] * q[0] + M[7] * y + M[11] * q[2] + M[15]; return w < 0.1 ? null : [((M[0] * q[0] + M[4] * y + M[8] * q[2] + M[12]) / w + 1) / 2 * wide, (1 - (M[1] * q[0] + M[5] * y + M[9] * q[2] + M[13]) / w) / 2 * high]; };
      const light = spot(0), top = spot(0.3); if (!t.free || !light || !top || light[0] < 0 || light[0] > wide || light[1] < 0 || light[1] > high * 1.15) { hide(t); continue; }
      const by = nameOf(p), said = p.words + '\n' + by; if (t.said !== said) { t.said = said; t.words.textContent = wrapped(p.words); t.by.textContent = by; t.w = t.box.offsetWidth; t.h = t.box.offsetHeight; }
      near.push({ t, far, light, top });
    }
    near.sort((a, b) => a.far - b.far); const taken = [...walls];
    for (const { t, far, light, top } of near) {
      const k = Math.min((wide - 16) / t.w, Math.max(touch ? 13 : 14, Math.min(touch ? 17 : 21, high * 0.075 / Math.max(far, 0.5) + 8)) / SIZE), w = t.w * k, h = t.h * k, x = Math.max(8, Math.min(wide - 8 - w, top[0] - w / 2)), y = Math.max(8, Math.min(high - 8 - h, Math.min(top[1], light[1] - 12) - h));
      const hits = v => taken.find(r => x < r.right + GAP && x + w > r.left - GAP && v < r.bottom + GAP && v + h > r.top - GAP), most = Math.min(h * 1.6 + 60, high * 0.3);
      const slide = way => { let v = y; for (let i = 0; i < 8; i++) { const r = hits(v); if (!r) return v; v = way < 0 ? r.top - GAP - h - 0.5 : r.bottom + GAP + 0.5; if (Math.abs(v - y) > most || v < 8 || v + h > high - 8) return null; } return null; };
      const a = slide(-1), b = slide(1), v = a === null ? b : b === null || y - a <= (b - y) * 3 ? a : b; if (v === null) { hide(t); continue; }
      taken.push({ left: x, right: x + w, top: v, bottom: v + h }); t.shift = t.on ? t.shift + (v - y - t.shift) * Math.min(1, dt * 14) : v - y; if (Math.abs(v - y - t.shift) < 0.5) t.shift = v - y;
      t.on = true; t.box.style.transform = `translate(${x.toFixed(1)}px,${(y + t.shift).toFixed(1)}px) scale(${k.toFixed(3)})`; t.box.style.opacity = Math.min(1, (FAR - far) / 2.5).toFixed(2); t.box.style.zIndex = 1000 - Math.round(far * 20);
    }
  }
  return { tick, all };
}

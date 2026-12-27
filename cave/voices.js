export function makeVoices(ctx, out, where, { haste = 1, dice = Math.random } = {}) {
  const roll = (a, b) => a + (b - a) * dice(), log = []; let list = null, asked = false, bag = [], last = '', wait = roll(35, 70) / haste, ready = null, busy = false, now = null, bytes = 0;
  async function names() { if (asked) return list; asked = true; try { const r = await fetch(where + 'list.json'); if (r.ok) list = await r.json(); } catch {} return list; }
  async function get(file) { const r = await fetch(where + file); if (!r.ok) throw new Error(file); const b = await r.arrayBuffer(); bytes += b.byteLength; return ctx.decodeAudioData(b); }
  function pick() { if (!bag.length) { bag = [...list.cave]; for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (bag.length > 1 && bag[bag.length - 1] === last) bag.unshift(bag.pop()); } return last = bag.pop(); }
  function play(buffer, loud, at) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), dull = ctx.createBiquadFilter(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), T = ctx.currentTime, end = T + buffer.duration; dull.type = 'lowpass'; dull.frequency.value = 4000; s.buffer = buffer; s.connect(dull); dull.connect(g); g.connect(p); p.connect(out);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(loud, T + 0.4); g.gain.setValueAtTime(loud, Math.max(T + 0.4, end - 0.6)); g.gain.linearRampToValueAtTime(0, end); s.start(); const one = { at, p, dull }; s.onended = () => { p.disconnect(); if (now === one) now = null; }; return now = one;
  }
  function tick(dt, who, yaw, hold = false) {
    if (now?.at && now.p.pan) { const dx = now.at[0] - who.x, dz = now.at[1] - who.z, d = Math.hypot(dx, dz) || 1, front = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d; now.p.pan.setTargetAtTime((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d * 0.85, ctx.currentTime, 0.12); now.dull.frequency.setTargetAtTime(front < 0 ? 2400 : 4000, ctx.currentTime, 0.2); }
    if (now || (wait -= dt) > 12 / haste) return; if (!ready && !busy) { busy = true; names().then(async l => { if (!l?.cave?.length) return; const file = pick(); ready = { file, buffer: await get(file) }; busy = false; }).catch(() => { busy = false; wait = 60; }); }
    if (hold && wait < 1) wait = 1; if (wait > 0 || !ready) return; const a = roll(0, 6.283), far = roll(12, 28), loud = LOUD * (1.15 - far / 45); play(ready.buffer, loud, [who.x + Math.sin(a) * far, who.z + Math.cos(a) * far]); log.push({ file: ready.file, loud, far, angle: a }); ready = null; wait = roll(40, 130) / haste;
  }
  let opening = null; async function start() { const l = await names(); if (!l?.start) return; opening ??= await get(l.start); if (!now) { play(opening, LOUD * 1.2, null).p.pan?.setValueAtTime(roll(-0.7, 0.7), ctx.currentTime); last = l.start; log.push({ file: l.start, start: true }); } }
  return { tick, start, stop() { opening = null; }, log, get bytes() { return bytes; }, get playing() { return !!now; }, get soon() { return !!now || !!ready && wait < 9; } };
}
export const LOUD = 0.35;

export const LOUD = 0.35, OFTEN = [20, 35], RARE = [90, 180], THIN = [180, 600];
export function gapAt(age, dice) { const k = Math.max(0, Math.min(1, (age - THIN[0]) / (THIN[1] - THIN[0]))), lo = OFTEN[0] + (RARE[0] - OFTEN[0]) * k, hi = OFTEN[1] + (RARE[1] - OFTEN[1]) * k; return lo + (hi - lo) * dice; }
export function makeVoices(ctx, out, where, { haste = 1, dice = Math.random } = {}) {
  const roll = (a, b) => a + (b - a) * dice(), log = [], tries = {}; let list = null, queue = [], firsts = 0, opened = false, entered = false, age = 0, wait = 3, quietFor = 5, ready = null, busy = false, pause = 0, now = null, bytes = 0;
  const inTime = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('late')), 20000))]);
  async function names() { if (list) return; const r = await fetch(where + 'list.json'); if (!r.ok) throw new Error('list'); const l = await r.json(), rest = l.cave.filter(f => !l.first.includes(f)); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; } queue = [...l.first, ...rest]; firsts = l.first.length; list = l; }
  async function get(file) { const r = await fetch(where + file); if (!r.ok) throw new Error(file); const b = await r.arrayBuffer(); bytes += b.byteLength; return ctx.decodeAudioData(b); }
  function fetchNext() {
    if (ready || busy || ctx.currentTime < pause) return; busy = true;
    inTime(names().then(async () => { const file = queue[0]; return { file, buffer: await get(file) }; })).then(r => { if (r.file === queue[0]) ready = r; }).catch(() => { pause = ctx.currentTime + 3; const f = queue[0]; if (f && (tries[f] = (tries[f] || 0) + 1) % (firsts ? 3 : 1) === 0) [queue[0], queue[1]] = [queue[1], queue[0]]; }).finally(() => busy = false);
  }
  function play(loud, at) {
    const { file, buffer } = ready, s = ctx.createBufferSource(), g = ctx.createGain(), dull = ctx.createBiquadFilter(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), T = ctx.currentTime, end = T + buffer.duration; dull.type = 'lowpass'; dull.frequency.value = 4000; s.buffer = buffer; s.connect(dull); dull.connect(g); g.connect(p); p.connect(out);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(loud, T + 0.4); g.gain.setValueAtTime(loud, Math.max(T + 0.4, end - 0.6)); g.gain.linearRampToValueAtTime(0, end); s.start(); const one = { at, p, dull }; s.onended = () => { p.disconnect(); if (now === one) now = null; };
    ready = null; queue.push(queue.shift()); if (firsts) firsts--; wait = (entered && firsts ? 9 : gapAt(age, dice())) / haste; quietFor = (firsts ? 2 : 5) / haste; return now = one;
  }
  function tick(dt, who, yaw, hold = false) {
    if (now?.at && now.p.pan) { const dx = now.at[0] - who.x, dz = now.at[1] - who.z, d = Math.hypot(dx, dz) || 1, front = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d; now.p.pan.setTargetAtTime((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d * 0.85, ctx.currentTime, 0.12); now.dull.frequency.setTargetAtTime(front < 0 ? 2400 : 4000, ctx.currentTime, 0.2); }
    age += dt * haste; wait -= dt; if (now) wait = Math.max(wait, quietFor); if (wait < 12 / haste) fetchNext(); if (hold && wait < 1) wait = 1; if (now || wait > 0 || !ready) return;
    const a = roll(0, 6.283), far = roll(12, 28), loud = LOUD * (1.15 - far / 45); log.push({ file: ready.file, loud, far, angle: a, age }); play(loud, [who.x + Math.sin(a) * far, who.z + Math.cos(a) * far]);
  }
  function open(due) { if (entered) return; fetchNext(); if (!due || opened || !ready || now) return; opened = true; log.push({ file: ready.file, start: true, age }); play(LOUD * 1.2, null).p.pan?.setValueAtTime(roll(-0.7, 0.7), ctx.currentTime); }
  function enter() { if (entered) return; entered = true; wait = (opened ? roll(6, 10) : 1.5) / haste; }
  return { tick, open, enter, log, get bytes() { return bytes; }, get playing() { return !!now; }, get soon() { return !!now || !!ready && entered && wait < 4; }, get opening() { return firsts > 0; } };
}

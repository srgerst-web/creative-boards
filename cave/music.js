export const FIRST = 70, loudOf = v => v <= 0 ? 0 : (v / 35) ** 1.5;
export const sliderFrom = (now, before) => { const n = v => Math.max(0, Math.min(100, +v || 0)); return now !== '' ? n(now) : before !== '' ? n(before) * 0.7 : FIRST; };
export function makeMusic(data, where, { slider = FIRST, haste = 1, dice = Math.random } = {}) {
  const el = new Audio(), songs = data.songs, at = songs.map(() => 0), log = []; let now = 0, want = 0, away = 0, rest = 0, g = null, ctx = null, level = 0, target = -1, quick = false, on = true, asked = false, bad = 0, loaded = '';
  el.preload = 'auto'; const load = i => { now = i; loaded = songs[i].file; el.src = where + loaded; if (at[i] > 1) el.addEventListener('loadedmetadata', () => { try { el.currentTime = at[i]; } catch {} }, { once: true }); }; load(0);
  const go = () => { if (asked) return; asked = true; el.play().catch(() => { bad = 3; }).finally(() => asked = false); };
  el.onended = () => { at[now] = 0; rest = data.rest[0] + (data.rest[1] - data.rest[0]) * dice(); log.push('rest'); }; el.onerror = () => { bad = 20; };
  const to = (v, s) => { if (Math.abs(v - target) < 0.0005) return; target = v; g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(v, ctx.currentTime, s / 3); };
  return {
    wake(c, out) { if (!ctx) { ctx = c; g = ctx.createGain(); g.gain.value = 0; g.connect(out); ctx.createMediaElementSource(el).connect(g); } if (on && slider > 0 && !rest && el.paused) go(); },
    set(v) { slider = v; target = -1; quick = true; }, get slider() { return slider; }, el, log, get song() { return now; }, get target() { return target; }, get resting() { return rest; }, get gain() { return g?.gain.value ?? 0; },
    tick(dt, { area = 0, door = false, voice = false, hush = false, play = true }) {
      if (!ctx) return; on = play; level += dt; const wanted = Math.max(0, songs.findIndex(s => s.areas.includes(area))); if (wanted !== want) { want = wanted; away = 0; } else if (want !== now) away += dt * haste;
      if (bad > 0) { bad -= dt; if (bad <= 0) { if (el.error) load(now); } else return; }
      if (!play || slider <= 0) { to(0, 0.6); if (!el.paused && level > 1) { level = 0; el.pause(); } return; }
      if (want !== now && away > data.change) { to(0, data.fadeOut); if (away > data.change + data.fadeOut * 1.3) { at[now] = el.ended ? 0 : el.currentTime; el.pause(); rest = 0; load(want); log.push('song ' + want); go(); target = -1; } return; }
      if (rest > 0) { rest -= dt * haste; if (rest > 0) return; rest = 0; el.currentTime = 0; g.gain.cancelScheduledValues(0); g.gain.value = 0; target = -1; log.push('again'); go(); }
      if (el.paused && !el.ended) go(); const s = songs[now], left = (el.duration || 1e9) - el.currentTime, lift = s.liftFor ? 10 ** (s.lift / 20 * Math.max(0, 1 - el.currentTime / s.liftFor)) : 1, fade = left < data.fadeOut ? 0 : 1;
      const under = hush ? data.underHush : voice ? data.underVoice : 0, full = lift * loudOf(slider) * (door ? data.atDoor : 1), v = s.gain * fade * (under ? under * Math.min(full, loudOf(FIRST)) : full), step = Math.abs(v - target) > 0.04 * Math.max(v, 0.001); if (step) to(v, quick ? 0.5 : voice || hush ? 0.9 : v > this.gain ? data.fadeIn : fade ? 2 : data.fadeOut); if (step) quick = false;
    } };
}

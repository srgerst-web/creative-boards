// The owner's side of the board: hear the recordings that came in, cleaned up, with the clearest one already picked.
// Nothing here changes a recording. The raw file stays as it is in Drive; the cleaning happens while you listen.
import { addVoice, SLIDERS, startFor, toneFor, pack, unpack, change, film, pitches, autoPitch, TARGET } from './voice.js?v=12';
import { makeOwn } from './own.js?v=12';
export const RATE = 48000, N = 1024, HOP = 256;
const FRAME = 960;
const db = v => 20 * Math.log10(v + 1e-9);

function levels(x) {
  const out = new Float32Array(Math.max(1, Math.floor(x.length / FRAME)));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let j = i * FRAME, e = Math.min(j + FRAME, x.length); j < e; j++) s += x[j] * x[j]; out[i] = db(Math.sqrt(s / FRAME)); }
  return out;
}

// What can be measured. It cannot tell good acting from bad.
export function measure(x) {
  const l = levels(x), sorted = [...l].sort((a, b) => a - b), at = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const noise = Math.max(-90, at(0.1)), loud = at(0.95), gap = loud - noise, line = noise + Math.max(6, gap * 0.35);
  let first = l.findIndex(v => v > line), last = l.length - 1; while (last > 0 && l[last] <= line) last--;
  if (first < 0) { first = 0; last = l.length - 1; }
  let hot = 0; for (const v of x) if (Math.abs(v) > 0.985) hot++;
  const faults = []; let score = Math.min(gap, 45);
  if (loud < -50) { faults.push('almost silent'); score -= 100; }
  else if (loud < -35) { faults.push('quiet'); score -= -35 - loud; }
  if (hot / x.length > 0.0005) { faults.push('distorted'); score -= 15; }
  if (first < 2) { faults.push('start may be cut off'); score -= 10; }
  if (last > l.length - 3) { faults.push('end may be cut off'); score -= 8; }
  if (gap < 22) faults.push('noisy');
  // Words start and end softly. Reach out from the loud part to whatever still stands above the noise, across short gaps.
  const soft = noise + Math.min(6, gap * 0.2), reach = (i, way, most) => { let end = i; for (let k = 1, miss = 0; k <= most && miss < 6; k++) { const v = l[i + way * k]; if (v === undefined) break; if (v > soft) { end = i + way * k; miss = 0; } else miss++; } return end; };
  return { score, gap, noise, loud, from: reach(first, -1, 20) * FRAME, to: (reach(last, 1, 30) + 1) * FRAME, faults };
}

const COS = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), SIN = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));
export const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
export function fft(re, im, back) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) for (let i = 0, half = len >> 1, step = N / len; i < N; i += len) for (let k = 0; k < half; k++) {
    const c = COS[k * step], s = back ? SIN[k * step] : -SIN[k * step], a = i + k, b = a + half, r = re[b] * c - im[b] * s, m = re[b] * s + im[b] * c;
    re[b] = re[a] - r; im[b] = im[a] - m; re[a] += r; im[a] += m;
  }
  if (back) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
}

// Learns the steady noise from the quietest moments and turns only that down.
export function denoise(x, gap) {
  const pad = new Float32Array(x.length + 2 * N); pad.set(x, N);
  const count = Math.floor((pad.length - N) / HOP) + 1, out = new Float32Array(pad.length), half = N / 2 + 1, energy = [];
  const re = new Float64Array(N), im = new Float64Array(N), power = new Float32Array(count * half);
  const load = f => { for (let i = 0; i < N; i++) { re[i] = pad[f * HOP + i] * HANN[i]; im[i] = 0; } fft(re, im); };
  for (let f = 0; f < count; f++) {
    load(f); let s = 0; for (let k = 0; k < half; k++) s += power[f * half + k] = re[k] * re[k] + im[k] * im[k];
    if (f >= 4 && f < count - 4) energy.push([s, f]);
  }
  energy.sort((a, b) => a[0] - b[0]);
  const quiet = energy.slice(0, Math.max(6, Math.floor(energy.length * 0.1))), noise = new Float64Array(half);
  for (const [, f] of quiet) for (let k = 0; k < half; k++) noise[k] += power[f * half + k] / quiet.length;
  // With no real pause in the take, the "quiet" moments are partly voice, so go easier.
  const least = gap > 15 ? 0.12 : 0.4, over = gap > 15 ? 1.6 : 1.2, near = new Float32Array(count * half), sum = new Float64Array(half + 1);
  // How far each spot stands above the noise, judged together with its neighbours. A single spot jumps about; a soft "s" or "f" fills a whole area.
  for (let f = 0; f < count; f++) {
    for (let k = 0; k < half; k++) sum[k + 1] = sum[k] + power[f * half + k] / (noise[k] + 1e-12);
    for (let k = 0; k < half; k++) { const w = 2 + (k >> 5), a = Math.max(0, k - w), b = Math.min(half, k + w + 1); near[f * half + k] = (sum[b] - sum[a]) / (b - a); }
  }
  const was = new Float64Array(half).fill(least);
  for (let f = 0; f < count; f++) {
    load(f); const row = i => Math.max(0, Math.min(count - 1, i)) * half, a = row(f - 1), b = row(f), c = row(f + 1);
    for (let k = 0; k < half; k++) {
      const above = 0.25 * near[a + k] + 0.5 * near[b + k] + 0.25 * near[c + k], want = Math.max(least, 1 - over / (above + 1e-9));
      was[k] += (want > was[k] ? 0.8 : 0.2) * (want - was[k]); re[k] *= was[k]; im[k] *= was[k]; if (k && k < N / 2) { re[N - k] *= was[k]; im[N - k] *= was[k]; }
    }
    fft(re, im, true);
    for (let i = 0; i < N; i++) out[f * HOP + i] += re[i] * HANN[i] / 1.5;
  }
  return out.slice(N, N + x.length);
}

// How loud the talking is, in dB. Pauses do not count, and neither does rumble, so every line can be set to the same strength.
export function loudness(x) {
  const y = new Float32Array(x.length); let a = 0, p = 0;
  for (let i = 0; i < x.length; i++) { a = 0.985 * (a + x[i] - p); p = x[i]; y[i] = a; }
  const l = levels(y); let top = -200, s = 0, n = 0; for (const v of l) top = Math.max(top, v);
  for (const v of l) if (v > top - 25) { s += 10 ** (v / 10); n++; }
  return 10 * Math.log10(s / n + 1e-12);
}

// Turns down only the short peaks, a moment before they arrive, instead of making the whole line quieter for them.
export function limit(parts, most = 0.89) {
  const B = 48, count = Math.ceil(parts[0].length / B), need = new Float32Array(count).fill(1), wide = 5;
  for (const d of parts) for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > most) { const b = Math.floor(i / B); need[b] = Math.min(need[b], most / v); } }
  const low = need.map((_, i) => { let m = 1; for (let j = Math.max(0, i - wide - 1); j <= Math.min(count - 1, i + wide + 1); j++) m = Math.min(m, need[j]); return m; });
  for (let i = 1; i < count; i++) low[i] = Math.min(low[i], low[i - 1] + 0.02);
  const g = low.map((_, i) => { let s = 0; for (let j = -wide; j <= wide; j++) s += low[Math.max(0, Math.min(count - 1, i + j))]; return s / (2 * wide + 1); });
  for (const d of parts) for (let i = 0; i < d.length; i++) { const p = i / B - 0.5, b = Math.floor(p), a = g[Math.max(0, b)], c = g[Math.min(count - 1, b + 1)]; d[i] = Math.max(-most, Math.min(most, d[i] * (a + (c - a) * (p - b)))); }
}

function level(x, target) {
  const y = Float32Array.from(x), gain = 10 ** (Math.min(45, target - loudness(x)) / 20);
  for (let i = 0; i < y.length; i++) y[i] *= gain;
  limit([y]); return y;
}

// A big stone room: a few clear bounces off the near rock, then a tail that thickens, and loses its highs before its lows.
let cave = null;
function caveEcho(ctx) {
  const long = 105600;
  if (!cave) {
    let seed = 7; const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    cave = [0, 1].map(() => {
      const d = new Float32Array(long); let a = 0, b = 0, soft = 0, slow = 0, all = 0;
      for (let i = 0; i < long; i++) {
        const t = i / RATE, r = dice() * 2 - 1; a += 0.33 * (r - a); b += 0.06 * (a - b);
        d[i] = t < 0.02 ? 0 : Math.min(1, (t - 0.02) / 0.07) * (2.2 * b * Math.exp(-t * 3.6) + (a - b) * Math.exp(-t * 5.2) + 0.25 * (r - a) * Math.exp(-t * 12));
      }
      for (let n = 0; n < 12; n++) { const t = 0.011 + 0.085 * ((n + dice()) / 12) ** 1.4, at = Math.round(t * RATE), s = (dice() < 0.5 ? -1 : 1) * 0.05 / (t + 0.012); for (let i = 0; i < 40; i++) d[at + i] += s * (1 - Math.cos(2 * Math.PI * i / 40)) / 6; }
      for (let i = 0; i < long; i++) { slow += 0.022 * (d[i] - slow); soft += 0.6 * (d[i] - slow - soft); d[i] = soft; all += soft * soft; }
      return d.map(v => v / Math.sqrt(all));
    });
  }
  const b = ctx.createBuffer(2, long, RATE); cave.forEach((d, c) => b.copyToChannel(d, c)); return b;
}

// how: 'clean' or 'cave'. tone belongs to the character: chest, middle, bite, air, breath. A sixth number means the film finish.
export async function finish(raw, m, how, v = { pitch: 1, size: 1, rough: 0, haunt: 0, far: 0 }, tone = [0, 0, 0, 0, 0]) {
  const from = Math.max(0, m.from - 0.06 * RATE), to = Math.min(raw.length, m.to + 0.12 * RATE);
  const own = tone[5], clean = level(denoise(raw, m.gap).slice(from, to), -20), x = level(own ? film(change(clean, { ...v, rough: 0 }), v.rough) : change(clean, v, tone[4]), -20), fadeIn = 0.01 * RATE, fadeOut = Math.min(0.08 * RATE, x.length);
  for (let i = 0; i < fadeIn && i < x.length; i++) x[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) x[x.length - 1 - i] *= i / fadeOut;
  const ctx = new OfflineAudioContext(how === 'cave' ? 2 : 1, x.length + (how === 'cave' ? 105600 : 0), RATE);
  const buf = ctx.createBuffer(1, x.length, RATE); buf.copyToChannel(x, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = (type, f, gain = 0, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.gain.value = gain; n.Q.value = q; return n; };
  const press = ctx.createDynamicsCompressor(); press.threshold.value = -22; press.ratio.value = 2.5; press.attack.value = 0.005; press.release.value = 0.15;
  if (own) { press.threshold.value = -30; press.attack.value = 0.012; press.release.value = 0.25; }
  let end = src;
  for (const n of [filter('highpass', 75 + 170 * v.far), filter('peaking', 280, own ? 0 : -2), filter('lowshelf', 220, tone[0]), filter('peaking', 750, tone[1]), filter('peaking', 3000, (own ? 0 : 1.5) + tone[2] - 2 * v.far), filter('highshelf', 6000, tone[3] - 5 * v.far), press, filter('lowpass', 18000 * (0.17 ** v.far))]) end = end.connect(n);
  // Far away is mostly this: less of the voice itself, more of the room.
  const near = ctx.createGain(); near.gain.value = how === 'cave' ? 1 - 0.65 * v.far : 1; end.connect(near).connect(ctx.destination);
  if (how === 'cave') { const room = ctx.createConvolver(); room.normalize = false; room.buffer = caveEcho(ctx); const wet = ctx.createGain(); wet.gain.value = 0.14 + 0.42 * v.far; end.connect(room).connect(wet).connect(ctx.destination); }
  src.start();
  const done = await ctx.startRendering(), parts = Array.from({ length: done.numberOfChannels }, (_, c) => done.getChannelData(c));
  // Every line ends up equally loud. Only distance makes it quieter, always by the same amount.
  const gain = 10 ** ((-20 - 5 * v.far - loudness(parts[0].subarray(0, x.length))) / 20);
  for (const d of parts) for (let i = 0; i < d.length; i++) d[i] *= gain;
  limit(parts); return done;
}

// A file carries "Name 123456": the name for the credits and the number of that phone. Older ones carry only "voice 1234".
// An old one gets a name only when the same phone has sent exactly one name since. Nothing is guessed.
export function nameTakes(takes) {
  const names = {}, phones = {};
  for (const t of takes) { const [, name, number] = /^(.*\S) (\d{4,6})$/.exec(t.who) || [null, t.who, '']; t.phone = number; t.name = name === 'voice' ? '' : name; if (t.name && number) (names[number] ??= new Set()).add(t.name); }
  // A long name was cut to make room for a line's id. The same phone's whole name, if it has sent it, takes its place.
  for (const t of takes) if (t.phone && t.name) t.name = [...names[t.phone]].filter(n => n.startsWith(t.name)).sort((a, b) => b.length - a.length)[0];
  for (const t of takes) { if (!t.name && names[t.phone]?.size === 1) t.name = [...names[t.phone]][0]; if (t.name) (phones[t.name] ??= new Set()).add(t.phone); }
  for (const t of takes) t.who = !t.name ? t.who : phones[t.name].size > 1 && t.phone ? t.name + ' (' + t.phone + ')' : t.name;
  return takes;
}

// A recording of a line the old Sheet does not know came in under another id of the same character, with its real id in front of the name: "h10--Name 123456".
export function readIds(takes) {
  for (const t of takes) { const m = /^([a-z][a-z0-9]{0,7})--(.+)$/.exec(t.who); if (m) { t.line = m[1]; t.who = m[2]; } }
  return takes;
}

// What the owner marks is kept beside the picks: up to 40 letters for the name, 100 for the words.
// A deleted take is only marked, "del <file>". The recording itself stays in Drive.
const delKey = id => 'del ' + id.slice(-36);
// A note may be longer than 100 letters, so it lies in up to four pieces: "note <line> 1" = "<time> 1/3 words". It counts only when all pieces carry the same time.
export const NOTE = 300;
export function cutNote(words, time) {
  const all = [...words], pieces = []; let s = '';
  for (const c of all) { if ((s + c).length > 80) { pieces.push(s); s = ''; } s += c; }
  pieces.push(s); return pieces.map((p, i) => time + ' ' + (i + 1) + '/' + pieces.length + ' ' + p);
}
export function readNote(picks, id) {
  const first = /^(\d+) 1\/(\d) ?([^]*)$/.exec(picks['note ' + id + ' 1'] || ''); if (!first) return null;
  let words = first[3];
  for (let i = 2; i <= Number(first[2]); i++) { const head = first[1] + ' ' + i + '/' + first[2] + ' ', p = picks['note ' + id + ' ' + i] || ''; if (!p.startsWith(head)) return null; words += p.slice(head.length); }
  return { at: Number(first[1]), words };
}

// The three ways to hear a recording. Beside every play button stands which one it is.
const WAYS = { cave: 'In the cave', clean: 'Clean', raw: 'As recorded' };
export function start({ code, api, el, bar, arrange, seen, game, parts, hooks }) {
  for (const p of parts) if (p.voice) addVoice(p.id, p.voice);
  // Settled or not: the file says so, unless the owner pressed the button after the file was made. A press is kept beside the picks as "done <line>" = "yes <time>" or "no <time>".
  // The file remembers in "seen" which presses it already took in, so an old press never overrules a newer file.
  const pressed = l => { const m = picks['done ' + l.id]; return m && (l.own || m !== seen[l.id]) ? m.startsWith('yes') : null; }, isDone = l => pressed(l) ?? !!l.done;
  // "send <line>" = "<take> <time> <voice setting> <pitch we set by itself>": what went to the game, as it sounded then. The file's "game" says which of these times are in the game already.
  const sentOf = l => { const m = /^(\S+) (\d+) ((?:-?[\d.]+ ){4}-?[\d.]+) ([\d.]+)$/.exec(picks['send ' + l.id] || ''); return m && isDone(l) ? { take: m[1], at: m[2], voice: unpack(m[3]), by: Number(m[4]) } : null; }, pending = {};
  let takes = [], gone = [], all = [], picks = {}, open = false, how = 'cave', now = null, ctx = null, source = null, playing = null, running = 0, turn = 0;
  let lastPlay = null, ready = false;
  const waiting = [], heard = new Map(), get = q => fetch(api + '?code=' + encodeURIComponent(code) + q).then(r => r.json());
  const stop = () => { turn++; try { source?.stop(); } catch {} source = null; if (playing) playing.textContent = playing.dataset.word || 'Play'; playing = null; };
  // A recording that is not saved yet. It is heard exactly as it will be after saving: same voice, same cave, same sliders.
  const trials = {}, takeOf = id => trials[id] || takes.find(t => t.id === id);

  // One mark in the owner's store. No words takes the mark away.
  const mark = async (key, words) => {
    const r = await fetch(api, { method: 'POST', body: JSON.stringify({ code, action: 'pick', line: key, take: words }) }).then(r => r.json()); if (!r.ok) throw new Error('mark');
    if (words) picks[key] = words; else delete picks[key];
  };
  // Several marks that belong together. The page shows them at once; if one cannot be saved, all of them are taken back.
  async function settleAs(marks) { const was = {}; for (const k in marks) { was[k] = picks[k]; pending[k] = marks[k]; put(k, marks[k]); } draw(); try { for (const k in marks) await mark(k, marks[k]); } catch (e) { for (const k in was) put(k, was[k]); throw e; } finally { for (const k in marks) delete pending[k]; } }
  const put = (k, v) => { if (v) picks[k] = v; else delete picks[k]; };
  // The owner's own tabs and lines, laid over the page each time the store is read.
  const own = makeOwn({ parts, el, mark, picks: () => picks, takes: () => all, isDone, ask, hooks: { ...hooks, draw: () => { sliders(); draw(); } } });
  const sort = () => { gone = all.filter(t => picks[delKey(t.id)]); takes = all.filter(t => !picks[delKey(t.id)]); };

  // A few at a time, so Google does not refuse.
  const queue = job => new Promise((yes, no) => { waiting.push(() => job().then(yes, no)); next(); });
  function next() { while (running < 4 && waiting.length) { running++; waiting.shift()().finally(() => { running--; next(); }); } }
  const opened = async data => {
    const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data), x = new Float32Array(b.length);
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / b.numberOfChannels; }
    return { raw: x, m: measure(x), hz: pitches(x), made: {} };
  };
  const hear = id => {
    if (!heard.has(id)) heard.set(id, queue(async () => {
      const r = await get('&take=' + encodeURIComponent(id)); if (!r.ok) throw new Error('take');
      return opened(Uint8Array.from(atob(r.audio), c => c.charCodeAt(0)).buffer);
    }).catch(() => { heard.delete(id); return null; }));
    return heard.get(id);
  };

  // who: the name it will be sent under. The same phone's earlier takes tell who that is on this page.
  function trial(blob, line, who, button, say) {
    const id = 'trial ' + line;
    if (trials[id]?.blob !== blob) { const [, name, number] = /^(?:[a-z][a-z0-9]{0,7}--)?(.*\S) (\d{4,6})$/.exec(who) || [null, who, ''], same = all.filter(t => number && t.phone === number), was = same.find(t => t.name === name) || same[0]; trials[id] = { id, line, who: was ? was.who : who, blob }; heard.set(id, blob.arrayBuffer().then(opened).catch(() => { heard.delete(id); delete trials[id]; return null; })); }
    button.dataset.word = 'Listen'; return play(id, button, say);
  }

  let lastAs = null; const tag = () => { const s = el('span', 'heardas', WAYS[how].toLowerCase()); s.style.cssText = 'color:var(--hot);font-size:15px;align-self:center'; return s; };
  async function play(id, button, say, as) {
    const same = playing === button; stop(); if (same) return;
    ctx ??= new AudioContext(); ctx.resume();
    lastPlay = [id, button, say]; lastAs = as;
    const mine = turn; playing = button; button.textContent = 'Stop';
    const t = await hear(id); if (mine !== turn) return;
    if (!t) { stop(); say('Could not open that take. Try again.'); return; }
    let buf;
    if (how === 'raw') { buf = ctx.createBuffer(1, t.raw.length, RATE); buf.copyToChannel(t.raw, 0); }
    else { const part = now, by = as?.by || await autoFor(part, id), base = as?.voice || voiceOf(part, personOf(part, takeOf(id)?.line)), v = { ...base, pitch: Math.max(0.78, Math.min(1.25, base.pitch * by)), size: base.size * by ** 0.4 }; if (mine !== turn) return; const key = how + ' ' + pack(v); if (t.made.key !== key) t.made = { key, buf: finish(t.raw, t.m, how, v, toneFor(part.id)) }; buf = await t.made.buf; }
    if (mine !== turn) return;
    source = ctx.createBufferSource(); source.buffer = buf; source.connect(ctx.destination);
    source.onended = () => { if (mine === turn) stop(); };
    source.start();
  }

  function rack(box, id, l) {
    box.querySelector('.rack')?.remove(); delete chosenOf[id]; if (!l.old && isDone(l)) return sentRack(box, l);
    const mine = takes.filter(t => t.line === id); if (!mine.length && !told[id]) return;
    const rack = el('div', 'rack'), row = el('div', 'row'), msg = el('p', 'msg'), main = el('button', '', 'Play'), auto = el('button', '', 'Pick for me'), off = el('button', 'send', 'Send to the game');
    if (!mine.length) { rack.append(el('p', 'msg', told[id])); box.append(rack); return; }
    const list = el('div', 'row'), say = t => { msg.textContent = t; };
    msg.setAttribute('role', 'status');
    let best = null, results = [];
    const label = t => t.label, chosen = () => mine.find(t => t.id === picks[id]) || best; chosenOf[id] = () => chosen() || mine[0];
    const buttons = mine.map(t => { const b = el('button', 'take', label(t)); b.addEventListener('click', () => pick(t)); return b; });
    const paint = () => {
      const c = chosen(), own = mine.some(t => t.id === picks[id]);
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', mine[i] === c)); auto.hidden = !own || mine.length < 2; main.disabled = off.disabled = !c;
      if (!c) return;
      const f = results[mine.indexOf(c)]?.m.faults || [];
      say((own ? 'Your pick: ' : mine.length > 1 ? 'Clearest: ' : 'Only take: ') + label(c) + (f.length ? ' (' + f.join(', ') + ')' : '') + '.');
    };
    const save = async take => { const old = picks[id]; if (take) picks[id] = take; else delete picks[id]; paint();
      try { const r = await fetch(api, { method: 'POST', body: JSON.stringify({ code, action: 'pick', line: id, take: take || '' }) }).then(r => r.json()); if (!r.ok) throw 0; }
      catch { if (old) picks[id] = old; else delete picks[id]; paint(); say('Could not save your pick. Try again.'); } };
    const pick = t => { if (picks[id] !== t.id) save(t.id); if (playing) stop(); play(t.id, main, say); };
    main.addEventListener('click', () => play(chosen().id, main, say)); auto.addEventListener('click', () => { stop(); save(null); });
    off.hidden = !!l.old; off.addEventListener('click', () => { if (chosen()) submit(l, chosen()); });
    row.append(main, tag(), off, auto); list.append(...mine.map((t, i) => { const p = el('div', 'pair'); p.append(buttons[i], remover(t, say)); return p; }));
    rack.append(el('p', 'dim', mine.length === 1 ? '1 recording came in' : mine.length + ' recordings came in'), list, row, msg); if (told[id]) rack.append(el('p', 'msg', told[id])); box.append(rack);
    paint(); if (!chosen()) say('Listening to them...');
    Promise.all(mine.map(t => hear(t.id))).then(r => { results = r; best = mine.reduce((a, t, i) => r[i] && (!a || r[i].m.score > r[mine.indexOf(a)].m.score) ? t : a, null); if (!chosen()) say('Could not open these. Press Check for new.'); else paint(); });
  }

  // What went to the game: only to hear, as it was sent, and the way back.
  function sentRack(box, l) {
    const s = sentOf(l), t = takes.find(t => t.id === (s ? s.take : picks[l.id])) || (s ? null : takes.find(t => t.line === l.id)), r = el('div', 'rack'), row = el('div', 'row'), msg = el('p', 'msg'), main = el('button', '', 'Play'), back = el('button', '', 'Bring it back'), say = t => { msg.textContent = t; };
    msg.setAttribute('role', 'status'); if (t) { chosenOf[l.id] = () => t; main.addEventListener('click', () => play(t.id, main, say, s)); row.append(main, tag()); } row.append(back);
    r.append(el('p', 'dim', (t ? t.label + '. ' : '') + (s && game[l.id] === s.at ? 'In the game.' : 'On its way into the game.') + (l.own || l.done ? '' : ' Friends see the line until the next update.')), row, msg); if (told[l.id]) say(told[l.id]); box.append(r);
    back.addEventListener('click', () => { told[l.id] = ''; toast.hidden = true; settleAs({ ['done ' + l.id]: 'no ' + Date.now() }).catch(() => { told[l.id] = 'Could not save that. Try again.'; draw(); }); });
  }
  // Off the desk: this take, with the voice as it stands. The line leaves at once, the saving goes on behind it.
  const toast = el('div', 'toast'); toast.hidden = true; toast.setAttribute('role', 'status'); document.body.append(toast); let toasted;
  const left = p => p.lines.filter(l => !l.old && !isDone(l)).length, everyone = () => [...parts, ...own.tabs];
  function tellSent(l, words) { const n = left(now), b = el('button', '', 'Bring it back'); clearTimeout(toasted); toast.replaceChildren(el('span', '', words || 'Sent to the game. ' + (n ? n + ' left in ' + now.title + '.' : 'Nothing left in ' + now.title + '.'))); if (!words) toast.append(b); toast.hidden = false; toasted = setTimeout(() => { toast.hidden = true; }, 9000);
    b.addEventListener('click', async () => { toast.hidden = true; await busy; settleAs({ ['done ' + l.id]: 'no ' + Date.now() }).catch(() => tellSent(l, 'Could not bring it back. Look under "Sent" and try again.')); }); }
  let busy = null;
  async function submit(l, t) {
    const part = now, voice = pack(voiceOf(part, personOf(part, l.id))), at = Date.now(); told[l.id] = ''; let done; busy = new Promise(y => { done = y; });
    const by = await autoFor(part, t.id).catch(() => 1);
    const saved = settleAs({ [l.id]: t.id, ['send ' + l.id]: t.id + ' ' + at + ' ' + voice + ' ' + +by.toFixed(3), ['done ' + l.id]: 'yes ' + at }); if (now === part) tellSent(l);
    try { await saved; } catch { told[l.id] = 'This did not get through to the game. Check your internet and send it again.'; draw(); tellSent(l, 'That did not get through. The line is back on the page.'); } done();
  }
  // How many are left, on every tab and in words.
  function counts() {
    let all = 0; for (const p of everyone()) { const n = left(p), b = [...document.querySelectorAll('#cast button')].find(b => b.dataset.id === p.id); all += n; if (!b) continue; b.querySelector('.n')?.remove(); const s = el('span', 'n', n ? ' ' + n : ' \u2713'); s.setAttribute('aria-label', n ? n + ' left' : 'all sent'); b.append(s); }
    const n = left(now); return (n ? n + (n === 1 ? ' line' : ' lines') + ' left in ' + now.title : 'Nothing left in ' + now.title) + ', ' + all + ' on the whole board. ';
  }

  // The same question everywhere, in the same words as on the Gameboard. It stands where it was asked.
  function ask(at, question, yes) {
    document.querySelectorAll('.asks').forEach(a => a.querySelector('.keep').click()); const d = el('div', 'asks'), r = el('div', 'row'), y = el('button', 'yes', 'Delete'), n = el('button', 'keep', 'Keep it'), msg = el('p', 'msg'), from = document.activeElement; msg.setAttribute('role', 'status');
    n.addEventListener('click', () => { d.remove(); from?.focus?.({ preventScroll: true }); }); y.addEventListener('click', async () => { y.disabled = n.disabled = true; msg.textContent = 'Deleting...'; try { await yes(); d.remove(); } catch { y.disabled = n.disabled = false; msg.textContent = 'Could not delete it. Try again.'; } });
    r.append(y, n); d.append(el('p', '', question), r, msg); at.append(d); n.focus({ preventScroll: true }); d.scrollIntoView({ block: 'nearest' });
  }
  const told = {};
  function remover(t, say) {
    const b = el('button', '', 'Delete'); b.setAttribute('aria-label', 'Delete ' + t.label);
    b.addEventListener('click', () => ask(b.closest('.rack'), 'Delete ' + t.label + '? It goes off this page. The recording itself stays kept in your Drive.', async () => {
        await mark(delKey(t.id), 'yes ' + Date.now()); sort(); told[t.line] = t.label + ' is deleted. The file stays in your Drive, and you can bring it back at the bottom of this page.';
        // The rest follows from it: no pick on a take that is gone, and a settled line without takes is open again.

        if (picks[t.line] === t.id) await mark(t.line, '');
        draw();
    }));
    return b;
  }
  function bin() {
    document.getElementById('bin')?.remove(); const mine = gone.filter(t => now.lines.some(l => l.id === t.line)); if (!mine.length) return;
    const d = el('details', 'box'), msg = el('p', 'msg'); d.id = 'bin'; d.open = open; d.addEventListener('toggle', () => { open = d.open; }); msg.setAttribute('role', 'status');
    d.append(el('summary', '', 'Deleted (' + mine.length + ')'), el('p', 'dim', 'These are only hidden here. The files stay in your Drive.'));
    for (const t of mine) {
      const row = el('div', 'gone'), b = el('button', '', 'Bring it back'), words = el('p', '', t.label); b.setAttribute('aria-label', 'Bring back ' + t.label);
      words.append(el('br'), el('span', 'dim', now.lines.find(l => l.id === t.line).words)); row.append(words, b); d.append(row);
      b.addEventListener('click', async () => { b.disabled = true; msg.textContent = 'Saving...'; try { await mark(delKey(t.id), ''); sort(); told[t.line] = ''; draw(); } catch { b.disabled = false; msg.textContent = 'Could not bring it back. Try again.'; } });
    }
    d.append(msg); document.getElementById('lines').append(d);
  }

  const modes = Object.entries(WAYS).map(([id, words]) => { const b = el('button', 'take', words); b.dataset.way = id; b.addEventListener('click', () => { const again = playing && lastPlay; stop(); how = id; paintWay(); if (again) play(...again, lastAs); }); return b; });
  const paintWay = () => { for (const b of modes) { const on = b.dataset.way === how; b.setAttribute('aria-pressed', on); b.textContent = (on ? '\u2713 ' : '') + WAYS[b.dataset.way]; } document.querySelectorAll('.heardas').forEach(s => { s.textContent = WAYS[how].toLowerCase(); }); }; paintWay();
  const fresh = el('button', '', 'Check for new'), note = el('p', 'msg'), row = el('div', 'row');
  const voice = el('div', 'voice');
  note.setAttribute('role', 'status'); row.append(...modes, fresh); bar.replaceChildren(el('p', 'dim', 'How the recordings sound when you press Play. Press another one while it plays and you hear the same line that way:'), row, note, voice); bar.hidden = false;
  // Voice settings are kept beside the picks, under the name "voice <character>". Where several people share a page, the file says who says what (people),
  // and each has a setting of their own, "voice <character>-<person>". Without one they start from the character's setting, which is only read here, never changed.
  const chosenOf = {}, unfolded = new Set(), saving = {}, unsaved = {};
  const personOf = (part, line) => part.people?.find(p => p.lines.includes(line)) || null, keyOf = (part, person) => 'voice ' + part.id + (person?.id ? '-' + person.id : '');
  const voiceOf = (part, person) => person && unpack(picks[keyOf(part, person)]) || unpack(picks['voice ' + part.id]) || startFor(part.id);
  const auto = el('p', 'dim');
  // Deleted takes still count here: throwing one away must not move the voice of the others.
  const byWho = async (part, who) => (await Promise.all(all.filter(t => t.who === who && part.lines.some(l => l.id === t.line)).map(t => hear(t.id)))).flatMap(t => t ? t.hz : []);
  const autoFor = async (part, id) => { const t = takeOf(id), own = trials[id] ? (await hear(id))?.hz || [] : []; return autoPitch(part.id, [...await byWho(part, t.who), ...own]); };
  async function tellAuto() {
    const part = now; auto.textContent = '';
    if (!TARGET[part.id]) { auto.textContent = part.id === 'helias' ? 'Helias keeps his own pitch. The third slider sets how much grit he gets.' : 'This is a crowd, so everybody keeps their own pitch.'; return; }
    const whos = [...new Set(takes.filter(t => part.lines.some(l => l.id === t.line)).map(t => t.who))]; if (!whos.length) return;
    const said = await Promise.all(whos.map(async w => { const p = Math.round((autoPitch(part.id, await byWho(part, w)) - 1) * 100); return w + (p ? ' ' + Math.abs(p) + '% ' + (p < 0 ? 'deeper' : 'higher') : ' as is'); }));
    if (now === part) auto.textContent = 'Set by itself: ' + said.join(', ') + '. The first slider goes on top of that.';
  }
  // The sliders for one character, or for one person of it.
  function panel(part, person, changed = () => {}) {
    const v = voiceOf(part, person), key = keyOf(part, person), said = el('p', 'msg', key in unsaved ? 'Saving...' : ''), back = el('button', '', 'Back to my starting point'), inputs = {};
    said.setAttribute('role', 'status');
    const keep = words => {
      if (words) picks[key] = words; else delete picks[key]; unsaved[key] = words; changed();
      clearTimeout(saving[key]); said.textContent = 'Saving...';
      saving[key] = setTimeout(async () => {
        try { const r = await fetch(api, { method: 'POST', body: JSON.stringify({ code, action: 'pick', line: key, take: words }) }).then(r => r.json()); if (!r.ok) throw 0; if (unsaved[key] === words) { delete unsaved[key]; said.textContent = 'Saved.'; } }
        catch { said.textContent = 'Could not save. Move a slider to try again.'; }
      }, 600);
    };
    const rows = SLIDERS.map(([name, low, high, min, max]) => {
      const l = el('label', 'slide'), i = inputs[name] = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = 0.01; i.value = v[name];
      i.setAttribute('aria-label', low + ' to ' + high + (person ? ', ' + person.title : ''));
      i.addEventListener('change', () => { v[name] = Number(i.value); keep(pack(v)); again(); });
      l.append(el('span', '', low), i, el('span', '', high)); return l;
    });
    back.addEventListener('click', () => { keep(''); Object.assign(v, voiceOf(part, person)); for (const n in inputs) inputs[n].value = v[n]; again(); });
    // Plays the last line again. If that was somebody else's, this person's own first recording instead.
    const again = () => {
      if (how === 'raw') modes[0].click(); let p = lastPlay;
      if (person && !(p && person.lines.includes(takeOf(p[0])?.line))) { const id = person.lines.find(l => chosenOf[l]); p = id && [chosenOf[id]().id, person.plays[id], t => { said.textContent = t; }]; }
      if (p) { stop(); play(...p); }
    };
    const under = el('div', 'row'); under.append(back); return [...rows, under, said];
  }
  const quoted = l => /^\([^()]+\)[.!]?$/.test(l.words) ? l.words : '\u201c' + l.words + '\u201d';
  function sliders() {
    if (!now) return; const part = now;
    if (!part.people) { voice.replaceChildren(el('h3', '', 'Voice: ' + part.title), el('p', 'dim', 'Play a line first. Then move a slider, and it plays again with the change.'), ...panel(part, null), auto); tellAuto(); return; }
    // A line nobody was given keeps the character's own setting.
    voice.replaceChildren(el('h3', '', 'Voices: one for each person'), el('p', 'dim', 'Open one and play a line. Then move a slider, and it plays again. Only the lines listed there change.'), ...part.people.map(person => {
      const d = el('details', 'person'), top = el('summary', '', person.title), state = el('span', 'dim'); person.plays = {}; d.dataset.person = person.id; d.open = unfolded.has(keyOf(part, person));
      d.addEventListener('toggle', () => unfolded[d.open ? 'add' : 'delete'](keyOf(part, person)));
      const tell = () => { state.textContent = unpack(picks[keyOf(part, person)]) ? 'changed' : ''; }; tell(); top.append(state);
      const mine = person.lines.map(id => part.lines.find(l => l.id === id)).filter(l => l && (!l.old || takes.some(t => t.line === l.id))), msg = el('p', 'msg'); msg.setAttribute('role', 'status');
      d.append(top, el('p', 'dim', mine.length > 1 ? 'Changes these ' + mine.length + ' lines, all one person:' : 'Changes only this line:'), ...mine.map(l => {
        const row = el('div', 'own'), b = person.plays[l.id] = el('button', 'send', 'Play'), none = !takes.some(t => t.line === l.id); b.setAttribute('aria-label', 'Play ' + l.words); b.disabled = none;
        b.addEventListener('click', () => { const t = chosenOf[l.id]?.(); if (t) play(t.id, b, t => { msg.textContent = t; }); });
        const words = el('p', '', quoted(l)); if (none) words.append(el('br'), el('span', 'dim', 'No recording yet')); row.append(b, tag(), words); return row;
      }), msg, ...panel(part, person, tell)); return d;
    }));
  }
  // Under each line: whose voice it is, and the way to those sliders.
  function speaker(box, l) {
    box.querySelector('.speaker')?.remove(); const person = personOf(now, l.id); if (!person || !l.old && isDone(l)) return;
    const p = el('p', 'dim speaker', 'Voice: ' + person.title + ' '), b = el('button', 'link', 'Change it'); b.setAttribute('aria-label', 'Change the voice of ' + person.title); p.append(b);
    b.addEventListener('click', () => { const d = voice.querySelector('[data-person="' + person.id + '"]'); d.open = true; d.scrollIntoView({ block: 'start' }); d.firstChild.focus({ preventScroll: true }); });
    box.querySelector('.words').after(p);
  }
  async function load() {
    fresh.disabled = true; note.textContent = 'Looking for recordings...';
    try { const r = await get('&takes=1'); if (!r.ok) throw 0; all = nameTakes(readIds(r.takes)); picks = r.picks; for (const k in unsaved) if (unsaved[k]) picks[k] = unsaved[k]; else delete picks[k]; for (const k in pending) put(k, pending[k]); const count = {};
      // Numbered before anything is taken out, so take 3 stays take 3.
      for (const t of all) { const k = t.line + ' ' + t.who; count[k] = (count[k] || 0) + 1; t.label = t.who + ', take ' + count[k]; }
      for (const k in told) delete told[k]; sort(); ready = true; own.sync(); sliders(); draw(); }
    catch (e) { console.error(e.stack || e); note.textContent = 'Could not get the recordings. Press Check for new.'; }
    fresh.disabled = false;
  }
  // The owner's note to whoever records this line. The friend sees it once it went through our file, not before.
  const noteOf = l => { const n = readNote(picks, l.id); return n && n.at > (l.noteAt || 0) ? { words: n.words, waits: n.words !== (l.note || '') } : { words: l.note || '', waits: false }; };
  const typing = {};
  function noting(box, l) {
    box.querySelector('.noting')?.remove(); if (l.old || l.own) return;
    const has = noteOf(l), shown = box.querySelector('.note'), d = isDone(l); shown.hidden = d || !has.words; shown.lastChild.textContent = has.words; if (d) return;
    const wrap = el('div', 'noting'), b = el('button', '', has.words ? 'Change your note' : 'Write a note'), form = el('div'), field = el('textarea'), save = el('button', 'send', 'Save note'), leave = el('button', '', 'Cancel'), row = el('div', 'row'), msg = el('p', 'msg', has.waits ? (has.words ? 'Saved. Friends see this note after the next update.' : 'Note taken away. Friends stop seeing it after the next update.') : '');
    msg.setAttribute('role', 'status'); field.maxLength = NOTE; field.rows = 3; field.placeholder = 'For example: slower, and more tired'; field.setAttribute('aria-label', 'Your note for whoever records this line'); form.append(field, row); row.append(save, leave);
    const flip = on => { form.hidden = !on; b.hidden = on; }; field.value = typing[l.id] ?? has.words; flip(l.id in typing);
    field.addEventListener('input', () => { typing[l.id] = field.value; });
    b.addEventListener('click', () => { typing[l.id] = field.value; flip(true); field.focus(); });
    leave.addEventListener('click', () => { delete typing[l.id]; field.value = has.words; msg.textContent = ''; flip(false); });
    save.addEventListener('click', async () => {
      const words = field.value.replace(/\s+/g, ' ').trim(); if (words === has.words) { leave.click(); return; }
      save.disabled = leave.disabled = field.disabled = true; msg.textContent = 'Saving...';
      try { const pieces = cutNote(words, Date.now()); for (let i = pieces.length; i > 0; i--) await mark('note ' + l.id + ' ' + i, pieces[i - 1]); delete typing[l.id]; noting(box, l); }
      catch { save.disabled = leave.disabled = field.disabled = false; msg.textContent = 'Could not save your note. Try again.'; }
    });
    wrap.append(b, form, msg); const r = box.querySelector('.rack'); if (r) r.before(wrap); else box.append(wrap);
  }
  function draw() {
    stop(); if (!now || !ready) return;
    const n = now.lines.reduce((s, l) => s + takes.filter(t => t.line === l.id).length, 0);
    note.textContent = counts() + n + (n === 1 ? ' recording' : ' recordings') + ' for ' + now.title + ', ' + takes.length + ' in all.';
    arrange(now, isDone);
    now.lines.forEach((l, i) => { rack(now.box[i], l.id, l); noting(now.box[i], l); speaker(now.box[i], l); own.tools(now.box[i], l); if (l.old) now.box[i].hidden = !takes.some(t => t.line === l.id); });
    bin(); own.removed(); if (now.people) sliders();
  }
  fresh.addEventListener('click', load); load();
  return { show(part) { now = part; lastPlay = null; own.show(part); sliders(); draw(); }, stop, load, trial, ready: () => ready, own };
}

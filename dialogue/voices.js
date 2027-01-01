// The voices page, side "Lines": characters on top, one line at a time, its takes, the character's own sliders. Frozen like the Sounds board: a new wish fits in or goes elsewhere.
// Nothing here changes a recording, and every mark is the one the old page knows: "<line>" = the picked take, "send <line>", "done <line>", "del <take>", "voice <character>". Both pages can be used side by side.
import { RATE, measure, denoise, loudness, limit, finish, nameTakes, readIds, readNote } from './takes.js?v=13';
import { addVoice, SHOWN, startFor, toneFor, pack, unpack, pitches, autoPitch } from './voice.js?v=13';
import { readOwn } from './own.js?v=13';
import { keepSafe, letGo, unsaved } from './keepsafe.js?v=13';
const $ = id => document.getElementById(id), make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }, button = (cls, text, f) => { const b = make('button', cls, text); b.type = 'button'; b.onclick = f; return b; };
// Where a character is when he speaks: one still from the game each, place/<character>.jpg. Nobody else has one.
const PLACES = { helias: 'helias', keeper: 'keeper', prisoner: 'prisoner', far: 'far', dark: 'far', executioner: 'executioner' };
const stills = {}, still = f => { const im = make('img', 'place'); im.alt = ''; im.width = 1280; im.height = 427; im.onerror = () => { im.hidden = true; im.dataset.gone = 1; }; im.src = 'place/' + f + '.jpg?v=1'; return im; };
// Record stays on the screen: under a long line the picture gets lower, and is left out when there is no room at all.
const fit = im => { const rec = document.querySelector('.rec'); if (!im || !rec || im.dataset.gone) return;
  im.hidden = false; im.style.height = ''; const over = rec.getBoundingClientRect().bottom + scrollY + 10 - innerHeight; if (over <= 0) return;
  const h = im.offsetHeight - over; if (h < 56) im.hidden = true; else im.style.height = h + 'px'; };
const LIMIT = 20, OWNLIMIT = 60, toBase64 = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });

export async function start(P) {
  const state = t => { $('state').textContent = t; $('state').hidden = !t; }, alarm = t => { $('alarm').textContent = t; $('alarm').hidden = !t; };
  if (P.login) try { P.setCode(await (await import('./login.js?v=2')).enter(P.login, { el: make, state: $('state') })); state('Opening...'); } catch { state('The login could not be loaded. Check your internet and load the page again.'); return; }
  if (!P.code()) { state('This page needs the full link you were sent.'); return; }
  const noLines = 'The lines could not be loaded. Check your internet and load the page again. If it stays like this, tell whoever sent you the link.';
  let file, got; try { file = await P.openLines(); } catch { state(noLines); return; } if (file?.via) P.setVia(file.via);
  try { got = await P.board(); } catch { state('Could not open the page. Check your internet and load it again.'); return; }
  if (!got.ok) { if (P.login) (await import('./login.js?v=2')).forget(); state('This link does not work. Ask for a new one.'); return; } if (!file) { state(noLines); return; }
  P.accept(got); const owner = got.owner && P.via() === P.code(), base = file.parts, seen = file.seen || {}, game = file.game || {}; for (const p of base) if (p.voice) addVoice(p.id, p.voice);

  let parts = base, part = base[0], at = {}, all = [], picks = {}, how = 'changed', ready = !owner; const mineNow = {}; // mineNow: takes made on this page and not yet in the store, by line
  const get = q => fetch(P.api + '?code=' + encodeURIComponent(P.code()) + q).then(r => r.json()), post = async o => { const r = await fetch(P.api, { method: 'POST', body: JSON.stringify(o) }).then(r => r.json()); if (!r.ok) throw new Error(r.error || 'store'); return r; };
  const put = (k, v) => { if (v) picks[k] = v; else delete picks[k]; }, mark = async (k, v) => { await post({ code: P.code(), action: 'pick', line: k, take: v }); put(k, v); };
  // Several marks that belong together: shown at once, and all taken back if one is not saved.
  async function marks(m) { const was = {}; for (const k in m) { was[k] = picks[k]; put(k, m[k]); } draw(); try { for (const k in m) await mark(k, m[k]); alarm(''); } catch { for (const k in was) put(k, was[k]); draw(); alarm('That was not saved. Check your internet and press it once more.'); } }

  const delKey = id => 'del ' + id.slice(-36), lines = p => p.lines.filter(l => !l.old), line = () => lines(part)[at[part.id] || 0], takesOf = l => all.filter(t => t.line === l.id && !picks[delKey(t.id)]);
  const isDone = l => { const m = picks['done ' + l.id]; return m && (l.own || m !== seen[l.id]) ? m.startsWith('yes') : !!l.done; };
  const keptOf = l => { if (!isDone(l)) return null; const m = /^(\S+) \d+ /.exec(picks['send ' + l.id] || ''), id = m ? m[1] : picks[l.id], t = takesOf(l); return t.find(t => t.id === id) || (m ? null : t[0]) || null; };
  const personOf = l => part.people?.find(p => p.lines.includes(l.id)) || null, keyOf = l => { const w = personOf(l); return 'voice ' + part.id + (w?.id ? '-' + w.id : ''); }, voiceOf = l => unpack(picks[keyOf(l)]) || unpack(picks['voice ' + part.id]) || startFor(part.id), before = {};

  // The owner's own tabs and lines, only to read and record. They are written on the old page.
  function ownLines() { const o = readOwn(picks), live = id => o.lines.filter(l => l.tab === id && !l.off); parts = [...base.map(p => ({ ...p, lines: [...p.lines, ...live(p.id)] })), ...o.tabs.filter(t => !t.off).map(t => ({ id: t.id, title: t.title, own: true, travels: 'others', lines: live(t.id) }))]; for (const p of parts) { const more = o.people[p.id]; if (more) p.people = [...(p.people || []), ...more.map(w => ({ ...w, lines: [] }))].map(w => ({ ...w, lines: [...w.lines, ...p.lines.filter(l => l.own && l.person === w.id).map(l => l.id)] })).filter(w => w.lines.length); } part = parts.find(p => p.id === part.id) || parts[0]; }

  // Hearing, always clean and dry. "My voice": the take as it was spoken, only hum and noise out. "Changed": with the character's sliders, and that is what the game gets. Distance and echo are made in the game.
  const heard = new Map(); let ctx = null, source = null, playing = null, last = null, turn = 0;
  const open = async data => { const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data), x = new Float32Array(b.length); for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).forEach((v, i) => { x[i] += v / b.numberOfChannels; }); return { raw: x, m: measure(x), hz: pitches(x), made: {} }; };
  const hear = t => { if (!heard.has(t.id)) heard.set(t.id, (t.blob ? t.blob.arrayBuffer() : get('&take=' + encodeURIComponent(t.id)).then(r => { if (!r.ok) throw 0; return Uint8Array.from(atob(r.audio), c => c.charCodeAt(0)).buffer; })).then(open).catch(() => { heard.delete(t.id); return null; })); return heard.get(t.id); };
  function clean(h) { const from = Math.max(0, h.m.from - 0.06 * RATE), x = denoise(h.raw, h.m.gap).slice(from, Math.min(h.raw.length, h.m.to + 0.12 * RATE)), g = 10 ** (Math.min(45, -20 - loudness(x)) / 20); for (let i = 0; i < x.length; i++) x[i] *= g * Math.min(1, i / 480, (x.length - i) / 2400); limit([x]); const b = new OfflineAudioContext(1, 1, RATE).createBuffer(1, x.length, RATE); b.copyToChannel(x, 0); return b; }
  const stop = () => { turn++; try { source?.stop(); } catch {} source = null; playing = null; paintPlay(); }, paintPlay = () => document.querySelectorAll('.play').forEach(b => { const on = !!playing && b.dataset.take === playing; b.textContent = on ? 'Stop' : 'Play'; b.classList.toggle('on', on); });
  async function play(t, again) {
    const same = playing === t.id; stop(); if (same && !again) return; ctx ??= new AudioContext(); ctx.resume(); const mine = turn, l = line(), p = part; playing = t.id; last = t; paintPlay();
    const h = await hear(t); if (mine !== turn) return; if (!h) { stop(); said('That take does not open. Try again.'); return; }
    let buf; if (!owner || how === 'mine') buf = await (h.clean ??= clean(h)); else {
      const same = await Promise.all(all.filter(x => x.who === t.who && p.lines.some(l => l.id === x.line)).map(hear)), by = autoPitch(p.id, [...same.flatMap(h => h ? h.hz : []), ...(t.blob ? h.hz : [])]), v0 = voiceOf(l), v = { ...v0, pitch: Math.max(0.78, Math.min(1.25, v0.pitch * by)), size: v0.size * by ** 0.4 }, key = pack(v); if (h.made.key !== key) h.made = { key, buf: finish(h.raw, h.m, v, toneFor(p.id)) }; buf = await h.made.buf; }
    if (mine !== turn) return; source = ctx.createBufferSource(); source.buffer = buf; source.connect(ctx.destination); source.onended = () => { if (mine === turn) stop(); }; source.start();
  }

  // Recording. The owner's take is saved the moment it stops; a friend listens first and then sends it.
  let rec = null, starting = false, words = ''; const said = t => { words = t; const e = document.querySelector('#place .say'); if (e) e.textContent = t; };
  // The bar above Record: how loud the microphone is right now, from its opening until Stop. A still bar means nothing is heard, a red end means too loud. It only listens to the same stream; nothing of it is kept.
  // If the browser does not let it listen, there is no bar at all: a bar that stands still for another reason would be a lie.
  function meter(stream) {
    let c, on = true, high = 0, red = 0, was = 0; const ears = [], wave = new Float32Array(4096), bar = () => document.querySelector('.meter');
    try { c = new AudioContext(); const s = c.createMediaStreamSource(stream), both = c.createChannelSplitter(2); s.connect(both); for (const i of [0, 1]) { const a = c.createAnalyser(); a.fftSize = 4096; both.connect(a, i); ears.push(a); } c.resume().catch(() => {}); } catch { c?.close(); return () => {}; }
    const step = now => { if (!on) return; requestAnimationFrame(step); const b = bar(); if (!b || c.state !== 'running') return; let top = 0; for (const a of ears) { a.getFloatTimeDomainData(wave); for (const v of wave) top = Math.max(top, Math.abs(v)); }
      // From -60 dB (empty) to 0 dB (full). It jumps up at once and falls back slowly.
      const to = Math.max(0, Math.min(1, 1 + 20 * Math.log10(top + 1e-9) / 60)); high = Math.max(to, high - (now - was) / 1000 * 1.6); was = now; if (top > 0.89) red = now + 700; b.classList.add('on'); b.classList.toggle('loud', now < red); b.firstChild.style.transform = 'scaleX(' + high.toFixed(3) + ')'; };
    requestAnimationFrame(step); return () => { on = false; c.close(); bar()?.classList.remove('on', 'loud'); };
  }
  const meterBar = () => { const b = make('div', 'meter'); b.setAttribute('aria-hidden', 'true'); b.append(make('i')); return b; };
  async function record() {
    if (rec) { rec.end(); return; } if (starting) return; starting = true; stop(); said('Wait...'); let mic; const l = line(), home = part;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: !owner } }); } catch (e) { starting = false; said(e.name === 'NotFoundError' ? 'No microphone found.' : 'The microphone is blocked. Allow it for this page, or open the link in Safari or Chrome.'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(mic, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 128000 }), bits = [], began = Date.now(), unmeter = meter(mic); let ending = false;
    r.ondataavailable = e => e.data.size && bits.push(e.data); const clock = setInterval(() => { const s = (Date.now() - began) / 1000; if (rec?.on && !ending) said('Speak now. ' + s.toFixed(0) + ' seconds'); if (s > (l.own ? OWNLIMIT : LIMIT)) rec?.end(); }, 250);
    r.onstop = () => { clearInterval(clock); unmeter(); mic.getTracks().forEach(t => { t.onended = null; t.stop(); }); rec = null; const t = { id: 'new ' + Date.now(), line: l.id, blob: new Blob(bits, { type: r.mimeType }), who: '', home: home.travels || home.id, own: l.own, state: '' }; const why = lost ? 'The microphone went away. What you said before that is kept. ' : ''; if (!t.blob.size) { draw(); said(why || 'Nothing was recorded. Try again.'); return; } (mineNow[l.id] ??= []).push(t); keepSafe(t.id, { ...t, link: P.code().split('-')[0] });
      hear(t).then(h => { let top = 0; if (h) for (const v of h.raw) top = Math.max(top, Math.abs(v)); const bad = !h ? 'This recording does not open. Record it once more.' : top < 0.005 ? 'It is silent. Is the right microphone on?' : ''; if (why || bad) said(why + bad); }); said(owner ? '' : 'Listen to it, then press "Send this one".'); if (owner) save(t); else draw(); };
    let lost = false; r.onerror = () => { lost = true; if (r.state !== 'inactive') r.stop(); }; mic.getAudioTracks()[0].onended = () => { lost = true; if (r.state !== 'inactive') r.stop(); };
    // The first moment after a microphone opens is often lost, and people start and stop right on their words. So keep a little on both sides.
    rec = { on: false, end() { if (ending || !rec.on && !document.hidden) return; ending = true; setTimeout(() => { if (r.state !== 'inactive') r.stop(); }, document.hidden ? 0 : 250); } }; r.start(); starting = false; draw(); setTimeout(() => { if (rec && !ending) { rec.on = true; said('Speak now.'); paintRec(); } }, 500);
  }
  const paintRec = () => { const b = document.querySelector('.rec'); if (b) { b.textContent = rec ? rec.on ? 'Stop' : 'Wait...' : 'Record'; b.classList.toggle('on', !!rec?.on); } };
  async function save(t) {
    t.state = 'saving'; draw(); try {
      const audio = await toBase64(t.blob), send = () => fetch(P.api, { method: 'POST', body: JSON.stringify({ code: P.via(), ...P.envelope({ id: t.line, home: t.home, own: t.own }), agreed: true, mime: t.blob.type, audio }) }).then(r => r.json()); let a = await send();
      if (!a.ok && a.error === 'link') { const again = await P.board(); if (again.ok) { P.accept(again); a = await send(); } } if (!a.ok) throw 0; t.state = 'saved'; letGo(t.id);
      if (owner) { const had = new Set(all.map(x => x.id)); await load(); const now = all.filter(x => x.line === t.line && !had.has(x.id)).pop(); if (now) { if (heard.has(t.id)) heard.set(now.id, heard.get(t.id)); mineNow[t.line] = mineNow[t.line].filter(x => x !== t); } } else said('Sent. Thank you!');
    } catch { t.state = 'failed'; } draw();
  }
  addEventListener('beforeunload', e => { if (Object.values(mineNow).flat().some(t => t.state !== 'saved')) e.preventDefault(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) rec?.end(); });

  async function keep(l, t) {
    if (keptOf(l)?.id === t.id) return marks({ ['done ' + l.id]: 'no ' + Date.now() }); const when = Date.now(), p = part; let by = 1;
    try { by = autoPitch(p.id, (await Promise.all(all.filter(x => x.who === t.who && p.lines.some(l => l.id === x.line)).map(hear))).flatMap(h => h ? h.hz : [])); } catch {}
    await marks({ [l.id]: t.id, ['send ' + l.id]: t.id + ' ' + when + ' ' + pack(voiceOf(l)) + ' ' + +by.toFixed(3), ['done ' + l.id]: 'yes ' + when });
  }
  let lastGone = null; const away = async t => { stop(); lastGone = t; const m = { [delKey(t.id)]: 'yes ' + Date.now() }; if (keptOf(line())?.id === t.id) m['done ' + t.line] = 'no ' + Date.now(); if (picks[t.line] === t.id) m[t.line] = ''; await marks(m); };

  function takeRow(l, t) {
    const e = make('div', 'take'), p = button('play', 'Play', () => play(t)), w = make('div', 'what', t.label || 'Your take'), fresh = !!t.blob; p.dataset.take = t.id; p.setAttribute('aria-label', 'Play ' + w.textContent); e.append(p, w);
    if (fresh) { const k = button('keep', owner ? 'Save it again' : t.state === 'saved' ? 'Sent' : 'Send this one', () => save(t)); k.disabled = t.state === 'saving' || t.state === 'saved'; k.hidden = owner && t.state !== 'failed'; k.setAttribute('aria-pressed', t.state === 'saved'); if (t.state === 'failed') w.append(make('small', '', owner ? 'NOT saved yet, but it is kept here. Check your internet.' : 'It did not go through, but it is kept here. Check your internet.')); if (t.state === 'saving') w.append(make('small', '', owner ? 'Saving...' : 'Sending...')); const d = button('del', 'Delete', () => { stop(); mineNow[l.id] = mineNow[l.id].filter(x => x !== t); letGo(t.id); draw(); }); d.hidden = t.state === 'saving' || t.state === 'saved'; e.append(k, d); return e; }
    const kept = keptOf(l)?.id === t.id, k = button('keep', kept ? 'Kept' : 'Keep this one', () => keep(l, t)); k.setAttribute('aria-pressed', kept); const m = /^\S+ (\d+) /.exec(picks['send ' + l.id] || ''); if (kept && m && game[l.id] === m[1]) w.append(make('small', '', 'In the game')); e.append(k, button('del', 'Delete', () => away(t))); return e;
  }

  // The sliders belong to the character (or to one person where several share a tab), not to the line.
  const saving = {}; function sliders(l) {
    const key = keyOf(l), v = voiceOf(l), box = make('section', 'card'), who = personOf(l), name = who?.title || part.title, tell = make('p', '', ''), back = button('', 'Back to how it was', () => { set(before[key]); draw(); again(); }); if (!(key in before)) before[key] = picks[key] || '';
    const set = w => { put(key, w); back.disabled = (picks[key] || '') === before[key]; clearTimeout(saving[key]); tell.textContent = 'Saving...'; saving[key] = setTimeout(async () => { try { await mark(key, w); tell.textContent = 'Saved.'; alarm(''); } catch { put(key, w); tell.textContent = ''; alarm('The sliders were not saved. Check your internet and move one again.'); } }, 600); };
    const again = () => { how = 'changed'; paintHow(); const t = last && last.line === l.id && playing ? last : keptOf(l) || (last?.line === l.id ? last : takesOf(l)[0]); if (t) play(t, true); }; back.disabled = (picks[key] || '') === before[key];
    box.append(make('h2', '', 'The voice of ' + name), ...SHOWN.map(([id, low, high, min, max]) => { const r = make('label', 'slide'), i = make('input'); i.type = 'range'; i.min = min; i.max = max; i.step = 0.01; i.value = v[id]; i.setAttribute('aria-label', low + ' to ' + high); i.onchange = () => { v[id] = Number(i.value); set(pack(v)); again(); }; r.append(make('span', '', low), i, make('span', '', high)); return r; })); const u = make('div', 'under'); u.append(back, tell); box.append(u); return box;
  }
  const WAYS = [['mine', 'My voice'], ['changed', 'Changed']], paintHow = () => document.querySelectorAll('.hear button').forEach(b => b.setAttribute('aria-pressed', b.dataset.how === how));
  const goTo = i => { rec?.end(); stop(); last = null; words = ''; lastGone = null; at[part.id] = i; draw(); scrollTo(0, 0); };

  function draw() {
    const cast = $('cast'); cast.hidden = parts.length < 2; cast.replaceChildren(...parts.filter(p => lines(p).length).map(p => { const b = button('', p.title, () => { rec?.end(); stop(); part = p; goTo(at[p.id] ?? Math.max(0, lines(p).findIndex(l => !isDone(l)))); }), n = lines(p); b.setAttribute('aria-pressed', p === part); if (owner) b.append(make('span', '', n.filter(isDone).length + '/' + n.length)); return b; }));
    const ls = lines(part), i = at[part.id] || 0, l = ls[i], card = make('section', 'card'); if (!l) { $('place').replaceChildren(make('p', 'words', 'Nothing to record here.')); return; }
    const act = /^\([^()]+\)[.!]?$/.test(l.words.trim()), doing = l.words.trim().replace(/^\(|\)[.!]?$/g, ''), top = make('div', 'top'), note = owner ? readNote(picks, l.id) : null, hint = l.how || P.TRICKS[part.id] || part.trick || ''; top.append(make('span', '', owner || parts.length > 1 ? personOf(l)?.title || l.says || part.title : part.title), make('span', '', 'Line ' + (i + 1) + ' of ' + ls.length));
    card.append(top, make('p', 'words', act ? doing[0].toUpperCase() + doing.slice(1) : '\u201c' + l.words.trim().replace(/^["\u201c]|["\u201d]$/g, '') + '\u201d')); if (hint) card.append(make('p', 'how', hint)); const n = note && note.at > (l.noteAt || 0) ? note.words : l.note; if (n) card.append(make('p', 'note', n));
    const go = make('div', 'go'), r = button('rec', 'Record', record), b = button('', 'Back', () => goTo(i - 1)), x = button('', 'Next line', () => goTo(i + 1)); b.disabled = !i; x.disabled = i === ls.length - 1; go.append(r, b, x); const s = make('p', 'say', words); s.setAttribute('role', 'status'); card.append(meterBar(), go, s);
    const list = [...(owner ? takesOf(l) : []), ...(mineNow[l.id] || [])], out = [card];
    if (PLACES[part.id]) out.unshift(stills[part.id] ??= still(PLACES[part.id]));
    if (list.length || lastGone) { const c = make('section', 'card'); if (owner && list.length) { const h = make('div', 'hear'); h.setAttribute('role', 'group'); h.setAttribute('aria-label', 'How you hear it'); h.append(make('span', '', 'You hear it:'), ...WAYS.map(([id, t]) => { const b = button('', t, () => { how = id; paintHow(); if (playing && last) play(last, true); }); b.dataset.how = id; return b; })); c.append(h); } c.append(...list.map(t => takeRow(l, t)));
      if (lastGone) { const u = make('div', 'under'), g = lastGone; u.append(make('span', '', g.label + ' is deleted.'), button('del', 'Bring it back', () => { lastGone = null; marks({ [delKey(g.id)]: '' }); })); c.append(u); } out.push(c); }
    if (owner && ready) out.push(sliders(l)); $('place').replaceChildren(...out); paintHow(); paintPlay(); paintRec(); fit(stills[part.id]);
  }
  async function load() { try { const r = await get('&takes=1'); if (!r.ok) throw 0; all = nameTakes(readIds(r.takes)); picks = r.picks; const n = {}; for (const t of all) { const k = t.line + ' ' + t.who; n[k] = (n[k] || 0) + 1; t.label = t.who + ', take ' + n[k]; } ready = true; ownLines(); alarm(''); } catch { alarm('Could not get the recordings. Check your internet and load the page again.'); } }

  const foot = $('foot'), name = then => { $('board').hidden = foot.hidden = true; $('ask').hidden = false; $('credit').value = P.credit(); $('ask').onsubmit = e => { e.preventDefault(); const t = P.tidy($('credit').value); if (!/\p{L}|\p{N}/u.test(t)) { $('askmsg').textContent = 'Type a name first. A nickname is fine.'; $('credit').focus(); return; } P.setCredit(t); $('ask').hidden = true; then(); }; };
  const show = () => { state(''); $('board').hidden = foot.hidden = false; foot.replaceChildren(); if (owner) { const a = make('a', '', 'Share links, notes, your own lines'); a.href = 'old.html' + location.hash; foot.append(a); $('sides').hidden = matchMedia('(pointer: coarse)').matches; } else foot.append(make('p', '', 'What you send goes in our game and nowhere else. No AI copies of your voice, promise.'), button('', 'In the credits: ' + P.credit(), () => name(show))); draw(); };
  const back = async () => { for (const t of await unsaved()) { const p = t.blob && t.link === P.code().split('-')[0] && parts.find(p => lines(p).some(l => l.id === t.line)); if (!p) continue; t.state = owner ? 'failed' : ''; if (!mineNow[t.line]) { part = p; at[p.id] = lines(p).findIndex(l => l.id === t.line); } (mineNow[t.line] ??= []).push(t); } };
  if (!owner) await back(); if (owner) { await load(); at[part.id] = Math.max(0, lines(part).findIndex(l => !isDone(l))); await back(); show(); } else if (P.credit()) show(); else name(show);
}

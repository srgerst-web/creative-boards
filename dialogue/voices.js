// The voices page, side "Lines": characters on top, one line at a time, its takes, the character's own sliders. Frozen like the Sounds board: a new wish fits in or goes elsewhere.
// Nothing here changes a recording, and every mark is the one the old page knows: "<line>" = the picked take, "send <line>", "done <line>", "ok <take>" = kept, "del <take>", "voice <character>". Both pages can be used side by side.
import { RATE, measure, spoken, finish, nameTakes, readIds, readNote, keptTakes, keepMarks } from './takes.js?v=24';
import { SHOWN, plain, place, value, mine as myVoice, pack, unpack, pitches } from './voice.js?v=24';
import { readOwn, changed, lineMarks, offMark, freshId, flat, readCrew, crewMarks, tabMark, WORDS, HOW, NAME, CREW } from './own.js?v=24';
import { keepSafe, letGo, unsaved } from './keepsafe.js?v=13';
const $ = id => document.getElementById(id), make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }, button = (cls, text, f) => { const b = make('button', cls, text); b.type = 'button'; b.onclick = f; return b; };
// Where a character is when he speaks: one still from the game each, place/<character>.jpg. Nobody else has one.
const PLACES = { helias: 'helias', keeper: 'keeper', prisoner: 'prisoner', far: 'far', dark: 'dark', executioner: 'executioner' };
const stills = {}, still = f => { const im = make('img', 'place'); im.alt = ''; im.width = 1280; im.height = 427; im.onerror = () => { im.hidden = true; im.dataset.gone = 1; }; im.src = 'place/' + f + '.jpg?v=2'; return im; };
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
  P.accept(got); const owner = got.owner && P.via() === P.code(), base = file.parts, seen = file.seen || {}, game = file.game || {};

  let parts = base, part = base[0], at = {}, all = [], picks = {}, ready = !owner; const mineNow = {}; // mineNow: takes made on this page and not yet in the store, by line
  const get = q => fetch(P.api + '?code=' + encodeURIComponent(P.code()) + q).then(r => r.json()), post = async o => { const r = await fetch(P.api, { method: 'POST', body: JSON.stringify(o) }).then(r => r.json()); if (!r.ok) throw new Error(r.error || 'store'); return r; };
  const put = (k, v) => { if (v) picks[k] = v; else delete picks[k]; }, mark = async (k, v) => { await post({ code: P.code(), action: 'pick', line: k, take: v }); put(k, v); };
  // Several marks that belong together: shown at once, and all taken back if one is not saved.
  // One after the other, so that two quick presses never get into each other's way.
  let busy = Promise.resolve(); function marks(m) { const was = {}; for (const k in m) { was[k] = picks[k]; put(k, m[k]); } draw(); return busy = busy.then(async () => { try { for (const k in m) await post({ code: P.code(), action: 'pick', line: k, take: m[k] }); alarm(''); } catch { for (const k in was) if ((picks[k] || '') === m[k]) put(k, was[k]); draw(); alarm('That was not saved. Check your internet and press it once more.'); } }); }

  const delKey = id => 'del ' + id.slice(-36), lines = p => [...p.lines.filter(l => !l.old && !l.off), ...(draft?.tab === p.id ? [draft.line] : [])], gone = p => p.lines.filter(l => !l.old && l.off), line = () => lines(part)[at[part.id] || 0], takesOf = l => all.filter(t => t.line === l.id && !picks[delKey(t.id)]);
  const isDone = l => { const m = picks['done ' + l.id]; return m && (l.own || m !== seen[l.id]) ? m.startsWith('yes') : !!l.done; };
  const keptOf = (l, of = takesOf(l)) => keptTakes(picks, l, of, isDone(l), pack(voiceOf(l))), keptAs = t => keptOf(line()).find(k => k.t.id === t.id) || null; // as many as they like, each with the sliders it was kept with
  const personOf = l => part.people?.find(p => p.lines.includes(l.id)) || null, keyOf = l => { const w = personOf(l); return 'voice ' + part.id + (w?.id ? '-' + w.id : ''); }, voiceOf = l => unpack(picks[keyOf(l)]) || unpack(picks['voice ' + part.id]) || myVoice();

  // The lines as the owner changed them, and the owner's own ones behind them. Deleted ones are there too, marked off. Own tabs come last.
  let tabs = []; function ownLines() { const o = readOwn(picks), live = id => o.lines.filter(l => l.tab === id); tabs = o.tabs; parts = [...base.map(p => ({ ...p, lines: [...p.lines.map(l => changed(picks, l)), ...live(p.id)] })), ...o.tabs.filter(t => !t.off).map(t => ({ id: t.id, title: t.title, own: true, travels: 'others', lines: live(t.id) }))]; for (const p of parts) { const more = o.people[p.id]; if (more) p.people = [...(p.people || []), ...more.map(w => ({ ...w, lines: [] }))].map(w => ({ ...w, lines: [...w.lines, ...p.lines.filter(l => l.own && l.person === w.id).map(l => l.id)] })).filter(w => w.lines.length); } part = parts.find(p => p.id === part.id) || parts[0]; }

  // Writing on the card (1 Jan 2027: "i need to be able to edit the lines and delete/add"). Only with the owner's link. What was typed is sent until it is through, piece by piece in its order; until then the page holds on to it.
  // This browser remembers it too, so a page that is closed or loaded again in the middle loses nothing (2 Jan 2027).
  const store = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch {} }, stored = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, keepTyping = o => store('lines typing', o), keepOwed = () => store('lines owed', Object.keys(owed).length ? owed : null);
  let draft = null, typing = null, late = false, undo = null, undoTab = null, sending = false; const owed = {};
  async function owe(list) {
    for (const [k, v] of list) { put(k, v); delete owed[k]; owed[k] = v; } keepOwed(); ownLines(); said('Saving...'); if (sending) return; sending = true; let bad = false;
    for (let k; (k = Object.keys(owed)[0]);) { const v = owed[k]; try { await post({ code: P.code(), action: 'pick', line: k, take: v }); if (owed[k] === v) { delete owed[k]; keepOwed(); } if (bad) { bad = false; alarm(''); } } catch { bad = true; alarm('Your words are not saved yet. The page keeps trying, so leave it open.'); await new Promise(r => setTimeout(r, 4000)); } }
    sending = false; if (words === 'Saving...') said('Saved.');
  }
  // A take is older than the words when it was sent before they were changed.
  const sentAt = t => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)(\d\d)/.exec(t.when || ''); return m ? new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]).getTime() : Infinity; }, older = (l, t) => !!l?.at && !t.blob && sentAt(t) < l.at;
  const isAct = s => /^\([^()]+\)[.!]?$/.test(s.trim()), bare = s => { const t = s.trim(); if (!isAct(t)) return t.replace(/^["\u201c]|["\u201d]$/g, ''); const d = t.replace(/^\(|\)[.!]?$/g, ''); return d[0].toUpperCase() + d.slice(1); };
  // Text that is changed where it stands. Nothing around it is drawn anew while somebody types, or a click on a button would get lost.
  // memo: what this field is, so that half-typed words find their place again after the page was loaded anew.
  function field(cls, text, hint, most, done, memo) {
    const e = make('p', cls + ' edit', text); let was = text; if (rec) return e; try { e.contentEditable = 'plaintext-only'; } catch { e.contentEditable = 'true'; } e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', hint); e.dataset.hint = hint; e.enterKeyHint = 'done';
    e.onfocus = () => { typing = e; }; e.oninput = () => { keepTyping({ ...memo, text: e.textContent, draft: line()?.draft ? draft : null }); const n = [...flat(e.textContent, 1e6)].length - most; if (n > 0) said('Too long by ' + n + (n === 1 ? ' letter' : ' letters') + '. Only the first ' + most + ' fit.'); }; e.onkeydown = k => { if (k.isComposing) return; if (k.key === 'Enter') { k.preventDefault(); e.blur(); } if (k.key === 'Escape') { e.textContent = was; e.blur(); } };
    e.onblur = () => { if (typing === e) typing = null; keepTyping(null); const t = flat(e.textContent, most); if (t !== was) was = done(t, e) ?? was; if (e.textContent !== was) e.textContent = was; if (late) { late = false; setTimeout(draw, 400); } }; return e;
  }
  function write(text, how) {
    let l = line(), crew = ''; if (!l) return; if (l.draft) { crew = l.crew || ''; const mine = part.lines.filter(x => x.own); l = { ...l, draft: undefined, tab: part.id, slot: 'b', person: '', order: mine.length ? Math.max(...mine.map(x => x.order)) + 1 : 1 }; draft = null; setTimeout(drawCast, 500); }
    owe([...lineMarks(picks, l, text ?? l.words, how ?? l.how ?? ''), ...(crew ? crewMarks(picks, 'l', l.id, crew) : [])]); setTimeout(() => document.querySelectorAll('.older').forEach(x => x.paint()), 500);
  }
  const usedIds = () => new Set([...parts.flatMap(p => [p.id, ...p.lines.map(l => l.id)]), ...Object.keys(picks).flatMap(k => k.split(' ').slice(1, 3)), ...all.map(t => t.line)]);
  // The note on the card, for the crew. On a line that has no words yet it waits for them.
  const saveCrew = t => { const l = line(); if (l.draft) { draft.line.crew = t; keepTyping({ k: 'crew', tab: part.id, text: t, draft }); return t; } owe(crewMarks(picks, 'l', l.id, t)); return t; }, saveHow = t => { if (line().draft) { draft.line.how = t; keepTyping({ k: 'how', tab: part.id, text: t, draft }); return t; } write(null, t); return t; };
  const crewField = (text, done, memo) => { const d = make('div', 'crew'); d.append(make('small', '', 'Note for Reliquary and Delver'), field('crewnote', text, 'Add a note', CREW, done, memo)); return d; };
  // Tabs of the owner's own.
  const tabForm = make('form', 'card tabform'), tabName = make('input'), tabSay = make('p', 'say'); tabForm.hidden = true; tabName.type = 'text'; tabName.maxLength = NAME; tabName.placeholder = 'Name of the new tab'; tabName.setAttribute('aria-label', 'Name of the new tab'); tabName.autocomplete = 'off';
  { const b = make('button', 'keep', 'Make the tab'); b.setAttribute('aria-pressed', 'true'); tabForm.append(tabName, b, button('del', 'Cancel', () => { tabForm.hidden = true; }), tabSay); $('cast').after(tabForm); }
  const taken = (title, but) => parts.some(p => p.id !== but && p.title.toLowerCase() === title.toLowerCase());
  const newTab = () => { if (rec) return; typing?.blur(); tabForm.hidden = false; tabSay.textContent = ''; tabName.value = ''; tabName.focus(); };
  tabForm.onsubmit = e => { e.preventDefault(); if (rec) return; const title = flat(tabName.value, NAME); if (!title || taken(title)) { tabSay.textContent = title ? 'There is a tab with that name already.' : 'Give it a name first.'; tabName.focus(); return; } const t = { id: freshId('y', usedIds()), order: tabs.length ? Math.max(...tabs.map(x => x.order)) + 1 : 1 }; tabForm.hidden = true; draft = null; owe([tabMark(t, title)]); part = parts.find(p => p.id === t.id); newLine(); };
  const nameTab = t => { const me = tabs.find(x => x.id === part.id); if (!t || taken(t, part.id)) { said(t ? 'There is a tab with that name already.' : 'A tab needs a name.'); return null; } owe([tabMark(me, t)]); setTimeout(drawCast, 500); return t; };
  const dropTab = () => { if (rec) return; typing?.blur(); const me = tabs.find(x => x.id === part.id); draft = null; undoTab = me.id; owe([tabMark(me, me.title, true)]); part = parts[0]; goTo(at[part.id] || 0); }, tabBack = t => { if (rec) return; typing?.blur(); if (undoTab === t.id) undoTab = null; owe([tabMark(t, t.title)]); part = parts.find(p => p.id === t.id); goTo(at[t.id] || 0); };
  // The whole tab, under everything else: its note, and for their own tabs the name and the way out.
  function tabCard() {
    const c = make('section', 'card'), out = [c]; if (part.own) c.append(make('small', 'hint', 'Name of this tab')); c.append(part.own ? field('tabname', part.title, 'Name of this tab', NAME, nameTab, { k: 'name', tab: part.id }) : make('h2', '', 'All of ' + part.title), crewField(readCrew(picks, 't', part.id), t => { owe(crewMarks(picks, 't', part.id, t)); return t; }, { k: 'tab', tab: part.id }));
    if (part.own) { const u = make('div', 'under lines'); u.append(make('span', '', ''), button('del', 'Delete this tab', dropTab)); c.append(u); }
    const off = tabs.filter(t => t.off && t.id !== undoTab); if (off.length) { const d = make('details', 'card off'); d.append(make('summary', '', 'Deleted tabs (' + off.length + ')'), ...off.map(t => { const r = make('div', 'row'); r.append(make('p', '', t.title), button('del', 'Bring it back', () => tabBack(t))); return r; })); out.push(d); } return out;
  }
  function tabUndo() { const t = tabs.find(t => t.id === undoTab && t.off); if (!t) return []; const d = make('section', 'card undo'); d.append(make('p', '', t.title), make('small', '', 'This tab is deleted. Its lines and takes are kept.'), button('', 'Bring it back', () => tabBack(t))); return [d]; }
  // After the page was loaded again: what was not yet saved goes out now, and half-typed words are put where they belong.
  function pickUp() {
    const rest = stored('lines owed'), t = stored('lines typing'); if (rest && Object.keys(rest).length) owe(Object.entries(rest)); keepTyping(null); if (!t) return; const text = flat(t.text, { words: WORDS, how: HOW, name: NAME }[t.k] || CREW), p = parts.find(p => p.id === t.tab); if (!p) return; part = p;
    if (t.draft) { draft = t.draft; at[p.id] = lines(p).length - 1; if (t.k === 'words') { if (text) write(text); } else draft.line[t.k] = text; if (draft) keepTyping({ k: 'how', tab: p.id, text: draft.line.how || '', draft }); return; }
    if (t.k === 'name') { if (text && text !== p.title) nameTab(text); return; } if (t.k === 'tab') { owe(crewMarks(picks, 't', p.id, text)); return; }
    const i = lines(p).findIndex(l => l.id === t.id); if (i < 0) return; at[p.id] = i; if (t.k === 'words') { if (text) saveWords(text); } else if (t.k === 'how') saveHow(text); else saveCrew(text);
  }
  const saveWords = t => { if (!t) { if (!line().draft) said('A line needs words. To take it away, press "Delete this line".'); return null; } const now = isAct(line().words) && !isAct(t) ? '(' + t + ')' : t; if (now !== line().words) write(now); return now; };
  const newLine = () => { if (rec) return; typing?.blur(); if (draft) { document.querySelector('.words.edit')?.focus(); return; } draft = { tab: part.id, line: { id: freshId('x', usedIds()), own: true, draft: true, words: '', how: '' } }; goTo(lines(part).length - 1); document.querySelector('.words.edit')?.focus(); };
  const dropLine = () => { if (rec) return; typing?.blur(); const l = line(), i = at[part.id] || 0; if (l.draft) { draft = null; goTo(Math.max(0, i - 1)); return; } undo = { id: l.id, tab: part.id }; owe(offMark(picks, l, true)); goTo(Math.max(0, Math.min(i, lines(part).length - 1))); };
  const bringBack = l => { if (rec) return; typing?.blur(); if (undo?.id === l.id) undo = null; owe(offMark(picks, l, false)); goTo(lines(part).findIndex(x => x.id === l.id)); };

  // Hearing: one Play. The recording as it is, with the sliders as they stand now and nothing else. Cleaning, distance and echo are made on the way into the game, by Systems.
  const heard = new Map(); let ctx = null, source = null, playing = null, last = null, turn = 0;
  const open = async data => { const b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data), x = new Float32Array(b.length); for (let c = 0; c < b.numberOfChannels; c++) b.getChannelData(c).forEach((v, i) => { x[i] += v / b.numberOfChannels; }); return { raw: x, m: measure(x), hz: pitches(x), made: {} }; };
  const hear = t => { if (!heard.has(t.id)) heard.set(t.id, (t.blob ? t.blob.arrayBuffer() : get('&take=' + encodeURIComponent(t.id)).then(r => { if (!r.ok) throw 0; return Uint8Array.from(atob(r.audio), c => c.charCodeAt(0)).buffer; })).then(open).catch(() => { heard.delete(t.id); return null; })); return heard.get(t.id); };
  const stop = () => { turn++; try { source?.stop(); } catch {} source = null; playing = null; paintPlay(); }, paintPlay = () => document.querySelectorAll('.play').forEach(b => { const on = !!playing && b.dataset.take === playing; b.textContent = on ? 'Stop' : 'Play'; b.classList.toggle('on', on); });
  async function play(t, again) {
    const same = playing === t.id; stop(); if (same && !again) return; ctx ??= new AudioContext(); ctx.resume(); const mine = turn, l = line(), p = part; playing = t.id; last = t; paintPlay();
    const h = await hear(t); if (mine !== turn) return; if (!h) { stop(); said('That take does not open. Try again.'); return; }
    // A kept take sounds as it was kept. While they move a slider (again), it is heard with the sliders of now.
    const v = !owner ? myVoice() : !again && unpack(keptAs(t)?.voice) || voiceOf(l); let buf; if (plain(v)) buf = h.clean ??= spoken(h.raw); else {
      const key = pack(v); if (h.made.key !== key) h.made = { key, buf: finish(h.raw, v) }; buf = await h.made.buf; }
    if (mine !== turn) return; source = ctx.createBufferSource(); source.buffer = buf; source.connect(ctx.destination); source.onended = () => { if (mine === turn) stop(); }; source.start();
  }

  // Recording. The owner's take is saved the moment it stops; a friend listens first and then sends it.
  let rec = null, starting = false, words = ''; const said = t => { words = t; const e = document.querySelector('#place .say'); if (e) e.textContent = t; };
  // The bar above Record: how loud the microphone is right now, from its opening until Stop. A still bar means nothing is heard, a red end means almost too loud: it comes on 3.6 dB before the recording would clip, where the red part of the bar begins. It only listens to the same stream; nothing of it is kept.
  // If the browser does not let it listen, there is no bar at all: a bar that stands still for another reason would be a lie.
  function meter(stream) {
    let c, on = true, high = 0, red = 0, was = 0; const ears = [], wave = new Float32Array(4096), bar = () => document.querySelector('.meter');
    try { c = new AudioContext(); const s = c.createMediaStreamSource(stream), both = c.createChannelSplitter(2); s.connect(both); for (const i of [0, 1]) { const a = c.createAnalyser(); a.fftSize = 4096; both.connect(a, i); ears.push(a); } c.resume().catch(() => {}); } catch { c?.close(); return () => {}; }
    const step = now => { if (!on) return; requestAnimationFrame(step); const b = bar(); if (!b || c.state !== 'running') return; let top = 0; for (const a of ears) { a.getFloatTimeDomainData(wave); for (const v of wave) top = Math.max(top, Math.abs(v)); }
      // From -60 dB (empty) to 0 dB (full). It jumps up at once and falls back slowly.
      const to = Math.max(0, Math.min(1, 1 + 20 * Math.log10(top + 1e-9) / 60)); high = Math.max(to, high - (now - was) / 1000 * 1.6); was = now; if (top > 0.66) red = now + 700; b.classList.add('on'); b.classList.toggle('loud', now < red); b.firstChild.style.transform = 'scaleX(' + high.toFixed(3) + ')'; };
    requestAnimationFrame(step); return () => { on = false; c.close(); bar()?.classList.remove('on', 'loud'); };
  }
  const meterBar = () => { const b = make('div', 'meter'); b.setAttribute('aria-hidden', 'true'); b.append(make('i')); return b; };
  async function record() {
    if (rec) { rec.end(); return; } if (starting) return; if (line().draft) { said('Write the words first.'); document.querySelector('.words.edit')?.focus(); return; } starting = true; stop(); said('Wait...'); let mic; const l = line(), home = part;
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
  addEventListener('beforeunload', e => { typing?.blur(); if (Object.keys(owed).length || Object.values(mineNow).flat().some(t => t.state !== 'saved')) e.preventDefault(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) rec?.end(); });

  // Keep this one, or take only this one back. anew: keep it with the sliders of now.
  function keep(l, t, anew) {
    const have = keptOf(l), rest = have.filter(k => k.t.id !== t.id); if (rest.length < have.length && !anew) return marks(keepMarks(l, rest, [t]));
    return marks(keepMarks(l, [...rest, { t, at: Date.now(), voice: pack(voiceOf(l)) }]));
  }
  let lastGone = null; const away = async t => { stop(); lastGone = t; const l = line(), have = keptOf(l), m = { [delKey(t.id)]: 'yes ' + Date.now() }; if (have.some(k => k.t.id === t.id)) { const all = keepMarks(l, have), less = keepMarks(l, have.filter(k => k.t.id !== t.id)); Object.assign(m, all, less); } if ((m[t.line] ?? picks[t.line]) === t.id) m[t.line] = ''; await marks(m); };

  function takeRow(l, t) {
    const e = make('div', 'take'), p = button('play', 'Play', () => play(t)), w = make('div', 'what', t.label || 'Your take'), fresh = !!t.blob; p.dataset.take = t.id; p.setAttribute('aria-label', 'Play ' + w.textContent); e.append(p, w);
    if (fresh) { const k = button('keep', owner ? 'Save it again' : t.state === 'saved' ? 'Sent' : 'Send this one', () => save(t)); k.disabled = t.state === 'saving' || t.state === 'saved'; k.hidden = owner && t.state !== 'failed'; k.setAttribute('aria-pressed', t.state === 'saved'); if (t.state === 'failed') w.append(make('small', '', owner ? 'NOT saved yet, but it is kept here. Check your internet.' : 'It did not go through, but it is kept here. Check your internet.')); if (t.state === 'saving') w.append(make('small', '', owner ? 'Saving...' : 'Sending...')); const d = button('del', 'Delete', () => { stop(); mineNow[l.id] = mineNow[l.id].filter(x => x !== t); letGo(t.id); draw(); }); d.hidden = t.state === 'saving' || t.state === 'saved'; e.append(k, d); return e; }
    const o = make('small', 'older', 'Says the older words'); o.paint = () => { o.hidden = !older(line(), t); }; o.paint(); w.append(o); const kept = keptAs(t), k = button('keep', kept ? 'Kept' : 'Keep this one', () => keep(l, t)); k.setAttribute('aria-pressed', !!kept); if (kept && String(game[l.id] || '').split(' ').includes(String(kept.at))) w.append(make('small', '', 'In the game'));
    if (kept) { const o = make('div', 'other'); o.append(make('span', '', 'Kept with other sliders.'), button('del', 'Use these sliders', () => keep(l, t, true))); o.paint = () => { const a = unpack(kept.voice), b = voiceOf(l); o.hidden = !a || SHOWN.every(s => Math.abs(a[s[0]] - b[s[0]]) < 0.006); }; o.paint(); w.append(o); } e.append(k, button('del', 'Delete', () => away(t))); return e;
  }

  // The sliders belong to the character (or to one person where several share a tab), not to the line.
  const saving = {}; function sliders(l) {
    const key = keyOf(l), v = voiceOf(l), box = make('section', 'card'), who = personOf(l), name = who?.title || part.title, tell = make('p', '', ''), back = button('', 'Back to my voice', () => { set(pack({ ...myVoice(), far: v.far })); draw(); again(); });
    const set = w => { put(key, w); document.querySelectorAll('.other').forEach(o => o.paint()); back.disabled = plain(voiceOf(l)); clearTimeout(saving[key]); tell.textContent = 'Saving...'; saving[key] = setTimeout(async () => { try { await mark(key, w); tell.textContent = 'Saved.'; alarm(''); } catch { put(key, w); tell.textContent = ''; alarm('The sliders were not saved. Check your internet and move one again.'); } }, 600); };
    const again = () => { const t = last && last.line === l.id && playing ? last : keptOf(l).pop()?.t || (last?.line === l.id ? last : takesOf(l)[0]); if (t) play(t, true); }; back.disabled = plain(voiceOf(l));
    box.append(make('h2', '', 'The voice of ' + name), make('p', 'how', 'The mark on each slider is your own voice.'), ...SHOWN.map(k => { const [id, low, high, min, , none] = k, side = min !== none; const r = make('label', 'slide'), i = make('input'); i.type = 'range'; i.min = side ? -1 : 0; i.max = 1; i.step = 0.02; i.value = place(k, v[id]); i.setAttribute('aria-label', low + ' to ' + high); const rail = make('div', 'rail'); rail.style.setProperty('--at', side ? 0.5 : 0); rail.append(i); i.onchange = () => { v[id] = value(k, +i.value); i.value = place(k, v[id]); set(pack(v)); again(); }; r.append(make('span', '', low), rail, make('span', '', high)); return r; })); const u = make('div', 'under'); u.append(back, tell); box.append(u); return box;
  }

  const goTo = i => { typing?.blur(); if (draft && (draft.tab !== part.id || i !== lines(part).length - 1)) draft = null; rec?.end(); stop(); last = null; words = ''; lastGone = null; at[part.id] = i; draw(); scrollTo(0, 0); };

  function drawCast() { const cast = $('cast'); cast.hidden = parts.length < 2; cast.replaceChildren(...parts.filter(p => lines(p).length || owner && (p.own || p === part || gone(p).length)).map(p => { const b = button('', p.title, () => { rec?.end(); stop(); part = p; goTo(at[p.id] ?? Math.max(0, lines(p).findIndex(l => !isDone(l)))); }), n = lines(p); b.setAttribute('aria-pressed', p === part); if (owner) b.append(make('span', '', n.filter(isDone).length + '/' + n.length)); return b; }), ...(owner && ready ? [button('newtab', '+ New tab', newTab)] : [])); }
  function draw() {
    if (typing?.isConnected) { late = true; return; } drawCast();
    // The place of this person stands only in the owner's file.
    const ls = lines(part), i = at[part.id] = Math.max(0, Math.min(at[part.id] || 0, ls.length - 1)), l = ls[i], card = make('section', 'card'), spot = $('where'); spot.textContent = owner && part.where ? 'Where: ' + part.where : ''; spot.hidden = !spot.textContent; if (!l) { $('place').replaceChildren(make('p', 'words', owner ? 'No lines here.' : 'Everything here is recorded. Thank you!'), ...(owner && ready ? [...tabUndo(), ...lineTools(), ...tabCard()] : [])); return; }
    const mayWrite = owner && ready, act = isAct(l.words), top = make('div', 'top'), note = owner ? readNote(picks, l.id) : null, hint = l.how || P.TRICKS[part.id] || part.trick || ''; top.append(make('span', '', owner || parts.length > 1 ? personOf(l)?.title || l.says || part.title : part.title), make('span', '', 'Line ' + (i + 1) + ' of ' + ls.length));
    card.append(top, mayWrite ? field('words' + (act || l.draft ? '' : ' quote'), bare(l.words), 'Write the words here', WORDS, (t, e) => { const now = saveWords(t); if (now === null) return null; e.classList.toggle('quote', !isAct(now)); return bare(now); }, { k: 'words', id: l.id, tab: part.id }) : make('p', 'words', act ? bare(l.words) : '\u201c' + bare(l.words) + '\u201d')); if (owner && part.at?.[l.id]) card.append(make('p', 'at', 'Where, for this line: ' + part.at[l.id])); if (hint && !(mayWrite && l.how)) card.append(make('p', 'how', hint)); if (mayWrite) card.append(field('how', l.how || '', 'Add how it is meant', HOW, saveHow, { k: 'how', id: l.id, tab: part.id })); const n = note && note.at > (l.noteAt || 0) ? note.words : l.note; if (n) card.append(make('p', 'note', n));
    const go = make('div', 'go'), r = button('rec', 'Record', record), b = button('', 'Back', () => goTo(i - 1)), x = button('', 'Next line', () => goTo(i + 1)); b.disabled = !i; x.disabled = i === ls.length - 1; go.append(r, b, x); const s = make('p', 'say', words); s.setAttribute('role', 'status'); card.append(meterBar(), go, s); if (mayWrite) card.append(crewField(l.draft ? l.crew || '' : readCrew(picks, 'l', l.id), saveCrew, { k: 'crew', id: l.id, tab: part.id }));
    const list = [...(owner ? takesOf(l) : []), ...(mineNow[l.id] || [])], out = [card];
    if (PLACES[part.id]) out.unshift(stills[part.id] ??= still(PLACES[part.id]));
    if (list.length || lastGone) { const c = make('section', 'card'); c.append(...list.map(t => takeRow(l, t)));
      if (lastGone) { const u = make('div', 'under'), g = lastGone; u.append(make('span', '', g.label + ' is deleted.'), button('del', 'Bring it back', () => { lastGone = null; const l = line(), k = 'del ' + g.id.slice(-36), was = picks[k]; put(k, ''); const have = keptOf(l); put(k, was); marks({ [k]: '', ...(have.length ? keepMarks(l, have) : {}) }); })); c.append(u); } out.push(c); }
    if (mayWrite) { const [row, ...more] = lineTools(); card.append(row); out.splice(out.indexOf(card), 0, ...tabUndo(), ...more.filter(x => x.matches('.undo'))); out.push(sliders(l), ...more.filter(x => x.matches('.off')), ...tabCard()); } $('place').replaceChildren(...out); paintPlay(); paintRec(); fit(stills[part.id]);
  }
  // Under the line: a new one, this one away. What was deleted stays at the bottom for good, with its takes.
  function lineTools() {
    const l = line(), row = make('div', 'under lines'), off = gone(part), u = undo?.tab === part.id && off.find(x => x.id === undo.id), out = [row]; row.append(button('', '+ New line', newLine)); if (l) row.append(button('del', 'Delete this line', dropLine));
    if (u) { const d = make('section', 'card undo'); d.append(make('p', '', bare(u.words)), make('small', '', 'This line is deleted. Its takes are kept.'), button('', 'Bring it back', () => bringBack(u))); out.push(d); }
    const rest = off.filter(x => x !== u); if (rest.length) { const d = make('details', 'card off'); d.append(make('summary', '', 'Deleted lines (' + rest.length + ')'), ...rest.map(x => { const r = make('div', 'row'); r.append(make('p', '', bare(x.words)), button('del', 'Bring it back', () => bringBack(x))); return r; })); out.push(d); } return out;
  }
  async function load() { try { const r = await get('&takes=1'); if (!r.ok) throw 0; all = nameTakes(readIds(r.takes)); picks = r.picks; for (const k in owed) put(k, owed[k]); const n = {}; for (const t of all) { const k = t.line + ' ' + t.who; n[k] = (n[k] || 0) + 1; t.label = t.who + ', take ' + n[k]; } ready = true; ownLines(); alarm(''); } catch { alarm('Could not get the recordings. Check your internet and load the page again.'); } }

  const foot = $('foot'), name = then => { $('board').hidden = foot.hidden = true; $('ask').hidden = false; $('credit').value = P.credit(); $('ask').onsubmit = e => { e.preventDefault(); const t = P.tidy($('credit').value); if (!/\p{L}|\p{N}/u.test(t)) { $('askmsg').textContent = 'Type a name first. A nickname is fine.'; $('credit').focus(); return; } P.setCredit(t); $('ask').hidden = true; then(); }; };
  const show = () => { state(''); $('board').hidden = foot.hidden = false; foot.replaceChildren(); if (owner) { const a = make('a', '', 'Share links, notes, your own lines'); a.href = 'old.html' + location.hash; foot.append(a); $('sides').hidden = matchMedia('(pointer: coarse)').matches; } else foot.append(make('p', '', 'What you send goes in our game and nowhere else. No AI copies of your voice, promise.'), button('', 'In the credits: ' + P.credit(), () => name(show))); draw(); };
  const back = async () => { for (const t of await unsaved()) { const p = t.blob && t.link === P.code().split('-')[0] && parts.find(p => lines(p).some(l => l.id === t.line)); if (!p) continue; t.state = owner ? 'failed' : ''; if (!mineNow[t.line]) { part = p; at[p.id] = lines(p).findIndex(l => l.id === t.line); } (mineNow[t.line] ??= []).push(t); } };
  if (!owner) await back(); if (owner) { await load(); at[part.id] = Math.max(0, lines(part).findIndex(l => !isDone(l))); await back(); if (ready) pickUp(); show(); } else if (P.credit()) show(); else name(show);
}

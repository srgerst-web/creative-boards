// The owner's own tabs and lines. They are kept beside the picks, in the owner's Google account, and are there at once: nothing is uploaded for them.
// "tab <tab>" = "on|off <order> <name>". "who <tab> <person>" = a name. "own <line>" = "<a|b> <pieces> on|off <tab> <order> <person or ->".
// The words lie in pieces under "own <line> a1" or "b1", as a mark holds only 100 letters. New words go into the free one of the two, and only then does
// the line point at them: a lost connection never costs the words that were there. Nothing is ever erased, removed ones are only "off".
import { cutNote } from './takes.js?v=24';
export const WORDS = 300, HOW = 150, NAME = 40;
export const flat = (s, most) => [...String(s || '').replace(/\s+/g, ' ').trim()].slice(0, most).join('');

// The words of a line, put together from their pieces. Null when one is missing or from another time.
function whole(picks, k, slot, of) { let text = '', time = null; for (let i = 1; i <= Number(of); i++) { const p = /^(\d+) (\d+)\/(\d+) ([^]*)$/.exec(picks[k + ' ' + slot + i] || ''); if (!p || p[2] != i || p[3] !== of || (time ??= p[1]) !== p[1]) return null; text += p[4]; } return { text, at: Number(time) }; }

// What the owner changed on a line of the script itself (1 Jan 2027): "line <line>" = "<a|b|-> <pieces> on|off <when the words changed, 0 = as in the script> <when it was touched last>", the words in pieces as above.
// The id of a line never changes, so its takes, picks and sliders stay with it. A deleted line is only "off".
export function readLine(picks, id) {
  const k = 'line ' + id, v = /^([ab-]) (\d) (on|off) (\d+) (\d+)$/.exec(picks[k] || ''); if (!v) return null; const o = { slot: v[1], pieces: v[2], off: v[3] === 'off', at: Number(v[4]) }; if (o.slot === '-') return o;
  const t = whole(picks, k, v[1], v[2]); if (!t) { console.warn('changed line not whole', id); return { ...o, at: 0 }; } const [words, how = ''] = t.text.split('\n'); return { ...o, words, how };
}
export const changed = (picks, l) => { const c = readLine(picks, l.id); return c ? { ...l, words: c.words ?? l.words, how: c.how ?? l.how, at: c.at, off: c.off, script: l.words } : l; };
// The marks that save a line, in this order: the pieces first, then the one that points at them. l: the line as it is now.
const ownMark = l => [l.slot, l.pieces, l.off ? 'off' : 'on', l.tab, +l.order.toFixed(6), l.person || '-'].join(' ');
export function lineMarks(picks, l, words, how) {
  const now = Date.now(), k = (l.own ? 'own ' : 'line ') + l.id, c = l.own ? l : readLine(picks, l.id), slot = c?.slot === 'a' ? 'b' : 'a', same = words === l.words, at = same ? l.at || 0 : words === l.script ? 0 : now;
  const p = cutNote(words + (how ? '\n' + how : ''), l.own ? at || now : now), m = p.map((v, i) => [k + ' ' + slot + (i + 1), v]); m.push([k, l.own ? ownMark({ ...l, slot, pieces: p.length }) : [slot, p.length, 'on', at, now].join(' ')]); return m;
}
export const offMark = (picks, l, off) => { if (l.own) return [['own ' + l.id, ownMark({ ...l, off })]]; const c = readLine(picks, l.id); return [['line ' + l.id, [c?.slot || '-', c?.pieces || 0, off ? 'off' : 'on', c?.at || 0, Date.now()].join(' ')]]; };
// The owner's notes for the two who build with it (2 Jan 2027), on a line (l) or a whole tab (t). Only the owner's page reads them. "crew l <line>" = "<a|b> <pieces>", or "-" when it was emptied; the text in pieces as above.
export const CREW = 1000;
export const readCrew = (picks, kind, id) => { const k = 'crew ' + kind + ' ' + id, v = /^([ab]) (\d+)$/.exec(picks[k] || ''); return v && whole(picks, k, v[1], v[2])?.text || ''; };
export const crewMarks = (picks, kind, id, text) => { const k = 'crew ' + kind + ' ' + id, slot = (picks[k] || '')[0] === 'a' ? 'b' : 'a', p = text ? cutNote(text, Date.now()) : []; return [...p.map((v, i) => [k + ' ' + slot + (i + 1), v]), [k, text ? slot + ' ' + p.length : '-']]; };
export const tabMark = (t, title, off) => ['tab ' + t.id, (off ? 'off ' : 'on ') + +t.order.toFixed(6) + ' ' + title];
export const freshId = (first, used) => { for (;;) { const r = crypto.getRandomValues(new Uint8Array(5)), id = first + [...r].map(v => 'abcdefghijkmnpqrstuvwxyz23456789'[v % 32]).join(''); if (/\d/.test(id) && !used.has(id)) return id; } };

export function readOwn(picks) {
  const tabs = [], lines = [], people = {};
  for (const k in picks) {
    let m = /^tab ([a-z][a-z0-9]{1,11})$/.exec(k), v = /^(on|off) (-?[\d.]+) ([^]+)$/.exec(picks[k]);
    if (m && v) { tabs.push({ id: m[1], title: v[3], order: Number(v[2]), off: v[1] === 'off' }); continue; }
    m = /^who ([a-z][a-z0-9]{1,11}) ([a-z][a-z0-9]{0,7})$/.exec(k); if (m) { (people[m[1]] ??= []).push({ id: m[2], title: picks[k] }); continue; }
    m = /^own ([a-z][a-z0-9]{0,7})$/.exec(k); v = /^([ab]) (\d) (on|off) ([a-z][a-z0-9]{1,11}) (-?[\d.]+) (\S+)$/.exec(picks[k]); if (!m || !v) continue;
    const t = whole(picks, k, v[1], v[2]);
    if (!t) { console.warn('own line not whole', m[1]); continue; }
    const [words, how = ''] = t.text.split('\n'); lines.push({ id: m[1], own: true, words, how, at: t.at, slot: v[1], pieces: v[2], off: v[3] === 'off', tab: v[4], order: Number(v[5]), person: v[6] === '-' ? '' : v[6] });
  }
  const by = (a, b) => a.order - b.order || (a.id < b.id ? -1 : 1); tabs.sort(by); lines.sort(by); return { tabs, lines, people };
}

/// A sound file from this PC or phone, as something the script takes. What it knows already goes as it is; anything else is played once, unheard, and recorded.
export async function fromFile(file, most, say) {
  const c = new AudioContext(); try {
    let b; try { b = await c.decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('This file holds no sound this browser can read. Try an mp3, m4a or wav.'); }
    if (b.duration > most + 0.5) throw new Error('That is ' + Math.round(b.duration) + ' seconds. A line can be ' + most + ' at most.');
    if (b.duration < 0.2) throw new Error('That file is almost empty.');
    const type = file.type.split(';')[0], kind = { 'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4' }[type] || type;
    if (['audio/webm', 'audio/mp4', 'audio/ogg'].includes(kind) && file.size < 1400000) return new Blob([file], { type: kind });
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)), to = c.createMediaStreamDestination(), s = c.createBufferSource(), r = new MediaRecorder(to.stream, { mimeType: mime, audioBitsPerSecond: 128000 }), parts = [];
    s.buffer = b; s.connect(to); r.ondataavailable = e => e.data.size && parts.push(e.data); await c.resume(); say('Getting it ready, about ' + Math.ceil(b.duration + 1) + ' seconds...');
    await new Promise((yes, no) => { r.onstop = yes; r.onerror = no; s.onended = () => setTimeout(() => r.stop(), 250); r.start(); setTimeout(() => s.start(), 250); }); return new Blob(parts, { type: r.mimeType });
  } finally { c.close(); }
}

export function makeOwn({ parts, el, mark, picks, takes, isDone, ask, hooks }) {
  const base = new Map(parts.map(p => [p, { lines: p.lines, people: p.people }])), made = new Map(), place = hooks.place; let model = readOwn({}), tabs = [], known = new Map(), now = null;
  const button = (cls, words, f) => { const b = el('button', cls, words); b.type = 'button'; b.addEventListener('click', f); return b; };
  const usedIds = () => new Set([...parts.flatMap(p => p.lines.map(l => l.id)), ...model.lines.map(l => l.id), ...Object.keys(picks()).map(k => k.split(' ')[1]), ...takes().map(t => t.line)]);
  const newId = first => freshId(first, usedIds());
  const point = l => mark('own ' + l.id, ownMark(l));
  async function write(l, words, how) { const slot = l.slot === 'a' ? 'b' : 'a', p = cutNote(words + (how ? '\n' + how : ''), Date.now()); await Promise.all(p.map((v, i) => mark('own ' + l.id + ' ' + slot + (i + 1), v))); l.slot = slot; l.pieces = p.length; await point(l); }
  const markTab = t => mark('tab ' + t.id, (t.off ? 'off ' : 'on ') + +t.order.toFixed(6) + ' ' + t.title);
  const live = tab => model.lines.filter(l => l.tab === tab && !l.off), last = list => list.length ? Math.max(...list.map(v => v.order)) + 1 : 1;

  /// Lays what the store holds over the tabs and lines of the page. A box stays the same as long as its line does, so a recording not yet sent is not lost.
  function sync() {
    model = readOwn(picks()); tabs = model.tabs.filter(t => !t.off).map(t => { let p = made.get(t.id); if (!p) { made.set(t.id, p = { id: t.id, own: true, travels: 'others', lines: [] }); base.set(p, { lines: [] }); } p.title = t.title; return p; });
    for (const p of [...base.keys()]) {
      const b = base.get(p), more = model.people[p.id] || [], mine = live(p.id).map(l => { const says = (p.own || b.people) && [...(b.people || []), ...more].find(w => w.id === l.person)?.title || '', key = JSON.stringify([l.words, l.how, says]), was = known.get(l.id); if (was?.key === key && was.tab === p.id) return Object.assign(was.line, l); const line = { ...l, says }; known.set(l.id, { key, line, tab: p.id }); return line; });
      // Lines of the script that were changed or deleted on the new page are the same here.
      const script = b.lines.map(l => { const c = changed(picks(), l), key = 'script' + JSON.stringify([c.words, c.how]), was = known.get(l.id); if (c === l) return l; if (was?.key === key) return Object.assign(was.line, c); known.set(l.id, { key, line: c }); return c; }).filter(l => !l.off);
      const old = p.lines, box = p.box; p.lines = [...script, ...mine]; if (box) p.box = p.lines.map(l => old.includes(l) ? box[old.indexOf(l)] : hooks.line(p, l));
      if (b.people || p.own && more.some(w => mine.some(l => l.person === w.id))) { p.people = [...(b.people || []).map(w => ({ ...w, lines: [...w.lines] })), ...more.map(w => ({ ...w, lines: [] }))]; for (const l of mine) p.people.find(w => w.id === l.person)?.lines.push(l.id);
        const none = mine.filter(l => !p.people.some(w => w.lines.includes(l.id))).map(l => l.id); if (none.length) p.people.push({ id: '', title: 'Nobody named', lines: none }); p.people = p.people.filter(w => w.lines.length); } else delete p.people;
    }
    hooks.cast([...parts, ...tabs], newTab);
  }
  const home = () => [...parts, ...tabs].find(p => p.id === now?.id);
  const redraw = () => { sync(); if (home()) hooks.draw(); else hooks.show(parts[0]); };

  // One form at a time, above the lines.
  function form(title, fields, buttons) { const f = el('div', 'box'), msg = el('p', 'msg'), row = el('div', 'row'); f.id = 'ownform'; msg.setAttribute('role', 'status'); row.append(...buttons, button('', 'Cancel', () => bar())); f.append(el('h2', '', title), ...fields, row, msg); place.replaceChildren(f); f.querySelector('input,textarea')?.focus(); f.scrollIntoView({ block: 'nearest' });
    return { say: t => { msg.textContent = t; }, async busy(work) { const all = [...f.querySelectorAll('button,input,textarea')]; all.forEach(b => { b.disabled = true; }); msg.textContent = 'Saving...'; try { await work(); return true; } catch (e) { console.warn(e.message); all.forEach(b => { b.disabled = false; }); msg.textContent = 'Could not save that. Check your internet and try again.'; return false; } }, row }; }
  function field(label, value, most, big, hint) { const l = el('label', 'field', label), i = el(big ? 'textarea' : 'input'); if (big) i.rows = 3; else i.type = 'text'; i.maxLength = most; i.value = value || ''; i.placeholder = hint || ''; l.append(i); return [l, i]; }

  function newTab() {
    const [l, name] = field('Name of the tab', '', NAME, false, 'For example: Campfire'), gone = model.tabs.filter(t => t.off), back = gone.map(t => button('', 'Bring back ' + t.title, () => f.busy(async () => { await markTab({ ...t, off: false }); sync(); hooks.show(made.get(t.id)); })));
    const save = button('send', 'Make the tab', async () => { const title = flat(name.value, NAME); if (!title) { f.say('Give it a name first.'); name.focus(); return; } if ([...parts, ...tabs].some(p => p.title.toLowerCase() === title.toLowerCase())) { f.say('There is a tab with that name already.'); return; } const t = { id: newId('y'), title, order: last(model.tabs) }; if (await f.busy(() => markTab(t))) { sync(); hooks.show(made.get(t.id)); newLine(); } });
    const f = form('New tab', [l, ...back], [save]); name.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
  }
  const persons = p => { const b = base.get(p); return p.own || b.people ? [...(b.people || []), ...(model.people[p.id] || [])] : null; };
  function lineForm(l) {
    const p = home(), who = persons(p), [w, words] = field('What is said', l?.words, WORDS, true, 'Put it in (brackets) if it is something to do, not to say'), [h, how] = field('How to act it (you can leave this empty)', l?.how, HOW), [s, says] = field('Who says it (you can leave this empty)', who?.find(q => q.id === l?.person)?.title, NAME, false, 'For example: The old one'), chips = el('div', 'row');
    if (who) for (const q of who) chips.append(button('take', q.title, () => { says.value = q.title; }));
    const go = async keep => {
      const text = flat(words.value, WORDS), act = flat(how.value, HOW), name = who ? flat(says.value, NAME) : ''; if (!text) { f.say('Write the words first.'); words.focus(); return; }
      if (l && !keep && text !== l.words && takes().some(t => t.line === l.id)) { f.say('This line has recordings, and they say the old words.'); f.row.replaceChildren(button('send', 'Keep them with it', () => go('keep')), button('', 'Start without them', () => go('new')), button('', 'Cancel', () => bar())); return; }
      let id = null; const ok = await f.busy(async () => {
        let person = name ? who.find(q => q.title.toLowerCase() === name.toLowerCase())?.id : ''; if (name && !person) { person = newId('w'); await mark('who ' + p.id + ' ' + person, name); }
        const one = l && keep !== 'new' ? { ...model.lines.find(q => q.id === l.id), person } : { id: newId('x'), slot: 'b', tab: p.id, person, order: l ? l.order : last(live(p.id)) }; id = one.id;
        if (l && one.id === l.id && text === l.words && act === l.how) await point(one); else await write(one, text, act); if (l && one.id !== l.id) await point({ ...model.lines.find(q => q.id === l.id), off: true });
      }); if (!ok) return; bar(); redraw(); const box = home().box?.[home().lines.findIndex(q => q.id === id)]; box?.scrollIntoView({ block: 'center' });
    };
    const f = form(l ? 'Change this line' : 'New line in ' + p.title, who ? [w, h, s, chips] : [w, h], [button('send', l ? 'Save' : 'Add the line', () => go())]);
  }
  const newLine = () => lineForm(null);
  function changeTab() {
    const p = home(), t = model.tabs.find(q => q.id === p.id), [n, name] = field('Name of the tab', t.title, NAME), men = (model.people[p.id] || []).map(q => [q, ...field('Name of a speaker', q.title, NAME)]);
    const step = way => async () => { const on = model.tabs.filter(q => !q.off), i = on.indexOf(t), a = on[i + way], b = on[i + 2 * way]; if (!a) { f.say(way < 0 ? 'It is the first of yours.' : 'It is the last one.'); return; } if (await f.busy(() => markTab({ ...t, order: b ? (a.order + b.order) / 2 : a.order + way }))) { sync(); hooks.show(p); } };
    const f = form('Change this tab', [n, ...men.map(m => m[1])], [button('send', 'Save', async () => { const title = flat(name.value, NAME); if (!title) { f.say('Give it a name first.'); return; } if (await f.busy(async () => { if (title !== t.title) await markTab({ ...t, title }); for (const [q, , i] of men) { const v = flat(i.value, NAME); if (v && v !== q.title) await mark('who ' + p.id + ' ' + q.id, v); } })) { sync(); hooks.show(p); } }),
      button('', 'Move left', step(-1)), button('', 'Move right', step(1)), button('', 'Delete the tab', () => ask(place.firstChild, 'Delete this tab? It goes off this page. Its lines and recordings stay kept.', async () => { await markTab({ ...t, off: true }); sync(); hooks.show(parts[0]); }))]);
  }
  function bar() { const r = el('div', 'row'); r.append(button('send', '+ New line', newLine)); if (now?.own) r.append(button('', 'Change this tab', changeTab)); place.replaceChildren(r); place.hidden = false; }

  /// Under each own line: change it, move it, remove it.
  function tools(box, l) {
    box.querySelector('.tools')?.remove(); if (!l.own || isDone(l)) return; const r = el('div', 'row'), wrap = el('div', 'tools'), msg = el('p', 'msg'); msg.setAttribute('role', 'status'); wrap.append(r, msg);
    const put = async one => { r.querySelectorAll('button').forEach(b => { b.disabled = true; }); try { await point(one); redraw(); } catch { r.querySelectorAll('button').forEach(b => { b.disabled = false; }); msg.textContent = 'Could not save that. Try again.'; } };
    const all = live(now.id).filter(q => !isDone(q) || q.id === l.id), i = all.findIndex(q => q.id === l.id), me = all[i], move = way => { const a = all[i + way], b = all[i + 2 * way]; put({ ...me, order: b ? (a.order + b.order) / 2 : a.order + way }); }, up = button('', 'Up', () => move(-1)), down = button('', 'Down', () => move(1)); up.disabled = i < 1; down.disabled = i >= all.length - 1; up.setAttribute('aria-label', 'Move this line up'); down.setAttribute('aria-label', 'Move this line down');
    r.append(button('', 'Change', () => lineForm(l)), up, down, button('', 'Delete', () => ask(wrap, 'Delete this line? It goes off this page. Its recordings stay kept.', async () => { await point({ ...me, off: true }); redraw(); }))); box.append(wrap);
  }
  /// At the bottom: lines that were removed here, with the way back.
  function removed() {
    document.getElementById('removed')?.remove(); const off = model.lines.filter(l => l.off && l.tab === now.id); if (!off.length) return; const d = el('details', 'box'); d.id = 'removed'; d.append(el('summary', '', 'Deleted lines (' + off.length + ')'), el('p', 'dim', 'Their recordings are kept.'));
    for (const l of off) { const r = el('div', 'gone'), b = button('', 'Bring it back', async () => { b.disabled = true; try { await point({ ...l, off: false }); redraw(); } catch { b.disabled = false; b.textContent = 'Try again'; } }); r.append(el('p', '', l.words), b); d.append(r); } hooks.lines.append(d);
  }
  return { sync, tools, removed, show(p) { now = p; bar(); }, get model() { return model; }, get tabs() { return tabs; } };
}

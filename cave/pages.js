const WORDS = 200, plain = v => String(v ?? '').slice(0, WORDS), HIGH = 1.15, FIRST = 0, CLOSED = 19; // room 19 stays out of it
export function choose(list, rooms, many, { solid, before = [], dice = Math.random }) {
  const start = list.start, all = rooms.map((r, i) => ({ r, n: list.ids[i], d: Math.hypot(r[0] - start[0], r[2] - start[2]) })).filter(q => q.n !== CLOSED && q.r !== rooms[FIRST]).sort((a, b) => a.d - b.d), out = [];
  for (let k = 0; k < many; k++) { const band = all.slice(Math.floor(k * all.length / many), Math.floor((k + 1) * all.length / many)), good = band.filter(q => !before.includes(q.n)), from = good.length ? good : band; const q = from[Math.floor(dice() * from.length)]; out.push(q); }
  return out.map(q => ({ n: q.n, at: spot(q.r, solid, dice) }));
}
function spot(r, solid, dice) {
  for (let i = 0; i < 60; i++) { const a = dice() * 6.283, f = 0.35 + 0.4 * dice(), x = r[0] + Math.sin(a) * r[3] * f, z = r[2] + Math.cos(a) * r[3] * f; let floor = null; for (let h = 1.4; h > -2.5; h -= 0.1) if (solid(x, r[1] + h, z)) { floor = r[1] + h; break; } if (floor === null || floor > r[1] + 1.2) continue;
    let free = true; for (const h of [0.5, 1.1, 1.7]) for (const [u, v] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (solid(x + u, floor + h, z + v)) free = false; if (free) return [x, floor, z]; }
  return [r[0], r[1], r[2]];
}
export function makePages(data, { list, rooms, solid, keep, slot = '', dice = Math.random }) {
  const all = data.pages.map((p, i) => ({ i, id: plain(p.id), name: plain(p.name), hero: plain(p.hero), line: plain(p.line), first: plain(p.first), later: (p.later || []).map(plain), signed: (p.signed || []).map(plain), picture: /^p\d\.png$/.test(p.picture) ? p.picture : '', unfinished: plain(p.unfinished), credit: p.id !== 'class.shadow' /* a dagger, not him */, at: null, taken: false, fade: 1 }));
  const known = new Set(keep(slot + 'pages').split(' ').filter(v => v)), r = rooms[FIRST];
  const [a, ...rest] = all; let z = r[2] + r[3] * 0.62; for (; z > r[2]; z -= 0.3) if (!solid(r[0] - 1.6, r[1] + 1.1, z + 0.6) && !solid(r[0] - 1.6, r[1] + 1.1, z)) break; a.at = [r[0] - 1.6, r[1], z];
  const places = choose(list, rooms, rest.length, { solid, before: keep(slot + 'places').split(' ').map(Number), dice }), order = [...rest].sort(() => dice() - 0.5); places.forEach((p, i) => { order[i].at = p.at; }); keep(slot + 'places', places.map(p => p.n).join(' '));
  return {
    all, get found() { return all.filter(p => p.taken).length; }, known: () => all.filter(p => known.has(p.id)),
    take(p) { p.taken = true; known.add(p.id); keep(slot + 'pages', [...known].join(' ')); },
    tick(dt) { for (const p of all) if (p.taken && p.fade > 0) p.fade = Math.max(0, p.fade - dt * 0.7); },
    mid: (p, t = 0) => [p.at[0], (p.y ?? p.at[1]) + HIGH + 0.05 * Math.sin(t * 0.8 + p.i * 2), p.at[2]] };
}
export function makeLeaf(box, { source, onShut = () => {} }) {
  const $ = q => box.querySelector(q), put = (q, t) => { const e = $(q); e.textContent = t; e.hidden = !t; }; let pages = [], at = 0;
  const show = () => { const p = pages[at]; put('.hero', p.hero); put('.class', p.name); put('.line', p.line); put('.first', p.first); put('.later', p.later.join(', ')); $('.laterhead').hidden = !p.later.length; put('.unfinished', p.unfinished); put('.signed', p.signed.join('   ')); const i = $('img'); i.hidden = !p.picture; if (p.picture) { i.src = source + p.picture; i.alt = p.unfinished ? 'An unfinished drawing' : 'A drawing of ' + p.hero; } box.scrollTop = 0; $('.paper').scrollTop = 0; $('.thanks').hidden = !p.credit; for (const b of box.querySelectorAll('.turn')) b.hidden = pages.length < 2; };
  $('.before').onclick = () => { at = (at + pages.length - 1) % pages.length; show(); }; $('.next').onclick = () => { at = (at + 1) % pages.length; show(); };
  const shut = () => { if (box.hidden) return; box.hidden = true; onShut(); }; $('.shut').onclick = shut; box.onclick = e => { if (e.target === box) shut(); };
  return { open(list, i = 0) { pages = list; at = i; show(); box.hidden = false; $('.shut').focus({ preventScroll: true }); }, shut, turn(d) { (d < 0 ? $('.before') : $('.next')).click(); } };
}

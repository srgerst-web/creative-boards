// The owner's login. The board's link is locked with a password right here in the browser, and only the locked form stands in the login link.
// The password and the unlocked link are never sent for this, never written down and never logged. Only "Stay logged in" keeps the unlocked link, on that one device.
// PBKDF2 with SHA-256 makes every guess slow; AES-GCM notices a wrong password. A link keeps its own password: a new password means a new link.
const HEAD = 'login-', TURNS = 600000, LEAST = 12, KEPT = 'login';
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const text = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tidy = p => p.normalize('NFC').trim();
async function keyFor(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(tidy(password)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: TURNS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/// Salt (16), iv (12), then the locked code.
export async function lock(code, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt), new TextEncoder().encode(code)));
  return HEAD + text(new Uint8Array([...salt, ...iv, ...shut]));
}
/// The code, or null for a wrong password.
export async function unlock(link, password) {
  const b = bytes(link.slice(HEAD.length)), key = await keyFor(password, b.slice(0, 16));
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, key, b.slice(28))); } catch { return null; }
}
const whole = link => { try { return bytes(link.slice(HEAD.length)).length > 50; } catch { return false; } };
export const forget = () => { try { localStorage.removeItem(KEPT); } catch {} };
const kept = link => { try { const k = JSON.parse(localStorage.getItem(KEPT)); return k?.link === link ? k.code : null; } catch { return null; } };
// Logging out in one tab logs out the others as well.
addEventListener('storage', e => { if (e.key === KEPT && !e.newValue && location.hash.startsWith('#' + HEAD)) location.reload(); });

function field(el, name, label, use) {
  const l = el('label', 'field', label), i = el('input'); i.type = 'password'; i.name = i.id = name; i.autocomplete = use; i.autocapitalize = 'off'; i.spellcheck = false; i.required = true; l.append(i); return [l, i];
}
// A password manager files a password under a name, so there is one, out of sight.
function named(el) { const u = el('input', 'unseen'); u.type = 'text'; u.name = 'username'; u.autocomplete = 'username'; u.value = 'Dark Age sound board'; u.readOnly = true; u.tabIndex = -1; u.setAttribute('aria-hidden', 'true'); return u; }
function tick(el, words) { const l = el('label', 'tick'), i = el('input'); i.type = 'checkbox'; l.append(i, ' ' + words); return [l, i]; }
const say = (el, words = '') => { const m = el('p', 'msg', words); m.setAttribute('role', 'status'); return m; };

/// Shows the password box and nothing else, until the right one is typed. Gives back the board's code.
export function enter(link, { el, state }) {
  const have = kept(link); if (have) return Promise.resolve(have);
  if (!whole(link)) { state.textContent = 'This login link is not complete. Copy the whole link and try again.'; return new Promise(() => {}); }
  const form = el('form', 'box'), [l, pass] = field(el, 'password', 'Password', 'current-password'), [showing, show] = tick(el, 'Show the password'), [staying, stay] = tick(el, 'Stay logged in on this phone'), go = el('button', 'send', 'Log in'), row = el('div', 'row'), msg = say(el);
  form.method = 'post'; form.id = 'login'; row.append(go); form.append(named(el), l, showing, staying, row, msg); state.hidden = true; state.after(form); pass.focus();
  show.onchange = () => { pass.type = show.checked ? 'text' : 'password'; };
  return new Promise(yes => { form.onsubmit = async e => {
    e.preventDefault(); if (go.disabled) return; go.disabled = true; msg.textContent = 'One moment...';
    const code = await unlock(link, pass.value).catch(() => null); go.disabled = false;
    if (!code) { msg.textContent = 'That is not it. Try again.'; pass.select(); return; }
    if (stay.checked) try { localStorage.setItem(KEPT, JSON.stringify({ link, code })); } catch {}
    pass.value = ''; form.remove(); state.hidden = false; yes(code);
  }; });
}

/// On the owner's board: "My login link", and "Log out" for somebody who came in with a password.
export function offer(place, { el, code, inside }) {
  const row = el('div', 'row'), open = el('button', 'link', 'My login link'), box = el('div'); row.append(open); open.setAttribute('aria-expanded', 'false');
  if (inside) { const out = el('button', 'link', 'Log out'); out.onclick = () => { forget(); location.reload(); }; row.append(out); }
  const close = () => { box.replaceChildren(); open.setAttribute('aria-expanded', 'false'); };
  open.onclick = () => {
    if (box.firstChild) { close(); return; } open.setAttribute('aria-expanded', 'true');
    const form = el('form', 'box'), [l1, one] = field(el, 'new-password', 'Your own password', 'new-password'), [l2, two] = field(el, 'again', 'Once more', 'new-password'), [showing, show] = tick(el, 'Show the password'), go = el('button', 'send', 'Make the link'), row = el('div', 'row'), msg = say(el, 'At least ' + LEAST + ' characters. A few words in a row are fine.');
    form.method = 'post'; show.onchange = () => { one.type = two.type = show.checked ? 'text' : 'password'; }; row.append(go);
    form.append(el('p', '', 'A link to this whole board that asks for a password first. Nobody can look the password up for you, so keep it well.'), named(el), l1, l2, showing, row, msg); box.replaceChildren(form); one.focus();
    form.onsubmit = async e => {
      e.preventDefault(); if (go.disabled) return;
      if ([...tidy(one.value)].length < LEAST) { msg.textContent = 'Too short. At least ' + LEAST + ' characters. A few words in a row are fine.'; one.focus(); return; }
      if (tidy(one.value) !== tidy(two.value)) { msg.textContent = 'The two are not the same. Type them again.'; two.select(); return; }
      go.disabled = true; msg.textContent = 'One moment...';
      let link; try { link = location.origin + location.pathname.replace('old.html', '') + '#' + await lock(code, one.value); } catch { go.disabled = false; msg.textContent = 'That did not work in this browser. Nothing was made.'; return; }
      one.value = two.value = ''; const done = el('div', 'box'), copy = el('button', 'send', 'Copy my login link'), r = el('div', 'row'), m = say(el), shut = el('button', '', 'Close'); r.append(copy, shut); shut.onclick = close;
      copy.onclick = async () => { try { await navigator.clipboard.writeText(link); m.textContent = 'Copied. Paste it into a message to yourself.'; } catch { m.textContent = 'Copy this link: ' + link; } };
      done.append(el('p', '', 'Your login link is ready.'), r, m, el('p', 'dim', 'Keep your old link secret: it still opens this board without a password. A login link you made earlier keeps its earlier password.')); box.replaceChildren(done); copy.focus();
    };
  };
  place.replaceChildren(row, box); place.hidden = false;
}

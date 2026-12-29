import { cleanWords, WORDS } from './pins.js?v=12282225';
const CAVE = 'cave.first-26', keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k) || ''; localStorage.setItem(k, v); } catch { return ''; } };
export const boardId = id => 'i9a3e000' + id.replace(/\D/g, '');
export function readNote(text) {
  let n; try { n = JSON.parse(text); } catch { return null; } const at = n?.at, words = cleanWords(typeof n?.words === 'string' ? n.words : '');
  if (n?.place !== CAVE || n.state === 'done' || !words || !/^\d{8}-\d{6}-\d{3}$/.test(n.id) || !Array.isArray(at) || at.length !== 3 || !at.every(v => Number.isFinite(v) && Math.abs(v) < 1000)) return null;
  return { id: boardId(n.id), words, at, made: String(n.made || '').slice(0, 16), long: String(n.words).trim().length > WORDS };
}
export async function pickFolder() {
  if (window.showDirectoryPicker) {
    let top; try { top = await showDirectoryPicker({ id: 'dark-age-marks', mode: 'read' }); } catch (e) { if (e.name === 'AbortError') return null; throw e; }
    const out = []; let seen = 0; const walk = async (dir, deep) => { for await (const [name, h] of dir.entries()) { if (++seen > 5000) return; if (h.kind === 'directory') { if (deep < 2) await walk(h, deep + 1); } else if (/\.json$/i.test(name)) { const f = await h.getFile(); if (f.size < 20000) out.push(await f.text()); } } }; await walk(top, 0); return out;
  }
  const f = document.createElement('input'); f.type = 'file'; f.webkitdirectory = true;
  return new Promise(done => { f.onchange = async () => done(await Promise.all([...f.files].filter(x => /\.json$/i.test(x.name) && x.size < 20000).map(x => x.text()))); f.oncancel = () => done(null); f.click(); });
}
export const brought = () => new Set(keep('cave-notes-in').split(' ').filter(v => v)), remember = ids => keep('cave-notes-in', [...new Set([...brought(), ...ids])].join(' '));
export const seen = ids => { const was = brought(), more = ids.filter(i => i.startsWith('i9a3e000') && !was.has(i)); if (more.length) remember(more); };
export function sortNotes(texts, onBoard, wordsOnPage) {
  const all = new Map(), was = brought(); let there = 0; for (const t of texts) { const n = readNote(t); if (n) all.set(n.id, n); } const fresh = [], deleted = [];
  for (const n of [...all.values()].sort((a, b) => a.id < b.id ? -1 : 1)) if (onBoard.has(n.id) || wordsOnPage.has(n.words)) there++; else (was.has(n.id) ? deleted : fresh).push(n); return { fresh, deleted, there, any: all.size > 0 };
}
export const myName = v => v === undefined ? keep('cave-notes-name') || 'The creative director' : keep('cave-notes-name', v);

/* What the surroundings offer. Octavo runs as a plain web page or inside Claude; inside, saving files, the private account
 * store and the file store come from window.claude. Everything here degrades to "not available" without complaint. */
import { signal } from '../../vendor/signals.js';

export const hosted = () => !!(globalThis.claude && typeof globalThis.claude.use === 'function');
const asked = new Map();
/** The named facility, or null. Never waits longer than `ms`. */
export function facility(name, ms = 8000) {
  if (!hosted()) return Promise.resolve(null);
  if (!asked.has(name)) asked.set(name, Promise.resolve().then(() => claude.use(name)).catch(e => { console.warn(name, 'is not available', e); return null; }));
  return Promise.race([asked.get(name), new Promise(r => setTimeout(() => r(null), ms))]);
}

const WHY = { rate_limited: 'Another file is still waiting to be saved. Try again in a moment.', host_unavailable: 'This app cannot save files. Open Octavo in a browser or on a computer to do it.', too_large: 'This file is too large to be saved from here. A backup without the documents is much smaller.', extension_not_enabled: 'Files of this kind cannot be saved here.', rejected_extension: 'Files of this kind cannot be saved here.' };
const TYPES = { md: 'text/markdown', json: 'application/json', zip: 'application/zip', txt: 'text/plain', html: 'text/html' };
/** Offers a file to the reader for keeping. data: string or Uint8Array or Blob. Resolves to 'saved', 'cancelled' or throws. */
export async function saveFile(filename, data) {
  const type = TYPES[filename.split('.').pop()] || 'application/octet-stream', blob = data instanceof Blob ? data : new Blob([data], { type });
  if (hosted()) {
    const d = await facility('downloads'); if (!d) throw new Error('Saving files is not available here.');
    try { await d.save({ filename, data: blob }); return 'saved'; } catch (e) { if (e && e.code === 'declined') return 'cancelled'; throw new Error(WHY[e && e.code] || 'Saving files is not available here.'); }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return 'saved';
}
export async function copyText(text) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('dialog[open]') || document.body).append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* refused */ } t.remove(); return ok; } }
export const safeName = (s, ext) => ((s || 'Octavo').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Octavo') + '.' + ext;

/* ---------- keeping the screen on ---------- */
/** Whether this page may keep the screen on. null: only trying will tell. */
export const mayStayAwake = signal((() => { if (!navigator.wakeLock) return false; const p = document.featurePolicy; try { return p && p.allowsFeature && !p.allowsFeature('screen-wake-lock') ? false : null; } catch { return null; } })());
/** Resolves to the lock, or to null where it is refused; from then on nobody asks again. */
export async function stayAwake() { if (mayStayAwake.peek() === false) return null; try { const l = await navigator.wakeLock.request('screen'); mayStayAwake.value = true; return l; } catch { if (!document.hidden) mayStayAwake.value = false; return null; } }

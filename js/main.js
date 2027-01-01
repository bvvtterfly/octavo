/* Starts the application, and keeps a way in when it cannot start: after two failed starts in a row, or when a part of
 * the program does not load, a plain page offers the standard appearance and a backup instead. */
const KEY = 'octavo.boot', root = document.getElementById('app'), get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* blocked */ } };
let fine = false;

function recover(error) {
  put(KEY, null); if (error) console.error(error);
  const el = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text }, more), box = el('div', '', { className: 'recovery' }), row = el('div', '', { className: 'recovery-row' }), say = el('p', '', { className: 'recovery-say' });
  const btn = (text, run) => { const b = el('button', text, { type: 'button' }); b.onclick = async () => { b.disabled = true; try { await run(); } catch (e) { say.textContent = e.message || String(e); } b.disabled = false; }; row.append(b); };
  box.append(el('h1', 'Octavo could not open properly'), el('p', 'Your documents and notes are stored separately and have not been touched. Usually one of these helps.'), row, say); if (error) box.append(el('p', String(error.message || error), { className: 'recovery-why' }));
  btn('Try again', () => location.reload());
  btn('Open with the standard appearance', async () => { put('octavo.look', null); const { db, openStorage } = await import('./store/db.js'); await openStorage(); await db.del('kv', 'ui', 'type', 'layout', 'page', 'night'); location.hash = ''; location.reload(); });
  btn('Save a backup', async () => { const { openStorage } = await import('./store/db.js'); await openStorage(); const { saveBackup } = await import('./store/backup.js'); say.textContent = 'Gathering everything …'; await saveBackup({ progress: p => { say.textContent = `Gathering everything … ${Math.round(p * 100)} %`; } }); say.textContent = 'The backup was handed over for saving.'; });
  root.replaceChildren(box);
}

/* On an iPhone an installed page is told that the screen is shorter than it is, by the height of the status bar, and a bare
 * strip stays at the foot. --room is the true height; --below is what is missing at this moment. */
if (navigator.standalone === true && window.top === window) {
  const css = document.documentElement.style; let side = null;
  const measure = () => {
    const wide = matchMedia('(orientation: landscape)').matches, [a, b] = [screen.width, screen.height].sort((x, y) => x - y), w = wide ? b : a, h = wide ? a : b, gap = h - innerHeight;
    if (side !== wide) { side = wide; css.removeProperty('--room'); } css.setProperty('--below', '0px');
    if (Math.abs(innerWidth - w) > 1 || gap < 1 || gap > 70) return;
    css.setProperty('--below', gap + 'px'); css.setProperty('--room', h + 'px');
  };
  measure(); addEventListener('resize', measure); addEventListener('pageshow', measure); addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) scrollTo(0, 0); }, 60));
}

const tries = +(get(KEY) || 0);
if (tries >= 2) recover(null);
else {
  put(KEY, String(tries + 1));
  import('./ui/app.js').then(async ({ boot }) => { await boot(root); fine = true; setTimeout(() => put(KEY, null), 2500); }).catch(recover);
  addEventListener('pagehide', () => { if (fine) put(KEY, null); });
}
if (document.querySelector('link[rel=manifest]') && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(e => console.warn('No offline copy', e));

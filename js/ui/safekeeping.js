/* Backups, seen from the interface: saving one, looking into one, and adding it to the library. */
import { html, signal, plural, size, useState } from './h.js';
import { Icon } from './icons.js';
import { Btn, Sheet, toast, ask } from './parts.js';
import { saveBackup, restoreBackup, openBackup } from '../store/backup.js';
import { loadLibrary } from '../store/library.js';
import { loadMarks } from '../store/marks.js';
import { loadSessions } from '../store/sessions.js';
import { loadPrefs, flushPrefs } from '../store/prefs.js';
import { wearFaces } from './faces.js';

/** What is being gathered or put back at the moment: { doing, p } */
export const work = signal(null);
const during = async (doing, f) => { if (work.peek()) return null; work.value = { doing, p: 0 }; try { return await f(p => { work.value = { doing, p }; }); } catch (e) { console.error(e); toast(e.message, { kind: 'bad', ms: 9000 }); return null; } finally { work.value = null; } };
export const keep = files => during('save', async progress => { flushPrefs(); await new Promise(r => setTimeout(r, 60)); const b = await saveBackup({ files, progress }); if (b) toast(b.missing.length ? `Backup saved. The files of ${plural(b.missing.length, 'document')} are not on this device and are not in it.` : `Backup saved, ${size(b.blob.size)}`, { ms: 8000 }); return b; });

const offer = signal(null);
export const offerRestore = b => { offer.value = b; };
/** Asks for a backup file. Must be called from a press of the reader. */
export function chooseBackup() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.zip,application/zip'; i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const b = await openBackup(f); if (b) offerRestore(b); else ask({ title: 'This is not a backup', text: `“${f.name}” was not made by Octavo. Documents are added with the plus sign.`, cancel: false }); } catch (e) { toast(e.message, { kind: 'bad', ms: 8000 }); } }; i.click(); }
async function putBack(b) {
  const r = await during('restore', progress => restoreBackup(b, { progress })); if (!r) return; await loadPrefs(); await Promise.all([loadLibrary(), loadMarks(), loadSessions()]); await wearFaces();
  toast([r.added && `${plural(r.added, 'document')} added`, r.back && `${plural(r.back, 'document')} brought back`, r.notes && `${plural(r.notes, 'note')} added`].filter(Boolean).join(', ') || 'Everything in this backup was here already', { ms: 9000 });
}
/** Stands in the house at all times and speaks when there is something to ask or to wait for. */
export function Safekeeping() {
  const b = offer.value, w = work.value, off = () => { offer.value = null; };
  return html`${b && html`<${Sheet} title="Add this backup?" onClose=${off} foot=${close => html`<${Btn} onClick=${close}>Cancel<//><${Btn} kind="primary" onClick=${() => { close(); putBack(b); }}>Add to my library<//>`}><div class="stack"><p>${`It was made on ${b.made.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} and holds ${plural(b.docs, 'document')} and ${plural(b.notes, 'note, highlight or bookmark', 'notes, highlights and bookmarks')}, with your collections, presets and settings.`}</p>${!b.files && b.docs > 0 && html`<p class="hint">The files themselves are not in it. Documents that are missing here will ask for their file when you open them.</p>`}<p>Nothing that is here now will be lost. What is missing is added, what you removed since then comes back, and where both know a thing, the newer version stays.</p></div><//>`}
    ${w && html`<div class="jobs"><div class="job"><div class="folding" data-n=${w.p < .33 ? 1 : w.p < .7 ? 2 : 3} aria-hidden="true"><i></i></div><div class="job-text" role="status"><strong>${w.doing === 'save' ? 'Gathering your library' : 'Putting everything back'}</strong><div class="bar-line"><i style=${`transform:scaleX(${Math.max(.02, w.p)})`}></i></div></div></div></div>`}`;
}

/* Preferences: habits, the reader's own fonts, and above all where everything is kept. */
import { html, cx, useState, useEffect, useRef, plural, when, size, span } from './h.js';
import { Icon, Emblem } from './icons.js';
import { Btn, IconBtn, Switch, Menu, ask, toast } from './parts.js';
import { ui, go, faces, type } from './state.js';
import { FACES } from '../data/fonts.js';
import { faceOf, stack } from '../reader/look.js';
import { Inks } from './marks.js';
import { Keys } from './reader.js';
import { Title } from './home.js';
import { GOALS } from './log.js';
import { addFaces, addDeviceFace, dropFace, onDevice, USUAL, FONT_FILES } from './faces.js';
import { keep, chooseBackup, work } from './safekeeping.js';
import { lastBackup } from '../store/backup.js';
import { db, usage, askToPersist } from '../store/db.js';
import { shelfDocs, removed, KEEP_DAYS } from '../store/library.js';
import { live } from '../store/marks.js';
import { account, waiting, carrying, unkept, inAccount, mirror, usage as roomInAccount } from '../store/sync.js';
import { hosted, facility, mayStayAwake, stayAwake } from '../store/host.js';

const Card = ({ title, note, children, cls }) => html`<section class=${cx('board leafy pref', cls)}>${title && html`<header><h2>${title}</h2>${note && html`<p>${note}</p>`}</header>`}${children}</section>`;
export function Preferences() {
  const u = ui.value, lit = mayStayAwake.value, [keys, setKeys] = useState(false);
  useEffect(() => { if (lit === null) stayAwake().then(l => l && l.release()); }, []);          // the switch promises only what is possible here
  return html`<div class="place prefs"><header class="page-head"><div class="head-row"><h1>Preferences</h1></div><p class="lead">How pages look is decided under <button type="button" class="link" onClick=${() => go('appearance')}>Appearance</button>, or while reading, behind the letters <b>Aa</b>.</p></header>
    <div class="pref-grid"><div class="pref-col">
      <${Card} title="While reading">
        <${Switch} label="Keep the screen on" note=${lit !== false ? 'It may go dark again after eight minutes without a sign of you.' : hosted() ? 'Inside Claude a page may not do this. The display setting of your device decides.' : 'This browser does not allow it.'} on=${lit !== false && u.awake} disabled=${lit === false} onChange=${v => ui.set({ awake: v })} />
        ${(!u.keys || matchMedia('(any-hover: hover)').matches) && html`<${Switch} label="Keys for everything" note=${html`Arrows turn pages, B sets a bookmark, and so on. <button type="button" class="link" onClick=${e => { e.preventDefault(); setKeys(true); }}>Show the keys</button>`} on=${u.keys} onChange=${v => ui.set({ keys: v })} />`}
        <div class="pref-line"><span>A new highlight is</span><${Inks} value=${u.ink} onPick=${c => ui.set({ ink: c })} /></div>
        <label class="pick"><span>Goal for a day</span><select value=${String(u.goal || 0)} onChange=${e => ui.set({ goal: +e.target.value })}>${GOALS.map(g => html`<option value=${String(g)}>${g ? `${g} minutes` : 'None'}</option>`)}</select></label>
        ${Object.keys(u.hints || {}).length > 0 && html`<div class="row"><${Btn} icon="undo" onClick=${() => { ui.set({ hints: {} }); toast('The first explanations will appear again'); }}>Show the first explanations again<//></div>`}
      <//>
      <${MyFonts} />
    </div><div class="pref-col"><${Keeping} /><${About} /></div></div>${keys && html`<${Keys} onClose=${() => setKeys(false)} />`}</div>`;
}

/* ---------- fonts ---------- */
function MyFonts() {
  const l = faces.list.value, file = useRef(), [found] = useState(() => USUAL.filter(onDevice)), free = found.filter(n => !l.some(f => f.device === n)), [busy, setBusy] = useState(false);
  const take = async fs => { if (!fs.length) return; setBusy(true); const r = await addFaces([...fs]).catch(e => ({ added: [], failed: [e.message] })); setBusy(false); if (r.failed.length) toast(r.failed.join(' '), { kind: 'bad', ms: 9000 }); if (r.added.length) { const f = r.added[0]; toast(r.added.length === 1 ? `“${f.name}” is ready` : `${r.added.length} fonts are ready`, r.added.length > 1 || f.kind === 'arabic' ? {} : { action: 'Read with it', run: () => type.set({ face: f.id, weight: Math.max(f.w[0], Math.min(f.w[1], 400)) }) }); } };
  const named = async () => { const n = await ask({ title: 'A font of this device', text: 'Write its name exactly as your other programs show it.', field: 'Name', yes: 'Use it' }); if (!n || !n.trim()) return; if (!onDevice(n.trim())) { toast(`No font called “${n.trim()}” was found on this device.`, { kind: 'bad' }); return; } await addDeviceFace(n.trim()); };
  const drop = f => dropFace(f).then(back => { const was = type.peek(); if (was.face === f.id) type.set({ face: 'garamond' }); toast(`“${f.name}” removed`, { undo: async () => { await back(); if (was.face === f.id) type.set({ face: f.id }); } }); });
  return html`<${Card} title="My fonts" note="They stand beside the house’s own under Type, in the group Mine.">
    ${l.length > 0 && html`<ul class="my-fonts">${l.map(f => { const x = faceOf(f.id), styles = f.device ? ['On this device'] : [f.files.length === 1 && !f.files[0].range ? '' : f.files.some(y => y.range) ? 'every weight' : plural(f.files.length, 'style'), f.italic && 'with italics'].filter(Boolean); return html`<li key=${f.id}><div><b style=${`font-family:${stack(x)}`} dir="auto">${f.kind === 'arabic' ? 'خواندن دیدار است' : 'A page well set reads itself'}</b><small>${[f.name, ...styles].join(', ')}</small></div><${IconBtn} icon="trash" size="19" label=${`Remove ${f.name}`} onClick=${() => drop(f)} /></li>`; })}</ul>`}
    <input type="file" accept=${FONT_FILES} multiple hidden ref=${file} onChange=${e => { const fs = [...e.target.files]; e.target.value = ''; take(fs); }} />
    <div class="row"><${Btn} icon="plus" busy=${busy} onClick=${() => file.current.click()}>Add font files …<//></div><p class="hint">TTF, OTF, WOFF or WOFF2. Choose the italic and the bold together with the regular, and they become one face.</p>
    ${free.length > 0 && html`<div class="choice-label">Installed on this device</div>`}<div class="chips">${free.slice(0, 9).map(n => html`<button type="button" class="chip" style=${`font-family:"${n}"`} onClick=${() => addDeviceFace(n)}><${Icon} name="plus" size="15" />${n}</button>`)}<button type="button" class="chip" onClick=${named}>Another by name …</button></div><//>`;
}

/* ---------- keeping ---------- */
const STATE = {
  opening: ['cloud', 'Opening your account', 'Your library here is ready in the meantime.'], on: ['cloud', 'Your devices are in step', ''], late: ['cloudoff', 'Your account cannot be reached at the moment', 'Everything is saved here and will be carried over as soon as it can be.'],
  lost: ['cloudoff', 'Your account does not take anything from this page', 'If someone shared this page with you for viewing only, your library stays on this device. Otherwise reload the page.'], paused: ['cloudoff', 'The account copy is switched off', 'What is there stays there. This device neither sends nor receives.'], full: ['warn', 'The notebook in your account is full', 'New notes are kept on this device only. Remove documents you no longer need, or save a backup.'],
};
function Keeping() {
  const all = shelfDocs.value, notes = live.value.length, a = account.value, u = ui.value, [room, setRoom] = useState(null), [safe, setSafe] = useState(null), [last, setLast] = useState(null), c = carrying.value, here = all.filter(d => d.state !== 'away').length, left = unkept.value, w = waiting.value, bin = removed.value.length, S = STATE[a.state];
  useEffect(() => { usage().then(setRoom); navigator.storage && navigator.storage.persisted && navigator.storage.persisted().then(setSafe, () => {}); lastBackup().then(setLast); roomInAccount(); }, [work.value === null, all.length]);
  return html`<${Card} title="Where everything is kept">
    <div class="keep"><${Icon} name="books" size="26" /><div><strong>${db.volatile ? 'Only in this window' : 'On this device'}</strong><p>${db.volatile ? 'The browser refuses storage, as private windows do. When this window closes, everything here is gone.' : `${plural(here, 'document')}, ${plural(notes, 'note or mark', 'notes and marks')}${room && room.used > 1e5 ? `, ${size(room.used)}` : ''}. ${safe ? 'The browser has promised not to clear them.' : 'The browser may clear them if the device runs out of space, or if you clear its data.'}`}</p>${!db.volatile && safe === false && !hosted() && html`<button type="button" class="link" onClick=${() => askToPersist().then(ok => { setSafe(ok); toast(ok ? 'The browser will keep the library' : 'The browser did not agree. It often does once a page is used regularly or added to the home screen.', { ms: 8000 }); })}>Ask it to keep them</button>`}</div></div>
    ${S && html`<div class="keep"><${Icon} name=${S[0]} size="26" /><div><strong>${a.state === 'on' && (w > 0 || c) ? 'Your devices are being brought into step' : S[1]}</strong><p role="status">${a.state === 'on' ? (w > 0 ? `${plural(w, 'change')} on the way.` : 'Places, highlights, notes, collections and presets are in your account, for you alone.') : S[2]}</p>
        ${['on', 'late'].includes(a.state) && (a.files === 'full' ? html`<p class="warn-text">There is no more room for files in the account. ${plural(left.length, 'document is', 'documents are')} on this device only.</p>` : a.files === 'none' ? html`<p>The files themselves cannot be kept there from this page. On another device, a document asks for its file once.</p>` : a.files === 'refused' ? html`<p class="warn-text">Some files were not accepted: ${a.words}</p>` : c ? html`<p>Carrying over “${c.name.slice(0, 60)}”${c.p > 0 ? `, ${Math.round(c.p * 100)} %` : ''}${c.left > 1 ? `, ${c.left - 1} more to follow` : ''}.</p>` : left.length && u.files !== false ? html`<p>${plural(left.length, 'document')} not carried over yet.</p>` : null)}
        ${a.usage && a.usage.bytes > 0 && html`<p class="hint">${size(a.usage.bytes)}${a.usage.maxBytes ? ` of ${size(a.usage.maxBytes)}` : ''} used for files.</p>`}
        ${a.state === 'late' && html`<button type="button" class="link" onClick=${() => mirror.again()}>Try now</button>`}</div></div>
      <${Switch} label="Keep a copy in my Claude account" note="So that the same library opens on your phone and your computer." on=${u.sync !== false} onChange=${v => ui.set({ sync: v })} />
      ${u.sync !== false && a.files !== 'none' && html`<${Switch} label="The documents too" note="Without them, only places, notes and settings travel." on=${u.files !== false} onChange=${v => ui.set({ files: v })} />`}<p class="hint">Passwords of PDFs never leave this device. If you share this page with someone, they get a library of their own and see nothing of yours; but people you allow to edit the page could list the files kept with it.</p><${Passing} />`}
    <div class="keep"><${Icon} name="ribbon" size="26" /><div><strong>Backups</strong><p>${last ? `The last one was saved ${when(last.t)}, with ${plural(last.docs, 'document')}${last.files ? '' : ' listed but without their files'}.` : 'None has been saved from this device yet.'} A backup is a zip file with your original documents and everything you added to them.</p></div></div>
    <div class="row"><${Btn} kind="primary" icon="download" busy=${!!work.value} onClick=${() => keep(true)}>Save a backup<//><${Btn} icon="upload" onClick=${chooseBackup}>Bring one back …<//></div><button type="button" class="link" onClick=${() => keep(false)}>Save only notes and settings, a small file</button>
    ${bin > 0 && html`<p class="hint">${plural(bin, 'removed document waits', 'removed documents wait')} in the <button type="button" class="link" onClick=${() => { ui.set({ filter: 'all' }); go('library'); }}>library</button> to be brought back, each for ${KEEP_DAYS} days.</p>`}<//>`;
}

/* ---------- about ---------- */
/** The reading room takes the whole window, the viewer's own row included; so sharing it is offered here. Only where the viewer offers it. */
function Passing() {
  const hold = useRef(), [s, set] = useState(null);
  useEffect(() => { let gone = false; facility('ui').then(async u => { if (!u || gone) return; const c = await u.share({ change: set }); if (gone) c.release(); else hold.current = c; }).catch(() => {}); return () => { gone = true; if (hold.current) hold.current.release(); }; }, []);
  return s && html`<div class="row"><${Btn} icon="share" disabled=${!!s.disabled} onClick=${() => { Promise.resolve(hold.current && hold.current.set({ open: !s.open })).catch(() => {}); }}>${s.label}<//>${(s.disabled || s.description) && html`<span class="hint">${s.disabled || s.description}</span>`}</div>`;
}
function About() {
  return html`<${Card} cls="about-card"><div class="about-head"><${Emblem} size="40" /><div><h2>Octavo</h2><p>A sheet folded three times makes eight leaves: the format of books that are carried about and read in a chair.</p></div></div>
    <details class="leaflet"><summary>What it can and cannot do</summary><ul class="plain-list"><li><b>PDF.</b> Octavo rebuilds paragraphs, headings, notes and italics from the positions of letters on the page. Books and articles come out well. Tables, formulas and figures are shown as pictures cut from the page. Whatever is doubtful is marked, and the original page is always one press away.</li><li><b>Scans.</b> It does not recognise letters in pictures. A scan without a text layer is shown page by page; run it through a program with OCR first and it can be read like any other book.</li><li><b>Protected books.</b> Files with copy protection cannot be opened. PDFs with a password can, if you know it.</li><li><b>Old formats.</b> .doc, .rtf, .odt, .mobi and .azw have to be converted first; Octavo says how when you try.</li><li><b>Page numbers</b> are those of the printed page where the file has them, so that you can cite.</li></ul></details>
    <details class="leaflet"><summary>Typefaces and tools</summary><p>${FACES.map(f => f.name).join(', ')}. All are free under the SIL Open Font License; the full notices come with the program, in <i>fonts/LICENSES.txt</i>.</p><p>PDF.js by Mozilla, docx-preview by Volodymyr Baydalak and DOMPurify by Cure53 (Apache 2.0); Preact, Signals and fflate (MIT), HTM (Apache 2.0); see <i>vendor/LICENSES.txt</i>. The ornaments, papers, marblings and pictures were made for Octavo.</p></details>
    <p class="hint">Nothing you read is sent anywhere except to your own account copy, if you keep one. There is no tracking of any kind.</p><//>`;
}

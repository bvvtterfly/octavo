/* Bringing documents in: choosing, dropping or pasting them, and following their way into the library. */
import { html, cx, useState, useRef, useEffect } from './h.js';
import { Icon } from './icons.js';
import { IconBtn, Btn, Sheet, Field, ask, toast } from './parts.js';
import { openBook, route, go } from './state.js';
import { importFiles, jobs, dismissJob, onPassword, doc } from '../store/library.js';
import { ACCEPT } from '../import/index.js';
import { openBackup } from '../store/backup.js';
import { offerRestore } from './safekeeping.js';

onPassword((name, wrong) => ask({ title: wrong ? 'That was not the password' : 'This PDF is locked', text: `“${name}” can only be opened with its password. It is kept on this device only.`, field: 'Password', secret: true, yes: 'Open' }));

/* ---------- ways in ---------- */
let input = null; export const adding = { value: false };
/** Opens the file chooser. Must be called from a press of the reader. */
export function pickFiles({ cols, then } = {}) {
  if (!input) { input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.accept = ACCEPT; input.className = 'file-input'; input.style.cssText = 'position:fixed;left:-99px;width:1px;height:1px;opacity:0'; input.tabIndex = -1; input.setAttribute('aria-hidden', 'true'); document.body.append(input); input.addEventListener('change', () => { const l = [...input.files], c = input.cols, f = input.then; input.value = ''; take(l, { cols: c }).then(ids => f && f(ids)); }); }
  input.cols = cols; input.then = then; input.click();
}
export async function take(files, opts) {
  const l = [...files].filter(f => f && (f.size > 0 || f.bytes)); if (!l.length) { if (files.length) toast('That file is empty.', { kind: 'bad' }); return []; }
  for (const f of l) if (/\.zip$/i.test(f.name || '')) { const b = await openBackup(f).catch(e => { toast(e.message, { kind: 'bad' }); return null; }); if (b) { offerRestore(b); l.splice(l.indexOf(f), 1); if (!l.length) return []; break; } }
  const ids = await importFiles(l, opts); if (ids.length > 1) toast(`${ids.length} documents are in the library`, route.peek().at === 'library' ? {} : { action: 'Show', run: () => go('library') }); return ids;
}
/** Files, links to files and pasted text may be dropped anywhere. */
export function DropZone() {
  const [over, setOver] = useState(false), depth = useRef(0);
  useEffect(() => {
    const has = e => e.dataTransfer && [...e.dataTransfer.types].some(t => t === 'Files'), enter = e => { if (has(e)) { depth.current++; setOver(true); e.preventDefault(); } }, leave = () => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }, move = e => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
    const drop = async e => { depth.current = 0; setOver(false); if (!has(e)) return; e.preventDefault(); const l = await gather(e.dataTransfer); const r = route.peek(); take(l, r.at === 'shelf' ? { cols: [r.id] } : {}); };
    const paste = e => { if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return; const f = e.clipboardData && [...e.clipboardData.files]; if (f && f.length) { e.preventDefault(); take(f, {}); } };
    addEventListener('dragenter', enter); addEventListener('dragleave', leave); addEventListener('dragover', move); addEventListener('drop', drop); addEventListener('paste', paste); return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', leave); removeEventListener('dragover', move); removeEventListener('drop', drop); removeEventListener('paste', paste); };
  }, []);
  return over ? html`<div class="drop-zone"><div><${Icon} name="books" size="48" /><p>Let go to add to the library</p></div></div>` : null;
}
/** Dropped folders are opened up. */
async function gather(dt) {
  const items = [...dt.items || []].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean); if (!items.some(i => i.isDirectory)) return [...dt.files];
  const out = [], walk = async e => { if (e.isFile) { const f = await new Promise((ok, no) => e.file(ok, no)); if (/\.(pdf|epub|docx|html?|xhtml|txt|md|markdown)$/i.test(f.name)) out.push(f); } else if (e.isDirectory) { const r = e.createReader(); for (;;) { const l = await new Promise((ok, no) => r.readEntries(ok, no)); if (!l.length) break; for (const x of l) await walk(x); } } }; for (const i of items) await walk(i).catch(() => {}); return out;
}

/* ---------- a text without a file ---------- */
/** What was begun and not yet made into a document stays until it is, or until it is emptied. */
const DRAFT = 'octavo.draft', draft = { read() { try { return JSON.parse(localStorage.getItem(DRAFT)) || {}; } catch { return {}; } }, keep(d) { try { d.title || d.text ? localStorage.setItem(DRAFT, JSON.stringify(d)) : localStorage.removeItem(DRAFT); } catch { /* too long for this store, or blocked */ } } };
export function PasteSheet({ onClose, cols }) {
  const was = useRef(null); was.current ||= draft.read(); const [title, setTitle] = useState(was.current.title || ''), [text, setText] = useState(was.current.text || ''), [old, setOld] = useState(!!was.current.text), rich = useRef(was.current.rich || null), done = useRef(false);
  useEffect(() => { if (done.current) return; const t = setTimeout(() => draft.keep({ title, text, rich: rich.current }), 150); return () => clearTimeout(t); }, [title, text]); const now = useRef(); now.current = { title, text }; useEffect(() => { const keep = () => { if (!done.current) draft.keep({ ...now.current, rich: rich.current }); }; addEventListener('pagehide', keep); return () => { removeEventListener('pagehide', keep); keep(); }; }, []);
  const paste = e => { const h = e.clipboardData && e.clipboardData.getData('text/html'), t = e.clipboardData && e.clipboardData.getData('text/plain'); rich.current = h && /<(p|h[1-6]|em|i|b|strong|blockquote|li|br|sup)\b/i.test(h) ? { html: h, text: t } : null; };
  const save = async close => { const t = title.trim() || text.trim().split('\n')[0].slice(0, 80), safe = s => s.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;'), same = rich.current && rich.current.text.replace(/\s+/g, '') === text.replace(/\s+/g, ''); done.current = true; draft.keep({}); close(); const body = same ? rich.current.html.replace(/<!--(Start|End)Fragment-->/g, '') : null, name = t.replace(/[\\/:*?"<>|]+/g, ' ');
    const f = body ? { name: name + '.html', bytes: new TextEncoder().encode(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${safe(t)}</title></head><body><article>${title.trim() ? `<h1>${safe(t)}</h1>` : ''}${body}</article></body></html>`) } : { name: name + '.txt', bytes: new TextEncoder().encode((title.trim() ? title.trim() + '\n\n\n' : '') + text) }; const [id] = await take([f], { cols }); if (id) openBook(id); };
  return html`<${Sheet} title="A text without a file" onClose=${onClose} foot=${close => html`<${Btn} onClick=${close}>Cancel<//><${Btn} kind="primary" disabled=${text.trim().length < 2} onClick=${() => save(close)}>Make it a document<//>`}><div class="stack"><${Field} label="Title" value=${title} onInput=${setTitle} placeholder="Optional" /><div class="field"><label for="paste-area">Text</label><textarea id="paste-area" class="big-area" rows="9" placeholder="Paste an article, a letter, a chapter … Italics, headings and quotations are kept." value=${text} onPaste=${paste} onInput=${e => { setText(e.target.value); setOld(false); }}></textarea></div>${old && html`<p class="hint">This is what you had begun. <button type="button" class="link" onClick=${() => { setTitle(''); setText(''); rich.current = null; setOld(false); }}>Start afresh</button></p>`}</div><//>`;
}

/* ---------- on the way ---------- */
const STAGE = { waiting: 'Waiting its turn', opening: 'Opening the file', reading: 'Reading the pages', arranging: 'Putting the text in order', cover: 'Choosing a binding' };
/** The sheet is folded once for every stage: folio, quarto, octavo. */
const Folding = ({ p, stage }) => { const n = stage === 'waiting' ? 0 : stage === 'opening' ? 0 : p < .45 ? 1 : p < .85 ? 2 : 3; return html`<div class="folding" data-n=${n} aria-hidden="true"><i></i></div>`; };
export function Jobs() {
  const r = route.value, list = jobs.value.filter(j => !(j.again && r.at === 'book')), seen = useRef(new Set()), ready = j => j.stage === 'done' || j.stage === 'known';
  useEffect(() => { if (r.at === 'book') for (const j of jobs.peek()) if (j.doc === r.id && ready(j)) dismissJob(j.id); }, [list, r.at, r.id]);          // a book that lies open need not be announced
  useEffect(() => { for (const j of list) if (ready(j) && !seen.current.has(j.id)) { seen.current.add(j.id); setTimeout(() => dismissJob(j.id), 7000); } }, [list]);
  if (!list.length) return null; const live = list.filter(j => j.stage !== 'waiting'), wait = list.length - live.length;
  return html`<div class="jobs" role="status" aria-live="polite">${live.slice(-4).map(j => html`<${Job} key=${j.id} j=${j} />`)}${wait > 0 && html`<div class="job slim">${wait === 1 ? 'One more is waiting' : `${wait} more are waiting`}</div>`}</div>`;
}
function Job({ j }) {
  const d = j.doc && doc(j.doc), ready = j.stage === 'done' || j.stage === 'known', open = () => { dismissJob(j.id); openBook(j.doc); };
  if (j.stage === 'failed') return html`<div class="job bad"><${Icon} name="warn" size="24" /><div class="job-text"><strong>${j.name}</strong><p>${j.error}</p><div class="row">${j.file && html`<button type="button" class="link" onClick=${() => { dismissJob(j.id); take([j.file], {}); }}>Try again</button>`}</div></div><${IconBtn} icon="close" size="18" label="Dismiss" onClick=${() => dismissJob(j.id)} /></div>`;
  return html`<div class="job">${ready ? html`<${Icon} name="check" size="24" />` : html`<${Folding} p=${j.p} stage=${j.stage} />`}<div class="job-text"><strong>${d ? d.title : j.name}</strong><p>${j.stage === 'known' ? 'Is already in the library' : ready ? j.again ? 'Read again with an improved reader' : `${(d && d.words || 0).toLocaleString('en')} words, ready to read` : j.again === true ? 'Being read again with an improved reader' : STAGE[j.stage]}</p>${!ready && html`<div class="bar-line"><i style=${`transform:scaleX(${Math.max(.02, j.p || 0)})`}></i></div>`}</div>${ready ? html`<${Btn} kind="primary" onClick=${open}>Read<//>` : html`<${IconBtn} icon="close" size="18" label="Stop reading this file" onClick=${() => dismissJob(j.id)} />`}</div>`;
}

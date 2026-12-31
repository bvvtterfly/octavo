/* Highlights in the interface: the card for changing one, and the line for listing one. */
import { html, cx, useState, useRef, useEffect, useLayoutEffect, when } from './h.js';
import { Icon } from './icons.js';
import { IconBtn, Btn, toast } from './parts.js';
import { COLOURS, COLOUR_NAMES, editMark, writeNote, penNote, dropMark, undropMark } from '../store/marks.js';
import { copyText } from '../store/host.js';

export const Inks = ({ value, onPick, label = 'Colour' }) => html`<div class="inks" role="group" aria-label=${label}>${COLOURS.map(c => html`<button type="button" class=${cx('ink-dot', c, c === value && 'on')} aria-label=${COLOUR_NAMES[c]} title=${COLOUR_NAMES[c]} aria-pressed=${c === value} onClick=${() => onPick(c)}></button>`)}</div>`;

export function discard(m, what = m.kind === 'bm' ? 'Bookmark' : m.n ? 'Highlight and note' : 'Highlight') { return dropMark(m.id).then(() => toast(`${what} removed`, { undo: () => undropMark(m.id) })); }

/** Edits a highlight. The note saves itself while it is being written. */
export function MarkCard({ mark, onClose, write, cite }) {
  const [text, setText] = useState(mark.n || ''), [tags, setTags] = useState((mark.tags || []).join(', ')), area = useRef(), timer = useRef(), last = useRef({ n: mark.n || '', tags: (mark.tags || []).join(', ') });
  const save = (n, t) => { clearTimeout(timer.current); if (n === last.current.n && t === last.current.tags) return; last.current = { n, tags: t }; return writeNote(mark.id, n, t); };
  const now = useRef({ text, tags }); now.current = { text, tags }; useEffect(() => { const keep = () => { save(now.current.text, now.current.tags); }; addEventListener('pagehide', keep); document.addEventListener('visibilitychange', keep); return () => { removeEventListener('pagehide', keep); document.removeEventListener('visibilitychange', keep); keep(); }; }, []); useLayoutEffect(() => { if (write && area.current) area.current.focus({ preventScroll: true }); }, [write]);
  const type = (n, t) => { setText(n); setTags(t); penNote(mark.id, n, t); clearTimeout(timer.current); timer.current = setTimeout(() => save(n, t), 500); };
  return html`<div class="mark-card"><div class="mark-tools"><${Inks} value=${mark.c} onPick=${c => editMark(mark.id, { c })} /><${IconBtn} icon="underline" label="Underline instead of colour" size="20" on=${mark.s === 'ul'} onClick=${() => editMark(mark.id, { s: mark.s === 'ul' ? undefined : 'ul' })} /><span class="grow"></span><${IconBtn} icon="copy" label="Copy the passage" size="20" onClick=${async () => { toast(await copyText(cite ? `“${mark.q}”\n${cite}` : mark.q) ? 'Passage copied' : 'Copying is not allowed here'); }} /><${IconBtn} icon="trash" label="Remove the highlight" size="20" onClick=${() => { last.current = { n: text, tags }; onClose(); discard(mark); }} /></div>
    <textarea ref=${area} class="note-area" placeholder="Write a note…" aria-label="Note" value=${text} rows=${text || write ? 4 : 2} onInput=${e => type(e.target.value, tags)}></textarea>
    <label class="tag-line"><${Icon} name="tag" size="17" /><input type="text" value=${tags} placeholder="Tags, separated by commas" aria-label="Tags" onInput=${e => type(text, e.target.value)} /></label></div>`;
}

/** Marks the words that were searched for. */
export function Lit({ text, find }) { const w = (find || '').trim().split(/\s+/).filter(x => x.length > 1).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!w.length) return text; return text.split(new RegExp(`(${w.join('|')})`, 'giu')).map((t, i) => i % 2 ? html`<b class="lit">${t}</b>` : t); }
export function MarkLine({ mark: m, place, onGo, onEdit, children, find }) {
  return html`<article class=${cx('mark-line', m.kind, m.c, m.s === 'ul' && 'lined')}><button type="button" class="mark-go" onClick=${onGo}>${m.kind === 'bm' ? html`<${Icon} name="ribbon" size="18" full />` : null}<q dir="auto"><${Lit} find=${find} text=${(m.q || '').length > 420 && !find ? m.q.slice(0, 400).replace(/\s+\S*$/, '') + ' …' : m.q || 'A place in the text'} /></q></button>${m.n && html`<p class="mark-note" dir="auto"><${Lit} find=${find} text=${m.n} /></p>`}
    <footer><span class="mark-where">${[place, when(m.ct)].filter(Boolean).join(' · ')}${m.adrift && html`<em title="The words were not found again after the text was read anew."> · place lost</em>`}</span>${(m.tags || []).map(t => html`<span class="tag">${t}</span>`)}${children}${onEdit && m.kind !== 'bm' && html`<${IconBtn} icon="pencil" size="17" label=${m.n ? 'Edit the note' : 'Add a note'} onClick=${onEdit} />`}<${IconBtn} icon="trash" size="17" label="Remove" onClick=${() => discard(m)} /></footer></article>`;
}

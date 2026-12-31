/* The document as it came, alone or beside the reading page. Beside it, the two walk together: whichever side is moved
 * leads, and a touch on a paragraph of the original brings the reading page to it. */
import { html, cx, effect, useState, useEffect, useRef } from './h.js';
import { Icon } from './icons.js';
import { IconBtn, Menu, Btn, ask, toast } from './parts.js';
import { ui } from './state.js';
import { untracked } from '../../vendor/signals.js';
import { Sheets } from '../reader/sheets.js';
import { Foreign } from '../reader/foreign.js';

const TINTS = [['plain', 'As printed', 'page'], ['paper', 'On tinted paper', 'leaf'], ['night', 'Light on dark', 'moon']], pdfFit = () => ui.peek().sheetFit || (innerWidth < 700 ? 'text' : 'width');
export function Original({ s, mode, target, bars, still, onTap }) {
  const pane = useRef(), host = useRef(), [view, setView] = useState(null), [stage, setStage] = useState(''), [trouble, setTrouble] = useState(null), [turn, again] = useState(0), pdf = s.doc.peek().format === 'pdf', tint = ui.value.sheetTint || 'plain';
  useEffect(() => {
    let gone = false, v = null; setTrouble(null); const w = setTimeout(() => setStage('Opening the original'), 400);
    (async () => { v = pdf ? new Sheets(host.current, s) : new Foreign(host.current, s); try { await v.open(pdf || s.doc.peek().format === 'docx' ? pdfFit() : 'width', t => { if (!gone) setStage(t); }); if (gone) v.destroy(); else setView(v); } catch (e) { v.destroy(); if (!gone) { console.error(e); setTrouble(e.message); } } finally { clearTimeout(w); if (!gone) setStage(''); } })();
    return () => { gone = true; clearTimeout(w); s.view = null; if (v && v.ready) v.destroy(); };
  }, [s, turn]);
  useEffect(() => {
    if (!view) return; view.hooks.act = (k, d, e) => s.act && s.act(k, d, e); view.hooks.tap = e => { if (mode === 'compare' && e.place && e.place.on !== false) { s.jump(e.place, { flash: true, quietly: true, where: 'middle' }); view.show(e.place, true); } else if (e.event) onTap(e); };
    return mode === 'original' ? s.adopt(view) : beside(s, view, pane.current, target);
  }, [view, mode]);
  useEffect(() => { if (!view || !target) return; view.own = performance.now() + 900; view.goTo(target, { where: 'middle', flash: true, quietly: true }); }, [view, target]);
  return html`<section class="original" ref=${pane} data-tint=${tint} aria-label="The original document"><div class="org-host" ref=${host}></div>
    ${trouble ? html`<div class="org-note"><${Icon} name="warn" size="30" /><p>${trouble}</p><${Btn} onClick=${() => again(turn + 1)}>Try again<//></div>` : !view && stage && html`<div class="org-note" role="status"><div class="sheet-fold" aria-hidden="true"><i></i><i></i></div><p>${stage} …</p></div>`}
    ${view && html`<${Handles} view=${view} s=${s} bars=${bars} still=${still} pdf=${pdf} tint=${tint} />`}</section>`;
}

/** Keeps the original beside the reading page in step with it. */
function beside(s, view, pane, target) {
  s.view = view; let lead = 'page', first = !target; const who = e => { lead = pane.contains(e.target) && !e.target.closest('.org-tools') ? 'original' : 'page'; }, keys = () => { lead = 'page'; };
  for (const t of ['pointerdown', 'wheel', 'touchstart']) document.addEventListener(t, who, { capture: true, passive: true }); document.addEventListener('keydown', keys, true);
  view.hooks = { ...view.hooks, moved() {}, settled: p => { if (lead === 'original' && s.surface) s.jump(p, { quietly: true, flash: false, where: 'top' }); } };
  const off = effect(() => { const p = s.place.value; untracked(() => { if (first) { first = false; view.own = performance.now() + 400; view.goTo(p, { quietly: true }); view.show(p); } else if (lead === 'page') view.accompany(p); else view.show(p); }); });
  return () => { off(); for (const t of ['pointerdown', 'wheel', 'touchstart']) document.removeEventListener(t, who, { capture: true }); document.removeEventListener('keydown', keys, true); if (s.view === view) s.view = null; };
}

/** Size, colour of the paper, and where one is in the file. */
function Handles({ view, s, bars, still, pdf, tint }) {
  const [menu, setMenu] = useState(null), z = view.zoom.value, r = view.room.value, fit = view.fit.value, B = s.book, word = s.doc.peek().format === 'docx', fits = pdf ? [['text', 'Fit the text'], ['width', 'Fit the page'], ['page', 'Whole page']] : word ? [['text', 'Fit the text'], ['width', 'Fit the page']] : [['width', view.sized ? 'Fit the page' : 'Natural size']], next = TINTS[(TINTS.findIndex(t => t[0] === tint) + 1) % TINTS.length];
  const setFit = f => { still(1500); view.fitTo(f); if (pdf || word) ui.set({ sheetFit: f }); }, here = r && !r.parts && (B.pages[r.i] || {}).n, last = r && !r.parts && (B.pages.at(-1) || {}).n || r && r.n, name = r && (r.parts ? `Part ${r.i + 1} of ${r.n}` : here ? `p. ${here}${String(here) === String(last) ? '' : ` of ${last}`}` : `sheet ${r.i + 1} of ${r.n}`);
  const go = async () => { const n = await ask({ title: r.parts ? 'Go to part' : 'Go to page', text: r.parts ? `This book is made of ${r.n} files, 1 to ${r.n}.` : B.counted ? `These pages carry no numbers, so they are counted from the first: 1 to ${r.n}.` : `The page number as printed, ${B.pages[0].n || 1} to ${last}.`, field: r.parts ? 'Part' : 'Page', yes: 'Go' }); if (!n) return; const i = r.parts ? +n - 1 : B.findPage(n); if (!(i >= 0 && i < r.n)) toast(`There is no ${r.parts ? 'part' : 'page'} “${n.trim()}”.`); else { still(1500); view.toPage(i); } };
  return html`<div class=${cx('org-tools', bars && 'on')} role="toolbar" aria-label="The original" onPointerDown=${() => still(1500)} onKeyDown=${() => still(1500)}>${r && r.n > 1 && html`<button type="button" class="org-page" title=${r.parts ? 'Part of the book' : 'Page'} onClick=${go}>${name}</button>`}<span class="org-size"><${IconBtn} icon="minus" size="18" label="Smaller" onClick=${() => view.larger(-1)} /><button type="button" class="org-zoom" title="Size" onClick=${e => setMenu(e.currentTarget.getBoundingClientRect())}>${Math.round(z * 100)} %</button><${IconBtn} icon="plus" size="18" label="Larger" onClick=${() => view.larger(1)} /></span><${IconBtn} icon=${TINTS.find(t => t[0] === tint)[2]} size="19" label=${`Paper: ${TINTS.find(t => t[0] === tint)[1].toLowerCase()}. Change to: ${next[1].toLowerCase()}`} onClick=${() => { ui.set({ sheetTint: next[0] }); toast(next[1], { ms: 1500 }); }} />
    ${menu && html`<${Menu} at=${menu} onClose=${() => setMenu(null)} items=${[...fits.map(([f, l]) => ({ label: l, icon: fit === f ? 'check' : undefined, run: () => setFit(f) })), null, ...[1, 1.5, 2, 3].map(n => ({ label: `${n * 100} %`, icon: fit === n ? 'check' : undefined, run: () => { still(1500); view.scale(n); } }))]} />`}</div>`;
}

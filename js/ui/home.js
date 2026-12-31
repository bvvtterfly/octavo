/* The first page: the open book, what lies on the desk, what waits, and a line from the notebook. */
import { html, cx, useState, useEffect, useLayoutEffect, useRef, plural, span, when } from './h.js';
import { Icon, Emblem } from './icons.js';
import { Btn, IconBtn, Menu, toast } from './parts.js';
import { ui, go, openBook, cols, type, pageNow, room } from './state.js';
import { Cover, coverOf } from './covers.js';
import { Details, docMenu, progressText, stateText, timeLeft, colTree } from './details.js';
import { pickFiles, PasteSheet } from './importer.js';
import { Starters } from './starters.js';
import { dress, stack, faceOf } from '../reader/look.js';
import { shelfDocs, statusOf, docs, doc, usable } from '../store/library.js';
import { live } from '../store/marks.js';
import { secondsOn, dayOf, streak } from '../store/sessions.js';
import { account, inAccount } from '../store/sync.js';

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'A late hour' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(room.value === 'journal' ? { year: 'numeric' } : {}) });
const recent = l => [...l].sort((a, b) => (b.openedAt || b.addedAt) - (a.openedAt || a.addedAt));

export function Home() {
  const all = shelfDocs.value, ready = all.filter(usable), open = recent(ready.filter(d => statusOf(d) === 'reading')), fresh = [...ready.filter(d => statusOf(d) === 'new')].sort((a, b) => b.addedAt - a.addedAt), hero = open[0] || fresh[0] || recent(ready)[0], fav = ready.filter(d => d.fav).sort((a, b) => b.fav - a.fav), done = ready.filter(d => d.finishedAt).sort((a, b) => b.finishedAt - a.finishedAt), broken = all.filter(d => d.state === 'failed');
  const [about, setAbout] = useState(null), [menu, setMenu] = useState(null), [paste, setPaste] = useState(false), more = (d, e) => setMenu({ d, at: e.currentTarget.getBoundingClientRect() }), secs = secondsOn.value.get(dayOf()) || 0;
  const words = open.length > 1 ? `${open.length === 2 ? 'Two books are' : open.length < 10 ? ['', '', '', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][open.length] + ' books are' : `${open.length} books are`} open` : hero ? (open.length ? 'One book is open' : 'Something new to begin') : 'The shelves are still empty';
  return html`<div class="home"><header class="greeting"><p class="date">${today()}</p><h1>${greeting()}</h1><p class="state">${words}${secs > 59 ? `, ${span(secs)} read today` : ''}${streak.value > 2 ? `, ${streak.value} days in a row` : ''}.</p></header>
    ${hero ? html`<${OpenBook} d=${hero} about=${() => setAbout(hero.id)} />` : html`<${Welcome} paste=${() => setPaste(true)} />`}
    ${open.length > 1 && html`<${Row} title="On the desk" list=${open.slice(1, 16)} more=${more} />`}
    ${fresh.length > (open.length ? 0 : 1) && html`<${Row} title="Waiting to be read" list=${fresh.filter(d => d !== hero).slice(0, 16)} more=${more} all=${fresh.length > 16 ? () => { ui.set({ filter: 'new' }); go('library'); } : null} />`}
    ${fav.length > 0 && html`<${Row} title="Favourites" list=${fav.slice(0, 16)} more=${more} />`}
    ${cols.list.value.length > 0 && html`<section class="shelf"><${Title} more=${html`<button type="button" class="link" onClick=${() => go('library')}>All of the library</button>`}>Collections<//><div class="stacks">${colTree().filter(c => !c.depth).map(({ col }) => html`<${Stack} key=${col.id} col=${col} />`)}</div></section>`}
    <${Passage} />
    ${done.length > 0 && html`<${Row} title="Finished" list=${done.slice(0, 16)} more=${more} />`}
    ${broken.length > 0 && html`<p class="hint">${plural(broken.length, 'file')} could not be read. <button type="button" class="link" onClick=${() => { ui.set({ filter: 'failed' }); go('library'); }}>Look at ${broken.length === 1 ? 'it' : 'them'}</button></p>`}
    ${all.length > 0 && all.length < 5 && html`<section class="shelf"><${Title}>From the house<//><${Starters} compact /></section>`}
    <footer class="colophon"><${Emblem} size="30" /><p>${plural(all.length, 'document')} in the library</p></footer>
    ${about && html`<${Details} id=${about} onClose=${() => setAbout(null)} />`}${menu && html`<${Menu} at=${menu.at} onClose=${() => setMenu(null)} items=${docMenu(doc(menu.d.id) || menu.d, { details: () => setAbout(menu.d.id) })} />`}${paste && html`<${PasteSheet} onClose=${() => setPaste(false)} />`}</div>`;
}
/** Section titles carry the ornament of the room. */
export const Title = ({ children, more }) => html`<header class="shelf-title"><h2>${children}</h2><span class="orn" aria-hidden="true"></span>${more}</header>`;

function OpenBook({ d, about }) {
  const left = useRef(), right = useRef(), f = faceOf(/^(ar|fa|ur)/.test(d.lang || '') || d.rtl ? type.value.arab : type.value.face), p = d.peek, begun = d.openedAt && !d.finishedAt, pct = Math.round((d.frac || 0) * 100);
  useLayoutEffect(() => { for (const r of [left, right]) if (r.current) dress(r.current, pageNow.value); }, [pageNow.value, d.id]); const open = () => openBook(d.id);
  return html`<section class=${cx('open-book', d.rtl && 'rtl')} aria-label=${`${begun ? 'Continue' : 'Begin'}: ${d.title}`}><div class="leaf-left" ref=${left} data-tone="light"><div class="ob-cover"><button type="button" onClick=${open} aria-label=${`Open ${d.title}`}><${Cover} d=${d} ribbon /></button></div><div class="ob-title"><p class="ob-kicker">${begun ? 'You were reading' : d.finishedAt ? 'Read again' : 'Not yet opened'}</p><h2 dir="auto">${d.title}</h2>${d.author && html`<p class="ob-by" dir="auto">${d.author}</p>`}
      <div class="ob-line" aria-hidden="true"><i style=${`transform:scaleX(${begun ? Math.max(.01, d.frac || 0) : 0})`}></i></div><p class="ob-info">${begun ? `${pct} %${d.words ? ` · about ${span(timeLeft(d))} left` : ''}` : d.words ? `about ${span(timeLeft({ ...d, frac: 0 }))} of reading` : ''}</p><div class="row"><${Btn} kind="primary" onClick=${open}>${begun ? 'Continue reading' : 'Begin reading'}<//><${IconBtn} icon="info" label="About this document" onClick=${about} /></div></div></div>
    ${p && p.l && p.l.length > 0 && html`<div class="leaf-right" ref=${right} data-tone="light" onClick=${open} aria-hidden="true"><div class="ob-head"><span dir="auto">${p.c && p.c !== d.title ? p.c : d.title}</span>${p.pg && html`<small>${p.pg}</small>`}</div><div class="ob-text" dir=${d.rtl ? 'rtl' : 'ltr'} lang=${d.lang || ''} style=${`font-family:${stack(f, type.value)};--xs:${Math.max(.88, Math.min(1.16, (.462 / f.xh) ** .72))}`}>${p.l.map(([k, t], i) => html`<p class=${cx('t-' + k, i === 0 && p.from === 'mid' && 'mid')}>${t}</p>`)}</div></div>`}</section>`;
}

/** A row of covers that can be pushed sideways. */
export function Row({ title, list, more, all }) {
  if (!list.length) return null; return html`<section class="shelf"><${Title} more=${all && html`<button type="button" class="link" onClick=${all}>All</button>`}>${title}<//><div class="cover-row" role="list">${list.map(d => html`<${Item} key=${d.id} d=${d} more=${more} />`)}</div></section>`;
}
export function Item({ d, more, picked, pick }) {
  const wait = useRef(), held = useRef(false), down = e => { if (e.pointerType === 'mouse' || !more) return; held.current = false; const t = e.currentTarget; wait.current = setTimeout(() => { held.current = true; more(d, { currentTarget: t }); }, 480); }, stop = () => clearTimeout(wait.current);
  return html`<article class=${cx('item', picked && 'picked')} role="listitem"><button type="button" class="item-go" aria-pressed=${pick ? !!picked : undefined} aria-label=${`${d.title}${d.author ? ', ' + d.author : ''}, ${progressText(d)}`} onPointerDown=${down} onPointerUp=${stop} onPointerMove=${e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 6) stop(); }} onPointerCancel=${stop} onContextMenu=${e => { e.preventDefault(); if (!held.current && more) more(d, e); }} onClick=${() => { if (held.current) { held.current = false; return; } if (pick) pick(d); else if (d.state === 'failed') more && more(d, { currentTarget: document.activeElement }); else openBook(d.id); }}><${Cover} d=${d} ribbon />${d.state === 'failed' && html`<span class="flag"><${Icon} name="warn" size="18" /></span>`}${picked !== undefined && html`<span class="pick-dot">${picked && html`<${Icon} name="check" size="16" />`}</span>`}</button>
    <div class="item-text"><h3 dir="auto">${d.title}</h3><p>${d.author || ''}</p><p class="item-state">${d.fav ? html`<${Icon} name="star" size="13" full />` : null}${d.state === 'away' ? html`<span title=${stateText(d)}><${Icon} name=${inAccount(d) ? 'cloud' : 'cloudoff'} size="14" /></span>` : null}${d.state === 'away' && !d.openedAt ? 'Unopened' : progressText(d)}${d.state === 'away' && !inAccount(d) ? ' · file missing' : ''}</p></div>${more && !pick && html`<${IconBtn} icon="more" size="18" label=${`Options for ${d.title}`} cls="item-more" onClick=${e => more(d, e)} />`}</article>`;
}
/** A collection, shown as the few books lying on top. */
export function Stack({ col }) { const l = recent(shelfDocs.value.filter(d => (d.cols || []).includes(col.id))), sub = cols.list.value.filter(c => c.parent === col.id).length; return html`<button type="button" class="stack-card" onClick=${() => go('shelf-' + col.id)}><span class="fan" data-n=${Math.min(3, l.length)}>${l.slice(0, 3).reverse().map(d => html`<span><${Cover} d=${d} /></span>`)}${!l.length && html`<${Icon} name="folder" size="34" />`}</span><strong>${col.name}</strong><small>${[plural(l.length, 'document'), sub && plural(sub, 'folder')].filter(Boolean).join(', ')}</small></button>`; }

/** One of the reader's own passages, a different one every day. */
function Passage() {
  const l = live.value.filter(m => m.kind === 'hl' && (m.q || '').length > 40 && m.q.length < 700 && docs.value.get(m.doc) && !docs.value.get(m.doc).deletedAt), [k, setK] = useState(0); if (l.length < 1) return null;
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5), m = l[(day * 7919 + k * 31) % l.length], d = docs.value.get(m.doc);
  return html`<section class="shelf passage"><${Title} more=${l.length > 1 && html`<${IconBtn} icon="refresh" size="18" label="Another passage" onClick=${() => setK(k + 1)} />`}>From your notebook<//><figure class=${m.c}><blockquote dir="auto" onClick=${() => openBook(m.doc, m.a)}>${m.q}</blockquote>${m.n && html`<p class="passage-note">${m.n}</p>`}<figcaption><button type="button" class="link" onClick=${() => openBook(m.doc, m.a)}>${[d.author, d.title].filter(Boolean).join(', ')}</button></figcaption></figure></section>`;
}

function Welcome({ paste }) {
  const a = account.value.state, look = a === 'opening' ? 'Looking whether your account already holds a library …' : a === 'late' ? 'Your account does not answer yet. If it holds a library, the books appear here as soon as it does.' : '';
  return html`<section class="welcome"><div class="welcome-card leafy"><div class="end-orn" aria-hidden="true">${'\ue003'}</div><h2>Bring in the first book</h2><p>PDF, EPUB, Word, web pages and plain text. The file is kept as it is; beside it, its text is set as a page you can read in comfort and shape to your liking.</p>${look && html`<p class="looking" role="status"><${Icon} name=${a === 'late' ? 'cloudoff' : 'cloud'} size="20" />${look}</p>`}<div class="row center"><${Btn} kind="primary" icon="plus" onClick=${() => pickFiles()}>Choose files …<//><${Btn} icon="pencil" onClick=${paste}>Paste a text<//></div><p class="hint">Everything stays with you: on this device and, if you are signed in to Claude, in your own private storage there.</p></div><div class="lend"><${Title}>Or borrow from the house<//><${Starters} /></div></section>`;
}

/* The reading room. The page has the screen to itself; bars, panels and cards come when they are called and go again. */
import { html, cx, computed, effect, render, useState, useEffect, useLayoutEffect, useRef, useMemo, plural, when, span } from './h.js';
import { Icon } from './icons.js';
import { IconBtn, Btn, Sheet, Menu, Choice, Field, Switch, ask, toast, useDrag } from './parts.js';
import { ui, go, before, dark, toggleLights, openBook, takeAim, hint, hinted } from './state.js';
import { LookPanel, lookOf, writer } from './lookpanel.js';
import { MarkCard, MarkLine, Inks, discard } from './marks.js';
import { headline, troubles } from './report.js';
import { Details, unfinish } from './details.js';
import { exportNotes } from './export.js';
import { copyText, hosted } from '../store/host.js';
import { account } from '../store/sync.js';
import { Session } from '../reader/session.js';
import { dress } from '../reader/look.js';
import { quiet } from '../reader/surface.js';
import { docs, shelfDocs, patch, statusOf, reread, usable } from '../store/library.js';
import { pickFiles } from './importer.js';
import { COLOURS, COLOUR_NAMES, highlightsOf, editMark } from '../store/marks.js';
import { secondsFor, pace } from '../store/sessions.js';

const narrow = () => innerWidth < 700, fine = () => matchMedia('(pointer: fine)').matches;
const typing = e => e.target.closest && e.target.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable]');
const modal = () => document.querySelector('dialog[open]');

/** The document that is open now, for whoever has to look after it from outside. */
export const reading = { session: null };
export function Reader({ id }) {
  const [turn, setTurn] = useState(0), s = useMemo(() => { const d = computed(() => docs.value.get(id)); return new Session(id, { look: lookOf(d) }); }, [id, turn]);
  s.anew = async () => { await s.close(); const done = reread(id); setTurn(turn + 1); return done; };          // the file is read again while the book lies open: it is closed and opened at the same words
  useEffect(() => { reading.session = s; s.open(takeAim(id)); return () => { if (reading.session === s) reading.session = null; s.close(); }; }, [s]);
  const st = s.state.value, d = s.doc.value, lost = st === 'trouble' && !!s.trouble.value && !!s.trouble.value.gone, a = account.value, here = !!d && !d.purged && d.state !== 'importing';
  useEffect(() => { if ((lost || st === 'importing') && here) { s.trouble.value = null; s.state.value = 'opening'; s.open(takeAim(id)); } }, [lost, st, here]);          // it was read to the end, or it has just arrived from the account
  if (st === 'ready') return html`<${Room} s=${s} />`; const asked = lost && hosted() && ui.value.sync !== false && !a.trouble && ['none', 'opening'].includes(a.state);
  return html`<div class="reader waiting"><div class="waiting-card">${asked ? html`<${Slow} text="Looking for it in your account" />` : st === 'trouble' ? html`<${Trouble} s=${s} d=${d} late=${lost && a.state === 'late'} />` : st === 'importing' ? html`<p>This document is still being read. It opens as soon as that is done.</p><${Btn} onClick=${() => go(before.value)}>Back to the library<//>` : html`<${Slow} text=${s.stage.value || 'Opening'} />`}</div></div>`;
}
/** Shows a message only when opening takes noticeably long. */
function Slow({ text }) { const [late, set] = useState(false); useEffect(() => { const t = setTimeout(() => set(true), 450); return () => clearTimeout(t); }, []); return late ? html`<div class="sheet-fold" aria-hidden="true"><i></i><i></i></div><p role="status">${text} …</p>` : null; }
function Trouble({ s, d, late }) {
  const t = s.trouble.value, [busy, setBusy] = useState(false); const again = async () => { setBusy(true); try { await reread(s.id); s.state.value = 'opening'; s.trouble.value = null; s.open(); } catch (e) { toast(e.message, { kind: 'bad' }); setBusy(false); } };
  return html`<${Icon} name="warn" size="34" /><h1>${late ? 'Not on this device' : t.gone ? 'Not in the library' : 'This document could not be opened'}</h1><p>${late ? 'Your account cannot be reached at the moment. If the document is there, it opens here as soon as it can be fetched.' : t.text}</p><div class="row center">${t.absent ? html`<${Btn} kind="primary" icon="plus" onClick=${() => pickFiles({ then: ids => { if (!ids.includes(s.id)) { if (ids.length) toast('That is a different file. It was added to the library as a document of its own.'); return; } s.trouble.value = null; s.state.value = 'opening'; s.open(); } })}>Choose the file …<//>` : !t.gone && html`<${Btn} kind="primary" busy=${busy} icon="refresh" onClick=${again}>${d && d.state === 'away' ? 'Try again' : 'Read the file again'}<//>`}<${Btn} onClick=${() => go(before.value === 'home' ? 'home' : before.value)}>Back<//></div>`;
}

/* ---------- the room ---------- */
function Room({ s }) {
  const [bars, setBars] = useState('pinned'), [panel, setPanel] = useState(null), [tab, setTab] = useState('type'), [list, setList] = useState('contents'), [pop, setPop] = useState(null), [menu, setMenu] = useState(null), [notice, setNotice] = useState(() => !s.doc.peek().seenReport && headline(s.model));
  const root = useRef(), stage = useRef(), foot = useRef(), calmUntil = useRef(performance.now() + 1800), look = s.look.value, mode = s.mode.value, d = s.doc.value, B = s.book;
  const state = useRef(); state.current = { bars, panel, pop, menu, mode };
  const noticed = () => { setNotice(null); patch(s.id, { seenReport: true }, { touch: false }); }; useEffect(() => { if (!notice || panel || pop) return; const t = setTimeout(noticed, 14000); return () => clearTimeout(t); }, [!!notice, !!panel, !!pop]);          // said once; it stays under “How it was read”
  const still = (ms = 900) => { calmUntil.current = performance.now() + ms; };
  const Original = useOriginal(mode !== 'read'), [target, setTarget] = useState(null);

  useLayoutEffect(() => { if (mode === 'original' || !stage.current) return; still(1600); s.onShown = f => { if (f.tail) render(html`<${End} s=${s} />`, f.tail); f.focus(); }; const off = s.mount(stage.current); return off; }, [s, mode === 'original']);
  useEffect(() => { s.keepAwake = ui.value.awake; }, [ui.value.awake]);
  useEffect(() => { const f = foot.current, all = document.documentElement.style, o = new ResizeObserver(() => all.setProperty('--foot', f.offsetHeight + 'px')); o.observe(f); return () => { o.disconnect(); all.removeProperty('--foot'); }; }, []);          // cards and messages stand above the bar

  /* what the page reports, and what it has to know about the bars above it */
  s.roof = () => { const t = state.current.bars && root.current && root.current.querySelector('.bar.top'); return t ? t.offsetHeight + 10 : 0; };
  s.onEdge = dir => { if (dir > 0 && s.surface && s.surface.kind === 'pages') setPop({ kind: 'end' }); };
  s.tapped = e => { const flip = () => setBars(b => b ? false : 'pinned'); if (state.current.panel && !(innerWidth >= 1180)) { setPanel(null); return; } if (e.event.pointerType === 'mouse' || (e.event.detail && fine())) { clearTimeout(s.flipping); if (e.event.detail > 1) return; s.flipping = setTimeout(() => { const q = getSelection(); if (!q || q.isCollapsed) flip(); }, 240); } else flip(); };
  s.act = (kind, data, e) => {
    const rect = data.el && data.el.getBoundingClientRect();
    if (kind === 'note') setPop({ kind: 'note', id: data.id, at: rect }); else if (kind === 'mark') setPop({ kind: 'mark', id: data.id, at: { left: e.clientX, right: e.clientX, top: rect.top, bottom: e.clientY + 8 } }); else if (kind === 'jump') { still(); s.jump(data); } else if (kind === 'picture') setPop({ kind: 'picture', b: data.b, src: data.img && data.img.src });
  };
  const jump = (p, o) => { still(); s.jump(p, o); if (narrow()) setPanel(null); };
  const show = (what, more) => { setPop(null); if (what === 'look' && more) setTab(more); if (what === 'lists' && more) setList(more); setPanel(p => p === what && !more ? null : what); };
  const source = p => { setTarget({ ...p, n: Date.now() }); setPop(null); if (s.mode.peek() !== 'compare') { s.start = s.surface ? s.surface.place() : p; s.mode.value = 'compare'; } };

  /* bars go away when reading goes on */
  useEffect(() => { let last = null; return effect(() => { const p = s.place.value, k = p.at; if (last !== null && k !== last && performance.now() > calmUntil.current && !state.current.panel && state.current.bars === 'pinned') setBars(false); last = k; }); }, [s]);
  useEffect(() => {
    let t = 0; const near = e => { if (e.pointerType !== 'mouse' || e.buttons) return; const h = innerHeight, on = e.clientY < 54 || e.clientY > h - 76, over = e.target.closest && e.target.closest('.bar, .panel'), b = state.current.bars; if (on || over) { clearTimeout(t); t = 0; if (!b) setBars('hover'); } else if (b === 'hover' && !t) t = setTimeout(() => { t = 0; setBars(x => x === 'hover' ? false : x); }, 700); };
    addEventListener('pointermove', near, { passive: true }); return () => { clearTimeout(t); removeEventListener('pointermove', near); };
  }, []);

  /* keys */
  useEffect(() => {
    const key = e => {
      if (modal() || e.defaultPrevented) return; const c = state.current, S = s.surface, k = e.key, plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === 'f') { e.preventDefault(); show('find', 1); return; } if (e.altKey && k === 'ArrowLeft' && s.trail.peek().length) { e.preventDefault(); still(); s.back(); return; }
      if (k === 'Escape') { if (c.pop) setPop(null); else if (c.panel) { setPanel(null); S && S.focus(); } else if (s.sel.peek()) { getSelection().removeAllRanges(); s.sel.value = null; } else if (s.hits.peek().length) s.clearFind(); else setBars(b => b ? false : 'pinned'); return; }
      if (typing(e) || !plain || c.pop) return; const onControl = e.target.closest && e.target.closest('.bar, .panel, .select-bar'); if (onControl && (k === ' ' || k === 'Enter' || k.startsWith('Arrow') || k === 'Home' || k === 'End')) return;
      const go = f => { e.preventDefault(); f(); }, rtl = B.rtl, pages = S && S.kind === 'pages', turns = S && S.turn;
      if (S) { if (k === 'PageDown' || (k === ' ' && !e.shiftKey)) return go(() => S.next()); if (k === 'PageUp' || (k === ' ' && e.shiftKey)) return go(() => S.prev()); if (turns && (k === 'ArrowRight' || k === 'ArrowLeft')) return go(() => S.turn((k === 'ArrowRight') !== rtl ? 1 : -1)); if (pages && (k === 'ArrowDown' || k === 'ArrowUp')) return go(() => S.turn(k === 'ArrowDown' ? 1 : -1)); if (!pages && (k === 'ArrowDown' || k === 'ArrowUp') && document.activeElement !== S.box) return go(() => { S.focus(); S.box.scrollBy({ top: k === 'ArrowDown' ? 60 : -60 }); }); if (k === 'Home') return go(() => { still(); s.jump({ b: 0, o: 0 }, { flash: false }); }); if (k === 'End') return go(() => { still(); s.jump({ b: B.blocks.length - 1, o: B.len(B.blocks.length - 1) }, { flash: false }); }); }
      if (ui.peek().keys === false) return;
      const w = writer(s), map = { c: () => show('lists', 'contents'), n: () => show('lists', 'marks'), a: () => show('look'), '/': () => show('find', 1), b: () => bookmark(), f: () => fullscreen(), l: () => toggleLights(), o: () => setMode(s.mode.peek() === 'read' ? 'original' : 'read'), v: () => setMode(s.mode.peek() === 'compare' ? 'read' : 'compare'), '[': () => { still(); s.toPart(-1); }, ']': () => { still(); s.toPart(1); }, '+': () => w.type.set({ size: Math.min(40, w.type.value.size + 1) }), '=': () => w.type.set({ size: Math.min(40, w.type.value.size + 1) }), '-': () => w.type.set({ size: Math.max(12, w.type.value.size - 1) }), '?': () => setPop({ kind: 'keys' }), g: () => goPage() }; const f = map[k] || map[k.toLowerCase()]; if (f && !e.repeat) go(f);
    }; addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [s]);

  /* deeds */
  const setMode = m => { if (m === s.mode.peek()) return; if (s.surface) s.start = s.surface.place(); setTarget(null); still(1500); s.mode.value = m; };
  const bookmark = async () => { const r = await s.toggleBookmark(); if (r.removed) toast('Bookmark removed', { undo: r.undo }); else toast('Bookmark placed', { ms: 2200 }); };
  const goPage = async () => { const pages = B.pages.length, n = await ask({ title: 'Go to page', text: pages ? `${B.counted ? 'A page of the original, counted from the first' : 'A page number of the printed original'}, ${B.pages[0].n || 1} to ${B.pages.at(-1).n || pages}, or a percentage.` : 'A percentage of the document, for instance 40 %.', field: pages ? 'Page' : 'Percentage', yes: 'Go' }); if (!n) return; const pc = /^\s*(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(n) || (!pages && /^\s*(\d+(?:[.,]\d+)?)\s*$/.exec(n)); if (pc) { const p = B.posAt(Math.min(100, +pc[1].replace(',', '.')) / 100 * (B.chars - 1)); jump(p); return; } const i = B.findPage(n); if (i < 0) toast(`There is no page “${n.trim()}”.`); else jump(B.pagePos(i)); };
  const fullscreen = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { toast('Full screen is not available here. Tap the middle of the page to hide everything but the text.'); } };
  const leave = () => go(before.value.startsWith('book') ? 'home' : before.value);
  const colour = async (c, style) => { const r = s.sel.peek(); if (!r) return; ui.set({ ink: c }); const m = await s.highlight(r, c, style); getSelection().removeAllRanges(); s.sel.value = null; return m; };
  const annotate = async () => { const r = s.sel.peek(); if (!r) return; const at = r.rect, m = await colour(ui.peek().ink || 'saffron'); if (m) setPop({ kind: 'mark', id: m.id, at, write: true }); };

  const items = [{ icon: dark.value ? 'sun' : 'moon', label: dark.value ? 'Lights on' : 'Lights off', run: toggleLights }, document.fullscreenEnabled && { icon: 'expand', label: document.fullscreenElement ? 'Leave full screen' : 'Full screen', run: fullscreen }, { icon: 'page', label: 'Go to page …', run: goPage }, null,
    { icon: 'star', label: d.fav ? 'Remove from favourites' : 'Add to favourites', run: () => patch(s.id, { fav: d.fav ? undefined : Date.now() }) }, d.finishedAt ? { icon: 'check', label: 'Mark as unfinished', run: () => unfinish(s.id) } : { icon: 'check', label: 'Mark as finished', run: () => patch(s.id, { finishedAt: Date.now() }).then(() => toast('Marked as finished', { undo: () => patch(s.id, { finishedAt: undefined }) })) }, { icon: 'export', label: 'Save highlights and notes …', disabled: !s.marks.value.length, run: () => exportNotes([s.id], `${d.title} – notes`).then(r => r === 'saved' && toast('Notes saved'), e => toast(e.message, { kind: 'bad' })) }, { icon: 'info', label: 'About this document', run: () => setPop({ kind: 'details' }) }, fine() && null, fine() && { icon: 'keyboard', label: 'Keyboard shortcuts', run: () => setPop({ kind: 'keys' }) }];
  const docked = panel && !narrow() && innerWidth >= 1180 && !(s.surface && s.surface.per === 2) ? (panel === 'lists' ? 'left' : 'right') : null, sel = s.sel.value;
  return html`<div class="reader" ref=${root} data-bars=${bars && !(sel && narrow()) ? 'on' : 'off'} data-mode=${mode} data-dock=${docked}>
    <div class="desk">${mode !== 'original' && html`<main class="stage-wrap"><div class="stage" ref=${stage} key="stage" aria-label=${d.title}></div><${Strip} s=${s} look=${look} /></main>`}${mode !== 'read' && (Original ? html`<${Original} s=${s} mode=${mode} target=${target} bars=${!!bars} still=${still} onTap=${e => s.tapped(e)} />` : html`<div class="original loading"><${Slow} text="Opening the original" /></div>`)}</div>
    <header class="bar top" onFocusIn=${() => setBars(b => b || 'hover')}><${IconBtn} icon="back" label="Back to the library" onClick=${leave} /><button type="button" class="bar-title" onClick=${() => show('lists', 'contents')}><strong>${d.title}</strong><${Whereabouts} s=${s} /></button><${IconBtn} icon="ribbon" label=${s.bookmark.value ? 'Remove the bookmark' : 'Bookmark this page'} full=${!!s.bookmark.value} on=${!!s.bookmark.value} onClick=${bookmark} /><${IconBtn} icon="more" label="More" onClick=${e => setMenu(e.currentTarget.getBoundingClientRect())} /></header>
    <footer class="bar bottom" ref=${foot} onFocusIn=${() => setBars(b => b || 'hover')}><${Scrubber} s=${s} still=${still} /><nav class="tools" aria-label="Reading tools"><${Tool} icon="contents" label="Contents" on=${panel === 'lists' && list !== 'marks'} onClick=${() => panel === 'lists' && list === 'contents' ? setPanel(null) : show('lists', 'contents')} /><${Tool} icon="notes" label="Notes" on=${panel === 'lists' && list === 'marks'} onClick=${() => panel === 'lists' && list === 'marks' ? setPanel(null) : show('lists', 'marks')} />${mode !== 'original' && html`<${Tool} icon="type" label="Appearance" on=${panel === 'look'} onClick=${() => show('look')} />`}<${Tool} icon="search" label="Search" on=${panel === 'find'} onClick=${() => show('find')} /><${Tool} icon=${mode === 'read' ? 'original' : 'page'} label=${mode === 'read' ? 'Original' : 'Reading'} onClick=${() => setMode(mode === 'read' ? 'original' : 'read')} /></nav>
      ${mode !== 'read' && html`<${Choice} value=${mode} options=${[['read', 'Reading', 'page'], ['compare', 'Side by side', 'compare'], ['original', 'Original', 'original']]} onChange=${setMode} />`}</footer>
    ${notice && !panel && !pop && !sel && html`<div class="ribbon-note" role="status"><${Icon} name="info" size="19" /><p>${notice}</p><button type="button" onClick=${() => { setPop({ kind: 'details', open: 'report' }); noticed(); }}>Details</button><${IconBtn} icon="close" size="18" label="Dismiss" onClick=${noticed} /></div>`}
    ${panel === 'look' && html`<${LookPanel} session=${s} tab=${tab} setTab=${setTab} onClose=${() => setPanel(null)} />`}
    ${panel === 'lists' && html`<${Lists} s=${s} tab=${list} setTab=${setList} onClose=${() => setPanel(null)} jump=${jump} edit=${m => setPop({ kind: 'mark', id: m.id })} goPage=${goPage} />`}
    ${panel === 'find' && html`<${Finder} s=${s} onClose=${() => setPanel(null)} still=${still} />`}
    ${panel !== 'find' && s.hits.value.length > 0 && html`<${FindBar} s=${s} still=${still} open=${() => show('find', 1)} />`}
    ${!sel && !pop && s.trail.value.length > 0 && html`<${Trail} s=${s} still=${still} />`}
    ${sel && !pop && html`<${SelectBar} s=${s} sel=${sel} colour=${colour} annotate=${annotate} source=${source} find=${q => { s.find(q); show('find', 1); }} />`}
    ${menu && html`<${Menu} at=${menu} items=${items} onClose=${() => setMenu(null)} />`}
    ${pop && html`<${Cards} s=${s} pop=${pop} setPop=${setPop} jump=${jump} source=${source} leave=${leave} />`}
    ${!hinted('reader') && html`<${FirstHint} s=${s} />`}</div>`;
}
const Tool = ({ icon, label, on, ...rest }) => html`<button type="button" class=${cx('tool', on && 'on')} aria-pressed=${!!on} title=${label} ...${rest}><${Icon} name=${icon} size="23" /><span>${label}</span></button>`;
let originalView = null; function useOriginal(needed) { const [v, set] = useState(() => originalView); useEffect(() => { if (needed && !v) import('./original.js').then(m => { originalView = m.Original; set(() => m.Original); }, e => { console.error(e); toast('The original view could not be loaded.', { kind: 'bad' }); }); }, [needed]); return v; }

function FirstHint({ s }) { const [on, set] = useState(false); useEffect(() => { const t = setTimeout(() => set(true), 900); return () => clearTimeout(t); }, []); if (!on) return null; const pages = s.look.value.layout.flow === 'pages', shut = () => hint('reader'); return html`<div class="veil hint-veil" onClick=${shut}><div class="hint-card" role="dialog" aria-label="How to read here"><h2>The page is yours</h2><ul><li><${Icon} name="hand" />${fine() ? 'Click' : 'Tap'} the middle of the page to call the controls, and again to send them away.</li><li><${Icon} name=${pages ? 'pages' : 'scroll'} />${pages ? (fine() ? 'Turn pages with the arrow keys, the wheel, or a click at the side.' : 'Swipe, or tap at the side, to turn the page.') : 'Scroll as you like. The place is kept.'}</li><li><${Icon} name="marker" />${fine() ? 'Select' : 'Press and hold'} words to highlight them or to write a note.</li><li><${Icon} name="type" />Everything about the page can be changed under Appearance.</li></ul><${Btn} kind="primary" autofocus onClick=${shut}>Begin reading<//></div></div>`; }

/* ---------- where we are ---------- */
const pageLabel = (s, p) => { if (s.surface && s.surface.kind === 'pages' && p.total) return `${p.page} of ${p.total}`; const g = s.book.pageAt(p); return g && g.n ? `p. ${g.n}` : `${Math.round(p.frac * 100)} %`; };
const left = m => m < 1 ? 'less than a minute' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`;
function Whereabouts({ s }) { const p = s.place.value, part = s.book.partAt(p.at + 1); return html`<span>${part && part.title && part.title !== s.doc.value.title ? part.title : s.doc.value.author || ''}</span>`; }

const CYCLE = ['page', 'percent', 'chapter', 'book'];
/** The quiet line at the foot of the page. A touch changes what it says. */
function Strip({ s, look }) {
  const ref = useRef(), p = s.place.value, L = look.layout, B = s.book, pages = L.flow === 'pages', what = CYCLE[ui.value.strip || 0], part = B.partAt(p.at + 1); useLayoutEffect(() => { dress(ref.current, look.page); }, [look.page]);
  const g = B.pageAt(p), say = what === 'page' ? (g && g.n ? `Page ${g.n}` : `${Math.round(p.frac * 100)} %`) : what === 'percent' ? `${Math.round(p.frac * 100)} %` : what === 'chapter' ? (s.minutesTo(part.at1) < .5 ? 'End of the chapter' : `${left(s.minutesTo(part.at1))} left in chapter`) : p.frac >= 1 ? 'The end' : `${left(s.minutesTo(B.chars))} left in book`;
  return html`<div class="edges" ref=${ref} data-flow=${L.flow}><i class="lid"></i><div class="strip" data-kind=${L.progress} data-flow=${L.flow}>${L.progress === 'folio' && !pages && html`<button type="button" title="Show something else" onClick=${() => ui.set({ strip: ((ui.peek().strip || 0) + 1) % 4 })}>${say}</button>`}${L.progress === 'line' && html`<i class="line" style=${`--f:${p.frac}`}></i>`}${L.progress === 'ribbon' && html`<i class="silk" style=${`--f:${p.frac}`}></i>`}</div></div>`;
}

function Scrubber({ s, still }) {
  const p = s.place.value, B = s.book, [drag, setDrag] = useState(null), f = drag ?? p.frac, at = f * (B.chars - 1), part = B.partAt(at + 1), pos = drag === null ? p : { ...B.posAt(at), at, frac: f }, g = B.pageAt(pos), where = drag === null ? pageLabel(s, p) : g && g.n ? `p. ${g.n}` : `${Math.round(f * 100)} %`;
  const land = v => { setDrag(null); if (!s.surface) return; still(1400); s.leaveTrail(); s.toFrac(v); }, rest = part ? s.minutesTo(part.at1) : 0;
  return html`<div class=${cx('scrub', drag !== null && 'dragging')} dir=${B.rtl ? 'rtl' : 'ltr'}><${IconBtn} icon=${B.rtl ? 'right' : 'left'} size="19" label="Previous chapter" onClick=${() => { still(); s.toPart(-1); }} /><div class="track">${drag !== null && html`<div class="bubble" style=${`--f:${f}`} dir="auto"><strong>${part.title || s.doc.value.title}</strong><span>${where}</span></div>`}
    <div class="ticks" aria-hidden="true">${B.parts.length < 90 && B.parts.slice(1).map(q => html`<i style=${`inset-inline-start:${(q.at0 / B.chars * 100).toFixed(2)}%`}></i>`)}</div><input type="range" min="0" max="1" step="0.0005" value=${f} style=${`--k:${f * 100}%`} aria-label="Place in the document" aria-valuetext=${`${where}, ${part.title || ''}`} onInput=${e => { still(4000); setDrag(+e.target.value); }} onChange=${e => land(+e.target.value)} /></div><${IconBtn} icon=${B.rtl ? 'left' : 'right'} size="19" label="Next chapter" onClick=${() => { still(); s.toPart(1); }} />
    <div class="scrub-info" dir="ltr"><span>${where}${!/%/.test(where) ? ` · ${Math.round(f * 100)} %` : ''}</span><span>${drag === null && (p.frac >= 1 ? 'The end' : `${left(rest)} left in ${B.parts.length > 1 ? 'chapter' : 'text'}`)}</span></div></div>`;
}
function Trail({ s, still }) { const l = s.trail.value, p = l.at(-1), [gone, setGone] = useState(null); useEffect(() => { const t = setTimeout(() => setGone(p), 22000); return () => clearTimeout(t); }, [p]); if (gone === p) return null; const g = s.book.pageAt(p); return html`<div class="trail"><button type="button" onClick=${() => { still(); s.back(); }}><${Icon} name="undo" size="17" />Back to ${g && g.n ? `p. ${g.n}` : `${Math.round(p.at / s.book.chars * 100)} %`}</button><${IconBtn} icon="close" size="15" label="Stay here" onClick=${() => { s.trail.value = []; }} /></div>`; }

/* ---------- words that are selected ---------- */
function SelectBar({ s, sel, colour, annotate, source, find }) {
  const ref = useRef(), [down, setDown] = useState(false), low = !fine(); void s.place.value;
  useEffect(() => { const d = e => { if (!ref.current || !ref.current.contains(e.target)) setDown(e.pointerType === 'mouse'); }, u = () => { setDown(false); setTimeout(() => { s.holdSel = false; }, 60); }; addEventListener('pointerdown', d, true); addEventListener('pointerup', u, true); return () => { removeEventListener('pointerdown', d, true); removeEventListener('pointerup', u, true); s.holdSel = false; }; }, []);
  useLayoutEffect(() => { if (low || !ref.current) return; const now = s.selected() || sel, r = now.rect, b = ref.current.getBoundingClientRect(), x = Math.max(8, Math.min(innerWidth - b.width - 8, (r.left + r.right) / 2 - b.width / 2)), y = r.top - b.height - 12 > 8 ? r.top - b.height - 12 : Math.min(innerHeight - b.height - 8, r.bottom + 12); ref.current.style.cssText = `left:${x}px;top:${y}px`; });
  const text = s.book.slice(sel.a, sel.z), cite = [s.doc.value.author, s.doc.value.title, (g => g && g.n ? `p. ${g.n}` : '')(s.book.pageAt(sel.a))].filter(Boolean).join(', ');
  return html`<div class=${cx('select-bar', low && 'low')} ref=${ref} role="toolbar" aria-label="Selected words" hidden=${down} onPointerDown=${e => { s.holdSel = true; if (e.pointerType === 'mouse') e.preventDefault(); }} onMouseDown=${e => e.preventDefault()}><${Inks} value=${null} label="Highlight" onPick=${c => colour(c)} /><span class="split"></span><${IconBtn} icon="underline" label="Underline" onClick=${() => colour(ui.peek().ink || 'madder', 'ul')} /><${IconBtn} icon="pencil" label="Write a note" onClick=${annotate} /><${IconBtn} icon="copy" label="Copy" onClick=${async () => { const ok = await copyText(text); getSelection().removeAllRanges(); s.sel.value = null; toast(ok ? 'Copied' : 'Copying is not allowed here', ok ? { action: 'With source', run: () => copyText(`“${text.replace(/\s+/g, ' ')}” (${cite})`).then(() => toast('Copied with its source')) } : {}); }} />${text.length < 80 && html`<${IconBtn} icon="search" label="Find in the document" onClick=${() => { getSelection().removeAllRanges(); s.sel.value = null; find(text); }} />`}<${IconBtn} icon="compare" label="Compare with the original" onClick=${() => { const p = sel.a; getSelection().removeAllRanges(); s.sel.value = null; source(p); }} /></div>`;
}

/* ---------- contents, bookmarks, highlights ---------- */
function Lists({ s, tab, setTab, onClose, jump, edit, goPage }) {
  const ref = useRef(), drag = useDrag(ref, onClose), B = s.book, all = s.marks.value, bms = all.filter(m => m.kind === 'bm'), hls = all.filter(m => m.kind === 'hl'), t = tab;
  return html`<aside class="panel lists" ref=${ref} role="dialog" aria-label="Contents, bookmarks and highlights"><header class="panel-head" ...${drag}><span class="handle" aria-hidden="true"></span><div class="tabs" role="tablist">${[['contents', 'Contents'], ['bookmarks', 'Bookmarks', bms.length], ['marks', 'Notes', hls.length]].map(([k, l, n]) => html`<button type="button" role="tab" aria-selected=${k === t} class=${k === t ? 'on' : ''} onClick=${() => setTab(k)}>${l}${n ? html`<sup>${n}</sup>` : ''}</button>`)}</div><${IconBtn} icon="close" label="Close" onClick=${onClose} /></header><div class="panel-scroll">
    ${t === 'contents' ? html`<${Contents} s=${s} jump=${jump} goPage=${goPage} />` : t === 'bookmarks' ? (bms.length ? html`<div class="mark-list">${bms.map(m => html`<${MarkLine} key=${m.id} mark=${m} place=${placeOf(B, m)} onGo=${() => jump(m.a)} />`)}</div>` : html`<${Empty} icon="ribbon" title="No bookmarks yet">The ribbon at the top of the page places one.<//>`) : html`<${MarkList} s=${s} list=${hls} jump=${jump} edit=${edit} />`}</div></aside>`;
}
const placeOf = (B, m) => { if (m.adrift) return ''; const g = B.pageAt(m.a); return g && g.n ? `p. ${g.n}` : `${Math.round((m.at || 0) / B.chars * 100)} %`; };
export const Empty = ({ icon, title, children }) => html`<div class="empty"><${Icon} name=${icon} size="34" /><h3>${title}</h3><p>${children}</p></div>`;

function Contents({ s, jump, goPage }) {
  const B = s.book, [q, setQ] = useState(''), here = B.tocAt(s.place.value.at), ref = useRef(), list = B.toc.length ? B.toc : B.parts.filter(p => p.title).map((p, i) => ({ i, t: p.title, l: 1, b: p.b0, o: 0, at: p.at0 })), top = Math.min(...list.map(t => t.l || 1));
  useLayoutEffect(() => { const e = ref.current && ref.current.querySelector('.here'); if (e) e.scrollIntoView({ block: 'center' }); }, []); const fold = q ? list.filter(t => t.t.toLowerCase().includes(q.toLowerCase())) : list;
  return html`<div class="toc-tools">${list.length > 30 && html`<label class="find-field"><${Icon} name="search" size="18" /><input type="search" placeholder="Find a chapter" value=${q} onInput=${e => setQ(e.target.value)} /></label>`}<${Btn} icon="page" onClick=${goPage}>Go to page …<//></div>
    ${list.length ? html`<ol class="toc" ref=${ref} dir=${B.rtl ? 'rtl' : 'ltr'}>${fold.map(t => { const g = B.pageAt({ b: t.b, o: t.o || 0 }); return html`<li key=${t.i} class=${cx('toc-item', `d${Math.min(4, (t.l || 1) - top)}`, B.toc.length > 0 && t.i === here && 'here')}><button type="button" aria-current=${t.i === here ? 'location' : undefined} onClick=${() => jump({ b: t.b, o: t.o || 0 }, { flash: false })}><span class="t">${t.t}</span><span class="dots" aria-hidden="true"></span><span class="n">${g && g.n ? g.n : `${Math.round(t.at / B.chars * 100)} %`}</span></button></li>`; })}</ol>` : html`<${Empty} icon="contents" title="No headings were found">You can still move by page, by percentage, or by searching.<//>`}`;
}
function MarkList({ s, list, jump, edit }) {
  const [c, setC] = useState(null), [q, setQ] = useState(''), used = COLOURS.filter(x => list.some(m => m.c === x)), f = list.filter(m => (!c || (c === 'noted' ? m.n : m.c === c)) && (!q || `${m.q} ${m.n || ''} ${(m.tags || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))); let part = null;
  if (!list.length) return html`<${Empty} icon="marker" title="Nothing highlighted yet">Select a passage to colour it or to write beside it. Your notes from every book also gather in the Notebook.<//>`;
  return html`<div class="toc-tools">${list.length > 6 && html`<label class="find-field"><${Icon} name="search" size="18" /><input type="search" placeholder="Search your notes" value=${q} onInput=${e => setQ(e.target.value)} /></label>`}<div class="chips">${used.length > 1 && used.map(x => html`<button type="button" class=${cx('chip ink', x, c === x && 'on')} aria-pressed=${c === x} onClick=${() => setC(c === x ? null : x)}>${COLOUR_NAMES[x]}</button>`)}${list.some(m => m.n) && html`<button type="button" class=${cx('chip', c === 'noted' && 'on')} aria-pressed=${c === 'noted'} onClick=${() => setC(c === 'noted' ? null : 'noted')}>With a note</button>`}</div></div>
    <div class="mark-list">${f.map(m => { const p = m.adrift ? null : s.book.partAt(m.at + 1), head = p && p.title && p.title !== part && (part = p.title); return html`${head && html`<h4 class="mark-part">${head}</h4>`}<${MarkLine} key=${m.id} mark=${m} place=${placeOf(s.book, m)} onGo=${() => m.adrift ? toast('This passage was not found again after the text was read anew.') : jump(m.a)} onEdit=${() => edit(m)} />`; })}${!f.length && html`<p class="quiet">Nothing matches.</p>`}</div>`;
}

/* ---------- finding ---------- */
function Finder({ s, onClose, still }) {
  const ref = useRef(), field = useRef(), drag = useDrag(ref, onClose), [q, setQ] = useState(s.query.value), [words, setWords] = useState(false), [more, setMore] = useState(120), hits = s.hits.value, t = useRef(); let part = null;
  useLayoutEffect(() => { if (field.current) { field.current.focus({ preventScroll: true }); field.current.select(); } }, []);          // at once: the next key already belongs to the field
  const run = (v, w) => { clearTimeout(t.current); setMore(120); t.current = setTimeout(() => s.find(v, { words: w }), 160); };
  return html`<aside class="panel finder" ref=${ref} role="dialog" aria-label="Search in the document"><header class="panel-head" ...${drag}><span class="handle" aria-hidden="true"></span><label class="find-field"><${Icon} name="search" size="19" /><input ref=${field} type="search" value=${q} placeholder="Search in this document" enterkeyhint="search" autocomplete="off" autocapitalize="off" onInput=${e => { setQ(e.target.value); run(e.target.value, words); }} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); still(); s.step(e.shiftKey ? -1 : 1); if (!fine()) { field.current.blur(); onClose(); } } }} /></label><${IconBtn} icon="close" label="Close" onClick=${onClose} /></header>
    <div class="find-row"><span role="status">${s.searching.value ? 'Searching …' : q.trim().length < 2 ? 'Accents and capitals make no difference.' : hits.length ? `${hits.length >= 2000 ? 'More than ' : ''}${plural(hits.length, 'passage')}` : 'Nothing found'}</span><label class="tick"><input type="checkbox" checked=${words} onChange=${e => { setWords(e.target.checked); run(q, e.target.checked); }} />Whole words</label></div>
    <div class="panel-scroll"><ol class="hits">${hits.slice(0, more).map(h => { const p = s.book.partAt(h.at + 1), x = s.book.excerpt(h, 46), g = s.book.pageAt({ b: h.b, o: h.o }), head = p && p.title && p.title !== part && (part = p.title); return html`${head && html`<li class="mark-part">${head}</li>`}<li key=${h.i}><button type="button" class=${h.i === s.hit.value ? 'on' : ''} onClick=${() => { still(); s.showHit(h.i); if (narrow()) onClose(); }}><span dir="auto">${x.before}<b>${x.hit}</b>${x.after}</span><small>${g && g.n ? `p. ${g.n}` : `${Math.round(h.at / s.book.chars * 100)} %`}</small></button></li>`; })}</ol>${hits.length > more && html`<div class="row center"><${Btn} onClick=${() => setMore(more + 200)}>Show more<//></div>`}</div></aside>`;
}
const FindBar = ({ s, still, open }) => html`<div class="find-bar" role="toolbar" aria-label="Search results"><button type="button" class="find-term" onClick=${open}>“${s.query.value}”</button><span>${s.hit.value >= 0 ? `${s.hit.value + 1} of ${s.hits.value.length}` : s.hits.value.length}</span><${IconBtn} icon="up" size="19" label="Previous" onClick=${() => { still(); s.step(-1); }} /><${IconBtn} icon="down" size="19" label="Next" onClick=${() => { still(); s.step(1); }} /><${IconBtn} icon="close" size="17" label="End the search" onClick=${() => s.clearFind()} /></div>`;

/* ---------- cards over the page ---------- */
export function Pop({ at, onClose, label, children, cls }) {
  const ref = useRef(), low = !at || innerWidth < 640;
  useLayoutEffect(() => { const e = ref.current, from = document.activeElement; if (!low) { const r = e.getBoundingClientRect(), x = Math.max(10, Math.min(innerWidth - r.width - 10, (at.left + at.right) / 2 - r.width / 2)), below = at.bottom + 10 + r.height < innerHeight - 10, y = below ? at.bottom + 10 : Math.max(10, at.top - r.height - 10); e.style.cssText = `left:${x}px;top:${y}px`; } if (!e.contains(document.activeElement)) e.focus({ preventScroll: true }); return () => { if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); }; }, []);
  return html`<div class="veil" onClick=${e => { if (e.target === e.currentTarget) onClose(); }}><div class=${cx('pop', low && 'low', cls)} ref=${ref} role="dialog" aria-label=${label} tabindex="-1">${children}</div></div>`;
}
function Cards({ s, pop, setPop, jump, source, leave }) {
  const shut = () => { setPop(null); if (s.surface) s.surface.focus(); };
  switch (pop.kind) {
    case 'note': return html`<${NoteCard} key=${pop.id} s=${s} pop=${pop} shut=${shut} jump=${jump} />`;
    case 'mark': { const m = s.marks.value.find(x => x.id === pop.id); if (!m) return null; const g = s.book.pageAt(m.a); return html`<${Pop} key=${m.id} at=${pop.at} onClose=${shut} label="Highlight" cls="pop-mark">${!pop.at && html`<blockquote class="pop-quote" dir="auto">${m.q}</blockquote>`}<${MarkCard} mark=${m} write=${pop.write} onClose=${shut} cite=${[s.doc.value.author, s.doc.value.title, g && g.n ? `p. ${g.n}` : ''].filter(Boolean).join(', ')} /><footer class="pop-foot"><button type="button" class="link" onClick=${() => source(m.a)}>Compare with the original</button><${Btn} kind="primary" onClick=${shut}>Done<//></footer><//>`; }
    case 'picture': return html`<${Lightbox} s=${s} b=${pop.b} src=${pop.src} onClose=${shut} source=${source} />`;
    case 'end': return html`<${Pop} onClose=${shut} label="The end" cls="pop-end"><${End} s=${s} shut=${shut} leave=${leave} /><//>`;
    case 'details': return html`<${Details} id=${s.id} open=${pop.open} model=${s.model} onClose=${shut} onPage=${i => { shut(); const p = s.book.pagePos(i); if (p) { source(p); } }} onGone=${leave} />`;
    case 'keys': return html`<${Keys} onClose=${shut} />`;
  } return null;
}
function NoteCard({ s, pop, shut, jump }) {
  const [id, setId] = useState(pop.id), n = s.book.notes[id], ids = useMemo(() => s.noteOrder ||= (() => { const l = []; for (const b of s.book.blocks) if (b.h && b.h.includes('class="nr"')) for (const m of b.h.matchAll(/<a class="nr" data-n="([^"]+)"/g)) if (!l.includes(m[1])) l.push(m[1]); return l; })(), []), i = ids.indexOf(id);
  const click = e => { const a = e.target.closest('a'); if (!a) return; if (a.classList.contains('cr')) { e.preventDefault(); shut(); jump({ b: +a.dataset.b, o: +a.dataset.o || 0 }); } else if (a.classList.contains('nr')) { e.preventDefault(); setId(a.dataset.n); } };
  const body = n && n.h ? n.h.replace(/<a class="nr" data-n="([^"]+)"><\/a>/g, (m, x) => `<a class="nr" data-n="${x}" data-l="${(s.book.notes[x] || {}).n || '*'}" href="#"></a>`).replace(/<a href="/g, '<a target="_blank" rel="noopener noreferrer" href="').replace(/<i class="pg"[^>]*><\/i>/g, '') : '';
  return html`<${Pop} at=${pop.at} onClose=${shut} label=${`Note ${n ? n.n : ''}`} cls="pop-note"><div class="note-text" dir=${s.book.rtl ? 'rtl' : 'auto'} lang=${s.book.lang} ref=${e => e && dressNote(e, s)} onClick=${click}><b class="note-n">${n ? n.n : '*'}</b><div dangerouslySetInnerHTML=${{ __html: body || '<i>The text of this note is not contained in the file.</i>' }}></div></div>
    <footer class="pop-foot">${ids.length > 1 && html`<span class="pair"><${IconBtn} icon="left" size="18" label="Previous note" disabled=${i <= 0} onClick=${() => setId(ids[i - 1])} /><${IconBtn} icon="right" size="18" label="Next note" disabled=${i < 0 || i >= ids.length - 1} onClick=${() => setId(ids[i + 1])} /></span>`}<span class="grow"></span>${n && n.b !== undefined && html`<button type="button" class="link" onClick=${() => { shut(); jump({ b: n.b, o: 0 }); }}>Go to the notes</button>`}<${IconBtn} icon="copy" size="18" label="Copy the note" onClick=${async e => { const t = e.currentTarget.closest('.pop').querySelector('.note-text > div').textContent; toast(await copyText(t) ? 'Note copied' : 'Copying is not allowed here'); }} /><${IconBtn} icon="close" size="18" label="Close" onClick=${shut} /></footer><//>`;
}
/** A note is set in the face and the colours of the page it belongs to. */
function dressNote(e, s) { const l = s.look.peek(), from = s.host && s.host.querySelector('.page'); dress(e.closest('.pop'), l.page); if (from) for (const k of ['--ff', '--fw']) e.style.setProperty(k, from.style.getPropertyValue(k)); e.style.setProperty('--fs', Math.max(15, Math.min(20, parseFloat(from ? from.style.getPropertyValue('--fs') : 17) * .92)) + 'px'); }

function Lightbox({ s, b, src, onClose, source }) {
  const [url, setUrl] = useState(src), ref = useRef(), z = useRef({ k: 1, x: 0, y: 0 }), block = s.book.blocks[b] || {}, next = s.book.blocks[b + 1], cap = next && next.k === 'cap' ? s.book.text(b + 1) : block.alt || '';
  useEffect(() => { if (block.c) s.pics.crop(b, 2400).then(setUrl, () => {}); }, []);
  const put = () => { const { k, x, y } = z.current; if (ref.current) ref.current.style.transform = `translate(${x}px, ${y}px) scale(${k})`; }, zoom = (f, cx0, cy0) => { const v = z.current, k = Math.max(1, Math.min(8, v.k * f)), r = ref.current.parentElement.getBoundingClientRect(), px = (cx0 ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy0 ?? r.top + r.height / 2) - r.top - r.height / 2; v.x = px - (px - v.x) * k / v.k; v.y = py - (py - v.y) * k / v.k; v.k = k; if (k === 1) v.x = v.y = 0; put(); };
  const pts = useRef(new Map()), start = useRef(null), down = e => { e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, e); start.current = { ...z.current, d: gap(), px: e.clientX, py: e.clientY, moved: false }; }, gap = () => { const l = [...pts.current.values()]; return l.length > 1 ? Math.hypot(l[0].clientX - l[1].clientX, l[0].clientY - l[1].clientY) : 0; };
  const move = e => { if (!pts.current.has(e.pointerId)) return; const old = pts.current.get(e.pointerId), d0 = gap(); pts.current.set(e.pointerId, e); const l = [...pts.current.values()]; if (l.length > 1) { const d1 = gap(); if (d0) zoom(d1 / d0, (l[0].clientX + l[1].clientX) / 2, (l[0].clientY + l[1].clientY) / 2); start.current.moved = true; } else { const v = z.current; if (Math.hypot(e.clientX - start.current.px, e.clientY - start.current.py) > 6) start.current.moved = true; if (v.k > 1) { v.x += e.clientX - old.clientX; v.y += e.clientY - old.clientY; put(); } } }, up = e => { pts.current.delete(e.pointerId); if (!pts.current.size && !start.current.moved && e.type === 'pointerup') { if (z.current.k > 1) { z.current = { k: 1, x: 0, y: 0 }; put(); } else zoom(2.5, e.clientX, e.clientY); } };
  return html`<${Sheet} title="Picture" cls="lightbox" onClose=${onClose} head=${html`<p class="lightbox-cap">${cap.slice(0, 220)}</p>`}><div class="light-stage" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onWheel=${e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0016), e.clientX, e.clientY); }}>${url ? html`<img ref=${ref} class=${block.c && block.why !== 'plate' ? 'cut-out' : ''} src=${url} alt=${block.alt || cap} draggable="false" />` : html`<p>Loading …</p>`}</div><div class="light-tools"><${IconBtn} icon="minus" label="Smaller" onClick=${() => zoom(1 / 1.5)} /><${IconBtn} icon="plus" label="Larger" onClick=${() => zoom(1.5)} />${block.s && html`<${IconBtn} icon="original" label="Show in the original" onClick=${() => { onClose(); source({ b, o: 0 }); }} />`}</div><//>`;
}

/* ---------- the end ---------- */
function End({ s, shut, leave = () => go(before.value.startsWith('book') ? 'home' : before.value) }) {
  const d = s.doc.value, done = !!(d && d.finishedAt), secs = (secondsFor.value.get(s.id) || 0) + (s.track ? s.track.secs : 0), n = s.marks.value.filter(m => m.kind === 'hl').length, next = nextOf(d); if (!d) return null;
  return html`<div class="the-end"><div class="end-orn" aria-hidden="true">${'\ue012'}</div><p class="end-word">Here ends</p><h2>${d.title}</h2>${d.author && html`<p class="end-by">${d.author}</p>`}<p class="end-info">${[secs > 90 && `${span(secs)} of reading`, n && plural(n, 'passage') + ' marked', done && `finished ${when(d.finishedAt)}`].filter(Boolean).join(' · ')}</p>
    <div class="end-row">${done ? html`<${Btn} icon="refresh" onClick=${() => { unfinish(s.id); shut && shut(); s.jump({ b: 0, o: 0 }, { flash: false, quietly: true }); }}>Read it again<//>` : html`<${Btn} kind="primary" icon="check" onClick=${() => patch(s.id, { finishedAt: Date.now() })}>Mark as finished<//>`}<${Btn} icon="books" onClick=${leave}>To the library<//>${next && html`<${Btn} icon="next" onClick=${() => { shut && shut(); openBook(next.id); }}>Next: ${next.title.length > 40 ? next.title.slice(0, 38) + '…' : next.title}<//>`}</div></div>`;
}
/** What comes next: the following unread document of the same collection, in the order it was added. */
function nextOf(d) { if (!d || !(d.cols || []).length) return null; const l = shelfDocs.value.filter(x => usable(x) && (x.cols || []).some(c => d.cols.includes(c))).sort((a, b) => a.addedAt - b.addedAt), i = l.findIndex(x => x.id === d.id); return l.slice(i + 1).find(x => statusOf(x) !== 'finished') || null; }

const KEYS = [['← →', 'Turn the page'], ['Space, Page down', 'Onwards'], ['[ and ]', 'Previous and next chapter'], ['Home, End', 'Beginning and end'], ['c', 'Contents'], ['n', 'Highlights and notes'], ['a', 'Appearance'], ['/', 'Search in the document'], ['b', 'Bookmark'], ['g', 'Go to page'], ['+ and −', 'Larger and smaller type'], ['o', 'Original document'], ['v', 'Side by side'], ['l', 'Lights on or off'], ['f', 'Full screen'], ['Alt ←', 'Back to where you were'], ['Esc', 'Close, or show and hide the bars']];
export const Keys = ({ onClose }) => html`<${Sheet} title="Keyboard shortcuts" onClose=${onClose}><dl class="keys">${KEYS.map(([k, t]) => html`<div><dt>${k.split(/(, | and )/).map(x => /^(, | and )$/.test(x) ? x : html`<kbd>${x}</kbd>`)}</dt><dd>${t}</dd></div>`)}</dl><//>`;

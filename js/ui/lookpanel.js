/* The typography panel: presets, type, layout and page. It changes the settings; the page follows at once. */
import { html, cx, useState, useRef, useEffect } from './h.js';
import { Icon } from './icons.js';
import { Slider, Choice, Switch, Colour, IconBtn, Btn, Section, ask, toast, useDrag, Menu } from './parts.js';
import { type, layout, page, night, pageStore, pageNow, dark, presets, papers, faces, toggleLights } from './state.js';
import { FACES } from '../data/fonts.js';
import { TYPE, LAYOUT, ALIGN, HEADS, QUOTES, TURNS, PROGRESS, PAGENO, PAGES, TEXTURES, FRAMES, OPENINGS, DROPS, DIVIDERS, DENSITY, PRESETS } from '../data/looks.js';
import { faceOf, stack, contrast, dress, isDark } from '../reader/look.js';
import { computed } from './h.js';
import { addFaces, FONT_FILES } from './faces.js';
import { patch } from '../store/library.js';

const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));
const LAY = ['flow', 'width', 'mx', 'my', 'turn', 'progress', 'pageno'];
const matches = (a, b) => Object.keys(b).every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));

/** The look of one document: the general settings, with its own on top. */
export const lookOf = doc => computed(() => { void faces.list.value; const o = (doc.value && doc.value.look) || {}, p = o.page ? { ...page.value, ...o.page } : pageNow.value; return { type: { ...type.value, ...o.type }, layout: { ...layout.value, ...o.layout }, page: dark.value && !isDark(p.paper) ? night.value : p }; });

/** Where changes go: to the general settings, or to this one document if it has a look of its own. */
export function writer(session) {
  const d = session && session.doc.value, own = d && d.look, to = (part, store) => ({
    value: own && own[part] ? { ...store.value, ...own[part] } : store.value,
    set: change => own ? patch(session.id, x => ({ look: { ...x.look, [part]: { ...store.peek(), ...(x.look && x.look[part]), ...change } } })) : store.set(change),
    replace: v => own ? patch(session.id, x => ({ look: { ...x.look, [part]: v } })) : store.replace(v),
  });
  const nightly = own && own.page && dark.value && !isDark(own.page.paper);        // a light page of its own gives way to the night page when the lights are off
  return { own: !!own, type: to('type', type), layout: to('layout', layout), page: nightly ? { value: night.value, set: night.set, replace: night.replace } : to('page', pageStore.value) };
}

export function LookPanel({ session, tab, setTab, onClose }) {
  const [peek, setPeek] = useState(false), ref = useRef(), drag = useDrag(ref, onClose), w = writer(session);
  useEffect(() => { ref.current.querySelector('.panel-scroll').scrollTop = 0; }, [tab]);
  const tabs = [['presets', 'Presets'], ['type', 'Type'], ['layout', 'Layout'], ['page', 'Page']];
  return html`<aside class=${cx('panel look-panel', peek && 'peek')} ref=${ref} role="dialog" aria-label="Appearance of the page">
    <header class="panel-head" ...${drag}><span class="handle" aria-hidden="true"></span><div class="tabs" role="tablist">${tabs.map(([k, l]) => html`<button type="button" role="tab" aria-selected=${k === tab} class=${k === tab ? 'on' : ''} onClick=${() => setTab(k)}>${l}</button>`)}</div><${IconBtn} icon="close" label="Close" onClick=${onClose} /></header>
    <div class="panel-scroll">${tab === 'presets' ? html`<${PresetTab} w=${w} />` : tab === 'type' ? html`<${TypeTab} w=${w} peek=${setPeek} session=${session} />` : tab === 'layout' ? html`<${LayoutTab} w=${w} peek=${setPeek} session=${session} />` : html`<${PageTab} w=${w} peek=${setPeek} />`}
      ${session && html`<${Section} cls="scope"><${Switch} label="Only this document" note=${w.own ? 'These settings belong to this document. Others keep theirs.' : 'Give this document an appearance of its own.'} on=${w.own} onChange=${on => { const was = session.doc.peek().look; if (on) patch(session.id, { look: { type: type.peek(), layout: layout.peek(), page: pageStore.peek().peek() } }); else { patch(session.id, { look: undefined }); toast('Back to the general appearance', { undo: () => patch(session.id, { look: was }) }); } }} /><//>`}</div></aside>`;
}

/* ---------- presets ---------- */
export function PresetTab({ w }) {
  const [menu, setMenu] = useState(null), now = { ...w.layout.value }, on = p => matches(w.type.value, p.type) && matches(now, pick(p.layout, LAY.filter(k => k in p.layout)));
  const wear = p => { w.type.replace({ ...p.type, arab: w.type.value.arab }); w.layout.set(p.layout); };
  const save = async () => { const name = await ask({ title: 'Save this typography', text: 'Type, spacing and layout as they are now.', field: 'Name', value: '', yes: 'Save' }); if (name) { await presets.put({ name: name.trim(), type: w.type.value, layout: pick(w.layout.value, LAY) }); toast(`“${name.trim()}” saved`); } };
  const Card = ({ p, mine }) => { const f = faceOf(p.type.face); return html`<div class=${cx('preset', on(p) && 'on')}><button type="button" class="preset-go" aria-pressed=${on(p)} onClick=${() => wear(p)}><span class="preset-sample" style=${`font-family:${stack(f)};font-size:${17 * Math.max(.86, Math.min(1.18, (.462 / f.xh) ** .72))}px;line-height:${p.type.lh};font-weight:${p.type.weight};text-align:${p.type.align === 'left' ? 'left' : 'justify'};text-indent:${Math.min(1.4, p.type.ind)}em`}>The house was quiet and the world was calm. The reader became the book.</span><strong>${p.name}</strong>${p.note && html`<small>${p.note}</small>`}</button>${mine && html`<${IconBtn} icon="more" label=${`Options for ${p.name}`} size="18" onClick=${e => setMenu({ p, at: e.currentTarget.getBoundingClientRect() })} />`}</div>`; };
  return html`${presets.list.value.length > 0 && html`<${Section} title="My presets"><div class="presets">${presets.list.value.map(p => html`<${Card} key=${p.id} p=${p} mine />`)}</div><//>`}
    <${Section} title=${presets.list.value.length ? 'From the house' : ''}><div class="presets">${PRESETS.map(p => html`<${Card} key=${p.id} p=${p} />`)}</div><//>
    <div class="row center"><${Btn} icon="plus" onClick=${save}>Save what I have now<//></div>
    ${menu && html`<${Menu} at=${menu.at} onClose=${() => setMenu(null)} items=${[{ icon: 'refresh', label: 'Replace with what I have now', run: () => presets.put({ ...menu.p, type: w.type.value, layout: pick(w.layout.value, LAY) }).then(() => toast('Preset updated')) }, { icon: 'pencil', label: 'Rename', run: async () => { const n = await ask({ title: 'Rename the preset', field: 'Name', value: menu.p.name, yes: 'Rename' }); if (n) presets.put({ ...menu.p, name: n.trim() }); } }, null, { icon: 'trash', label: 'Delete', danger: true, run: () => presets.remove(menu.p.id).then(was => toast(`“${was.name}” deleted`, { undo: () => presets.put(was) })) }]} />`}`;
}

/* ---------- type ---------- */
const KINDS = [['serif', 'Serif'], ['sans', 'Sans'], ['display', 'Titles'], ['mine', 'Mine']];
export function FacePicker({ value, onPick, kinds = ['serif', 'sans', 'mine'], sample = 'Rag' }) {
  const all = [...FACES, ...faces.list.value.map(f => faceOf(f.id)).filter(Boolean)], cur = all.find(f => f.id === value) || faceOf(value), [kind, setKind] = useState(faces.find(value) ? 'mine' : cur.kind), [busy, setBusy] = useState(false), file = useRef(), list = all.filter(f => kind === 'mine' ? faces.find(f.id) : f.kind === kind && !faces.find(f.id)), ref = useRef();
  useEffect(() => { const b = ref.current && ref.current.querySelector('.on'); if (b) b.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [kind]);
  const take = async fs => { if (!fs.length) return; setBusy(true); const r = await addFaces(fs).catch(e => ({ added: [], failed: [e.message] })); setBusy(false); if (r.failed.length) toast(r.failed.join(' '), { kind: 'bad', ms: 9000 }); const f = r.added.find(f => f.kind !== 'arabic'); if (f) onPick(f.id); else if (r.added.length) toast(`“${r.added[0].name}” is ready for Arabic and Persian texts.`); };
  return html`<div class="faces">${kinds.length > 1 && html`<div class="chips" role="tablist" aria-label="Kinds of type">${KINDS.filter(k => kinds.includes(k[0])).map(([k, l]) => html`<button type="button" role="tab" aria-selected=${k === kind} class=${cx('chip', k === kind && 'on')} onClick=${() => setKind(k)}>${l}</button>`)}</div>`}
    <div class="face-row" ref=${ref} role="radiogroup" aria-label="Typeface">${list.map(f => html`<button type="button" role="radio" aria-checked=${f.id === value} class=${cx('face', f.id === value && 'on')} onClick=${() => onPick(f.id)}><span class="face-sample" style=${`font-family:${stack(f)};font-size:${30 * Math.max(.8, Math.min(1.2, (.462 / f.xh) ** .72))}px`}>${f.kind === 'arabic' ? 'کتاب' : sample}</span><span class="face-name">${f.name}</span></button>`)}${kind === 'mine' && html`<button type="button" class="face add" disabled=${busy} onClick=${() => file.current.click()}><span class="face-sample"><${Icon} name=${busy ? 'refresh' : 'plus'} size="26" /></span><span class="face-name">${busy ? 'Reading …' : 'Add a font'}</span></button><input type="file" accept=${FONT_FILES} multiple hidden ref=${file} onChange=${e => { const fs = [...e.target.files]; e.target.value = ''; take(fs); }} />`}</div>${kind === 'mine' && !list.length && html`<p class="face-note">A .ttf, .otf, .woff or .woff2 file from this device. Regular, italic and bold can be chosen together.</p>`}
    ${cur.note && (kind !== 'mine' || list.length > 0) && html`<p class="face-note">${cur.note}</p>`}</div>`;
}
export function TypeTab({ w, peek, session }) {
  const t = w.type.value, set = w.type.set, script = session && session.book ? session.book.script : 'latn', f = script === 'arab' ? faceOf(t.arab) : faceOf(t.face), s = (k, more) => html`<${Slider} value=${t[k]} base=${TYPE[k]} onInput=${v => set({ [k]: v })} peek=${peek} ...${more} />`;
  return html`<${Section} title="Typeface">${script === 'arab' ? html`<${FacePicker} key="arab" value=${t.arab} onPick=${v => set({ arab: v })} kinds=${['arabic']} />` : html`<${FacePicker} key="latn" value=${t.face} onPick=${v => { const n = faceOf(v); set({ face: v, weight: Math.max(n.w[0], Math.min(n.w[1], t.weight)) }); }} />`}<//>
    <${Section} title="Size and spacing">
      ${s('size', { label: 'Size', min: 12, max: 40, step: .5, show: v => v })}
      ${f.w[1] > f.w[0] && s('weight', { label: 'Weight', min: f.w[0], max: Math.min(f.w[1], 700), step: f.fixed ? 100 : 10, show: v => v < 350 ? 'Light' : v < 440 ? 'Regular' : v < 550 ? 'Medium' : v < 650 ? 'Semibold' : 'Bold' })}
      ${s('lh', { label: 'Line height', min: 1.1, max: 2.4, step: .02, show: v => v.toFixed(2) })}
      ${script !== 'arab' && s('ls', { label: 'Letter spacing', min: -3, max: 12, step: .5, show: v => v ? (v > 0 ? '+' : '−') + Math.abs(v) + ' %' : 'Normal' })}
      ${s('ps', { label: 'Space between paragraphs', min: 0, max: 2, step: .05, show: v => v ? v.toFixed(2) + ' lines' : 'None' })}
      ${s('ind', { label: 'First-line indent', min: 0, max: 4, step: .1, show: v => v ? v.toFixed(1) + ' em' : 'None' })}<//>
    <${Section} title="Alignment"><${Choice} value=${t.align} options=${ALIGN.map(([v, l]) => [v, l, { auto: 'auto', justify: 'justify', left: 'alignleft', center: 'aligncenter' }[v]])} icons onChange=${v => set({ align: v })} /><p class="hint">${{ auto: 'Justified where the lines are long enough for even spacing, ragged where they are not.', justify: 'Both edges straight.', left: 'Even word spaces, uneven edge.', center: 'For poems and short pieces.' }[t.align]}</p>
      <${Switch} label="Hyphenation" note="Divides long words at line ends, following the language of the text." on=${t.hyph} onChange=${v => set({ hyph: v })} /><//>
    <${Section} title="Headings"><${Choice} value=${t.hstyle} options=${HEADS.map(([v, l]) => [v, l])} wrap onChange=${v => set({ hstyle: v })} /><p class="hint">${(HEADS.find(x => x[0] === t.hstyle) || [])[2]}.</p>
      ${s('hscale', { label: 'Size of headings', min: .7, max: 1.7, step: .02, show: v => Math.round(v * 100) + ' %' })}
      ${script === 'latn' && html`<label class="pick"><span>Typeface of headings</span><select value=${t.heads} onChange=${e => set({ heads: e.target.value })}><option value="same">Same as the text</option>${FACES.filter(x => ['serif', 'sans', 'display'].includes(x.kind)).map(x => html`<option value=${x.id}>${x.name}</option>`)}${faces.list.value.map(x => html`<option value=${x.id}>${x.name}</option>`)}</select></label>`}<//>
    <${Section} title="Quotations"><${Choice} value=${t.quote} options=${QUOTES} wrap onChange=${v => set({ quote: v })} /><//>
    <${Section} title="Fine points"><${Choice} label="Numerals" value=${t.figs} options=${[['old', 'Old style 1789'], ['lining', 'Lining 1789']]} onChange=${v => set({ figs: v })} /><${Switch} label="Ligatures" note="Joins letters such as fi and fl." on=${t.liga} onChange=${v => set({ liga: v })} />${script === 'latn' && html`<label class="pick"><span>Persian and Arabic passages</span><select value=${t.arab} onChange=${e => set({ arab: e.target.value })}>${FACES.filter(x => x.kind === 'arabic').map(x => html`<option value=${x.id}>${x.name}</option>`)}</select></label>`}<//>
    <div class="row center"><${Btn} icon="undo" onClick=${() => { const was = t; w.type.replace(TYPE); toast('Typography reset', { undo: () => w.type.replace(was) }); }}>Reset typography<//></div>`;
}

/* ---------- layout ---------- */
export function LayoutTab({ w, peek, session }) {
  const l = w.layout.value, set = w.layout.set, s = (k, more) => html`<${Slider} value=${l[k]} base=${LAYOUT[k]} onInput=${v => set({ [k]: v })} peek=${peek} ...${more} />`, m = session && session.surface && session.surface.m, printed = session && session.book && session.book.pages.length > 0;
  return html`<${Section} title="Movement"><${Choice} value=${l.flow} both options=${[['scroll', 'Scroll', 'scroll'], ['pages', 'Pages', 'pages']]} onChange=${v => set({ flow: v })} /><p class="hint">${l.flow === 'pages' ? 'Turn pages with a swipe, a tap at the side, or the arrow keys.' : 'One long page. The place is kept wherever you stop.'}</p>
      ${l.flow === 'pages' && html`<${Choice} label="Turning" value=${l.turn} options=${TURNS} onChange=${v => set({ turn: v })} /><${Choice} label="Facing pages" value=${l.spread} options=${[['auto', 'When there is room'], ['one', 'One page'], ['two', 'Two pages']]} wrap onChange=${v => set({ spread: v })} />`}<//>
    <${Section} title="Measure">
      ${s('width', { label: 'Text width', min: 32, max: 100, step: 1, show: v => `${v} letters` })}${m && !m.fits && html`<p class="hint">This screen has room for ${m.chars} letters in this size; the text uses all of it.</p>`}
      ${s('mx', { label: 'Side margins', min: 8, max: 120, step: 2, show: v => v + ' px' })}
      ${s('my', { label: 'Top and bottom margins', min: 8, max: 130, step: 2, show: v => v + ' px' })}<//>
    <${Section} title="Around the text"><${Choice} label="Progress" value=${l.progress} options=${PROGRESS} wrap onChange=${v => set({ progress: v })} />${l.flow === 'pages' && html`<${Switch} label="Running heads" note="The title or chapter above each page." on=${l.head} onChange=${v => set({ head: v })} />`}
      ${printed && html`<${Choice} label="Page numbers of the printed original" value=${l.pageno} options=${PAGENO} wrap onChange=${v => set({ pageno: v })} />`}<//>`;
}

/* ---------- page ---------- */
export function PaperChip({ p, on, onClick, name = p.name }) { return html`<button type="button" class=${cx('paper-chip', on && 'on')} aria-pressed=${on} title=${name} onClick=${onClick}><span class="paper-mini" ref=${e => e && dress(e, p)}><b>A</b>a</span><span>${name}</span></button>`; }
export function PageTab({ w, peek }) {
  const p = w.page.value, set = c => w.page.set({ ...c, ...(c.id === undefined ? { id: 'own' } : {}) }), [menu, setMenu] = useState(null), k = contrast(p.paper, p.ink), KEYS = ['paper', 'ink', 'accent', 'texture', 'tex', 'frame', 'opening', 'drop', 'lead', 'divider', 'density', 'tint'], is = x => matches(p, pick(x, KEYS));
  const save = async () => { const name = await ask({ title: 'Save this page', text: 'Its colours, paper and ornaments.', field: 'Name', yes: 'Save' }); if (name) { const v = await papers.put({ ...pick(p, KEYS), name: name.trim() }); w.page.set({ id: v.id }); toast(`“${name.trim()}” saved`); } };
  return html`${dark.value && !w.own && html`<div class="notice"><${Icon} name="moon" size="18" /><span>The lights are off, so you are changing the night page.</span><button type="button" onClick=${toggleLights}>Lights on</button></div>`}
    <${Section} title="Paper"><div class="papers">${papers.list.value.map(x => html`<div class="mine" key=${x.id}><${PaperChip} p=${{ ...PAGES[0], ...x }} on=${is(x)} onClick=${() => w.page.set({ ...pick(x, KEYS), id: x.id })} /><${IconBtn} icon="more" size="15" label=${`Options for ${x.name}`} onClick=${e => setMenu({ x, at: e.currentTarget.getBoundingClientRect() })} /></div>`)}${PAGES.map(x => html`<${PaperChip} key=${x.id} p=${x} on=${is(x)} onClick=${() => w.page.set(pick(x, ['id', ...KEYS]))} />`)}</div>
      <div class="colours"><${Colour} label="Paper" value=${p.paper} onInput=${v => set({ paper: v })} /><${Colour} label="Ink" value=${p.ink} onInput=${v => set({ ink: v })} /><${Colour} label="Accent" value=${p.accent} onInput=${v => set({ accent: v })} /></div>
      <p class=${cx('hint', k < 4.5 && 'bad')}>${k < 3 ? 'Paper and ink are too alike to read in comfort.' : k < 4.5 ? 'Soft contrast. Fine for a while in good light, tiring for long reading.' : k > 16 ? 'Very strong contrast.' : 'Comfortable contrast.'}</p>
      <${Choice} label="Texture" value=${p.texture} options=${TEXTURES} wrap onChange=${v => set({ texture: v })} />${p.texture !== 'none' && html`<${Slider} label="Strength" value=${p.tex} min=${.1} max=${1} step=${.05} show=${v => Math.round(v * 100) + ' %'} onInput=${v => set({ tex: v })} peek=${peek} />`}<//>
    <${Section} title="Ornament"><${Choice} label="Chapter openings" value=${p.opening} options=${OPENINGS} wrap onChange=${v => set({ opening: v })} /><${Choice} label="Initials" value=${p.drop} options=${DROPS} wrap onChange=${v => set({ drop: v })} /><${Switch} label="First line in small capitals" on=${p.lead} onChange=${v => set({ lead: v })} /><${Choice} label="Breaks between sections" value=${p.divider} options=${DIVIDERS} wrap onChange=${v => set({ divider: v })} /><${Choice} label="Border" value=${p.frame} options=${FRAMES} wrap onChange=${v => set({ frame: v })} /><//>
    <${Section} title="Air"><${Choice} label="Space around headings" value=${p.density} options=${DENSITY} onChange=${v => set({ density: v })} /><${Switch} label="Pictures take the colour of the paper" on=${p.tint} onChange=${v => set({ tint: v })} /><//>
    <div class="row center"><${Btn} icon="plus" onClick=${save}>Save this page<//></div>
    ${menu && html`<${Menu} at=${menu.at} onClose=${() => setMenu(null)} items=${[{ icon: 'refresh', label: 'Replace with this page', run: () => papers.put({ ...menu.x, ...pick(p, KEYS) }).then(() => toast('Page updated')) }, { icon: 'pencil', label: 'Rename', run: async () => { const n = await ask({ title: 'Rename the page', field: 'Name', value: menu.x.name, yes: 'Rename' }); if (n) papers.put({ ...menu.x, name: n.trim() }); } }, null, { icon: 'trash', label: 'Delete', danger: true, run: () => papers.remove(menu.x.id).then(was => toast(`“${was.name}” deleted`, { undo: () => papers.put(was) })) }]} />`}`;
}

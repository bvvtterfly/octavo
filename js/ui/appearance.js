/* Appearance: the room, its colours and letters; the page and its type; and whole looks kept under a name. */
import { html, cx, batch, useState, useRef, useLayoutEffect, useMemo } from './h.js';
import { Icon, Emblem } from './icons.js';
import { Btn, IconBtn, Choice, Switch, Colour, Menu, ask, toast } from './parts.js';
import { ui, type, layout, page, night, pageNow, dark, room, themes, faces, enter, snapshot, wear, toggleLights } from './state.js';
import { ROOMS, PAIRS, TINTS, DENSITY, roomById, roomPage } from '../data/looks.js';
import { FACES } from '../data/fonts.js';
import { faceOf, stack, contrast, dress, compose, fontsReady } from '../reader/look.js';
import { HOUSE, tintVars } from './dressing.js';
import { PresetTab, TypeTab, LayoutTab, PageTab } from './lookpanel.js';
import { Title } from './home.js';
import { Book } from '../reader/book.js';
import { prepare, rangeHtml } from '../reader/blocks.js';

/** Changes several things at once and offers the way back. */
function change(words, fn) { const was = [[ui, ui.peek()], [type, type.peek()], [layout, layout.peek()], [page, page.peek()], [night, night.peek()]]; batch(fn); toast(words, { undo: () => batch(() => { for (const [s, v] of was) s.replace(v); }) }); }

/* ---------- small scenes ---------- */
const SAID = {
  library: ['Montaigne', 'When at home, I a little more frequent my library, whence I overlook at once all the concerns of my family.'],
  journal: ['Virginia Woolf', 'The only advice, indeed, that one person can give another about reading is to take no advice, to follow your own instincts.'],
  renaissance: ['Francis Bacon', 'Some books are to be tasted, others to be swallowed, and some few to be chewed and digested.'],
  study: ['John Milton', 'A good book is the precious life-blood of a master spirit, embalmed and treasured up on purpose to a life beyond life.'],
  modern: ['R. W. Emerson', '’Tis the good reader that makes the good book.'],
  midnight: ['John Keats', 'Much have I travell’d in the realms of gold, and many goodly states and kingdoms seen.'],
};
function Scene({ id, page: p, type: t, tint, ornament }) {
  const f = faceOf(t.face), h = t.heads === 'same' || !t.heads ? f : faceOf(t.heads), [who, words] = SAID[id] || SAID.library, n = words[0] === '’' ? 2 : 1, even = Math.max(.82, Math.min(1.2, (.462 / f.xh) ** .72)), own = tint ? Object.entries(tintVars(tint)).map(([k, v]) => `${k}:${v}`).join(';') : '';
  return html`<span class="scene" data-room=${id} data-ornament=${ornament === false ? 'off' : 'on'} data-own=${tint ? '1' : '0'} style=${own} aria-hidden="true"><span class="scene-top"><${Emblem} size="24" /><b>Octavo</b></span><span class="scene-side">${[0, 1, 2, 3, 4].map(i => html`<i class=${'v' + i}></i>`)}</span>
    <span class="scene-page" ref=${e => { if (e) dress(e, p); }} style=${`font-family:${stack(f)}`}><span class="scene-head" style=${`font-family:${stack(h)}`}>${who}</span><span class="scene-words" style=${`--xs:${even.toFixed(3)}`}><b>${words.slice(0, n)}</b>${words.slice(n)}</span></span></span>`;
}
const SceneCard = ({ name, note, on, onClick, more, ...scene }) => html`<div class=${cx('scene-card', on && 'on')}><button type="button" aria-pressed=${!!on} onClick=${onClick}><${Scene} ...${scene} /><strong>${name}${on && html`<${Icon} name="check" size="17" />`}</strong>${note && html`<small>${note}</small>`}</button>${more && html`<${IconBtn} icon="more" size="18" label=${`Options for ${name}`} onClick=${more} />`}</div>`;

export function Appearance() {
  const u = ui.value, whole = u.whole !== false, [menu, setMenu] = useState(null), mine = themes.list.value, scene = t => ({ id: t.room, page: t.page, type: t.type, tint: t.tint, ornament: t.ornament });
  const keep = async () => { const name = await ask({ title: 'Save this look', text: 'The room, its colours, the page and its type, as they are now.', field: 'Name', yes: 'Save' }); if (name) { await themes.put({ name: name.trim(), ...snapshot() }); toast(`“${name.trim()}” saved`); } };
  const same = t => !dark.value && t.room === u.room && JSON.stringify(t.tint || null) === JSON.stringify(u.tint || null) && JSON.stringify(t.page) === JSON.stringify(page.value) && JSON.stringify(t.type) === JSON.stringify(type.value);
  return html`<div class="place looks"><header class="page-head"><div class="head-row"><h1>Appearance</h1></div></header>
    ${dark.value && html`<div class="notice"><${Icon} name="moon" size="18" /><span>The lights are off, so everything wears the night. Choosing a room turns them on.</span><button type="button" onClick=${toggleLights}>Lights on</button></div>`}
    <section class="shelf first"><${Title}>Six rooms<//><div class="whole"><${Switch} label="The page changes with the room" note="Off: only the interface changes, and your page and type stay as they are." on=${whole} onChange=${v => ui.set({ whole: v })} /></div>
      <div class="scenes">${ROOMS.map(r => html`<${SceneCard} key=${r.id} name=${r.name} note=${r.note} on=${room.value === r.id && !dark.value} id=${r.id} page=${roomPage(r)} type=${r.type} onClick=${() => change(r.name, () => enter(r.id, whole))} />`)}</div></section>
    <section class="shelf"><${Title}>${mine.length ? 'Your looks' : 'One kind of room, another kind of page'}<//>
      <div class="scenes pairs">${mine.map(t => html`<${SceneCard} key=${t.id} name=${t.name} on=${same(t)} ...${scene(t)} onClick=${() => change(t.name, () => wear(t))} more=${e => setMenu({ t, at: e.currentTarget.getBoundingClientRect() })} />`)}${PAIRS.map(t => html`<${SceneCard} key=${t.id} name=${t.name} note=${t.note} on=${same({ ...t, type: { ...t.type, arab: type.value.arab } })} ...${scene(t)} onClick=${() => change(t.name, () => wear({ ...t, density: u.density, type: { ...t.type, arab: type.peek().arab } }))} />`)}</div>
      <div class="row"><${Btn} icon="plus" onClick=${keep}>Save what I have now<//></div></section>
    <section class="shelf"><${Title}>The interface<//><${House} u=${u} /></section>
    <section class="shelf"><${Title}>The page<//><${Studio} /></section>
    ${menu && html`<${Menu} at=${menu.at} onClose=${() => setMenu(null)} items=${[{ icon: 'refresh', label: 'Replace with what I have now', run: () => themes.put({ id: menu.t.id, ct: menu.t.ct, name: menu.t.name, ...snapshot() }).then(() => toast('Look updated')) }, { icon: 'pencil', label: 'Rename', run: async () => { const n = await ask({ title: 'Rename the look', field: 'Name', value: menu.t.name, yes: 'Rename' }); if (n) themes.put({ ...menu.t, name: n.trim() }); } }, null, { icon: 'trash', label: 'Delete', danger: true, run: () => themes.remove(menu.t.id).then(was => toast(`“${was.name}” deleted`, { undo: () => themes.put(was) })) }]} />`}</div>`;
}

/* ---------- the interface ---------- */
function House({ u }) {
  const base = HOUSE[u.room] || HOUSE.library, t = u.tint || base, set = c => ui.set({ tint: { ...t, ...c } }), weak = u.tint && (contrast(t.bg, t.fg) < 4.5 || contrast(t.sheet, t.sfg) < 4.5);
  return html`<div class="board leafy"><div class="board-col">
      <${Choice} label="Lights" value=${u.lights} options=${[['on', 'On'], ['off', 'Off'], ['device', 'Like the device']]} onChange=${v => ui.set({ lights: v })} /><p class="hint">With the lights off the room turns to midnight, and a light page gives way to a dark one of its own.</p>
      <label class="pick"><span>Letters of the interface</span><select value=${u.face || ''} onChange=${e => ui.set({ face: e.target.value || null })}><option value="">Those of the room</option>${[...FACES.filter(f => f.kind === 'serif' || f.kind === 'sans'), ...faces.list.value].map(f => html`<option value=${f.id}>${f.name}</option>`)}</select></label>
      <${Choice} label="Space between things" value=${u.density || 'calm'} options=${DENSITY} onChange=${v => ui.set({ density: v })} />
      <${Switch} label="Ornament and materials" note="Wood, vellum, ivy leaves and the like." on=${u.ornament !== false} onChange=${v => ui.set({ ornament: v })} /><${Switch} label="Movement" note="Turning, gliding and fading." on=${u.motion !== false} onChange=${v => ui.set({ motion: v })} /></div>
    <div class="board-col"><${Switch} label="Colours of my own" note=${u.tint ? 'They take the place of the room’s colours and materials.' : 'The room’s own colours are in use.'} on=${!!u.tint} onChange=${v => ui.set({ tint: v ? { ...base } : null, ...(v && dark.peek() ? { lights: 'on' } : {}) })} />
      ${u.tint && html`<div class="colours five"><${Colour} label="Wall" value=${t.bg} onInput=${v => set({ bg: v })} /><${Colour} label="Its letters" value=${t.fg} onInput=${v => set({ fg: v })} /><${Colour} label="Panels" value=${t.sheet} onInput=${v => set({ sheet: v })} /><${Colour} label="Their letters" value=${t.sfg} onInput=${v => set({ sfg: v })} /><${Colour} label="Accent" value=${t.accent} onInput=${v => set({ accent: v })} /></div>${weak && html`<p class="hint bad">Some letters are too close to their ground to be read easily.</p>`}`}
      <div class="choice-label">Ready-made</div><div class="tints">${TINTS.map(x => { const { name, ...c } = x, on = u.tint && Object.keys(c).every(k => c[k] === u.tint[k]); return html`<button type="button" class=${cx('tint', on && 'on')} aria-pressed=${!!on} onClick=${() => change(name, () => ui.set({ tint: c, ...(dark.peek() ? { lights: 'on' } : {}) }))}><i style=${`background:linear-gradient(115deg, ${c.bg} 0 46%, ${c.accent} 46% 56%, ${c.sheet} 56%)`}></i>${name}</button>`; })}</div></div></div>`;
}

/* ---------- the page, with a sample that follows every change ---------- */
const ln = l => l.map(([i, t]) => `<span class="ln${i ? ' i' + i : ''}">${t}</span>`).join('\n');
const TEXTS = {
  latn: { lang: 'en', notes: { a: { n: '1', h: '<p>Francis Bacon, <i>Essays</i>, 1625.</p>' } }, blocks: [{ k: 'h', l: 1, h: 'Of Studies' }, { k: 'p', h: 'Studies serve for delight, for ornament, and for ability. Their chief use for delight, is in privateness and retiring; for ornament, is in discourse; and for ability, is in the judgment and disposition of business. For expert men can execute, and perhaps judge of particulars, one by one; but the general counsels, and the plots and marshalling of affairs, come best from those that are learned.<a class="nr" data-n="a"></a>' }, { k: 'p', h: 'Read not to contradict and confute; nor to believe and take for granted; nor to find talk and discourse; but to <i>weigh and consider</i>. Some books are to be tasted, others to be swallowed, and some few to be chewed and digested; that is, some books are to be read only in parts; others to be read, but not curiously; and some few to be read wholly, and with diligence and attention.' }, { k: 'quote', h: 'For books are not absolutely dead things, but do contain a potency of life in them to be as active as that soul was whose progeny they are; nay, they do preserve as in a vial the purest efficacy and extraction of that living intellect that bred them.' }, { k: 'cite', h: 'Milton, <i>Areopagitica</i>' }, { k: 'p', h: 'Reading maketh a full man; conference a ready man; and writing an exact man.' }, { k: 'hr' }, { k: 'h', l: 2, h: 'On First Looking into Chapman’s Homer' }, { k: 'verse', h: ln([[0, 'Much have I travell’d in the realms of gold,'], [1, 'And many goodly states and kingdoms seen;'], [1, 'Round many western islands have I been'], [0, 'Which bards in fealty to Apollo hold.']]) }] },
  arab: { lang: 'fa', rtl: true, notes: {}, blocks: [{ k: 'h', l: 1, h: 'دیباچهٔ گلستان' }, { k: 'p', h: 'منّت خدای را، عزّ و جلّ، که طاعتش موجب قربت است و به شکر اندرش مزید نعمت. هر نفسی که فرو می‌رود ممدّ حیات است و چون بر می‌آید مفرّح ذات. پس در هر نفسی دو نعمت موجود است و بر هر نعمتی شکری واجب.' }, { k: 'verse', h: ln([[0, 'از دست و زبان که برآید'], [0, 'کز عهدهٔ شکرش به در آید']]) }, { k: 'p', h: 'باران رحمت بی‌حسابش همه را رسیده و خوان نعمت بی‌دریغش همه جا کشیده.' }, { k: 'hr' }, { k: 'verse', h: ln([[0, 'بنی آدم اعضای یکدیگرند'], [0, 'که در آفرینش ز یک گوهرند']]) }] },
};
const sampleBook = k => { const b = new Book({ pages: [], toc: [], ...TEXTS[k] }, { id: 'sample', title: '' }); prepare(b); return b; };

function Studio() {
  const [tab, setTab] = useState('presets'), [lang, setLang] = useState('latn'), host = useRef(), sheet = useRef(), book = useMemo(() => sampleBook(lang), [lang]), look = { type: type.value, layout: layout.value, page: pageNow.value }, m = useRef(null), [, again] = useState(0);
  const store = dark.value && pageNow.value === night.value ? night : page, w = { own: false, type, layout, page: { value: pageNow.value, set: store.set, replace: store.replace } };
  useLayoutEffect(() => { sheet.current.querySelector('.chunk').innerHTML = rangeHtml(book, 0, book.blocks.length); host.current.scrollTop = 0; }, [book]);
  const fit = () => { if (sheet.current) m.current = (dress(sheet.current, look.page), compose(sheet.current, look, book, { width: host.current.clientWidth })); }; const now = useRef(); now.current = fit;
  useLayoutEffect(() => { fit(); fontsReady(look.type, book.sample, book).then(() => { now.current(); again(n => n + 1); }); }, [look.type, look.layout, look.page, book]);
  useLayoutEffect(() => { const o = new ResizeObserver(() => now.current()); o.observe(host.current); return () => o.disconnect(); }, []);
  const session = { book, doc: { value: null }, surface: { m: m.current } };
  return html`<div class="studio"><div class="studio-sample"><div class="sample" ref=${host} tabindex="0" aria-label="A sample page"><div class="page sample-page" ref=${sheet}><div class="column"><section class="chunk"></section></div></div></div>
      <div class="segments sample-lang leafy" role="radiogroup" aria-label="Language of the sample">${[['latn', 'English'], ['arab', 'فارسی']].map(([k, l]) => html`<button type="button" role="radio" aria-checked=${lang === k} class=${lang === k ? 'on' : ''} onClick=${() => setLang(k)}>${l}</button>`)}</div></div>
    <div class="board leafy studio-board"><div class="tabs" role="tablist">${[['presets', 'Presets'], ['type', 'Type'], ['layout', 'Layout'], ['page', 'Page']].map(([k, l]) => html`<button type="button" role="tab" aria-selected=${k === tab} class=${k === tab ? 'on' : ''} onClick=${() => setTab(k)}>${l}</button>`)}</div>
      ${tab === 'presets' ? html`<${PresetTab} w=${w} />` : tab === 'type' ? html`<${TypeTab} w=${w} session=${session} />` : tab === 'layout' ? html`<${LayoutTab} w=${w} session=${session} />` : html`<${PageTab} w=${w} />`}
      <p class="hint studio-hint">The same settings are at hand while you read, under Appearance. There a single document can also be given a look of its own.</p></div></div>`;
}

/* The reading log: how long, how much, and what was read when. */
import { html, cx, useState, useRef, plural, span, cap } from './h.js';
import { Btn, Menu } from './parts.js';
import { Icon } from './icons.js';
import { ui, go, openBook } from './state.js';
import { docs, shelfDocs } from '../store/library.js';
import { sessions, totals, streak, longest, pace, dayOf } from '../store/sessions.js';
import { Title, Row } from './home.js';

const DAY = 864e5, noon = t => new Date(t).setHours(12, 0, 0, 0), say = (t, o) => new Date(t).toLocaleDateString('en-GB', o), RANGES = [['days', 'Two weeks'], ['weeks', 'Three months'], ['months', 'A year']]; export const GOALS = [0, 10, 15, 20, 30, 45, 60, 90, 120];
/** The columns of the chart: one per day, week or month. */
function buckets(range) {
  const now = noon(Date.now()), out = [];
  if (range === 'days') for (let i = 13; i >= 0; i--) { const t = noon(now - i * DAY); out.push({ from: dayOf(t), to: dayOf(t), tick: say(t, { day: 'numeric' }), over: say(t, { weekday: 'narrow' }), label: say(t, { weekday: 'long', day: 'numeric', month: 'long' }) }); }
  else if (range === 'weeks') { const monday = noon(now - ((new Date(now).getDay() + 6) % 7) * DAY); let last = ''; for (let i = 12; i >= 0; i--) { const t = noon(monday - i * 7 * DAY), e = noon(t + 6 * DAY), m = say(t, { month: 'short' }); out.push({ from: dayOf(t), to: dayOf(e), tick: m === last ? '' : m, label: `${say(t, { day: 'numeric', month: 'long' })} to ${say(e, { day: 'numeric', month: 'long' })}` }); last = m; } }
  else for (let i = 11; i >= 0; i--) { const d = new Date(now); d.setDate(1); d.setMonth(d.getMonth() - i); const e = new Date(d); e.setMonth(e.getMonth() + 1); e.setDate(0); out.push({ from: dayOf(d), to: dayOf(e), tick: say(d, { month: 'narrow' }), label: say(d, { month: 'long', year: 'numeric' }) }); }
  return out;
}
const STEPS = [5, 10, 15, 20, 30, 60, 120, 180, 300, 600, 1200, 3000, 6000], short = m => m < 60 ? `${m} min` : `${+(m / 60).toFixed(1)} h`;
const nameOf = id => { const d = docs.value.get(id); return html`<bdi>${d ? d.title : 'A document no longer here'}</bdi>`; };

export function Log() {
  const l = sessions.value, range = ui.value.logRange || 'days', data = buckets(range), from = data[0].from, inside = l.filter(s => s.day >= from), [menu, setMenu] = useState(null), [days, setDays] = useState(12), goal = ui.value.goal || 0, T = totals.value, done = shelfDocs.value.filter(d => d.finishedAt).sort((a, b) => b.finishedAt - a.finishedAt);
  for (const b of data) { const m = new Map(); for (const s of inside) if (s.day >= b.from && s.day <= b.to) m.set(s.doc, (m.get(s.doc) || 0) + s.secs); b.docs = [...m].sort((x, y) => y[1] - x[1]); b.secs = b.docs.reduce((n, x) => n + x[1], 0); }
  const each = new Map(); for (const s of inside) each.set(s.doc, (each.get(s.doc) || 0) + s.secs); const ranked = [...each].filter(x => x[1] >= 30).sort((a, b) => b[1] - a[1]), card = new Map(); for (const s of [...inside].sort((a, b) => b.last - a.last)) { if (s.secs < 30) continue; const g = card.get(s.day) || new Map(), o = g.get(s.doc) || { secs: 0, words: 0 }; g.set(s.doc, { secs: o.secs + s.secs, words: o.words + s.words }); card.set(s.day, g); }
  const lines = [...card].sort((a, b) => a[0] < b[0] ? 1 : -1), today = l.filter(s => s.day === dayOf()).reduce((n, s) => n + s.secs, 0);
  if (!l.length || T.secs < 30) return html`<div class="place log"><header class="page-head"><div class="head-row"><h1>Reading log</h1></div></header><div class="blank"><${Icon} name="glass" size="46" /><h2>No reading has been logged yet</h2><p>Open a document and read. The time is counted while the page is before you and you are moving through it, and it is kept here, day by day.</p><${Btn} kind="primary" onClick=${() => go('library')}>To the library<//></div></div>`;
  return html`<div class="place log"><header class="page-head"><div class="head-row"><h1>Reading log</h1><span class="grow"></span><${Btn} icon="glass" onClick=${e => setMenu(e.currentTarget.getBoundingClientRect())}>${goal ? `${goal} min a day` : 'Daily goal'}<//></div></header>
    <dl class="tiles"><${Tile} name="Time in books" value=${span(T.secs)} more=${pace.value !== 230 ? `${Math.round(pace.value)} words a minute` : ''} /><${Tile} name="Finished" value=${done.length.toLocaleString('en')} more=${done.length === 1 ? 'document' : 'documents'} /><${Tile} name="Words read" value=${round(T.words)} more=${T.words > 900 ? `about ${round(T.words / 300)} printed pages` : ''} /><${Tile} name="Days in a row" value=${streak.value} more=${goal ? `${Math.floor(today / 60)} of ${goal} min today` : longest.value > Math.max(1, streak.value) ? `the longest was ${longest.value}` : streak.value > 1 ? 'the longest so far' : ''} /></dl>
    <div class="log-range"><div class="segments" role="radiogroup" aria-label="Period">${RANGES.map(([k, t]) => html`<button type="button" role="radio" aria-checked=${range === k} class=${range === k ? 'on' : ''} onClick=${() => { ui.set({ logRange: k }); setDays(12); }}>${t}</button>`)}</div></div>
    <div class="log-grid"><section class="board leafy log-chart"><header><h2>${{ days: 'Time by day', weeks: 'Time by week', months: 'Time by month' }[range]}</h2><p>${span(data.reduce((n, b) => n + b.secs, 0))} in all</p></header><${Columns} data=${data} goal=${range === 'days' ? goal : 0} /></section>
      <section class="board leafy log-books"><header><h2>Where the time went</h2></header>${ranked.length ? html`<ul class="meters">${ranked.slice(0, 7).map(([id, s]) => html`<li key=${id}><button type="button" disabled=${!docs.value.get(id) || docs.value.get(id).deletedAt} onClick=${() => openBook(id)}><span>${nameOf(id)}</span><b>${span(s)}</b><i><i style=${`width:${Math.max(1.5, s / ranked[0][1] * 100)}%`}></i></i></button></li>`)}</ul>${ranked.length > 7 && html`<p class="hint">and ${plural(ranked.length - 7, 'more document')}</p>`}` : html`<p class="quiet">Nothing in this period.</p>`}</section></div>
    <section class="shelf"><${Title}>Day by day<//>${lines.length ? html`<div class="board leafy due-card"><table><thead><tr><th scope="col">Date</th><th scope="col">Read</th><th scope="col">Time</th></tr></thead><tbody>${lines.slice(0, days).map(([day, g]) => [...g].map(([id, x], i) => html`<tr key=${day + id} class=${i ? '' : 'new-day'}><td>${i ? '' : html`<time datetime=${day}>${stamp(day)}</time>`}</td><td><button type="button" disabled=${!docs.value.get(id) || docs.value.get(id).deletedAt} onClick=${() => openBook(id)}>${nameOf(id)}</button></td><td>${span(x.secs)}</td></tr>`))}</tbody></table>${lines.length > days && html`<div class="row center"><${Btn} onClick=${() => setDays(n => n + 30)}>Earlier days<//></div>`}</div>` : html`<p class="quiet">Nothing in this period.</p>`}</section>
    ${done.length > 0 && html`<section class="shelf"><${Title}>Finished<//><${Row} list=${done} /></section>`}
    ${menu && html`<${Menu} at=${menu} onClose=${() => setMenu(null)} items=${GOALS.map(g => ({ label: g ? `${g} min a day` : 'No goal', on: goal === g, run: () => ui.set({ goal: g }) }))} />`}</div>`;
}
const round = n => (n < 1000 ? Math.round(n) : n < 1e5 ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000).toLocaleString('en');
/** Dates as a librarian's stamp has them. */
const stamp = day => { const [y, m, d] = day.split('-').map(Number), t = new Date(y, m - 1, d); return `${d} ${say(t, { month: 'short' })}${y === new Date().getFullYear() ? '' : ' ' + y}`; };
const Tile = ({ name, value, more }) => html`<div class="tile"><dt>${name}</dt><dd>${value}</dd>${more && html`<small>${more}</small>`}</div>`;

/** One series, so no legend: the heading says what the columns are. The table below holds the same figures. */
function Columns({ data, goal }) {
  const [at, setAt] = useState(null), ref = useRef(), max = Math.max(...data.map(d => d.secs / 60), goal, 8), step = STEPS.find(s => max / s <= 4) || 12000, top = Math.ceil(max / step) * step, ticks = []; for (let v = step; v <= top; v += step) ticks.push(v); const n = data.length, b = at !== null && data[at];
  const move = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = Math.max(0, Math.min(n - 1, (at ?? n - 1) + d)); setAt(i); ref.current.querySelectorAll('.col')[i].focus(); };
  return html`<figure class="columns" ref=${ref} onPointerLeave=${() => setAt(null)} onKeyDown=${move}><div class="plot">${ticks.map(v => html`<span class="grid-line" key=${v} style=${`bottom:${v / top * 100}%`}><b>${short(v)}</b></span>`)}
      <div class="cols-row" role="list" aria-label="Reading time">${data.map((d, i) => html`<button type="button" role="listitem" class=${cx('col', at === i && 'on')} tabindex=${i === (at ?? n - 1) ? 0 : -1} aria-label=${`${d.label}: ${d.secs ? span(d.secs) : 'nothing'}`} onPointerEnter=${() => setAt(i)} onFocus=${() => setAt(i)} onClick=${() => setAt(i)}><i style=${`height:${d.secs ? Math.max(1.4, d.secs / 60 / top * 100) : 0}%`}></i></button>`)}</div>
      ${goal > 0 && html`<span class="goal-line" style=${`bottom:${goal / top * 100}%`}><b>Goal ${goal} min</b></span>`}
      ${b && html`<div class="tip" role="status" style=${`left:clamp(92px, ${(at + .5) / n * 100}%, calc(100% - 92px));bottom:calc(${Math.min(62, b.secs / 60 / top * 100)}% + 10px)`}><strong>${b.secs ? span(b.secs) : 'Nothing'}</strong><span>${b.label}</span>${b.docs.slice(0, 3).map(([id, s]) => html`<small>${nameOf(id)} · ${span(s)}</small>`)}</div>`}</div>
    <div class="cols-foot" aria-hidden="true">${data.map((d, i) => html`<span class=${at === i ? 'on' : ''}>${d.over && html`<small>${d.over}</small>`}${d.tick}</span>`)}</div></figure>`;
}

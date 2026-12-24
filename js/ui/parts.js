/* The building blocks of the interface: buttons, sliders, sheets, questions, short messages. */
import { html, cx, signal, useRef, useEffect, useLayoutEffect, useState, useId } from './h.js';
import { Icon } from './icons.js';

export const Btn = ({ icon, kind = 'plain', children, cls = '', busy, ...rest }) => html`<button type="button" class=${cx('btn', kind, cls, busy && 'busy')} disabled=${busy} ...${rest}>${icon && html`<${Icon} name=${icon} size="19" />`}${children && html`<span>${children}</span>`}</button>`;
export const IconBtn = ({ icon, label, size = 22, on, full, cls = '', ...rest }) => html`<button type="button" class=${cx('icon-btn', cls, on && 'on')} aria-label=${label} title=${label} aria-pressed=${on === undefined ? undefined : !!on} ...${rest}><${Icon} name=${icon} size=${size} full=${full} /></button>`;

/* ---------- choosing values ---------- */
/** peek(true) while the finger is on the slider, so that a panel can step aside and show the page. */
export function Slider({ label, value, min, max, step = 1, show = v => v, base, onInput, peek }) {
  const [using, setUsing] = useState(false), tellPeek = peek, id = useId(); peek = on => { setUsing(on); tellPeek && tellPeek(on); }; const fix = v => { const n = Math.round((Math.max(min, Math.min(max, v)) - min) / step) * step + min; return +n.toFixed(4); }, k = (value - min) / (max - min) * 100, hold = useRef(0);
  const nudge = d => { peek(true); onInput(fix(value + d * step)); clearTimeout(hold.current); hold.current = setTimeout(() => peek(false), 700); };
  return html`<div class=${cx('slider', using && 'using')}><div class="slider-top"><label for=${id}>${label}</label><output for=${id}>${show(value)}</output>${base !== undefined && Math.abs(value - base) > step / 2 && html`<button type="button" class="reset" title="Back to the starting value" aria-label=${`Reset ${label}`} onClick=${() => onInput(base)}><${Icon} name="undo" size="14" /></button>`}</div>
    <div class="slider-row"><button type="button" class="nudge" aria-label=${`Less: ${label}`} disabled=${value <= min} onClick=${() => nudge(-1)}><${Icon} name="minus" size="16" /></button>
    <input id=${id} type="range" min=${min} max=${max} step=${step} value=${value} style=${`--k:${k}%`} onInput=${e => onInput(fix(+e.target.value))} onPointerDown=${() => peek(true)} onPointerUp=${() => peek(false)} onPointerCancel=${() => peek(false)} onTouchEnd=${() => peek(false)} onBlur=${() => peek(false)} />
    <button type="button" class="nudge" aria-label=${`More: ${label}`} disabled=${value >= max} onClick=${() => nudge(1)}><${Icon} name="plus" size="16" /></button></div></div>`;
}
/** options: [[value, label, icon?], …] */
export function Choice({ label, value, options, onChange, icons, both, wrap }) {
  const id = useId(), move = e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = options.findIndex(o => o[0] === value), n = options[(i + d + options.length) % options.length]; onChange(n[0]); requestAnimationFrame(() => { const b = e.currentTarget?.querySelector?.('[aria-checked=true]'); b && b.focus(); }); };
  return html`<div class="choice">${label && html`<div class="choice-label" id=${id}>${label}</div>`}<div class=${cx('segments', wrap && 'wrap', icons && 'with-icons', both && 'both')} role="radiogroup" aria-labelledby=${label ? id : undefined} onKeyDown=${move}>${options.map(([v, l, i]) => html`<button type="button" role="radio" aria-checked=${v === value} tabindex=${v === value ? 0 : -1} class=${v === value ? 'on' : ''} title=${l} aria-label=${l} onClick=${() => onChange(v)}>${(icons || both) && i ? html`<${Icon} name=${i} size="19" />${both && html`<span>${l}</span>`}` : l}</button>`)}</div></div>`;
}
export function Switch({ label, note, on, onChange, disabled }) { const id = useId(); return html`<label class=${cx('switch', disabled && 'off')} for=${id}><span class="switch-text"><span>${label}</span>${note && html`<small>${note}</small>`}</span><input id=${id} type="checkbox" role="switch" checked=${on} disabled=${disabled} onChange=${e => onChange(e.target.checked)} /><span class="knob" aria-hidden="true"></span></label>`; }
export function Colour({ label, value, onInput }) { const id = useId(); return html`<label class="colour" for=${id}><span class="well" style=${`background:${value}`}><input id=${id} type="color" value=${value} onInput=${e => onInput(e.target.value)} /></span><span>${label}</span></label>`; }
export function Field({ label, value = '', onInput, area, note, ...rest }) { const id = useId(); return html`<div class="field">${label && html`<label for=${id}>${label}</label>`}${area ? html`<textarea id=${id} value=${value} onInput=${e => onInput(e.target.value)} rows="3" ...${rest}></textarea>` : html`<input id=${id} type="text" value=${value} onInput=${e => onInput(e.target.value)} ...${rest} />`}${note && html`<small>${note}</small>`}</div>`; }
export const Section = ({ title, more, children, cls = '' }) => html`<section class=${cx('section', cls)}>${(title || more) && html`<header><h3>${title}</h3>${more}</header>`}${children}</section>`;

/* ---------- sheets ---------- */
/** A panel that rises from below on a phone and stands in the middle or at the side on a larger screen. It holds the focus until closed. */
export function Sheet({ title, onClose, children, side, wide, foot, cls = '', head }) {
  const ref = useRef(), inner = useRef(), leaving = useRef(false);
  const close = () => { if (leaving.current) return; leaving.current = true; const d = ref.current; d.classList.add('going'); setTimeout(onClose, document.documentElement.dataset.motion === 'off' ? 0 : 190); };
  useLayoutEffect(() => { const d = ref.current, from = document.activeElement; if (!d.open) d.showModal(); const t = d.querySelector('[autofocus]') || inner.current; t && t.focus({ preventScroll: true }); return () => { if (d.open) d.close(); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); }; }, []);
  const drag = useDrag(inner, close);
  return html`<dialog class=${cx('sheet', side && 'side', wide && 'wide', cls)} ref=${ref} aria-label=${title} onCancel=${e => { e.preventDefault(); close(); }} onClick=${e => { if (e.target === ref.current) close(); }}><div class="sheet-body" ref=${inner} tabindex="-1">
    <header class="sheet-head" ...${drag}><span class="handle" aria-hidden="true"></span>${head || html`<h2>${title}</h2>`}<${IconBtn} icon="close" label="Close" onClick=${close} /></header><div class="sheet-scroll">${typeof children === 'function' ? children(close) : children}</div>${foot && html`<footer class="sheet-foot">${typeof foot === 'function' ? foot(close) : foot}</footer>`}</div></dialog>`;
}
/** Pulling a panel down by its head closes it. */
export function useDrag(ref, close) {
  const s = useRef(null);
  return {
    onPointerDown: e => { if (e.pointerType === 'mouse' || e.target.closest('button, input, a')) return; s.current = { y: e.clientY, d: 0 }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* gone */ } },
    onPointerMove: e => { if (!s.current || !ref.current) return; s.current.d = Math.max(0, e.clientY - s.current.y); ref.current.style.transition = 'none'; ref.current.style.transform = `translateY(${s.current.d}px)`; },
    onPointerUp: () => { if (!s.current) return; const d = s.current.d; s.current = null; if (!ref.current) return; ref.current.style.transition = ''; if (d > 90) close(); else ref.current.style.transform = ''; },
    onPointerCancel: () => { s.current = null; if (ref.current) { ref.current.style.transition = ''; ref.current.style.transform = ''; } },
  };
}

/* ---------- menus ---------- */
/** items: [{ icon, label, run, danger, on, note } | null] */
export function Menu({ items, onClose, at, label = 'Menu' }) {
  const ref = useRef(); useLayoutEffect(() => {
    const d = ref.current, from = document.activeElement; d.showModal(); if (at && innerWidth > 640) { const r = d.getBoundingClientRect(), x = Math.max(8, Math.min(innerWidth - r.width - 8, at.right - r.width)), y = at.bottom + 6 + r.height > innerHeight - 8 ? Math.max(8, at.top - r.height - 6) : at.bottom + 6; d.style.cssText = `left:${x}px;top:${y}px;`; } d.querySelector('button')?.focus();
    return () => { if (d.open) d.close(); if (from && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  const key = e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...ref.current.querySelectorAll('button:not(:disabled)')]; l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus(); };
  return html`<dialog class="menu" ref=${ref} aria-label=${label} onCancel=${e => { e.preventDefault(); onClose(); }} onClick=${e => { if (e.target === ref.current) onClose(); }} onKeyDown=${key}><div class="menu-list" role="menu">${items.filter(i => i !== false && i !== undefined).map(i => i === null ? html`<hr />` : html`<button type="button" role=${i.on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked=${i.on} class=${cx(i.danger && 'danger', i.on && 'on')} disabled=${i.disabled} onClick=${() => { onClose(); i.run(); }}>${i.icon ? html`<${Icon} name=${i.icon} size="20" />` : html`<span class="ic-gap"></span>`}<span>${i.label}${i.note && html`<small>${i.note}</small>`}</span>${i.on && html`<${Icon} name="check" size="18" />`}</button>`)}</div></dialog>`;
}

/* ---------- questions and short messages, asked from anywhere ---------- */
const question = signal(null), notes = signal([]);
/** Resolves to true/false, or to the text (null when cancelled) if `field` is given. */
export const ask = q => new Promise(ok => { question.value = { ...q, ok }; });
let n = 0;
/** toast('Removed', { undo: () => … }) */
export function toast(text, { undo, action, run, ms = 5200, kind } = {}) { const id = ++n, t = { id, text, action: undo ? 'Undo' : action, run: undo || run, kind }; notes.value = [...notes.peek().slice(-2), t]; const off = () => { notes.value = notes.peek().filter(x => x.id !== id); }; setTimeout(off, ms); return off; }

function Question({ q }) {
  const ref = useRef(), [v, set] = useState(q.value || ''), done = r => { question.value = null; q.ok(r); };
  useLayoutEffect(() => { const d = ref.current; if (!d.open) d.showModal(); const f = d.querySelector('input') || d.querySelector('.primary, .danger'); f && f.focus(); if (f && f.select) f.select(); return () => { if (d.open) d.close(); }; }, []);
  const cancel = () => done(q.field ? null : false);
  return html`<dialog class="ask" ref=${ref} aria-labelledby="ask-title" onCancel=${e => { e.preventDefault(); cancel(); }} onClick=${e => { if (e.target === ref.current) cancel(); }}><form method="dialog" onSubmit=${e => { e.preventDefault(); done(q.field ? v : true); }}><h2 id="ask-title">${q.title}</h2>${q.text && html`<p>${q.text}</p>`}${q.field && html`<${Field} label=${q.field} value=${v} onInput=${set} type=${q.secret ? 'password' : 'text'} autocomplete="off" />`}<div class="ask-row">${q.cancel !== false && html`<${Btn} onClick=${cancel}>${q.cancel || 'Cancel'}<//>`}<button type="submit" class=${cx('btn', q.danger ? 'danger' : 'primary')} disabled=${q.field && !q.empty && !v.trim()}><span>${q.yes || 'OK'}</span></button></div></form></dialog>`;
}
export function Voices() {
  return html`${question.value && html`<${Question} key=${question.value.title} q=${question.value} />`}<div class="toasts" role="status" aria-live="polite">${notes.value.map(t => html`<div class=${cx('toast', t.kind)} key=${t.id}><span>${t.text}</span>${t.action && html`<button type="button" onClick=${() => { notes.value = notes.peek().filter(x => x.id !== t.id); t.run(); }}>${t.action}</button>`}</div>`)}</div>`;
}
/** Closes on Escape or on a press outside. */
export function useAway(ref, close) { useEffect(() => { const k = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }, p = e => { if (ref.current && !ref.current.contains(e.target)) close(); }; addEventListener('keydown', k, true); addEventListener('pointerdown', p, true); return () => { removeEventListener('keydown', k, true); removeEventListener('pointerdown', p, true); }; }, []); }

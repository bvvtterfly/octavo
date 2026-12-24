/* The interface is written with Preact, htm templates and signals; this is the one place that ties them together. */
import { h, render, Fragment, createContext, cloneElement } from '../../vendor/preact.js';
import htm from '../../vendor/htm.js';
export { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, useContext, useErrorBoundary, useId } from '../../vendor/preact-hooks.js';
export { signal, computed, effect, batch, untracked, useSignal, useComputed, useSignalEffect } from '../../vendor/signals.js';
export const html = htm.bind(h);
export { h, render, Fragment, createContext, cloneElement };

/** Joins class names, leaving out what is false. */
export const cx = (...l) => l.filter(Boolean).join(' ');
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
/** "3 h 20 min", "12 min", "under a minute" */
export const span = secs => { const m = Math.round(secs / 60); return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : m % 60 && m < 600 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 60)} h`; };
export const size = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(b > 1e7 ? 0 : 1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' kB';
const DAY = 864e5, midnight = t => new Date(t).setHours(0, 0, 0, 0);
/** "today", "yesterday", "on Tuesday", "on 3 March" */
export const when = t => { const d = Math.round((midnight(Date.now()) - midnight(t)) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? 'on ' + new Date(t).toLocaleDateString('en-GB', { weekday: 'long' }) : 'on ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

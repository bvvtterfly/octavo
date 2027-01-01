/* PDF.js, loaded when first needed: opens files, reads them for the extractor, draws pages and parts of pages. */
import { readPage } from './read.js';
import { respace } from './spacing.js';

const VENDOR = new URL('../../../vendor/', import.meta.url).href;
let lib = null;

export function pdfjs() {
  lib ||= import('../../../vendor/pdf.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = VENDOR + 'pdf.worker.mjs'; return m; });
  lib.catch(() => { lib = null; });
  return lib;
}

/** Character maps and stand-in fonts travel as JSON, because some hosts refuse their native file types. */
const packs = new Map();
const pack = name => { if (!packs.has(name)) { const p = fetch(VENDOR + 'pdfdata/' + name).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); }); p.catch(() => packs.delete(name)); packs.set(name, p); } return packs.get(name); };
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
class PackedData {
  async fetch({ kind, filename }) {
    if (kind === 'cMapUrl') { let h = 0; for (const c of filename) h = (h * 31 + c.charCodeAt(0)) >>> 0; return bytes((await pack(`cmaps-${h % 8}.json`))[filename]); }
    if (kind === 'standardFontDataUrl') { const j = await pack(`font-${filename.replace(/\.\w+$/, '')}.json`); return bytes(typeof j === 'string' ? j : Object.values(j)[0]); }
    const r = await fetch(VENDOR + 'pdfdata/' + filename); if (!r.ok) throw new Error(filename + ': ' + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
}

export class Cancelled extends Error { constructor() { super('Cancelled'); this.name = 'Cancelled'; } }

/** askPassword(wrongBefore) resolves to a password, or null to give up. Returns { doc, password }. */
export async function openPdf(data, { password, askPassword } = {}) {
  const P = await pdfjs(); let used = password, given = password !== undefined;
  const task = P.getDocument({
    data: data instanceof Uint8Array ? data : new Uint8Array(data), verbosity: 0, fontExtraProperties: true, BinaryDataFactory: PackedData, useWorkerFetch: false,
    cMapUrl: 'cmaps/', cMapPacked: true, standardFontDataUrl: 'fonts/', wasmUrl: VENDOR + 'pdfdata/', isEvalSupported: false, enableXfa: false,
  });
  task.onPassword = async (answer, reason) => {
    try {
      const wrong = reason === P.PasswordResponses.INCORRECT_PASSWORD;
      if (given && !wrong && password) { given = false; answer(password); return; }
      given = false; const pw = askPassword ? await askPassword(wrong) : null;
      if (pw === null || pw === undefined) answer(new Cancelled()); else { used = pw; answer(pw); }
    } catch (e) { answer(e instanceof Error ? e : new Error(String(e))); }
  };
  const doc = await task.promise;
  return { doc, password: used };
}

export const closePdf = doc => { try { doc && doc.loadingTask.destroy(); } catch { /* already gone */ } };

/** Reads every page into plain geometry, plus outline, labels and metadata. */
export async function readPdf(doc, { progress = () => {}, signal } = {}) {
  const P = await pdfjs(), tagged = !!(await doc.getMarkInfo().catch(() => null)), ctx = { OPS: P.OPS, fonts: new Map(), tagged };
  const raws = [], pages = doc.numPages, stop = () => { if (signal && signal.aborted) throw new Cancelled(); };
  let run = 0; const scanFonts = new Set();
  for (let n = 1; n <= pages; n++) {
    stop();
    const page = await doc.getPage(n); let raw;
    ctx.light = run >= 8;
    raw = await readPage(page, n - 1, ctx);
    if (ctx.light && raw.items.some(it => !scanFonts.has(it.f))) { ctx.light = false; raw = await readPage(page, n - 1, ctx); }
    const scanned = raw.shown < 3 && raw.boxes.some(b => b.kind !== 'rect' && (b.b[2] - b.b[0]) * (b.b[3] - b.b[1]) > 0.6 * raw.w * raw.h);
    if (scanned) { run++; for (const it of raw.items) scanFonts.add(it.f); } else run = 0;
    raws.push(raw); progress(n / pages);
  }
  respace(raws, ctx.fonts);
  return { raws, fonts: ctx.fonts, info: await about(doc) };
}

const JUNK = /^(untitled|sans titre|unbenannt|document\d*|microsoft (word|powerpoint)|slide \d|title|book|print|layout \d|.*\.(docx?|indd|qxd|tex|dvi|pdf|rtf|pmd|p65|odt|html?|pages|ps|eps)$)/i;
async function about(doc) {
  const info = { outline: [], labels: null, lang: null, title: null, author: null, year: null };
  try {
    const m = await doc.getMetadata(), i = m.info || {}, x = k => { try { const v = m.metadata && m.metadata.get(k); return Array.isArray(v) ? v.join(', ') : v; } catch { return null; } };
    const t = String(i.Title || x('dc:title') || '').replace(/^microsoft word\s*-\s*/i, '').trim(), a = String(i.Author || x('dc:creator') || '').trim();
    if (t.length > 2 && !JUNK.test(t) && !/^[\w-]{0,40}\d{4,}$/.test(t)) info.title = t;
    if (a.length > 2 && /\p{L}\s+\p{L}/u.test(a) && !/^(admin|user|owner|unknown|author|pc|windows|scan)/i.test(a)) info.author = a;
    info.lang = (i.Language || '').slice(0, 2).toLowerCase() || null;
  } catch { /* metadata is a nicety */ }
  try { info.labels = await doc.getPageLabels(); } catch { /* same */ }
  try {
    const flat = []; const walk = (list, level) => { for (const o of list || []) { if (flat.length > 3000) return; flat.push({ o, level }); walk(o.items, level + 1); } }; walk(await doc.getOutline(), 0);
    for (const { o, level } of flat) {
      const e = { title: (o.title || '').replace(/[\s\u0000-\u001f]+/g, ' ').trim(), level };
      try {
        const d = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
        if (d) {
          e.page = typeof d[0] === 'number' ? d[0] : await doc.getPageIndex(d[0]);
          const kind = d[1] && d[1].name, y = kind === 'XYZ' ? d[3] : kind === 'FitH' || kind === 'FitBH' ? d[2] : kind === 'FitR' ? d[5] : null;
          if (typeof y === 'number') e.y = (await doc.getPage(e.page + 1)).getViewport({ scale: 1 }).convertToViewportPoint(typeof d[2] === 'number' && kind === 'XYZ' ? d[2] : 0, y)[1];
        }
      } catch { /* a dangling bookmark */ }
      if (e.title) info.outline.push(e);
    }
  } catch { /* no outline */ }
  return info;
}

/** Layout analysis in a worker, or here if workers are unavailable. */
export function analysePages({ raws, fonts, info }) {
  const here = async () => (await import('./index.js')).analyse(raws, fonts, info);
  return new Promise((resolve, reject) => {
    let w; const done = (f, v) => { try { w.terminate(); } catch { /* gone */ } f(v); };
    try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { here().then(resolve, reject); return; }
    w.onmessage = ({ data }) => data.book ? done(resolve, data.book) : done(reject, new Error(data.error));
    w.onerror = e => { e.preventDefault?.(); try { w.terminate(); } catch { /* gone */ } here().then(resolve, reject); };
    w.postMessage({ raws, fonts, info });
  });
}

/* ---------- drawing ---------- */

const MAX_AREA = 16e6;      // iOS refuses larger canvases
/** Draws a page, or the part of it inside rect (points, top-left origin), onto a canvas of its own. bare: without its words. */
export async function drawPage(doc, index, { scale = 1, rect = null, canvas = null, signal, bare = false } = {}) {
  const words = bare ? await pdfjs().then(({ OPS }) => new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText])) : null, page = await doc.getPage(index + 1), full = page.getViewport({ scale: 1 }), r = rect || [0, 0, full.width, full.height];
  const w = Math.max(1, r[2] - r[0]), h = Math.max(1, r[3] - r[1]), k = Math.min(scale, Math.sqrt(MAX_AREA / (w * h)), 8000 / w, 8000 / h);
  const c = canvas || document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
  const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const task = page.render({ canvas: c, canvasContext: g, viewport: page.getViewport({ scale: k, offsetX: -r[0] * k, offsetY: -r[1] * k }), background: '#fff', ...(words ? { operationsFilter: (i, ops) => !words.has(ops.fnArray[i]) } : {}) });
  const abort = () => task.cancel(); if (signal) { if (signal.aborted) task.cancel(); signal.addEventListener('abort', abort, { once: true }); }
  try { await task.promise; } finally { signal && signal.removeEventListener('abort', abort); }
  return c;
}

export const toBlob = (canvas, type = 'image/webp', q = 0.86) => new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : canvas.toBlob(p => p ? ok(p) : no(new Error('The picture could not be encoded')), 'image/png'), type, q));

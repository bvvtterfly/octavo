/* Presses everything that can be pressed, one control after the other, and looks for errors and for values that should
 * never be seen (null, undefined, NaN …). Not a test with fixed expectations but a broom; it prints what it finds.
 *   node tests/e2e/sweep.mjs phone home,library [seconds]      places: home library notebook log appearance preferences book:<part of a file name>
 *   node tests/e2e/sweep.mjs phone walk:7 60                     a random walk; the number makes it repeatable
 *   TELL=1 names every control, FIRST='About|Menu' says what to begin with, SKIP='^Home' what to leave alone. */
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { app } from '../tools/app.mjs'; import * as D from '../tools/samples.mjs';
const [device = 'phone', where = 'home', secs = '55'] = process.argv.slice(2), DOCS = fileURLToPath(new URL('../docs/', import.meta.url)), end = Date.now() + secs * 1000;
const a = await app({ device }), P = a.page, found = new Map(), pressed = new Set(); P.setDefaultTimeout(2500); a.ctx.on('page', p => p.close().catch(() => {})); P.on('filechooser', () => {}); P.on('dialog', d => d.dismiss().catch(() => {}));
const pdf = n => ({ name: n, mimeType: 'application/pdf', buffer: fs.readFileSync(DOCS + n) }), FILES = [D.EPUB, D.DOCX, D.HTML, D.TXT, pdf('litcrit.pdf'), pdf('golestan.pdf'), pdf('scan-bad.pdf')];
const say = (what, at) => { if (!found.has(what)) { found.set(what, at); console.log(`! ${what}\n    after: ${at}`); } };
async function seed() {
  const ids = await a.add(FILES); await P.evaluate(async ids => {
    const g = n => import(new URL(`js/${n}.js`, document.baseURI).href), [L, M, S, T] = await Promise.all(['store/library', 'store/marks', 'ui/state', 'store/sessions'].map(g)); if (M.live.value.length) return; for (const k of ['reader', 'mark']) S.hint(k);
    const c = await S.cols.put({ name: 'Romantics' }), id = ids['litcrit.pdf']; await S.cols.put({ name: 'Letters', up: c.id }); await L.patch(id, { cols: [c.id], tags: ['thesis'], fav: 1 }); const { Book } = await g('reader/book');
    for (const [n, i] of Object.entries(ids)) { const m = await L.model(i).catch(() => null); if (!m) continue; const B = new Book(m, L.doc(i)), b = B.blocks.findIndex((x, k) => x.k === 'p' && B.len(k) > 60); if (b < 0) continue; const A = { b, o: 0 }, Z = { b, o: 40 }; await M.addMark({ doc: i, kind: 'hl', a: A, z: Z, c: 'saffron', n: n.length % 2 ? 'A note on this.' : '', tags: ['key'], ...B.context(A, Z) }); await M.addMark({ doc: i, kind: 'bm', a: A, z: A, ...B.context(A, Z) }); await L.setPlace(i, { b, o: 0, at: B.abs(A), frac: B.frac(B.abs(A)) }); await T.logReading(i, 700, 2500); }
  }, ids); return ids;
}
/** Everything a person can read on the screen, and what a screen reader would say. */
const look = at => P.evaluate(() => {
  const BAD = /\b(null|undefined|NaN|Infinity)\b|\[object |=>|\$\{/, out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { const e = n.parentElement; if (!BAD.test(n.data) || e.closest('script,style,pre')) continue; out.push(`text “${n.data.trim().slice(0, 90)}” in ${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`); }
  for (const e of document.querySelectorAll('[title],[aria-label],[alt],[placeholder],[data-l],[aria-valuetext],[href],input')) for (const k of ['title', 'aria-label', 'alt', 'placeholder', 'data-l', 'aria-valuetext', 'href', 'value']) { const v = e.getAttribute(k); if (v && BAD.test(v) && !/^blob:|^data:/.test(v)) out.push(`${k}=“${v.slice(0, 90)}” on ${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}`); }
  const st = document.querySelector('.stage'), org = document.querySelector('.org'); if (st && st.innerText.trim().length < 4 && !st.querySelector('img, canvas, figure')) out.push('the reading page is empty'); if (org && !org.querySelector('canvas, iframe, .leaf, .sheet, .foreign, x-html') && org.innerText.trim().length < 40) out.push('the original is empty');
  const wide = document.documentElement.scrollWidth - innerWidth; if (wide > 1 && document.querySelector('.house')) out.push(`the page is ${wide}px too wide`); if (document.querySelector('.recovery, .fallen')) out.push('the recovery screen: ' + document.body.innerText.slice(0, 200)); return out;
}).then(l => l.forEach(x => say(x, at))).catch(e => say('cannot look: ' + e.message.split('\n')[0], at));
const LIST = `(() => { const top = [...document.querySelectorAll('dialog[open], .veil')].pop() || document.querySelector('.panel'), box = top || document.body, seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 3 && r.height > 3 && s.visibility !== 'hidden' && s.pointerEvents !== 'none' && !e.disabled && !e.closest('[inert]') && !(e.closest('.strip') && (document.querySelector('.reader') || { dataset: {} }).dataset.bars === 'on') && (!e.closest('.stage, .org') || (r.top > 60 && r.bottom < innerHeight - 90 && r.left >= 0 && r.right <= innerWidth)); }; const l = [...box.querySelectorAll('button, a[href], input:not([type=file]), select, textarea, summary, [role=button], [role=slider]')].filter(seen); window.__list = l; const heading = top && top.classList.contains('menu') ? 'Menu ' + (top.innerText || '').trim().split('\\n')[0].slice(0, 24) : top ? (top.getAttribute('aria-label') || (top.querySelector('[aria-label]:not(button)') || { getAttribute: () => '' }).getAttribute('aria-label') || (top.querySelector('h1,h2,h3') || {}).innerText || 'dialogue').slice(0, 40) : ''; return l.map((e, i) => { const lab = e.closest('label'); return { i, box: heading, name: (e.getAttribute('aria-label') || e.innerText || e.title || (lab && lab.innerText) || e.placeholder || e.type || e.tagName).replace(/\\s+/g, ' ').trim().slice(0, 60).replace(/^Note \\d+$/, 'Note'), tab: e.getAttribute('role') === 'tab' || !!e.closest('[role=tablist], .tabs'), tag: e.tagName.toLowerCase() + (e.type ? ':' + e.type : '') }; }); })()`;
const errors = at => { for (const l of a.log.splice(0)) if (!/404|net::ERR|autofocus|Permissions policy|user gesture|API can only be initiated/.test(l)) say(l.split('\n').slice(0, 3).join(' | ').slice(0, 420), at); };
const shut = async () => { for (let i = 0; i < 4; i++) { if (!await P.evaluate(() => !!document.querySelector('dialog[open], .menu, .veil, .pop, .panel'))) return; await P.keyboard.press('Escape'); await P.waitForTimeout(130); } };
async function press(c) {
  const h = await P.evaluateHandle(i => window.__list[i], c.i); const e = h.asElement(); if (!e) return false;
  try {
    if (c.tag === 'select:select-one') { await P.evaluate(x => { if (x.options.length > 1) { x.selectedIndex = (x.selectedIndex + 1) % x.options.length; x.dispatchEvent(new Event('change', { bubbles: true })); } }, e); }
    else if (c.tag === 'input:range') { await e.focus(); await P.keyboard.press('ArrowRight'); await P.keyboard.press('ArrowRight'); }
    else if (/^(input:(text|search|number|password|url)|textarea)/.test(c.tag)) { await e.fill('7'); await P.waitForTimeout(150); }
    else if (c.tag === 'input:color') await P.evaluate(x => { x.value = '#336655'; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }, e);
    else if (/^input:(checkbox|radio)/.test(c.tag)) await P.evaluate(x => { (x.closest('label') || x).click(); }, e);
    else await e.click({ timeout: 1500 });
  } catch (x) { if (!/detached|not attached|not stable|navigat/.test(x.message)) say(`cannot be pressed: ${c.box ? c.box + ' › ' : ''}${c.name} (${c.tag}): ${x.message.split('\n').filter(l => /intercepts|outside|not visible|Timeout/.test(l)).slice(-1)[0] || x.message.split('\n')[0]}`.replace(/\s+/g, ' ').slice(0, 330), 'pressing it'); return false; }
  await P.waitForTimeout(170); return true;
}
/** In the reader the bars have to be there, and nothing may be marked, before the next control can be looked for. */
const bars = async () => { for (let i = 0; i < 3; i++) { if (await P.evaluate(() => { getSelection().removeAllRanges(); const r = document.querySelector('.reader'); return !r || r.dataset.bars === 'on' || !!document.querySelector('.panel, .pop, dialog[open], .menu'); })) return; await P.evaluate(() => document.activeElement && document.activeElement.blur()); await P.keyboard.press('Escape'); await P.waitForTimeout(160); } };
async function whole() { const n = await P.evaluate(async () => { const L = await import(new URL('js/store/library.js', document.baseURI).href); for (const d of L.docs.value.values()) if (d.deletedAt && !d.purged) await L.restore(d.id); return [...L.docs.value.values()].filter(d => !d.deletedAt && !d.purged).length; }).catch(() => 0); if (n < FILES.length) await seed().catch(e => say('cannot add again: ' + e.message.split('\n')[0], 'adding')); }
await a.open(); const ids = await seed(); let n = 0; await P.evaluate(async () => { const T = await import(new URL('js/ui/parts.js', document.baseURI).href); void T; }); await P.waitForFunction(() => !document.querySelector('.toast, .jobs > *'), null, { timeout: 12000 }).catch(() => {});
const LAST = /^(close|cancel|done|back|dismiss|not now|keep|menu|later)\b/i, FIRST = process.env.FIRST && new RegExp(process.env.FIRST), SKIP = process.env.SKIP && new RegExp(process.env.SKIP), order = c => LAST.test(c.name) ? 3 : c.tab ? 2 : FIRST && (FIRST.test(c.name) || FIRST.test(c.box)) ? 0 : 1;
/** Anything after anything: presses, turns the device, scrolls, types keys and reloads, in an order that a number decides. */
async function walk(seed) {
  let r = seed * 7919 + 17; const die = n => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 2147483648 * n); }, trail = [], sizes = { phone: [[390, 844], [844, 390]], small: [[360, 640], [640, 360]], tablet: [[820, 1180], [1180, 820]], desktop: [[1360, 860], [1000, 700], [700, 860]] }[device], books = Object.values(ids), KEYS = ['PageDown', 'PageUp', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'b', 'c', 'n', 'a', 'v', 'o', 'Escape', 'Escape', ']', '[', '+', '-', 't'];
  const LEAVE = /^(Back to the library|To the library|Octavo, home|Home|Library|Notebook|Log|Preferences|Remove from the library|Read the file again.*)$/; await P.evaluate(b => { location.hash = 'book-' + b; }, books[seed % books.length]); await P.waitForTimeout(700);
  while (Date.now() < end) {
    const k = die(100); let did = ''; n++;
    try {
      if (k < 5) { const [w, h] = sizes[die(sizes.length)]; did = `window ${w} × ${h}`; await P.setViewportSize({ width: w, height: h }); }
      else if (k < 7) { did = 'reload'; await P.waitForTimeout(600); await P.reload(); await P.waitForSelector('.house, .reader .stage[data-ready="1"], .reader .org, .waiting', { timeout: 9000 }); await P.waitForTimeout(500); }
      else if (k < 20) { const c = KEYS[die(KEYS.length)]; did = 'key ' + c; await P.keyboard.press(c); }
      else if (k < 32) { const v = P.viewportSize(), by = (die(2) ? 1 : -1) * (200 + die(1400)); did = 'wheel ' + by; await P.mouse.move(v.width * (die(2) ? .3 : .7), v.height * (die(2) ? .35 : .6)); await P.mouse.wheel(0, by); }
      else if (k < 40) { const v = P.viewportSize(), x = v.width * [.08, .5, .92][die(3)], y = v.height * (.3 + die(40) / 100); did = `tap ${Math.round(x)}, ${Math.round(y)}`; await P.mouse.click(x, y); }
      else if (k < 42) { did = 'another book'; await P.evaluate(b => { location.hash = 'book-' + b; }, books[die(books.length)]); await P.waitForTimeout(600); }
      else { const l = (await P.evaluate(LIST)).filter(c => !LEAVE.test(c.name) || die(8) === 0); if (!l.length) { did = 'Escape'; await P.keyboard.press('Escape'); } else { const c = l[die(l.length)]; did = `${c.box ? c.box + ' › ' : ''}${c.name}`; const f = found.size; await press(c); for (const [w] of [...found].slice(f)) if (/^cannot be pressed/.test(w)) { found.delete(w); console.log('    (only covered at that moment)'); } } }
    } catch (e) { if (!/Timeout|navigation|context was destroyed/.test(e.message)) say('the walk stumbled: ' + e.message.split('\n')[0], did); else if (did === 'reload') say('nothing opens after reloading', trail.slice(-8).join(' → ')); }
    trail.push(did); if (process.env.TELL) console.log(did); await P.waitForTimeout(260); const at = `seed ${seed}: … ${trail.slice(-9).join(' → ')}`; await look(at); errors(at); if (n % 25 === 0) await whole();
  }
}
for (const place of where.split(',')) {
  if (place.startsWith('walk:')) { await walk(+place.slice(5)); continue; }
  const book = place.startsWith('book:') ? place.slice(5) : null, boxes = new Map(), key = c => `${place}|${c.box}|${c.name}|${c.tag}`, fresh = l => l.filter(c => !pressed.has(key(c)) && !(SKIP && !c.box && SKIP.test(c.name))).sort((x, y) => order(x) - order(y) || x.i - y.i)[0];
  const away = now => book ? !now.startsWith('#book-') : !now.includes(place) && !(place === 'home' && now === ''), list = async () => { if (book) await bars(); return P.evaluate(LIST); };
  const back = async () => { await shut(); await P.evaluate(async ([p, b]) => { const S = await import(new URL('js/ui/state.js', document.baseURI).href); if (b && !location.hash.includes(b)) { S.go('home'); await new Promise(r => setTimeout(r, 60)); } location.hash = b ? 'book-' + b : p; }, [place, book && ids[Object.keys(ids).find(k => k.includes(book))]]); if (book) { await P.waitForSelector('.stage[data-ready="1"], .org', { timeout: 9000 }).catch(() => say('the book does not open: ' + book, 'going back')); await P.waitForTimeout(150); await bars(); } else await P.waitForTimeout(200); };
  /** Presses one control, looks at the result, and remembers what it opened. */
  const step = async (c, again) => {
    const at = `${place} › ${c.box ? c.box + ' › ' : ''}${c.name}`; if (!again) { pressed.add(key(c)); n++; if (process.env.TELL) console.log(at); } await press(c); if (!again) { await look(at); errors(at); }
    const now = await P.evaluate(() => location.hash); if (away(now)) { await look(at + ' (there)'); await back(); return; } const box = ((await P.evaluate(LIST))[0] || {}).box; if (box && box !== c.box && !boxes.has(box)) boxes.set(box, { by: c, left: 3 }); if (!again && n % 12 === 0) await whole();
  };
  await back(); await look('opening ' + place); errors('opening ' + place); let empty = 0;
  while (Date.now() < end) {
    const l = await list(), c = fresh(l); if (c) { empty = 0; await step(c); continue; }
    if (l.length && l[0].box) { const b = boxes.get(l[0].box); if (b) b.left = 0; const was = l[0].box; await shut(); const m = await list(); if (m.length && m[0].box === was) await back(); if (++empty > 12) break; continue; }
    const open = [...boxes.values()].find(b => b.left > 0); if (!open) { if (empty++) break; await back(); continue; } open.left--;                                  // a card or panel that closed before everything in it was pressed
    const path = []; for (let b = open; b && path.length < 4; b = b.by.box ? boxes.get(b.by.box) : null) path.unshift(b.by); for (const c of path) { const l = await list(), k = l.find(x => x.name === c.name && x.tag === c.tag && x.box === c.box); if (!k) break; await step(k, true); }
  }
  const undone = [...boxes].filter(([, b]) => b.left > 0).map(([k]) => k); if (undone.length) console.log(`(not finished in ${place}: ${undone.join(', ')})`);
}
console.log(`${device} ${where}: ${n} controls pressed, ${found.size} findings${Date.now() >= end ? ', stopped by the clock' : ''}`); await a.close();

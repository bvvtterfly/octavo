/* A reader's hand for the tests: taps, swipes and pinches as a touch screen reports them, and a look into the open book. */
const mod = (page, p, fn, arg) => page.evaluate(async ([p, f, a]) => { const m = await import(new URL('js/' + p, document.baseURI).href); return new Function('m', 'a', `return (${f})(m, a)`)(m, a); }, [p, fn.toString(), arg]);
export async function hand(a) {
  const page = a.page, cdp = await page.context().newCDPSession(page), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }), wait = ms => page.waitForTimeout(ms);
  const h = {
    wait, tap: (x, y) => page.touchscreen.tap(x, y),
    /** Moves a finger from one point to another. ms: how long it takes; slow swipes do not count as flicks. */
    async swipe([x0, y0], [x1, y1], { ms = 150, steps = 8 } = {}) { await touch('touchStart', [[x0, y0]]); for (let i = 1; i <= steps; i++) { await wait(ms / steps); await touch('touchMove', [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]]); } await touch('touchEnd', []); },
    /** Two fingers around a point, from one distance to another. */
    async pinch([x, y], from, to, { ms = 260, steps = 10 } = {}) { const p = d => [[x - d / 2, y], [x + d / 2, y]]; await touch('touchStart', p(from)); for (let i = 1; i <= steps; i++) { await wait(ms / steps); await touch('touchMove', p(from + (to - from) * i / steps)); } await touch('touchEnd', []); },
    /** Where the open book is, and what is on it. */
    now: () => mod(page, 'ui/reader.js', ({ reading: { session: s } }) => { const p = s.place.peek(), f = s.surface; return { at: p.at, b: p.b, o: p.o, frac: p.frac, page: p.page, total: p.total, kind: f && f.kind, span: f && f.span(), mode: s.mode.peek(), bars: document.querySelector('.reader').dataset.bars, hits: s.hits.peek().length, hit: s.hit.peek(), trail: s.trail.peek().length, marks: s.marks.peek().map(m => ({ id: m.id, kind: m.kind, c: m.c, s: m.s, q: m.q, n: m.n, tags: m.tags, a: m.a, z: m.z })), chars: s.book.chars }; }),
    text: (b, o, z) => mod(page, 'ui/reader.js', ({ reading: { session: s } }, [b, o, z]) => s.book.text(b).slice(o, z), [b, o, z]),
    doc: () => mod(page, 'ui/reader.js', ({ reading: { session: s } }) => JSON.parse(JSON.stringify(s.doc.peek()))),
    /** Chooses words of the page with the platform's selection, as a long press or a mouse does. */
    choose: (words, scroll) => page.evaluate(([t, scroll]) => { const w = document.createTreeWalker(document.querySelector('.stage'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.data.indexOf(t); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); const b = r.getBoundingClientRect(); if (!b.width || (!scroll && (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth))) continue; if (scroll) n.parentElement.scrollIntoView({ block: 'center' }); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; } return false; }, [words, scroll]),
    /** Waits until a condition on now() holds. */
    async until(is, ms = 5000, what = is.toString()) { const end = Date.now() + ms; for (;;) { const s = await h.now(); if (await is(s)) return s; if (Date.now() > end) throw new Error(`waited in vain for ${what}: ${JSON.stringify({ ...s, marks: s.marks.length })}`); await wait(60); } },
    /** The middle of what a selector finds within the window. */
    middle: sel => page.evaluate(sel => { const vh = innerHeight, vw = innerWidth; for (const e of document.querySelectorAll(sel)) for (const r of e.getClientRects()) { const x = r.left + r.width / 2, y = r.top + r.height / 2; if (r.width && x > 0 && x < vw && y > 0 && y < vh) { const hit = document.elementFromPoint(x, y); if (hit && (hit === e || e.contains(hit) || hit.contains(e))) return { x, y, top: r.top, bottom: r.bottom }; } } return null; }, sel),
    async bars(on = true) { const s = await h.now(); if ((s.bars === 'on') !== on) { const v = page.viewportSize(); if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await h.tap(v.width / 2, v.height * .45); else await page.keyboard.press('Escape'); await h.until(s => (s.bars === 'on') === on, 2500, 'the bars'); await wait(260); } },
    use: (p, fn, arg) => mod(page, p, fn, arg),
  };
  return h;
}

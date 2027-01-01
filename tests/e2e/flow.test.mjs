/* Reading in one long scroll: only a part of the book is laid out at a time, and none of this may be noticed. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { app } from '../tools/app.mjs'; import { hand } from '../tools/hand.mjs'; import { epub, web, prose } from '../tools/books.mjs';
const PIC = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#486"/></svg>`)}`;
const LONG = epub('A Long Book', 24, 40), WIDE = web('Wide Things', `<h1>Wide Things</h1><p>${prose(1)}</p><table>${[...Array(5).keys()].map(r => `<tr>${[...Array(14).keys()].map(c => `<td>cell ${r} ${c}</td>`).join('')}</tr>`).join('')}</table><p>${prose(2)}</p><pre>${'a very long line of code that does not wrap '.repeat(8)}</pre><p>Averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongwordwithoutanyplacetobreak and an address https://example.org/${'segment/'.repeat(30)}</p><img src="${PIC(1600, 700)}" alt="wide"><p>${prose(3)}</p>`);
const PICS = web('Pictures', [...Array(60).keys()].map(i => `<p>${prose(i)}</p>${i % 3 ? '' : `<p><img src="${PIC(300, 200 + i * 5)}" alt="picture ${i}"></p>`}`).join(''));
const open = async (device, files) => { const a = await app({ device }), h = await hand(a); await a.open(); await a.look({ ui: { hints: { reader: 1 } } }); await a.add(files); return { a, h, P: a.page }; };

test('a long book', async t => {
  const { a, h, P } = await open('phone', [LONG]);
  try {
    await a.read('A Long Book.epub'); await h.wait(400);
    await t.test('every paragraph passes by once and in order, and the text never jumps', async () => {
      const r = await h.use('ui/reader.js', async ({ reading: { session: s } }) => {
        const f = s.surface, B = s.book, box = document.querySelector('.stage .flow') || document.querySelector('.stage > *'), frame = () => new Promise(r => requestAnimationFrame(() => r())), seen = new Set(), jumps = [], order = []; let last = -1, most = 0;
        const top = () => { const r = box.getBoundingClientRect(); return [...box.querySelectorAll('[data-i]')].filter(e => { const q = e.getBoundingClientRect(); return q.bottom > r.top && q.top < r.bottom; }); };
        const end = performance.now() + 24000; while (performance.now() < end) {
          const now = top(); for (const e of now) seen.add(+e.dataset.i); if (now[0]) { const i = +now[0].dataset.i; if (i < last) order.push([last, i]); last = i; } most = Math.max(most, box.querySelectorAll('[data-i]').length);
          const mark = now[now.length - 1], y0 = mark.getBoundingClientRect().top, s0 = box.scrollTop, room = box.scrollHeight - box.clientHeight - s0; if (room < 1) break; box.scrollTop = s0 + Math.min(640, room); const y1 = mark.getBoundingClientRect().top; await frame(); await frame(); if (mark.isConnected) { const moved = mark.getBoundingClientRect().top - y1; if (Math.abs(moved) > 1.5) jumps.push(Math.round(moved)); }
        }
        return { seen: seen.size, all: B.blocks.length, order, jumps, most, frac: s.place.peek().frac };
      });
      assert.equal(r.seen, r.all); assert.deepEqual(r.order, []); assert.deepEqual(r.jumps, []); assert.ok(r.most < r.all / 2, `${r.most} of ${r.all} laid out at once`); await h.wait(300); assert.equal((await h.now()).frac, 1);
    });
    await t.test('a leap far ahead lands exactly, and from there one can go up as well as down', async () => { await h.use('ui/reader.js', m => { const s = m.reading.session, b = s.book.blocks.findIndex(x => x.h && s.book.text(s.book.blocks.indexOf(x)).includes('number1220')); s.jump({ b, o: 0 }); }); await h.wait(500); let s = await h.now(); assert.match(await h.text(s.b, 0, 60), /number1220/); for (let i = 0; i < 6; i++) { await h.swipe([190, 200], [190, 700]); await h.wait(260); } const n = await h.now(); assert.ok(n.at < s.at - 1500, `${n.at} is before ${s.at}`); });
    const still = async () => { let y = -1; for (;;) { const n = await P.evaluate(() => (document.querySelector('.stage .flow')).scrollTop); if (n === y) return h.now(); y = n; await h.wait(300); } };
    await t.test('turning the phone keeps the place', async () => { const s = await still(), word = (await h.text(s.b, s.o, s.o + 24)); await P.setViewportSize({ width: 844, height: 390 }); await h.wait(500); const n = await h.now(); assert.ok(Math.abs(n.at - s.at) < 160, `${s.at} → ${n.at} (${word})`); await P.setViewportSize({ width: 390, height: 844 }); await h.wait(500); const m = await h.now(); assert.ok(Math.abs(m.at - s.at) < 160, `${s.at} → ${m.at}`); });
    await t.test('it also does after the page was moved by hand, in either direction and if the window is another size only for a moment', async () => {
      const home = await still(); for (const [from, ...way] of [[[844, 390], [390, 844, 500], [844, 390, 500]], [[390, 844], [844, 390, 500], [390, 844, 500]], [[390, 844], [60, 844, 400], [390, 844, 500]], [[390, 844], [200, 600, 15], [844, 390, 15], [390, 844, 500]]]) {
        await P.setViewportSize({ width: from[0], height: from[1] }); await h.wait(500); await P.evaluate(() => document.querySelector('.stage .flow').scrollBy(0, 1234)); await h.wait(350); const s = await still(); assert.ok(s.at > 1000);
        for (const [width, height, ms] of way) { await P.setViewportSize({ width, height }); await h.wait(ms); } const n = await h.now(); assert.ok(Math.abs(n.at - s.at) < 90 && Math.abs(n.b - s.b) < 2, `${[from, ...way].join(' → ')}: ${s.b}/${s.at} → ${n.b}/${n.at}`);
      }
      await h.use('ui/reader.js', (m, b) => m.reading.session.jump({ b, o: 0 }), home.b); await h.wait(700);
    });
    await t.test('a page moved by the browser itself stays where it was moved to', async () => {
      const b = (await still()).b; await h.use('ui/reader.js', (m, b) => m.reading.session.jump({ b, o: 0 }), b + 1); await h.wait(500); const was = await h.now(); await P.evaluate(b => document.querySelector(`.stage [data-i="${b}"]`).scrollIntoView({ block: 'start' }), b + 9); await h.wait(400); const s = await h.now(); assert.ok(s.at > was.at + 1200, `${was.at} → ${s.at}`);
      await h.use('ui/reader.js', m => { const f = m.reading.session.surface; f.layout(f.look); }); await h.wait(900); assert.ok(Math.abs((await h.now()).at - s.at) < 160, `${s.at} → ${(await h.now()).at}`); await a.look({ type: { size: 21 } }); await h.wait(400); assert.ok(Math.abs((await h.now()).at - s.at) < 200, 'after a change of type');
    });
    await t.test('every change of type keeps the place', async () => { const s = await h.now(); for (const look of [{ type: { size: 25 } }, { type: { line: 2 } }, { type: { size: 15, para: 1.2 } }, { layout: { mx: 60 } }, { type: { font: 'atkinson' } }, { type: { size: 18, line: 1.55 } }]) { await a.look(look); await h.wait(260); const n = await h.now(); assert.ok(Math.abs(n.at - s.at) < 200, `${JSON.stringify(look)}: ${s.at} → ${n.at}`); } });
    assert.deepEqual(a.log.filter(l => !/404/.test(l)), []);
  } finally { await a.close(); }
});

test('wide things and pictures', async t => {
  const { a, h, P } = await open('small', [WIDE, PICS]);
  try {
    await t.test('nothing makes the page scroll sideways; tables and code scroll by themselves', async () => { await a.read('Wide Things.html'); await h.wait(500); const r = await P.evaluate(() => { const box = document.querySelector('.stage .flow') || document.querySelector('.stage > *'), out = [...box.querySelectorAll('.page [data-i]')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.sideways')).map(e => e.className + ' ' + Math.round(e.getBoundingClientRect().right)); return { box: box.scrollWidth - box.clientWidth, doc: document.documentElement.scrollWidth - innerWidth, out, own: [...box.querySelectorAll('.sideways, .k-pre')].some(e => e.scrollWidth > e.clientWidth + 10) }; }); assert.deepEqual(r, { box: 0, doc: 0, out: [], own: true }); });
    await t.test('pictures above that arrive later do not push the text away', async () => { await a.read('Pictures.html', { b: 60, o: 0 }); const y = () => P.evaluate(() => { const e = document.querySelector('.stage [data-i="60"]'); return e && Math.round(e.getBoundingClientRect().top); }); const y0 = await y(); assert.ok(y0 !== null); for (let i = 0; i < 6; i++) { await h.wait(150); assert.ok(Math.abs(await y() - y0) <= 2, `${y0} → ${await y()}`); } assert.ok(await P.evaluate(() => [...document.querySelectorAll('.stage .page img')].some(i => i.naturalWidth > 0))); });
    assert.deepEqual(a.log.filter(l => !/404/.test(l)), []);
  } finally { await a.close(); }
});

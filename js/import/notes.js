/* Which links are note references, and which elements are the notes. Books mark this properly, half properly or not at
 * all, so a link counts as a reference if it says so, or if it looks like one and the two ends point at each other. */
import { typesOf } from './walk.js';
import { render } from './inline.js';

const MARK = /^(\d{1,4}|[*∗†‡§¶‖#]{1,4}|[ivxlc]{1,6}|[a-z]{1,2}|[\u06f0-\u06f9\u0660-\u0669]{1,4})$/i;
const bare = s => s.replace(/[\s[\](){}.:]/g, '');
const cls = el => ' ' + (el.getAttribute('class') || '').toLowerCase().replace(/[_-]+/g, ' ') + ' ';
const BLOCKISH = /^(p|li|div|aside|section|dd|td|blockquote|figure|article)$/;
const block = el => { let e = el; while (e && !BLOCKISH.test(e.localName)) e = e.parentElement; return e; };
const starts = (a, b) => { let t = ''; const w = a.ownerDocument.createTreeWalker(b, 5); for (let n = w.nextNode(); n && n !== a; n = w.nextNode()) if (n.nodeType === 3) t += n.data; return !t.replace(/[\s[(]/g, ''); };

/** files: [{ body, css: Map, key(id), resolve(href) -> 'file#id' | null }] */
export function findNotes(files) {
  const byId = new Map(), refs = new Map(), hide = new Set(), back = new Set(), list = new Map(), seen = new Map(), want = new Set();
  files.forEach((f, i) => { for (const el of f.body.querySelectorAll('[id],a[name]')) { const k = f.key(el.id || el.getAttribute('name')); if (!byId.has(k)) byId.set(k, { el, f, i }); } });
  const links = [];
  files.forEach((f, i) => { for (const a of f.body.querySelectorAll('a[href]')) { const k = f.resolve(a.getAttribute('href')); if (!k) continue; want.add(k); links.push({ a, k, f, i }); } });
  const ownKeys = (a, f) => { const out = []; for (let e = a, n = 0; e && n < 3; e = e.parentElement, n++) { const id = e.id || e.getAttribute('name'); if (id) out.push(f.key(id)); if (BLOCKISH.test(e.localName)) break; } for (const e of a.querySelectorAll('[id]')) out.push(f.key(e.id)); const p = a.previousElementSibling; if (p && p.id && !p.textContent.trim()) out.push(f.key(p.id)); return out; };

  for (const { a, k, f } of links) {
    const types = typesOf(a), c = cls(a), t = a.textContent.trim(), target = byId.get(k);
    if (/\bbacklink\b/.test(types) || /\s(backlink|footnote back(ref|link)?|reversefootnote|mw cite backlink)\s/.test(c) || /^[↩↑⏎⤴^«‹\ufe0e\ufe0f\s]+$/.test(t)) { back.add(a); continue; }
    const said = /\b(noteref|annoref)\b/.test(types) || /\s(noteref|footnote ref|fnref|footnoteref|note ref|fnanchor|footnote anchor|footnote reference)\s/.test(c) || !!a.closest('sup.reference,.footnote-ref');
    if (!target) continue;
    const mark = bare(t); if (!MARK.test(mark) && !(said && mark.length < 12)) continue;
    const host = noteElement(target.el); if (!host || host.contains(a)) continue;
    if (!said) {
      const css = f.css.get(a) || {}, kid = a.firstElementChild && f.css.get(a.firstElementChild) || {}, raised = !!a.closest('sup') || !!a.querySelector('sup') || css['vertical-align'] === 'super' || kid['vertical-align'] === 'super' || /^[[(].*[\])]$/.test(t);
      const b = block(a); if (b && starts(a, b) && !/^h\d$/.test(a.parentElement.localName)) continue;       // the number at the head of a note, linking back
      const mine = new Set(ownKeys(a, f)), returns = [...host.querySelectorAll('a[href]')].some(x => mine.has(target.f.resolve(x.getAttribute('href'))));
      const text = host.textContent.trim(), leads = bare(text.slice(0, mark.length + 6)).startsWith(mark);
      const glued = /^\d+$/.test(mark) && a.previousSibling && a.previousSibling.nodeType === 3 && /\S$/.test(a.previousSibling.data) && /[↩⤴↑]\ufe0e?\s*$/.test(text);
      if (!(returns || glued || (raised && (leads || host.localName === 'li' || host.hasAttribute('data-m'))))) continue;
      if (host.localName.match(/^(section|article)$/) || text.length > 12000) continue;
    }
    let id = seen.get(host);
    if (!id) {
      id = 'n' + (list.size + 1); seen.set(host, id);
      const ht = typesOf(host), hc = cls(host), aside = host.localName === 'aside' && (/note/.test(ht + hc) || said), gone = host.hasAttribute('hidden') || (target.f.css.get(host) || {}).display === 'none';
      if (aside || gone || /\bfootnote\b/.test(ht)) hide.add(host);
      list.set(id, { n: mark, key: k, el: host, f: target.f, inflow: !hide.has(host) });
      for (const x of host.querySelectorAll('a[href]')) { const to = target.f.resolve(x.getAttribute('href')), m = bare(x.textContent); if (to && byId.has(to) && (m === '' || m === mark || /^[a-z]$/.test(m) || /^[↩↑^]/.test(m)) && byId.get(to).f === f && (byId.get(to).el.contains(a) || a.contains(byId.get(to).el) || a.closest('sup,span,p')?.contains(byId.get(to).el))) { if (starts(x, block(x) || host) && hide.has(host) || !m) back.add(x); else if (!/^\d/.test(m)) back.add(x); else (list.get(id).lead ||= []).push(x); } }
    }
    const sup = a.closest('sup'), whole = sup && bare(sup.textContent) === mark && !sup.querySelector('a[href] ~ a[href]') ? sup : a;
    refs.set(whole, id);
  }
  return { refs, hide, back, list, want };
}

/** The element that holds the whole note, given whatever the link points at. */
function noteElement(el) {
  let e = el;
  if (el.localName === 'dt') return el.nextElementSibling || el;
  if (!BLOCKISH.test(e.localName)) { const n = e.nextElementSibling; if (!e.textContent.trim() && n && BLOCKISH.test(n.localName) && !block(e.parentElement)?.textContent.trim()) return n; e = block(e); }
  if (!e || e.localName === 'body') return null;
  for (let p = e.parentElement, k = 0; p && k < 2; p = p.parentElement, k++) if (/\s(footnote|endnote|note|fn)\s/.test(cls(p)) && /^(div|aside|li|section)$/.test(p.localName) && p.textContent.length < 9000) { e = p; break; } else if (p.localName === 'li' && p.firstElementChild === e) { e = p; break; }
  return e;
}

/** The note as inline markup, without its own number. */
export function noteHtml(walker, n, host) {
  const bs = walker.within(n.el, null, { host });
  const first = bs.find(b => b.runs && b.runs.some(r => r.s)), esc = n.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (first) {
    const re = new RegExp(`^\\s*[\\[(]?\\s*${esc}\\s*[\\])]?\\s*[.):]?\\s*`); let lead = '', cut = 0;
    for (const r of first.runs) { if (r.s === undefined) { if (r.id !== undefined || r.pg !== undefined) continue; break; } lead += r.s; cut++; if (lead.length > n.n.length + 6) break; }
    const m = re.exec(lead); if (m) { let k = m[0].length; for (const r of first.runs) { if (r.s === undefined) continue; if (!cut-- || k <= 0) break; const c = Math.min(k, r.s.length); r.s = r.s.slice(c); k -= c; } }
  }
  return bs.map(b => { if (b.k === 'fig') return b.a ? `<img data-a="${b.a}" alt="">` : ''; if (b.k === 'table') return ''; const h = render(b.runs.filter(r => r.id === undefined && r.pg === undefined), { verse: b.k === 'verse' }).h.trim(); return b.m && !(b === first) ? b.m + ' ' + h : h; }).filter(Boolean).join('<br>');
}

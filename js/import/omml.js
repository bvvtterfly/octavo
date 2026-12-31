/* Word's equation markup -> MathML, for the structures that occur in practice. */
import { esc, escA } from './inline.js';
const kids = (e, n) => [...e.children].filter(c => c.localName === n), kid = (e, n) => kids(e, n)[0] || null;
const val = (e, path, d = '') => { let x = e; for (const p of path.split('/')) { x = x && kid(x, p); } return x ? x.getAttribute('m:val') ?? x.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/math', 'val') ?? d : d; };
const row = h => `<mrow>${h}</mrow>`, part = (e, n) => { const x = kid(e, n); return row(x ? inner(x) : ''); };
const on = (e, path) => { let x = e; for (const p of path.split('/')) x = x && kid(x, p); return !!x && !/^(0|false|off)$/.test(x.getAttribute('m:val') || ''); };

function tokens(t, upright) {
  let h = '';
  for (const m of t.matchAll(/(\d+(?:[.,]\d+)*)|(\p{L}\p{M}*)|(\s+)|(.)/gu)) h += m[1] ? `<mn>${esc(m[1])}</mn>` : m[2] ? `<mi${upright ? ' mathvariant="normal"' : ''}>${esc(m[2])}</mi>` : m[3] ? '<mspace width="0.25em"></mspace>' : `<mo>${esc(m[4])}</mo>`;
  return h;
}
const inner = e => [...e.children].map(node).join('');
function node(e) {
  switch (e.localName) {
    case 'r': { const t = kids(e, 't').map(x => x.textContent).join(''); return tokens(t, val(e, 'rPr/sty') === 'p' || on(e, 'rPr/nor')); }
    case 'f': { const ty = val(e, 'fPr/type'); if (ty === 'lin') return part(e, 'num') + '<mo>/</mo>' + part(e, 'den'); return `<mfrac${ty === 'noBar' ? ' linethickness="0"' : ''}>${part(e, 'num')}${part(e, 'den')}</mfrac>`; }
    case 'sSup': return `<msup>${part(e, 'e')}${part(e, 'sup')}</msup>`; case 'sSub': return `<msub>${part(e, 'e')}${part(e, 'sub')}</msub>`;
    case 'sSubSup': return `<msubsup>${part(e, 'e')}${part(e, 'sub')}${part(e, 'sup')}</msubsup>`; case 'sPre': return `<mmultiscripts>${part(e, 'e')}<mprescripts></mprescripts>${part(e, 'sub')}${part(e, 'sup')}</mmultiscripts>`;
    case 'rad': return on(e, 'radPr/degHide') || !kid(e, 'deg') || !kid(e, 'deg').children.length ? `<msqrt>${part(e, 'e')}</msqrt>` : `<mroot>${part(e, 'e')}${part(e, 'deg')}</mroot>`;
    case 'nary': { const c = val(e, 'naryPr/chr', '∫') || '∫', under = val(e, 'naryPr/limLoc') === 'undOvr' || (!val(e, 'naryPr/limLoc') && !/[∫∮]/.test(c)), op = `<mo largeop="true">${esc(c)}</mo>`; return (under ? `<munderover>${op}${part(e, 'sub')}${part(e, 'sup')}</munderover>` : `<msubsup>${op}${part(e, 'sub')}${part(e, 'sup')}</msubsup>`) + part(e, 'e'); }
    case 'd': { const b = val(e, 'dPr/begChr', '('), z = val(e, 'dPr/endChr', ')'), s = val(e, 'dPr/sepChr', '|'); return row(`<mo stretchy="true">${esc(b)}</mo>` + kids(e, 'e').map(x => row(inner(x))).join(`<mo>${esc(s)}</mo>`) + `<mo stretchy="true">${esc(z)}</mo>`); }
    case 'func': { const f = kid(e, 'fName'); return (f && f.children.length === 1 && f.firstElementChild.localName === 'r' ? `<mi mathvariant="normal">${esc(f.textContent.trim())}</mi>` : f ? row(inner(f)) : '') + '<mspace width="0.17em"></mspace>' + part(e, 'e'); }
    case 'acc': return `<mover accent="true">${part(e, 'e')}<mo>${esc(val(e, 'accPr/chr', '\u0302') || '\u0302')}</mo></mover>`; case 'bar': return val(e, 'barPr/pos') === 'top' ? `<mover accent="true">${part(e, 'e')}<mo>¯</mo></mover>` : `<munder>${part(e, 'e')}<mo>_</mo></munder>`;
    case 'groupChr': { const c = `<mo stretchy="true">${esc(val(e, 'groupChrPr/chr', '⏟'))}</mo>`; return val(e, 'groupChrPr/pos') === 'top' ? `<mover>${part(e, 'e')}${c}</mover>` : `<munder>${part(e, 'e')}${c}</munder>`; }
    case 'limLow': return `<munder>${part(e, 'e')}${part(e, 'lim')}</munder>`; case 'limUpp': return `<mover>${part(e, 'e')}${part(e, 'lim')}</mover>`;
    case 'm': return `<mtable>${kids(e, 'mr').map(r => `<mtr>${kids(r, 'e').map(c => `<mtd>${inner(c)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`; case 'eqArr': return `<mtable columnalign="left">${kids(e, 'e').map(c => `<mtr><mtd>${inner(c)}</mtd></mtr>`).join('')}</mtable>`;
    case 'borderBox': return `<menclose notation="box">${part(e, 'e')}</menclose>`; case 'phant': return `<mphantom>${part(e, 'e')}</mphantom>`; case 'box': case 'e': case 'oMath': return row(inner(e));
    default: return /Pr$/.test(e.localName) ? '' : inner(e);
  }
}
export const omml = (e, block) => `<math${block ? ' display="block"' : ''}${escA('')}>${row(inner(e))}</math>`;

/* The front door for files: decides what a file really is, from its bytes, and hands it to the right reader.
 * Whatever the format, the result has one shape (docs/ARCHITECTURE.md §2). */
import { ImportError } from './epub.js';
import { Cancelled } from './pdf/engine.js';
import { Zip } from './zip.js';
import { textOf } from './inline.js';
import { settleLang } from './lang.js';
export { ImportError, Cancelled };

/** Raised when a reader improves enough that old extractions are worth redoing. */
export const PARSER = { pdf: 3, epub: 2, docx: 1, html: 1, txt: 1 };
export const FORMATS = { pdf: 'PDF', epub: 'EPUB', docx: 'Word', html: 'Web page', txt: 'Text' };
export const ACCEPT = '.pdf,.epub,.docx,.docm,.html,.htm,.xhtml,.txt,.text,.md,.markdown,.zip,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/html,text/plain,text/markdown';

const has = (b, at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
const cannot = (what, hint) => new ImportError('unsupported', `${what} ${hint}`);

/** { format, bytes, name }. Unwraps a zip that holds a single readable document. */
export function identify(bytes, name = '') {
  if (!bytes.length) throw new ImportError('empty', 'This file is empty.');
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096)), ext = (/\.(\w+)$/.exec(name) || [, ''])[1].toLowerCase();
  if (head.slice(0, 1100).includes('%PDF-')) return { format: 'pdf', bytes, name };
  if (has(bytes, 0, 'PK')) {
    let zip; try { zip = new Zip(bytes); } catch { throw new ImportError('damaged', 'This file is damaged: its archive cannot be opened. It may not have finished downloading.'); }
    const names = zip.list(), mime = (zip.find('mimetype') && zip.text('mimetype') || '').trim();
    if (zip.find('octavo.json')) throw new ImportError('backup', 'This is an Octavo backup.');
    if (/epub/.test(mime) || zip.find('META-INF/container.xml')) return { format: 'epub', bytes, name };
    if (names.some(n => /^word\/document\d*\.xml$/i.test(n)) || (zip.find('[Content_Types].xml') && /wordprocessingml/.test(zip.text('[Content_Types].xml') || ''))) return { format: 'docx', bytes, name };
    if (/opendocument\.text/.test(mime)) throw cannot('This is an OpenDocument text.', 'Open it in LibreOffice, Word or Google Docs and save it as .docx, then import that.');
    if (names.some(n => /^(xl|ppt)\//.test(n)) || /opendocument/.test(mime)) throw cannot('This is a spreadsheet or a presentation.', 'Export it as a PDF and import that.');
    const docs = names.filter(n => /\.(pdf|epub|docx|html?|xhtml|txt|md)$/i.test(n) && !/(^|\/)(__MACOSX|\.)/.test(n));
    if (docs.length === 1) return identify(zip.bytes(docs[0]), docs[0].split('/').pop());
    throw cannot('This is a zip archive' + (docs.length ? ` with ${docs.length} documents inside.` : ' without a document inside.'), docs.length ? 'Unpack it and import the files; you can choose several at once.' : 'Octavo reads PDF, EPUB, Word, HTML and text files.');
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    const wide = new TextDecoder('utf-16le').decode(bytes.subarray(0, Math.min(bytes.length, 200000) & ~1));
    if (/EncryptedPackage/.test(wide)) throw new ImportError('locked', 'This Word document is protected with a password. Open it in Word, remove the password, and import it again.');
    throw cannot('This is a file from an old version of Office (before 2007).', 'Open it in Word, Pages or Google Docs and save it as .docx, then import that.');
  }
  if (/^\s*\{\\rtf/.test(head)) throw cannot('This is an RTF file.', 'Open it in Word, Pages or TextEdit and save it as .docx, then import that.');
  if (has(bytes, 60, 'BOOKMOBI') || has(bytes, 0, 'TPZ') || /^(mobi|azw\d?|kfx|prc)$/.test(ext)) throw cannot('This is a Kindle book.', 'If it has no copy protection, the free program Calibre can convert it to EPUB.');
  if (has(bytes, 0, 'AT&TFORM')) throw cannot('This is a DjVu scan.', 'Convert it to PDF and import that.');
  if (/^%!PS/.test(head)) throw cannot('This is a PostScript file.', 'Convert it to PDF and import that.');
  if (has(bytes, 0, 'bplist00') || ext === 'webarchive') throw cannot('This is a Safari web archive.', 'In Safari, choose Export as PDF, or save the page source, and import that.');
  if (/^(MIME-Version|From|Content-Type):/mi.test(head.slice(0, 600)) && /multipart\/related/i.test(head)) throw cannot('This is a web page saved as a single MHTML file.', 'Save it as “Webpage, HTML only” or as a PDF, and import that.');
  if (/<FictionBook/i.test(head)) throw cannot('This is an FB2 book.', 'The free program Calibre can convert it to EPUB.');
  if ((bytes[0] === 0x89 && has(bytes, 1, 'PNG')) || (bytes[0] === 0xff && bytes[1] === 0xd8) || has(bytes, 0, 'GIF8') || has(bytes, 8, 'WEBP') || has(bytes, 4, 'ftyp')) throw cannot('This is a picture or a video, not a document.', 'Octavo reads PDF, EPUB, Word, HTML and text files.');

  const wide = bytes[0] === 0xff && bytes[1] === 0xfe || bytes[0] === 0xfe && bytes[1] === 0xff, look = wide ? new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(bytes.subarray(0, 8192)) : head;
  const tags = (look.match(/<\/?(html|head|body|div|p|span|h[1-6]|table|meta|title|article|section|a|ul|li|br)\b[^>]*>/gi) || []).length;
  if (/<!doctype\s+html|<html[\s>]/i.test(look) || (tags >= 4 && !/^(md|markdown)$/.test(ext)) || (/^x?html?$/.test(ext) && tags)) return { format: 'html', bytes, name };
  if (!wide) {
    let odd = 0, nul = 0; const n = Math.min(bytes.length, 20000); for (let i = 0; i < n; i++) { const c = bytes[i]; if (c === 0) nul++; else if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12 && c !== 27 && c !== 26) odd++; }
    if (odd > 0.02 * n || (nul && nul < 0.15 * n && nul > 0.001 * n)) throw cannot('Octavo does not recognise this kind of file.', 'It reads PDF, EPUB, Word (.docx), HTML and text files.');
  }
  return { format: 'txt', bytes, name };
}

/**
 * Reads a document. opts: { progress(fraction, stage), signal, password, askPassword(wrongBefore) }.
 * Returns { format, parser, meta, blocks, toc, notes, pages, assets: Map(id -> { type, w, h, size, bytes() }), cover, coverBlob?,
 *           rtl, lang, aside, report, words, chars, password? }.
 */
export async function readDocument(file, opts = {}) {
  const { format, bytes, name } = file.format ? file : identify(file.bytes, file.name), progress = opts.progress || (() => {});
  let r;
  try {
    if (format === 'pdf') r = await readPdfBook(bytes, name, { ...opts, progress });
    else {
      progress(0, 'reading');
      if (format === 'epub') r = await (await import('./epub.js')).readEpub(bytes, { ...opts, progress: f => progress(f, 'reading') });
      else if (format === 'docx') r = await (await import('./docx.js')).readDocx(bytes, { ...opts, name, progress: f => progress(f, 'reading') });
      else if (format === 'html') r = await (await import('./html.js')).readHtml(bytes, { ...opts, name, progress: f => progress(f, 'reading') });
      else r = await (await import('./txt.js')).readTxt(bytes, { ...opts, name, progress: f => progress(f, 'reading') });
    }
  } catch (e) {
    if (e instanceof ImportError || e instanceof Cancelled) throw e;
    const x = new ImportError('failed', 'Something in this file could not be understood, so its text was not extracted.'); x.cause = e; throw x;
  }
  if (opts.signal && opts.signal.aborted) throw new Cancelled();
  const text = r.blocks.reduce((n, b) => n + textOf(b.h).length, 0), words = countWords(r.blocks);
  let sample = ''; for (const b of r.blocks) { if (sample.length > 40000) break; if (['p', 'quote', 'li', 'verse', 'bib', 'note'].includes(b.k)) sample += ' ' + textOf(b.h); }
  const lang = settleLang(r.lang || (r.meta && r.meta.lang) || '', sample); return { format, parser: PARSER[format], ...r, lang, chars: text, words };
}

export function countWords(blocks) {
  let n = 0; for (const b of blocks) { const t = textOf(b.h); const m = t.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’\u200c-]*/gu); if (m) n += /[\u3040-\u30ff\u4e00-\u9fff]/.test(t) ? Math.round((t.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length / 1.7) : m.length; } return n;
}

async function readPdfBook(bytes, name, { progress, signal, password, askPassword }) {
  const E = await import('./pdf/engine.js'); let doc;
  progress(0, 'opening');
  try { const o = await E.openPdf(bytes.slice(), { password, askPassword }); doc = o.doc; password = o.password; }
  catch (e) {
    if (e instanceof Cancelled || e.name === 'Cancelled') throw new Cancelled();
    if (/Password/.test(e.name)) throw new ImportError('locked', 'This PDF is protected with a password.');
    throw new ImportError('damaged', 'This PDF is damaged and cannot be opened. It may not have finished downloading.');
  }
  try {
    const read = await E.readPdf(doc, { signal, progress: f => progress(0.02 + 0.78 * f, 'reading') });
    progress(0.82, 'arranging');
    read.info.name = name; const book = await E.analysePages(read), info = read.info;
    progress(0.95, 'cover');
    let coverBlob = null; try { const p = await doc.getPage(1), v = p.getViewport({ scale: 1 }); coverBlob = await E.toBlob(await E.drawPage(doc, 0, { scale: Math.min(3, 640 / v.width), bare: !!(book.blocks[0] && book.blocks[0].bare) }), 'image/webp', 0.82); } catch { /* the generated cover serves */ }
    const { title, byline, ...rest } = book, own = t => (t || '').replace(/\s+/g, ' ').trim(), { noTitle } = await import('./pdf/front.js');
    const first = own(title), given = noTitle(own(info.title)) ? '' : own(info.title), t = first && given && first.length > 2.5 * given.length && first.toLowerCase().startsWith(given.toLowerCase()) ? given : first || given;
    return {
      ...rest, meta: { title: t || fromName(name), author: own(byline) || own(info.author), lang: book.lang || info.lang || '', year: info.year || '' }, assets: new Map(), cover: null, coverBlob,
      ...(password ? { password } : {}),
    };
  } finally { E.closePdf(doc); }
}
/** A title made from a file's name: signs that stand for spaces become spaces. */
export const fromName = n => { const s = (n || '').replace(/\.\w{2,5}$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim(); return !s.includes(' ') && s.split('-').length > 2 ? s.replace(/-+/g, ' ').trim() : !/ /.test(s) && s.split('.').length > 3 ? s.replace(/\.+/g, ' ').trim() : s; };

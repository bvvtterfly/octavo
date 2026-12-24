#!/usr/bin/env python3
"""Makes the pieces of the lending shelf, library/*.html, from Standard Ebooks sources (CC0).
Usage: python3 -I tools/build_starters.py <folder with se-emerson, se-keats, se-nietzsche, se-aurelius, se-woolf>"""
import re, sys, os, html
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'library'); os.makedirs(OUT, exist_ok=True)
text = lambda book, f: open(os.path.join(SRC, book, 'src/epub/text', f), encoding='utf8').read()
CSS = 'body{font:1.05em/1.55 Georgia,serif;max-width:36em;margin:3em auto;padding:0 1em}h1,h2,h3{font-weight:400;text-align:center}.i1{margin-left:1em}.i2{margin-left:2em}.i3{margin-left:3em}.i4{margin-left:4em}blockquote{margin:1em 2em}'

def body(x): return re.search(r'<body[^>]*>(.*)</body>', x, re.S).group(1)
def article(x, id):
    i = x.index(f'<article id="{id}"'); d = 0
    for m in re.finditer(r'<(/?)article\b', x[i:]):
        d += -1 if m.group(1) else 1
        if d == 0: return x[i:x.index('>', i + m.start()) + 1]
def tidy(x): return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t]*\n[ \t]*', '\n', re.sub(r'\s(xmlns(:\w+)?|epub:prefix)="[^"]*"', '', x)))

def piece(name, title, author, year, parts, notes=None, about=''):
    b, used = '\n'.join(parts), []
    def ref(m):
        n = re.search(r'#(note-\d+)"', m.group(0)).group(1); used.append(n); k = len(used); return f'<a href="#{n}" id="noteref-{k}" epub:type="noteref">{k}</a>'
    b = re.sub(r'<a href="endnotes\.xhtml#note-\d+"[^>]*epub:type="noteref"[^>]*>[^<]*</a>', ref, b)
    b = re.sub(r'<a href="[\w.-]*\.xhtml[^"]*"[^>]*>(.*?)</a>', r'\1', b, flags=re.S)
    b = re.sub(r'\s(xml:lang)="', ' lang="', b)
    if used:
        e, items = text(notes, 'endnotes.xhtml'), []
        for k, n in enumerate(used, 1):
            li = re.search(rf'<li id="{n}"[^>]*>(.*?)</li>', e, re.S).group(1); li = re.sub(r'<a href="[^"]*#noteref-\d+"[^>]*epub:type="backlink"[^>]*>.*?</a>', '', li, flags=re.S); li = re.sub(r'<a href="[\w.-]*\.xhtml[^"]*"[^>]*>(.*?)</a>', r'\1', li, flags=re.S); items.append(f'<li id="{n}" epub:type="endnote">{li}</li>')
        b += '\n<section epub:type="endnotes" role="doc-endnotes"><h2>Notes</h2><ol>' + '\n'.join(items) + '</ol></section>'
    t = lambda s: html.escape(s, quote=True)
    out = f'<!DOCTYPE html>\n<html xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><meta charset="utf-8"><title>{t(title)}</title><meta name="author" content="{t(author)}"><meta name="date" content="{year}"><meta name="description" content="{t(about)}"><style>{CSS}</style></head>\n<body><article><h1>{t(title)}</h1><p class="byline">{t(author)}</p>\n{tidy(b)}\n</article></body></html>\n'
    p = os.path.join(OUT, name + '.html'); open(p, 'w', encoding='utf8').write(out); words = len(re.sub(r'<[^>]+>', ' ', b).split()); print(name, os.path.getsize(p) // 1000, 'kB', words, 'words', len(used), 'notes')

def essay(book, f):      # the section's own title is the title of the piece
    x = re.sub(r'<h2 epub:type="title"[^>]*>.*?</h2>', '', body(text(book, f)), count=1, flags=re.S); return [re.sub(r'<(/?)article\b', r'<\1section', x)]
K = text('se-keats', 'poetry.xhtml'); down = lambda x: x
piece('emerson-poet', 'The Poet', 'Ralph Waldo Emerson', 1844, essay('se-emerson', 'the-poet.xhtml'), 'se-emerson', 'From Essays: Second Series. What a poet is for.')
piece('emerson-circles', 'Circles', 'Ralph Waldo Emerson', 1841, essay('se-emerson', 'circles.xhtml'), 'se-emerson', 'From Essays: First Series. Around every circle another can be drawn.')
piece('keats-odes', 'Odes and Other Poems', 'John Keats', 1819, [article(K, i) for i in ['ode-to-psyche', 'ode-to-a-nightingale', 'ode-on-a-grecian-urn', 'ode-on-melancholy', 'to-autumn', 'la-belle-dame-sans-merci', 'on-first-looking-into-chapmans-homer']], 'se-keats', 'The great odes, a ballad, and the sonnet on Chapman’s Homer.')
piece('nietzsche-prejudices', 'Prejudices of Philosophers', 'Friedrich Nietzsche', 1886, [body(text('se-nietzsche', 'preface.xhtml')), body(text('se-nietzsche', 'part-1.xhtml'))], 'se-nietzsche', 'The preface and first part of Beyond Good and Evil, translated by Helen Zimmern.')
piece('aurelius-meditations', 'Meditations, Books II and III', 'Marcus Aurelius', '', [body(text('se-aurelius', 'book-2.xhtml')), body(text('se-aurelius', 'book-3.xhtml'))], 'se-aurelius', 'Notes to himself, written on campaign. Translated by George Long.')
piece('woolf-jacob', 'Jacob’s Room, the First Chapters', 'Virginia Woolf', 1922, [body(text('se-woolf', f'chapter-{i}.xhtml')) for i in (1, 2, 3)], 'se-woolf', 'A novel about someone who is hardly ever in the room.')

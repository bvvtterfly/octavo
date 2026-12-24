#!/usr/bin/env python3
"""Typeset public-domain texts as realistic, awkward PDFs with known ground truth.

usage: make_pdfs.py <standard-ebooks-src-root> <out-dir>

Every PDF gets a <name>.truth.json next to it: the paragraphs, headings, verse and
notes that went in, so extraction quality can be measured rather than eyeballed.
"""
import json, os, re, subprocess, sys, random
from concurrent.futures import ThreadPoolExecutor
import xml.etree.ElementTree as ET

SRC, OUT = sys.argv[1], sys.argv[2]
X = '{http://www.w3.org/1999/xhtml}'
EP = '{http://www.idpf.org/2007/ops}type'
os.makedirs(OUT, exist_ok=True)
TEX = {'\\': r'\textbackslash{}', '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#', '_': r'\_', '{': r'\{', '}': r'\}',
       '~': r'\textasciitilde{}', '^': r'\textasciicircum{}', '\u2060': '', '\u200a': '', '\u00a0': '~', '\ufeff': '', '\u200d': ''}
esc = lambda s: ''.join(TEX.get(c, c) for c in (s or ''))
squash = lambda s: re.sub(r'\s+', ' ', re.sub('[\u2060\u200a\ufeff\u200d]', '', s or '').replace('\u00a0', ' ')).strip()
tag = lambda e: e.tag.replace(X, '') if isinstance(e.tag, str) else ''


class Book:
    def __init__(self, name):
        self.dir = os.path.join(SRC, name, 'src/epub/text')
        self.notes = {}
        p = os.path.join(self.dir, 'endnotes.xhtml')
        if os.path.exists(p):
            for li in ET.parse(p).iter(X + 'li'):
                self.notes[li.get('id')] = li

    def inline(self, e, notes_out, tex=True, in_note=False):
        """-> (latex, plain)"""
        t, p = esc(e.text), (e.text or '')
        for c in e:
            k, typ = tag(c), c.get(EP) or ''
            if k == 'a' and 'noteref' in typ:
                nid = (c.get('href') or '').split('#')[-1]
                li = self.notes.get(nid)
                if li is not None and not in_note:
                    parts = [self.inline(q, None, in_note=True) for q in li.iter(X + 'p')]
                    nt = ' '.join(a for a, _ in parts); np = squash(' '.join(b for _, b in parts))
                    if notes_out is not None: notes_out.append(np)
                    t += r'\footnote{%s}' % nt.strip()
            elif k == 'a' and 'backlink' in typ: pass
            elif k == 'br': t += ' \\\\ ' if not in_note else ' / '; p += '\n'
            else:
                a, b = self.inline(c, notes_out, in_note=in_note)
                if k in ('i', 'em', 'cite') and a.strip(): a = r'\textit{%s}' % a if k != 'em' else r'\emph{%s}' % a
                elif k == 'strong' and a.strip(): a = r'\textbf{%s}' % a
                elif k == 'b' and a.strip(): a = r'\textsc{%s}' % a.lower()
                t += a; p += b
            t += esc(c.tail); p += c.tail or ''
        return t, p

    def blocks(self, file):
        root = ET.parse(os.path.join(self.dir, file)).getroot()
        out = []
        def walk(e, ctx):
            for c in e:
                k, typ = tag(c), c.get(EP) or ''
                if k in ('h1', 'h2', 'h3', 'h4'):
                    n = []; t, p = self.inline(c, n); out.append(dict(k='h', tex=squash(t), text=squash(p), notes=n, level=int(k[1])))
                elif k == 'blockquote':
                    kind = 'epigraph' if 'epigraph' in typ else 'quote'
                    verse = any(x in typ for x in ('verse', 'poem', 'song'))
                    walk(c, dict(kind=('verse' if verse else kind), epi='epigraph' in typ))
                elif k == 'p':
                    n = []; t, p = self.inline(c, n)
                    if '\\\\' in t or ctx.get('kind') == 'verse':
                        lines = [squash(x) for x in p.split('\n') if squash(x)]
                        tl = [x.strip() for x in re.split(r'\\\\', t) if x.strip()]
                        out.append(dict(k='verse', tex=tl, text='\n'.join(lines), notes=n))
                    elif squash(p): out.append(dict(k=ctx.get('kind') or 'p', tex=re.sub(r'\s+', ' ', t).strip(), text=squash(p), notes=n))
                elif k == 'cite':
                    t, p = self.inline(c, None); out.append(dict(k='cite', tex=squash(t), text=squash(p), notes=[]))
                elif k == 'hr': out.append(dict(k='hr', tex='', text='', notes=[]))
                else: walk(c, ctx)
        walk(root.find(X + 'body'), {})
        return out


def body(blocks, dropcap=False, chapter='chapter', noindent_after=True):
    o, first = [], False
    for b in blocks:
        k = b['k']
        if k == 'h':
            o.append('\\%s{%s}' % (chapter if b['level'] <= 2 else 'section*', b['tex'])); first = True
        elif k == 'verse': o.append('\\begin{verse}\n%s\n\\end{verse}' % ' \\\\\n'.join(b['tex']))
        elif k in ('quote', 'epigraph'): o.append('\\begin{quote}%s\\end{quote}' % b['tex'])
        elif k == 'cite': o.append('{\\raggedleft\\small %s\\par}' % b['tex'])
        elif k == 'hr': o.append('\\begin{center}* \\quad * \\quad *\\end{center}')
        else:
            t = b['tex']
            if first and dropcap and re.match(r'[A-Z][a-z]* ?[a-z]', t):
                m = re.match(r'([A-Z])([a-z]*)', t); t = '\\lettrine{%s}{%s}%s' % (m[1], m[2], t[m.end():])
            o.append(t); first = False
    return '\n\n'.join(o)


def tex(name, src, engine='xelatex', runs=2):
    d = os.path.join(OUT, 'tex_' + name); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, name + '.tex'), 'w').write(src)
    for _ in range(runs):
        r = subprocess.run([engine, '-interaction=nonstopmode', name + '.tex'], cwd=d, capture_output=True, text=True, errors='replace', timeout=100)
    pdf = os.path.join(d, name + '.pdf')
    if not os.path.exists(pdf): print(name, 'FAILED', r.stdout[-1500:]); return
    os.replace(pdf, os.path.join(OUT, name + '.pdf'))
    m = re.search(r'Output written on .*?\((\d+) pages', r.stdout); print(name, m[1] if m else '?', 'pages')


def truth(name, blocks, **kw):
    json.dump(dict(blocks=[{k: v for k, v in b.items() if k != 'tex'} for b in blocks], **kw), open(os.path.join(OUT, name + '.truth.json'), 'w'), ensure_ascii=False, indent=0)


FONT = r'''\usepackage{fontspec}\setmainfont{%s}[Ligatures=TeX]'''


def emerson():  # trade book: 6x9, running heads, drop caps, footnotes, epigraph verse
    b = Book('se-emerson'); bl = []
    for f in ('self-reliance', 'compensation', 'friendship', 'the-poet', 'experience'): bl += b.blocks(f + '.xhtml')
    truth('emerson_book', bl)
    tex('emerson_book', r'''\documentclass[10pt,twoside]{memoir}
\setstocksize{9in}{6in}\settrimmedsize{\stockheight}{\stockwidth}{*}\setlrmarginsandblock{0.85in}{0.7in}{*}\setulmarginsandblock{0.9in}{0.85in}{*}\checkandfixthelayout
''' + FONT % 'EB Garamond' + r'''\usepackage{lettrine}\chapterstyle{plain}\setsecnumdepth{none}
\makeevenhead{headings}{\thepage}{\textsc{essays: first and second series}}{}\makeoddhead{headings}{}{\textit{\leftmark}}{\thepage}
\renewcommand{\chaptermark}[1]{\markboth{#1}{#1}}
\begin{document}\frontmatter\title{Essays}\author{Ralph Waldo Emerson}\date{}\maketitle\tableofcontents\mainmatter
''' + body(bl, True) + r'\end{document}')


def nietzsche():  # numbered aphorisms, A4 single column, Times, footers with page numbers
    b = Book('se-nietzsche'); bl = b.blocks('preface.xhtml') + b.blocks('part-1.xhtml') + b.blocks('part-4.xhtml') + b.blocks('part-9.xhtml')
    truth('nietzsche_a4', bl)
    tex('nietzsche_a4', r'''\documentclass[12pt,a4paper]{report}\usepackage[T1]{fontenc}\usepackage[utf8]{inputenc}\usepackage{mathptmx}\usepackage{textcomp}\usepackage[a4paper,margin=1.1in]{geometry}
\usepackage{fancyhdr}\pagestyle{fancy}\fancyhf{}\fancyfoot[C]{\thepage}\fancyhead[R]{\small Beyond Good and Evil}\linespread{1.25}\setcounter{secnumdepth}{-1}
\DeclareUnicodeCharacter{2042}{***}\begin{document}
''' + body(bl) + r'\end{document}', 'pdflatex')


REFS = r'''Abrams, M. H. \textit{The Mirror and the Lamp: Romantic Theory and the Critical Tradition}. New York: Oxford University Press, 1953.
Auerbach, Erich. \textit{Mimesis: The Representation of Reality in Western Literature}. Translated by Willard R. Trask. Princeton: Princeton University Press, 1953.
Bakhtin, M. M. \textit{The Dialogic Imagination: Four Essays}. Edited by Michael Holquist. Translated by Caryl Emerson and Michael Holquist. Austin: University of Texas Press, 1981.
Bloom, Harold. \textit{The Anxiety of Influence: A Theory of Poetry}. 2nd ed. New York: Oxford University Press, 1997.
Empson, William. \textit{Seven Types of Ambiguity}. London: Chatto and Windus, 1930.
Frye, Northrop. \textit{Anatomy of Criticism: Four Essays}. Princeton: Princeton University Press, 1957.
Hartman, Geoffrey H. “Romanticism and ‘Anti-Self-Consciousness.’” \textit{Centennial Review} 6, no. 4 (1962): 553–65.
Richards, I. A. \textit{Practical Criticism: A Study of Literary Judgment}. London: Kegan Paul, Trench, Trübner, 1929.
Vendler, Helen. \textit{The Odes of John Keats}. Cambridge, MA: Harvard University Press, 1983.
Wimsatt, W. K., and Monroe C. Beardsley. “The Intentional Fallacy.” \textit{Sewanee Review} 54, no. 3 (1946): 468–88.'''.split('\n')
detex = lambda s: squash(re.sub(r'\\text(it|bf|sc)\{([^}]*)\}', r'\2', s))


def litcrit():  # journal article in literary criticism: block quotes, verse quotes, footnotes, works cited, page 211
    e, n = Book('se-emerson'), Book('se-nietzsche')
    ps = [b for b in e.blocks('the-poet.xhtml') if b['k'] == 'p' and not b['notes']]
    qs = [b for b in n.blocks('part-9.xhtml') if b['k'] == 'p' and 300 < len(b['text']) < 700]
    keats = [['Thou still unravish’d bride of quietness,', 'Thou foster-child of silence and slow time,', 'Sylvan historian, who canst thus express', 'A flowery tale more sweetly than our rhyme:'],
             ['Forlorn! the very word is like a bell', 'To toll me back from thee to my sole self!', 'Adieu! the fancy cannot cheat so well', 'As she is fam’d to do, deceiving elf.'],
             ['Season of mists and mellow fruitfulness,', 'Close bosom-friend of the maturing sun;', 'Conspiring with him how to load and bless', 'With fruit the vines that round the thatch-eves run;']]
    fns = [r'See Abrams, \textit{The Mirror and the Lamp}, 21–26; compare Frye, \textit{Anatomy of Criticism}, 95–104.', r'Vendler, \textit{The Odes of John Keats}, 116.', r'The phrase recurs in the letters of 1817; see also Bloom, \textit{Anxiety}, 5–16, where the argument is reversed.',
           r'Empson, \textit{Seven Types}, 3.', r'I owe this observation to a conversation with colleagues at the summer seminar.', r'Hartman, “Romanticism,” 553.', r'Wimsatt and Beardsley, “Intentional Fallacy,” 470; for a dissenting view see Richards, \textit{Practical Criticism}, 180–88, and the exchange that followed in subsequent issues of the journal.']
    heads = ['The Poet as Sayer', 'Ornament and Necessity', 'A Grammar of Forms', 'Conclusion']
    bl = [dict(k='title', tex='', text='The Sayer and the Seen: Emerson, Keats, and the Romantic Image', notes=[])]
    i = 0
    for s, h in enumerate(heads):
        bl.append(dict(k='h', level=3, tex=h, text=h, notes=[]))
        for j in range(5):
            if i >= len(ps): break
            b = dict(ps[i]); f = fns[i % len(fns)]
            m = [x.end() for x in re.finditer(r'[a-z][.;,]”? ', b['tex'])]
            if m and i % 2 == 0:
                at = m[len(m) // 2] - 1; b['tex'] = b['tex'][:at] + r'\footnote{%s}' % f + b['tex'][at:]; b['notes'] = [detex(f)]
            bl.append(b); i += 1
            if j == 1 and s < len(qs): bl.append(dict(qs[s], k='quote', notes=[], tex=re.sub(r'\\footnote\{.*\}', '', qs[s]['tex'])))
            if j == 3 and s < len(keats): bl.append(dict(k='verse', tex=keats[s], text='\n'.join(keats[s]), notes=[]))
    bl.append(dict(k='h', level=3, tex='Works Cited', text='Works Cited', notes=[]))
    refs = [dict(k='bib', tex=r, text=detex(r), notes=[]) for r in REFS]
    main = body([dict(b, level=3) if b['k'] == 'h' else b for b in bl if b['k'] != 'title'])
    tex('litcrit', r'''\documentclass[11pt,twoside]{article}\usepackage[paperwidth=6.75in,paperheight=10in,top=1in,bottom=0.95in,inner=1in,outer=0.9in]{geometry}
''' + FONT % 'Linux Libertine O' + r'''\usepackage{fancyhdr,titlesec}\pagestyle{fancy}\fancyhf{}\renewcommand{\headrulewidth}{0pt}
\fancyhead[LE]{\thepage}\fancyhead[CE]{\small\textsc{Modern Philology}}\fancyhead[CO]{\small\textit{The Sayer and the Seen}}\fancyhead[RO]{\thepage}
\titleformat{\section}{\centering\normalfont\large\scshape}{}{0pt}{}\setcounter{page}{211}
\begin{document}\thispagestyle{empty}\begin{center}{\LARGE The Sayer and the Seen: Emerson, Keats, and the Romantic Image\par}\bigskip{\large\textsc{Eleanor Whitcombe}\par}{\itshape University of Edinburgh\par}\end{center}\bigskip
''' + main + '\n\n{\\parindent=0pt\\small\n' + '\n\n'.join(r'\hangindent=1.6em\hangafter=1 ' + r for r in REFS) + r'\par}\end{document}')
    truth('litcrit', bl + refs, firstPage=211)


def twocol():  # two-column paper: abstract, numbered sections, figure, table, equation, footnotes, [n] references
    n = Book('se-nietzsche'); ps = [b for b in n.blocks('part-6.xhtml') + n.blocks('part-7.xhtml') + n.blocks('part-5.xhtml') if b['k'] == 'p' and not b['notes'] and 500 < len(b['text']) < 1600]
    heads = ['Introduction', 'Related Work', 'Materials and Method', 'Results', 'Discussion', 'Conclusion']
    bl = [dict(k='title', text='On the Measurement of Reading Attention in Digital Editions', notes=[])]
    abstract = ps.pop(0); bl.append(dict(abstract, k='abstract'))
    o, i = [], 0
    fig = r'''\begin{figure}[t]\centering\begin{tikzpicture}[scale=0.9]\draw[->](0,0)--(6.5,0) node[right]{\small $t$};\draw[->](0,0)--(0,3.4) node[above]{\small words};
\draw[thick,blue](0,0.3)..controls(1.5,2.8)and(3,1)..(6,3);\draw[thick,red,dashed](0,0.1)..controls(2,0.6)and(3.5,2.4)..(6,2.2);\foreach\x in{1,2,3,4,5}\draw(\x,0.08)--(\x,-0.08) node[below]{\tiny\x};\node at(3.2,2.9){\small paper};\node at(5,1.6){\small screen};\end{tikzpicture}
\caption{Reading speed over time for printed and digital editions.}\end{figure}'''
    tab = r'''\begin{table}[t]\centering\caption{Mean reading time by layout.}\begin{tabular}{lrrr}\toprule Layout & Words & Minutes & WPM \\ \midrule Two-column PDF & 4,210 & 22.4 & 188 \\ Reflowed text & 4,210 & 17.1 & 246 \\ Printed book & 4,210 & 16.8 & 251 \\ \bottomrule\end{tabular}\end{table}'''
    eq = r'''\begin{equation} S(t) = \frac{1}{N}\sum_{i=1}^{N} \frac{w_i(t)}{\Delta t} + \int_0^t \lambda e^{-\alpha s}\,ds \end{equation}'''
    for s, h in enumerate(heads):
        o.append(r'\section{%s}' % h); bl.append(dict(k='h', level=2, text='%d %s' % (s + 1, h), notes=[]))
        if s == 2: o += [fig, eq]
        if s == 3: o.append(tab)
        for j in range(4):
            if i >= len(ps): break
            b = dict(ps[i]); m = [x.end() for x in re.finditer(r'[a-z][.;,] ', b['tex'])]
            if m and i % 4 == 1:
                f = 'Participants were drawn from three reading groups and gave informed consent before the sessions began; group %d met weekly.' % (i + 1)
                at = m[len(m) // 3] - 1; b['tex'] = b['tex'][:at] + r'\footnote{%s}' % f + b['tex'][at:]; b['notes'] = [f]
            o.append(b['tex']); bl.append(b); i += 1
            if j == 1: o.append(r'\subsection{%s}' % ('Aspect %d of the question' % (s + 1))); bl.append(dict(k='h', level=3, text='%d.1 Aspect %d of the question' % (s + 1, s + 1), notes=[]))
    bib = [r'\bibitem{r%d} %s' % (k, r) for k, r in enumerate(REFS)]
    bl.append(dict(k='h', level=2, text='References', notes=[])); bl += [dict(k='bib', text=detex(r), notes=[]) for r in REFS]
    truth('twocol', bl)
    tex('twocol', r'''\documentclass[10pt,twocolumn,letterpaper]{article}\usepackage[T1]{fontenc}\usepackage[utf8]{inputenc}\usepackage{mathptmx,textcomp,booktabs,tikz}\usepackage[margin=0.8in,columnsep=0.3in]{geometry}\usepackage[hidelinks]{hyperref}
\title{\textbf{On the Measurement of Reading Attention in Digital Editions}}\author{A. Reader \and B. Scholar\\ \small Institute for the Study of Books}\date{}
\begin{document}\maketitle\begin{abstract}''' + abstract['tex'] + r'\end{abstract}' + '\n\n'.join(o) + r'\begin{thebibliography}{99}' + '\n'.join(bib) + r'\end{thebibliography}\end{document}', 'pdflatex')


def keats():  # verse set as verse, with chapter titles
    b = Book('se-keats'); bl = [x for x in b.blocks('poetry.xhtml')][:260]
    truth('keats', bl)
    tex('keats', r'''\documentclass[11pt,a5paper]{memoir}''' + FONT % 'EB Garamond' + r'''\setsecnumdepth{none}\begin{document}''' + body(bl) + r'\end{document}')


if __name__ == '__main__':
    with ThreadPoolExecutor(4) as ex:
        for f in [ex.submit(g) for g in (emerson, nietzsche, litcrit, twocol, keats)]: f.result()

#!/usr/bin/env python3
"""Scans, OCR layers, Word files, right-to-left PDFs, hard-wrapped text and saved web pages for the test corpus.
usage: make_others.py <corpus-dir>   (expects <corpus>/pdf, <corpus>/epub, <corpus>/src)"""
import io, json, os, re, subprocess, sys, textwrap
from concurrent.futures import ThreadPoolExecutor
C = sys.argv[1]; P = lambda *a: os.path.join(C, *a)
for d in ('pdf', 'docx', 'html', 'txt'): os.makedirs(P(d), exist_ok=True)

def scans():
    import pypdfium2 as pdfium
    from reportlab.pdfgen import canvas
    from reportlab.lib.utils import ImageReader
    src = pdfium.PdfDocument(P('pdf/litcrit.pdf'))
    plain, ocr = canvas.Canvas(P('pdf/scan_image_only.pdf')), canvas.Canvas(P('pdf/scan_with_ocr.pdf'))
    for i in range(4):
        pg = src[i]; w, h = pg.get_size(); im = pg.render(scale=150 / 72).to_pil().convert('L')
        b = io.BytesIO(); im.save(b, 'JPEG', quality=60); b.seek(0); r = ImageReader(b)
        for c in (plain, ocr): c.setPageSize((w, h)); c.drawImage(r, 0, 0, w, h)
        tp = pg.get_textpage(); t = ocr.beginText(); t.setTextRenderMode(3)
        for k in range(tp.count_rects()):
            l, bt, rt, tpp = tp.get_rect(k); s = tp.get_text_bounded(l, bt, rt, tpp).replace('\r\n', ' ').strip()
            if not s: continue
            s = s.replace('ﬁ', 'fi').replace('ﬂ', 'fl').encode('latin-1', 'replace').decode('latin-1')
            size = max(5, (tpp - bt) * 0.95); from reportlab.pdfbase.pdfmetrics import stringWidth
            sw = stringWidth(s, 'Times-Roman', size) or 1
            t.setFont('Times-Roman', size); t.setHorizScale(100 * (rt - l) / sw); t.setTextOrigin(l, bt + (tpp - bt) * 0.2); t.textOut(s)
        ocr.drawText(t)
        for c in (plain, ocr): c.showPage()
    plain.save(); ocr.save(); print('scans ok')

def words():
    for n, extra in (('nietzsche', []), ('emerson', []), ('keats', [])):
        subprocess.run(['pandoc', P('epub', n + '.epub'), '-o', P('docx', n + '.docx')], check=True, capture_output=True)
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', P('pdf/word'), P('docx/nietzsche.docx')], check=True, capture_output=True, timeout=100)
    os.replace(P('pdf/word/nietzsche.pdf'), P('pdf/word_export.pdf')); print('word ok')

GOLESTAN = ['منّت خدای را، عزّ و جل، که طاعتش موجب قربت است و به شکر اندرش مزید نعمت. هر نفسی که فرو می‌رود ممدّ حیات است و چون بر می‌آید مفرّح ذات. پس در هر نفسی دو نعمت موجود است و بر هر نعمتی شکری واجب.',
 'باران رحمت بی‌حسابش همه را رسیده و خوان نعمت بی‌دریغش همه جا کشیده. پردهٔ ناموس بندگان به گناه فاحش ندرد و وظیفهٔ روزی به خطای منکر نبرد.',
 'فرّاش باد صبا را گفته تا فرش زمرّدین بگسترد و دایهٔ ابر بهاری را فرموده تا بنات نبات در مهد زمین بپرورد. درختان را به خلعت نوروزی قبای سبز ورق در بر گرفته و اطفال شاخ را به قدوم موسم ربیع کلاه شکوفه بر سر نهاده.',
 'یک شب تأمّل ایّام گذشته می‌کردم و بر عمر تلف کرده تأسّف می‌خوردم و سنگ سراچهٔ دل به الماس آب دیده می‌سفتم و این بیت‌ها مناسب حال خود می‌گفتم.']
VERSE = [('ابر و باد و مه و خورشید و فلک در کارند', 'تا تو نانی به کف آری و به غفلت نخوری'), ('همه از بهر تو سرگشته و فرمان‌بردار', 'شرط انصاف نباشد که تو فرمان نبری')]

def persian():
    html = '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>گلستان سعدی</title><style>@page{size:6in 9in;margin:.8in}body{font:12pt/1.9 Amiri}h1,h2{text-align:center}p{text-align:justify;text-indent:1.5em;margin:0}.v{text-align:center;text-indent:0}</style><h1>گلستان</h1><h2>دیباچه</h2>'
    for r in range(6): html += ''.join(f'<p>{x}</p>' for x in GOLESTAN) + ''.join(f'<p class=v>{a}<br>{b}</p>' for a, b in VERSE) + (f'<h2>باب {r+1}</h2>' if r < 5 else '')
    open(P('html/golestan.html'), 'w').write(html)
    js = f'''const {{chromium}}=require('playwright');(async()=>{{const b=await chromium.launch();const p=await b.newPage();await p.goto('file://{P('html/golestan.html')}');await p.evaluate(()=>document.fonts.ready);await p.pdf({{path:'{P('pdf/golestan.pdf')}',preferCSSPageSize:true}});await b.close()}})()'''
    subprocess.run(['node', '-e', js], check=True, timeout=60); print('persian ok')

def texts():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    argv = sys.argv; sys.argv = ['x', P('src'), P('pdf')]
    import make_pdfs as m; sys.argv = argv
    def gut(book, files, title, author):
        o = [f'The Project Gutenberg-style eBook of {title}', '', f'Title: {title}', f'Author: {author}', '', '', title.upper(), '', f'by {author}', '', '', '']
        for f in files:
            for b in m.Book(book).blocks(f):
                if b['k'] == 'h': o += ['', '', '', b['text'].upper(), '', '']
                elif b['k'] == 'verse': o += ['    ' + l for l in b['text'].split('\n')] + ['']
                elif b['k'] == 'hr': o += ['       *       *       *       *       *', '']
                elif b['k'] in ('quote', 'epigraph'): o += textwrap.wrap(b['text'], 62, initial_indent='    ', subsequent_indent='    ') + ['']
                else: o += textwrap.wrap(re.sub(r'^(\w+ \w+)', r'_\1_', b['text']) if len(b['text']) > 900 else b['text'], 72) + ['']
        return '\n'.join(o)
    t = gut('se-emerson', ['self-reliance.xhtml', 'compensation.xhtml'], 'Essays', 'Ralph Waldo Emerson')
    open(P('txt/emerson_wrapped.txt'), 'w', newline='\r\n', encoding='utf-8').write(t)
    open(P('txt/emerson_cp1252.txt'), 'w', encoding='cp1252', errors='replace').write(t.replace('⁠', ''))
    open(P('txt/golestan_utf16.txt'), 'w', encoding='utf-16').write('گلستان سعدی\n\nدیباچه\n\n' + '\n\n'.join(GOLESTAN))
    open(P('txt/golestan_cp1256.txt'), 'w', encoding='cp1256', errors='ignore').write('گلستان\n\n' + '\n\n'.join(x.replace('ی', 'ي').replace('ٔ', '') for x in GOLESTAN))
    long = '\n\n'.join('\n\n'.join(b['text'] for b in m.Book('se-nietzsche').blocks(f'part-{i}.xhtml') if b['text']) for i in range(1, 10))
    open(P('txt/nietzsche_unwrapped.txt'), 'w').write(long)
    art = m.Book('se-emerson').blocks('friendship.xhtml')
    body = ''.join(('<h2>%s</h2>' if b['k'] == 'h' else '<p class="verse">%s</p>' if b['k'] == 'verse' else '<p>%s</p>') % b['text'].replace('\n', '<br>') for b in art[:14])
    open(P('html/saved_article.html'), 'w').write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Friendship | The Weekly Review</title><meta name="author" content="R. W. Emerson"><style>body{font:15px Arial;margin:0}nav{background:#223;color:#fff}aside{float:right;width:220px}.ad{background:#fe0}</style><script>document.title="hacked";window.__pwned=1</script></head><body onload="window.__pwned=1"><nav><a href="/">Home</a> <a href="/books">Books</a> <a href="/subscribe">Subscribe now</a></nav><aside class="sidebar"><h3>Most read</h3><ul><li>Ten chairs for readers</li><li>The case for margins</li></ul></aside><main><article><h1>Friendship</h1><p class="byline">By R. W. Emerson</p>' + body + '<figure><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC" alt="A red square"><figcaption>Fig. 1. A plate.</figcaption></figure><table><tr><th>Year</th><th>Edition</th></tr><tr><td>1841</td><td>First series</td></tr></table><p><img src=x onerror="window.__pwned=1"><a href="javascript:window.__pwned=1">A bad link</a> and <a href="https://example.org/">a good one</a>.</p></article></main><footer>© The Weekly Review. <a href="/privacy">Privacy</a></footer></body></html>')
    print('texts ok')

if __name__ == '__main__':
    with ThreadPoolExecutor(4) as ex:
        for f in [ex.submit(g) for g in (scans, words, persian, texts)]:
            try: f.result()
            except Exception as e: print('ERR', type(e).__name__, str(e)[:400])

"""Writes novel.pdf: a novel as some converters leave it, with everything that went wrong in files readers really have. Each letter is
placed by hand with wrong widths; commas, stops, quotation marks and the letter f sit in fonts of their own; headings are no larger than
the text and always at the same height; lines end early; hyphens of an older edition stand in the middle of lines; whoever made the file
left a page of their own, an address on the cover and another after the end. Text: Virginia Woolf, Jacob's Room, from library/.
novel.truth.json holds what should come out."""
import html, json, os, random, re, zlib
here = os.path.dirname(os.path.abspath(__file__)); ns = {}; exec(open(here + '/make_spaced.py').read().split('\nif len(sys.argv)')[0], ns)
W = {**ns['W'], '“': 444, '”': 444, '—': 1000, '…': 1000}; LIE = ns['LIE']; OWN = {',': 'C', '.': 'D', 'f': 'E', '“': 'Q', '”': 'Q', "'": 'A', '!': 'X'}
ONES = 'One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen Twenty'.split()
name = lambda n: ONES[n - 1] if n <= 20 else 'Twenty-' + ONES[n - 21]; PARTS = {1: 'Part One', 10: 'Part Two', 18: 'Part Three'}; rnd = random.Random(11)

src = open(here + '/../../library/woolf-jacob.txt', encoding='utf-8').read().replace('\u2060', '')
paras = [' '.join(html.unescape(re.sub(r'<[^>]+>', '', p)).split()) for p in re.findall(r'<p>(.*?)</p>', src, re.S)]; paras = [p for p in paras if re.fullmatch(r'[ -~“”—…’]+', p) and not re.search(r'["\'…\[]', p) and len(p) > 60]
chapters, k = [], 0
for n in range(1, 24):
    l = []
    while sum(map(len, l)) < 700: l.append(paras[k]); k += 1
    chapters.append(l)
# four words keep the hyphen they had at the end of a line long ago
words = re.findall(r"(?<![A-Za-z’-])[a-z]+(?![A-Za-z’-])", ' '.join(p for c in chapters for p in c)); n = {w: words.count(w) for w in set(words)}; cut = []
for w in sorted(n):
    for i in range(3, len(w) - 2):
        if len(w) > 6 and n[w] > 2 and w[:i] not in n and w[i:] not in n and w[:i] not in ('pre', 'non', 'semi', 'sub', 'inter', 'over', 'under') and len(cut) < 4: cut.append((w, i)); break
body = [[p for p in c] for c in chapters]
for w, i in cut:
    done = False
    for c in reversed(body):
        for j, p in enumerate(c):
            m = re.search(rf'(?<= ){w}(?= )', p)
            if m and not done: c[j] = p[:m.start() + i] + '-' + p[m.start() + i:]; done = True

pages, out = [], []
width = lambda s, z=12: sum(W[c] for c in s) * z / 1000
def line(s, y, x=72, z=12, font='F1', word=.25):
    for c in s.replace('’', "'"):
        if c == ' ': x += word * z; continue
        b = c.encode('cp1252')[0]; off = .05 if c in 'nhum' else .07 if c in ',.' else 0
        out.append(f'/{font if font != "F1" else OWN.get(c, "F1")} {z} Tf 1 0 0 1 {x + (rnd.uniform(-.012, .012) + off) * z:.2f} {y:.2f} Tm <{b:02x}> Tj'); x += W[c] / 1000 * z
mid = lambda s, y, z=12, font='F1': line(s, y, (612 - width(s.replace('’', "'"), z)) / 2, z, font)
def turn(before=''): pages.append((before + '\n'.join(['BT'] + out + ['ET'])).encode()); out.clear()
def prose(p, y, full=440):
    cur = ''; early = rnd.random() < .3
    for w in p.split() + [None]:
        t = (cur + ' ' + (w or '')).strip()
        if w is None or width(t.replace('’', "'")) > (full * .9 if early else full): line(cur, y); y -= 15; cur = w or ''; early = rnd.random() < .12
        else: cur = t
    return y - 15

line('www.example.com', 30, 480, 10); turn('q 612 0 0 792 0 0 cm /Im1 Do Q\n')
mid('NOT FOR SALE', 500, 20); mid('This e-book was made by a reader for other readers.', 460); mid('For more e-books, visit www.example.com', 440); turn()
blurb = ['From the author of “Night and Day,” a novel about someone who is hardly ever in the room, and about the people who remember him there.', 'A boy on a beach, a student among his friends, a young man abroad: he is seen only in passing, by others, and never for long enough.']
line('JACOB’S ROOM', 700); line('Virginia Woolf', 685); y = 640
for p in blurb: y = prose(p, y)
turn(); mid('Jacob’s Room', 560); mid('A novel by', 520); mid('Virginia Woolf', 505); turn(); line('To Edith and Margaret', 700, 72, 12, 'F2'); turn()
line('Cornwall, late 1910s', 720)
for i, c in enumerate(body, 1):
    y = 680 if i == 1 else 720
    if i in PARTS: line(PARTS[i], y, word=.13); y -= 30
    line('Chapter ' + name(i), y, word=.13); y -= 30
    for p in c: y = prose(p, y)
    turn()
mid('For more e-books, visit www.example.com', 700); turn()

obj = [b'<< /Type /Catalog /Pages 2 0 R >>', None]; res = {}
def font(key, base, lie, flags=34, slant=0):
    obj.append(f'<< /Type /FontDescriptor /FontName /{base} /Flags {flags} /FontBBox [-168 -218 1000 898] /ItalicAngle {slant} /Ascent 683 /Descent -217 /CapHeight 662 /StemV 84 >>'.encode()); d = len(obj)
    chars = {c.encode('cp1252')[0]: c for c in W}; obj.append(f'<< /Type /Font /Subtype /Type1 /BaseFont /{base} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 151 /Widths [{" ".join(str(W[chars[b]] - lie(chars[b]) if b in chars else 0) for b in range(32, 152))}] /FontDescriptor {d} 0 R >>'.encode()); res[key] = len(obj)
font('F1', 'ProofMM_1_1000', lambda c: LIE.get(c, 0)); font('F2', 'ProofMM_1_1000-Italic', lambda c: LIE.get(c, 0), 98, -15)
for key, less in zip('CDEQAX', (90, 110, 60, 80, 40, 120)): font(key, f'ProofMM_1_{1000 - less}', lambda c, less=less: less)
pic = bytes(v for y in range(132) for x in range(102) for v in (90 + x // 2, 60 + y // 3, 40 + (x * y) % 23)); z = zlib.compress(pic, 9)
obj.append(f'<< /Type /XObject /Subtype /Image /Width 102 /Height 132 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length {len(z)} >>\nstream\n'.encode() + z + b'\nendstream'); im = len(obj); kids = []
for s in pages:
    z = zlib.compress(s, 9); obj.append(f'<< /Length {len(z)} /Filter /FlateDecode >>\nstream\n'.encode() + z + b'\nendstream')
    obj.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {len(obj)} 0 R /Resources << /Font << {" ".join(f"/{k} {v} 0 R" for k, v in res.items())} >> /XObject << /Im1 {im} 0 R >> >> >>'.encode()); kids.append(f'{len(obj)} 0 R')
obj[1] = f'<< /Type /Pages /Count {len(kids)} /Kids [{" ".join(kids)}] >>'.encode(); b, pos = b'%PDF-1.4\n', []
for i, o in enumerate(obj): pos.append(len(b)); b += f'{i + 1} 0 obj\n'.encode() + o + b'\nendobj\n'
x = len(b); b += f'xref\n0 {len(obj) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{a:010d} 00000 n \n'.encode() for a in pos) + f'trailer << /Size {len(obj) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode()
open(here + '/novel.pdf', 'wb').write(b)
json.dump({'title': 'Jacob’s Room', 'author': 'Virginia Woolf', 'blurb': blurb, 'parts': PARTS, 'chapters': [{'t': 'Chapter ' + name(i), 'p': c} for i, c in enumerate(chapters, 1)], 'cut': [w[:i] + '-' + w[i:] for w, i in cut]}, open(here + '/novel.truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(len(pages), 'pages', len(b) // 1024, 'KB', cut)

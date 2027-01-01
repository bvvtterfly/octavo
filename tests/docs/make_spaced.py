"""Writes spaced.pdf and spaced-marked.pdf: every letter is placed by hand and the widths of some letters are stated too small,
so that the gaps inside words look like spaces. In the second file the real spaces are there as characters too. Text: Jane Austen."""
import random, sys, os
W = dict(zip(map(chr, range(32, 127)), [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278]+[500]*10+[278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541]))
LIE = {c: 120 for c in 'nhumakbpTNHMK'}
TEXT = """No one who had ever seen Catherine Morland in her infancy would have supposed her born to be an heroine. Her situation in life, the character of her father and mother, her own person and disposition, were all equally against her. Her father was a clergyman, without being neglected, or poor, and a very respectable man, though his name was Richard, and he had never been handsome.
He had a considerable independence besides two good livings, and he was not in the least addicted to locking up his daughters. Her mother was a woman of useful plain sense, with a good temper, and, what is more remarkable, with a good constitution. She had three sons before Catherine was born; and instead of dying in bringing the latter into the world, as anybody might expect, she still lived on.
A family of ten children will be always called a fine family, where there are heads and arms and legs enough for the number; but the Morlands had little other right to the word, for they were in general very plain, and Catherine, for many years of her life, as plain as any.""".split('\n')
def make(path, marked, noise=.012, space=.25, off=0):
    rnd = random.Random(7); pages = []
    def line(out, s, x, y, z, word=None, font='F1'):
        word = word or space
        for c in s:
            if c == ' ':
                if marked: out.append(f'BT /F1 {z} Tf 1 0 0 1 {x:.2f} {y:.2f} Tm ( ) Tj ET')
                x += word * z; continue
            e = ('\\' if c in '()\\' else '') + c
            out.append(f'BT /{font} {z} Tf 1 0 0 1 {x + (rnd.uniform(-noise, noise) + (off if c in 'nhum' else .09 if c in ',.;' else 0)) * z:.2f} {y:.2f} Tm ({e}) Tj ET'); x += W[c] / 1000 * z
    for n in range(4):
        out, y = [], 720
        if n == 0: line(out, 'To Edith and Margaret', 72, 750, 12, None, 'F2'); line(out, 'Part One', 72, y, 12, 0.09); y -= 40; line(out, 'Chapter One', 72, y, 12, 0.09); y -= 40
        for p in TEXT:
            cur, first = '', True
            for w in p.split():
                t = (cur + ' ' + w).strip()
                if sum(W[c] for c in t) * .012 > 440 - (18 if first else 0): line(out, cur, 72 + (18 if first else 0), y, 12); y -= 15; cur, first = w, False
                else: cur = t
            line(out, cur, 72 + (18 if first else 0), y, 12); y -= 15
        pages.append('\n'.join(out).encode())
    obj = [b'<< /Type /Catalog /Pages 2 0 R >>', f'<< /Type /Pages /Count 4 /Kids [{" ".join(f"{4 + 2 * i} 0 R" for i in range(4))}] >>'.encode(),
           ('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 126 /Widths [' + ' '.join(str(W[chr(c)] - LIE.get(chr(c), 0)) for c in range(32, 127)) + '] /FontDescriptor 12 0 R >>').encode()]
    for i, s in enumerate(pages): obj += [f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {5 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R /F2 13 0 R >> >> >>'.encode(), f'<< /Length {len(s)} >>\nstream\n'.encode() + s + b'\nendstream']
    obj.append(b'<< /Type /FontDescriptor /FontName /Times-Roman /Flags 34 /FontBBox [-168 -218 1000 898] /ItalicAngle 0 /Ascent 683 /Descent -217 /CapHeight 662 /StemV 84 >>')
    obj.append(obj[2].replace(b'/Times-Roman', b'/Times-Italic').replace(b'12 0 R', b'14 0 R')); obj.append(obj[11].replace(b'/Times-Roman', b'/Times-Italic').replace(b'/Flags 34', b'/Flags 98').replace(b'/ItalicAngle 0', b'/ItalicAngle -15'))
    b, at = b'%PDF-1.4\n', []
    for i, o in enumerate(obj): at.append(len(b)); b += f'{i + 1} 0 obj\n'.encode() + o + b'\nendobj\n'
    x = len(b); b += f'xref\n0 {len(obj) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{a:010d} 00000 n \n'.encode() for a in at) + f'trailer << /Size {len(obj) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode()
    open(path, 'wb').write(b)
if len(sys.argv) > 1: make(sys.argv[1], False, *map(float, sys.argv[2:])); sys.exit()
here = os.path.dirname(os.path.abspath(__file__)); make(here + '/spaced.pdf', False); make(here + '/spaced-marked.pdf', True)

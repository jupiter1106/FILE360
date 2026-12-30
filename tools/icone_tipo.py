"""Icone dei tipi di file aperti con file360 (Esplora file di Windows, «Apri con»): un foglio con il formato scritto in
viola (PDF, DOC, ZIP…). Servono al manifest (icone dei gestori di file) e allo script del tasto destro, che le imposta
sui tipi di file aperti con file360 (al posto del foglio bianco). Disegnate qui, con il carattere del marchio."""
import io, re, struct, pathlib
from PIL import Image, ImageDraw, ImageFont

VIOLA, CARTA, BORDO, ANGOLO = (90, 43, 255, 255), (255, 255, 255, 255), (205, 196, 240, 255), (236, 230, 255, 255)
_FONT = {}

def _carattere(root: pathlib.Path):
    if 'ttf' not in _FONT:
        from fontTools.ttLib import TTFont
        from fontTools.varLib.instancer import instantiateVariableFont
        css = (root / 'src' / 'caratteri.css').read_text(encoding='utf-8')
        file = re.search(r"font-family:'Unbounded'[^}]*?url\(\.\./([^)]+)\)", css).group(1)
        f = instantiateVariableFont(TTFont(io.BytesIO((root / file).read_bytes())), {'wght': 700})
        out = io.BytesIO(); f.flavor = None; f.save(out); _FONT['ttf'] = out.getvalue()
    return _FONT['ttf']

def png(root: pathlib.Path, label: str, n: int) -> bytes:
    k = 8 if n <= 48 else 2                      # disegnata più grande e rimpicciolita: bordi morbidi anche a 16 px
    s = n * k; im = Image.new('RGBA', (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    poco = n <= 32                               # nelle liste (16-32 px) il foglio più largo e la scritta più grande, senza riga
    x0, x1, y0, y1 = (s * .06, s * .94, s * .04, s * .96) if poco else (s * .16, s * .84, s * .06, s * .94)
    piega = s * (.26 if poco else .2); w = max(1, round(s * (.05 if poco else .025)))
    foglio = [(x0, y0), (x1 - piega, y0), (x1, y0 + piega), (x1, y1), (x0, y1)]
    d.polygon(foglio, fill=CARTA); d.line(foglio + [foglio[0]], fill=BORDO, width=w, joint='curve')
    d.polygon([(x1 - piega, y0), (x1 - piega, y0 + piega), (x1, y0 + piega)], fill=ANGOLO, outline=BORDO, width=w)
    # la scritta: il più grande possibile nella larghezza del foglio, nella metà bassa; sotto una riga viola
    larg = (x1 - x0) * (.92 if poco else .8 if len(label) > 3 else .74)
    size = s * (.6 if poco else .3)
    while True:
        f = ImageFont.truetype(io.BytesIO(_carattere(root)), int(size)); bb = d.textbbox((0, 0), label, font=f)
        if bb[2] - bb[0] <= larg or size < 6: break
        size *= .94
    tx = (x0 + x1) / 2 - (bb[0] + bb[2]) / 2; ty = s * (.64 if poco else .6) - (bb[1] + bb[3]) / 2
    d.text((tx, ty), label, font=f, fill=VIOLA)
    if poco: im = im.resize((n, n), Image.LANCZOS); out = io.BytesIO(); im.save(out, 'PNG', optimize=True); return out.getvalue()
    yb = s * .6 + (bb[3] - bb[1]) / 2 + s * .07
    d.rounded_rectangle([x0 + s * .12, yb, x1 - s * .12, yb + s * .035], radius=s * .02, fill=VIOLA)
    im = im.resize((n, n), Image.LANCZOS); out = io.BytesIO(); im.save(out, 'PNG', optimize=True); return out.getvalue()

def ico(root: pathlib.Path, label: str) -> bytes:
    """Un .ico con le misure che Esplora file usa (16, 24, 32, 48, 256), ognuna in PNG (Windows Vista e successivi)."""
    misure = [16, 24, 32, 48, 256]; dati = [png(root, label, n) for n in misure]
    testa = struct.pack('<HHH', 0, 1, len(misure)); voci = b''; pos = 6 + 16 * len(misure)
    for n, b in zip(misure, dati):
        voci += struct.pack('<BBBBHHII', n % 256, n % 256, 0, 0, 1, 32, len(b), pos); pos += len(b)
    return testa + voci + b''.join(dati)

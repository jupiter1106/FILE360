#!/usr/bin/env python3
"""Scansione INVENTATA di due pagine per «Modifica PDF»: una lettera in Calibri (Carlito) con la prima pagina piena di
   paragrafi fino in fondo e la seconda con pochi paragrafi, così il testo che non sta più nella prima passa alla seconda.
   Tutti i dati sono inventati. Esce test/fixtures/lettera-scansione.pdf."""
import os, random, subprocess, tempfile, pathlib
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from PIL import Image, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent.parent / 'fixtures' / 'lettera-scansione.pdf'
CF = '/usr/share/fonts/truetype/crosextra/'
pdfmetrics.registerFont(TTFont('Cal', CF + 'Carlito-Regular.ttf'))
pdfmetrics.registerFont(TTFont('CalB', CF + 'Carlito-Bold.ttf'))
W, H = A4
PARA = [
    ['Con la presente si comunica che il sopralluogo presso il cantiere di via dei Mille 12 si terrà',
     'nella mattinata di giovedì, alla presenza del direttore dei lavori e del responsabile della sicurezza.'],
    ['Si chiede di predisporre l\'accesso al piano interrato e di tenere a disposizione le planimetrie',
     'aggiornate, insieme al registro delle verifiche periodiche degli impianti elettrici e di messa a terra.'],
    ['Durante la visita saranno controllati i ponteggi, le recinzioni provvisorie e la segnaletica di',
     'cantiere; eventuali difformità verranno annotate nel verbale e dovranno essere sanate entro dieci giorni.'],
    ['Si ricorda inoltre che il materiale di risulta deve essere smaltito secondo le norme vigenti e che',
     'le ricevute dei conferimenti vanno conservate in copia presso l\'ufficio di cantiere fino al collaudo.'],
]

def lettera(path):
    c = canvas.Canvas(path, pagesize=A4)
    for pg in (1, 2):
        x0, y = 72, H - 80
        c.setFont('Cal', 9); c.drawString(x0, y, 'Studio tecnico Ferraro - Pagina %d di 2' % pg); y -= 40
        n = 11 if pg == 1 else 3
        for k in range(n):
            if pg == 1 and k == 0:
                c.setFont('CalB', 13); c.drawString(x0, y, 'Oggetto: sopralluogo di cantiere'); y -= 30
            if pg == 1 and k == n - 1:
                c.setFont('CalB', 13); c.drawString(x0, y, 'Note finali'); y -= 26
            c.setFont('Cal', 11)
            for t in PARA[k % len(PARA)]: c.drawString(x0, y, t); y -= 15.5
            y -= 22
        c.showPage()
    c.save()

def scan(src, out, dpi=200, rot=0.2, noise=1500):
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', '-png', src, os.path.join(td, 'p')], check=True)
        pages = []
        for f in sorted(x for x in os.listdir(td) if x.endswith('.png')):
            im = Image.open(os.path.join(td, f)).convert('L').filter(ImageFilter.GaussianBlur(0.45)); px = im.load(); r = random.Random(f)
            for _ in range(noise): px[r.randrange(im.width), r.randrange(im.height)] = r.randrange(170, 235)
            pages.append(im.point(lambda v: min(255, int(v * 0.93 + 14))).rotate(rot, resample=Image.BICUBIC, fillcolor=245))
        pages[0].save(out, 'PDF', resolution=dpi, save_all=True, append_images=pages[1:])

with tempfile.TemporaryDirectory() as td:
    src = os.path.join(td, 'lettera.pdf'); lettera(src); scan(src, str(OUT))
print(OUT)

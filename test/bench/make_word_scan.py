#!/usr/bin/env python3
"""Scansione INVENTATA per «PDF in Word»: una delega in Calibri (Carlito) con una riga di sole cifre (la data), la riga
   della firma attraversata dal tratto a mano e, sotto, la copia di un documento d'identità di fantasia (foto, scritte
   minuscole, tre righe «<<<»). Tutti i dati sono inventati. Esce test/fixtures/delega-scansione.pdf."""
import os, random, subprocess, tempfile, pathlib, math
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from PIL import Image, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent.parent / 'fixtures' / 'delega-scansione.pdf'
CF = '/usr/share/fonts/truetype/crosextra/'
pdfmetrics.registerFont(TTFont('Cal', CF + 'Carlito-Regular.ttf'))
pdfmetrics.registerFont(TTFont('CalB', CF + 'Carlito-Bold.ttf'))
pdfmetrics.registerFont(TTFont('Mono', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'))
W, H = A4
R = random.Random(2607)

def page(path):
    c = canvas.Canvas(path, pagesize=A4)
    x0, y = 72, H - 90
    c.setFont('CalB', 14); c.drawString(x0, y, 'Delega per il ritiro di documenti'); y -= 34
    body = [
        'La sottoscritta Marta Ventura, nata a Lavello il 4 maggio 1981 e residente in via dei Tigli 18,',
        'delega il signor Paolo Ricci, nato a Venosa il 9 ottobre 1979, al ritiro presso lo sportello',
        'comunale di tutta la documentazione relativa alla pratica edilizia numero 2391 del corrente',
        'anno, compresi gli allegati tecnici e le ricevute dei versamenti eseguiti fino ad oggi.',
        'Allega alla presente la copia del proprio documento di identità in corso di validità.',
    ]
    c.setFont('Cal', 11)
    for t in body: c.drawString(x0, y, t); y -= 15.5
    y -= 8
    c.drawString(x0, y, '12/03/2026'); y -= 46
    # riga della firma con il tratto a mano che la attraversa
    c.setLineWidth(0.6); c.line(W - 250, y, W - 80, y)
    c.setFont('Cal', 9); c.drawString(W - 210, y - 12, 'Firma della delegante')
    c.setLineWidth(1.4); p = c.beginPath(); sx, sy = W - 240, y + 4; p.moveTo(sx, sy)
    for k in range(1, 60):
        t = k / 59; p.lineTo(sx + t * 150, sy + 9 * math.sin(t * 13) * (1 - t * 0.5) - 6 * t + R.uniform(-0.6, 0.6))
    c.drawPath(p, stroke=1, fill=0)
    # copia del documento d'identità (di fantasia), in basso a sinistra
    cx, cy, cw, ch = 72, 150, 243, 153
    c.setLineWidth(0.8); c.setFillGray(0.93); c.roundRect(cx, cy, cw, ch, 8, stroke=1, fill=1)
    c.setFillGray(0.62); c.rect(cx + 10, cy + 62, 62, 78, stroke=0, fill=1)
    c.setFillGray(0.15); c.setFont('CalB', 6.5); c.drawString(cx + 82, cy + 136, 'REPUBBLICA DI FANTASIA · CARTA DI IDENTITÀ')
    c.setFont('Cal', 5.5)
    for k, t in enumerate(['COGNOME VENTURA', 'NOME MARTA', 'NATA IL 04.05.1981', 'LUOGO LAVELLO', 'EMISSIONE 01.02.2022', 'SCADENZA 04.05.2032']):
        c.drawString(cx + 82, cy + 124 - k * 9, t)
    c.setFont('Mono', 7.2)
    for k, t in enumerate(['C<ITCA00000AA0<<<<<<<<<<<<<<<', '8105047F3205040ITA<<<<<<<<<<<6', 'VENTURA<<MARTA<<<<<<<<<<<<<<<<']):
        c.drawString(cx + 10, cy + 40 - k * 11, t)
    c.save()

def scan(src, out, dpi=200, rot=0.25, noise=1800):
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', str(dpi), '-gray', '-png', src, os.path.join(td, 'p')], check=True)
        f = sorted(x for x in os.listdir(td) if x.endswith('.png'))[0]
        im = Image.open(os.path.join(td, f)).convert('L').filter(ImageFilter.GaussianBlur(0.45)); px = im.load(); r = random.Random(f)
        for _ in range(noise): px[r.randrange(im.width), r.randrange(im.height)] = r.randrange(170, 235)
        im = im.point(lambda v: min(255, int(v * 0.93 + 14))).rotate(rot, resample=Image.BICUBIC, fillcolor=245)
        im.save(out, 'PDF', resolution=dpi)

with tempfile.TemporaryDirectory() as td:
    src = os.path.join(td, 'delega.pdf'); page(src); scan(src, str(OUT))
print(OUT)

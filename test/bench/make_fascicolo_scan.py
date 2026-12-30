#!/usr/bin/env python3
"""Fascicolo scansionato INVENTATO per «PDF in Word»: tre documenti diversi nello stesso PDF. 1) dichiarazione in Times con
   elenco puntato, luogo e firma sulla stessa riga; 2) prospetto in Arial con gli importi incolonnati a destra; 3) foglio
   orizzontale con una tabella fittissima (cifre minuscole e sfocate). Tutti i dati sono inventati. Esce test/fixtures/fascicolo-scansione.pdf."""
import os, random, subprocess, tempfile, pathlib
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from PIL import Image, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent.parent / 'fixtures' / 'fascicolo-scansione.pdf'
LF = '/usr/share/fonts/truetype/liberation/Liberation'
for n, f in (('T', 'Serif-Regular'), ('TB', 'Serif-Bold'), ('A', 'Sans-Regular'), ('AB', 'Sans-Bold')): pdfmetrics.registerFont(TTFont(n, f'{LF}{f}.ttf'))
W, H = A4
R = random.Random(2912)

def dichiarazione(c):
    y = H - 90
    c.setFont('TB', 13); c.drawCentredString(W / 2, y, 'DICHIARAZIONE DI REGOLARE FORNITURA'); y -= 40
    c.setFont('T', 12)
    for t in ['Il sottoscritto Marco Bellini, titolare della ditta omonima con sede in via dei Platani 14,',
              'consapevole delle responsabilità previste dalla legge in caso di dichiarazioni non vere,',
              'in riferimento alla fornitura di arredi per la biblioteca comunale di Montelupo,']:
        c.drawString(70, y, t); y -= 17
    y -= 14; c.setFont('TB', 12); c.drawCentredString(W / 2, y, 'DICHIARA'); y -= 28; c.setFont('T', 12)
    for t in ['di avere consegnato tutti gli arredi previsti dal contratto;', 'di essere in regola con il versamento dei contributi;', 'di non avere altri crediti verso la stessa amministrazione.']:
        c.circle(94, y + 3.4, 2.3, stroke=0, fill=1); c.drawString(112, y, t); y -= 17
    y -= 20; c.drawString(70, y, 'Il pagamento avviene presso la BANCA DEI TRE FIUMI'); y -= 60
    c.drawString(70, y, 'Luogo e data della firma'); c.drawString(390, y, 'Firma del dichiarante'); y -= 40
    c.drawString(70, y, 'Montelupo, 15/12/2026')
    c.showPage()

def prospetto(c):
    y = H - 90
    c.setFont('AB', 14); c.drawCentredString(W / 2, y, 'Prospetto della copertura'); y -= 40
    c.setFont('A', 11); c.drawString(70, y, 'La copertura della spesa per gli arredi risulta dal prospetto che segue:'); y -= 34
    c.drawString(120, y, 'Totale della fornitura'); c.drawRightString(520, y, '10.000,00'); y -= 34
    for t in ['Il responsabile del servizio attesta che la somma indicata è disponibile sul capitolo di', 'spesa e che il pagamento rispetta i limiti previsti dal bilancio approvato.']: c.drawString(70, y, t); y -= 16
    y -= 18; c.drawString(120, y, 'Somma da pagare alla ditta'); c.drawRightString(520, y, '8.196,72'); y -= 34
    c.drawString(70, y, 'La differenza è versata direttamente dal Comune con il modello previsto.')
    c.showPage()

def ore(c):
    LW, LH = landscape(A4); c.setPageSize((LW, LH))
    c.setFont('AB', 13); c.drawString(50, LH - 60, 'Foglio delle ore del personale'); c.setFont('A', 11)
    c.drawString(50, LH - 84, 'Riepilogo delle ore lavorate nel mese per ogni attività del progetto')
    x0, y0, cw, rh = 50, LH - 120, 24.5, 15; righe = 11
    c.setLineWidth(0.6)
    for k in range(righe + 1): c.line(x0, y0 - k * rh, x0 + 30 * cw, y0 - k * rh)
    for k in range(31): c.line(x0 + k * cw, y0, x0 + k * cw, y0 - righe * rh)
    c.setFont('T', 3)
    for i in range(righe):
        for j in range(30): c.drawCentredString(x0 + (j + 0.5) * cw, y0 - (i + 0.62) * rh, f'{R.randrange(9):02d}:{R.randrange(60):02d}:00')
    c.setFont('A', 11); c.drawString(50, 90, 'Totale delle ore verificato con il registro delle presenze')
    c.showPage()

with tempfile.TemporaryDirectory() as td:
    src = os.path.join(td, 'f.pdf'); c = canvas.Canvas(src, pagesize=A4)
    dichiarazione(c); prospetto(c); ore(c); c.save()
    subprocess.run(['pdftoppm', '-r', '200', '-gray', '-png', src, os.path.join(td, 'p')], check=True)
    ims = []
    for f in sorted(x for x in os.listdir(td) if x.endswith('.png')):
        im = Image.open(os.path.join(td, f)).convert('L').filter(ImageFilter.GaussianBlur(0.5)); px = im.load(); r = random.Random(f)
        if im.width > im.height:   # la tabella fittissima è anche sfocata: nessuno la legge con sicurezza
            q = (100, 320, im.width - 100, 820); im.paste(im.crop(q).resize((780, 185), Image.BILINEAR).resize((q[2] - q[0], q[3] - q[1]), Image.BILINEAR), q[:2]); px = im.load()
        for _ in range(1500): px[r.randrange(im.width), r.randrange(im.height)] = r.randrange(170, 235)
        ims.append(im.point(lambda v: min(255, int(v * 0.93 + 14))).rotate(0.2, resample=Image.BICUBIC, fillcolor=245))
    ims[0].save(str(OUT), 'PDF', resolution=200, save_all=True, append_images=ims[1:])
print(OUT)

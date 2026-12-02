#!/usr/bin/env python3
"""Banco delle tabelle: documenti INVENTATI con tabelle di ogni tipo e la verità di riferimento (tabelle/gt.json).
   Per ogni tabella: il testo di ogni cella, la posizione e la larghezza delle colonne, il corpo e la famiglia del carattere.
   Tipi: griglia completa, senza riquadri (colonne allineate), solo righe orizzontali, righe alternate colorate senza
   linee, celle su più righe, intestazione unita, tabella fitta a corpo piccolo, tabella su due pagine, tabella tra
   paragrafi, caratteri misti; più due scansioni (con e senza riquadri)."""
import json, random, pathlib, tempfile, subprocess
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase.pdfmetrics import stringWidth
from PIL import Image, ImageFilter

D = pathlib.Path(__file__).resolve().parent / 'tabelle'; D.mkdir(exist_ok=True)
R = random.Random(2026)
FAM = {'Helvetica': 'sans', 'Helvetica-Bold': 'sans', 'Times-Roman': 'serif', 'Times-Bold': 'serif', 'Courier': 'mono'}
NOMI = ['Rossi Mario', 'Bianchi Laura', 'Verdi Giuseppe', 'Esposito Anna', 'Romano Luca', 'Colombo Sara', 'Ricci Paolo', 'Marino Giulia', 'Greco Andrea', 'Bruno Elena', 'Gallo Marco', 'Conti Chiara', 'De Luca Fabio', 'Mancini Irene', 'Costa Davide', 'Giordano Silvia']
CITTA = ['Milano', 'Roma', 'Torino', 'Napoli', 'Bologna', 'Firenze', 'Bari', 'Genova', 'Verona', 'Padova', 'Trieste', 'Brescia']
VOCI = ['Consulenza fiscale', 'Tenuta contabilità', 'Dichiarazione redditi', 'Bilancio annuale', 'Paghe e contributi', 'Visura camerale', 'Pratica SUAP', 'Registrazione contratto', 'Assistenza contenzioso', 'Revisione conti']
LUNGHE = ['Assistenza alla predisposizione del modello 730 con verifica delle detrazioni', 'Redazione del bilancio d’esercizio e della nota integrativa', 'Registrazione telematica del contratto di locazione e calcolo imposte', 'Rilascio visura e certificato camerale per la gara d’appalto', 'Gestione delle buste paga per tre dipendenti a tempo pieno']
def eur(v): s = f'{abs(v):,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.'); return ('-' if v < 0 else '') + s
GT = {'documenti': []}

def wrap(txt, font, size, w):
    out, cur = [], ''
    for wd in txt.split():
        t = (cur + ' ' + wd).strip()
        if stringWidth(t, font, size) <= w or not cur: cur = t
        else: out.append(cur); cur = wd
    if cur: out.append(cur)
    return out

def tabella(c, x, y, cols, rows, *, font='Helvetica', bold='Helvetica-Bold', size=10, stile='griglia', head=1, pad=4, align=None, zebra=None, merged=None, wrapw=False, lead=1.25):
    """disegna una tabella dall'alto (y = bordo superiore); restituisce (y sotto la tabella, verità)"""
    xs = [x]; [xs.append(xs[-1] + w) for w in cols]
    align = align or ['l'] * len(cols)
    ytop, gt_rows = y, []
    for ri, row in enumerate(rows):
        f = bold if ri < head else font
        lines = [wrap(t, f, size, cols[ci] - 2 * pad) if wrapw else [t] for ci, t in enumerate(row)]
        n = max(len(l) for l in lines); hgt = n * size * lead + 2 * pad
        if zebra and ri >= head and (ri - head) % 2 == 0: c.setFillColorRGB(*zebra); c.rect(xs[0], y - hgt, xs[-1] - xs[0], hgt, stroke=0, fill=1); c.setFillColorRGB(0, 0, 0)
        if merged and ri == 0:
            # intestazione unita: le prime due colonne sotto un titolo comune
            c.setFont(bold, size); t = merged[0]; c.drawString(xs[0] + pad, y - pad - size, t)
            t2 = merged[1]; c.drawString(xs[2] + pad, y - pad - size, t2)
        else:
            for ci, ls in enumerate(lines):
                c.setFont(f, size)
                for li, t in enumerate(ls):
                    yy = y - pad - size - li * size * lead + size * 0.2
                    if align[ci] == 'r': c.drawRightString(xs[ci + 1] - pad, yy, t)
                    elif align[ci] == 'c': c.drawCentredString((xs[ci] + xs[ci + 1]) / 2, yy, t)
                    else: c.drawString(xs[ci] + pad, yy, t)
        if stile == 'griglia':
            c.setLineWidth(0.6); c.line(xs[0], y, xs[-1], y)
            for xx in xs: c.line(xx, y, xx, y - hgt) if not (merged and ri == 0 and xx in (xs[1], xs[3])) else None
        elif stile == 'orizzontali' and (ri == 0 or ri == head):
            c.setLineWidth(1.2 if ri == 0 else 0.6); c.line(xs[0], y, xs[-1], y)
        gt_rows.append(row if not (merged and ri == 0) else [merged[0], '', merged[1], ''])
        y -= hgt
    if stile in ('griglia', 'orizzontali'): c.setLineWidth(1.2 if stile == 'orizzontali' else 0.6); c.line(xs[0], y, xs[-1], y)
    return y, {'righe': gt_rows, 'colonne': [round(w, 1) for w in cols], 'x': [round(v, 1) for v in xs], 'corpo': size, 'famiglia': FAM[font], 'grassetto_intestazione': head > 0, 'stile': stile, 'unita': bool(merged)}

def para(c, x, y, txt, w, font='Times-Roman', size=11):
    c.setFont(font, size)
    for l in wrap(txt, font, size, w): c.drawString(x, y, l); y -= size * 1.35
    return y - size * 0.6

def doc(nome, desc, disegna, pagesize=A4):
    p = D / nome; c = canvas.Canvas(str(p), pagesize=pagesize); c.setTitle(desc)
    tabelle = disegna(c, *pagesize); c.save()
    GT['documenti'].append({'file': nome, 'descrizione': desc, 'tabelle': tabelle})

def clienti(n):
    return [[NOMI[i % len(NOMI)], CITTA[R.randrange(len(CITTA))], VOCI[R.randrange(len(VOCI))], eur(R.randrange(12000, 980000) / 100)] for i in range(n)]

# 1. griglia completa
doc('griglia.pdf', 'griglia completa, sans 10 pt', lambda c, W, H: [tabella(c, 56, H - 90, [150, 90, 170, 80], [['Cliente', 'Città', 'Servizio', 'Importo']] + clienti(12), align=['l', 'l', 'l', 'r'])[1]])
# 2. senza riquadri: solo colonne allineate
doc('senza-riquadri.pdf', 'senza riquadri, colonne allineate, sans 9 pt', lambda c, W, H: [tabella(c, 56, H - 90, [160, 100, 160, 70], [['Cliente', 'Città', 'Servizio', 'Importo']] + clienti(14), size=9, stile='nessuno', align=['l', 'l', 'l', 'r'])[1]])
# 3. solo righe orizzontali (stile «libro»), serif
doc('righe-orizzontali.pdf', 'solo righe orizzontali, serif 10 pt', lambda c, W, H: [tabella(c, 60, H - 100, [130, 110, 150, 90], [['Fornitore', 'Provincia', 'Causale', 'Totale']] + clienti(10), font='Times-Roman', bold='Times-Bold', stile='orizzontali', align=['l', 'l', 'l', 'r'])[1]])
# 4. righe alternate colorate, senza linee
doc('zebra.pdf', 'righe alternate colorate senza linee, sans 9 pt', lambda c, W, H: [tabella(c, 56, H - 90, [150, 100, 170, 80], [['Cliente', 'Città', 'Servizio', 'Importo']] + clienti(12), size=9, stile='nessuno', zebra=(0.92, 0.94, 0.98), align=['l', 'l', 'l', 'r'])[1]])
# 5. celle su più righe
doc('celle-lunghe.pdf', 'celle con testo su più righe, griglia, sans 9 pt', lambda c, W, H: [tabella(c, 56, H - 90, [40, 260, 90, 90], [['N.', 'Descrizione della prestazione', 'Data', 'Importo']] + [[str(i + 1), LUNGHE[i], f'{R.randrange(1, 28):02d}/{R.randrange(1, 12):02d}/2026', eur(R.randrange(20000, 300000) / 100)] for i in range(5)], size=9, wrapw=True, align=['c', 'l', 'c', 'r'])[1]])
# 6. intestazione unita
doc('intestazione-unita.pdf', 'intestazione unita su due colonne, griglia', lambda c, W, H: [tabella(c, 56, H - 90, [110, 110, 110, 110], [['', '', '', ''], ['Entrate', 'Importo', 'Uscite', 'Importo']] + [[VOCI[i], eur(R.randrange(1000, 90000) / 100), VOCI[-1 - i], eur(R.randrange(1000, 90000) / 100)] for i in range(8)], head=2, merged=('Ricavi 2026', 'Costi 2026'), align=['l', 'r', 'l', 'r'])[1]])
# 7. tabella fitta, corpo piccolo, pagina orizzontale
def fitta(c, W, H):
    cols = [70, 95, 60, 60, 60, 60, 60, 60, 60, 60]
    rows = [['Codice', 'Cliente', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Totale']]
    for i in range(22): vals = [R.randrange(100, 9999) for _ in range(7)]; rows.append([f'C{1000 + i}', NOMI[i % len(NOMI)].split()[0], *[eur(v) for v in vals], eur(sum(vals))])
    return [tabella(c, 40, H - 60, cols, rows, size=7, stile='nessuno', align=['l', 'l'] + ['r'] * 8, pad=3)[1]]
doc('fitta-piccola.pdf', 'tabella fitta, 7 pt, 10 colonne, senza riquadri, pagina orizzontale', fitta, landscape(A4))
# 8. tabella su due pagine con intestazione ripetuta
def due_pagine(c, W, H):
    rows = clienti(52); head = ['Cliente', 'Città', 'Servizio', 'Importo']
    y, g1 = tabella(c, 56, H - 80, [150, 100, 170, 80], [head] + rows[:34], size=9, stile='orizzontali', align=['l', 'l', 'l', 'r'])
    c.showPage(); y, g2 = tabella(c, 56, H - 80, [150, 100, 170, 80], [head] + rows[34:], size=9, stile='orizzontali', align=['l', 'l', 'l', 'r'])
    return [g1, g2]
doc('due-pagine.pdf', 'tabella su due pagine con intestazione ripetuta, righe orizzontali', due_pagine)
# 9. tabella tra due paragrafi, senza riquadri
def tra_testo(c, W, H):
    y = para(c, 60, H - 80, 'Con la presente si riepilogano le prestazioni svolte nel trimestre per conto dello studio, con il dettaglio degli importi fatturati a ciascun cliente. Le somme indicate sono al netto dell’IVA.', W - 120)
    y, g = tabella(c, 60, y - 6, [170, 110, 120, 70], [['Cliente', 'Città', 'Servizio', 'Importo']] + clienti(8), size=10, stile='nessuno', align=['l', 'l', 'l', 'r'])
    para(c, 60, y - 18, 'Gli importi saranno versati entro trenta giorni dalla data della fattura. Per ogni chiarimento è possibile contattare la segreteria dello studio.', W - 120)
    return [g]
doc('tra-paragrafi.pdf', 'tabella senza riquadri tra due paragrafi di testo', tra_testo)
# 10. caratteri misti: codici in Courier, intestazione serif, corpo sans
def misti(c, W, H):
    y, g = tabella(c, 56, H - 90, [90, 170, 120, 90], [['Codice', 'Descrizione', 'Riferimento', 'Valore']] + [[f'IT-{R.randrange(10000, 99999)}', VOCI[i], f'Prot. {R.randrange(100, 999)}/2026', eur(R.randrange(5000, 500000) / 100)] for i in range(9)], font='Courier', bold='Times-Bold', size=9, align=['l', 'l', 'l', 'r'])
    g['famiglia'] = 'mono'; return [g]
doc('caratteri-misti.pdf', 'caratteri misti: Courier nel corpo, intestazione Times grassetto, griglia', misti)

# scansioni (200 dpi, leggero rumore e rotazione) di una tabella con e senza riquadri
def scansione(src, out, desc, rumore=400):
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(['pdftoppm', '-r', '200', '-gray', '-png', str(D / src), f'{t}/p'], check=True)
        pagine = []
        for f in sorted(pathlib.Path(t).glob('p*.png')):
            im = Image.open(f).convert('L').rotate(0.35, expand=False, fillcolor=255).filter(ImageFilter.GaussianBlur(0.6))
            px = im.load(); w, h = im.size; rr = random.Random(7)
            for _ in range(w * h // rumore): x, y = rr.randrange(w), rr.randrange(h); px[x, y] = max(0, px[x, y] - rr.randrange(60, 160))
            pagine.append(im.convert('RGB'))
        pagine[0].save(D / out, save_all=True, append_images=pagine[1:], resolution=200)
    g = next(d for d in GT['documenti'] if d['file'] == src)
    GT['documenti'].append({'file': out, 'descrizione': desc, 'tabelle': g['tabelle'], 'scansione': True})
scansione('griglia.pdf', 'griglia-scansione.pdf', 'scansione di una tabella con griglia')
scansione('senza-riquadri.pdf', 'senza-riquadri-scansione.pdf', 'scansione di una tabella senza riquadri')
scansione('senza-riquadri.pdf', 'senza-riquadri-scansione-pulita.pdf', 'scansione pulita di una tabella senza riquadri', rumore=6000)
scansione('righe-orizzontali.pdf', 'righe-orizzontali-scansione.pdf', 'scansione pulita di una tabella con le sole righe orizzontali', rumore=6000)
(D / 'gt.json').write_text(json.dumps(GT, ensure_ascii=False, indent=1))
print(len(GT['documenti']), 'documenti in', D)

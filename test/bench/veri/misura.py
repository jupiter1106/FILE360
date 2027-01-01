#!/usr/bin/env python3
"""Misura i file prodotti da veri_bench.js contro i documenti veri (elenco.json).

La verità è il testo del PDF letto da un altro programma (pdftotext, con le posizioni); per le scansioni è la trascrizione
controllata a occhio in scansioni/ (.impronte: solo l'impronta di ogni parola, per i documenti senza licenza libera).
  OCR     parole e numeri giusti; ordine = coppie di parole vicine rimaste vicine (cala se le colonne si mescolano)
  Word    parole ritrovate, parole in più, ordine, capoversi spezzati, pagine (aperte con LibreOffice) contro l'originale;
          linee e tinte = linee disegnate e fondi colorati rimasti al loro posto (aspetto.py, sulle pagine disegnate);
          posto = parole rimaste nella stessa pagina e nello stesso punto
  Excel   parole ritrovate; numeri soli in una cella e di tipo numero; riga e colonna = numeri vicini rimasti nella stessa riga/colonna
Uso: python3 test/bench/veri/misura.py [cartella degli esiti] [--contro altra-cartella] [--controlla]
"""
import argparse, collections, concurrent.futures, hashlib, html, json, pathlib, re, subprocess, sys, tempfile, unicodedata, zipfile
import xml.etree.ElementTree as ET

QUI = pathlib.Path(__file__).parent
sys.path.insert(0, str(QUI))
import aspetto  # noqa: E402
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


def norma(s):
    s = unicodedata.normalize('NFKC', s).replace('\u00ad', '')
    return re.sub(r'[’‘`´]', "'", re.sub(r'[“”«»„]|<<|>>', '"', re.sub(r'[–—−‐‑]', '-', s)))


def parole(s):
    """parole confrontabili: minuscole, senza punteggiatura attorno; restano le cifre con i loro segni"""
    out = [re.sub(r'^[^\w%€]+|[^\w%€]+$', '', w) for w in norma(s).lower().split()]
    return [w for w in out if w]


def impronta(w):
    return hashlib.sha256(w.encode()).hexdigest()[:8]


ha_cifre = lambda w: any(c.isdigit() for c in w) or w.endswith('#')


def quota(vere, lette):
    c = collections.Counter(lette)
    n = 0
    for w in vere:
        if c[w] > 0:
            c[w] -= 1
            n += 1
    return n / max(1, len(vere))


def unisci_a_capo(righe):
    """righe di un blocco → parole, con le parole divise a fine riga riunite"""
    out = []
    for r in righe:
        ws = r.split()
        if out and ws and re.search(r'\w[-‐\u00ad]$', out[-1]) and re.match(r'[a-zà-ù]', ws[0]):
            out[-1] = out[-1][:-1] + ws.pop(0)
        out += ws
    return parole(' '.join(out))


def pagine(pdf):
    """[{larga, alta, blocchi: [[(testo, x0, y0, x1, y1) per riga]]}] da pdftotext"""
    x = subprocess.run(['pdftotext', '-bbox-layout', str(pdf), '-'], capture_output=True, text=True).stdout
    out = []
    for m in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', x, re.S):
        blocchi = []
        for b in re.findall(r'<block .*?</block>', m[3], re.S):
            righe = []
            for l in re.findall(r'<line .*?</line>', b, re.S):
                righe.append([(html.unescape(w[4]), *map(float, w[:4])) for w in re.findall(r'<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</word>', l)])
            blocchi.append(righe)
        out.append({'larga': float(m[1]), 'alta': float(m[2]), 'blocchi': blocchi})
    return out


def a_capo_voluto(pg, a, b):
    """chi ha scritto è andato a capo apposta? Nel PDF la riga che finisce come `a` è corta (la prima parola di `b` ci sarebbe stata), o
    sotto c'è una riga vuota"""
    fine, inizio = a.split()[-2:], b.split()[0]
    pulite = lambda ws: [w.strip('.,;:()[]«»"“”') for w in ws]
    trovate = [(q, r) for q in pg for bl in q['blocchi'] for r in bl if pulite([w[0] for w in r[-2:]]) == pulite(fine)]
    if not trovate:
        return False
    for q, r in trovate:
        x0, y, x1, alta = r[0][1], r[-1][2], r[-1][3], r[-1][4] - r[-1][2]
        vicine = [z for bl in q['blocchi'] for z in bl if abs(z[0][2] - y) < alta * 10 and min(z[-1][3], x1) - max(z[0][1], x0) > (x1 - x0) * 0.5]
        lettera = (x1 - x0) / max(1, len(' '.join(w[0] for w in r)))
        sotto = min((z[0][2] - y for z in vicine if z[0][2] - y > alta * 0.5), default=0)
        if x1 + lettera * (len(inizio) + 2) > max(z[-1][3] for z in vicine) and sotto < alta * 1.7:
            return False
    return True


def coppie(seqs):
    return [(a, b) for s in seqs for a, b in zip(s, s[1:])]


def verita_ocr(p):
    base = QUI / 'scansioni' / f"{p['documento']}-{p['pagine']}"
    if base.with_name(base.name + '.impronte').exists():
        return [r.split() for r in base.with_name(base.name + '.impronte').read_text().splitlines() if r.strip()], True
    if base.with_name(base.name + '.txt').exists():
        return [unisci_a_capo(b.splitlines()) for b in base.with_name(base.name + '.txt').read_text().split('\n\n')], False
    return None, False


def misura_ocr(p, f, originali):
    seqs, hash_ = verita_ocr(p)
    altro = None
    if seqs is None:
        with tempfile.NamedTemporaryFile(suffix='.pdf') as t:
            from pypdf import PdfReader, PdfWriter
            w = PdfWriter()
            w.add_page(PdfReader(originali / f"{p['documento']}.pdf").pages[int(p['pagine']) - 1])
            w.write(t.name)
            pg = pagine(t.name)[0]
        seqs = [unisci_a_capo([' '.join(w[0] for w in r) for r in b]) for b in pg['blocchi']]
        # una tabella si può leggere per righe o per colonne: vanno bene tutti e due gli ordini
        righe = {}
        for w in sorted((w for b in pg['blocchi'] for r in b for w in r), key=lambda w: w[1]):
            righe.setdefault(round((w[2] + w[4]) / 2 / 6), []).append(w[0])
        altro = [parole(' '.join(r)) for r in righe.values()]
    lette = unisci_a_capo(f.read_text().splitlines())
    if hash_:
        lette = [impronta(w) + ('#' if ha_cifre(w) else '') for w in lette]
    vere = [w for s in seqs for w in s]
    return {'parole': quota(vere, lette), 'numeri': quota([w for w in vere if ha_cifre(w)], [w for w in lette if ha_cifre(w)]),
            'ordine': max(quota(coppie(s), coppie([lette])) for s in (seqs, altro) if s), 'inutili': 1 - quota(lette, vere)}


PAGINA = '\x01'  # il posto del numero di pagina in un'intestazione o in un piè


def testo_docx(f):
    """capoversi del documento: (testo, dentro una tabella?, file, comincia da sé?), con intestazioni e piè di pagina.
    Comincia da sé una voce di elenco (il segno lo scrive Word) o una riga aperta da una figura: non è il seguito della riga prima"""
    out = []
    with zipfile.ZipFile(f) as z:
        nomi = ['word/document.xml'] + sorted(n for n in z.namelist() if re.match(r'word/(header|footer|footnotes|endnotes)\d*\.xml', n))
        for n in nomi:
            rad = ET.fromstring(z.read(n))

            def visita(e, tab):
                if e.tag.endswith('}Fallback'):
                    return
                if e.tag == W + 'p':
                    t, da_se = [], [e.find(W + 'pPr/' + W + 'numPr') is not None]

                    def pezzi(x):
                        for c in x:
                            if c.tag in (W + 'drawing', W + 'pict') and not ''.join(t).strip():
                                da_se[0] = da_se[0] or c.find('.//' + W + 'txbxContent') is None
                            if c.tag in (W + 'p', W + 'tbl'):
                                visita(c, tab)
                            elif c.tag.endswith('}Fallback'):
                                continue
                            elif c.tag == W + 't':
                                t.append(c.text or '')
                            elif c.tag in (W + 'tab', W + 'br', W + 'cr'):
                                t.append(' ')
                            elif c.tag == W + 'noBreakHyphen':
                                t.append('-')
                            elif c.tag == W + 'fldSimple' and (c.get(W + 'instr') or '').strip().split(' ')[0] == 'PAGE':
                                t.append(PAGINA)
                            else:
                                pezzi(c)

                    pezzi(e)
                    out.append((''.join(t), tab, n, da_se[0]))
                    return
                for c in e:
                    visita(c, tab or e.tag == W + 'tbl')

            visita(rad, False)
    return out


def misura_word(p, f, pdf, pdf_word):
    pg = pagine(pdf)
    # le scritte dentro un grafico nel Word stanno nell'immagine del grafico (elenco.json, «grafici»: [pagina, x0, y0, x1, y1])
    nel_grafico = lambda i, w: any(k == i + 1 and x0 < (w[1] + w[3]) / 2 < x1 and y0 < (w[2] + w[4]) / 2 < y1 for k, x0, y0, x1, y1 in p.get('grafici', []))
    seqs = [unisci_a_capo([' '.join(w[0] for w in r if not nel_grafico(i, w)) for r in b]) for i, q in enumerate(pg) for b in q['blocchi']]
    vere = [w for s in seqs for w in s]
    cap = testo_docx(f)
    # intestazioni e piè di pagina: scritti una volta nel file, si vedono in ogni pagina (la prima esclusa, se ha la sua)
    with zipfile.ZipFile(f) as z:
        doc = z.read('word/document.xml').decode()
    primo = int((re.search(r'<w:pgNumType w:start="(\d+)"', doc) or [0, 1])[1])
    ripetuti = ' '.join(t for t, _, n, _ in cap if n != 'word/document.xml')
    lette = parole(' '.join([t for t, _, n, _ in cap if n == 'word/document.xml'] + [ripetuti.replace(PAGINA, str(primo + i)) for i in range('<w:titlePg/>' in doc, len(pg))]))
    corpo = [(t.strip(), da_se) for t, tab, n, da_se in cap if not tab and n == 'word/document.xml' and len(t.split()) >= 3]
    rotti = sum(1 for (a, _), (b, da_se) in zip(corpo, corpo[1:]) if not da_se and len(a.split()) >= 5 and not re.search(r'[.:;!?»")\]]$', a) and re.match(r'[a-zà-ù]', b)
                and not a_capo_voluto(pg, a, b))
    m = {'parole': quota(vere, lette), 'inutili': 1 - quota(lette, vere), 'ordine': quota(coppie(seqs), coppie([lette])), 'spezzati': rotti / max(1, len(corpo))}
    if pdf_word and pdf_word.exists():
        n = subprocess.run(['pdfinfo', str(pdf_word)], capture_output=True, text=True).stdout
        m['pagine'] = int(re.search(r'Pages:\s+(\d+)', n)[1]) - len(pg)
        m.update({k: v for k, v in aspetto.misura(pdf, pdf_word).items() if k != 'perse'})
    return m


NUM = re.compile(r'^[-+(]?\d{1,3}(?:\.\d{3})*(?:,\d+)?\)?%?$|^[-+(]?\d+(?:[.,]\d+)?\)?%?$')


def valore(s):
    """12.345,67 → 12345.67; (1.234) → −1234; 12,5% → 12.5; None se non è un numero"""
    s = norma(s).strip().replace(' ', '').replace('€', '')
    if not NUM.match(s):
        return None
    neg = s[0] in '-('
    s = s.strip('-+()%')
    s = s.replace('.', '').replace(',', '.') if ',' in s or re.fullmatch(r'\d{1,3}(\.\d{3})+', s) else s
    return round(-float(s) if neg else float(s), 4)


def leggi_xlsx(f):
    N = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    with zipfile.ZipFile(f) as z:
        ss = [''.join(t.text or '' for t in s.iter(N + 't')) for s in ET.fromstring(z.read('xl/sharedStrings.xml')).iter(N + 'si')] if 'xl/sharedStrings.xml' in z.namelist() else []
        st = ET.fromstring(z.read('xl/styles.xml'))
        fmt = {int(n.get('numFmtId')): n.get('formatCode') for n in st.iter(N + 'numFmt')}
        xf = [int(x.get('numFmtId', 0)) for x in st.find(N + 'cellXfs')]
        nomi = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        out = []
        for s in ET.fromstring(z.read('xl/workbook.xml')).iter(N + 'sheet'):
            rid = s.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
            celle = {}
            for c in ET.fromstring(z.read('xl/' + nomi[rid].lstrip('/').removeprefix('xl/'))).iter(N + 'c'):
                m = re.match(r'([A-Z]+)(\d+)', c.get('r'))
                col = 0
                for ch in m[1]:
                    col = col * 26 + ord(ch) - 64
                v, t = c.find(N + 'v'), c.get('t')
                if t == 'inlineStr':
                    x = ''.join(e.text or '' for e in c.iter(N + 't'))
                else:
                    x = None if v is None else ss[int(v.text)] if t == 's' else v.text
                if x is None or not x.strip():
                    continue
                f_ = xf[int(c.get('s', 0))] if xf else 0
                perc = f_ in (9, 10) or '%' in fmt.get(f_, '')
                num = t in (None, 'n')
                data = 14 <= f_ <= 22 or bool(re.search(r'[dy]', re.sub(r'"[^"]*"|\[[^\]]*\]', '', fmt.get(f_, '')), re.I))
                celle[(int(m[2]), col)] = {'t': x, 'num': num, 'v': round(float(x) * (100 if perc else 1), 4) if num and not data else None if num else valore(x), 'data': data and num}
            out.append((s.get('name'), celle))
    return out


def misura_excel(p, f, pdf):
    pg, fogli = pagine(pdf), leggi_xlsx(f)
    for_pag = [c for n, c in fogli if re.match(r'Pagina \d+$', n)]
    if len(for_pag) != len(pg):
        for_pag = [c for n, c in fogli if n != 'Tabelle'][: len(pg)]
    tot = collections.Counter()
    for q, celle in zip(pg, for_pag):
        righe = [r for b in q['blocchi'] for r in b]
        w = [x for r in righe for x in r]
        vere = [k for x in w for k in parole(x[0]) if valore(x[0]) is None]
        lette = [k for c in celle.values() if not c['num'] for k in parole(c['t'])]
        tot['p_ok'] += quota(vere, lette) * len(vere)
        tot['p'] += len(vere)
        # solo i numeri che nella pagina compaiono una volta: si sa con certezza in quale cella dovevano finire
        cont = collections.Counter(valore(x[0]) for x in w if valore(x[0]) is not None)
        num = [(valore(x[0]), x) for x in w if valore(x[0]) is not None and cont[valore(x[0])] == 1 and len(re.sub(r'\D', '', x[0])) >= 3]
        dove = {}
        for k, c in celle.items():
            if c['v'] is not None:
                dove.setdefault(c['v'], []).append((k, c['num']))
        pos = {}
        # numeri di tabella: hanno un altro numero incolonnato o sulla stessa riga
        vicino = lambda a, b: abs((a[2] + a[4]) / 2 - (b[2] + b[4]) / 2) < 3
        incol = lambda a, b: min(abs(a[3] - b[3]), abs(a[1] - b[1]), abs(a[1] + a[3] - b[1] - b[3]) / 2) < 2
        tab = [(v, x) for v, x in num if sum(1 for u, y in num if y is not x and incol(x, y) and abs(y[2] - x[2]) < 90) >= 2]
        # «17.40» fra migliaia scritte «52.948» è un'ora: giusta anche come testo
        ora = lambda t: sum(bool(re.fullmatch(r'[1-9]\d{0,2}(\.\d{3})+', y[0])) for y in w) >= 3 and re.fullmatch(r'([01]?\d|2[0-3])\.[0-5]\d', t)
        for v, x in tab:
            tot['n'] += 1
            if len(dove.get(v, [])) == 1:
                tot['n_ok'] += 1
                tot['n_num'] += dove[v][0][1] or bool(ora(x[0]))
                pos[v] = dove[v][0][0]
        for i, (v, x) in enumerate(tab):
            for u, y in tab[i + 1:]:
                if vicino(x, y):
                    tot['r'] += 1
                    tot['r_ok'] += v in pos and u in pos and pos[v][0] == pos[u][0] and (pos[v][1] < pos[u][1]) == (x[1] < y[1])
                elif abs(x[3] - y[3]) < 1.5 and abs(y[2] - x[2]) < 60:
                    tot['c'] += 1
                    tot['c_ok'] += v in pos and u in pos and pos[v][1] == pos[u][1] and (pos[v][0] < pos[u][0]) == (x[2] < y[2])
    q = lambda a, b: tot[a] / tot[b] if tot[b] else None
    return {'parole': q('p_ok', 'p'), 'numeri': q('n_ok', 'n'), 'di_tipo_numero': q('n_num', 'n_ok'), 'riga': q('r_ok', 'r'), 'colonna': q('c_ok', 'c')}


PRINCIPALI = {'ocr': ['parole', 'numeri', 'ordine', 'inutili'], 'word': ['parole', 'inutili', 'ordine', 'spezzati', 'pagine', 'linee', 'tinte', 'posto'], 'excel': ['parole', 'numeri', 'di_tipo_numero', 'riga', 'colonna']}
nome_prova = lambda p: f"{p['strumento']}-{p['documento']}-{p['pagine'].replace(',', '_')}"


def tutto(esiti, dati):
    prove = json.loads((QUI / 'elenco.json').read_text())['prove']
    pdfw = esiti / 'pdf-da-word'
    docx = [f for f in sorted(esiti.glob('*.docx')) if not (pdfw / (f.stem + '.pdf')).exists() or (pdfw / (f.stem + '.pdf')).stat().st_mtime < f.stat().st_mtime]
    if docx:
        subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', str(pdfw), *map(str, docx)], capture_output=True)

    def una(p):
        k = nome_prova(p)
        f = esiti / (k + {'ocr': '.txt', 'word': '.docx', 'excel': '.xlsx'}[p['strumento']])
        if not f.exists():
            return k, None
        if p['strumento'] == 'ocr':
            return k, misura_ocr(p, f, dati / 'originali')
        pdf = dati / 'prove' / (k + '.pdf')
        return k, misura_word(p, f, pdf, pdfw / (k + '.pdf')) if p['strumento'] == 'word' else misura_excel(p, f, pdf)

    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        return {k: v for k, v in ex.map(una, prove) if v}


def scrivi(M, prima=None):
    f = lambda k, v: '—' if v is None else f'{v:+d}' if k == 'pagine' else f'{v * 100:.1f}'.replace('.', ',')
    for t, col in PRINCIPALI.items():
        R = {k: v for k, v in M.items() if k.startswith(t + '-')}
        if not R:
            continue
        print(f'\n{t.upper():42}' + ''.join(f'{c:>16}' for c in col))
        for k, v in R.items():
            print(f'{k[len(t) + 1:]:42}' + ''.join(f"{(f(c, prima[k].get(c)) + ' → ' if prima and k in prima and prima[k].get(c) != v.get(c) else '') + f(c, v.get(c)):>16}" for c in col))
        media = lambda M_, c: (lambda L: sum(map(abs, L)) / len(L) if L else None)([M_[k][c] for k in R if k in M_ and M_[k].get(c) is not None])
        print(f'{"media":42}' + ''.join(f"{(('%.1f' % (media(prima, c) * (1 if c == 'pagine' else 100)) + ' → ') if prima else '') + ('%.1f' % (media(M, c) * (1 if c == 'pagine' else 100))):>16}" for c in col))


def controlla(M):
    """confronto con riferimento.json: media di una misura peggiore di oltre 1 punto, o una prova di oltre 6 → peggioramento"""
    rif, male = json.loads((QUI / 'riferimento.json').read_text()), []
    for t, col in PRINCIPALI.items():
        for c in col:
            su = c not in ('inutili', 'spezzati', 'pagine')
            val = lambda v: abs(v) if c == 'pagine' else v * 100
            K = [k for k in rif if k.startswith(t + '-') and k in M and rif[k].get(c) is not None and M[k].get(c) is not None]
            D = {k: (val(rif[k][c]) - val(M[k][c])) * (1 if su else -1) for k in K}
            if K and sum(D.values()) / len(K) > (0.25 if c == 'pagine' else 1):
                male.append(f'{t} {c}: media peggiore di {sum(D.values()) / len(K):.1f}')
            male += [f'{k} {c}: peggiore di {d:.1f}' for k, d in D.items() if d > (1 if c == 'pagine' else 6)]
    return male


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('esiti', nargs='?', default='~/.cache/file360-veri/esiti')
    a.add_argument('--contro')
    a.add_argument('--dati', default='~/.cache/file360-veri')
    a.add_argument('--json')
    a.add_argument('--controlla', action='store_true')
    a.add_argument('--riferimento', action='store_true', help='questi risultati diventano il riferimento')
    o = a.parse_args()
    dati = pathlib.Path(o.dati).expanduser()
    M = tutto(pathlib.Path(o.esiti).expanduser(), dati)
    scrivi(M, tutto(pathlib.Path(o.contro).expanduser(), dati) if o.contro else None)
    if o.json:
        pathlib.Path(o.json).write_text(json.dumps(M, indent=1, ensure_ascii=False) + '\n')
    if o.riferimento:
        (QUI / 'riferimento.json').write_text(json.dumps({k: {c: round(x, 4) if isinstance(x, float) else x for c, x in v.items()} for k, v in M.items()}, indent=1, ensure_ascii=False) + '\n')
    if o.controlla:
        male = controlla(M)
        print('\n' + (f'{len(M)} prove misurate, nessun peggioramento' if not male else 'PEGGIORAMENTI\n' + '\n'.join(male)))
        sys.exit(1 if male else 0)

#!/usr/bin/env python3
"""File ostili e fuori formato per gli strumenti arrivati dopo il primo stress test (fatture, estratti conto, testi,
contratti). Tutti i dati sono inventati, presi o derivati dalle fatture di prova di test/fixtures/vendite.zip.
Escono in test/stress/corpus2/ (file piccoli, ognuno con un difetto preciso) e test/stress/corpus2-grandi/ (scala).
Uso: python3 test/stress/make_corpus2.py"""
import io, os, random, zipfile, pathlib, re, json

ROOT = pathlib.Path(__file__).resolve().parent
FIX = ROOT.parent / 'fixtures'
OUT = ROOT / 'corpus2'; BIG = ROOT / 'corpus2-grandi'
OUT.mkdir(exist_ok=True); BIG.mkdir(exist_ok=True)
R = random.Random(2711)

src = zipfile.ZipFile(FIX / 'vendite.zip')
vend = [n for n in src.namelist() if re.match(r'IT\d+_\d+\.xml$', n)]
acq = [n for n in src.namelist() if n.startswith('acquisti/IT')]
X0 = src.read(vend[0]).decode()

def w(name, data, big=False):
    p = (BIG if big else OUT) / name
    p.write_bytes(data if isinstance(data, bytes) else data.encode())

# --- fatture elettroniche ostili ---
# 1) nomi, descrizioni e numero con codice HTML (scritto a norma, con le entità): non deve mai diventare codice nella pagina
xss = X0.replace('<Denominazione>', '<Denominazione>&lt;img src=x onerror=window.__xss=3&gt;', 2)
xss = re.sub(r'<Descrizione>', '<Descrizione>&lt;svg onload=window.__xss=4&gt;', xss, count=1)
xss = re.sub(r'<Numero>([^<]*)</Numero>', r'<Numero>\1&lt;b&gt;</Numero>', xss, count=1)
w('fattura-html.xml', xss)
# 2) entità che si moltiplicano (miliardo di risate, versione contenuta) ed entità esterna verso un file locale
lol = '<?xml version="1.0"?>\n<!DOCTYPE p [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;"><!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;"><!ENTITY e "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;"><!ENTITY f "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;"><!ENTITY g "&f;&f;&f;&f;&f;&f;&f;&f;&f;&f;"><!ENTITY x SYSTEM "file:///etc/passwd">]>\n'
w('fattura-entita.xml', lol + re.sub(r'^<\?xml[^>]*>\s*', '', X0).replace('<Denominazione>', '<Denominazione>&g;&x;', 1))
# 3) troncata a metà, 4) non è una fattura, 5) vuota, 6) codifica dichiarata sbagliata con caratteri latin-1
w('fattura-troncata.xml', X0[: len(X0) // 2])
w('non-fattura.xml', '<?xml version="1.0"?><rss><channel><title>notizie</title></channel></rss>')
w('vuoto.xml', b'')
w('fattura-latin1.xml', X0.replace('<Denominazione>', '<Denominazione>Società Più Cà ', 1).encode('latin-1', 'replace'))
# 7) importi assurdi: negativi, enormi, testo al posto dei numeri, date impossibili
ass = re.sub(r'<ImportoTotaleDocumento>[^<]*', '<ImportoTotaleDocumento>99999999999999.99', X0)
ass = re.sub(r'<Data>[^<]*', '<Data>2026-02-31', ass, count=1)
ass = re.sub(r'<PrezzoTotale>[^<]*', '<PrezzoTotale>mille', ass, count=1)
w('fattura-importi-assurdi.xml', ass)
# 8) p7m che non è una busta firmata
w('finta.xml.p7m', b'0\x82\x01\x00' + os.urandom(600))
# --- archivi ---
def zbytes(entries, comp=zipfile.ZIP_DEFLATED):
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', comp) as z:
        for n, d in entries: z.writestr(n, d)
    return b.getvalue()
w('zip-vuoto.zip', zbytes([]))
full = zbytes([(n, src.read(n)) for n in vend[:40]])
w('zip-troncato.zip', full[: len(full) * 2 // 3])
w('zip-percorsi.zip', zbytes([('../../../etc/fattura.xml', src.read(vend[1])), ('/assoluto/f.xml', src.read(vend[2])), ('cartella\\windows\\f.xml', src.read(vend[3]))]))
inner = zbytes([(n, src.read(n)) for n in vend[:5]])
w('zip-annidato.zip', zbytes([('dentro.zip', zbytes([('ancora.zip', inner)]))]))
# bomba: 1 file da 400 MB di zeri compresso (deve fermarsi senza bloccare la pagina)
b = io.BytesIO()
with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    with z.open('enorme.xml', 'w', force_zip64=True) as f:
        blk = b'\0' * (1 << 20)
        for _ in range(400): f.write(blk)
w('zip-bomba.zip', b.getvalue())
w('zip-misto.zip', zbytes([(vend[4], src.read(vend[4])), ('foto.jpg', os.urandom(3000)), ('nota.txt', 'ciao'), ('fattura-html.xml', xss)]))
# --- estratti conto ---
rows = ['Data;Valuta;Descrizione;Dare;Avere']
rows += ['12/03/2026;12/03/2026;=HYPERLINK("http://esempio.invalid";"clic");;150,00',
         '13/03/2026;13/03/2026;+SOMMA(1;2);20,00;', '14/03/2026;14/03/2026;@cmd;;1.234,56',
         '31/02/2026;31/02/2026;data impossibile;;10,00', ';;riga vuota;;', '15/03/2026;15/03/2026;<img src=x onerror=window.__xss=5>;;99,99',
         '16/03/2026;16/03/2026;importo strano;;1,234.56', '17/03/2026;17/03/2026;importo con euro;;€ 2.000,00', '18/03/2026;18/03/2026;negativo tra parentesi;(45,00);']
w('estratto-ostile.csv', '\n'.join(rows).encode('cp1252'))
w('estratto-solo-intestazione.csv', 'Data;Descrizione;Importo\n')
w('estratto-binario.csv', os.urandom(5000))
# --- documenti di testo (Rileva AI, Analisi contratto) ---
w('vuoto.txt', b'')
w('solo-spazi.txt', ' \n\t  \n' * 200)
w('emoji.txt', ('😀🎉🔥 ' * 3000).encode())
w('pagina.html', '<html><body><script>window.__xss=6</script><img src=x onerror="window.__xss=7"><p>Il presente contratto di locazione è stipulato tra le parti. ' * 30 + '</p></body></html>')
w('docx-rotto.docx', zbytes([('[Content_Types].xml', '<Types/>'), ('word/document.xml', '<w:document><w:body><w:p>')]))
w('docx-finto.docx', os.urandom(4000))
w('immagine-finta.jpg', b'non sono una foto ' * 100)
w('binario.pdf', os.urandom(20000))
w('pdf-vuoto.pdf', b'%PDF-1.7\n%%EOF\n')

# --- scala ---
# 3000 fatture emesse e 600 ricevute (copie con numeri e date diverse), più 8000 movimenti di estratto conto
def clone(x, k):
    x = re.sub(r'<Numero>([^<]*)</Numero>', lambda m: f'<Numero>S{k}-{m.group(1)}</Numero>', x, count=1)
    return x
big = []
for k in range(3000):
    n = vend[k % len(vend)]; big.append((f'v/IT_{k:05d}.xml', clone(src.read(n).decode(), k)))
for k in range(600):
    n = acq[k % len(acq)]; big.append((f'acquisti/IT_{k:05d}.xml', clone(src.read(n).decode(), k)))
w('fatture-3600.zip', zbytes(big), big=True)
mov = ['Data;Valuta;Descrizione;Dare;Avere']
for k in range(8000):
    d = f'{1 + k % 28:02d}/{1 + (k // 28) % 12:02d}/2025'
    if R.random() < .5: mov.append(f'{d};{d};BONIFICO A VOSTRO FAVORE DA CLIENTE {k % 300} FT S{k}-{k % 90};;{R.randint(100, 90000) / 100:.2f}'.replace('.', ','))
    else: mov.append(f'{d};{d};PAGAMENTO POS {k};{R.randint(100, 9000) / 100:.2f};'.replace('.', ','))
w('estratto-8000.csv', '\n'.join(mov), big=True)
# testo molto lungo (Rileva AI): 400.000 parole italiane mescolate
parole = re.findall(r'[a-zà-ù]+', (FIX / 'ai').exists() and ' '.join(p.read_text(errors='ignore') for p in (FIX / 'ai').glob('*.txt'))[:200000] or 'il contratto è stipulato tra le parti per la durata di quattro anni')
w('testo-400k.txt', ' '.join(R.choice(parole) for _ in range(400000)), big=True)
print('corpus2:', len(list(OUT.iterdir())), 'file; grandi:', len(list(BIG.iterdir())))

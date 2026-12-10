#!/usr/bin/env python3
"""Ricostruisce dist/file360.html dalle parti in src/.
   CSS_FILES e APP_FILES sono concatenati nell'ordine indicato."""
import pathlib, sys, re, gzip, base64
ROOT = pathlib.Path(__file__).resolve().parent
S = ROOT / 'src'
CSS_FILES = ['style.css']        # il CSS storico: entra nel livello «legacy»
DS_FILES = ['ds-hue.css', 'ds.css']                     # il design system: fuori dai livelli, quindi vince sempre sullo storico
# il codice dell'app sta in moduli (src/app/NN-nome.js, tools/moduli.py): riuniti nell'ordine dei nomi danno lo stesso file
APP_FILES = ([f'app/{f.name}' for f in sorted((S / 'app').glob('*.js'))] if (S / 'app').is_dir() else ['app.js']) + ['ux.js']
# moduli eseguiti dopo il primo disegno: da questo titolo di sezione (compreso) fino a quello finale (escluso)
LAZY_PDFJS = True
# «Apri con file360» (app installata sul computer): i tipi di file che il sistema propone di aprire con file360.
# Si aprono tutti nel visore: PDF e immagini come sono, XBRL, fatture, XML, Office e testo già convertiti in PDF.
# Un gestore per formato, con la sua icona (un foglio con il formato scritto in viola, tools/icone_tipo.py): Esplora file
# mostra quella al posto del foglio bianco. Le immagini restano insieme (si scelgono spesso miste: una finestra sola).
TIPI_FILE = [
    ('PDF', '/?apri', {'application/pdf': ['.pdf']}),
    ('IMG', '/?apri', {'image/jpeg': ['.jpg', '.jpeg', '.jfif'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'image/gif': ['.gif'], 'image/bmp': ['.bmp'],
                       'image/tiff': ['.tif', '.tiff'], 'image/heic': ['.heic'], 'image/heif': ['.heif'], 'image/avif': ['.avif'], 'image/svg+xml': ['.svg']}),
    ('XML', '/?apri', {'application/xml': ['.xml', '.xbrl']}),
    ('P7M', '/?apri', {'application/pkcs7-mime': ['.p7m', '.p7s', '.tsd', '.m7m']}),
    ('DOC', '/?apri', {'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'application/msword': ['.doc'],
                       'application/vnd.oasis.opendocument.text': ['.odt'], 'application/rtf': ['.rtf']}),
    ('XLS', '/?apri', {'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx', '.xlsm'], 'application/vnd.ms-excel': ['.xls'],
                       'application/vnd.oasis.opendocument.spreadsheet': ['.ods']}),
    ('PPT', '/?apri', {'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'], 'application/vnd.ms-powerpoint': ['.ppt']}),
    ('TXT', '/?apri', {'text/plain': ['.txt', '.log'], 'text/markdown': ['.md']}),
    ('CSV', '/?apri', {'text/csv': ['.csv']}),
    ('HTML', '/?apri', {'text/html': ['.html', '.htm']}),
    ('JSON', '/?apri', {'application/json': ['.json']}),
    ('AUDIO', '/?apri', {'audio/mpeg': ['.mp3'], 'audio/mp4': ['.m4a'], 'audio/wav': ['.wav'], 'audio/ogg': ['.ogg', '.opus']}),
    ('VIDEO', '/?apri', {'video/mp4': ['.mp4', '.m4v'], 'video/webm': ['.webm'], 'video/quicktime': ['.mov']}),
    # gli archivi ZIP si aprono nella finestra leggera «come una cartella» (src/cartella): sfogliare ed estrarre
    # .f360op: il file-segnale della prima versione dello script del tasto destro di Windows (src/windows)
    ('ZIP', '/cartella/?apri', {'application/zip': ['.zip'], 'application/x-zip-compressed': ['.zip'], 'application/x-file360-azione': ['.f360op']}),
]
FILE_HANDLERS = [{'action': act, 'accept': acc, 'icons': [{'src': f'/icons/tipo-{lab.lower()}.png', 'sizes': '256x256', 'type': 'image/png'}]}
                 for lab, act, acc in TIPI_FILE]
TEMA_JS = ("(function(){try{var v=localStorage.getItem('file360-theme');var d=v==='dark'||(v!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);"
           "document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})();\n")
def cartella_zip(out):
    """/cartella/: la finestra per gli archivi ZIP aperti dal computer. Una pagina leggera (non tutto file360): il motore ZIP,
    le icone, lo stile del sito e il suo codice. Restituisce gli indirizzi da tenere nel service worker."""
    import hashlib, re
    a = out / 'assets'
    style = next(x.name for x in a.glob('style.*.css'))
    icons = re.search(r'const ICONS = \{[\s\S]*?\n\};', rd('app/00-avvio.js')).group(0)
    js = icons + '\n' + rd('zipcifra.js') + '\n' + rd('zipdivisa.js') + '\n' + rd('cartella/cartella.js')
    assert '<!--' not in js and '</script' not in js.lower()
    def metti(nome, testo, est):
        b = testo.encode('utf-8'); f = f'{nome}.{hashlib.sha256(b).hexdigest()[:10]}.{est}'; (a / f).write_bytes(b); return '/assets/' + f
    tema, css, jsu = metti('cartella-tema', TEMA_JS, 'js'), metti('cartella', rd('cartella/cartella.css'), 'css'), metti('cartella', js, 'js')
    html = rd('cartella/index.html').replace('__TEMA__', tema).replace('__STYLE__', '/assets/' + style).replace('__CSS__', css).replace('__JS__', jsu)
    (out / 'cartella').mkdir(exist_ok=True); (out / 'cartella' / 'index.html').write_text(html, encoding='utf-8')
    # lo script per il tasto destro di Windows: righe con a capo di Windows (cmd lo richiede), solo caratteri ASCII
    cmd = rd('windows/file360-tasto-destro.cmd'); cmd.encode('ascii')
    # le icone dei formati (in .ico, scritte nello script: niente da scaricare) e quali estensioni ha ogni formato
    sys.path.insert(0, str(ROOT / 'tools')); import icone_tipo
    icone = '\n'.join(f"$ICONE['{lab}'] = '{base64.b64encode(icone_tipo.ico(ROOT, lab)).decode()}'" for lab, *_ in TIPI_FILE)
    estensioni = '\n'.join(f"$FORMATI['{e}'] = '{lab}'" for lab, _, acc in TIPI_FILE for es in acc.values() for e in es if e != '.f360op')
    if '#==ICONE==#' not in cmd: sys.exit('ERRORE: manca #==ICONE==# nello script del tasto destro')
    cmd = cmd.replace('#==ICONE==#', '$ICONE = @{}; $FORMATI = @{}\n' + estensioni + '\n' + icone)
    (out / 'windows').mkdir(exist_ok=True); (out / 'windows' / 'file360-tasto-destro.cmd').write_bytes(cmd.replace('\r\n', '\n').replace('\n', '\r\n').encode('ascii'))
    return ['/cartella/', tema, css, jsu]
LATER_FROM, LATER_TO = '   Migliora scansioni e foto: ritaglio', '   Anteprima di un risultato prima di scaricarlo'
def rd(n): return (S / n).read_text(encoding='utf-8')
# chiavi dei servizi cloud dalle variabili d'ambiente (es. su Netlify: Site settings › Environment variables).
# Sono chiavi pubbliche per natura (ID client OAuth, chiave API limitata al sito): nessun segreto.
CLOUD_ENV = {'gdrive': {'clientId': 'FILE360_GDRIVE_CLIENT_ID', 'apiKey': 'FILE360_GDRIVE_API_KEY', 'appId': 'FILE360_GDRIVE_APP_ID'},
             'dropbox': {'appKey': 'FILE360_DROPBOX_APP_KEY'}, 'onedrive': {'clientId': 'FILE360_ONEDRIVE_CLIENT_ID'}}
def cloud_script():
    import os, json
    cfg = {p: {k: os.environ[v].strip() for k, v in keys.items() if os.environ.get(v, '').strip()} for p, keys in CLOUD_ENV.items()}
    cfg = {p: v for p, v in cfg.items() if v}
    if not cfg: return ''
    return '<script>window.OFFICINA_CLOUD=' + json.dumps(cfg).replace('<', '\\u003c') + ';</script>'
# elenco ufficiale dei certificatori qualificati (Trusted List AgID, da tools/tsl.py): blocco compresso, letto solo dalla verifica delle firme
def data_block(name, file):
    f = S / file
    if not f.exists(): return ''
    return f'<script type="text/x-officina-gz" id="lazy-{name}" data-size="{f.stat().st_size}">' + base64.b64encode(gzip.compress(f.read_bytes(), 9, mtime=0)).decode() + '</script>\n'
# caratteri liberi con le misure dei 14 standard (tools/stdfonts.py): per incorporarli in PDF/A invece di fare immagini
# blocchi molto grandi (la mappa): in pezzi da 256 KB, così il browser non si ferma a lungo per leggerli all'apertura
# (il primo pezzo porta data-parts e data-pname; gli altri sono <script type="text/x-officina-part" data-of=…>)
PEZZO_HTML = 256 * 1024
def a_pezzi(tag_open, b64, pname):
    if len(b64) <= PEZZO_HTML: return f'{tag_open}>{b64}</script>\n'
    parts = [b64[i:i + PEZZO_HTML] for i in range(0, len(b64), PEZZO_HTML)]
    return f'{tag_open} data-parts="{len(parts)}" data-pname="{pname}">{parts[0]}</script>\n' + ''.join(f'<script type="text/x-officina-part" data-of="{pname}">{p}</script>\n' for p in parts[1:])
def data_block_pezzi(name, file):
    f = S / file
    if not f.exists(): return ''
    return a_pezzi(f'<script type="text/x-officina-gz" id="lazy-{name}" data-size="{f.stat().st_size}"', base64.b64encode(gzip.compress(f.read_bytes(), 9, mtime=0)).decode(), 'lazy-' + name)
MAPPA_INSIEME = 'vendor/mappa/italia-insieme-z5.pmtiles'   # l'Italia d'insieme nel file unico (sul sito: z7, tools/sitegen.py)
def tsl_block(): return data_block('tsl', 'tsl-it.json') + data_block('stdfonts', 'stdfonts.json') 
# mappa stradale (Analisi delle vendite): MapLibre GL + PMTiles + stile nei colori del prodotto + caratteri delle scritte.
# Un blocco rimandato, eseguito solo quando si apre la mappa (vedi Mappa in src/mappa.js).
# Analisi di vendite e acquisti (con il codice della mappa): un blocco a parte, eseguito solo quando si apre lo strumento
# (Later.lib in src/app/00-avvio.js). Così i momenti liberi dell'avvio non eseguono 200 KB che servono a un solo strumento.
# Il documento senza caratteri oltre il Latin-1 (’ — … € → ✓): il browser lo tiene in memoria a 8 bit invece che a 16, lo
# decodifica e lo analizza più in fretta (all'avvio sul telefono il compito più lungo è proprio la decodifica dei 10 MB del
# file). Gli stessi caratteri restano identici a schermo: nel JS diventano \uXXXX, nel CSS \XXXXXX, nell'HTML &#x...;
def solo_latin1(html):
    def js(t): return ''.join(c if ord(c) < 256 else ''.join(f'\\u{u:04x}' for u in ((0xD800 + ((ord(c) - 0x10000) >> 10), 0xDC00 + ((ord(c) - 0x10000) & 0x3FF)) if ord(c) > 0xFFFF else (ord(c),))) for c in t)
    def css(t): return ''.join(c if ord(c) < 256 else f'\\{ord(c):06x}' for c in t)
    def tx(t): return ''.join(c if ord(c) < 256 else f'&#x{ord(c):x};' for c in t)
    out, pos = [], 0
    for m in re.finditer(r'(<script\b[^>]*>)(.*?)(</script>)|(<style\b[^>]*>)(.*?)(</style>)', html, re.S):
        out.append(tx(html[pos:m.start()]))
        out.append(m.group(1) + js(m.group(2)) + m.group(3) if m.group(1) else m.group(4) + css(m.group(5)) + m.group(6))
        pos = m.end()
    out.append(tx(html[pos:]))
    return ''.join(out)
# carica (src/app/00-avvio.js): ogni blocco di codice mette a disposizione i nomi che il programma chiede per nome
# (carica('X'), Moduli.X, «avvio» nel registro degli strumenti): una riga Later.esporta({...}) in fondo al blocco.
# Un nome chiesto che non è definito da nessuna parte ferma la build.
TOP_DEF = re.compile(r'^(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)|^(?:const|class)\s+([A-Za-z_$][\w$]*)', re.M)
def nomi_definiti(code): return [a or b for a, b in TOP_DEF.findall(code)]
_CHIESTI = None
def nomi_chiesti():
    global _CHIESTI
    if _CHIESTI is None:
        testi = '\n'.join(f.read_text(encoding='utf-8') for f in sorted(S.rglob('*.js')) if 'vendor' not in f.parts)
        chiesti = set(re.findall(r"\bavvio: '(\w+)'", testi)) | set(re.findall(r'\bModuli\.(\w+)', testi))
        for args in re.findall(r'\bcarica(?:\.pronto|\.subito)?\(([^()]*)\)', testi): chiesti |= set(re.findall(r"'(\w+)'", args))
        _CHIESTI = chiesti - {'pdflib', 'jszip', 'tesseract', 'brandttf', 'pdfjs'}
    return _CHIESTI
_ESPORTATI = set()
def esporta(code):
    nomi = sorted(set(nomi_definiti(code)) & nomi_chiesti())
    _ESPORTATI.update(nomi)
    return code + ('\nLater.esporta({ ' + ', '.join(nomi) + ' });\n' if nomi else '')
def lib_blocco(nome, files):
    if not (S / files[-1]).exists(): return ''
    code = esporta("'use strict';\n" + '\n'.join(rd(f) for f in files if (S / f).exists()))
    return a_pezzi(f'<script type="text/x-officina-later" data-lib="{nome}" data-gz="1"', base64.b64encode(gzip.compress(code.encode("utf-8"), 9, mtime=0)).decode(), 'lib-' + nome)
# moduli di un solo strumento: Analisi di vendite e acquisti (con la mappa), Contratti, Rileva AI (con il modello statistico)
def vendite_lib():
    # le coordinate dei Comuni (geo-it.js) servono solo alle mappe di vendite e acquisti: stanno nel loro blocco
    return lib_blocco('vendite', ['geo-it.js', 'mappa.js', 'vendite.js']) + lib_blocco('contratti', ['contratti.js']) + lib_blocco('rilevaai', ['rilevaai.js', 'rilevaai-modello.js']) + lib_blocco('incassi', ['incassi.js']) + lib_blocco('autentica', ['autentica.js']) + lib_blocco('zipdivisa', ['zipcifra.js', 'zipdivisa.js', 'zipstrumento.js']) + lib_blocco('leggicontratto', ['leggicontratto.js']) + lib_blocco('passa', ['vendor/jsqr-1.4.0.txt', 'passa.js', 'rete.js', 'telefono.js']) + lib_blocco('segnala', ['segnala.js']) + lib_blocco('compiti', ['compiti.js'])   # jsQR (Apache 2.0): libreria esterna, fuori dai moduli del progetto
def mappa_lib():
    import json
    V = S / 'vendor' / 'mappa'
    if not (V / 'maplibre-gl.js').exists(): return ''
    # caratteri delle scritte: Noto Sans normale e medio (il corsivo diventa normale), lettere latine e punteggiatura;
    # un solo blocco binario compresso con l'indice dei pezzi (decompresso alla prima apertura della mappa)
    nomi = ['noto-sans-regular-0-255', 'noto-sans-regular-256-511', 'noto-sans-regular-8192-8447', 'noto-sans-medium-0-255', 'noto-sans-medium-256-511']
    bins = [(V / 'glifi' / f'{n}.pbf').read_bytes() for n in nomi]; idx, o = {}, 0
    for n, b in zip(nomi, bins): idx[n] = [o, len(b)]; o += len(b)
    stile = (V / 'stile.json').read_text(encoding='utf-8').replace('Noto Sans Italic', 'Noto Sans Regular')
    ris = {'css': (V / 'maplibre-gl.css').read_text(encoding='utf-8'), 'stile': json.loads(stile), 'glifi': {'idx': idx, 'gz': base64.b64encode(gzip.compress(b''.join(bins), 9, mtime=0)).decode()}}
    if (V / 'confini.json').exists(): ris['confini'] = json.loads((V / 'confini.json').read_text(encoding='utf-8'))   # province, 80 m (tools/mappa_dati.py confini)
    code = (V / 'maplibre-gl.js').read_text(encoding='utf-8') + '\n;' + (V / 'pmtiles.js').read_text(encoding='utf-8') + '\n;window.pmtiles=pmtiles;window.MAPPA_RISORSE=' + json.dumps(ris, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + ';\n'
    for bad in ('<!--', '</script'):
        if bad in code: sys.exit(f'ERRORE: la sequenza {bad!r} compare nella libreria della mappa')
    return a_pezzi('<script type="text/x-officina-later" data-lib="mappa" data-gz="1"', base64.b64encode(gzip.compress(code.encode("utf-8"), 9, mtime=0)).decode(), 'lib-mappa')
def build():
    css = '\n'.join(rd(f) for f in CSS_FILES)
    if DS_FILES:
        css = '@layer legacy{\n' + css + '\n}\n' + '\n'.join(rd(f) for f in DS_FILES)
    js = '\n'.join(rd(f) for f in APP_FILES)
    # i moduli dei servizi per professione (src/pro.js) stanno nei blocchi rimandati, subito prima dell'anteprima dei risultati
    if (S / 'pro.js').exists() and LATER_TO:
        L = js.split('\n'); i = next(k for k, l in enumerate(L) if l.startswith(LATER_TO)) - 1
        js = '\n'.join(L[:i] + [rd('pro.js')] + ([rd('office.js')] if (S / 'office.js').exists() else []) + ([rd('comuni-it.js')] if (S / 'comuni-it.js').exists() else []) + L[i:])
    later, chunks = '', []
    if LATER_FROM and LATER_FROM in js:
        L = js.split('\n'); a = next(i for i, l in enumerate(L) if l.startswith(LATER_FROM)) - 1; z = next(i for i, l in enumerate(L) if l.startswith(LATER_TO)) - 1
        # pezzi da ~48 KB, tagliati solo dove comincia un'istruzione di primo livello (riga senza rientro, dopo una riga che chiude)
        top = re.compile(r'^(const|let|function|async function|class|/\* )'); cur, size = [a], 0
        for i in range(a, z):
            size += len(L[i]) + 1
            if size > 48000 and i + 1 < z and top.match(L[i + 1]) and re.search(r'[;})]\s*$|\*/\s*$', L[i]): cur.append(i + 1); size = 0
        cur.append(z)
        chunks = [esporta('\n'.join(L[p:q])) for p, q in zip(cur, cur[1:])]
        # compressi (gzip + base64) come le librerie: l'HTML da leggere all'apertura è un terzo
        defs = lambda c: ' '.join(nomi_definiti(c))   # nomi di primo livello del blocco (per Later.need: si esegue fino a quel blocco)
        later = ''.join(f'<script type="text/x-officina-later" data-n="{k}" data-defs="{defs(c)}" data-gz="1">{base64.b64encode(gzip.compress(c.encode("utf-8"), 9, mtime=0)).decode()}</script>\n' for k, c in enumerate(chunks))
        js = '\n'.join(L[:a] + L[z:])
    js = esporta(js)
    for bad in ('<!--', '</script'):
        if bad in js or any(bad in c for c in chunks): sys.exit(f'ERRORE: la sequenza {bad!r} compare nel JS')
    # pdf.js (370 KB) non si esegue all'apertura: blocco compresso, eseguito alla prima richiesta di pdfjsLib (vedi PdfJs in app.js)
    vendor = rd('vendor.html')
    if LAZY_PDFJS:
        a = vendor.index('<script>/**\n * @licstart'); z = vendor.index('</script>', a) + len('</script>')
        code = vendor[a + len('<script>'):z - len('</script>')]
        later = f'<script type="text/x-officina-later" data-lib="pdfjs" data-gz="1">{base64.b64encode(gzip.compress(code.encode("utf-8"), 9, mtime=0)).decode()}</script>\n' + later
        vendor = vendor[:a] + vendor[z:]
    # librerie che la home non usa (pdf-lib, JSZip, Tesseract) e i caratteri del marchio per i PDF: blocchi rimandati come
    # pdf.js, eseguiti la prima volta che il programma ne nomina una (LibPigre in src/app/00-avvio.js)
    lazy_html = rd('lazy.html')
    def rimanda(testo, prova, nome):
        nonlocal later
        m = next((m for m in re.finditer(r'<script>(.*?)</script>\n?', testo, re.S) if prova(m.group(1))), None)
        if not m: sys.exit(f'ERRORE: libreria {nome} non trovata')
        later = f'<script type="text/x-officina-later" data-lib="{nome}" data-gz="1">{base64.b64encode(gzip.compress(m.group(1).encode("utf-8"), 9, mtime=0)).decode()}</script>\n' + later
        return testo[:m.start()] + testo[m.end():]
    vendor = rimanda(vendor, lambda c: 'PDFLib={}' in c[:400], 'pdflib')
    vendor = rimanda(vendor, lambda c: 'JSZip v3' in c[:200], 'jszip')
    vendor = rimanda(vendor, lambda c: 'tesseract.min.js' in c[:200], 'tesseract')
    lazy_html = rimanda(lazy_html, lambda c: c.lstrip().startswith('window.BRAND_TTF'), 'brandttf')
    head = rd('head.html')
    if DS_FILES: head = head.replace('<html lang="it">', '<html lang="it" data-ds="2">')
    html = '\n'.join([head, '<style>', css, '</style>', vendor, cloud_script(), '</head>', rd('body.html'), lazy_html + tsl_block() + mappa_lib() + vendite_lib() + data_block_pezzi('mappaitalia', MAPPA_INSIEME), later + '<script>', js, '</script>', rd('tail.html')])
    mancano = nomi_chiesti() - _ESPORTATI
    if mancano: sys.exit('ERRORE: carica chiede nomi che nessun blocco definisce: ' + ', '.join(sorted(mancano)))

    # il JS deve essere valido (core e blocchi rimandati): un errore di sintassi qui spegnerebbe tutto il programma
    import subprocess, tempfile
    for k, part in enumerate([js] + chunks):
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f: f.write(part)
        r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True); pathlib.Path(f.name).unlink()
        if r.returncode: sys.exit('ERRORE di sintassi nel JS' + (f' (blocco {k - 1})' if k else '') + ':\n' + r.stderr[:800])
    html = solo_latin1(html)
    (ROOT / 'dist').mkdir(exist_ok=True)
    (ROOT / 'dist' / 'file360.html').write_text(html, encoding='utf-8')
    return len(html.encode('utf-8'))
import os
def cloud_on():
    """il cloud è configurato (cloud.json o variabili d'ambiente)? solo allora i suoi indirizzi entrano nella CSP"""
    if (ROOT / 'cloud.json').exists(): return True
    return any(os.environ.get(v, '').strip() for keys in CLOUD_ENV.values() for v in keys.values())
def csp():
    """Content-Security-Policy del sito: il browser stesso impedisce di contattare qualsiasi indirizzo non elencato.
       Connessioni: la pagina stessa, il motore OCR e i modelli di lingua (cdn.jsdelivr.net, al primo uso) e, solo se il
       cloud è configurato, le API di Google Drive, Dropbox e OneDrive. Niente oggetti, niente form verso l'esterno,
       la pagina non si può incorniciare altrove."""
    cloud = cloud_on()
    g = ['https://accounts.google.com', 'https://apis.google.com', 'https://www.googleapis.com', 'https://content.googleapis.com', 'https://docs.google.com']
    d = ['https://www.dropbox.com', 'https://api.dropboxapi.com', 'https://content.dropboxapi.com']
    m = ['https://login.microsoftonline.com', 'https://graph.microsoft.com']
    js = ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'https://cdn.jsdelivr.net'] + (['https://accounts.google.com', 'https://apis.google.com'] if cloud else [])
    con = ["'self'", 'https://cdn.jsdelivr.net', 'blob:', 'data:'] + (g + d + m if cloud else [])
    fr = (['https://accounts.google.com', 'https://docs.google.com', 'https://content.googleapis.com', 'https://www.dropbox.com', 'https://login.microsoftonline.com'] if cloud else []) + ["'self'", 'blob:']
    parts = [("default-src", ["'self'"]), ("script-src", js), ("worker-src", ["'self'", 'blob:']), ("connect-src", con),
             ("img-src", ["'self'", 'data:', 'blob:'] + (['https://*.googleusercontent.com'] if cloud else [])), ("font-src", ["'self'", 'data:']),
             ("style-src", ["'self'", "'unsafe-inline'"]), ("media-src", ["'self'", 'blob:', 'data:']), ("frame-src", fr),
             ("object-src", ["'none'"]), ("base-uri", ["'none'"]), ("form-action", ["'none'"]), ("frame-ancestors", ["'none'"])]
    return '; '.join(k + ' ' + ' '.join(v) for k, v in parts) + '; upgrade-insecure-requests'
# service worker del sito: la pagina dalla memoria del dispositivo (aggiornata in sottofondo a ogni apertura con la rete),
# il motore OCR e i modelli di lingua conservati dopo il primo uso. Nessuna richiesta con dati dell'utente passa di qui.
SW = """// file360: la pagina, il codice e, dopo il primo uso, il motore OCR restano sul dispositivo (funziona anche senza rete).
// I file dell'utente non passano mai di qui: non vengono mai inviati né salvati.
// In due tempi: all'installazione solo ciò che apre la home (PRE); il resto (DOPO) quando la pagina lo chiede, cioè
// con la pagina ferma e la rete non a consumo, oppure subito se file360 è installato come app (deve funzionare senza rete).
const V = 'file360-__VER__', OCR = 'file360-ocr', PRE = __PRE__, DOPO = __DOPO__;
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(PRE)).then(() => self.skipWaiting())); });
let completo = null;
self.addEventListener('message', e => {
  if (!e.data || e.data.t !== 'completa') return;
  // uno alla volta e senza ripetere ciò che c'è già: non contende la rete con quello che la persona sta facendo
  e.waitUntil(completo ||= caches.open(V).then(c => DOPO.reduce((p, u) => p.then(() => c.match(u).then(hit => hit || c.add(u)).catch(() => { })), Promise.resolve())));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== OCR).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const fromCache = (name, r) => caches.open(name).then(c => c.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; })));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin || u.pathname === '/cloud.json') return;
  if (u.pathname.startsWith('/tess/')) { e.respondWith(fromCache(OCR, r)); return; }            // motore OCR e lingue
  if (u.pathname.startsWith('/assets/')) { e.respondWith(fromCache(V, r)); return; }           // codice con l'impronta nel nome
  if (r.mode === 'navigate') {                                                                  // le pagine: dalla rete, altrimenti dalla memoria
    e.respondWith(fetch(r).then(res => { if (res.ok) caches.open(V).then(c => c.put(u.pathname, res.clone())); return res; })
      .catch(() => caches.open(V).then(c => c.match(u.pathname).then(hit => hit || c.match('/')))));
  }
});
// Rete dello studio: la sveglia arriva vuota (nessun dato): se file360 è aperto controlla la posta, altrimenti un avviso
self.addEventListener('push', e => {
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    cs.forEach(c => c.postMessage({ t: 'rete-sveglia' }));
    if (cs.some(c => c.visibilityState === 'visible')) return;
    return self.registration.showNotification('file360 · Colleghi dello studio', { body: 'Un collega ti sta mandando dei file. Tocca per riceverli.', tag: 'file360-rete', renotify: true, requireInteraction: true, icon: '/icons/icon-192.png', data: { url: '/passa-file/#rete' } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    // un avviso di un messaggio porta alla sua conversazione (nella scheda di file360 già aperta, se c'è)
    const d = e.notification.data || {}, c = cs.find(x => x.focused) || cs[0];
    if (c) { c.postMessage({ t: 'rete-sveglia' }); if (d.g) c.postMessage({ t: 'rete-apri', g: d.g }); return c.focus(); }
    return self.clients.openWindow(d.url || '/');
  }));
});
"""
def site_csp(hashes):
    """CSP del sito: script solo dal sito stesso o elencati per impronta (niente 'unsafe-inline'), connessioni solo verso
    il sito stesso (e, se il cloud è configurato, le sue API). Lo stile scritto nella pagina resta ammesso (non esegue codice)."""
    cloud = cloud_on()
    g = ['https://accounts.google.com', 'https://apis.google.com', 'https://www.googleapis.com', 'https://content.googleapis.com', 'https://docs.google.com']
    d = ['https://www.dropbox.com', 'https://api.dropboxapi.com', 'https://content.dropboxapi.com']
    m = ['https://login.microsoftonline.com', 'https://graph.microsoft.com']
    js = ["'self'", "'wasm-unsafe-eval'"] + [f"'sha256-{h}'" for h in sorted(set(hashes))] + (['https://accounts.google.com', 'https://apis.google.com'] if cloud else [])
    # rete dello studio senza database: i due servizi pubblici di appuntamento (solo messaggi cifrati, mai file)
    ponti = ['wss://broker.hivemq.com:8884', 'wss://broker.emqx.io:8084', 'wss://public.cloud.shiftr.io']
    con = ["'self'", 'blob:', 'data:'] + ponti + (g + d + m if cloud else [])
    fr = (['https://accounts.google.com', 'https://docs.google.com', 'https://content.googleapis.com', 'https://www.dropbox.com', 'https://login.microsoftonline.com'] if cloud else []) + ["'self'", 'blob:']
    parts = [("default-src", ["'self'"]), ("script-src", js), ("worker-src", ["'self'", 'blob:']), ("connect-src", con),
             ("img-src", ["'self'", 'data:', 'blob:'] + (['https://*.googleusercontent.com'] if cloud else [])), ("font-src", ["'self'", 'data:']),
             ("style-src", ["'self'", "'unsafe-inline'"]), ("media-src", ["'self'", 'blob:', 'data:']), ("manifest-src", ["'self'"]), ("frame-src", fr),
             ("object-src", ["'none'"]), ("base-uri", ["'none'"]), ("form-action", ["'none'"]), ("frame-ancestors", ["'none'"])]
    return '; '.join(k + ' ' + ' '.join(v) for k, v in parts) + '; upgrade-insecure-requests'
def site_url():
    import os, json
    u = os.environ.get('FILE360_SITE_URL', '').strip()
    if not u and (ROOT / 'site.json').exists(): u = json.loads((ROOT / 'site.json').read_text(encoding='utf-8')).get('url', '').strip()
    return u.rstrip('/')
def mappa_sito(out):
    """dati della mappa stradale accanto alle pagine: gli indirizzi per provincia (dati/mappa/civici, nel repository) e,
    se ci sono, strade ed edifici per provincia (dati/mappa/province/PR.pmtiles, 1,8 GB, fuori dal repository: si
    preparano con tools/mappa_dati.py), ogni provincia in pezzi da 4 MB. Il browser scarica solo le province dove ci
    sono clienti e, di quelle, solo i byte delle zone guardate. Restituisce la configurazione per la pagina."""
    import shutil
    sys.path.insert(0, str(ROOT / 'tools')); import mappa_dati
    cfg, civ = {}, ROOT / 'dati' / 'mappa' / 'civici'
    if civ.is_dir() and any(civ.glob('*.json.gz')):
        shutil.copytree(civ, out / 'mappa' / 'civici'); cfg['civici'] = '/mappa/civici/'
    prov = pathlib.Path(os.environ.get('FILE360_MAPPA_PROVINCE', '').strip() or ROOT / 'dati' / 'mappa' / 'province')
    pezzo = int(float(os.environ.get('FILE360_MAPPA_PEZZO_MB', '4')) * 1048576)
    files = sorted(prov.glob('*.pmtiles')) if prov.is_dir() else []
    if files:
        cfg['base'] = '/mappa/province/'; cfg['province'] = {}
        import contextlib, io
        for f in files:
            with contextlib.redirect_stdout(io.StringIO()): m = mappa_dati.tessere(str(f), out / 'mappa' / 'province' / f.stem, pezzo)
            cfg['province'][f.stem.upper()] = {'n': m['n'], 'pezzo': m['pezzo']}
    elif (ROOT / 'sito' / 'mappa' / 'province').is_dir() and (ROOT / 'sito' / 'index.html').exists():
        # senza i 1,8 GB di partenza si riusano le province già tagliate del sito pubblicato (stessi pezzi, stessa
        # configurazione): così una modifica all'app non toglie strade ed edifici dalla mappa
        import json, re
        m = re.search(r'window\.OFFICINA_MAPPA=(\{.*?\});', (ROOT / 'sito' / 'index.html').read_text(encoding='utf-8'))
        old = json.loads(m.group(1)) if m else {}
        if old.get('province'):
            def link(a, b):
                try: __import__('os').link(a, b)
                except OSError: shutil.copy2(a, b)
            for pr in old['province']:
                shutil.copytree(ROOT / 'sito' / 'mappa' / 'province' / pr, out / 'mappa' / 'province' / pr, copy_function=link)
            cfg['base'] = old.get('base', '/mappa/province/'); cfg['province'] = old['province']
    return cfg
def netlify():
    """dist/netlify/: la cartella da pubblicare su Netlify (trascinarla in «Deploys»): pagine, codice, motore OCR,
    intestazioni HTTP, app installabile. Si ricava dal file unico (tools/site.py)."""
    import shutil, json, hashlib
    sys.path.insert(0, str(ROOT / 'tools')); import sitegen as Site
    out = ROOT / 'dist' / 'netlify'
    if out.exists(): shutil.rmtree(out)   # (niente file rimasti da build precedenti)
    out.mkdir(parents=True, exist_ok=True)
    url = site_url()
    mappa = mappa_sito(out)
    r = Site.make_site(ROOT, (ROOT / 'dist' / 'file360.html').read_text(encoding='utf-8'), out, site_csp, url, mappa)
    (out / 'icons').mkdir(exist_ok=True)
    for f in (S / 'icons').glob('*.png'): shutil.copyfile(f, out / 'icons' / f.name)
    sys.path.insert(0, str(ROOT / 'tools')); import icone_tipo
    for lab, *_ in TIPI_FILE: (out / 'icons' / f'tipo-{lab.lower()}.png').write_bytes(icone_tipo.png(ROOT, lab, 256))
    manifest = {'name': 'file360 — strumenti PDF nel tuo browser', 'short_name': 'file360', 'lang': 'it', 'start_url': '/', 'scope': '/', 'display': 'standalone', 'id': '/',
                'background_color': '#ffffff', 'theme_color': '#5B2EFF', 'description': 'Strumenti PDF che lavorano nel tuo browser: nessun file viene caricato su un server.',
                'icons': [{'src': '/icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'}, {'src': '/icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
                          {'src': '/icons/maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}],
                # «Apri con file360»: ogni file si apre nel visore (?apri), in una finestra sua (il lavoro aperto in un'altra non si perde)
                'file_handlers': FILE_HANDLERS, 'launch_handler': {'client_mode': 'navigate-new'}}
    # così la pagina nel browser sa se l'app è già installata su questo dispositivo (navigator.getInstalledRelatedApps)
    manifest['related_applications'] = [{'platform': 'webapp', 'url': (url or '') + '/manifest.webmanifest'}]
    (out / 'manifest.webmanifest').write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding='utf-8')
    if (ROOT / 'cloud.json').exists(): shutil.copyfile(ROOT / 'cloud.json', out / 'cloud.json')
    else: (out / 'cloud.json').write_text('{}', encoding='utf-8')   # nessun cloud: risposta vuota (niente errore 404 nella console)
    pg = Site.pages(out, r['html'], url)
    cfg = json.loads((ROOT / 'site.json').read_text(encoding='utf-8')) if (ROOT / 'site.json').exists() else {}
    if url: cfg['url'] = url
    info = Site.info_pages(out, r['html'], cfg, cloud_on(), hashlib.sha256((out / 'index.html').read_bytes()).hexdigest()[:8])
    if url:   # sitemap: anche le pagine informative
        sm = out / 'sitemap.xml'; t = sm.read_text(encoding='utf-8')
        sm.write_text(t.replace('</urlset>', ''.join(f'  <url><loc>{url}/{p}</loc></url>\n' for p in info) + '</urlset>'), encoding='utf-8')
    (out / '_redirects').write_text('/contatti /informazioni/#contatti 301\n/contatti/ /informazioni/#contatti 301\n', encoding='utf-8')
    if not cfg.get('contatto'): print('  nota: nessun indirizzo per le segnalazioni (site.json → "contatto")')
    # service worker: si tengono subito pagine principali e codice; dati pesanti e motore OCR al primo uso
    zipc = cartella_zip(out)
    # le pagine scritte a parte (Informazioni, finestra ZIP…) chiedono subito i caratteri come la home
    pre_font = ''.join(re.findall(r'<link rel="preload" href="/assets/font-[^>]*>', r['html']))
    for f in out.rglob('index.html'):
        t = f.read_text(encoding='utf-8')
        if pre_font and 'rel="preload" href="/assets/font-' not in t and '<link rel="stylesheet" href="/assets/style.' in t:
            f.write_text(t.replace('<link rel="stylesheet" href="/assets/style.', pre_font + '<link rel="stylesheet" href="/assets/style.', 1), encoding='utf-8')
    tutto = zipc + ['/', '/informazioni/', '/privacy/', '/termini/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'] + ['/assets/' + n for n in sorted(r['assets']) if not n.startswith('lazy-') or n.startswith('lazy-pdfworker')]
    # subito: ciò che serve per aprire la home (pagina, codice principale, stile, caratteri, icone); il resto in un secondo tempo
    pre = [u for u in tutto if not u.startswith('/assets/') and u in ('/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png') or re.match(r'/assets/(app-\d+|style|font-)', u)]
    dopo = [u for u in tutto if u not in pre]
    ver = hashlib.sha256(''.join(sorted(r['assets']) + zipc).encode() + (out / 'index.html').read_bytes()).hexdigest()[:12]
    (out / 'sw.js').write_text(SW.replace('__VER__', ver).replace('__PRE__', json.dumps(pre)).replace('__DOPO__', json.dumps(dopo)), encoding='utf-8')
    # same-origin-allow-popups: la finestra di accesso di Google (e Dropbox, OneDrive) deve poter rispondere alla pagina
    (out / '_headers').write_text('/*\n  Cross-Origin-Opener-Policy: same-origin-allow-popups\n  Referrer-Policy: strict-origin-when-cross-origin\n'
                                  '  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n'
                                  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()\n'
                                  f'  Content-Security-Policy: {r["csp"]}\n'
                                  '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/tess/*\n  Cache-Control: public, max-age=2592000\n'
                                  '/mappa/*\n  Cache-Control: public, max-age=2592000\n/sw.js\n  Cache-Control: no-cache\n/cloud.json\n  Cache-Control: no-cache\n  Content-Type: application/json; charset=utf-8\n', encoding='utf-8')
    print('  mappa stradale: ' + ('indirizzi per provincia' if mappa.get('civici') else 'senza indirizzi') + (f", strade ed edifici di {len(mappa['province'])} province in {sum(p['n'] for p in mappa['province'].values())} pezzi" if mappa.get('province') else ', solo l’Italia d’insieme (manca dati/mappa/province)'))
    print(f"  sito: {pg.get('pages', 0)} pagine, {len(r['assets'])} file di codice e dati, {r['hashes']} script con impronta" + ('' if url else ' (indirizzo del sito non indicato: niente sitemap, indirizzi relativi)'))
    return out
if __name__ == '__main__':
    n = build(); print(f'dist/file360.html  {n/1e6:.2f} MB')
    if '--netlify' in sys.argv: print('pronta per Netlify:', netlify())

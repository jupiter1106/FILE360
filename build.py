#!/usr/bin/env python3
"""Ricostruisce dist/file360.html dalle parti in src/.
   CSS_FILES sono concatenati nell'ordine indicato; il codice sono i moduli ES di src/ (src/main.js), uniti da tools/build/bundle.js."""
import pathlib, sys, re, gzip, base64, subprocess, zlib
ROOT = pathlib.Path(__file__).resolve().parent
S = ROOT / 'src'
CSS_FILES = ['caratteri.css', 'style.css']        # i caratteri e il CSS storico: entrano nel livello «legacy»
DS_FILES = ['ds-hue.css', 'ds.css', 'stile/spazio-lavoro.css']   # il design system (con lo spazio di lavoro): livello «ds», dopo «legacy», quindi vince sempre sullo storico
# Strati CSS (fase 3.1): l'ordine delle precedenze è scritto in testa al foglio, non conquistato con !important o con
# selettori più lunghi. Ogni foglio dice il suo livello: lo stile dei moduli (src/stile/moduli), quello dei moduli che lo
# portano con sé (src/stile/*.css), la mappa, la cartella ZIP e le pagine informative stanno in «ds» (prima stavano fuori
# dai livelli accanto al design system: stessa cascata) o in «legacy».
STRATI = '@layer legacy, ds;'
LAZY_PDFJS = True
# librerie esterne: dipendenze npm (package.json, versioni esatte in package-lock.json), lette da node_modules a ogni build.
# Per aggiornarne una: npm install nome@versione, poi la batteria. Nessuna copia delle librerie nel repository.
NM = ROOT / 'node_modules'
LIBRERIE = {
    'pdflib': 'pdf-lib/dist/pdf-lib.min.js',                    # scrivere i PDF
    'pdfjs': 'pdfjs-dist/legacy/build/pdf.min.js',              # leggere e disegnare i PDF (build «legacy»: anche Safari meno recenti)
    'pdfworker': 'pdfjs-dist/legacy/build/pdf.worker.min.js',   # il suo motore, in un worker
    'jszip': 'jszip/dist/jszip.min.js',                         # ZIP, Word, Excel, PowerPoint
    'tesseract': 'tesseract.js/dist/tesseract.min.js',          # OCR (motore e lingue: tools/sitegen.py e test/lib.js)
    'pako': 'pako/dist/pako_inflate.min.js',                    # decompressione dove manca DecompressionStream
    'heic': 'heic2any/dist/heic2any.min.js',                    # foto HEIC dell'iPhone
    'forge': 'node-forge/dist/forge.min.js',                    # verifica delle firme digitali
    'utif': 'utif/UTIF.js',                                     # immagini TIFF
    'fontkit': '@pdf-lib/fontkit/dist/fontkit.umd.min.js',      # caratteri incorporati nei PDF
}
# correzioni alle librerie: ognuna deve trovare il suo punto una volta sola, altrimenti la build si ferma (una versione nuova
# della libreria va riguardata a mano)
CORREZIONI = {
    # in una scheda nascosta requestAnimationFrame non scatta: senza questa condizione il disegno delle pagine si fermava
    # finché la scheda non tornava visibile (lavori lunghi lasciati andare in un'altra scheda)
    'pdfjs': [('this._useRequestAnimationFrame?window.requestAnimationFrame', 'this._useRequestAnimationFrame&&!document.hidden?window.requestAnimationFrame')],
    # le foto JPEG le decodifica il browser, dieci volte più in fretta e fuori dal motore (src/lavoratori/jpeg-nativo.js)
    'pdfworker': [('=await e.createImageData(!1,this.options.isOffscreenCanvasSupported)',
                   '=this.options.isOffscreenCanvasSupported&&await self.f360Jpeg?.(e)||await e.createImageData(!1,this.options.isOffscreenCanvasSupported)')],
    # libheif costruisce le sue funzioni da testo (new Function), e la Content-Security-Policy del sito non lo permette: le foto HEIC
    # si aprivano solo dove il browser le sa leggere da sé (Safari). Le stesse quattro funzioni, scritte come funzioni normali
    'heic': [('{return A=YA(A),new Function("body"', '{return function(){return e.apply(this,arguments)};A=YA(A),new Function("body"'),
             ('{return A=YA(A=A||"function_"+new Date),new Function("body"', '{return function(){return e.apply(this,arguments)};A=YA(A=A||"function_"+new Date),new Function("body"'),
             ('A=function(A){for(var e=[],r=1;r<f.length;++r)', 'A=function(A){return function(){return A.apply(null,[n].concat([].slice.call(arguments)))};for(var e=[],r=1;r<f.length;++r)'),
             ('c="void"!==e[0].name,l="",u="";',
              'c="void"!==e[0].name,l="",u="";return function(){arguments.length!==n-2&&HA("function "+A+" called with "+arguments.length+" arguments, expected "+(n-2));'
              'var D=o?[]:null,w=[f],q=[],z,x,v;t&&w.push(z=e[1].toWireType(D,this));for(x=0;x<n-2;++x)w.push(q[x]=e[x+2].toWireType(D,arguments[x]));v=i.apply(null,w);'
              'if(o)CA(D);else for(x=t?1:2;x<n;++x)null!==e[x].destructorFunction&&e[x].destructorFunction(1===x?z:q[x-2]);if(c)return e[0].fromWireType(v)};')],
}
# codice nostro aggiunto in coda a una libreria
AGGIUNTE = {'pdfworker': 'lavoratori/jpeg-nativo.js'}
def libreria(nome):
    f = NM / LIBRERIE[nome]
    if not f.exists(): sys.exit(f'ERRORE: manca {f.relative_to(ROOT)}: esegui npm ci')
    code = f.read_text(encoding='utf-8')
    for prima, dopo in CORREZIONI.get(nome, []):
        if code.count(prima) != 1: sys.exit(f'ERRORE: la correzione a {nome} non trova il suo punto ({prima[:60]}…): riguardala per la versione installata')
        code = code.replace(prima, dopo)
    if nome in AGGIUNTE:
        code += '\n' + subprocess.run([str(NM / '.bin' / 'esbuild'), str(ROOT / 'src' / AGGIUNTE[nome]), '--minify', '--charset=utf8'], capture_output=True, text=True, encoding='utf-8', check=True).stdout
    for bad in ('<!--', '</script'):
        if bad in code: sys.exit(f'ERRORE: la sequenza {bad!r} compare nella libreria {nome}')
    return code.strip()
def libreria_gz(nome, code):
    """libreria compressa dentro la pagina (gzip + base64), eseguita la prima volta che serve (need in src/app/librerie.js)"""
    b = code.encode('utf-8')
    return f'<script type="text/x-officina-gz" id="lazy-{nome}" data-size="{len(b)}">' + base64.b64encode(gzip.compress(b, 9, mtime=0)).decode() + '</script>'
def parole_comuni():
    """le parole comuni del lessico (costo sotto 700), per riunire quelle spezzate a fine riga nel Word senza scaricare tutto il lessico
    (src/app/docx-out/parole.js). In ordine; di ognuna si scrive quante lettere ha in comune con la precedente (A = 0, B = 1, …) e il resto"""
    b64 = re.search(r'freq:\s*"([^"]+)"', rd('dati/lessico-it.js')).group(1)
    viste, comuni = set(), []
    for riga in zlib.decompress(base64.b64decode(b64), 47).decode('utf-8').split('\n'):
        costo, _, resto = riga.partition(' ')
        for w in resto.split(' '):
            if not w or w in viste: continue
            viste.add(w)
            if float(costo) < 700: comuni.append(w)
    comuni.sort(); prec, fuori = '', []
    for w in comuni:
        if not w.isalpha() or w != w.lower(): sys.exit(f'ERRORE: parola non prevista nel lessico: {w!r}')
        k = 0
        while k < 25 and k < len(w) and k < len(prec) and w[k] == prec[k]: k += 1
        fuori.append(chr(65 + k) + w[k:]); prec = w
    return 'window.PAROLE_IT="' + ''.join(fuori) + '";'
def librerie_html():
    """le librerie nella testa della pagina (poi build() rimanda quelle che la home non usa) e quelle compresse nel corpo"""
    testa = '\n'.join(f'<script>{libreria(n)}</script>' for n in ('pdflib', 'pdfjs', 'jszip', 'tesseract', 'pako'))
    corpo = '\n'.join([libreria_gz(n, libreria(n)) for n in ('heic', 'forge', 'utif', 'fontkit')]
                      + [libreria_gz('lexicon', rd('dati/lessico-it.js')), libreria_gz('parole', parole_comuni()), libreria_gz('pdfworker', libreria('pdfworker')),
                         '<script>' + rd('dati/caratteri-marchio.js') + '</script>'])
    return testa, corpo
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
# più file scelti insieme: ogni documento in una finestra sua (launch_type multiple-clients); immagini, audio e video
# restano insieme in una finestra (la galleria, come un visore di foto), gli ZIP con il loro file-segnale nella finestra ZIP
INSIEME = {'IMG', 'AUDIO', 'VIDEO', 'ZIP'}
FILE_HANDLERS = [{'action': act, 'accept': acc, 'launch_type': 'single-client' if lab in INSIEME else 'multiple-clients',
                  'icons': [{'src': f'/icons/tipo-{lab.lower()}.png', 'sizes': '256x256', 'type': 'image/png'}]}
                 for lab, act, acc in TIPI_FILE]
TEMA_JS = ("(function(){try{var v=localStorage.getItem('file360-theme');var d=v==='dark'||(v!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);"
           "document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})();\n")
def cartella_zip(out):
    """/cartella/: la finestra per gli archivi ZIP aperti dal computer. Una pagina leggera (non tutto file360): il motore ZIP,
    le icone, lo stile del sito e il suo codice. Restituisce gli indirizzi da tenere nel service worker."""
    import hashlib, re
    a = out / 'assets'
    style = next(x.name for x in a.glob('style.*.css'))
    # cartella.js importa le icone e il motore ZIP: esbuild ne fa un solo file (minificato come il resto del sito)
    js = subprocess.run([str(ROOT / 'node_modules/.bin/esbuild'), str(ROOT / 'src' / 'cartella' / 'cartella.js'), '--bundle', '--format=iife',
                         '--minify', '--charset=utf8', '--log-level=warning'], check=True, capture_output=True, text=True).stdout
    assert '<!--' not in js and '</script' not in js.lower()
    def metti(nome, testo, est):
        b = testo.encode('utf-8'); f = f'{nome}.{hashlib.sha256(b).hexdigest()[:10]}.{est}'; (a / f).write_bytes(b); return '/assets/' + f
    tema, css, jsu = metti('cartella-tema', TEMA_JS, 'js'), metti('cartella', '@layer ds{\n' + rd('cartella/cartella.css') + '\n}\n', 'css'), metti('cartella', js, 'js')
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
def rd(n): return (S / n).read_text(encoding='utf-8')
def caratteri(css):
    """i caratteri citati come file (src/caratteri.css, fonts/) scritti nello stile: la pagina unica non ha altri file accanto"""
    return re.sub(r'url\(\.\./(fonts/[^)]+\.woff2)\)', lambda m: 'url(data:font/woff2;base64,' + base64.b64encode((ROOT / m[1]).read_bytes()).decode() + ')', css)
# chiavi dei servizi cloud dalle variabili d'ambiente (es. su Vercel: Settings › Environment Variables).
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
def mappa_lib():
    import json
    V = S / 'vendor' / 'mappa'
    if not (NM / 'maplibre-gl' / 'dist' / 'maplibre-gl.js').exists(): sys.exit('ERRORE: manca maplibre-gl in node_modules: esegui npm ci')
    # caratteri delle scritte: Noto Sans normale e medio (il corsivo diventa normale), lettere latine e punteggiatura;
    # un solo blocco binario compresso con l'indice dei pezzi (decompresso alla prima apertura della mappa)
    nomi = ['noto-sans-regular-0-255', 'noto-sans-regular-256-511', 'noto-sans-regular-8192-8447', 'noto-sans-medium-0-255', 'noto-sans-medium-256-511']
    bins = [(V / 'glifi' / f'{n}.pbf').read_bytes() for n in nomi]; idx, o = {}, 0
    for n, b in zip(nomi, bins): idx[n] = [o, len(b)]; o += len(b)
    stile = (V / 'stile.json').read_text(encoding='utf-8').replace('Noto Sans Italic', 'Noto Sans Regular')
    ris = {'css': '@layer ds{\n' + (NM / 'maplibre-gl' / 'dist' / 'maplibre-gl.css').read_text(encoding='utf-8') + '\n}',   # nel livello «ds», come il design system (fase 3.1)
           'stile': json.loads(stile), 'glifi': {'idx': idx, 'gz': base64.b64encode(gzip.compress(b''.join(bins), 9, mtime=0)).decode()}}
    if (V / 'confini.json').exists(): ris['confini'] = json.loads((V / 'confini.json').read_text(encoding='utf-8'))   # province, 80 m (tools/mappa_dati.py confini)
    code = (NM / 'maplibre-gl' / 'dist' / 'maplibre-gl.js').read_text(encoding='utf-8') + '\n;' + (NM / 'pmtiles' / 'dist' / 'pmtiles.js').read_text(encoding='utf-8') + '\n;window.pmtiles=pmtiles;window.MAPPA_RISORSE=' + json.dumps(ris, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + ';\n'
    for bad in ('<!--', '</script'):
        if bad in code: sys.exit(f'ERRORE: la sequenza {bad!r} compare nella libreria della mappa')
    return a_pezzi('<script type="text/x-officina-later" data-lib="mappa" data-gz="1"', base64.b64encode(gzip.compress(code.encode("utf-8"), 9, mtime=0)).decode(), 'lib-mappa')
def build():
    css = '\n'.join(caratteri(rd(f)) for f in CSS_FILES)
    if DS_FILES:
        css = STRATI + '\n@layer legacy{\n' + css + '\n}\n@layer ds{\n' + '\n'.join(rd(f) for f in DS_FILES) + '\n}\n'
    # il codice: i moduli ES di src/ uniti da esbuild (tools/build/bundle.js). Nel file unico il nucleo è scritto nella pagina
    # e i moduli rimandati sono blocchi compressi (gzip + base64), decompressi ed eseguiti la prima volta che servono
    import subprocess, json
    r = subprocess.run(['node', str(ROOT / 'tools' / 'build' / 'bundle.js')], capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr.strip() or 'ERRORE: tools/build/bundle.js non riuscito')
    print(r.stdout.rstrip())
    M = ROOT / 'dist' / 'moduli' / 'unico'
    js = (M / 'nucleo.js').read_text(encoding='utf-8')
    moduli = ''.join(a_pezzi(f'<script type="text/x-file360-mod" data-mod="{b["nome"]}" data-gz="1"', b['gz'], 'mod-' + b['nome'].replace('.', '-'))
                     for b in json.loads((M / 'blocchi.json').read_text(encoding='utf-8')))
    later = ''
    # pdf.js (370 KB) non si esegue all'apertura: blocco compresso, eseguito alla prima richiesta di pdfjsLib (vedi PdfJs in app.js)
    vendor, lazy_html = librerie_html()
    if LAZY_PDFJS:
        a = vendor.index('<script>/**\n * @licstart'); z = vendor.index('</script>', a) + len('</script>')
        code = vendor[a + len('<script>'):z - len('</script>')]
        later = f'<script type="text/x-officina-later" data-lib="pdfjs" data-gz="1">{base64.b64encode(gzip.compress(code.encode("utf-8"), 9, mtime=0)).decode()}</script>\n' + later
        vendor = vendor[:a] + vendor[z:]
    # librerie che la home non usa (pdf-lib, JSZip, Tesseract) e i caratteri del marchio per i PDF: blocchi rimandati come
    # pdf.js, eseguiti la prima volta che il programma ne nomina una (src/app/librerie.js)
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
    html = '\n'.join([head, '<style>', css, '</style>', vendor, cloud_script(), '</head>', rd('body.html'), lazy_html + tsl_block() + mappa_lib() + data_block_pezzi('mappaitalia', MAPPA_INSIEME), later + moduli + '<script id="file360-nucleo">', js, '</script>', rd('tail.html')])

    # il nucleo deve essere valido: un errore di sintassi qui spegnerebbe tutto il programma
    import tempfile
    for k, part in enumerate([js]):
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f: f.write(part)
        r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True); pathlib.Path(f.name).unlink()
        if r.returncode: sys.exit('ERRORE di sintassi nel JS:\n' + r.stderr[:800])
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
    return self.registration.showNotification('file360 · Colleghi dello studio', { body: 'Un collega ti ha mandato un messaggio, un file o un compito. Tocca per riceverlo.', tag: 'file360-rete', renotify: true, requireInteraction: true, icon: '/icons/icon-192.png', data: { url: '/passa-file/#rete' } });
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
    """dati della mappa stradale accanto alle pagine: indirizzi per provincia e strade ed edifici per provincia, ogni
    provincia in pezzi da 4 MB. Il browser scarica solo le province dove ci sono clienti e, di quelle, solo i byte delle
    zone guardate. I file (1,8 GB) non stanno in git ma in una release di GitHub (fase 4.3): dati/mappa/mappa.json li
    elenca con le impronte e dà la configurazione della pagina, quindi la pagina è la stessa con o senza i file sul
    disco. Vercel li scarica a ogni pubblicazione (tools/mappa.mjs scarica dist/sito/mappa); in locale si scaricano una volta
    in dati/mappa con `node tools/mappa.mjs scarica` e la build li copia nel sito. Chi rifà le tessere dai file di
    partenza (dati/mappa/province/PR.pmtiles, tools/mappa_dati.py) le ottiene tagliate qui e le pubblica con
    `node tools/mappa.mjs elenco` e `carica`. Restituisce la configurazione per la pagina."""
    import shutil, json
    elenco = json.loads((ROOT / 'dati' / 'mappa' / 'mappa.json').read_text(encoding='utf-8'))
    cfg = {'civici': '/mappa/civici/', 'base': '/mappa/province/', 'province': elenco['province']}
    prov = pathlib.Path(os.environ.get('FILE360_MAPPA_PROVINCE', '').strip() or ROOT / 'dati' / 'mappa' / 'province')
    pezzo = int(float(os.environ.get('FILE360_MAPPA_PEZZO_MB', '4')) * 1048576)
    files = sorted(prov.glob('*.pmtiles')) if prov.is_dir() else []
    if files:
        # tessere rifatte dai file di partenza: se non sono quelle della release vanno pubblicate, o il sito
        # pubblicato avrebbe una configurazione diversa dai pezzi che Vercel scarica
        sys.path.insert(0, str(ROOT / 'tools')); import mappa_dati, contextlib, io
        nuove = {}
        for f in files:
            with contextlib.redirect_stdout(io.StringIO()): m = mappa_dati.tessere(str(f), out / 'mappa' / 'province' / f.stem, pezzo)
            nuove[f.stem.upper()] = {'n': m['n'], 'pezzo': m['pezzo']}
        if nuove != elenco['province']:
            print('  ATTENZIONE: tessere della mappa diverse da dati/mappa/mappa.json: pubblicale con '
                  '`node tools/mappa.mjs elenco NUOVA-RELEASE` e `node tools/mappa.mjs carica` prima di pubblicare il sito')
            cfg['province'] = nuove
    # i file già scaricati (o rimasti in sito/mappa da una pubblicazione precedente): collegati, non copiati
    def link(a, b):
        b.parent.mkdir(parents=True, exist_ok=True)
        try: os.link(a, b)
        except OSError: shutil.copy2(a, b)
    presenti = 0
    for rel, f in elenco['file'].items():
        dst = out / 'mappa' / rel
        if dst.exists(): presenti += 1; continue
        for base in (ROOT / 'dati' / 'mappa', ROOT / 'sito' / 'mappa'):
            src = base / rel
            if src.is_file() and src.stat().st_size == f['byte']:
                link(src, dst); presenti += 1; break
    cfg['_presenti'] = (presenti, len(elenco['file']))
    return cfg
def sito():
    """dist/sito/: la cartella da pubblicare (Vercel la compila da sé con tools/vercel-build.sh e la pubblica): pagine, codice, motore OCR,
    intestazioni HTTP, app installabile. Si ricava dal file unico (tools/site.py)."""
    import shutil, json, hashlib
    sys.path.insert(0, str(ROOT / 'tools')); import sitegen as Site
    out = ROOT / 'dist' / 'sito'
    if out.exists(): shutil.rmtree(out)   # (niente file rimasti da build precedenti)
    out.mkdir(parents=True, exist_ok=True)
    url = site_url()
    mappa = mappa_sito(out); presenti, attesi = mappa.pop('_presenti')
    r = Site.make_site(ROOT, (ROOT / 'dist' / 'file360.html').read_text(encoding='utf-8'), out, site_csp, url, mappa)
    (out / 'icons').mkdir(exist_ok=True)
    for f in (S / 'icons').glob('*.png'): shutil.copyfile(f, out / 'icons' / f.name)
    sys.path.insert(0, str(ROOT / 'tools')); import icone_tipo
    for lab, *_ in TIPI_FILE: (out / 'icons' / f'tipo-{lab.lower()}.png').write_bytes(icone_tipo.png(ROOT, lab, 256))
    manifest = {'name': 'file360 — strumenti PDF nel tuo browser', 'short_name': 'file360', 'lang': 'it', 'start_url': '/', 'scope': '/', 'display': 'standalone', 'id': '/',
                'background_color': '#ffffff', 'theme_color': '#5B2EFF', 'description': 'Strumenti PDF che lavorano nel tuo browser: nessun file viene caricato su un server.',
                'icons': [{'src': '/icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'}, {'src': '/icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'},
                          {'src': '/icons/maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}],
                # «Apri con file360»: ogni file si apre nel visore (?apri), in una finestra sua (il lavoro aperto in un'altra non si
                # perde); le finestre si conoscono fra loro e si passa dall'una all'altra con «Finestre» (src/app/finestre.js)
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
    pre = [u for u in tutto if not u.startswith('/assets/') and u in ('/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png') or re.match(r'/assets/(app-\d+|style|font-)', u) or u in r['subito']]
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
    print(f"  mappa stradale: indirizzi e strade ed edifici di {len(mappa['province'])} province, " + (f'tutti i {attesi} file nel sito' if presenti == attesi else
          f'{presenti} file su {attesi} nel sito (gli altri li scarica Vercel; in locale: node tools/mappa.mjs scarica)'))
    print(f"  sito: {pg.get('pages', 0)} pagine, {len(r['assets'])} file di codice e dati, {r['hashes']} script con impronta" + ('' if url else ' (indirizzo del sito non indicato: niente sitemap, indirizzi relativi)'))
    return out
if __name__ == '__main__':
    n = build(); print(f'dist/file360.html  {n/1e6:.2f} MB')
    if '--sito' in sys.argv: print('sito pronto:', sito())

#!/usr/bin/env python3
"""Fase 3.3: lo stile che serve a un solo modulo rimandato va con quel modulo (src/stile/moduli/<modulo>.css), non nella
pagina: la home non lo scarica né lo legge.

Una regola va con il modulo M se nomina (fuori da :not/:is/:where/:has) una classe o un id che compare SOLO nei file di M
(il modulo e la sua cartella): nessun altro codice crea elementi con quel nome, quindi la regola non trova nulla finché M
non si è eseguito, e M aggiunge il suo stile appena si esegue (prima di disegnare qualunque cosa). Non vanno con un modulo:
- i nomi che compaiono nelle pagine prerenderizzate del sito (dist/sito: si vedono prima del codice), nel nucleo, nei
  file HTML o nei dati;
- le regole per cui spostarsi in fondo al foglio cambierebbe la cascata: un'altra regola dello stesso livello, con la
  stessa specificità e una proprietà che si sovrappone, che potrebbe trovare lo stesso elemento (ultimo composto con una
  classe usata sulla stessa riga di codice di una classe della regola, o senza classi). L'ordine fra regole dello stesso
  modulo resta quello di prima.

Uso: python3 tools/build/css-strumenti.py            (dice quanto sposterebbe, per modulo)
     python3 tools/build/css-strumenti.py --scrivi   (sposta: toglie da src/*.css, scrive src/stile/moduli/*.css e gli import)"""
import re, sys, json, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'
def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
ombre = _mod('ombre', 'css-ombre.py')
has = _mod('has', 'css-has.py')
LIVELLO = {'style.css': 'legacy', 'ds-hue.css': 'ds', 'ds.css': 'ds', 'stile/spazio-lavoro.css': 'ds'}
RESTANO = {'stile/spazio-lavoro.css'}   # fogli della pagina che non si dividono (lo spazio di lavoro ha il suo)
FUORI = {'vendor', 'dati', 'cartella', 'windows'}


def file_programma():
    out = []
    for f in S.rglob('*.js'):
        r = f.relative_to(S).as_posix()
        if r.split('/')[0] in FUORI: continue
        out.append(r)
    return out


def nucleo(files):
    vis, coda = set(), ['main.js']
    while coda:
        f = coda.pop()
        if f in vis: continue
        vis.add(f)
        t = (S / f).read_text()
        for m in re.finditer(r"^import [^;]*?from '(\.[^']+\.js)';", t, re.M):
            g = (pathlib.PurePosixPath(f).parent / m.group(1)).as_posix()
            g = str(pathlib.PurePosixPath(*[p for p in pathlib.PurePosixPath(g).parts if p != '.']))
            # normalizza ../
            parts = []
            for p in g.split('/'):
                if p == '..': parts.pop()
                else: parts.append(p)
            coda.append('/'.join(parts))
    return vis


def famiglia(f, files):
    # parti di un modulo diviso (app/modifica/*.js accanto ad app/modifica.js) vanno con il modulo
    m = re.match(r'^(.+)/[^/]+\.js$', f)
    while m:
        if m.group(1) + '.js' in files: return m.group(1) + '.js'
        m = re.match(r'^(.+)/[^/]+$', m.group(1))
    return f


LATI = ('top', 'right', 'bottom', 'left')
LOGICI = ('inline', 'block', 'inline-start', 'inline-end', 'block-start', 'block-end')
SHORT = {
    'font': ['font-style', 'font-variant', 'font-weight', 'font-stretch', 'font-size', 'line-height', 'font-family', 'font-size-adjust', 'font-kerning', 'font-feature-settings', 'font-variation-settings', 'font-optical-sizing', 'font-variant-numeric', 'font-variant-ligatures', 'font-variant-caps', 'font-variant-east-asian', 'font-variant-position', 'font-variant-alternates'],
    'background': ['background-color', 'background-image', 'background-position', 'background-position-x', 'background-position-y', 'background-size', 'background-repeat', 'background-origin', 'background-clip', 'background-attachment'],
    'flex': ['flex-grow', 'flex-shrink', 'flex-basis'], 'flex-flow': ['flex-direction', 'flex-wrap'],
    'grid': ['grid-template-rows', 'grid-template-columns', 'grid-template-areas', 'grid-auto-rows', 'grid-auto-columns', 'grid-auto-flow'],
    'grid-template': ['grid-template-rows', 'grid-template-columns', 'grid-template-areas'],
    'grid-area': ['grid-row-start', 'grid-row-end', 'grid-column-start', 'grid-column-end'], 'grid-row': ['grid-row-start', 'grid-row-end'], 'grid-column': ['grid-column-start', 'grid-column-end'],
    'gap': ['row-gap', 'column-gap'], 'grid-gap': ['row-gap', 'column-gap'], 'grid-row-gap': ['row-gap'], 'grid-column-gap': ['column-gap'],
    'place-items': ['align-items', 'justify-items'], 'place-content': ['align-content', 'justify-content'], 'place-self': ['align-self', 'justify-self'],
    'overflow': ['overflow-x', 'overflow-y'], 'text-decoration': ['text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'text-decoration-thickness'],
    'list-style': ['list-style-type', 'list-style-position', 'list-style-image'], 'outline': ['outline-color', 'outline-style', 'outline-width'],
    'animation': ['animation-name', 'animation-duration', 'animation-timing-function', 'animation-delay', 'animation-iteration-count', 'animation-direction', 'animation-fill-mode', 'animation-play-state', 'animation-timeline', 'animation-range'],
    'transition': ['transition-property', 'transition-duration', 'transition-timing-function', 'transition-delay', 'transition-behavior'],
    'columns': ['column-width', 'column-count'], 'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius', 'border-start-start-radius', 'border-start-end-radius', 'border-end-start-radius', 'border-end-end-radius'],
    'mask': ['mask-image', 'mask-position', 'mask-size', 'mask-repeat', 'mask-origin', 'mask-clip', 'mask-composite', 'mask-mode'],
    'contain-intrinsic-size': ['contain-intrinsic-width', 'contain-intrinsic-height'], 'container': ['container-name', 'container-type'],
    'scroll-margin': [f'scroll-margin-{x}' for x in LATI], 'scroll-padding': [f'scroll-padding-{x}' for x in LATI],
}
for b in ('margin', 'padding', 'scroll-margin', 'scroll-padding'):
    SHORT[b] = [f'{b}-{x}' for x in LATI] + [f'{b}-{x}' for x in LOGICI]
    for x in ('inline', 'block'): SHORT[f'{b}-{x}'] = [f'{b}-{x}-start', f'{b}-{x}-end']
SHORT['inset'] = list(LATI) + [f'inset-{x}' for x in LOGICI]
for x in ('inline', 'block'): SHORT[f'inset-{x}'] = [f'inset-{x}-start', f'inset-{x}-end']
SHORT['border'] = [f'border-{a}-{b}' for a in LATI + LOGICI for b in ('width', 'style', 'color')] + ['border-image']
for a in LATI + LOGICI: SHORT[f'border-{a}'] = [f'border-{a}-{b}' for b in ('width', 'style', 'color')]
for b in ('width', 'style', 'color'): SHORT[f'border-{b}'] = [f'border-{a}-{b}' for a in LATI + LOGICI]
SHORT['border-image'] = ['border-image-source', 'border-image-slice', 'border-image-width', 'border-image-outset', 'border-image-repeat']
# proprietà logiche e fisiche che toccano la stessa cosa: si considerano la stessa (prudenza: un logico tocca ogni lato)
FISICO = {'inline-size': ['width'], 'block-size': ['height'], 'min-inline-size': ['min-width'], 'min-block-size': ['min-height'], 'max-inline-size': ['max-width'], 'max-block-size': ['max-height']}
for b in ('margin', 'padding', 'scroll-margin', 'scroll-padding'):
    for x in LOGICI: FISICO[f'{b}-{x}'] = [f'{b}-{l}' for l in LATI]
for x in LOGICI: FISICO[f'inset-{x}'] = list(LATI)
for x in LOGICI:
    for c in ('', '-width', '-style', '-color'): FISICO[f'border-{x}{c}'] = [f'border-{l}{c}' for l in LATI]


def lunghe(p):
    """le proprietà vere toccate da p (le scorciatoie si espandono, le logiche portano con sé le fisiche)"""
    out, coda = set(), [p]
    while coda:
        x = coda.pop()
        if x in out: continue
        out.add(x)
        coda += SHORT.get(x, []) + FISICO.get(x, [])
    return out


def proprieta_sovrapposte(a, b):
    if a == b or a == 'all' or b == 'all': return True
    if a.startswith('--') or b.startswith('--'): return False
    a, b = re.sub(r'^-(webkit|moz|ms)-', '', a), re.sub(r'^-(webkit|moz|ms)-', '', b)
    return bool(lunghe(a) & lunghe(b))


def richieste(sel):
    """classi e id fuori dalle pseudo-classi funzionali"""
    s = re.sub(r'"[^"]*"|\'[^\']*\'', '""', sel)
    out, i = '', 0
    while i < len(s):
        m = re.match(r':(not|is|where|has|matches|-webkit-any)\(', s[i:])
        if m: i = has.chiusa(s, i + len(m.group(0))); continue
        out += s[i]; i += 1
    return re.findall(r'[.#](-?[_a-zA-Z][\w-]*)', out)


def ultimo(sel):
    """(classi e id, tipo) dell'ultimo composto; None se non si legge"""
    c = ombre.composti(sel)
    if not c: return None
    tipo = next((x.lower() for x in c[-1][1] if re.match(r'^[a-zA-Z]', x)), None)
    return {x[1:] for x in c[-1][1] if x[0] in '.#'}, tipo


def analizza():
    files = file_programma()
    nuc = nucleo(files)
    fam = {f: famiglia(f, files) for f in files}
    # chi usa ogni nome: famiglie dei moduli; «*» = nucleo, HTML, dati, pagine prerenderizzate
    usi = collections.defaultdict(set)
    insieme = collections.defaultdict(set)  # classi che compaiono sulla stessa riga di codice
    def parole(t, chi):
        for riga in t.split('\n'):
            p = set(re.findall(r'[\w-]+', riga))
            for w in p: usi[w].add(chi)
            if len(p) < 400:
                for w in p: insieme[w] |= p
    for f in files: parole((S / f).read_text(), '*' if f in nuc else fam[f])
    parole((S / 'main.js').read_text(), '*')
    altri = [x for e in ('*.html', '*.json', '*.mjs', '*.svg') for x in S.rglob(e)] + [x for x in S.rglob('*.js') if x.relative_to(S).as_posix().split('/')[0] in FUORI]
    sito = ROOT / 'dist' / 'sito'
    if not sito.exists(): sys.exit('manca dist/sito: prima la build (le pagine prerenderizzate dicono cosa si vede prima del codice)')
    altri += [x for x in sito.rglob('index.html')] + [sito / '404.html']
    for x in altri:
        if x.exists(): parole(x.read_text('utf-8', 'replace'), '*')
    for x in list((ROOT / 'tools').rglob('*.py')) + list((ROOT / 'tools').rglob('*.js')):
        if x.name not in ('css-strumenti.py', 'css-morte.py', 'css-ombre.py', 'css-has.py'): parole(x.read_text('utf-8', 'replace'), '*')

    def proprietario(nome):
        u = usi.get(nome, set())
        if len(u) == 1 and '*' not in u: return next(iter(u))
        return None

    testi = {f: (S / f).read_text() for f in LIVELLO}
    regole = []  # tutte, in ordine di cascata
    for f in LIVELLO:
        for k, r in enumerate(ombre.regole(testi[f])):
            sp = has.specificita(r['sel'])  # max sulla lista (prudente)
            r.update(f=f, liv=LIVELLO[f], spec=sp, k=k, pos=(list(LIVELLO).index(f), k))
            # proprietario: tutti i selettori della lista devono essere di un solo modulo
            props = None
            for p in r['sels']:
                if re.search(r'::?-(webkit|moz|ms)-', p): props = None; break
                ps = {proprietario(n) for n in richieste(p)} - {None}
                if len(ps) != 1: props = None; break
                q = next(iter(ps))
                if props is None: props = q
                elif props != q: props = None; break
            r['mod'] = None if f in RESTANO else props
            regole.append(r)
    # sovrapposizioni: regole dello stesso livello, stessa specificità, proprietà sovrapposte, stesso elemento possibile
    def dentro_altro_modulo(s, mod):
        # «.ba-layer > *»: l'elemento sta dentro un elemento di un altro modulo (classe usata solo lì): non è di mod
        c = ombre.composti(s)
        if not c or len(c) < 2: return False
        for _, comp in c[:-1]:
            for x in comp:
                if x[0] in '.#':
                    q = proprietario(x[1:])
                    if q and q != mod: return True
        return False

    def stesso_elemento(sa, sb, mod=None):
        if dentro_altro_modulo(sb, mod): return False
        ua, ub = ultimo(sa), ultimo(sb)
        if ua is None or ub is None: return True
        (ca, ta), (cb, tb) = ua, ub
        if ta and tb and ta != tb: return False   # tipi diversi: mai lo stesso elemento
        if ca and cb:
            vicine = set().union(*(insieme.get(x, {x}) for x in ca)) | ca
            return bool(cb & vicine)
        # uno dei due senza classi: conta il tipo dell'altro, se c'è, usato sulla stessa riga di una classe dell'uno
        if not cb and tb and ca: return bool(set().union(*(insieme.get(x, {x}) for x in ca)) & {tb})
        if not ca and ta and cb: return bool(set().union(*(insieme.get(x, {x}) for x in cb)) & {ta})
        return True
    # per ogni selettore della lista la sua specificità (una lista è più regole con le stesse dichiarazioni)
    per_spec = collections.defaultdict(list)
    for r in regole:
        for s in r['sels']: per_spec[(r['liv'], has.specificita(s))].append((r, s))
    # fino a punto fermo: una regola che resta nella pagina può bloccarne altre dello stesso modulo che andavano dopo di lei
    cambiate = True
    while cambiate:
        cambiate = False
        for r in regole:
            if not r['mod']: continue
            for s in r['sels']:
                for r2, s2 in per_spec[(r['liv'], has.specificita(s))]:
                    if r2 is r or r2['mod'] == r['mod']: continue
                    # una regola che resta nella pagina e viene prima: resta prima anche dopo lo spostamento
                    if not r2['mod'] and r2['pos'] < r['pos']: continue
                    if any(proprieta_sovrapposte(d['p'], d2['p']) and d2['imp'] == d['imp'] for d in r['decls'] for d2 in r2['decls']) and stesso_elemento(s, s2, r['mod']):
                        r['mod'] = None; r['perche'] = (r2['f'], s2[:80]); cambiate = True; break
                if not r['mod']: break
    return regole, testi


if __name__ == '__main__':
    regole, testi = analizza()
    per = collections.Counter(); kb = collections.Counter()
    for r in regole:
        if r['mod']:
            per[r['mod']] += 1; kb[r['mod']] += r['b'] - r['a']
    tot = sum(kb.values())
    print(f'regole spostabili {sum(per.values())} di {len(regole)}, {tot // 1024} KB')
    for m, n in per.most_common(40): print(f'  {m:40} {n:5} regole {kb[m] // 1024:4} KB')


def scrivi(regole, testi):
    """toglie le regole spostate dai fogli della pagina e le scrive in src/stile/moduli/<modulo>.css (in coda a ciò che c'è)"""
    via = collections.defaultdict(list)
    per_mod = collections.defaultdict(lambda: {'legacy': [], 'ds': []})
    for r in regole:
        if not r['mod']: continue
        t = testi[r['f']]
        M = ombre.maschera(t)
        k = r['o']
        while k > 0 and M[k - 1] not in '{};': k -= 1
        while k < r['o'] and M[k].isspace(): k += 1
        via[r['f']].append((k, r['b']))
        per_mod[r['mod']][r['liv']].append((r['ctx'], t[k:r['b']].strip()))
    for f, tagli in via.items():
        t = testi[f]
        for a, b in sorted(tagli, reverse=True):
            la = t.rfind('\n', 0, a) + 1
            lb = t.find('\n', b); lb = len(t) if lb < 0 else lb
            if not t[la:a].strip() and not t[b:lb].strip(): a, b = la, min(len(t), lb + 1)
            t = t[:a] + t[b:]
        while True:
            t2 = re.sub(r'[ \t]*@(media|supports|container)[^{};]*\{\s*\}[ \t]*\n?', '', t)
            if t2 == t: break
            t = t2
        (S / f).write_text(t)
    D = S / 'stile' / 'moduli'
    D.mkdir(parents=True, exist_ok=True)
    def blocco(voci):
        out, ctx_prec = [], None
        for ctx, testo in voci:
            if ctx != ctx_prec:
                if ctx_prec: out.append('}' * len(ctx_prec))
                if ctx: out.append(''.join(c + '{' for c in ctx))
                ctx_prec = ctx
            out.append(testo)
        if ctx_prec: out.append('}' * len(ctx_prec))
        return '\n'.join(out)
    for mod, liv in sorted(per_mod.items()):
        nome = re.sub(r'\.js$', '', mod).replace('/', '-')
        f = D / f'{nome}.css'
        vecchio = f.read_text() if f.exists() else f'/* Stile di {mod}: arriva con il modulo (fase 3.3), che lo aggiunge alla pagina appena si esegue.\n   Classi e id che usa solo quel modulo; la prima parte è nel livello «legacy» (lo stile storico), il resto è il sistema visivo, nel livello «ds». */\n'
        parti = []
        if liv['legacy']: parti.append('@layer legacy{\n' + blocco(liv['legacy']) + '\n}')
        if liv['ds']: parti.append('@layer ds{\n' + blocco(liv['ds']) + '\n}')
        f.write_text(vecchio.rstrip('\n') + '\n' + '\n'.join(parti) + '\n')
        # l'import nel modulo e la chiamata che aggiunge lo stile
        js = S / mod
        t = js.read_text()
        rel = ('../' * mod.count('/') or './') + f'stile/moduli/{nome}.css'
        if f"from '{rel}'" not in t:
            imps = list(re.finditer(r'^import [^;]*;\n', t, re.M))
            pos = imps[-1].end() if imps else 0
            t = t[:pos] + f"import STILE_DEL_MODULO from '{rel}';\n" + t[pos:]
            imps = list(re.finditer(r'^import [^;]*;\n', t, re.M))
            pos = imps[-1].end()
            t = t[:pos] + f"aggiungiStile(STILE_DEL_MODULO, '{nome}');\n" + t[pos:]
            js.write_text(t)
    return {m: sum(len(v) for v in l.values()) for m, l in per_mod.items()}


if __name__ == '__main__' and '--scrivi' in sys.argv:
    regole, testi = analizza()
    n = scrivi(regole, testi)
    print('spostate', sum(n.values()), 'regole in', len(n), 'moduli')

#!/usr/bin/env python3
"""Fase 3.2: toglie i selettori che non possono trovare nessun elemento, perché nominano una classe, un id o un attributo
che nessun file del programma scrive (codice, HTML, generatori del sito).

Una classe è viva se il suo nome compare come parola in un file che non è CSS (src/**/*.js|html|json|mjs|svg,
tools/**/*.py|js, api/). Prudenze per i nomi costruiti dal codice: è viva anche se un pezzo di testo che si attacca a
qualcos'altro ne è l'inizio (`'lvl-' + n`, `t-${k}`) o la fine (`x + '-on'`, `${k}-on`). Conta solo il pezzo che chiude
un testo seguito da + o da ${ (prima bastava una parola qualunque che finisse con «-», anche in una libreria o in un
commento, e così restavano vive per sbaglio classi come .an-sema o .rt-pc, 18/12/2026). Un selettore di una lista si toglie da solo; la regola sparisce se non ne resta
nessuno. I selettori con prefissi dei browser e quelli dentro :not() non contano (una classe morta in :not() non
rende morto il selettore).

Uso: python3 tools/build/css-morte.py               (dice quanti selettori e regole toglierebbe, ed elenca le classi morte)
     python3 tools/build/css-morte.py --scrivi      (li toglie da src/style.css, src/ds-hue.css, src/ds.css e src/stile/)
     python3 tools/build/css-morte.py --controlla   (esce con 1 se ce n'è almeno uno: la batteria lo controlla)"""
import re, sys, pathlib, json, importlib.util

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'
spec = importlib.util.spec_from_file_location('ombre', ROOT / 'tools' / 'build' / 'css-ombre.py')
ombre = importlib.util.module_from_spec(spec); spec.loader.exec_module(ombre)


def file_css():
    fs = [S / n for n in ('style.css', 'ds-hue.css', 'ds.css')] + sorted((S / 'stile').rglob('*.css'))
    return [f for f in fs if f.exists()]


def parole():
    """tutte le parole [\\w-]+ dei file che non sono CSS, più i pezzi dei modelli `a-${x}-b`"""
    testi = []
    for base, est in ((S, ('*.js', '*.mjs', '*.html', '*.json', '*.svg')), (ROOT / 'tools', ('*.py', '*.js')), (ROOT / 'api', ('*.mjs', '*.js')), (ROOT / 'test' / 'misure', ('*.js',))):
        for e in est:
            for f in base.rglob(e):
                if 'node_modules' in f.parts or f.name in ('css-morte.py', 'css-ombre.py'): continue
                testi.append(f.read_text('utf-8', 'replace'))
    # le librerie che scrivono il loro HTML (mappa, pdf.js): le loro classi sono vive
    for f in ('maplibre-gl/dist/maplibre-gl.js', 'pdfjs-dist/legacy/build/pdf.min.js', 'pdfjs-dist/legacy/web/pdf_viewer.js'):
        if (ROOT / 'node_modules' / f).exists(): testi.append((ROOT / 'node_modules' / f).read_text('utf-8', 'replace'))
    t = '\n'.join(testi)
    return set(re.findall(r'[\w-]+', t))


def costruiti():
    """i pezzi di nome che il codice attacca ad altro: inizi ('x-' + n, `x-${n}`) e fini (n + '-x', `${n}-x`)"""
    testi = []
    for base, est in ((S, ('*.js', '*.mjs', '*.html', '*.json', '*.svg')), (ROOT / 'tools', ('*.py', '*.js')), (ROOT / 'api', ('*.mjs', '*.js')), (ROOT / 'test' / 'misure', ('*.js',))):
        for e in est:
            for f in base.rglob(e):
                if 'node_modules' in f.parts or f.name in ('css-morte.py', 'css-ombre.py'): continue
                testi.append(f.read_text('utf-8', 'replace'))
    for f in ('maplibre-gl/dist/maplibre-gl.js', 'pdfjs-dist/legacy/build/pdf.min.js', 'pdfjs-dist/legacy/web/pdf_viewer.js'):
        if (ROOT / 'node_modules' / f).exists(): testi.append((ROOT / 'node_modules' / f).read_text('utf-8', 'replace'))
    t = '\n'.join(testi)
    # (?<![\w-]): si parte solo all'inizio di una parola (senza, le parole lunghe dei dati costano un tempo quadratico)
    pre = set(re.findall(r'(?<![\w-])([A-Za-z][\w-]*[-_])(?:[\'"`] *\+|\$\{)', t))
    suf = set(re.findall(r'(?:\+ *[\'"`]|\})(-[\w-]+)(?![\w-])', t))
    return pre, suf


def vivo(nome, P, pre, suf):
    if nome in P: return True
    return any(nome.startswith(p) for p in pre) or any(nome.endswith(s) for s in suf)


def togli_not(sel):
    # il contenuto di :not(...) non conta; :is/:where/:has: basta una alternativa viva (qui: conta come vivo se c'è)
    out, i = '', 0
    while i < len(sel):
        m = re.match(r':not\(', sel[i:])
        if m:
            d, j = 1, i + 5
            while j < len(sel) and d:
                d += sel[j] == '('; d -= sel[j] == ')'; j += 1
            i = j
            continue
        out += sel[i]; i += 1
    return out


def alternative(sel):
    """:is(a,b) / :where(a,b) con classi morte in una sola alternativa non rendono morto il selettore: si guardano solo
    le classi fuori da :is/:where/:has, più quelle dentro se TUTTE le alternative le hanno (non lo si fa: prudenza)."""
    out, i = '', 0
    while i < len(sel):
        m = re.match(r':(is|where|has|matches|-webkit-any)\(', sel[i:])
        if m:
            d, j = 1, i + len(m.group(0))
            while j < len(sel) and d:
                d += sel[j] == '('; d -= sel[j] == ')'; j += 1
            i = j
            continue
        out += sel[i]; i += 1
    return out


def morto(sel, P, pre, suf):
    if re.search(r'::?-(webkit|moz|ms)-', sel): return None
    s = alternative(togli_not(sel))
    s = re.sub(r'"[^"]*"|\'[^\']*\'', '""', s)
    for kind, nome in re.findall(r'([.#])(-?[_a-zA-Z][\w-]*)', s):
        if not vivo(nome, P, pre, suf): return kind + nome
    for nome in re.findall(r'\[\s*(data-[\w-]+)', s):  # solo data-*: gli altri attributi li mettono anche il browser e l'HTML
        # data-x-y si scrive anche come dataset.xY
        cam = re.sub(r'-([a-z])', lambda m: m.group(1).upper(), nome[5:]) if nome.startswith('data-') else nome
        if not vivo(nome, P, pre, suf) and cam not in P: return '[' + nome + ']'
    return None


def analizza():
    P = parole()
    pre, suf = costruiti()
    rep, nuovi, morte = {}, {}, {}
    for f in file_css():
        testo = f.read_text()
        R = ombre.regole(testo)
        M = ombre.maschera(testo)
        tagli, nsel, nreg = [], 0, 0
        for r in R:
            # il selettore vero comincia dopo gli eventuali commenti che lo precedono (nella maschera sono spazi)
            k = r['o']
            while k > 0 and M[k - 1] not in '{};': k -= 1
            while k < r['o'] and M[k].isspace(): k += 1
            sel = testo[k:r['o']]
            parti = [p for p in re.split(r',(?![^()]*\))', sel) if p.strip()]
            vive = []
            for p in parti:
                m = morto(p, P, pre, suf)
                if m: morte[m] = morte.get(m, 0) + 1; nsel += 1
                else: vive.append(p)
            if len(vive) == len(parti): continue
            if not vive:
                a, b = k, r['b']
                la = testo.rfind('\n', 0, a) + 1
                lb = testo.find('\n', b); lb = len(testo) if lb < 0 else lb
                if not testo[la:a].strip() and not testo[b:lb].strip(): a, b = la, min(len(testo), lb + 1)
                tagli.append((a, b, '')); nreg += 1
            else:
                tagli.append((k, r['o'], ','.join(p.strip() for p in vive)))
        nuovo = testo
        for a, b, x in sorted(tagli, reverse=True): nuovo = nuovo[:a] + x + nuovo[b:]
        # contesti rimasti vuoti (@media senza più regole)
        while True:
            n2 = re.sub(r'[ \t]*@(media|supports)[^{};]*\{\s*\}[ \t]*\n?', '', nuovo)
            if n2 == nuovo: break
            nuovo = n2
        rel = str(f.relative_to(S))
        rep[rel] = {'selettori_tolti': nsel, 'regole_tolte': nreg, 'kb_prima': round(len(testo) / 1024, 1), 'kb_dopo': round(len(nuovo) / 1024, 1)}
        nuovi[f] = nuovo
    return rep, nuovi, morte


if __name__ == '__main__':
    rep, nuovi, morte = analizza()
    print(json.dumps(rep, indent=1, ensure_ascii=False))
    if '--elenca' in sys.argv: print(' '.join(sorted(morte)))
    else: print(len(morte), 'nomi morti, i più usati:', ', '.join(f'{k}×{v}' for k, v in sorted(morte.items(), key=lambda x: -x[1])[:25]))
    if '--scrivi' in sys.argv:
        for f, t in nuovi.items():
            if t != f.read_text(): f.write_text(t)
    if '--controlla' in sys.argv and any(r['selettori_tolti'] for r in rep.values()): sys.exit(1)

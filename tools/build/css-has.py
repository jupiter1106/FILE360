#!/usr/bin/env python3
"""Fase 3.4: i :has() che fanno ricalcolare grandi parti della pagina diventano stati espliciti.

`X:has(A)` diventa `X[data-ha~="t"]`: l'attributo data-ha lo mette il codice (src/app/stati.js) su ogni elemento X che
contiene A, appena il DOM cambia (MutationObserver: prima del disegno, quindi senza un fotogramma sbagliato). La
specificità resta identica a quella del :has (che vale quella del suo argomento): si completa con :not(#f360-nessuno),
:not(.f360-nessuno) e :not(f360-nessuno), che valgono per ogni elemento. Restano :has() solo quelli che dipendono da
stati dell'utente che il DOM non registra (:hover, :focus…, :checked): costano poco, sono locali.

Uso: python3 tools/build/css-has.py            (elenca)
     python3 tools/build/css-has.py --scrivi   (riscrive il CSS di src/ e la tabella in src/app/stati.js)
     python3 tools/build/css-has.py --controlla (esce con 1 se resta un :has() che si può scrivere come stato: la batteria lo controlla)"""
import re, sys, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'
TAB = S / 'app' / 'stati.js'   # la tabella sta tra i segni «// tabella:inizio» e «// tabella:fine»
# :has() che restano tali: la home a orbita (.home e body con .orb-hero, .orb-work vuota). Scritti come stati, in Chrome
# le animazioni dell'orbita passavano al processore principale (250 ricalcoli dello stile in 5 s a home ferma, banco
# «riposo»), anche con gli stati messi nello stesso momento in cui la home entra; con :has restano sulla scheda grafica.
RESTANO = {'.orb-hero', '.wb > :not(.wb-start)'}
UTENTE = re.compile(r':(hover|focus|focus-visible|focus-within|checked|active|placeholder-shown|valid|invalid|target)\b')


def file_css():
    fs = [S / n for n in ('style.css', 'ds-hue.css', 'ds.css')] + sorted((S / 'stile').rglob('*.css'))
    return [f for f in fs if f.exists()]


def chiusa(s, i):
    """indice dopo la parentesi che chiude quella aperta in s[i-1]"""
    d = 1
    while i < len(s) and d:
        d += s[i] == '('; d -= s[i] == ')'; i += 1
    return i


def parti(lista):
    out, d, cur = [], 0, ''
    for c in lista:
        if c in '([': d += 1
        elif c in ')]': d -= 1
        if c == ',' and d == 0: out.append(cur.strip()); cur = ''
        else: cur += c
    if cur.strip(): out.append(cur.strip())
    return out


def specificita(sel):
    best = (0, 0, 0)
    for p in parti(sel):
        p = p.lstrip('>+~ ')
        a = b = c = 0
        i = 0
        while i < len(p):
            m = re.match(r':(not|is|has|matches)\(', p[i:])
            if m:
                j = chiusa(p, i + len(m.group(0)))
                x = specificita(p[i + len(m.group(0)):j - 1]); a += x[0]; b += x[1]; c += x[2]; i = j; continue
            m = re.match(r':where\(', p[i:])
            if m: i = chiusa(p, i + 7); continue
            m = re.match(r'#[\w-]+', p[i:])
            if m: a += 1; i += len(m.group(0)); continue
            m = re.match(r'\.[\w-]+|\[[^\]]*\]', p[i:])
            if m: b += 1; i += len(m.group(0)); continue
            m = re.match(r'::[\w-]+(\([^)]*\))?', p[i:])
            if m: c += 1; i += len(m.group(0)); continue
            m = re.match(r':[\w-]+(\([^)]*\))?', p[i:])
            if m: b += 1; i += len(m.group(0)); continue
            m = re.match(r'[a-zA-Z][\w-]*', p[i:])
            if m: c += 1; i += len(m.group(0)); continue
            i += 1
        best = max(best, (a, b, c))
    return best


def contenitore(sel, i):
    """il composto che precede s[i] (dove comincia «:has(» o «:not(:has(»)"""
    j, d = i, 0
    while j > 0:
        ch = sel[j - 1]
        if ch in ')]': d += 1
        elif ch in '([':
            if d == 0: break
            d -= 1
        elif d == 0 and (ch in ' >+~,{}' or ch == '\n'): break
        j -= 1
    return sel[j:i].strip()


def nome(arg):
    t = re.sub(r'[^a-zA-Z0-9]+', '-', arg.replace('>', ' figlio ').replace(':only-child', ' solo').replace(':not', ' non')).strip('-').lower()
    return t[:48].strip('-')


def stato(tok, spec, corpo=False):
    # su <body> l'attributo si chiama data-hb: un cambio di data-ha fa riguardare al browser tutti gli elementi che una
    # qualunque regola con [data-ha~=…] nomina (ogni a, p, button della pagina); quelle di body nominano solo .topbar, .main, .toasts
    at = 'data-hb' if corpo else 'data-ha'
    a, b, c = spec
    base = f'[{at}~="{tok}"]' if b else f':where([{at}~="{tok}"])'
    return base + ':not(#f360-nessuno)' * a + ':not(.f360-nessuno)' * max(0, b - 1) + ':not(f360-nessuno)' * c


def riscrivi(testo, tab):
    out, i = '', 0
    while True:
        m = re.compile(r'(:not\()?:has\(').search(testo, i)
        if not m: out += testo[i:]; break
        a0 = m.end()
        j = chiusa(testo, a0)
        arg = testo[a0:j - 1]
        neg = bool(m.group(1))
        fine = j + 1 if neg else j  # la ) di :not
        if UTENTE.search(arg) or (neg and testo[j:j + 1] != ')') or re.sub(r'\*(?=[:.\[#])', '', re.sub(r'\s+', ' ', arg).strip()) in RESTANO:
            out += testo[i:m.end()]; i = m.end(); continue
        cont = contenitore(testo, m.start())
        if not cont or '{' in cont:
            out += testo[i:m.end()]; i = m.end(); continue
        arg = re.sub(r'\*(?=[:.\[#])', '', re.sub(r'\s+', ' ', arg).strip())
        tok = nome(arg)
        prima = tab.setdefault(tok, {'arg': arg, 'in': []})
        if prima['arg'] != arg: sys.exit(f'nome doppio {tok}: {prima["arg"]} / {arg}')
        if cont not in prima['in']: prima['in'].append(cont)
        rep = stato(tok, specificita(arg), cont == 'body')
        out += testo[i:m.start()] + (f':not({rep})' if neg else rep)
        i = fine
    return out


if __name__ == '__main__':
    tab = {}
    for f in file_css():
        t = f.read_text(); n = riscrivi(t, tab)
        if '--scrivi' in sys.argv and n != t: f.write_text(n)
    for k, v in tab.items(): print(f'{k:50} {v["in"]} :has({v["arg"]})')
    if '--controlla' in sys.argv and tab: sys.exit(1)
    if '--scrivi' in sys.argv:
        js = TAB.read_text()
        a, b = js.index('// tabella:inizio'), js.index('// tabella:fine')
        m = re.search(r'\[\s*\n(.*)\n\s*\]', js[a:b], re.S)
        for riga in re.findall(r"\[('.*?'), ('.*?'), ('.*?')\]", js[a:b]):
            tok, cont, arg = (json.loads('"' + x[1:-1].replace('"', '\\"').replace("\\'", "'") + '"') for x in riga)
            v = tab.setdefault(tok, {'arg': arg, 'in': []})
            v['in'] = sorted(set(v['in']) | set(cont.split(', ')))
        q = lambda s: "'" + s.replace('\\', '\\\\').replace("'", "\\'") + "'"
        righe = ''.join(f'  [{q(k)}, {q(", ".join(sorted(v["in"])))}, {q(v["arg"])}],\n' for k, v in sorted(tab.items()))
        TAB.write_text(js[:a] + '// tabella:inizio\nconst TABELLA = [\n' + righe + '];\n' + js[b:])

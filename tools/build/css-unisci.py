#!/usr/bin/env python3
"""Fase 3.2: regole doppie unite, senza cambiare la cascata.

Nello stesso file, nello stesso livello (@layer) e nello stesso contesto (@media/@supports):
- due regole con lo stesso selettore diventano una (le dichiarazioni della seconda si aggiungono in fondo alla prima);
- due regole con le stesse dichiarazioni diventano una lista di selettori (`a,b{…}`).
La seconda regola sale al posto della prima, oppure (se non può) la prima scende al posto della seconda: si fa solo se
nessuna regola in mezzo (in qualunque contesto) ha, per uno dei
selettori che salgono, la stessa specificità, una proprietà che si sovrappone e la possibilità di trovare lo stesso
elemento (tipi diversi o classi che non compaiono mai insieme nel codice lo escludono). Con specificità diverse l'ordine
non conta. Una lista non accoglie selettori che un browser potrebbe non capire (prefissi, :has): uno solo sbagliato
farebbe cadere tutta la regola.
Si procede a giri: in un giro ogni regola cambia al più una volta e una regola attraversata non si tocca; poi si rilegge.

Uso: python3 tools/build/css-unisci.py              (dice quante regole unirebbe, per file)
     python3 tools/build/css-unisci.py --scrivi     (unisce)
     python3 tools/build/css-unisci.py --controlla  (esce con 1 se resta qualcosa da unire)
     … --provate cartella elenco.json              (stesso elemento verificato dalle prove, vedi coppie_provate)"""
import re, sys, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'


def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


ombre = _mod('ombre', 'css-ombre.py')
has = _mod('has', 'css-has.py')
strum = _mod('strum', 'css-strumenti.py')
FUORI = {'vendor', 'windows'}


def file_css():
    # ds-hue.css no: lo scrive tools/gen_hue.py
    return [S / 'style.css', S / 'ds.css'] + sorted((S / 'stile').rglob('*.css'))


def vicini():
    """per ogni parola del codice, le parole che compaiono sulla stessa riga (classi usate insieme sullo stesso elemento)"""
    ins = collections.defaultdict(set)
    fonti = [x for e in ('*.js', '*.html', '*.json', '*.mjs', '*.svg') for x in S.rglob(e) if x.relative_to(S).parts[0] not in FUORI]
    sito = ROOT / 'dist' / 'sito'
    if not sito.exists(): sys.exit('manca dist/sito: prima la build (le pagine prerenderizzate dicono quali classi stanno insieme)')
    fonti += list(sito.rglob('*.html'))
    fonti += [x for x in (ROOT / 'tools').rglob('*.py')] + [x for x in (ROOT / 'tools').rglob('*.js')]
    for x in fonti:
        for riga in x.read_text('utf-8', 'replace').split('\n'):
            p = set(re.findall(r'[\w-]+', riga))
            if len(p) < 400:
                for w in p: ins[w] |= p
    return ins


INS = None


def stesso_elemento(sa, sb):
    ua, ub = strum.ultimo(sa), strum.ultimo(sb)
    if ua is None or ub is None: return True
    (ca, ta), (cb, tb) = ua, ub
    pa, pb = re.search(r'::?(before|after|placeholder|marker|selection|backdrop|first-line|first-letter)\b', sa), re.search(r'::?(before|after|placeholder|marker|selection|backdrop|first-line|first-letter)\b', sb)
    if bool(pa) != bool(pb) or (pa and pb and pa.group(1) != pb.group(1)): return False  # elemento e pseudo-elemento: mai lo stesso
    if ta and tb and ta != tb: return False
    if ca and cb:
        v = set().union(*(INS.get(x, {x}) for x in ca)) | ca
        return bool(cb & v)
    if not cb and tb and ca: return bool(set().union(*(INS.get(x, {x}) for x in ca)) & {tb})
    if not ca and ta and cb: return bool(set().union(*(INS.get(x, {x}) for x in cb)) & {ta})
    return True


# nelle liste solo pseudo-classi e pseudo-elementi che ogni browser sostenuto capisce
SICURE = {'hover', 'focus', 'active', 'visited', 'link', 'checked', 'disabled', 'enabled', 'empty', 'root', 'first-child',
          'last-child', 'only-child', 'first-of-type', 'last-of-type', 'only-of-type', 'nth-child', 'nth-last-child',
          'nth-of-type', 'nth-last-of-type', 'not', 'focus-within', 'placeholder-shown', 'before', 'after', 'placeholder',
          'first-letter', 'first-line', 'selection', 'required', 'read-only', 'indeterminate', 'target', 'lang', 'is', 'where'}


def rischio(s):
    s = re.sub(r'"[^"]*"|\'[^\']*\'', '""', s)
    return '@' in s or any(p not in SICURE for p in re.findall(r'::?([\w-]+)', s))


def blocchi(t):
    """[(livello o None, inizio, fine)] dei blocchi @layer X{…} del file; senza blocchi, tutto il file"""
    m_ = ombre.maschera(t); out = []
    for m in re.finditer(r'@layer (\w+)\s*\{', m_):
        o = m.end() - 1; d = 1; j = o + 1
        while d: d += m_[j] == '{'; d -= m_[j] == '}'; j += 1
        out.append((m.group(1), o + 1, j - 1))
    return out or [(None, 0, len(t))]


def leggi(t):
    R = []
    for liv, a, b in blocchi(t):
        for r in ombre.regole(t[a:b]):
            for k in ('a', 'o', 'b'): r[k] += a
            for d in r['decls']: d['a'] += a; d['b'] += a
            r['liv'] = liv
            r['props'] = set().union(*(strum.lunghe(re.sub(r'^-(webkit|moz|ms)-', '', d['p'])) for d in r['decls'])) if r['decls'] else set()
            r['spec'] = [has.specificita(s) for s in r['sels']]
            R.append(r)
    return R


def sovrapposte(r, s):
    if not r['decls'] or not s['decls']: return False
    if any(d['p'].startswith('--') for d in r['decls']) and any(d['p'].startswith('--') for d in s['decls']):
        if {d['p'] for d in r['decls'] if d['p'].startswith('--')} & {d['p'] for d in s['decls'] if d['p'].startswith('--')}: return True
    return any(strum.proprieta_sovrapposte(d['p'], e['p']) for d in r['decls'] for e in s['decls'] if d['imp'] == e['imp'])


def puo_salire(R, i, j, toccate):
    """la regola j sale al posto della i (i < j): nessuna regola in mezzo la contrasta"""
    b = R[j]
    for k in range(i + 1, j):
        r = R[k]
        if k in toccate: return False
        if r['liv'] != b['liv'] or not sovrapposte(r, b): continue
        for s, sp in zip(b['sels'], b['spec']):
            for s2, sp2 in zip(r['sels'], r['spec']):
                if sp == sp2 and stesso_elemento(s, s2): return False
    return True


def puo_scendere(R, i, j, toccate):
    """la regola i scende al posto della j (i < j): nessuna regola in mezzo la contrasta"""
    a = R[i]
    for k in range(i + 1, j):
        r = R[k]
        if k in toccate: return False
        if r['liv'] != a['liv'] or not sovrapposte(r, a): continue
        for s, sp in zip(a['sels'], a['spec']):
            for s2, sp2 in zip(r['sels'], r['spec']):
                if sp == sp2 and stesso_elemento(s, s2): return False
    return True


def giro(t):
    R = leggi(t)
    toccate, modifiche = set(), []   # modifiche: (inizio, fine, testo nuovo)
    pos = {}
    for idx, r in enumerate(R): r['idx'] = idx
    # 1) stesso selettore
    per = collections.defaultdict(list)
    for r in R: per[(r['liv'], r['ctx'], tuple(r['sels']))].append(r['idx'])
    for chiave, ii in per.items():
        if len(ii) < 2: continue
        i = ii[0]
        if i in toccate: continue
        for j in ii[1:]:
            if j in toccate: continue
            a, b = R[i], R[j]
            if puo_salire(R, i, j, toccate):
                dec = t[b['o'] + 1:b['b'] - 1].strip().rstrip(';')
                if not dec: continue
                corpo = t[a['o'] + 1:a['b'] - 1].rstrip()
                sep = '' if corpo.endswith(';') or not corpo.strip() else ';'
                modifiche.append((a['b'] - 1, a['b'] - 1, sep + dec))
                modifiche.append((b['a'], b['b'], ''))
            elif not rischio(a['sel']) and puo_scendere(R, i, j, toccate):
                dec = t[a['o'] + 1:a['b'] - 1].strip().rstrip(';')
                if not dec: continue
                modifiche.append((b['o'] + 1, b['o'] + 1, dec + ';'))
                modifiche.append((a['a'], a['b'], ''))
            else: continue
            toccate |= set(range(i, j + 1))
            break
    # 2) stesse dichiarazioni
    per = collections.defaultdict(list)
    for r in R:
        if r['decls']: per[(r['liv'], r['ctx'], tuple((d['p'], d['v']) for d in r['decls']))].append(r['idx'])
    for chiave, ii in per.items():
        if len(ii) < 2: continue
        i = ii[0]
        if i in toccate or any(rischio(s) for s in R[i]['sels']): continue
        for j in ii[1:]:
            if j in toccate or any(rischio(s) for s in R[j]['sels']): continue
            a, b = R[i], R[j]
            if puo_salire(R, i, j, toccate):
                modifiche.append((a['o'], a['o'], ',' + ','.join(b['sels'])))
                # il selettore di a finisce prima della graffa (spazi compresi)
                modifiche.append((b['a'], b['b'], ''))
            elif puo_scendere(R, i, j, toccate):
                modifiche.append((b['o'], b['o'], ',' + ','.join(a['sels'])))
                modifiche.append((a['a'], a['b'], ''))
            else: continue
            toccate |= set(range(i, j + 1))
            break
    if not modifiche: return t, 0
    n = sum(1 for m in modifiche if m[2] == '')
    for a, b, x in sorted(modifiche, key=lambda m: (m[0], m[1]), reverse=True):
        if x == '' and b > a:
            # via anche l'a capo che resta
            if t[b:b + 1] == '\n' and (a == 0 or t[a - 1] == '\n'): b += 1
        t = t[:a] + x + t[b:]
    # «sel ,altro{»: niente spazio prima della virgola aggiunta
    return t, n


def coppie_provate(cartella, elenco):
    """«Stesso elemento possibile» verificato dalle prove: elenco = coppie di selettori [a, b] (json), cartella = quanto
    hanno scritto le prove lanciate con COPERTURA_CSS=cartella COPERTURA_COPPIE=elenco (test/lib.js: «@coppia i» se una
    pagina ha avuto un elemento trovato da entrambi). Le coppie mai trovate insieme non bloccano più; le altre, e quelle
    non in elenco, restano alla stima larga (parole sulla stessa riga). Vale per gli stati che le prove attraversano:
    dopo, confrontare lo stile calcolato delle pagine prima e dopo."""
    import json
    global stesso_elemento
    tutte = [tuple(x) for x in json.loads(pathlib.Path(elenco).read_text())]
    insieme, visti = set(), set()
    # un selettore che le prove non hanno mai visto trovare qualcosa non dice nulla: la sua coppia resta alla stima larga
    N = lambda x: re.sub(r'\s*([>+~,])\s*', r'\1', re.sub(r'\s+', ' ', x.strip())).replace('"', "'")
    for f in pathlib.Path(cartella).glob('*.json'):
        for x in json.loads(f.read_text()):
            if x.startswith('@coppia '): insieme.add(int(x[8:]))
            elif not x.startswith('@'): visti.add(N(x))
    mai = {c for i, c in enumerate(tutte) if i not in insieme and N(c[0]) in visti and N(c[1]) in visti}
    largo = stesso_elemento
    stesso_elemento = lambda a, b: False if (a, b) in mai or (b, a) in mai else largo(a, b)
    return len(tutte), len(insieme), len(mai)


def main():
    global INS
    INS = vicini()
    if '--provate' in sys.argv:
        i = sys.argv.index('--provate')
        print('coppie provate / trovate insieme / mai insieme (viste entrambe): %d / %d / %d' % coppie_provate(sys.argv[i + 1], sys.argv[i + 2]))
    scrivi = '--scrivi' in sys.argv
    tot = 0
    for f in file_css():
        t0 = t = f.read_text(); n = 0
        while True:
            t, k = giro(t)
            n += k
            if not k: break
        if n:
            tot += n
            print(f'  {f.relative_to(ROOT)}: {n} regole in meno')
            if scrivi: f.write_text(t)
    print(f'regole unite: {tot}')
    if '--controlla' in sys.argv and tot: sys.exit(1)


if __name__ == '__main__':
    main()

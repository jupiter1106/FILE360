#!/usr/bin/env python3
"""Fase 3.2: lo stile storico passa nel sistema nuovo (livello «ds») quando la cascata non cambia.

Oggi ogni regola del livello «legacy» perde sempre contro il livello «ds». Una regola storica L passa in testa al livello
«ds» (in cima a ds.css, o in cima al blocco «ds» del suo file di modulo) se per ogni regola che potrebbe trovare lo stesso
elemento e tocca una proprietà in comune:
- una regola «ds» che viene dopo continua a vincere: serve che L non sia più specifica (a parità vince chi viene dopo);
  contro ds-hue.css, che viene prima di ds.css, e contro gli altri file, il cui ordine dipende da quando arrivano, L deve
  essere meno specifica;
- una regola storica che resta (e che prima poteva battere L) continuerebbe a perdere: allora L resta dov'è. Si ripete
  finché nulla cambia.
Restano storiche le regole con !important (nei livelli l'ordine degli !important si rovescia) e lo stile scritto dal codice
(promo.css, attesa.css). «Stesso elemento possibile» e proprietà sovrapposte come in css-strumenti.py e css-unisci.py.

Uso: python3 tools/build/css-storico.py            (quante regole passerebbero)
     python3 tools/build/css-storico.py --scrivi   (le sposta; poi css-unisci.py unisce quelle con lo stesso selettore)"""
import re, sys, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'


def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


u = _mod('unisci', 'css-unisci.py')
ombre = u.ombre
FISSI = ['promo.css', 'attesa.css']   # stile storico messo dal codice: resta storico


def carica():
    regole = []

    def add(f, rr, liv, mobile):
        for k, r in enumerate(rr):
            r.update(f=f, liv=liv, mobile=mobile, k=k)
            regole.append(r)
    t_style = (S / 'style.css').read_text()
    add('style.css', u.leggi(t_style), 'legacy', True)
    add('ds-hue.css', u.leggi((S / 'ds-hue.css').read_text()), 'ds', False)
    add('ds.css', u.leggi((S / 'ds.css').read_text()), 'ds', False)
    for f in sorted((S / 'stile').rglob('*.css')):
        rel = f.relative_to(S).as_posix()
        for k, r in enumerate(u.leggi(f.read_text())):
            r['k'] = k
            liv = r['liv'] or ('legacy' if f.name in FISSI else 'ds')
            r.update(f=rel, liv=liv, mobile=liv == 'legacy' and f.name not in FISSI)
            regole.append(r)
    # altri fogli del livello «ds» nella stessa pagina o in pagine vicine
    extra = [S / 'cartella' / 'cartella.css', ROOT / 'node_modules' / 'maplibre-gl' / 'dist' / 'maplibre-gl.css']
    for f in extra:
        if f.exists(): add(f.name, u.leggi(f.read_text()), 'ds', False)
    for r in regole:
        r.setdefault('mobile', False)
        if any(d['imp'] for d in r['decls']): r['mobile'] = False
    return regole


def tocca(a, b):
    if not (a['props'] & b['props']) and 'all' not in a['props'] and 'all' not in b['props']: return False
    return u.sovrapposte(a, b)


def coppie(a, b):
    for s, sp in zip(a['sels'], a['spec']):
        for s2, sp2 in zip(b['sels'], b['spec']):
            yield s, sp, s2, sp2


def analizza(regole):
    L = [r for r in regole if r['liv'] == 'legacy']
    D = [r for r in regole if r['liv'] == 'ds']
    for l in L:
        if not l['mobile']: continue
        for d in D:
            if not tocca(l, d): continue
            stesso_file = d['f'] == l['f'] or (l['f'] == 'style.css' and d['f'] == 'ds.css')
            for s, sp, s2, sp2 in coppie(l, d):
                if (sp > sp2 if stesso_file else sp >= sp2) and u.stesso_elemento(s, s2):
                    l['mobile'] = False; l['perche'] = (d['f'], s2[:70]); break
            if not l['mobile']: break
    cambia = True
    while cambia:
        cambia = False
        for l in L:
            if not l['mobile']: continue
            for r in L:
                if r is l or r['mobile'] or not tocca(l, r): continue
                stesso_file = r['f'] == l['f']
                for s, sp, s2, sp2 in coppie(l, r):
                    batte = sp2 > sp or (sp2 == sp and (not stesso_file or r['k'] > l['k']))
                    if batte and u.stesso_elemento(s, s2):
                        l['mobile'] = False; l['perche'] = (r['f'], s2[:70]); cambia = True; break
                if not l['mobile']: break
    return [l for l in L if l['mobile']]


def testo_regola(t, r):
    x = t[r['a']:r['b']].strip()
    for c in reversed(r['ctx']): x = c + '{' + x + '}'
    return x


def togli(t, rr):
    for r in sorted(rr, key=lambda r: r['a'], reverse=True):
        a, b = r['a'], r['b']
        if t[b:b + 1] == '\n': b += 1
        t = t[:a] + t[b:]
    while True:
        t2 = re.sub(r'@(media|supports|container)[^{};]*\{\s*\}\n?', '', t)
        if t2 == t: return t
        t = t2


def in_testa(t, blocco, testi):
    """dopo il commento iniziale del blocco"""
    m = re.match(r'\s*(/\*[\s\S]*?\*/\s*)*', t[blocco:])
    p = blocco + m.end()
    return t[:p] + '\n'.join(testi) + '\n' + t[p:]


def scrivi(mobili):
    per_file = collections.defaultdict(list)
    for r in mobili: per_file[r['f']].append(r)
    # style.css → in cima a ds.css
    if 'style.css' in per_file:
        t = (S / 'style.css').read_text()
        rr = sorted(per_file['style.css'], key=lambda r: r['a'])
        testi = [testo_regola(t, r) for r in rr]
        (S / 'style.css').write_text(togli(t, rr))
        d = (S / 'ds.css').read_text()
        (S / 'ds.css').write_text(in_testa(d, 0, ['/* dallo stile storico (fase 3.2): in testa, perde contro tutto il resto del sistema come prima */'] + testi + ['/* fine dello stile storico */']))
    for f, rr in per_file.items():
        if f == 'style.css': continue
        p = S / f
        t = p.read_text()
        rr = sorted(rr, key=lambda r: r['a'])
        testi = [testo_regola(t, r) for r in rr]
        t = togli(t, rr)
        t = re.sub(r'@layer legacy\s*\{\s*\}\n?', '', t)
        m = re.search(r'@layer ds\s*\{\n?', t)
        if m: t = in_testa(t, m.end(), testi)
        else: t = t.rstrip('\n') + '\n@layer ds{\n' + '\n'.join(testi) + '\n}\n'
        p.write_text(t)


def main():
    u.INS = u.vicini()
    regole = carica()
    mobili = analizza(regole)
    tot = collections.Counter(r['f'] for r in regole if r['liv'] == 'legacy')
    per = collections.Counter(r['f'] for r in mobili)
    print(f'regole storiche che passano nel sistema nuovo: {len(mobili)} di {sum(tot.values())}')
    for f, n in per.most_common(12): print(f'  {f:45} {n:5} di {tot[f]}')
    perche = collections.Counter(r.get('perche', ('', ''))[0] for r in regole if r['liv'] == 'legacy' and not r['mobile'])
    print('restano per:', dict(perche.most_common(8)))
    if '--scrivi' in sys.argv: scrivi(mobili)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Regole gemelle fra i due sistemi: stesso selettore, stesso contesto, una in style.css (livello «legacy») e una in ds.css.

Le dichiarazioni storiche passano dentro la regola gemella del sistema nuovo (in testa al suo blocco, così le sue
dichiarazioni continuano a vincere sulle uguali) e la regola storica sparisce: una regola in meno, stesso aspetto.
Si fa solo se la cascata non cambia per nessun elemento che le due regole possono trovare, cioè:
- ogni regola del livello «ds» che tocca una proprietà in comune e può trovare lo stesso elemento continua a vincere:
  in ds.css deve essere più specifica, o ugualmente specifica e dopo la gemella; negli altri file (ds-hue.css viene prima,
  i fogli dei moduli arrivano quando arrivano) deve essere più specifica;
- nessuna regola storica che prima batteva quella storica (più specifica, o uguale e dopo) tocca le stesse proprietà
  sullo stesso elemento possibile: passata nel sistema nuovo, la regola spostata la batterebbe.
Restano dove sono le regole con !important (nei livelli l'ordine degli !important si rovescia). «Stesso elemento
possibile» e proprietà sovrapposte come in css-storico.py.

Uso: python3 tools/build/css-gemelle.py            (quante coppie unirebbe)
     python3 tools/build/css-gemelle.py --scrivi   (le unisce)
     … --copertura /tmp/cop                         (stesso elemento = visto davvero nelle prove, vedi copertura())"""
import sys, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'


def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


st = _mod('storico', 'css-storico.py')
u = st.u


def chiave(r):
    return (tuple(r['ctx']), tuple(r['sels']), r['liv'])


def sicura(l, d, regole, tutte=None):
    """con tutte=lista: non si ferma alla prima, raccoglie ogni coppia di selettori che blocca (per --coppie)"""
    for r in regole:
        if r is l or r is d or not st.tocca(l, r): continue
        for s, sp, s2, sp2 in st.coppie(l, r):
            if not u.stesso_elemento(s, s2): continue
            if r['liv'] == 'ds':
                blocca = not (sp2 > sp or (r['f'] == 'ds.css' and sp2 == sp and r['k'] > d['k']))
            else:
                blocca = sp2 > sp or (sp2 == sp and (r['f'] != l['f'] or r['k'] > l['k']))
            if blocca:
                if tutte is None: return False, (r['f'], s2[:70])
                tutte.append((s, s2))
    return (not tutte), None


def trova():
    regole = st.carica()
    ds = collections.defaultdict(list)
    for r in regole:
        if r['f'] == 'ds.css': ds[(tuple(r['ctx']), tuple(r['sels']))].append(r)
    fatte, no, prese = [], collections.Counter(), set()
    for l in regole:
        if l['f'] != 'style.css' or not l['decls']: continue
        tw = ds.get((tuple(l['ctx']), tuple(l['sels'])), [])
        if len(tw) != 1 or not l['mobile']: no['senza gemella unica o con !important' if tw else 'senza gemella'] += 1; continue
        d = tw[0]
        if id(d) in prese: no['gemella già usata'] += 1; continue
        ok, perche = sicura(l, d, regole)
        if ok: fatte.append((l, d)); prese.add(id(d))
        else: no['cascata: ' + perche[0]] += 1
    return fatte, no


def coppie_da_provare(uscita):
    """le coppie di selettori che bloccano un'unione secondo la stima larga: le prove (COPERTURA_COPPIE=uscita) diranno
    se trovano mai lo stesso elemento"""
    import json
    regole = st.carica()
    ds = collections.defaultdict(list)
    for r in regole:
        if r['f'] == 'ds.css': ds[(tuple(r['ctx']), tuple(r['sels']))].append(r)
    tutte = []
    for l in regole:
        if l['f'] != 'style.css' or not l['decls']: continue
        tw = ds.get((tuple(l['ctx']), tuple(l['sels'])), [])
        if len(tw) == 1 and l['mobile']: sicura(l, tw[0], regole, tutte)
    tutte = sorted(set(tutte))
    pathlib.Path(uscita).write_text(json.dumps(tutte))
    print(f'coppie da provare: {len(tutte)} → {uscita}')


def coppie_provate(cartella, elenco):
    """dopo le prove: le coppie mai trovate insieme su un elemento non bloccano più (le altre seguono la stima larga)"""
    import json
    tutte = [tuple(x) for x in json.loads(pathlib.Path(elenco).read_text())]
    insieme = set()
    for f in pathlib.Path(cartella).glob('*.json'):
        for x in json.loads(f.read_text()):
            if x.startswith('@coppia '): insieme.add(int(x[8:]))
    mai = {c for i, c in enumerate(tutte) if i not in insieme}
    largo = u.stesso_elemento
    u.stesso_elemento = lambda a, b: False if (a, b) in mai else largo(a, b)
    return len(tutte), len(insieme)


def scrivi(fatte):
    ts, td = (S / 'style.css').read_text(), (S / 'ds.css').read_text()
    # in ds.css dal fondo, per non spostare le posizioni ancora da usare
    for l, d in sorted(fatte, key=lambda x: x[1]['o'], reverse=True):
        corpo = ts[l['o'] + 1:l['b'] - 1].strip().rstrip(';')
        td = td[:d['o'] + 1] + corpo + ';' + td[d['o'] + 1:]
    ts = st.togli(ts, [l for l, _ in fatte])
    (S / 'style.css').write_text(ts)
    (S / 'ds.css').write_text(td)


def copertura(cartella):
    """«Stesso elemento possibile» dagli elementi visti davvero durante le prove (COPERTURA_CSS=cartella, test/lib.js):
    due selettori trovano lo stesso elemento solo se un elemento visto ha tutte le classi di entrambi. Se una delle classi
    non si è mai vista (funzione non provata) resta la stima larga di css-unisci (parole sulla stessa riga)."""
    import json, re
    viste, per_classe = set(), collections.defaultdict(list)
    for f in pathlib.Path(cartella).glob('*.json'):
        for x in json.loads(f.read_text()):
            if not x.startswith('@el '): continue
            p = x.split(' ')
            el = (p[1], frozenset(c for c in p[2:] if c))
            if el in viste: continue
            viste.add(el)
            for c in el[1]: per_classe[c].append(el)
    if not viste: sys.exit(f'nessun elemento in {cartella}: lanciare le prove con COPERTURA_CSS={cartella}')
    largo = u.stesso_elemento
    PSEUDO = r'::?(before|after|placeholder|marker|selection|backdrop|first-line|first-letter)\b'

    def stesso(sa, sb):
        ua, ub = u.strum.ultimo(sa), u.strum.ultimo(sb)
        if ua is None or ub is None: return largo(sa, sb)
        (ca, ta), (cb, tb) = ua, ub
        serve = set(ca or ()) | set(cb or ())
        if not serve or any(c not in per_classe for c in serve): return largo(sa, sb)
        pa, pb = re.search(PSEUDO, sa), re.search(PSEUDO, sb)
        if bool(pa) != bool(pb) or (pa and pb and pa.group(1) != pb.group(1)): return False
        if ta and tb and ta != tb: return False
        t = ta or tb
        poche = min((per_classe[c] for c in serve), key=len)
        return any(serve <= cl and (not t or tag == t) for tag, cl in poche)

    u.stesso_elemento = stesso
    return len(viste)


def main():
    u.INS = u.vicini()
    arg = lambda n: sys.argv[sys.argv.index(n) + 1]
    if '--coppie' in sys.argv: return coppie_da_provare(arg('--coppie'))
    if '--provate' in sys.argv: print('coppie provate / trovate insieme: %d / %d' % coppie_provate(arg('--provate'), arg('--elenco')))
    elif '--copertura' in sys.argv: print('elementi visti nelle prove:', copertura(arg('--copertura')))
    fatte, no = trova()
    print(f'coppie gemelle unite: {len(fatte)}')
    for k, v in no.most_common(8): print(f'  restano ({k}): {v}')
    if '--scrivi' in sys.argv and fatte: scrivi(fatte)


if __name__ == '__main__':
    main()

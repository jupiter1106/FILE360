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
     python3 tools/build/css-gemelle.py --scrivi   (le unisce)"""
import sys, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'


def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


st = _mod('storico', 'css-storico.py')
u = st.u


def chiave(r):
    return (tuple(r['ctx']), tuple(r['sels']), r['liv'])


def sicura(l, d, regole):
    for r in regole:
        if r is l or r is d or not st.tocca(l, r): continue
        for s, sp, s2, sp2 in st.coppie(l, r):
            if not u.stesso_elemento(s, s2): continue
            if r['liv'] == 'ds':
                vince = sp2 > sp or (r['f'] == 'ds.css' and sp2 == sp and r['k'] > d['k'])
                if not vince: return False, (r['f'], s2[:70])
            else:
                batteva = sp2 > sp or (sp2 == sp and (r['f'] != l['f'] or r['k'] > l['k']))
                if batteva: return False, (r['f'], s2[:70])
    return True, None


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


def scrivi(fatte):
    ts, td = (S / 'style.css').read_text(), (S / 'ds.css').read_text()
    # in ds.css dal fondo, per non spostare le posizioni ancora da usare
    for l, d in sorted(fatte, key=lambda x: x[1]['o'], reverse=True):
        corpo = ts[l['o'] + 1:l['b'] - 1].strip().rstrip(';')
        td = td[:d['o'] + 1] + corpo + ';' + td[d['o'] + 1:]
    ts = st.togli(ts, [l for l, _ in fatte])
    (S / 'style.css').write_text(ts)
    (S / 'ds.css').write_text(td)


def main():
    u.INS = u.vicini()
    fatte, no = trova()
    print(f'coppie gemelle unite: {len(fatte)}')
    for k, v in no.most_common(8): print(f'  restano ({k}): {v}')
    if '--scrivi' in sys.argv and fatte: scrivi(fatte)


if __name__ == '__main__':
    main()

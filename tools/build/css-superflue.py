#!/usr/bin/env python3
"""Dichiarazioni CSS superflue: toglierle non cambia lo stile di nessun elemento, per costruzione della cascata.

Estende css-ombre.py (che guarda i fogli della pagina e poche scorciatoie) a tutto lo stile, moduli compresi. Una
dichiarazione normale d della regola L (selettore s) si toglie se, per OGNI selettore di L, esiste una regola D che trova di
sicuro gli stessi elementi (ombre.piu_generale) ovunque valga L (stesse condizioni @media o più larghe) e:
A. battuta: D vince sempre su L (livello dopo, oppure stesso livello con specificità almeno uguale e posto dopo) e la sua
   dichiarazione copre tutta la proprietà di d; oppure
B. ripetuta: D perde contro L ma dà alla stessa proprietà lo stesso identico valore, e nessuna altra regola che possa
   trovare lo stesso elemento e tocchi quella proprietà sta fra D e L nella cascata: tolta d, vince D e il valore è lo stesso.

Prudenze: quelle di css-ombre.py (prefissi, valori che un browser vecchio scarta, ripieghi voluti, proprietà --x); un
modulo arriva dopo la pagina, quindi una sua regola fa da D solo per le regole dello stesso file, mentre come regola «in
mezzo» conta sempre; le classi che il codice aggiunge a parte (classList, className) possono stare con qualunque altra.

Uso: python3 tools/build/css-superflue.py              (quante ne toglierebbe; vuole dist/sito, come css-unisci.py)
     python3 tools/build/css-superflue.py --scrivi     (le toglie; poi test/stile_uguale.js prima e dopo)
     python3 tools/build/css-superflue.py --controlla  (esce con 1 se ce n'è almeno una)"""
import re, sys, pathlib, importlib.util, collections

ROOT = pathlib.Path(__file__).resolve().parents[2]
S = ROOT / 'src'


def _mod(n, f):
    sp = importlib.util.spec_from_file_location(n, ROOT / 'tools' / 'build' / f); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m


u = _mod('unisci', 'css-unisci.py')
ombre, has, strum = u.ombre, u.has, u.strum
PAGINA = {'style.css': 'legacy', 'ds-hue.css': 'ds', 'ds.css': 'ds', 'stile/spazio-lavoro.css': 'ds'}   # nell'ordine della pagina
FISSI = {'stile/promo.css', 'stile/attesa.css'}   # messi dal codice per conto loro: non si toccano, ma contano come regole in mezzo
PREFISSO = re.compile(r'::?-(webkit|moz|ms)-')


def separate():
    """le classi che il codice aggiunge a un elemento già fatto: possono comparire insieme a qualunque altra"""
    out = set()
    for x in S.rglob('*.js'):
        if x.relative_to(S).parts[0] in u.FUORI: continue
        t = x.read_text('utf-8', 'replace')
        for m in re.finditer(r'classList\s*\.\s*\w+\(([^;]*?)\)|className\s*\+?=\s*([^;\n]*)|setAttribute\(\s*[\'"]class[\'"]\s*,([^;\n]*)', t):
            out |= set(re.findall(r'[\w-]+', ' '.join(g or '' for g in m.groups())))
    return out


def largo(ctx_d, ctx_l):
    """ovunque valgano le condizioni di L valgono anche quelle di D"""
    def limite(c):
        m = re.fullmatch(r'@media ?\((max|min)-width: ?([\d.]+)px\)', c)
        return m and (m.group(1), float(m.group(2)))
    for c in ctx_d:
        if c in ctx_l: continue
        a = limite(c)
        if not a: return False
        if not any(b and b[0] == a[0] and (b[1] <= a[1] if a[0] == 'max' else b[1] >= a[1]) for b in map(limite, ctx_l)): return False
    return True


def tutte():
    fs = [S / f for f in PAGINA] + sorted(x for x in (S / 'stile').rglob('*.css') if x.relative_to(S).as_posix() not in PAGINA)
    testi, R = {}, []
    for f in fs:
        n = f.relative_to(S).as_posix(); testi[n] = f.read_text()
        for r in u.leggi(testi[n]):
            r['f'] = n; r['liv'] = r['liv'] or PAGINA.get(n, 'fuori'); r['i'] = len(R); R.append(r)
    return testi, R


ORDINE = {'legacy': 0, 'ds': 1, 'fuori': 2}


def posto(r, k):
    """posto nella cascata della regola r col suo selettore numero k (dichiarazioni normali)"""
    return (ORDINE[r['liv']], r['spec'][k], r['i'])


def analizza(testi, R, sep):
    per_prop, per_ultimo = collections.defaultdict(list), collections.defaultdict(list)
    for r in R:
        r['pl'] = set()
        for d in r['decls']:
            d['l'] = {'all'} if d['p'] == 'all' else strum.lunghe(re.sub(r'^-(webkit|moz|ms)-', '', d['p'])); r['pl'] |= d['l']
        for p in r['pl']: per_prop[p].append(r)
        for k, s in enumerate(r['sels']):
            c = ombre.composti(s)
            if not c or PREFISSO.search(r['sel']): continue
            for x in [x for x in c[-1][1] if x[0] in '.#'] or ['*']: per_ultimo[x].append((r, k))
    tutto = [r for r in R if 'all' in r['pl']]

    def insieme(a, b):
        if u.stesso_elemento(a, b): return True
        ua, ub = strum.ultimo(a), strum.ultimo(b)
        if ua and ub and ua[1] and ub[1] and ua[1] != ub[1]: return False
        pa, pb = (re.search(r'::?(before|after|placeholder|marker|selection|backdrop|first-line|first-letter)\b', x) for x in (a, b))
        if bool(pa) != bool(pb) or (pa and pa.group(1) != pb.group(1)): return False
        return bool((ua[0] | ub[0]) & sep)

    via, quali = collections.defaultdict(set), collections.Counter()
    fuori_gioco = set()   # (regola, a) già tolte: non possono fare da D
    for L in R:
        if L['f'] in FISSI or L['f'] == 'ds-hue.css' or PREFISSO.search(L['sel']): continue
        for d in L['decls']:
            p = d['p']
            if d['imp'] or p.startswith('--') or p.startswith('-') or p == 'all': continue
            sola = sum(1 for e in L['decls'] if e['l'] & d['l']) == 1   # se no è un ripiego, o una scorciatoia con un dettaglio: può solo essere battuta
            tipo = 'A'
            for k, s in enumerate(L['sels']):
                c = ombre.composti(s)
                if not c: break
                mio = posto(L, k); ok = None
                cand = [v for x in c[-1][1] if x[0] in '.#' for v in per_ultimo.get(x, [])] + per_ultimo.get('*', [])
                deboli = []
                for D, kd in cand:
                    if D is L or not (D['pl'] & d['l']): continue
                    if D['f'] != L['f'] and D['f'] not in PAGINA: continue
                    if not largo(D['ctx'], L['ctx']): continue
                    suo = posto(D, kd)
                    for e in D['decls']:
                        if e['imp'] or (D['i'], e['a']) in fuori_gioco or e['p'].startswith('-'): continue
                        if suo > mio:
                            if (e['p'] == p or strum.lunghe(p) <= e['l']) and ombre.sicura(e) and ombre.piu_generale(D['sels'][kd], s): ok = 'A'; break
                        elif sola and e['p'] == p and e['v'] == d['v'] and ombre.sicura(e) and sum(1 for x in D['decls'] if x['l'] & e['l']) == 1 and ombre.piu_generale(D['sels'][kd], s):
                            deboli.append((suo, D))
                    if ok: break
                if not ok and deboli:
                    suo, D = max(deboli, key=lambda x: x[0])
                    mezzo = {r['i']: r for q in d['l'] for r in per_prop[q]}
                    for r in tutto: mezzo[r['i']] = r
                    libero = True
                    for r in mezzo.values():
                        if r is L or r is D: continue
                        if all(e['imp'] for e in r['decls'] if e['l'] & d['l']) and 'all' not in r['pl']: continue
                        if any(suo < posto(r, j) < mio and insieme(s, s2) for j, s2 in enumerate(r['sels'])): libero = False; break
                    if libero: ok = 'B'
                if not ok: break
                if ok == 'B': tipo = 'B'
            else:
                via[L['f']].add(d['a']); fuori_gioco.add((L['i'], d['a'])); quali[tipo] += 1
                if '--elenca' in sys.argv: print(tipo, L['f'], ' '.join(L['ctx']), L['sel'][:90], '|', d['p'] + ':' + d['v'][:60])
    return via, quali


def main():
    u.INS = u.vicini(); sep = separate(); tot = 0
    while True:
        testi, R = tutte()
        via, quali = analizza(testi, R, sep); n = sum(map(len, via.values())); tot += n
        byte = 0
        for f, v in via.items():
            nuovo, _ = ombre.riscrivi(testi[f], [r for r in R if r['f'] == f], v)
            nuovo = re.sub(r';(?=\})', '', nuovo) if ';}' not in testi[f] else nuovo
            byte += len(testi[f].encode()) - len(nuovo.encode())
            if '--scrivi' in sys.argv: (S / f).write_text(nuovo)
        print(f'dichiarazioni superflue: {n} (battute {quali["A"]}, ripetute {quali["B"]}), {byte / 1024:.1f} KB')
        if '--scrivi' not in sys.argv or not n: break
    if '--controlla' in sys.argv and tot: sys.exit(1)


if __name__ == '__main__': main()

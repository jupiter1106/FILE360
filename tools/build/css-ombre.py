#!/usr/bin/env python3
"""Fase 3.0: toglie dal CSS le dichiarazioni che non contano mai, per costruzione della cascata (nessun cambiamento visibile).

1. Storico battuto dal design system. style.css sta nel livello «legacy» (build.py), ds-hue.css e ds.css fuori dai
   livelli: una dichiarazione normale dello storico perde sempre contro una dichiarazione normale del design system
   sullo STESSO selettore (stessi elementi), se quella vale ovunque valga la prima (nessun contesto, o lo stesso @media).
2. Ripetute nello stesso file. Una dichiarazione è battuta da una successiva della stessa proprietà sullo stesso
   selettore e nello stesso contesto (stessa specificità, ordine dopo): normale da normale o !important, !important solo
   da !important.

Prudenze: le liste di selettori contano solo se TUTTI i selettori sono coperti; le regole con prefissi dei browser
(::-webkit-…) non coprono nulla (un browser che non le capisce le scarta intere); una dichiarazione vincente con un valore
che un browser più vecchio potrebbe scartare (color-mix, oklch, dvh…, senza var()) non copre nulla, perché lì
tornerebbe a valere quella di prima; dentro la stessa regola due valori della stessa proprietà sono un ripiego voluto
e restano, salvo che siano identici; le proprietà personalizzate (--x) non si toccano.

Uso: python3 tools/build/css-ombre.py            (dice quante dichiarazioni e regole toglierebbe)
     python3 tools/build/css-ombre.py --scrivi   (le toglie da src/style.css, src/ds-hue.css, src/ds.css)
     python3 tools/build/css-ombre.py --controlla (esce con 1 se ce n'è almeno una: la batteria lo controlla)
Dopo --scrivi: test/stile_uguale.js prima e dopo (stile calcolato di ogni elemento) deve dire «stile identico»."""
import re, sys, pathlib, json

ROOT = pathlib.Path(__file__).resolve().parents[2] / 'src'
LEGACY = ['style.css']
DS = ['ds-hue.css', 'ds.css', 'stile/spazio-lavoro.css']
NUOVI = re.compile(r'color-mix|oklch|oklab|\blch\(|\blab\(|light-dark|\b\d*\.?\d+(dvh|svh|lvh|dvw|svw|lvw|cqw|cqh|cqi|cqb)\b|anchor|round\(|rem\(|mod\(', re.I)


def maschera(css):
    """stessa lunghezza, ma commenti e stringhe senza graffe né punti e virgola (le posizioni restano quelle vere)"""
    out = list(css)
    i, n = 0, len(css)
    while i < n:
        if css.startswith('/*', i):
            j = css.find('*/', i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if out[k] != '\n': out[k] = ' '
            i = j
        elif css[i] in '"\'':
            q = css[i]
            j = i + 1
            while j < n and css[j] != q:
                j += 2 if css[j] == '\\' else 1
            for k in range(i + 1, min(j, n)): out[k] = 'x'
            i = j + 1
        else:
            i += 1
    return ''.join(out)


def norm(sel):
    return re.sub(r'\s*([>+~,])\s*', r'\1', re.sub(r'\s+', ' ', sel.strip()))


def regole(css, livelli=False):
    """regole semplici (selettore { dichiarazioni }) con le posizioni nel testo vero e il contesto @media/@supports; quelle
    scritte dentro @layer (lo stile dei moduli) solo con livelli=True"""
    m_ = maschera(css)
    out = []

    def walk(a, b, ctx):
        pos = a
        while pos < b:
            o = m_.find('{', pos, b)
            if o < 0: break
            # inizio del selettore: dopo l'ultima } o ; prima della graffa
            s0 = max(m_.rfind('}', pos, o), m_.rfind(';', pos, o)) + 1
            if s0 <= 0 or s0 < pos: s0 = pos
            while s0 < o and m_[s0].isspace(): s0 += 1  # i commenti prima del selettore (spazi nella maschera) non ne fanno parte
            sel = css[s0:o].strip()  # dal testo vero: nella maschera le stringhe dei selettori ([data-s="0"]) sono tutte uguali
            depth, j = 1, o + 1
            while j < b and depth:
                if m_[j] == '{': depth += 1
                elif m_[j] == '}': depth -= 1
                j += 1
            if livelli and sel.startswith('@layer'): walk(o + 1, j - 1, ctx)
            elif re.match(r'@(media|supports|container)', sel): walk(o + 1, j - 1, ctx + (norm(sel),))
            elif sel.startswith('@') or '{' in m_[o + 1:j - 1]: pass
            else:
                sels = [norm(p) for p in re.split(r',(?![^()]*\))', sel) if p.strip()]
                # dichiarazioni: posizioni nel testo vero
                ds, k0, par = [], o + 1, 0
                for k in range(o + 1, j):
                    c = m_[k]
                    if c == '(': par += 1
                    elif c == ')': par -= 1
                    elif (c == ';' and par == 0) or k == j - 1:
                        txt = css[k0:k]
                        if ':' in m_[k0:k] and txt.strip():
                            prop, val = txt.split(':', 1)
                            ds.append({'p': prop.strip().lower(), 'v': val.strip(), 'imp': bool(re.search(r'!\s*important', val, re.I)), 'a': k0, 'b': k + (1 if c == ';' else 0)})
                        k0 = k + 1
                start = s0
                while start > 0 and css[start - 1] in ' \t': start -= 1
                out.append({'ctx': ctx, 'sel': sel, 'sels': sels, 'decls': ds, 'a': start, 'o': o, 'b': j})
            pos = j

    walk(0, len(css), ())
    return out


def composti(sel):
    """selettore → [(combinatore, insieme dei selettori semplici)] ; None se non si sa leggere con certezza"""
    out, cur, comb, i, n = [], [], '', 0, len(sel)
    tok = ''
    def chiudi():
        nonlocal tok
        if tok: cur.append(tok); tok = ''
    while i < n:
        c = sel[i]
        if c in '([':
            chiudi(); fine = ')' if c == '(' else ']'
            d, j = 1, i + 1
            while j < n and d:
                if sel[j] == c: d += 1
                elif sel[j] == fine: d -= 1
                j += 1
            if c == '(':
                if not cur and not tok: return None
                prev = (cur.pop() if not tok else tok); tok = ''
                cur.append(prev + sel[i:j])
            else: cur.append(sel[i:j])
            i = j; continue
        if c in ' >+~':
            chiudi()
            k = i
            while k < n and sel[k] in ' >+~': k += 1
            cm = sel[i:k].strip() or ' '
            if cur: out.append((comb, frozenset(cur))); cur = []; comb = cm
            i = k; continue
        if c in '.#:' and tok and not (c == ':' and tok == ':'):
            chiudi()
        tok += c; i += 1
    chiudi()
    if cur: out.append((comb, frozenset(cur)))
    return out or None


def piu_generale(d, l):
    """vero se il selettore d trova di sicuro tutti gli elementi che trova l (stessa catena con condizioni più deboli,
    oppure d è un composto solo, contenuto nell'ultimo composto di l). Gli pseudo-elementi devono coincidere."""
    if d == l: return True
    D, L = composti(d), composti(l)
    if not D or not L: return False
    pe = lambda s: frozenset(x for x in s if x.startswith('::'))
    if pe(D[-1][1]) != pe(L[-1][1]): return False
    if len(D) == 1: return D[0][1] <= L[-1][1]
    return len(D) == len(L) and all(a[0] == b[0] and a[1] <= b[1] for a, b in zip(D, L))


SH = {'margin': ('margin-',), 'padding': ('padding-',), 'background': ('background-',), 'inset': ('top', 'right', 'bottom', 'left')}


def copre(kd, kl):
    return kd == kl or (kd in SH and any(kl == p or (p.endswith('-') and kl.startswith(p)) for p in SH[kd]))


def sicura(d):  # una dichiarazione vincente che nessun browser scarta (con var() la cascata la tiene comunque)
    return 'var(' in d['v'] or not NUOVI.search(d['v'])


def analizza(testi):
    leg = {f: regole(testi[f]) for f in LEGACY}
    ds = {f: regole(testi[f]) for f in DS}
    via = {f: set() for f in testi}  # posizioni (a) delle dichiarazioni da togliere
    # 1. storico battuto dal design system
    idx = {}
    for f in DS:
        for r in ds[f]:
            if re.search(r'::?-(webkit|moz|ms)-', r['sel']): continue
            for s in r['sels']:
                idx.setdefault(s, []).append((r['ctx'], [d for d in r['decls'] if not d['imp'] and sicura(d)]))
    # 1b. anche da un selettore del design system più generale (trova di sicuro gli stessi elementi, vedi piu_generale);
    # indice per l'ultimo composto (le sue classi), per non confrontare tutto con tutto
    per_ultimo = {}
    for s, voci in idx.items():
        c = composti(s)
        if not c: continue
        chiavi = [x for x in c[-1][1] if x[0] in '.#'] or ['*']
        for k in chiavi: per_ultimo.setdefault(k, []).append((s, voci))
    def battuta(s, p, ctx_r):
        if any((ctx == () or ctx == ctx_r) and any(copre(x['p'], p) for x in dd) for ctx, dd in idx.get(s, [])): return True
        c = composti(s)
        if not c: return False
        cand = [v for k in c[-1][1] if k[0] in '.#' for v in per_ultimo.get(k, [])] + per_ultimo.get('*', [])
        return any(piu_generale(sd, s) and any((ctx == () or ctx == ctx_r) and any(copre(x['p'], p) for x in dd) for ctx, dd in voci) for sd, voci in cand)
    for f in LEGACY:
        for r in leg[f]:
            for d in r['decls']:
                if d['imp'] or d['p'].startswith('--'): continue
                if all(battuta(s, d['p'], r['ctx']) for s in r['sels']):
                    via[f].add(d['a'])
    # 2. ripetute nello stesso file (stessa lista di selettori, stesso contesto)
    for f, R in list(leg.items()) + list(ds.items()):
        per = {}
        for i, r in enumerate(R):
            per.setdefault((r['ctx'], ','.join(r['sels'])), []).append(r)
        for (ctx, key), rs in per.items():
            if re.search(r'::?-(webkit|moz|ms)-', key): continue
            seq = [(ri, d) for ri, r in enumerate(rs) for d in r['decls']]
            for n, (ri, d) in enumerate(seq):
                if d['p'].startswith('--'): continue
                for rj, e in seq[n + 1:]:
                    if e['p'] != d['p']: continue
                    if d['imp'] and not e['imp']: continue
                    if rj == ri and e['v'] != d['v']: continue  # ripiego voluto nella stessa regola
                    if rj != ri and not sicura(e): continue
                    via[f].add(d['a'])
                    break
    return leg, ds, via


def riscrivi(testo, R, togli):
    tagli = []  # (a, b, nuovo)
    regole_tolte = 0
    for r in R:
        resta = [d for d in r['decls'] if d['a'] not in togli]
        if len(resta) == len(r['decls']): continue
        if not resta:
            a, b = r['a'], r['b']
            # la riga intera se resta vuota
            la = testo.rfind('\n', 0, a) + 1
            lb = testo.find('\n', b)
            lb = len(testo) if lb < 0 else lb
            if not testo[la:a].strip() and not testo[b:lb].strip(): a, b = la, min(len(testo), lb + 1)
            tagli.append((a, b, ''))
            regole_tolte += 1
        else:
            # si taglia solo il pezzo della dichiarazione (con il suo «;»): la forma del resto non cambia
            for d in r['decls']:
                if d['a'] in togli: tagli.append((d['a'], d['b'], ''))
    for a, b, nuovo in sorted(tagli, reverse=True):
        testo = testo[:a] + nuovo + testo[b:]
    return testo, regole_tolte


if __name__ == '__main__':
    testi = {f: (ROOT / f).read_text() for f in LEGACY + DS}
    leg, ds, via = analizza(testi)
    rep = {}
    for f in testi:
        R = (leg if f in LEGACY else ds)[f]
        nuovo, rt = riscrivi(testi[f], R, via[f])
        rep[f] = {'dichiarazioni_tolte': len(via[f]), 'regole_tolte': rt, 'kb_prima': round(len(testi[f]) / 1024, 1), 'kb_dopo': round(len(nuovo) / 1024, 1)}
        if '--scrivi' in sys.argv and nuovo != testi[f]: (ROOT / f).write_text(nuovo)
    print(json.dumps(rep, indent=1, ensure_ascii=False))
    if '--controlla' in sys.argv and any(r['dichiarazioni_tolte'] for r in rep.values()): sys.exit(1)

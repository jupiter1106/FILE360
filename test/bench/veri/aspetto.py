"""Linee e fondi colorati di un Word contro il PDF, guardando le pagine disegnate (usato da misura.py).

linee  quota della lunghezza delle linee orizzontali del PDF (sotto testate e titoli, filetti, bordi) che nel Word c'è, alla stessa altezza
tinte  quota dei fondi colorati del PDF (fasce, celle, riquadri) che nel Word ha lo stesso colore nello stesso posto
posto  quota delle parole del PDF che nel Word stanno nella stessa pagina e nello stesso punto (entro 20 punti di lato e 30 in altezza):
       cala se due colonne diventano una sola o se il testo finisce sopra una figura
"""
import collections, pathlib, re, subprocess, tempfile

import numpy as np
from PIL import Image

DPI, PT = 144, 2  # pixel per punto


def disegna(pdf):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(['pdftoppm', '-r', str(DPI), str(pdf), f'{d}/p'], check=True, stderr=subprocess.DEVNULL)
        return [np.asarray(Image.open(f).convert('RGB')).astype(np.int16) for f in sorted(pathlib.Path(d).glob('p-*.ppm'))]


def linee(a, minima=36, stacco=22, d=6):
    """linee orizzontali sottili (fino a 2,5 pt) di almeno `minima` punti: (x0, x1, y) in punti. Il colore è diverso da quello subito
    sopra e subito sotto (`d` pixel) e non cambia lungo la linea: una riga di testo non passa"""
    H, W = a.shape[:2]
    su, giu = np.full((H, W), False), np.full((H, W), False)
    su[d:] = np.abs(a[d:] - a[:-d]).max(2) > stacco
    giu[:-d] = np.abs(a[:-d] - a[d:]).max(2) > stacco
    on = su & giu
    on[:, 1:] &= np.abs(a[:, 1:] - a[:, :-1]).max(2) < 30
    trovate = []
    for y in np.flatnonzero(on.sum(1) >= minima * PT):
        r = np.concatenate(([0], on[y].view(np.int8), [0]))
        v = np.diff(r)
        for x0, x1 in zip(np.flatnonzero(v == 1), np.flatnonzero(v == -1)):
            if x1 - x0 < 12 * PT:
                continue
            f = next((q for q in reversed(trovate) if y - q[3] <= 1 and min(q[1], x1) - max(q[0], x0) > 0.6 * min(q[1] - q[0], x1 - x0)), None)
            if f:
                f[0], f[1], f[3] = min(f[0], x0), max(f[1], x1), y
            else:
                trovate.append([x0, x1, y, y])
    # i tratti della stessa linea (tratteggi, celle vicine) valgono insieme
    out = []
    for x0, x1, y0, y1 in sorted(trovate, key=lambda q: (round(q[2] / 3), q[0])):
        u = next((q for q in out if abs(q[2] - y0) <= 2 and -2 <= x0 - q[1] < 4 * PT), None)
        if u:
            u[1] = max(u[1], x1)
        else:
            out.append([x0, x1, y0])
    return [(x0 / PT, x1 / PT, y / PT) for x0, x1, y in out if x1 - x0 >= minima * PT]


def resta(L, M, su=20):
    """per ogni linea di L la quota coperta da linee di M alla stessa altezza (fino a `su` punti più in alto o in basso)"""
    out = []
    for x0, x1, y in L:
        per_y = {}
        for a, b, z in M:
            if abs(z - y) <= su and b > x0 - 6 and a < x1 + 6:
                k = next((k for k in per_y if abs(k - z) < 1.5), z)
                per_y.setdefault(k, np.zeros(int(x1 - x0) + 14, bool))[max(0, int(a - x0 + 6)) : max(0, int(b - x0 + 6))] = True
        out.append(min(1, max((int(v.sum()) for v in per_y.values()), default=0) / (x1 - x0)))
    return out


def fondi(a, lato=4):
    """il colore di ogni quadretto di `lato` punti e se è una tinta piatta (almeno due terzi dei pixel dello stesso colore: non una foto né lettere)"""
    q = lato * PT
    h, w = a.shape[0] // q, a.shape[1] // q
    v = a[: h * q, : w * q].reshape(h, q, w, q, 3).transpose(0, 2, 1, 3, 4).reshape(h, w, q * q, 3)
    m = np.median(v, axis=2)
    return m, (np.abs(v - m[:, :, None]).max(3) < 10).mean(2) > 0.66


def scritte(pdf):
    """le righe da riempire fatte di trattini bassi sono testo, non linee: per pagina (x0, x1, y0, y1)"""
    t = subprocess.run(['pdftotext', '-bbox', str(pdf), '-'], capture_output=True, text=True).stdout
    return [
        [tuple(map(float, (x0, x1, y0, y1))) for x0, y0, x1, y1 in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">[^<]*___', p)]
        for p in t.split('<page ')[1:]
    ]


def posto(pdf, pdf_word, dx=20, dy=30):
    def leggi(f):
        t = subprocess.run(['pdftotext', '-bbox', str(f), '-'], capture_output=True, text=True).stdout
        for p in t.split('<page ')[1:]:
            dove = collections.defaultdict(list)
            for x0, y0, x1, y1, w in re.findall(r'<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([^<]*)', p):
                if w := re.sub(r'\W', '', w).lower():
                    dove[w].append((float(x0), (float(y0) + float(y1)) / 2))
            yield dove

    n = bene = 0
    pagine = []
    A, B = list(leggi(pdf)), list(leggi(pdf_word))
    for i, a in enumerate(A):
        b = B[i] if i < len(B) else {}
        k = t = 0
        for w, ps in a.items():
            liberi = list(b.get(w, []))
            t += len(ps)
            for x, y in ps:
                q = min((q for q in liberi if abs(q[0] - x) <= dx and abs(q[1] - y) <= dy), key=lambda q: abs(q[0] - x) + abs(q[1] - y), default=None)
                if q:
                    liberi.remove(q)
                    k += 1
        n, bene = n + t, bene + k
        pagine.append(k / t if t else None)
    return bene / n if n > 20 else None, pagine


def misura(pdf, pdf_word):
    L = N = T = S = 0
    perse = []
    A, B, trattini = disegna(pdf), disegna(pdf_word), scritte(pdf)
    for i, a in enumerate(A):
        if i >= len(B):
            break
        b = B[i]
        l = [(x0, x1, y) for x0, x1, y in linee(a) if not any(u < (x0 + x1) / 2 < v and p < y < q + 2 for u, v, p, q in trattini[i])]
        for (x0, x1, y), r in zip(l, resta(l, linee(b, 20, 12) + linee(b, 20, 12, 3))):
            L += x1 - x0
            N += (x1 - x0) * r
            if r < 0.7:
                perse.append((i + 1, round(x0), round(x1), round(y), round(float(r), 2)))
        (fa, piatto), (fb, _) = fondi(a), fondi(b)
        h, w = min(fa.shape[0], fb.shape[0]), min(fa.shape[1], fb.shape[1])
        fa, fb = fa[:h, :w], fb[:h, :w]
        tinta = (fa.min(2) < 246) & piatto[:h, :w]
        ok = np.zeros((h, w), bool)
        for dy in range(-2, 3):
            for dx in range(-1, 2):
                ok |= np.abs(np.roll(fb, (dy, dx), (0, 1)) - fa).max(2) < 24
        T += int(tinta.sum())
        S += int((tinta & ok).sum())
    return {'linee': float(N / L) if L > 40 else None, 'tinte': S / T if T > 40 else None, 'posto': posto(pdf, pdf_word)[0], 'perse': perse}


if __name__ == '__main__':
    import concurrent.futures, sys
    esiti, prove = map(pathlib.Path, sys.argv[1:3])
    F = sorted((esiti / 'pdf-da-word').glob('word-*.pdf'))
    with concurrent.futures.ProcessPoolExecutor(4) as ex:
        R = list(ex.map(misura, [prove / f.name for f in F], F))
    for f, r in zip(F, R):
        v = lambda x: '—' if x is None else f'{x * 100:.0f}'
        print(f"{f.stem[5:]:36}{v(r['linee']):>6}{v(r['tinte']):>6}{v(r['posto']):>6}  {len(r['perse'])} perse {r['perse'][:9]}")
    for k in ('linee', 'tinte', 'posto'):
        x = [r[k] for r in R if r[k] is not None]
        print(k, 'media', round(100 * sum(x) / len(x), 1), 'su', len(x), 'documenti; sotto il 90%:', sum(q < .9 for q in x))

#!/usr/bin/env python3
"""Dopo una pubblicazione: il sito servito da Vercel è identico a dist/sito/ compilato qui (stesso commit)? Pagina, ogni file in assets/ e intestazione CSP,
e la mappa stradale (fuori da git, scaricata da Vercel): 30 file a caso dell'elenco dati/mappa/mappa.json, con le impronte.

Uso: python3 tools/verifica_live.py [https://file360.vercel.app]
Esce con 0 solo se tutto coincide. Un vercel.json dimenticato nel commit si vede qui: la CSP servita non ha le impronte
dei moduli nuovi e il browser li blocca.
"""
import hashlib, json, pathlib, re, sys, urllib.request, random
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://file360.vercel.app').rstrip('/')
SITO = ROOT / 'dist' / 'sito'  # Vercel compila lo stesso commit (tools/vercel-build.sh): deve dare gli stessi file


def scarica(percorso):
    r = urllib.request.urlopen(urllib.request.Request(f'{BASE}/{percorso}?v={random.randrange(1 << 30)}', headers={'Cache-Control': 'no-cache'}), timeout=60)
    return r.read(), r.headers


def main():
    if not (SITO / 'index.html').is_file(): print('manca dist/sito: prima `python3 build.py --sito`'); return 2
    sbagli = []
    corpo, intest = scarica('')
    if corpo != (SITO / 'index.html').read_bytes(): sbagli.append('la pagina iniziale è diversa da dist/sito/index.html (build di Vercel diversa da quella locale, o commit diverso?)')
    # CSP: le impronte servite devono essere esattamente quelle di dist/sito/_headers (che vercel.json riporta)
    locali = set(re.findall(r"sha256-[A-Za-z0-9+/=]+", next((l for l in (SITO / '_headers').read_text('utf-8').splitlines() if 'Content-Security-Policy' in l), '')))
    servite = set(re.findall(r"sha256-[A-Za-z0-9+/=]+", intest.get('Content-Security-Policy', '')))
    if locali != servite:
        sbagli.append(f'CSP servita diversa da dist/sito/_headers: mancano {len(locali - servite)} impronte, {len(servite - locali)} in più (vercel.json è nel commit?)')
    file = sorted(p for p in (SITO / 'assets').rglob('*') if p.is_file())
    def uguale(p):
        rel = p.relative_to(SITO).as_posix()
        try: return rel, hashlib.sha256(scarica(rel)[0]).digest() == hashlib.sha256(p.read_bytes()).digest()
        except Exception as e: return rel, False
    with ThreadPoolExecutor(8) as pool:
        diversi = [rel for rel, ok in pool.map(uguale, file) if not ok]
    if diversi: sbagli.append(f'{len(diversi)} file diversi o mancanti, per esempio {", ".join(diversi[:3])}')
    elenco = json.loads((ROOT / 'dati' / 'mappa' / 'mappa.json').read_text(encoding='utf-8'))['file']
    prova = random.sample(sorted(elenco), min(30, len(elenco)))
    def mappa_uguale(rel):
        try: return rel, hashlib.sha256(scarica(f'mappa/{rel}')[0]).hexdigest() == elenco[rel]['sha256']
        except Exception: return rel, False
    with ThreadPoolExecutor(8) as pool:
        mappa_diversi = [rel for rel, ok in pool.map(mappa_uguale, prova) if not ok]
    if mappa_diversi: sbagli.append(f'mappa: {len(mappa_diversi)} file su {len(prova)} diversi o mancanti, per esempio {", ".join(mappa_diversi[:3])}')
    if sbagli:
        print('SITO NON ALLINEATO:\n- ' + '\n- '.join(sbagli)); return 1
    print(f'sito allineato: pagina, {len(file)} file e CSP ({len(servite)} impronte) identici a dist/sito/, {len(prova)} file della mappa identici all\'elenco'); return 0


if __name__ == '__main__':
    sys.exit(main())

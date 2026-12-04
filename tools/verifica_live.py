#!/usr/bin/env python3
"""Dopo una pubblicazione: il sito servito da Vercel è identico a sito/? Pagina, ogni file in assets/ e intestazione CSP.

Uso: python3 tools/verifica_live.py [https://file360.vercel.app]
Esce con 0 solo se tutto coincide. Un vercel.json dimenticato nel commit si vede qui: la CSP servita non ha le impronte
dei moduli nuovi e il browser li blocca.
"""
import hashlib, pathlib, re, sys, urllib.request, random
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://file360.vercel.app').rstrip('/')
SITO = ROOT / 'sito'


def scarica(percorso):
    r = urllib.request.urlopen(urllib.request.Request(f'{BASE}/{percorso}?v={random.randrange(1 << 30)}', headers={'Cache-Control': 'no-cache'}), timeout=60)
    return r.read(), r.headers


def main():
    sbagli = []
    corpo, intest = scarica('')
    if corpo != (SITO / 'index.html').read_bytes(): sbagli.append('la pagina iniziale è diversa da sito/index.html')
    # CSP: le impronte servite devono essere esattamente quelle di sito/_headers (che vercel.json riporta)
    locali = set(re.findall(r"sha256-[A-Za-z0-9+/=]+", next((l for l in (SITO / '_headers').read_text('utf-8').splitlines() if 'Content-Security-Policy' in l), '')))
    servite = set(re.findall(r"sha256-[A-Za-z0-9+/=]+", intest.get('Content-Security-Policy', '')))
    if locali != servite:
        sbagli.append(f'CSP servita diversa da sito/_headers: mancano {len(locali - servite)} impronte, {len(servite - locali)} in più (vercel.json è nel commit?)')
    file = sorted(p for p in (SITO / 'assets').rglob('*') if p.is_file())
    def uguale(p):
        rel = p.relative_to(SITO).as_posix()
        try: return rel, hashlib.sha256(scarica(rel)[0]).digest() == hashlib.sha256(p.read_bytes()).digest()
        except Exception as e: return rel, False
    with ThreadPoolExecutor(8) as pool:
        diversi = [rel for rel, ok in pool.map(uguale, file) if not ok]
    if diversi: sbagli.append(f'{len(diversi)} file diversi o mancanti, per esempio {", ".join(diversi[:3])}')
    if sbagli:
        print('SITO NON ALLINEATO:\n- ' + '\n- '.join(sbagli)); return 1
    print(f'sito allineato: pagina, {len(file)} file e CSP ({len(servite)} impronte) identici a sito/'); return 0


if __name__ == '__main__':
    sys.exit(main())

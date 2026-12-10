#!/usr/bin/env python3
"""Controllo: ogni strumento (TOOLS) usa un'icona che esiste nel set (ICONS). Un nome sbagliato non dà errori ma
lascia la casella vuota nella home e nel menu: per questo serve un controllo esplicito. Il set è in src/app/icone.js,
gli strumenti ovunque in src («icon: 'nome'»). Se uno dei due elenchi è vuoto il controllo fallisce: vuol dire che il
codice si è spostato e il controllo non sta più guardando nulla."""
import re, pathlib, sys
SRC = pathlib.Path(__file__).resolve().parent.parent / 'src'
icone = set(re.findall(r"^[ \t]+'?([a-z0-9-]+)'?:\s*'<", (SRC / 'app' / 'icone.js').read_text(encoding='utf-8'), re.M))
usate = set()
for f in SRC.rglob('*.js'):
    if 'vendor' not in f.parts and 'dati' not in f.parts:
        usate |= set(re.findall(r"\bicon: '([a-z0-9-]+)'", f.read_text(encoding='utf-8')))
manca = sorted(usate - icone)
if not icone or not usate:
    print(f'controllo a vuoto: {len(usate)} icone usate, {len(icone)} nel set (il codice si è spostato? aggiorna tools/icone.py)')
    sys.exit(1)
print(f'{len(usate)} icone usate dagli strumenti, {len(icone)} nel set' + (f'; mancano: {", ".join(manca)}' if manca else ': tutte presenti'))
sys.exit(1 if manca else 0)

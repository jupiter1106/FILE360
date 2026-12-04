#!/usr/bin/env python3
"""File di prova per lo strumento ZIP (contenuti inventati, nessun dato personale).
Uso: python3 test/make_zip.py <cartella>
Crea:
  Pratica-prova/           cartella da mettere in ZIP (testi, «foto» casuali, un PDF, file di sistema da escludere);
                           nomi senza accenti: il caricamento di cartelle di Playwright non legge i percorsi accentati
                           (gli accenti si provano a parte, con file creati nella pagina)
  grande.zip               ~110 MB: file casuali da 20 MB (salvati), testi compressi, cartelle, file del Mac (__MACOSX)
  protetto-aes.zip         AES-256 (7-Zip), password «Prova-2026»
  protetto-zc.zip          ZipCrypto (zip -P), password «Prova-2026»
"""
import os, sys, random, shutil, subprocess, zipfile, pathlib

D = pathlib.Path(sys.argv[1]); D.mkdir(parents=True, exist_ok=True)
random.seed(360)
ROOT = pathlib.Path(__file__).resolve().parent
PDF = ROOT / 'fixtures' / 'contratto.pdf'
rb = lambda n: random.randbytes(n)
testo = lambda n, parola='verbale': ''.join(f'Riga {i}: {parola} di prova per la compressione, sempre uguale. ' for i in range(n))

# 1. la cartella
P = D / 'Pratica-prova'
if P.exists(): shutil.rmtree(P)
(P / 'Foto').mkdir(parents=True); (P / 'Documenti' / 'Allegati').mkdir(parents=True)
(P / 'relazione.txt').write_text(testo(20000), 'utf-8')                       # ~1,6 MB, si comprime molto
(P / 'dati.csv').write_text('\n'.join(f'{i};{i*7%13};prova' for i in range(60000)), 'utf-8')
(P / 'Foto' / 'scatto 1.jpg').write_bytes(rb(1_200_000))                   # «foto»: casuali, non si comprimono
(P / 'Foto' / 'scatto 2.jpg').write_bytes(rb(900_000))
(P / 'Documenti' / 'contratto.pdf').write_bytes(PDF.read_bytes())
(P / 'Documenti' / 'Allegati' / 'nota.txt').write_text('Accenti e simboli nel nome. ' * 200, 'utf-8')
(P / '.DS_Store').write_bytes(b'\0\0\0\1Bud1' + rb(2000))                    # file di sistema: da lasciare fuori
(P / 'Foto' / 'Thumbs.db').write_bytes(rb(3000))

# 2. lo ZIP grande
with zipfile.ZipFile(D / 'grande.zip', 'w') as z:
    for i in range(1, 6):
        z.writestr(zipfile.ZipInfo(f'Archivio/video/clip {i}.mp4', (2025, 3, i, 10, 0, 0)), rb(20_000_000), compress_type=zipfile.ZIP_STORED)
    for i in range(1, 31):
        z.writestr(zipfile.ZipInfo(f'Archivio/testi/capitolo {i:02d}.txt', (2025, 4, 1, 9, 0, 0)), testo(3000, f'capitolo {i}'), compress_type=zipfile.ZIP_DEFLATED)
    z.writestr(zipfile.ZipInfo('Archivio/Documenti/contratto.pdf', (2025, 5, 2, 8, 30, 0)), PDF.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    z.writestr(zipfile.ZipInfo('Archivio/vuota/'), b'')
    z.writestr('__MACOSX/Archivio/._contratto.pdf', rb(300))
    z.writestr('Archivio/.DS_Store', rb(500))

# 3. ZIP protetti da altri programmi
S = D / '_sorgente'
if S.exists(): shutil.rmtree(S)
(S / 'riservato').mkdir(parents=True)
(S / 'riservato' / 'contratto.pdf').write_bytes(PDF.read_bytes())
(S / 'riservato' / 'appunti.txt').write_text(testo(4000, 'appunto'), 'utf-8')
(S / 'riservato' / 'tabella.bin').write_bytes(rb(700_000))
for f in ['protetto-aes.zip', 'protetto-zc.zip']:
    if (D / f).exists(): (D / f).unlink()
subprocess.run(['7z', 'a', '-tzip', '-pProva-2026', '-mem=AES256', '-bd', '-bso0', str(D / 'protetto-aes.zip'), 'riservato'], cwd=S, check=True)
subprocess.run(['zip', '-qr', '-P', 'Prova-2026', str(D / 'protetto-zc.zip'), 'riservato'], cwd=S, check=True)
print('pronti in', D)

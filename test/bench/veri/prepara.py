#!/usr/bin/env python3
"""Documenti veri e pubblici per veri_bench.js: li scarica dagli indirizzi di elenco.json, controlla l'impronta, ne prende
le pagine indicate e rifà le scansioni. Nel repository stanno solo gli indirizzi: i documenti restano di chi li pubblica.
Uso: python3 test/bench/veri/prepara.py [cartella]   (predefinita ~/.cache/file360-veri)
"""
import concurrent.futures, hashlib, io, json, pathlib, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter
from pypdf import PdfReader, PdfWriter

QUI = pathlib.Path(__file__).parent
DOVE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '~/.cache/file360-veri').expanduser()
ELENCO = json.loads((QUI / 'elenco.json').read_text())


def pagine(testo):
    for parte in testo.split(','):
        a, _, b = parte.partition('-')
        yield from range(int(a), int(b or a) + 1)


def scarica(voce):
    nome, d = voce
    f = DOVE / 'originali' / f'{nome}.pdf'
    if not f.exists():
        subprocess.run(['curl', '-fsSL', '-m', '120', '--retry', '2', '-A', 'Mozilla/5.0', '-o', str(f), d['url']], check=False)
    # un sito che chiede una verifica risponde con niente o con una pagina web: non è il documento, si salta e si riprova la volta dopo
    if f.exists() and b'%PDF-' not in f.read_bytes()[:1024]:
        f.unlink()
    if not f.exists():
        return f'{nome}: non scaricato'
    if hashlib.sha256(f.read_bytes()).hexdigest() != d['sha256']:
        return f'{nome}: è cambiato rispetto all’impronta di elenco.json'


def nome_prova(p):
    return f"{p['strumento']}-{p['documento']}-{p['pagine'].replace(',', '_')}"


def scansiona(pdf, pagina, come):
    """la pagina stampata e ripassata allo scanner: storta di mezzo grado, sfocata, con rumore; «fotocopia» è in bianco e nero"""
    png = subprocess.run(['pdftoppm', '-r', '200', '-f', str(pagina), '-l', str(pagina), '-gray', '-png', str(pdf)], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(png)).convert('L').rotate(0.5 if come == 'ufficio' else -0.7, Image.BICUBIC, fillcolor=255)
    im = im.filter(ImageFilter.GaussianBlur(0.7 if come == 'ufficio' else 0.9))
    a = np.asarray(im).astype(np.int16) + np.random.default_rng(7).normal(0, 9 if come == 'ufficio' else 26, im.size[::-1]).astype(np.int16)
    a = np.clip(a * 0.86 + 22, 0, 255).astype(np.uint8)
    return Image.fromarray(a) if come == 'ufficio' else Image.fromarray(a).point(lambda v: 255 if v > 150 else 0).convert('1')


def ritaglia(p):
    f, o = DOVE / 'prove' / f'{nome_prova(p)}.pdf', DOVE / 'originali' / f"{p['documento']}.pdf"
    if f.exists() or not o.exists():
        return
    if p.get('come', 'scansione') != 'scansione':
        im = scansiona(o, int(p['pagine']), p['come'])
        im.save(f, 'PDF', resolution=200, **({'quality': 62} if im.mode == 'L' else {}))
        return
    r, w = PdfReader(o), PdfWriter()
    for n in pagine(p['pagine']):
        w.add_page(r.pages[n - 1])
    w.write(f)


if __name__ == '__main__':
    for c in ('originali', 'prove'):
        (DOVE / c).mkdir(parents=True, exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        avvisi = [a for a in ex.map(scarica, ELENCO['documenti'].items()) if a]
        list(ex.map(ritaglia, ELENCO['prove']))
    print(f"{len(ELENCO['documenti'])} documenti, {len(list((DOVE / 'prove').glob('*.pdf')))} prove su {len(ELENCO['prove'])} in {DOVE}")
    print('\n'.join(avvisi))

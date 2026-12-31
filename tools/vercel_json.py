#!/usr/bin/env python3
"""vercel.json dalla cartella del sito compilato: le stesse intestazioni di sicurezza e gli stessi rinvii scritti dalla
build in dist/sito/_headers e dist/sito/_redirects. Il sito compilato non sta in git (valutazione del 17/12/2026, gruppo
4.1): Vercel lo compila da sé con tools/vercel-build.sh e pubblica dist/sito. vercel.json resta in git perché Vercel lo
legge prima della build. La CSP porta le impronte degli script in linea, che sono sempre uguali (gli indirizzi dei file
stanno in un blocco di dati, tools/sitegen.py): va rigenerato solo se cambiano quegli script, la CSP o i rinvii. Se non è allineato, `--controlla` (in vercel-build.sh e nei controlli di
GitHub) fa fallire la build e resta pubblicata la versione precedente.
Uso: python3 tools/vercel_json.py [cartella del sito, predefinita: dist/sito] [--controlla]"""
import json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
arg = [a for a in sys.argv[1:] if not a.startswith('--')]
controlla = '--controlla' in sys.argv
sito = pathlib.Path(arg[0]) if arg else ROOT / 'dist' / 'sito'
regole, cur = [], None
for riga in (sito / '_headers').read_text(encoding='utf-8').splitlines():
    if not riga.strip(): continue
    if not riga.startswith(' '):
        src = riga.strip()
        src = '/(.*)' if src == '/*' else src.replace('/*', '/(.*)')
        cur = {'source': src, 'headers': []}; regole.append(cur)
    else:
        k, v = riga.strip().split(':', 1); cur['headers'].append({'key': k.strip(), 'value': v.strip()})
rinvii = []
for riga in (sito / '_redirects').read_text(encoding='utf-8').splitlines():
    p = riga.split()
    if len(p) >= 2: rinvii.append({'source': p[0], 'destination': p[1], 'permanent': (p[2] if len(p) > 2 else '301') in ('301', '308')})
cfg = {'$schema': 'https://openapi.vercel.sh/vercel.json', 'framework': None, 'installCommand': 'npm ci --include=dev --no-audit --no-fund',
       'buildCommand': 'bash tools/vercel-build.sh', 'outputDirectory': 'dist/sito', 'trailingSlash': True, 'headers': regole, 'redirects': rinvii}
testo = json.dumps(cfg, ensure_ascii=False, indent=2) + '\n'
dest = ROOT / 'vercel.json'
if controlla:
    if dest.read_text(encoding='utf-8') != testo:
        print('vercel.json NON allineato alla build: rigeneralo con `python3 tools/vercel_json.py` e mettilo nel commit'); sys.exit(1)
    print('vercel.json allineato alla build:', len(regole), 'regole di intestazioni,', len(rinvii), 'rinvii'); sys.exit(0)
dest.write_text(testo, encoding='utf-8')
print('vercel.json:', len(regole), 'regole di intestazioni,', len(rinvii), 'rinvii; Vercel compila e pubblica dist/sito/')

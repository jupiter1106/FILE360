#!/usr/bin/env bash
# Batteria completa prima di ogni pubblicazione: build, suite, banchi, stress, revisione.
# Uso: bash tools/batteria.sh [cartella dei log]   (predefinita: /tmp/batteria)
# Ultima riga: «BATTERIA VERDE» oppure «BATTERIA ROSSA: <prove fallite>». Esce con 0 solo se è tutto verde.
cd "$(dirname "$0")/.."
OUT=${1:-/tmp/batteria}; mkdir -p "$OUT"
ROSSE=()
segna() { if [ "$2" != 0 ]; then ROSSE+=("$1"); echo "✗ $1 (uscita $2, log in $OUT/$1.log)"; else echo "✓ $1"; fi; }

python3 build.py > "$OUT/build.log" 2>&1; segna build $?
python3 build.py --netlify > "$OUT/build-sito.log" 2>&1; segna build-sito $?
python3 - > "$OUT/sequenze.log" 2>&1 <<'PY'
import re, sys, pathlib
# dentro i <script> eseguibili non devono comparire «<!--» né «</script» (solo la chiusura del tag stesso)
cattivi = 0
for f in [pathlib.Path('dist/file360.html'), *pathlib.Path('dist/netlify').rglob('*.js'), *pathlib.Path('src').rglob('*.js')]:
    t = f.read_text('utf-8', 'replace')
    corpi = [m.group(1) for m in re.finditer(r'<script\b[^>]*>(.*?)</script>', t, re.S)] if f.suffix == '.html' else [t]
    for c in corpi:
        if '<!--' in c or re.search(r'</script', c, re.I): cattivi += 1; print('sequenza vietata in', f)
sys.exit(1 if cattivi else 0)
PY
segna sequenze-vietate $?
python3 tools/tokens.py > "$OUT/tokens.log" 2>&1; segna tokens $?

for t in ui pro novita scoperta csp pwa search rete perf scene segnala schermo firme telefono zip; do
  timeout 3600 node "test/suite/$t.test.js" > "$OUT/$t.log" 2>&1; segna "$t" $?
done
PONTE=1 timeout 900 node test/suite/rete.test.js > "$OUT/ponte.log" 2>&1; segna ponte $?
node --test test/rete_core.test.mjs test/rete_vercel.test.mjs > "$OUT/core.log" 2>&1; segna core $?
for b in vendite_bench incassi_autentica_bench rilevaai_bench leggicontratto_bench; do
  timeout 1800 node "test/bench/$b.js" > "$OUT/$b.log" 2>&1; segna "$b" $?
done
timeout 2400 node test/stress/rete_stress.js > "$OUT/rete_stress.log" 2>&1; segna rete_stress $?
timeout 2400 node test/stress/testo_sporco.js > "$OUT/testo_sporco.log" 2>&1; segna testo_sporco $?
timeout 1800 node test/revisione_24.js > "$OUT/revisione.log" 2>&1; r=$?
grep -q "tutti superati" "$OUT/revisione.log" || r=1; segna revisione $r

if [ ${#ROSSE[@]} = 0 ]; then echo "BATTERIA VERDE"; exit 0; fi
echo "BATTERIA ROSSA: ${ROSSE[*]}"; exit 1

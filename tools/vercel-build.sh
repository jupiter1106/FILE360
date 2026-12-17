#!/usr/bin/env bash
# Build su Vercel (comando di build in vercel.json, gruppo 4.1 della valutazione del 17/12/2026): il sito compilato non
# sta più in git. Vercel ha già fatto `npm ci`; qui installa i pacchetti Python della build, compila dist/sito,
# controlla che vercel.json (letto da Vercel prima della build) abbia le intestazioni di questa build e scarica la
# mappa stradale (tools/mappa.mjs). Se un passo fallisce, la build fallisce e resta pubblicata la versione precedente.
set -euo pipefail
cd "$(dirname "$0")/.."
# Python 3.10 o più recente (le versioni fissate di Pillow lo chiedono): il python3 di Amazon Linux 2023 è il 3.9
PY=""
for v in 3.15 3.14 3.13 3.12 3.11 3.10 3; do
  if command -v "python$v" >/dev/null && "python$v" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then PY="python$v"; break; fi
done
if [ -z "$PY" ]; then
  echo "nessun Python ≥ 3.10: lo installo con dnf"
  dnf install -y -q python3.12 python3.12-pip >/dev/null && PY=python3.12
fi
echo "Python della build: $PY ($("$PY" -V 2>&1))"
if "$PY" -m venv /tmp/py-build >/dev/null 2>&1; then PY=/tmp/py-build/bin/python
else "$PY" -m ensurepip --user >/dev/null 2>&1 || true
fi
"$PY" -m pip install --quiet --disable-pip-version-check -r tools/requisiti-build.txt
"$PY" -V; node -v
"$PY" build.py --sito
"$PY" tools/vercel_json.py dist/sito --controlla
node tools/mappa.mjs scarica dist/sito/mappa

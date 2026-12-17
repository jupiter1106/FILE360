#!/usr/bin/env bash
# Build su Vercel (comando di build in vercel.json, gruppo 4.1 della valutazione del 17/12/2026): il sito compilato non
# sta più in git. Vercel ha già fatto `npm ci`; qui installa i pacchetti Python della build, compila dist/sito,
# controlla che vercel.json (letto da Vercel prima della build) abbia le intestazioni di questa build e scarica la
# mappa stradale (tools/mappa.mjs). Se un passo fallisce, la build fallisce e resta pubblicata la versione precedente.
set -euo pipefail
cd "$(dirname "$0")/.."
PY=python3
if python3 -m venv /tmp/py-build >/dev/null 2>&1; then PY=/tmp/py-build/bin/python
else python3 -m ensurepip --user >/dev/null 2>&1 || true
fi
"$PY" -m pip install --quiet --disable-pip-version-check -r tools/requisiti-build.txt
"$PY" -V; node -v
"$PY" build.py --sito
"$PY" tools/vercel_json.py dist/sito --controlla
node tools/mappa.mjs scarica dist/sito/mappa

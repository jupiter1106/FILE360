#!/usr/bin/env bash
# Build su Vercel (comando di build in vercel.json, gruppo 4.1 della valutazione del 17/12/2026): il sito compilato non
# sta più in git. Vercel ha già fatto `npm ci`; qui installa i pacchetti Python della build, compila dist/sito,
# controlla che vercel.json (letto da Vercel prima della build) abbia le intestazioni di questa build e scarica la
# mappa stradale (tools/mappa.mjs). Se un passo fallisce, la build fallisce e resta pubblicata la versione precedente.
set -euo pipefail
cd "$(dirname "$0")/.."
# Python con lo zlib classico: la build comprime con gzip e i file devono venire identici a quelli compilati in locale
# e nei controlli di GitHub (impronte, CSP, verifica_live). Il Python di Amazon Linux 2023 (base di Vercel) è il 3.9
# e usa zlib-ng, che comprime in modo diverso: si usa allora il Python 3.13 di uv, che ha il suo zlib.
zlib_ok() { "$1" -c 'import sys, zlib; sys.exit(sys.version_info < (3, 10) or "ng" in zlib.ZLIB_RUNTIME_VERSION)' 2>/dev/null; }
PY=""
for v in 3.13 3.12 3; do if command -v "python$v" >/dev/null && zlib_ok "python$v"; then PY="python$v"; break; fi; done
if [ -z "$PY" ]; then
  export PATH="$HOME/.local/bin:$PATH"
  command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | env UV_NO_MODIFY_PATH=1 sh >/dev/null
  uv venv -q --python 3.13 /tmp/py-build
  PY=/tmp/py-build/bin/python
  zlib_ok "$PY" || { echo "ERRORE: nessun Python con lo zlib classico"; exit 1; }
  uv pip install -q --python "$PY" -r tools/requisiti-build.txt
else
  "$PY" -m venv /tmp/py-build && PY=/tmp/py-build/bin/python
  "$PY" -m pip install --quiet --disable-pip-version-check -r tools/requisiti-build.txt
fi
echo "Python della build: $("$PY" -V 2>&1), zlib $("$PY" -c 'import zlib; print(zlib.ZLIB_RUNTIME_VERSION)')"
node -v
# le pagine per strumento si scrivono aprendole in un browser senza finestra (tools/prerender.js): Playwright alla
# stessa versione dei controlli di GitHub, solo il Chromium senza finestra, e le sue librerie di sistema
PW=1.63.0
if ! node -e "process.exit(require('playwright/package.json').version === '$PW' ? 0 : 1)" 2>/dev/null; then
  npm install --no-save --no-audit --no-fund "playwright@$PW"
fi
if command -v dnf >/dev/null; then
  dnf install -y -q nss nspr atk at-spi2-atk cups-libs libdrm libxkbcommon libXcomposite libXdamage libXrandr \
    libXfixes libXext libX11 libxcb mesa-libgbm pango cairo alsa-lib >/dev/null
fi
npx --no-install playwright install chromium --only-shell
"$PY" build.py --sito
"$PY" tools/vercel_json.py dist/sito --controlla
node tools/mappa.mjs scarica dist/sito/mappa

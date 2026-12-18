#!/usr/bin/env bash
# Build di main da usare come base di confronto per le prove dei tempi (test/suite/perf.test.js).
# Uso: PERF_BASE=$(bash tools/base-main.sh) bash tools/batteria.sh …   (stampa il percorso di file360.html di main)
# Su macchine lente le soglie fisse dei tempi sono rosse anche su main: con la base la prova dice se il ramo è peggiorato.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=${BASE_DIR:-/tmp/file360-base-main}
git fetch -q origin main
rev=$(git rev-parse FETCH_HEAD)
if [ ! -f "$dir/.rev" ] || [ "$(cat "$dir/.rev")" != "$rev" ] || [ ! -f "$dir/dist/file360.html" ]; then
  git worktree remove --force "$dir" 2>/dev/null || rm -rf "$dir"
  git worktree add -q --detach "$dir" "$rev"
  ln -s "$PWD/node_modules" "$dir/node_modules"   # stesse dipendenze del ramo (package-lock di solito uguale)
  py=$(command -v /tmp/venv/bin/python || command -v python3)
  (cd "$dir" && "$py" build.py >&2)
  echo "$rev" > "$dir/.rev"
fi
echo "$dir/dist/file360.html"

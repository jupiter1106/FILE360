#!/usr/bin/env bash
# Batteria completa prima di ogni pubblicazione: build, suite, banchi, stress, revisione (in parallelo, vedi batteria.py).
# Uso: bash tools/batteria.sh [cartella dei log] [--paralleli N] [--senza-base] [--mirata prova …]   (cartella predefinita: /tmp/batteria)
# Ultima riga: «BATTERIA VERDE…» oppure «BATTERIA ROSSA: <prove fallite>». Esce con 0 solo se è tutto verde.
cd "$(dirname "$0")/.."
exec python3 tools/batteria.py "$@"

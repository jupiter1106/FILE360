#!/usr/bin/env bash
# Prepara una macchina nuova (per esempio l'ambiente cloud di Claude Code) per la build e la batteria completa
# (gruppo 4.2 della valutazione del 17/12/2026). Si può rilanciare: salta ciò che c'è già.
#   - dipendenze npm (npm ci, solo se package-lock.json è cambiato)
#   - pacchetti Python della build (tools/requisiti-build.txt) e delle prove (pyzipper)
#   - 7-Zip (comando 7z: prove zip e cartella) e PowerShell 7 (pwsh: prova del tasto destro di Windows),
#     scaricati dalle release ufficiali su GitHub se mancano
# Uso: bash tools/prepara-ambiente.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="$HOME/.local/bin"; mkdir -p "$BIN"
case ":$PATH:" in *":$BIN:"*) ;; *) export PATH="$BIN:$PATH" ;; esac

impronta=node_modules/.prepara-ambiente.sha256
if ! sha256sum --check --status "$impronta" 2>/dev/null; then
  rm -f "$impronta"
  npm ci --include=dev --no-audit --no-fund
  sha256sum package.json package-lock.json > "$impronta"
fi

pyimp="$(python3 -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')/.file360-prepara.sha256"
if ! sha256sum --check --status "$pyimp" 2>/dev/null; then
  rm -f "$pyimp"
  python3 -m pip install --quiet --disable-pip-version-check -r tools/requisiti-build.txt pyzipper==0.4.0 \
    || python3 -m pip install --quiet --disable-pip-version-check --break-system-packages -r tools/requisiti-build.txt pyzipper==0.4.0
  sha256sum tools/requisiti-build.txt tools/prepara-ambiente.sh > "$pyimp" 2>/dev/null || rm -f "$pyimp"
fi

if ! command -v 7z >/dev/null; then
  t="$(mktemp -d)"
  curl -fsSL https://github.com/ip7z/7zip/releases/download/25.01/7z2501-linux-x64.tar.xz -o "$t/7z.tar.xz"
  tar -xJf "$t/7z.tar.xz" -C "$t" 7zz && install -m 755 "$t/7zz" "$BIN/7z"; rm -rf "$t"
fi

PW="$HOME/.cache/pwsh"
if ! command -v pwsh >/dev/null && [ ! -x "$PW/pwsh" ]; then
  t="$(mktemp -d)"; mkdir -p "$PW"
  curl -fsSL https://github.com/PowerShell/PowerShell/releases/download/v7.5.4/powershell-7.5.4-linux-x64.tar.gz -o "$t/pwsh.tgz"
  tar -xzf "$t/pwsh.tgz" -C "$PW" && chmod +x "$PW/pwsh"; rm -rf "$t"
fi
ln -sf "$PW/pwsh" "$BIN/pwsh" 2>/dev/null || true

echo "ambiente pronto: $(node -v), $(python3 -V), 7z $(7z i 2>/dev/null | sed -n 2p | awk '{print $3}'), pwsh $("$BIN/pwsh" -v 2>/dev/null | awk '{print $2}')"

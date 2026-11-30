#!/bin/sh
# Arranque completo: Chrome de depuración + servidor + panel.
set -eu

BASE="$(cd "$(dirname "$0")/.." && pwd)"

"$BASE/scripts/abrir-chrome.sh" "https://www.facebook.com/" || {
  notify-send "FB Publisher" "No se pudo abrir Chrome de depuración" 2>/dev/null || true
  exit 1
}

"$BASE/scripts/iniciar.sh" || {
  notify-send "FB Publisher" "No se pudo iniciar el publicador" 2>/dev/null || true
  exit 1
}

sleep 1
xdg-open "http://localhost:3457" >/dev/null 2>&1 &
notify-send "FB Publisher" "Publicador iniciado en http://localhost:3457" 2>/dev/null || true

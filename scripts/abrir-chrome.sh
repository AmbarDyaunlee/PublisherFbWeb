#!/bin/sh
# Abre el Chrome de depuración del publicador con un perfil SEPARADO.
# No cierra ni toca el Chrome personal del usuario.
set -eu

BASE="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$BASE/.env" ]; then
  # shellcheck disable=SC1091
  . "$BASE/scripts/cargar-env.sh"
fi

PORT="${FB_DEBUG_PORT:-9222}"
PROFILE_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/PublisherFbWeb/chrome-profiles"
DEFAULT_PROFILE="$PROFILE_ROOT/account-a"
PROFILE="${FB_DEBUG_PROFILE:-$DEFAULT_PROFILE}"
# El perfil usado históricamente por el proyecto original se comparte con su
# Chrome. Muévelo al perfil propio de este publicador para no reutilizar esa ventana.
case "$PROFILE" in
  "$HOME/fb-leave/fb-debug-perfil"|/home/dani/Proyectos/Publicador/fb-leave/fb-debug-perfil|C:/Users/Dani/fb-leave/fb-debug-perfil)
    PROFILE="$DEFAULT_PROFILE"
    ;;
esac
CHROME="${CHROME_PATH:-/usr/bin/google-chrome-stable}"
URL="${1:-https://www.facebook.com/}"

if [ ! -x "$CHROME" ]; then
  echo "No encuentro Chrome en: $CHROME"
  echo "Instalá Google Chrome o ajustá CHROME_PATH en .env"
  exit 1
fi

if curl -s --max-time 2 "http://localhost:$PORT/json/version" >/dev/null 2>&1; then
  echo "Chrome de depuración ya está escuchando en el puerto $PORT."
  echo "Perfil: $PROFILE"
  exit 0
fi

mkdir -p "$PROFILE"
echo "Abriendo Chrome con perfil: $PROFILE"
echo "Puerto de depuración: $PORT"

nohup "$CHROME" \
  --ozone-platform=x11 \
  --remote-debugging-port="$PORT" \
  --user-data-dir="$PROFILE" \
  --no-first-run \
  --no-default-browser-check \
  --remote-allow-origins='*' \
  "$URL" >/tmp/fb-publisher-chrome.log 2>&1 &

for i in $(seq 1 30); do
  if curl -s --max-time 1 "http://localhost:$PORT/json/version" >/dev/null 2>&1; then
    echo "Chrome listo en http://localhost:$PORT"
    echo "Iniciá sesión en Facebook en esa ventana (solo la primera vez)."
    exit 0
  fi
  sleep 0.5
done

echo "Chrome no respondió en el puerto $PORT. Revisá /tmp/fb-publisher-chrome.log"
exit 1

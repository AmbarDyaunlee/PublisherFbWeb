#!/bin/sh
# Arranca el publicador en segundo plano y guarda el PID.
set -eu

BASE="$(cd "$(dirname "$0")/.." && pwd)"
cd "$BASE"
export PATH="$HOME/.local/bin:$HOME/.local/opt/node/bin:$PATH"

# Cargar .env para que los avisos y el puerto coincidan con lo que usa Node.
if [ -f "$BASE/.env" ]; then
  # shellcheck disable=SC1091
  . "$BASE/scripts/cargar-env.sh"
fi

DB_FILE="${DANIMARVIS_DB:-$BASE/data/danimarvis.db}"
PUERTO="${PORT:-3457}"

if [ -f "$BASE/.pid" ] && kill -0 "$(cat "$BASE/.pid")" 2>/dev/null; then
  echo "El publicador ya está corriendo (PID $(cat "$BASE/.pid"))."
  echo "Abrilo en http://localhost:$PUERTO"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "No encuentro Node. Revisá ~/.local/opt/node."
  exit 1
fi

if [ ! -f "$DB_FILE" ]; then
  echo "AVISO: no existe $DB_FILE"
  echo "Se va a crear una base NUEVA, sin el historial ni los límites heredados."
  echo "Copiá la base real antes de publicar. Ver README.md."
  echo
fi

nohup node src/server.js > "$BASE/fb-publisher.log" 2>&1 &
echo $! > "$BASE/.pid"

for i in $(seq 1 20); do
  if curl -s --max-time 1 "http://localhost:$PUERTO/api/status" >/dev/null 2>&1; then
    echo "Publicador iniciado: http://localhost:$PUERTO"
    echo "Log: $BASE/fb-publisher.log"
    exit 0
  fi
  sleep 0.5
done

echo "El servidor no respondió. Últimas líneas del log:"
tail -20 "$BASE/fb-publisher.log" 2>/dev/null || true
exit 1

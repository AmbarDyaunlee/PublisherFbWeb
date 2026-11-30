#!/bin/sh
# Detiene el publicador iniciado con scripts/iniciar.sh
set -eu
BASE="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -f "$BASE/.pid" ]; then
  echo "No hay PID guardado. ¿Está corriendo?"
  exit 0
fi

PID="$(cat "$BASE/.pid")"
if kill -0 "$PID" 2>/dev/null; then
  kill "$PID"
  sleep 1
  kill -0 "$PID" 2>/dev/null && kill -9 "$PID" 2>/dev/null || true
  echo "Publicador detenido (PID $PID)."
else
  echo "El proceso $PID ya no estaba corriendo."
fi
rm -f "$BASE/.pid"

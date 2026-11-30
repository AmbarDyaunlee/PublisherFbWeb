#!/bin/sh
# Carga .env sin pisar variables que ya vengan del entorno.
# Se usa con: . "$BASE/scripts/cargar-env.sh"
[ -f "$BASE/.env" ] || return 0

while IFS= read -r linea || [ -n "$linea" ]; do
  case "$linea" in
    ''|\#*) continue ;;
  esac
  clave=${linea%%=*}
  valor=${linea#*=}
  case "$clave" in
    ''|*[!A-Za-z0-9_]*) continue ;;
  esac
  case "$valor" in
    \"*\") valor=${valor#\"}; valor=${valor%\"} ;;
    \'*\') valor=${valor#\'}; valor=${valor%\'} ;;
  esac
  eval "ya_definida=\${$clave+x}"
  [ -n "$ya_definida" ] && continue
  export "$clave=$valor"
done < "$BASE/.env"

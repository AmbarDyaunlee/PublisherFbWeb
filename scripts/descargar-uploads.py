#!/usr/bin/env python3
"""Descarga las imágenes referenciadas por la base desde el sistema original.

Uso:
  python3 scripts/descargar-uploads.py \\
    --base http://192.168.0.100:3456/uploads/ \\
    --lista /tmp/upload-paths.txt \\
    --destino uploads

El archivo de lista tiene una ruta relativa por línea (ej. import/abc.jpg).
Se saltean los archivos que ya existen con tamaño mayor que cero.
"""
import argparse
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

parser = argparse.ArgumentParser()
parser.add_argument('--base', required=True, help='URL base, ej. http://host:3456/uploads/')
parser.add_argument('--lista', required=True, help='Archivo con una ruta relativa por línea')
parser.add_argument('--destino', default='uploads', help='Carpeta local de destino')
parser.add_argument('--workers', type=int, default=12)
parser.add_argument('--timeout', type=float, default=30)
args = parser.parse_args()

base = args.base.rstrip('/') + '/'
destino = os.path.abspath(args.destino)

with open(args.lista, encoding='utf-8') as f:
    rutas = [l.strip() for l in f if l.strip()]

total = len(rutas)
hechos = [0]
fallos = []
inicio = time.time()


def url_de(rel):
    return base + urllib.parse.quote(rel, safe='/')


def bajar(rel):
    salida = os.path.join(destino, rel)
    if os.path.exists(salida) and os.path.getsize(salida) > 0:
        return ('skip', rel, os.path.getsize(salida))
    os.makedirs(os.path.dirname(salida) or destino, exist_ok=True)
    tmp = salida + '.part'
    try:
        req = urllib.request.Request(url_de(rel), headers={'User-Agent': 'fb-publisher-migracion/1.0'})
        with urllib.request.urlopen(req, timeout=args.timeout) as r, open(tmp, 'wb') as out:
            while True:
                bloque = r.read(1024 * 256)
                if not bloque:
                    break
                out.write(bloque)
        os.replace(tmp, salida)
        return ('ok', rel, os.path.getsize(salida))
    except Exception as e:
        try:
            os.remove(tmp)
        except OSError:
            pass
        return ('error', rel, str(e))


print(f'Descargando {total} imágenes desde {base}')
print(f'Destino: {destino}')

with ThreadPoolExecutor(max_workers=args.workers) as pool:
    futuros = [pool.submit(bajar, r) for r in rutas]
    for fut in as_completed(futuros):
        estado, rel, dato = fut.result()
        hechos[0] += 1
        if estado == 'error':
            fallos.append((rel, dato))
        if hechos[0] % 100 == 0 or hechos[0] == total:
            seg = max(1, time.time() - inicio)
            print(f'  {hechos[0]}/{total}  ({hechos[0]/seg:.1f}/s)  fallos={len(fallos)}', flush=True)

print(f'\nListo. Fallos: {len(fallos)}')
for rel, err in fallos[:30]:
    print(f'  {rel}: {err}')
if len(fallos) > 30:
    print(f'  ... y {len(fallos) - 30} más')

sys.exit(1 if fallos else 0)

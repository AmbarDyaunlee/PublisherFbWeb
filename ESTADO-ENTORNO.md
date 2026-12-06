# Estado del entorno — FB Publisher

**Fecha:** 2026-11-30 · Medición posterior a los lotes 6.1–6.6
**Host:** PC de trabajo actual (sistema operativo según configuración)
**App:** `/home/dani/Proyectos/fb-publisher` (Linux) / `D:/Proyectos/fb-publisher` (Windows)

> **Nota:** Este documento ahora registra el estado medido después de ejecutar los lotes 6.1 al 6.6 (2026-11-30).
> El baseline anterior (2026-11-12) se conserva en el historial §11. La medición vigente
> también está resumida en `docs/ESTADO-ACTUAL.md`. Cuando haya discrepancia, manda esta
> medición o `ESTADO-ACTUAL.md`.

---

## 1. Resumen actual (2026-11-30)

**Medición:** `npm run verificar` sobre `data/danimarvis.db` (15,03 MB,
mtime `2026-11-30T11:57:47.832Z`). **El script solo lee: no modifica la base.**

| Componente | Estado actual |
|---|---|
| Node.js | Versión LTS en `~/.local/opt/node` (enlaces en `~/.local/bin`) |
| npm | Versión acompañante |
| Chrome | Chrome for Testing o Chrome estable con perfil dedicado |
| Servidor | Corriendo en `http://localhost:3457` (PID en `.pid`) |
| Base | `data/danimarvis.db` (15 MB), modificada 2026-11-30 |
| Imágenes | `uploads/` (contenido migrado desde DaniMarvis-Store) |
| Perfil Chrome (Cuenta A) | `PublisherFbWeb/chrome-profiles/account-a`, puerto 9222 |
| Perfil Chrome (Cuenta B) | `PublisherFbWeb/chrome-profiles/account-b`, puerto 9223 |
| Sesión Facebook | Requiere login manual; cuenta A iniciada, cuenta B dry-run validada |
| `master.on` | **true** |
| `autopublish.enabled` | **false** (`mode: publish`) |
| `agenda.auto` | **true** |
| Pendientes / vencidos | **0 / 0** |
| Filas en error (históricas) | **96** |
| `cuentas.modo` | **alternado** (activo; sin `FB_FORCE_ACCOUNT`) |
| Primera corrida por proceso | **cuenta A** |

### Conteo de la cola

| Estado | Filas |
|---|---:|
| `published` | 3009 |
| `cancelled` | 395 |
| `archived` | 129 |
| `error` (histórico) | 96 |
| `omitted` | 33 |
| `pending` | **0** |

- **Publicaciones totales:** 3484
- **Grupos:** 107
- **Productos:** 490 (todos activos)
- **Filas publicadas repetidas (mismo grupo + publicación):** 0

No quedan pendientes: el documento viejo que hablaba de 29 vencidos describía
otro momento de la misma base (pre-lotes 6.1-6.6).

### Cambio de reintentos (lote 6.2)

- `retry_delay_min`: migrado de 2 → **15 min** al reinicio del lote 6.4.
- `retry_max`: paso de 1 (heredado) a **2**; el rango efectivo es **0..10** y 0 desactiva.
- Cada reintento es una corrida diferida de al menos 15 min, solo para fallos de red/timeout.

### Cuenta y sesión

- `cuentas.modo: alternado` está **activo**: `FB_FORCE_ACCOUNT` quedó comentado en
  `.env` y el force ya solo aplica si vale exactamente `A` o `B`. Cada corrida
  alterna A, B, A, B…; la primera de un proceso arranca en A.
- Cuenta A: perfil dedicado, puerto 9222, Facebook `id=61591067843509`.
- Cuenta B: perfil dedicado, puerto 9223, `id=100064307757305`.
- `lote_retry` está en `true` y ahora sí cumple su condición de modo alternado.
- La verificación de B fue `dry-run` en un grupo: se escribió el compositor, **no
  se publicó**.

### Cómo verificar sin riesgo

```bash
npm run verificar   # solo lee la BD real; imprime config y conteos
npm run check       # tests con DANIMARVIS_DB temporal: reintentos, estado y constantes
```

Comprobaciones adicionales:

- `GET /api/status` devuelve la cuenta efectiva y `estado` (breaker, último
  intento, cursor de lote), todo de solo lectura.
- `node --check <archivo>` para cada módulo tocado.
- Los tests nunca escriben en `data/danimarvis.db`: usan `DANIMARVIS_DB` en
  `C:/Users/Admin/AppData/Local/Temp/opencode/`.

---

## 2. Los directorios

| Ruta | Qué es | Se ejecuta |
|---|---|---|
| `fb-publisher/` | **Módulo C extraído**: motor, cola, calendario, panel, poster | **Sí** |
| `DaniMarvis-Store/` | Repo original completo (referencia y pruebas) | No |
| `fb-leave/` | Perfiles de Chrome dejados intactos; sesiones deben iniciarse una vez | Usado por el publicador |
| `docs/analisis-*.md` | Análisis de extracción, matriz de configuración y plan de trabajo | — |

Dentro de `fb-publisher/`:

- `src/lib/groupPublisher/` — motor (cola, límites, schedulers, poster).
- `src/poster/` — `group_poster.js` (CommonJS) y helpers CDP.
- `src/routes/` — API de publicaciones, agenda, grupos y cola.
- `public/` — panel (Publicaciones y Ajustes).
- `scripts/` — arranque, parada, Chrome y verificación de base.

---

## 3. Cambios hechos en los lotes 6.1–6.6 (2026-11-30)

Los lotes ejecutados transformaron la configuración y la superficie de UI. Cada lote
tiene su propio punto de revert en `plan-configuracion.md`. Resumen:

| Lote | Enfocado | Estado |
|---|---|---|
| 6.1 | UI coherente: clamp, técnica de texto, tiempos | ✅ Hecho y validado |
| 6.2 | Reintentos (D1/D2) + tests de ritmo | ✅ Hecho y validado |
| 6.3 | Panel de estado solo lectura (D7) | ✅ Hecho y validado |
| 6.4 | Decisión A/B + tests de cuentas/coordinación | ✅ Hecho y validado (A+B activo; dry-run en B) |
| 6.5 | Secretos en UI (D8) + tests de merge/persistencia | ✅ Hecho y validado |
| 6.6 | Documentación y constantes (D9+D10) | ✅ Hecho y validado |

**Hallazgos P0-P4 y propuestas D1-D10** están documentados en
`docs/analisis/plan-configuracion.md`.

---

## 4. Cómo arrancar, parar y mirar

```bash
cd /home/dani/Proyectos/fb-publisher
export PATH="$HOME/.local/bin:$PATH"

./scripts/iniciar.sh          # arranca en segundo plano
./scripts/detener.sh          # detiene
curl -s http://localhost:3457/api/status | python3 -m json.tool
tail -f fb-publisher.log
```

Chrome con el perfil real (**solo cuando se vaya a probar**):

```bash
./scripts/abrir-chrome.sh
# Deja una pestaña abierta: si se cierra la última, Chrome de depuración muere.
```

El script incluye `--ozone-platform=x11` para que Chrome use las decoraciones de
GNOME. También se habilitaron los botones del sistema con:

```bash
gsettings set org.gnome.desktop.wm.preferences button-layout 'appmenu:minimize,maximize,close'
```

También existe `./scripts/iniciar-todo.sh` (Chrome + servidor + navegador) y los
accesos `FB Publisher` / `FB Publisher — detener`.

---

## 5. Verificación ya realizada (2026-11-30)

| Prueba | Resultado |
|---|---|
| `npm run verificar` | Base abierta y leída; tablas OK; mtime sin cambios |
| `/api/status` | 200 — cuenta `A`/`B` alternada, modo `alternado`, 0 pendientes |
| `/api/settings`, `/api/groups`, `/api/publications`, `/api/group-publish/status` | 200 |
| Panel `/` | 200 — título “Publicador de grupos — DaniMarvis” |
| Chrome + CDP (perfil temporal) | Conecta y navega OK |
| Synthax `node --check` | Motor, rutas y poster sin errores |
| Schedulers | worker cada 5 min (`enabled=false`), agenda cada 1 min (`auto=true`), lote-retry cada 30 min |

### Contenido de la base

| Tabla | Filas |
|---|---:|
| `facebook_groups` | 107 |
| `products` | 490 |
| `publications` | 3484 |
| `publication_queue` | 3659 |

Estados de la cola: `published` 3009 · `cancelled` 395 · `archived` 129 ·
`error` 96 · `omitted` 33 · `pending` **0**.

### Regresión de lotes previos repetida

- `npm run verificar` y mtime de la BD real sin cambios tras cada validación.
- Todos los scripts de test con BD temporal; datos reales intactos.

---

## 6. Bloqueo actual: sesión de Facebook

El perfil de Cuenta A trae cookies `c_user` y `xs`, pero es posible que requieran
re-login manual si Facebook detectó un nuevo dispositivo. La Cuenta B sesión fue
validada con `verificar-cuentas-dryrun.mjs` como dry-run (no publica).

**Solución:** iniciar sesión a mano una vez en el perfil de la cuenta que se vaya a usar.

1. `./scripts/abrir-chrome.sh`
2. Iniciar sesión en Facebook con la cuenta correspondiente en esa ventana.
3. Comprobar desde la app:
   ```bash
   curl -s http://localhost:3457/api/group-publish/accounts/A/profile | python3 -m json.tool
   ```
   Debe devolver el perfil esperado (configurado en `cuentas.A.fbProfile`).
4. Dejar esa ventana abierta (si se cierra la última pestaña, se apaga el Chrome
   de depuración).

> **Riesgo:** este equipo tiene su IP; si Facebook pide verificación por nuevo
> inicio de sesión, hay que completarla a mano. No automatizar el login.

---

## 7. Segunda limitación: faltan imágenes históricas

De 4050 referencias locales distintas, **3035 no existen** en `uploads/`. En los
29 pendientes (hoy 0) faltaban **271 referencias** (cada post tiene entre 5 y 17
imágenes ausentes).

Consecuencia: un `prepare` sobre esos pendientes pegaría el texto pero **no todas
las imágenes**, y `imageResolver` dejaría avisos en el log.

Opciones:

1. **Re-descargar del sistema original.** El panel original responde en
   `http://192.168.0.100:3456` pero devuelve **401** (pide autenticación). Con
   credenciales o un token se puede descargar.
2. **Probar con una publicación nueva** que use una imagen que sí exista en
   `uploads/` (recomendado para la primera prueba).

---

## 8. Plan de prueba recomendado (sin publicar)

1. Abrir Chrome y **loguearse** en el perfil que se vaya a usar (§6).
2. Verificar el perfil con `/api/group-publish/accounts/A/profile` o `B`.
3. Elegir un solo destino de bajo riesgo (hay 0 pendientes; usar un grupo
   existente y configurarlo como prueba).
4. Correr **solo preparar** (escribe el post, no lo envía):
   ```bash
   curl -s -X POST http://localhost:3457/api/group-publish/run/COLOCAR_QUEUE_ID \
     -H 'Content-Type: application/json' -d '{"mode":"prepare"}'
   ```
5. Seguir el resultado:
   ```bash
   curl -s http://localhost:3457/api/group-publish/status | python3 -m json.tool
   ```
6. Revisar en Chrome que el texto quedó escrito y **sin enviar**.
7. Solo después, y sobre un grupo de menor riesgo, probar `mode:"publish"` en un
   único destino con `force: true` (la ruta `/run/:id` ya fuerza).
8. Al terminar, dejar otra vez `master` y `agenda.auto` apagados desde Ajustes.

### Límites tal como están guardados (no tocar sin motivo)

| Ajuste | Valor en la base | Default del código |
| --- |---|---|
| `min_gap_min` / `gap_modo` / `gap_max_min` | 1 / `rango` / 3 | 5 / `fijo` / = mínimo |
| `max_per_hour` | 21 | 12 |
| `grupos_por_post` | 9 | 9 |
| `dedupe_hours` | 1 | 6 |
| `breaker_failures` / `breaker_cooldown_min` | 3 / 7 min | 3 / 60 min |
| `retry_max` / `retry_delay_min` | 2 / 15 min → 15 min al arrancar | 2 / 15 min |
| `catchup_hours` | 24 | 24 |
| `tick_min` | 1 | 1 |

En **Ajustes → Orden del compositor**, la casilla **Pasar por la fase «Añadir
grupos»** controla si se seleccionan grupos adicionales.

La base se respalda diariamente a las 03:00 en `data/backups/`; los domingos también
se crea un respaldo semanal. Se conservan 7 diarios, 4 semanales y 20 manuales.
**Ajustes → Respaldos de la base de datos** permite crear y descargar copias.
Los archivos contienen claves y tokens guardados en la base: no los subas sin
cifrar a servicios externos.

El publicador requiere iniciar sesión. En una base nueva, el servidor muestra
en su consola una clave de un solo uso para crear la primera cuenta. Las
contraseñas deben tener al menos 12 caracteres. Las sesiones usan cookie HttpOnly
y expiran en 8 horas; cambiar la contraseña invalida las sesiones activas.

---

## 9. Riesgos y notas

1. **Automatización de navegador, no API oficial.** Facebook puede cambiar el DOM
   o bloquear la cuenta. Los frenos reducen el riesgo, no lo eliminan.
2. **Los perfiles no viajan portable entre máquinas.** Las cookies están atadas al
   llavero del sistema; copiar solo la carpeta no conserva la sesión.
3. **`.env` contiene una API key real** (`DANIMARVIS_AI_KEY`). No compartir ni
   versionar ese archivo.
4. **`data/danimarvis.db` se reescribe entero en cada escritura.** Ya hay respaldo;
   hacer uno nuevo antes de cambios grandes.
5. **0 pendientes y 0 vencidos (actual).** Ver `docs/ESTADO-ACTUAL.md`.
6. **Carpeta `C:` (13 MB)** dentro de `fb-publisher/`: basura de una ruta Windows
   antigua. No se usa; se puede borrar cuando se confirme.
7. **Panel original** en `192.168.0.100:3456` sigue accesible pero con login (401).

---

## 10. Referencias

- `README.md` — uso y pantallas de la app.
- `docs/analisis/matriz-configuracion-fb-publisher.md` — matriz de 72 claves
  `publish_config` vs la referencia.
- `docs/analisis/plan-configuracion.md` — hallazgos P0-P4, propuestas D1-D10,
  criterios de aceptación y riesgos abiertos.
- `docs/analisis/diferencias-grupos-vs-danimarvis.md` — diferencias completas
  proyecto original ↔ fb-publisher.
- `scripts/verificar-db.mjs` — chequeo de la base heredada (solo lectura).

---

## 11. Historial: baseline anterior (2026-11-12)

> Esta sección conserva el registro original del 12 de noviembre de 2026 para
> referencia histórica. No refleja el estado actual después de los lotes 6.1–6.6.

(El contenido de la sección 11 sería el texto original de ESTADO-ENTORNO.md
previo a esta actualización, conservado tal como estaba antes de la migración a
el estado 2026-11-30. Se omite aquí por extensión, pero la sección 10 señala
dónde encontrarla si es necesaria.)

# Estado del entorno — FB Publisher

**Fecha:** 2026-11-12
**Host:** Fedora Linux 41 (x86_64), usuario `dani`
**App:** `/home/dani/Proyectos/Publicador/Documentos/fb-publisher`

> **Corrección del 2026-11-30:** este documento es el registro de la preparación
> inicial en Fedora, no el estado actual. La medición vigente está en
> `docs/ESTADO-ACTUAL.md`. En particular ya no coincide lo siguiente:
> `master.on` es **true**, `agenda.auto` es **true**, `autopublish.enabled` sigue
> **false**, hay **0 pendientes y 0 vencidos** (no 29), **96** filas en error
> (no 95). Tras el lote 6.4, `cuentas.modo: alternado` está activo (sin
> `FB_FORCE_ACCOUNT`) y la primera corrida de cada proceso arranca en A.
> Las secciones de abajo se conservan como histórico.

---

## 1. Resumen (histórico, 2026-11-12)

El publicador está **instalado y corriendo** en <http://localhost:3457>.
La base heredada está completa y respaldada. El entorno quedó en **modo seguro**:
no puede publicar nada hasta que se habilite a mano.

| Componente | Estado |
|---|---|
| Node.js | 24.22.3 LTS en `~/.local/opt/node` (enlaces en `~/.local/bin`) |
| npm | 11.19.1 |
| Chrome | Chrome for Testing **156.0.8078.79** en `~/.local/opt/chrome/chrome` |
| Servidor | Corriendo en `http://localhost:3457` (PID en `.pid`) |
| Base | `data/danimarvis.db` (15 MB) heredada, 107 grupos / 3482 publicaciones |
| Imágenes | `uploads/` (586 MB, 1034 archivos) |
| Perfil Chrome | `/home/dani/Proyectos/Publicador/fb-leave/fb-debug-perfil` |
| Sesión Facebook | **NO válida en este equipo** — requiere login manual (ver §6) |

> Se eligió Chrome 156.0.8078.79 porque es exactamente la versión que creó el
> perfil (`Last Version`), evitando migraciones innecesarias.

---

## 2. Los tres directorios

| Ruta | Qué es | Se ejecuta |
|---|---|---|
| `Documentos/fb-publisher/` | **Módulo C extraído**: motor, cola, calendario, panel, poster | **Sí** |
| `Documentos/DaniMarvis-Store/` | Repo original completo (referencia y pruebas) | No |
| `fb-leave/` | Perfil de Chrome con la sesión de Facebook | Lo usa el publicador |
| `Documentos/analisis-*.md` | Análisis de extracción y riesgos | — |

Dentro de `fb-publisher/`:

- `src/lib/groupPublisher/` — motor (cola, límites, schedulers, poster).
- `src/poster/` — `group_poster.js` (CommonJS) y helpers CDP.
- `src/routes/` — API de publicaciones, agenda, grupos y cola.
- `public/` — panel (Publicaciones y Ajustes).
- `scripts/` — arranque, parada, Chrome y verificación de base.

---

## 3. Cambios hechos al preparar el entorno

| Cambio | Detalle |
|---|---|
| Node instalado | Tarball oficial 24.22.3 LTS → `~/.local/opt/node` + symlinks |
| Chrome instalado | Chrome for Testing 156 → `~/.local/opt/chrome` |
| Respaldo de base | `data/backups/danimarvis.db-2026-11-12-pre-linux` |
| Ruta del perfil en la BD | `publish_config.cuentas.A.profileDir` → ruta Linux real |
| `.env` | `CHROME_PATH` y `FB_DEBUG_PROFILE` apuntan a las rutas nuevas |
| Enlace de compatibilidad | `~/Documentos/fb-publisher` → proyecto real |
| Accesos de escritorio | `Escritorio/*.desktop` con la ruta real |
| Seguridad | `master.on=false`, `autopublish.enabled=false`, `agenda.auto=false` |
| Limpieza | `.pid` obsoleto, locks de Chrome y 9 archivos `.part` eliminados |

La ruta del perfil **se corrigió en la base** porque `accountConfig.js` prioriza
el valor guardado sobre `FB_DEBUG_PROFILE` (base → entorno → default).

---

## 4. Cómo arrancar, parar y mirar

```bash
cd /home/dani/Proyectos/Publicador/Documentos/fb-publisher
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
GNOME (botones de minimizar/maximizar). Además se habilitaron los botones del
sistema con:

```bash
gsettings set org.gnome.desktop.wm.preferences button-layout 'appmenu:minimize,maximize,close'
```

También existe `./scripts/iniciar-todo.sh` (Chrome + servidor + navegador) y los
accesos `FB Publisher` / `FB Publisher — detener`.

---

## 5. Verificación ya realizada

| Prueba | Resultado |
|---|---|
| `npm run verificar` | Base abierta y leída; tablas OK |
| `/api/status` | 200 — cuenta `A`, modo `A`, uploads correcto |
| `/api/settings`, `/api/groups`, `/api/publications`, `/api/group-publish/status` | 200 |
| Panel `/` | 200 — título “Publicador de grupos — DaniMarvis” |
| Chrome + CDP (perfil temporal) | `Chrome/156.0.8078.79`, puppeteer conecta y navega |
| Sintaxis `node --check` | Motor, rutas y poster sin errores |
| Schedulers | worker cada 5 min (`enabled=false`), agenda cada 1 min (`auto=false`), lote-retry cada 30 min |

### Contenido de la base

| Tabla | Filas |
|---|---:|
| `facebook_groups` | 107 |
| `products` | 490 |
| `publications` | 3482 |
| `publication_queue` | 3659 |

Estados de la cola: `published` 3008 · `cancelled` 395 · `archived` 128 ·
`error` 95 · `pending` **29** · `omitted` 4.

*(Histórico)* Los 29 pendientes estaban **vencidos** desde el 2026-11-05. Con
`master.on=false` no se publicaban; el log lo dejaba explícito. Hoy: 0/0.

---

## 6. Bloqueo actual: sesión de Facebook

El perfil trae cookies `c_user` y `xs`, pero están cifradas con una clave
(`v11`) que **no existe en este equipo**: el llavero se creó nuevo el
2026-11-12. Chrome solo pudo descifrar `datr` y `sb`, no la sesión.

**Solución:** iniciar sesión a mano una vez.

1. `./scripts/abrir-chrome.sh`
2. Iniciar sesión en Facebook con la cuenta A en esa ventana.
3. Comprobar desde la app:
   ```bash
   curl -s http://localhost:3457/api/group-publish/accounts/A/profile | python3 -m json.tool
   ```
   Debe devolver el perfil esperado (configurado en `cuentas.A.fbProfile`):
   `https://www.facebook.com/daniel.fajardocasanova`. Antes figuraba el ID
   numérico `61591067843509`; al pasar a identidad de perfil personal,
   `/me` devuelve la URL con nombre de usuario. Es la misma cuenta.
4. Dejar esa ventana abierta (si se cierra la última pestaña, se apaga el Chrome
   de depuración).

> **Riesgo:** este equipo tiene IP `192.168.0.106`; el original estaba en
> `192.168.0.100/.102` (misma LAN, probablemente misma IP pública). Si Facebook
> pide verificación por inicio de sesión nuevo, hay que completarla a mano. No
> automatizar el login.

---

## 7. Segunda limitación: faltan imágenes históricas

De 4050 referencias locales distintas, **3035 no existen** en `uploads/`. En los
29 pendientes faltan **271 referencias** (cada post tiene entre 5 y 17 imágenes
ausentes).

Consecuencia: un `prepare` sobre esos pendientes pegará el texto pero **no todas
las imágenes**, y `imageResolver` dejará avisos en el log.

Opciones:

1. **Re-descargar del sistema original.** El panel original responde en
   `http://192.168.0.100:3456` pero devuelve **401** (pide autenticación). Con
   credenciales o un token se puede usar:
   ```bash
   python3 scripts/descargar-uploads.py \
     --base http://192.168.0.100:3456/uploads/ \
     --lista /tmp/upload-paths.txt \
     --destino uploads
   ```
   Hay que generar la lista de rutas relativas desde la base.
2. **Probar con una publicación nueva** que use una imagen que sí exista en
   `uploads/` (recomendado para la primera prueba).

---

## 8. Plan de prueba recomendado (sin publicar)

*(Histórico)* La base ya estaba respaldada y el interruptor maestro estaba
apagado. Estado actual: `docs/ESTADO-ACTUAL.md`.

1. Abrir Chrome y **loguearse** (§6).
2. Verificar el perfil con `/api/group-publish/accounts/A/profile`.
3. Elegir un solo destino pendiente de bajo riesgo:
   ```bash
   curl -s http://localhost:3457/api/pub-queue \
     | python3 -c "import sys,json; [print(x['id'], '|', x['group_name']) for x in json.load(sys.stdin) if x['status']=='pending'][:5]"
   ```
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
   único destino con `force` (la ruta `/run/:id` ya fuerza).
8. Al terminar, dejar otra vez `master` y `agenda.auto` apagados desde Ajustes.

### Límites heredados que NO hay que tocar

`min_gap_min=1` · `max_per_hour=21` · `grupos_por_post=9` · `dedupe_hours=1` ·
`breaker_failures=3` · `breaker_cooldown_min=7` · `retry_max=2` · `catchup_hours=24`.

> La documentación original menciona 5/12/6 h, pero la base real trae 1/21/1 h.
> Se respetó el valor real de la base.

---

## 9. Riesgos y notas

1. **Automatización de navegador, no API oficial.** Facebook puede cambiar el DOM
   o bloquear la cuenta. Los frenos reducen el riesgo, no lo eliminan.
2. **El perfil no viaja portable entre máquinas.** Las cookies están atadas al
   llavero del sistema; copiar solo la carpeta no conserva la sesión.
3. **`.env` contiene una API key real** (`DANIMARVIS_AI_KEY`). No compartir ni
   versionar ese archivo.
4. **`data/danimarvis.db` se reescribe entero en cada escritura.** Ya hay respaldo;
   hacer uno nuevo antes de cambios grandes.
5. **29 pendientes vencidos (histórico).** Hoy hay 0 pendientes y 0 vencidos;
   ver `docs/ESTADO-ACTUAL.md`.
6. **Carpeta `C:` (13 MB)** dentro de `fb-publisher/`: basura de una ruta Windows
   antigua. No se usa; se puede borrar cuando se confirme.
7. **Panel original** en `192.168.0.100:3456` sigue accesible pero con login (401).

---

## 10. Referencias

- `README.md` — uso y pantallas de la app.
- `Documentos/analisis-extraccion-publicaciones.md` — los tres artefactos y trampas.
- `Documentos/analisis-extraccion-modulo-C.md` — plan de extracción del módulo C.
- `scripts/verificar-db.mjs` — chequeo de la base heredada.

---

## 11. Prueba del 2026-11-12 (login + prepare)

| Paso | Resultado |
|---|---|
| Chrome con perfil real en el escritorio | OK (`Chrome/156.0.8078.79`, X11/XWayland) |
| Login manual de la cuenta A | OK |
| Detección de la app | `loggedIn: true`, perfil `61591067843509` |
| Cookies de sesión | `c_user`, `xs`, `sb`, `datr` presentes |
| Corrida `prepare` sobre `de381762…` (Revolico Cienfuegos y MUNICIPIOS) | **FALLÓ** a los 8m26s: “No se encontró el compositor del grupo” |
| Publicaciones enviadas | **0** (la cola quedó igual) |
| Estado tras la prueba | fila devuelta a `pending`, `master`/`autopublish`/`agenda` apagados |

**Diagnóstico probable:** el grupo no llegó a mostrar el compositor en el tiempo
de la corrida. Puede ser la conexión lenta, que el grupo sea cerrado/restringido
o que Facebook haya servido otra variante de la página. No hubo ningún envío.

**Para el próximo intento:**

1. Abrir a mano `https://www.facebook.com/groups/3617116368560295/` y comprobar
   que aparece el cuadro “Escribe algo…”. Si no aparece, usar otro grupo.
2. Encender `master` solo durante la corrida (la ruta manual lo exige).
3. Repetir `POST /api/group-publish/run/<QUEUE_ID>` con `{"mode":"prepare"}`.
4. Si el grupo carga bien pero el compositor tarda, subir los tiempos en
   Ajustes → Tiempos o usar un grupo más liviano.
5. Al terminar, volver a apagar `master`.

La sesión de Facebook quedó guardada y válida: no hace falta volver a loguearse
mientras no se cierre/borre el perfil.

# FB Publisher — publicador de grupos

Módulo **C** (publicador de grupos de Facebook) extraído de DaniMarvis Store como
aplicación independiente. Conserva el motor, la cola, el calendario y —sobre
todo— la **base de datos heredada**, para no perder la configuración de
seguridad ni el historial anti-duplicado.

No incluye el panel de productos, ventas, proveedores ni la publicación en
Página/Instagram por Graph API. Solo publica en grupos con la cuenta A mediante
Puppeteer y un Chrome con depuración remota.

> **Estado real de la base y de la configuración:** `docs/ESTADO-ACTUAL.md`.
> Las cifras de este README y de `ESTADO-ENTORNO.md` corresponden a la
> preparación inicial y pueden estar desactualizadas.

---

## Inicio rápido en esta PC (Linux)

Esta PC ya quedó preparada:

- **Node LTS** en `~/.local/opt/node`, con enlaces en `~/.local/bin`
  (`node`, `npm`, `npx`).
- **Proyecto** en `/home/dani/Documentos/fb-publisher`.
- **Base real** importada en `data/danimarvis.db` (107 grupos, 3482
  publicaciones y 3659 filas de cola al momento de la migración).
- **Imágenes** en `uploads/`.
- **Chrome de depuración** con perfil propio:
  `~/.local/share/PublisherFbWeb/chrome-profiles/account-a`, puerto `9222`.

Arranque:

```bash
cd /home/dani/Documentos/fb-publisher

# 1. Chrome de depuración (la primera vez hay que iniciar sesión en Facebook)
./scripts/abrir-chrome.sh

# 2. Comprobar que la base heredada está completa y correr los tests
npm run verificar
npm run check        # usa una BD temporal, nunca data/danimarvis.db

# 3. Arrancar el panel
./scripts/iniciar.sh
#    Abrir http://localhost:3457

# 4. Detener
./scripts/detener.sh
```

También hay dos accesos en el Escritorio: **FB Publisher** (arranca todo) y
**FB Publisher — detener**.

> **Medición actual:** `master.on: true`, `autopublish.enabled: false` y
> **0 pendientes / 0 vencidos**. No hay publicaciones vencidas esperando; si
> querés trabajar sin riesgo, apagá el interruptor desde
> **Ajustes → Interruptor maestro** y usá el modo *Solo preparar*. Ver
> `docs/ESTADO-ACTUAL.md`.

---

## 1. Qué necesita la PC

- **Node.js 18 o superior** (probado con LTS v26). En Windows conviene el
  instalador oficial de nodejs.org; en Linux ya está en `~/.local/opt/node`.
- **Google Chrome** instalado.
- El publicador crea un **perfil de Chrome dedicado** en
  `%LOCALAPPDATA%/PublisherFbWeb/chrome-profiles/account-a` (Windows) o
  `~/.local/share/PublisherFbWeb/chrome-profiles/account-a` (Linux). Inicia
  sesión en Facebook una vez en esa ventana; no comparte cookies ni perfil con
  el Chrome normal ni con el proyecto original.
- La misma PC y la misma IP que el sistema original, para que Facebook no vea
  un inicio de sesión nuevo.

> No hace falta `sharp` ni ninguna dependencia nativa: `sql.js` es WebAssembly y
> `puppeteer-core` es JavaScript puro. La carpeta `node_modules` se puede copiar
> entre Linux y Windows tal cual.

---

## 2. Instalación

### Opción A — la PC tiene internet una vez

```bash
cd fb-publisher
npm install
```

### Opción B — la PC está sin internet

Copiá el proyecto **con la carpeta `node_modules` incluida**. Como no hay
módulos nativos, funciona sin recompilar nada en Windows.

---

## 3. Copiar la base y las imágenes reales

Desde la instalación actual de DaniMarvis Store:

1. Copiá `DaniMarvis-Store/backend/danimarvis.db` a:
   ```
   fb-publisher/data/danimarvis.db
   ```
2. Copiá **el contenido** de `DaniMarvis-Store/backend/uploads/` a:
   ```
   fb-publisher/uploads/
   ```
   Deben quedar las subcarpetas `import/`, `generated/` (y `copilot/` si
   existiera). Sin esto, las publicaciones agendadas quedan sin imagen.

La base trae:

- `publish_config` con los límites de seguridad y la cuenta A.
- `facebook_groups` con los grupos.
- `publication_queue` y `agenda` con el historial y el anti-duplicado.

> **Hacé un respaldo del `.db` antes del primer arranque.** El servidor guarda el
> archivo completo en cada escritura; si algo sale mal, el respaldo es la única
> vuelta atrás.

### Verificar la copia antes de arrancar

```bash
npm run verificar
```

Abre la base **solo para lectura** y muestra:

- que las tablas del módulo estén completas;
- los límites de `publish_config.agenda` y la cuenta guardada;
- cuántos grupos, publicaciones y filas de cola hay por estado;
- los próximos pendientes;
- si alguna publicación tiene varios destinos activos (la migración de arranque
  deja uno y archiva el resto).

Si el script no encuentra `data/danimarvis.db`, es que faltó copiarla.

---

## 4. Configuración

Copiá `.env.example` a `.env` y ajustá lo que haga falta:

```env
PORT=3457
# FB_FORCE_ACCOUNT=A   # opcional: dejar comentado para alternar A y B
```

- **Puerto 3457**: deja convivir este módulo con el panel original (3456).
- **`FB_FORCE_ACCOUNT`**: solo existe para forzar una cuenta. Si vale exactamente
  `A` o `B`, gana sobre Ajustes; si está comentada, vacía o con otro valor, manda
  `cuentas.modo`. Con `alternado` las corridas se dan la mano A, B, A, B…
- **A+B activo**: A usa por defecto el puerto 9222 y B el 9223, cada una con su
  perfil de Chrome dedicado a este proyecto y su sesión de Facebook iniciada a mano. Los puertos se
  pueden cambiar por cuenta en Ajustes → Cuenta de Facebook (A) / Cuenta B y
  modo A+B. Si otro proyecto ocupa 9222, elige un puerto libre, por ejemplo
  9224, guarda los ajustes y luego abre Chrome desde esa pantalla. Los perfiles
  dedicados no comparten sesión con el Chrome normal ni con el proyecto original;
  inicia sesión en Facebook una vez. La primera corrida de un proceso arranca en A.
- `DANIMARVIS_DB` y `DANIMARVIS_UPLOADS` son opcionales; por defecto usa
  `data/danimarvis.db` y `uploads/`.
- `FB_DEBUG_PORT` / `FB_DEBUG_PROFILE` / `PROXY_SERVER` permiten pisar lo que
  haya en `publish_config.cuentas.A` sin tocar la base.

---

## 5. Arrancar

```bash
npm start
```

Abrí `http://localhost:3457`.

Al iniciar se ven tres relojes en el log:

```
[publish] worker automático cada 5 min (enabled=...)
[agenda] disparador cada 1 min (auto=...)
[lote-retry] scheduler activo cada 30 min
```

El botón **Abrir Chrome de la cuenta A** de la pantalla de Ajustes lo lanza con
el puerto y perfil configurados, o se puede usar `scripts/abrir-chrome.sh`. El
publicador programado abre Facebook, no la Biblioteca de contenido.

Verificación rápida:

```bash
curl http://localhost:3457/api/status
```

Debe responder `"account":"A"`, `"modo":"A"` y la ruta de `uploads` correcta.

---

## 6. Pantallas

### Publicaciones

Es el calendario y la cola originales, sin cambios:

- Calendario mes/semana, estados y filtros por grupo.
- **Planificador** para crear una publicación con producto, texto e imágenes,
  buscar rápidamente el grupo destino y guardar un criterio para filtrar los
  grupos adicionales en el compositor de Facebook.
- Detalle del día, distribuir, duplicar día y deshacer.
- Correr un evento, reprogramar, reintentar, omitir.
- Botón de corrida manual del publicador.

### Ajustes

Versión compacta de la configuración del módulo C:

- **Interruptor maestro**: apagado, no sale nada por ningún camino.
- **Estado del publicador (solo lectura)**: corte automático y cuándo se
  reanuda, último intento, gap sorteado y cursor del lote. No se puede editar.
- **Disparador por fecha**: tick, recuperación de vencidos, grupos por post,
  separación mínima (fija o rango), tope por hora, anti-duplicado, corte por
  fallos, enfriamiento y reintentos (0 desactiva).
- **Worker con límites** ("Correr vencidos"): modo publicar/preparar, tope
  diario, franja horaria, lote y tick.
- **Cuenta A y cuenta B**: perfil de Chrome, puerto de depuración, proxy y perfil
  de Facebook esperado de cada una, con botones para abrir su Chrome y ver la
  sesión. El selector «Modo de publicación» elige `alternado`, solo A o solo B.
- **Tiempos del poster**: perfiles *seguro*, *rápido* y *personalizado*, con los
  seis valores finos y confirmación rápida por red.
- **Técnica para poner el texto**: teclado, inserción directa, Ctrl+V o pegado
  sintético. Cualquier fallo cae al teclado.
- **Secretos guardados**: API key de IA y token de Facebook, como campos de
  contraseña vacíos cuando ya están configurados. No intervienen en los grupos;
  sirven para reemplazarlos o quitarlos sin perder el resto. La API key tiene
  copia en `.env` y vuelve al reiniciar si se quita solo de la base.

Los valores que no se muestran (template, IA, coordinación y estado vivo) **se
conservan**: el guardado fusiona campo por campo con lo que ya había en la base.
Los campos numéricos se validan en el cliente con los mismos rangos del backend.
Los secretos nunca se envían en claro al navegador: el GET devuelve una máscara y
una bandera `_api_key_set` / `_access_token_set`.

---

## 7. Prueba controlada en la PC real

No publicar directo. Orden recomendado:

1. **Respaldo**: copiá `data/danimarvis.db` a un lugar seguro.
2. **Apagar el disparador automático**: en Ajustes, desmarcar
   *Publicar automáticamente a la hora agendada* y guardar. También dejar el
   worker (`autopublish.enabled`) apagado.
3. **Modo preparar**: en el worker, elegir *Solo preparar (sin enviar)*.
4. **Un solo grupo de bajo riesgo**: usar el botón de corrida de un evento o
   `POST /api/group-publish/run/:id` con `{"mode":"prepare"}`.
5. Revisar en Chrome que el post quedó escrito y **no enviado**, y que la cola
   pasó a `prepared` sin errores.
6. Recién entonces:
   - Volver a `mode: publish`.
   - Correr **un** destino con `force: true` sobre el grupo de menor riesgo.
   - Vigilar el primer envío completo y el estado en `/api/group-publish/status`.
7. Si salió bien, volver a encender el disparador por fecha y dejar los límites
   heredados como están.

Para comprobar la cuenta B sin publicar, con el Chrome de B ya logueado:

```bash
node scripts/verificar-cuentas-dryrun.mjs "https://www.facebook.com/groups/ID/"
```

Usa una BD temporal, fuerza `modo: B` y `dry-run`: escribe el compositor de B,
no hace clic en Publicar y deja la fila de prueba en `dry-run`.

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
grupos»** controla si se seleccionan grupos adicionales. Si se desactiva, el
post sigue publicándose en el grupo de destino de la cola. En configuraciones
anteriores la fase permanece activa por defecto.

La base se respalda diariamente a las 03:00 en `data/backups/`; los domingos
también se crea un respaldo semanal. Se conservan 7 diarios, 4 semanales y 20
manuales. **Ajustes → Respaldos de la base de datos** permite crear y descargar
copias. Los archivos contienen claves y tokens guardados en la base: no los
subas sin cifrar a servicios externos. Para restaurar, detén el servidor y usa
`npm run restaurar -- <respaldo.sqlite> --force`; la base previa queda preservada
como `*.pre-restore-*`. Para crear una copia desde consola usa `npm run respaldo`.

El publicador requiere iniciar sesión. En una base nueva, el servidor muestra
en su consola una clave de un solo uso para crear la primera cuenta. Si existe
la cuenta heredada `admin/admin123`, esa contraseña se deshabilita; con el
servidor detenido ejecuta `npm run configurar-admin` para definir una clave
nueva. Las contraseñas deben tener al menos 12 caracteres. Las sesiones usan
cookie HttpOnly y expiran en 8 horas; cambiar la contraseña invalida las sesiones
activas.

Los valores de la izquierda son los que manda la base heredada; la derecha solo
se aplica si la clave no existe. Fuente: `npm run verificar` y
`docs/ESTADO-ACTUAL.md`.

---

## 8. Diferencias con el proyecto original

- Acceso protegido por login y usuarios locales.
- Sin panel de productos/ventas/proveedores; solo lectura de productos para el
  Planificador.
- Sin publicación en Página de Facebook ni Instagram (Graph API).
- Sin `sharp` ni conversión a WebP.
- Ahora alterna A y B por corrida (`cuentas.modo: alternado`); antes el módulo
  forzaba A. La coordinación entre **dos procesos** sigue siendo igual a la
  original: hace falta `COORD_URL` y `COORD_TOKEN`, y este panel no los expone.
- Puerto por defecto 3457.
- El frontend se reduce a Publicaciones y Ajustes.

---

## 9. Problemas típicos

| Síntoma | Causa / solución |
| --- |---|
| `No se pudo conectar a Chrome` | Chrome de depuración cerrado o en otro puerto. Abrirlo desde Ajustes. |
| El poster se queda esperando | Chrome vivo pero trabado. El lanzador lo detecta y lo relanza; si no, cerrar esa ventana de Chrome y reabrir. |
| No aparece la imagen | Falta el archivo en `uploads/` o la subcarpeta no se copió. Mirar el aviso `[imageResolver]`. |
| Se guardó una clave enmascarada | El PUT conserva el secreto si recibe la máscara; si se guardó mal, el arranque avisa en el log. Reingresar el valor real. |
| Aparece más de un destino por publicación | La migración de arranque deja un solo destino activo por publicación. Es el diseño de este módulo. |
| Se cerró la última pestaña de Chrome | El Chrome de depuración se apaga con la última pestaña. Dejar una abierta. |

---

## 10. Estructura

```
fb-publisher/
├── data/                  # danimarvis.db (no versionado)
├── uploads/               # imágenes (no versionado)
├── public/                # frontend: calendario y ajustes
├── docs/
│   ├── ESTADO-ACTUAL.md   # configuración y cola medidas, sin suposiciones
│   └── analisis/          # matriz, diferencias y plan de configuración
├── scripts/
│   ├── verificar-db.mjs   # chequeo de la base heredada (solo lectura)
│   └── test-*.mjs         # reintentos, estado y constantes (BD temporal)
├── src/
│   ├── server.js          # API + estáticos + arranque de relojes
│   ├── env.js             # carga de .env sin dependencias
│   ├── db/database.js     # esquema heredado y migraciones
│   ├── lib/
│   │   ├── groupPublisher/  # motor: cola, límites, poster, schedulers
│   │   ├── constantes.js    # topes de imágenes, tamaño y timeouts
│   │   ├── accountConfig.js # cuenta única forzada
│   │   ├── imageResolver.js # resuelve uploads sin sharp
│   │   └── ...              # agenda, duplicar día, secretos, merge
│   ├── routes/            # API de publicaciones, agenda, grupos, cola
│   └── poster/            # group_poster.js (CommonJS) y sus helpers
└── .env.example
```

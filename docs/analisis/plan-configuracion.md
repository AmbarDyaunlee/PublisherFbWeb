# Plan de trabajo — configuración del publicador de grupos

> Estado: **Fases 0–5 ejecutadas** (análisis y documentación), **lotes 6.1, 6.2, 6.3, 6.4, 6.5 y 6.6 implementados y validados** (2026-11-30).
> El lote 6.4 se retomó por pedido del usuario: A+B quedó **activo en modo alternado**,
> con `FB_FORCE_ACCOUNT` comentado y las dos cuentas configuradas en la BD real.
> La BD real sí se modificó en 6.4 (perfiles de Chrome y force), previo respaldo;
> la migración de reintentos ya se aplicó en el reinicio de ese lote.

## Decisiones tomadas contigo

| Decisión | Elección |
|---|---|
| Referencia remota | Clon sparse fijado en `5232ccbc7c52491984646aca5ba40c548588d23d` |
| Cuenta B / legacy A+B | Primero incluida en el análisis; después **activada** en 6.4b con modo `alternado` (A, B, A, B…) y sesión B ya logueada |
| Entregables | Archivos Markdown dentro de `docs/analisis/` |
| Modificación de código | Inicialmente **no** (solo analizar); después autorizada por el usuario para los lotes 6.1, 6.2, 6.3, 6.4, 6.5 y 6.6 |

## Hallazgos priorizados

### P0 — Seguridad de ritmo y coherencia de defaults

1. **Reintentos agresivos.** `retry_delay_min: 2` + dos intentos consecutivos + `retry_max` 1..6. La referencia usa 15 min, un intento diferido por ronda y permite `retry_max: 0` para desactivar. El comentario local dice que 0 desactiva, pero el clamp `1..6` lo impide. Riesgo: repetir fallos en ventanas cortas, el patrón que precedió al corte silencioso de Facebook en la referencia.
2. **`normal` no existe en backend.** La UI lo ofrece, `tiempos.js:51` lo rechaza y el merge hace fallback silencioso.
3. **Campos numéricos sin clamp en cliente.** `num()` convierte vacío en `0`; el backend reclampa y la UI repinta, dando la impresión de un guardado fallido.

### P1 — Superficie de configuración

4. **Sin UI para `metodo_texto`** aunque el backend y el poster lo soportan. La referencia lo expone y lo recomienda (`pasteEvent`).
5. **Sin UI para valores finos de `tiempos.valores`** (6 campos con rangos). Solo perfil + `confirm_red`.
6. **Sin UI para cuenta B ni `cuentas.modo`**, mientras la BD guarda `alternado` y el entorno fuerza A. `lote_retry` queda inerte. **(Resuelto en 6.4: UI agregada, force vuelve opt-in y `lote_retry` ya tiene efecto.)**
7. **Sin visibilidad de `_breaker` / `_ultimoIntento` / `lote_desde`**. Son estado vivo que el merge protege pero el usuario no ve.
8. **Sin UI para secretos** (`ai.api_key`, `facebook.access_token`, `remove_*`). El merge es seguro, pero reintroducir los campos sin el patrón `_api_key_set` puede repetir el bug de la máscara guardada como clave.

### P2 — Observabilidad y documentación

9. `README.md` y `ESTADO-ENTORNO.md` describen un estado que ya no es el real (29 vencidos, `master.on: false`, perfiles Windows).
10. No hay indicación de breaker en el calendario, pese a que los umbrales sí se editan.

### P3 — Constantes y deuda

11. Límites duros: 50 imágenes, 5 MB, 600/660 s, reintento de lote 30 min, rutas de Chrome/perfil históricas.
12. Claves huérfanas: `cuentas.ultima`, `autopublish.cooldown_min`, `ai.*`/`facebook.*` sin consumidor de grupos.
13. Sin tests: los archivos citados en comentarios (`test-tiempos.mjs`, `test-lote-grupos.mjs`) no existen; no hay script `test`.

### P4 — Legacy A/B

14. Código A/B completo (turnos, cursores, coordinación HTTP) sin superficie ni documento de producto. Decidir: congelar / exponer y probar / retirar.

## Propuesta de diseño (aún sin implementar)

| # | Cambio propuesto | Justificación |
|---|---|---|
| D1 | Alinear reintentos con la referencia: `retry_delay_min ≥ 15`, `retry_max` 0..10 con 0 = desactivar, y filtro de fallos transitorios | Recuperar el freno documentado y la llave de apagado |
| D2 | Si se conserva la semántica local de "rondas de 2", documentarla y **no** permitir 0 como "desactivar" (o cambiar el comentario) | Evitar contradicción código/comentario |
| D3 | Añadir validación en el cliente con `limite()` como la referencia | Evitar escrituras de `0` por campo vacío |
| D4 | Exponer `metodo_texto` con los 4 valores y valor por defecto `teclado`; sugerir `pasteEvent` solo en documentación | El motor ya lo soporta; es configuración pendiente de uso |
| D5 | Exponer los 6 valores de `tiempos.valores` y quitar `normal` del selector (o añadirlo al backend) | Coherencia UI/backend |
| D6 | Decidir cuenta B: primero congelar y documentar; no activar alternación sin tests de coordinación | Riesgo de turnos/cursores sin verificar |
| D7 | Exponer solo lectura de `_breaker`, `_ultimoIntento`, `lote_desde` en un panel "Estado del publicador" | Observabilidad sin abrir escritura peligrosa |
| D8 | Si se vuelven a exponer secretos, usar `_api_key_set` / `_access_token_set` y el merge actual | No repetir el bug de la máscara |
| D9 | Reescribir documentación desde el baseline real | Alinear expectativas operativas |
| D10 | Externalizar constantes gradualmente (primero imágenes y timeouts) | Reducir valores mágicos sin big bang |

## Estrategia de validación (Fase 5)

1. **Aislamiento:** toda prueba con `DANIMARVIS_DB` y `DANIMARVIS_ENV_PATH` apuntando a archivos temporales. Nunca contra `data/danimarvis.db`.
2. **Tests a recuperar de la referencia**, en este orden:
   - `test-settings-merge.mjs` — secretos enmascarados y merge campo por campo.
   - `test-persistencia-config.mjs` — config sobrevive a reinicio; BD dañada recupera key.
   - `test-tiempos.mjs` — paridad del literal `TIEMPOS_UI` entre front y backend.
   - `test-limites-agenda.mjs`, `test-tope-hora.mjs`, `test-gap.mjs` — ritmo y breaker.
   - `test-metodo-texto.mjs`, `test-lote-grupos.mjs` — compositor y picker.
   - `test-cuentas.mjs`, `test-coordinacion.mjs` — solo si se decide activar A/B.
3. **Prueba segura de publicación:** `dry-run` → `prepare` con **un solo destino**. Nunca un lote completo: consume el cap diario y puede provocar corte silencioso de Facebook (documentado en la referencia).
4. **Verificación de no-regresión:** `npm run verificar` antes y después; comparar `publish_config` y conteos de cola.

## Lote 6.1 — Ejecutado (2026-11-30)

Archivo modificado: **`public/js/views/settingsView.js`** (único). Sin cambios en backend, defaults ni BD.

| Parte | Cambio |
|---|---|
| D3 | `num()` reemplazado por `limite()` / `limiteDecimal()` con los rangos exactos de `config.js`. Campo vacío cae al default, nunca `0`. `gap_max_min` nunca baja del mínimo, como en el backend. `ap_to` llega a 24 y `ap_tick` a 120. |
| D4 | Nueva tarjeta «Técnica para poner el texto» con las 4 técnicas y whitelist al guardar; aviso para `ctrlv`. |
| D5 | Perfil `normal` eliminado. Se exponen los 6 valores de `tiempos.valores` con min/max/step de `TIEMPOS_UI`, editables solo en «Personalizado». Los valores personales se conservan al cambiar de perfil. |
| Extra | La cuenta A se pinta con los valores **efectivos** de `/api/status` cuando no hay valor guardado, para que un guardado con campos vacíos no congele lo que venía del entorno. |

**Validación ejecutada:**
- `node --check public/js/views/settingsView.js` → OK.
- Paridad byte-a-byte del literal `TIEMPOS_UI` de la vista contra `src/lib/groupPublisher/tiempos.js` → OK.
- Pureza del merge: un payload de «Guardar todo» no pisa secretos enmascarados, `agenda.lote_desde`, `coordination` ni la cuenta B → OK.
- Persistencia contra **BD temporal** (`DANIMARVIS_DB` aparte): los getters leen master, agenda, worker, `metodo_texto` y tiempos guardados por la UI → OK.
- `npm run verificar` sobre la BD real: mismos conteos y mtime; sin cambios.

Scripts de verificación (temporales, fuera del proyecto): `C:/Users/Admin/AppData/Local/Temp/opencode/verificar-6.1.mjs` y `verificar-6.1-db.mjs`.

## Lote 6.2 — Ejecutado (2026-11-30)

Archivos modificados: `src/lib/groupPublisher/config.js`, `src/lib/groupPublisher/poster.js`,
`src/lib/groupPublisher/cola.js`, `src/db/database.js`, `public/js/views/settingsView.js`,
`package.json`; nuevo: `scripts/test-reintentos.mjs`.

| Parte | Cambio |
|---|---|
| D1 | `retry_delay_min` default **15 min** (antes 2). `retry_max` pasa a **0..10** y 0 desactiva. Solo se reencolan fallos transitorios de red/timeout. |
| D2 | Se adopta la semántica de la referencia en lugar de documentar las rondas de 2: **un intento por corrida**, reintentos diferidos y con tope. Se elimina `retryBatch`. |
| Seguridad | Nueva función pura `shouldAutoRetry()` en `poster.js`: excluye `mode !== 'publish'`, cancelados, `revisar`, `auto_retry: false`, mensajes deterministas y `maxRetries: 0`. |
| UI | Campos «Reintentos adicionales (0 = desactivar)» 0..10 y «Espera antes de cada reintento» 1..1440 con aviso de 15 min recomendados. |
| Migración | `migratePublishConfig()` corre **una vez** (`_retry_migrado`): esperas 1..14 min → 15 y el viejo `retry_max: 1` (que significaba "sin reintentos") → 0. No pisa ajustes hechos después del cambio. |
| Test | `npm run check` → `scripts/test-reintentos.mjs`, con BD y `.env` temporales. Cubre decisión pura, clamps, migración e idempotencia, y que la cola ya no tenga rondas rápidas. |

**Validación ejecutada:**
- `node --check` en los 6 archivos modificados + el test → OK.
- `npm run check` → 4 comprobaciones + cierre OK (BD temporal; datos reales intactos).
- `npm run verificar` sobre la BD real → 0 pendientes, 0 vencidos, 96 errores históricos, archivo sin modificar.
- Verificación del lote 6.1 repetida → OK.

**Punto de revert:** no hay git; para volver al estado previo a 6.2 basta deshacer los bloques marcados
`reintentos` en `config.js` (default 2, clamp 1..6), quitar `shouldAutoRetry` de `poster.js`,
restaurar el bucle `retryBatch` en `cola.js`, quitar el bloque `3b` de `database.js`,
volver los dos campos de reintentos en `settingsView.js` y sacar el script `check` de `package.json`.
El marcador `_retry_migrado` puede borrarse de la BD si se quiere repetir la migración.

Hashes al cierre del lote: `config.js` `9c175713…`, `poster.js` `a16be68b…`, `cola.js` `6106d19d…`,
`database.js` `660eecc1…`, `settingsView.js` `b9e8a0b8…`, `test-reintentos.mjs` `6191ab0f…`.

## Lote 6.3 — Ejecutado (2026-11-30)

Archivos modificados: `src/lib/groupPublisher/estado.js`, `src/lib/groupPublisher/limites.js`,
`src/lib/groupPublisher/index.js`, `src/server.js`, `public/js/views/settingsView.js`, `package.json`;
nuevo: `scripts/test-estado.mjs`.

| Parte | Cambio |
|---|---|
| D7 | `/api/status` incorpora `estado` con tres bloques: `breaker` (fallos seguidos, pausa activa, minutos para reanudarse, motivo y fecha), `ultimo_intento` (hora, hace cuánto y gap sorteado) y `lote_desde`. |
| Solo lectura | `estadoDelPublicador()` y `leerUltimoIntento()` solo leen la BD; no escriben, no rearman relojes ni disparan corridas. Se exportan por el barrel `index.js`. |
| UI | Tarjeta «Estado del publicador (solo lectura)» en Ajustes, junto al interruptor maestro. Sin inputs: se actualiza al recargar o al guardar. |
| Tolerancia | Si el servidor no envía `estado` (versión anterior), la vista muestra los campos vacíos sin romperse. Las cadenas se escapan antes de pintarlas. |

**Validación ejecutada:**
- `node --check` en los 6 archivos → OK.
- `npm run check` → tests de reintentos y de estado, ambos con BD temporal; el de estado comprueba que la BD no cambia tras leer.
- Servidor efímero en el puerto 3999 con BD temporal: `GET /api/status` devuelve `estado.breaker`, `estado.ultimo_intento` y `estado.lote_desde` → OK.
- Verificación de 6.1 y 6.2 repetida; `npm run verificar` y mtime de la BD real sin cambios.

**Punto de revert:** quitar `leerUltimoIntento()` de `estado.js` y su export en `index.js`, quitar
`estadoDelPublicador()` de `limites.js` y su export, sacar `estadoDelPublicador` del import y del
`res.json` en `server.js`, eliminar la tarjeta de `settingsView.js`, dejar `check` solo con
`test-reintentos.mjs` y borrar `scripts/test-estado.mjs`.

Hashes al cierre del lote: `estado.js` `180d0043…`, `limites.js` `7d442fd0…`, `index.js` `1a0d71ca…`,
`server.js` `4a5f3274…`, `settingsView.js` `64358f23…`, `test-estado.mjs` `97800ab3…`.

## Lote 6.4 — Ejecutado (2026-11-30)

Archivos de código modificados: `src/lib/accountConfig.js`, `src/lib/groupPublisher/cola.js`, `src/lib/groupPublisher/index.js`, `src/server.js`, `public/js/views/settingsView.js`, `.env.example`; nuevos: `scripts/test-cuentas.mjs`, `scripts/verificar-cuentas-dryrun.mjs`. Configuración real modificada: `.env` y `publish_config.cuentas` de `data/danimarvis.db`.

| Parte | Cambio |
|---|---|
| D6 — activación | `FB_FORCE_ACCOUNT` ahora fuerza **solo** si vale exactamente `A` o `B`. Vacío/inválido/ausente deja mandar `cuentas.modo`. Antes el default caía a A y tapaba la BD. |
| Turnos | `siguienteCuenta()` se extrajo como función pura y se exporta: `alternado` da A, B, A, B…; `A`/`B` fijan una sola cuenta. No se tocó el candado de turnos ni la coordinación HTTP. |
| UI | Tarjeta «Cuenta B y modo A+B» con selector `alternado | Solo A | Solo B`, perfil/puerto/proxy/perfil FB esperado de B, botones propios de Chrome y verificación de sesión. Si el entorno fuerza otra cuenta, lo avisa. |
| Dry-run | `updateQueue()` ya no marca una simulación como error/`auto:publicado`: ahora guarda `status = 'dry-run'` y nota `auto:simulado`. `/api/status` informa `modo: alternado` cuando no hay modo guardado, en vez de mentir con `A`. |
| Configuración real | `.env`: `FB_FORCE_ACCOUNT=A` comentado y `FB_DEBUG_PROFILE` apuntando al perfil real de A en Windows. BD: A/B con `chrome-profiles/account-a` y `account-b`, puertos 9222/9223 y los dos IDs de Facebook detectados; `modo: alternado`. |

**Respaldo previo:** `data/danimarvis.db.backup-antes-6.4b` y `.env.backup-antes-6.4b` (SHA-256 de la BD antes: `d18a1d83…`).

**Validación ejecutada:**
- `node --check` en los 6 archivos de código → OK.
- `npm run check` → 5 suites OK. La nueva `test-cuentas.mjs` cubre turnos, precedencia del force, perfiles de A/B, merge por cuenta, patrón de la UI, `/api/status` y el aviso de force. Todo con BD y `.env` temporales; **no publica**.
- `node scripts/verificar-cuentas-dryrun.mjs "https://www.facebook.com/groups/269594587552830/"` → cuenta **B**, puerto **9223**, perfil FB `100064307757305`, `modo=dry-run`, `published=0`, poster `dry-run`, fila en BD `dry-run`. El poster escribió el compositor de B y **no hizo clic en Publicar**.
- Servidor reiniciado: `/api/status` informa `modo: alternado`, `account: A`, perfiles Windows y `retry_delay_min: 15` ya migrado. `npm run verificar`: 0 pendientes, 0 vencidos, 96 errores históricos, sin cambios.

**Punto de revert:** para volver al estado anterior, restaurar `.env` y `data/danimarvis.db` desde los backups y reiniciar. En el código: reponer el `|| 'A'` y el comentario de cuenta única en `accountConfig.js`, quitar `siguienteCuenta` y la rama `dry-run` de `cola.js`, su export en `index.js`, el `modo: String(cuentasCfg.modo || 'A')` original en `server.js`, la tarjeta B y sus handlers en `settingsView.js`, y sacar `test-cuentas.mjs` del `check`.

Hashes al cierre del lote: `accountConfig.js` `ab5e4fb7…`, `cola.js` `05121ca1…`,
`index.js` `ab49cf8b…`, `server.js` `de80a9ea…`, `settingsView.js` `9eebd4fb…`,
`.env.example` `ab15e3e7…`, `package.json` `1e368e25…`, `test-cuentas.mjs`
`1c9e7091…`, `verificar-cuentas-dryrun.mjs` `23b5698f…`, `README.md` `10472585…`,
`ESTADO-ENTORNO.md` `ec0741be…`, `ESTADO-ACTUAL.md` `4fd98b19…`,
`diferencias-grupos-vs-danimarvis.md` `e9665695…`,
`matriz-configuracion-fb-publisher.md` `92b87a12…`. (`plan-configuracion.md`
cambia su propio hash al registrar esta lista.)

## Lote 6.5 — Ejecutado (2026-11-30)

Archivos modificados: `src/lib/settingsMerge.js`, `src/server.js`,
`public/js/views/settingsView.js`, `package.json`, `README.md`,
`docs/ESTADO-ACTUAL.md`, `docs/analisis/diferencias-grupos-vs-danimarvis.md`;
nuevo: `scripts/test-secretos.mjs`.

| Parte | Cambio |
|---|---|
| D8 | Tarjeta «Secretos guardados» en Ajustes con dos inputs `type="password"` (API key de IA y token de Facebook). Si el GET entrega `_api_key_set` / `_access_token_set` (o la máscara de un servidor anterior), el input se pinta **vacío** y aparece una casilla para quitar el valor. |
| Envío | El payload solo incluye `ai.api_key` / `facebook.access_token` cuando el usuario escribió algo nuevo; si marca quitar, envía `remove_ai_key` / `remove_fb_token`. Nunca se reenvía la máscara. El merge existente conserva vacío, máscara y basura no-ASCII. |
| Centralización | `settingsConMascaras()` pasa de `server.js` a `settingsMerge.js` sin cambiar su salida: el mismo módulo decide cómo se muestra y cómo se guarda un secreto. |
| Límite documentado | Quitar la API key la borra de la BD, pero `secrets.js` la reinyecta desde el `.env` de respaldo en el próximo arranque. La UI lo avisa y explica que hay que quitar `DANIMARVIS_AI_KEY` del `.env` para borrarla del todo. El token no tiene respaldo. |

**Validación ejecutada:**
- `node --check` en los 4 archivos de código → OK.
- `npm run check` suma `scripts/test-secretos.mjs` → 4 suites OK.
- El test cubre: GET enmascarado con banderas; máscara/vacío/no-ASCII no pisan secretos; valor ASCII sí reemplaza; `remove_*` gana y no queda persistido; cursor de lote, cuenta B, coordinación y otros campos se conservan; patrón de la vista; ciclo HTTP real con BD temporal (PUT → GET → PUT con máscara → volcado de BD); borrado por flag; y restauración desde `.env` tras reinicio.
- Regresión de 6.1, 6.2, 6.3 y 6.6 repetida; `npm run verificar` y la BD real intactos.

**Punto de revert:** sacar la tarjeta «Secretos guardados», `escAttr`, las banderas
`aiSet`/`fbSet` y el bloque `secreto` del payload en `settingsView.js`; reponer
`settingsConMascaras()` dentro de `server.js` y su import de `MASCARA`; quitar el
cuarto comando de `check` en `package.json` y borrar `scripts/test-secretos.mjs`.
El merge y `secrets.js` **no se cambiaron**: no hay nada que deshacer ahí.

Hashes al cierre del lote: `settingsMerge.js` `7263fe0b…`, `server.js` `df4fbae2…`,
`settingsView.js` `1f890b45…`, `test-secretos.mjs` `b315b99c…`, `package.json` `c6b499cc…`.

## Lote 6.6 — Ejecutado (2026-11-30)

Archivos modificados: `README.md`, `ESTADO-ENTORNO.md`, `src/lib/constantes.js` (nuevo),
`src/server.js`, `src/routes/pubQueue.js`, `src/routes/agenda.js`,
`src/lib/groupPublisher/cola.js`, `src/lib/groupPublisher/poster.js`, `package.json`;
nuevos: `docs/ESTADO-ACTUAL.md`, `scripts/test-constantes.mjs`.

| Parte | Cambio |
|---|---|
| D9 | `docs/ESTADO-ACTUAL.md` documenta la configuración y la cola **medidas** (master true, worker false, 0 pendientes, 96 errores, cuenta forzada A). README apunta a él, corrige el interruptor, los límites, la lista de Ajustes y el estado A/B. `ESTADO-ENTORNO.md` conserva el registro histórico de Fedora pero marca las cifras ya no vigentes. |
| D10 | `src/lib/constantes.js` centraliza 50 imágenes, 5 MiB, 600 s de guarda del poster y 660000 ms de timeout. Los consumidores ESM dejan de repetir los literales. **Ningún valor cambió.** El hijo CommonJS conserva su `600` y el test lo vigila. |
| Test | `npm run check` suma `scripts/test-constantes.mjs`: comprueba los números y que no queden literales sueltos. |

**Validación ejecutada:**
- `node --check` en los 7 archivos de código → OK.
- `npm run check` (reintentos, estado y constantes) → OK.
- Regresión de 6.1, 6.2 y 6.3 repetida; `npm run verificar` → mismos conteos y mtime.
- Sin changed values: `TIMEOUT_POSTER_MS === 660000`, `MAX_BYTES_IMAGEN === 5242880`, `MAX_IMAGENES_PUBLICACION === 50`.

**Punto de revert:** borrar `src/lib/constantes.js`, `docs/ESTADO-ACTUAL.md` y
`scripts/test-constantes.mjs`; reponer los literales en `server.js`, las dos rutas,
`cola.js` y `poster.js`; quitar el tercer comando de `check` en `package.json`; y
deshacer los párrafos marcados en `README.md` / `ESTADO-ENTORNO.md`.

Hashes al cierre del lote: `constantes.js` `a8769f92…`, `server.js` `ac8820ea…`,
`pubQueue.js` `e66d9f6e…`, `agenda.js` `05fc5d5b…`, `cola.js` `f252b827…`,
`poster.js` `ffb9cd6f…`, `test-constantes.mjs` `11d17068…`, `README.md` `118362ca…`,
`ESTADO-ENTORNO.md` `efaaccc9…`, `ESTADO-ACTUAL.md` `eeaa0113…`.

## Fase 6 — Lotes de implementación propuestos (requieren tu OK)

| Lote | Contenido | Riesgo |
|---|---|---|
| 6.1 | D3 + D4 + D5 (UI coherente: clamp, técnica de texto, tiempos) | ✅ **Hecho y validado** |
| 6.2 | D1/D2 (reintentos) + tests de ritmo | ✅ **Hecho y validado** |
| 6.3 | D7 (panel de estado solo lectura) | ✅ **Hecho y validado** |
| 6.4 | D6 (decisión A/B) + tests de cuentas/coordinación | ✅ **Hecho y validado** (A+B activo; dry-run en B, sin publicar) |
| 6.5 | D8 (secretos en UI) + tests de merge/persistencia | ✅ **Hecho y validado** |
| 6.6 | D9 + D10 (documentación y constantes) | ✅ **Hecho y validado** |

Cada lote se ejecuta por separado, con verificación y punto de revert. Sin "big bang".

## Criterios de aceptación

- `publish_config` guardado → leído → aplicado sin pérdida de secretos ni de cursores.
- Ningún control de UI pueda escribir un valor fuera del rango que el backend acepta.
- Toda opción visible en UI tenga un consumidor real en backend/poster.
- Tests de configuración corriendo con BD temporal, sin tocar datos reales.
- Documentación acorde al baseline medido.

## Riesgos abiertos

- Facebook puede dejar de aceptar envíos sin avisar; el sistema solo lo detecta por señales indirectas (`SIN_LOTE`, posts a 1 grupo en vez de 9).
- La sesión de Facebook se reestablece manualmente; automatizar el login viola los términos y dispara bloqueos.
- Activar A/B sin probar turnos/cursores puede duplicar o perder destinos.
- Cualquier cambio de defaults debe hacerse con migración explícita: sobrescribir `publish_config` a ciegas destruye key, límites y cursor (fallo ya ocurrido en la referencia el 2026-10-03).

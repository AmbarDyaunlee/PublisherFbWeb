# Diferencias `DaniMarvis-Store` ↔ `fb-publisher` (alcance: publicación automática en grupos)

> Solo se comparan las dimensiones que `fb-publisher` intenta cubrir.
> Referencia fijada: `DaniMarvis-Store` @ `5232ccbc7c52491984646aca5ba40c548588d23d` (clon sparse en temp, README generado 2026-11-19).
> Local: `fb-publisher`, sin historial git. Generado 2026-11-30, solo lectura.
>
> **Actualización posterior:** esta es la foto del análisis inicial. Los lotes
> 6.1, 6.2, 6.3, 6.4, 6.5 y 6.6 ya se ejecutaron: el estado vigente de cada fila
> está en `plan-configuracion.md` y el medido en `../ESTADO-ACTUAL.md`.

## 1. Frontera de alcance

`fb-publisher` es el "Módulo C" extraído: publicación a grupos de Facebook vía CDP con Chrome real, sesión persistente y login manual. **No** cubre, por diseño:

- CRUD de productos/proveedores/ventas/categorías, comisiones, garantías, OCR de listas de precios.
- Generación de imágenes 1080x1080, exportación PDF, IA de descripciones/fondos.
- Publicación en Página/Instagram por Graph API, rutinas de Página, ranking de grupos, catálogo público GitHub Pages, backups/restores, autenticación de usuario.

Esas áreas se excluyen del comparativo. Aparecen solo cuando comparten una clave de `publish_config` (por ejemplo `ai.*` o `facebook.*`, que existe en ambos pero no tiene consumidor de grupos).

## 2. Comparativa por dimensión del publicador

| Dimensión | DaniMarvis-Store | fb-publisher | Resultado |
|---|---|---|---|
| Motor de publicación | Puppeteer + CDP, Chrome con perfil persistente, `--user-data-dir`, login manual | Igual | **Idéntico** |
| Cola y estados | `publication_queue`, `pending_approval`, notas, reencolado | Igual | **Idéntico** |
| Plantillas de texto | Placeholders `{FECHA}`, `{NOMBRE}`, `{PRECIO}`, `{PUBLISH_TEXT}` | Igual | **Idéntico** |
| Técnica de texto | 4 métodos con fallback a `teclado`, verificación del compositor | Igual en backend/poster; **sin control en la UI** | Motor igual, config incompleta |
| Lote de grupos | Picker "Añadir grupos", 9 por publicación, cursor `lote_desde` | Igual; UI local expone `grupos_por_post` (la original no) | Equivalente / UI divergente |
| Ritmo (gap, tope/hora, dedupe, breaker) | Dos relojes: worker con límites + disparador por fecha | Iguales clamps y consumidores | **Idéntico en backend** |
| Reintentos | Solo fallos transitorios, diferidos, 15 min, `retry_max` 0..10 | Cualquier fallo salvo `revisar`, 2 intentos seguidos, 2 min, `retry_max` 1..6 | **Divergente (riesgo)** |
| Detección de fallos | `sesion`, `noBrowser`, `revisar` (indeterminado, no alimenta breaker) | Igual | **Idéntico** |
| Cuentas | A/B reales con alternación, turnos, proxy por cuenta, verificación de perfil | Backend A/B completo; `FB_FORCE_ACCOUNT=A` fuerza una sola cuenta | **Divergente (legacy activo)** |
| Coordinación multi-instancia | API `/api/coordination`, `COORD_URL`/`COORD_TOKEN`, reparto de lotes | Mismo código, sin documentación de producto | Legacy sin superficie |
| Modos | `publish`, `prepare`, `dry-run` | Igual | **Idéntico** |
| Secretos | Máscara + merge campo por campo, `.env` respaldo, BD gana | `settingsMerge.js` y `secrets.js` idénticos | **Idéntico** |
| Auth HTTP | JWT + rate limits en `/api` | Sin auth (panel local) | Divergencia deliberada |
| UI de ajustes | Cuentas A/B, técnica de texto, tiempos finos, IA/token FB, plantilla | Master/agenda/worker/cuenta A/perfil de tiempos; sin técnica, sin B, sin secretos | **GAP principal** |
| UI de publicaciones | Planificador, duplicar día, distribución, rotación, polling 45 s | Byte-idéntica | **Idéntico** |
| Pruebas | 28 scripts (`test-*.mjs`, `check-*.mjs`), `npm run check` | `verificar-db.mjs` + scripts operativos; sin `test` | **GAP** |
| Documentación operativa | `docs/PUBLICADOR_GRUPOS.md` (53 KB), guía Meta, README con anécdotas y causas | `README.md` + `ESTADO-ENTORNO.md` desactualizados | **GAP** |

## 3. Diferencias confirmadas (resumen ejecutivo)

1. **El motor no es la diferencia.** El backend de configuración es casi un clon: mismos defaults (salvo reintentos), mismos clamps, mismos consumidores, mismos getters, mismo merge de secretos.
2. **La semántica de reintentos cambió.** La versión local reintenta más rápido y con más fallos; perdió el filtro `esFalloTransitorio` y la opción `retry_max: 0` de desactivar. El comentario local todavía afirma lo contrario.
3. **La cuenta B es código vivo con producto de una sola cuenta.** `cuentas.modo: alternado` está guardado en la BD real, pero `FB_FORCE_ACCOUNT=A` gana; `lote_retry` queda inerte porque el scheduler exige `alternado`.
4. **La UI local tiene más agenda y menos publicador.** Expone tick, grupos por post, modo de gap y lote_retry (que la original no expone), pero oculta técnica de texto, valores finos de tiempos, cuenta B, tokens y cursores.
5. **Un valor de UI no existe en el backend:** `normal` en el selector de perfil de tiempos. Se guarda, el merge hace fallback y el usuario ve cómo "se pierde" la elección.
6. **La documentación local describe otro estado:** habla de 29 vencidos, `master.on: false` y perfiles `C:/Users/Dani/...`; el baseline real tiene 0 vencidos, `master.on: true` y perfil `/home/dani/...`.
7. **Falta la red de seguridad de tests.** No existen los `test-tiempos.mjs` / `test-lote-grupos.mjs` que los propios comentarios citan.

## 4. Cuenta B y código A/B legacy

| Elemento | Estado en local |
|---|---|
| `cuentas.A/B.{label,profileDir,debugPort,proxy,fbProfile}` | Backend completo, equivalente al original; UI solo A |
| `cuentas.modo` | Se guarda (`alternado`) pero `accountConfig.js:77-79` fuerza A por entorno |
| `cuentas.ultima` | Se escribe en merge, nunca se lee (huérfano en ambos) |
| Turnos / `coordination.turno.*` | API y lógica presentes; sin UI ni documentación |
| `coordination.destino_cursor` | Presente; el merge descarta lo que envía el cliente (correcto) |
| `lote_retry` | Checkbox visible pero inerte con la cuenta A forzada |
| `PROXY_SERVER`, `ACCOUNT_ID`, `COORD_URL`, `COORD_TOKEN` | Los lee el código; `.env.example` local documenta solo `FB_FORCE_ACCOUNT`, `FB_DEBUG_PORT`, `FB_DEBUG_PROFILE`, `PROXY_SERVER` |

Conclusión: no conviene borrar ni activar este código "porque sí". Requiere una decisión de producto explícita: (a) documentar como legacy y congelar, (b) exponerlo y probarlo, o (c) retirarlo de forma planificada.

## 5. Pruebas, documentación y variables de entorno

**Tests.** La referencia tiene 26 `test-*.mjs` más `check-imports.mjs` / `check-carga.mjs`, cableados en `npm run check` (`REF/package.json:11`). Local solo existen `start`, `dev` y `verificar` (`LOCAL/package.json:7-10`); no hay ningún `test-*`. Los más relevantes que faltan:

| Test | Qué verifica |
|---|---|
| `test-settings-merge.mjs` | Máscara/no-ASCII no pisa secretos; `remove_*` borra; actualización parcial de `agenda` conserva `lote_desde` |
| `test-persistencia-config.mjs` | Config sobrevive migraciones/reinicio; key se recupera de `.env` controlado; `.env` real queda intacto |
| `test-cuentas.mjs` | A hereda entorno, B no; guardado gana; guardar A no borra B |
| `test-coordinacion.mjs` | Turnos, expiración, cursor compartido, token 401 |
| `test-limites-agenda.mjs` / `test-gap.mjs` / `test-tope-hora.mjs` | Gap desde arranque, breaker, tope/hora, dedupe, `revisar` |
| `test-tiempos.mjs` / `test-metodo-texto.mjs` / `test-lote-grupos.mjs` | Paridad front/backend de tiempos, fidelidad del texto, wraparound del lote |

**Documentación.** `docs/PUBLICADOR_GRUPOS.md` (53 KB) y el README de la referencia explican por qué existen los límites: el incidente de 30 publicaciones en 2 h, la diferencia entre relojes, el sorteo único del gap en modo rango, el techo real de ~10–11/h, `SIN_LOTE`, el riesgo de mutex con el ranking, los flags de fallo y los costes de cada técnica de texto. Local tiene una tabla estática y seis síntomas genéricos; además `ESTADO-ENTORNO.md` se contradice con su propia tabla de límites y con el baseline real.

**Variables de entorno.** `.env.example` local documenta 7 variables. El código usa además, sin documentar: `ACCOUNT_ID`, `COORD_URL`, `COORD_TOKEN`, `DANIMARVIS_ENV_PATH`, `DANIMARVIS_AI_KEY`, `CHROME_PATH`, `FB_CONFIRM_RED`, `MEDIA_DEBUG`. La referencia no tiene `.env.example`, pero las documenta en su README.

## 6. Constantes duras locales

| Constante | Valor | Ubicación |
|---|---|---|
| Máximo de imágenes por publicación | 50 | `routes/agenda.js:23`, `routes/pubQueue.js:19` |
| Tamaño máximo de upload / JSON | 5 MB / 50 MB | `server.js:39-50` |
| Guard del poster / timeout del padre | 600 s / 660 s | `lib/groupPublisher/poster.js:71-111` |
| Reintento de lote fallido | 30 min | `lib/groupPublisher/schedulers.js:527-559` |
| Perfil de Chrome histórico | `C:/Users/Dani/fb-leave/...` | `lib/accountConfig.js:10,23-25` |
| Candidatos de `chrome.exe` | rutas fijas Windows | `lib/chromeLauncher.js:21-25` |
| Plantilla/modelo/prompt de IA | sembrados en BD | `db/database.js:399-424` |

En la referencia varias de estas están documentadas y algunas son configurables; en local no hay superficie para cambiarlas.

## 7. Estado operativo local (baseline 2026-11-30)

- 0 pendientes y 0 vencidos; 96 filas en error **históricas**, 0 duplicados.
- Sesión de Facebook: requiere re-login manual; no se automatiza en ninguno de los dos proyectos.
- `ESTADO-ENTORNO.md` registra 3035/4050 referencias de imágenes ausentes (271 entre 29 pendientes) y un último `prepare` fallido tras 8m26s con "No se encontró el compositor del grupo". Ese escenario ya no es reproducible con el baseline actual (0 pendientes), pero el riesgo sigue documentado.

## 8. Fuentes

- Referencia: clon sparse `C:/Users/Admin/AppData/Local/Temp/opencode/dani-ref` @ `5232ccbc…`; `backend/lib/groupPublisher/*`, `backend/lib/accountConfig.js`, `backend/lib/settingsMerge.js`, `backend/lib/secrets.js`, `frontend/js/views/settingsView.js`, `scripts/`, `docs/PUBLICADOR_GRUPOS.md`, `README.md`.
- Local: `src/`, `public/js/views/`, `scripts/`, `.env.example`, `README.md`, `ESTADO-ENTORNO.md`.
- Matriz detallada: `docs/analisis/matriz-configuracion-fb-publisher.md`.

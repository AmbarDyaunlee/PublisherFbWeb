# Matriz de configuración — `fb-publisher`

> Alcance: **solo publicación automática en grupos de Facebook y su configuración**.
> Referencia: `DaniMarvis-Store`, commit fijado `5232ccbc7c52491984646aca5ba40c548588d23d`.
> Local: `fb-publisher` (sin repo git; `src/` equivale al `backend/` del original).
> Generado: 2026-11-30. Solo lectura; **no se modificó código ni datos**.
>
> **Actualización posterior:** el lote 6.4 activó A+B: `FB_FORCE_ACCOUNT` pasó a
> ser opcional, `cuentas.modo: alternado` manda y la UI expone la cuenta B. El
> estado vigente está en `plan-configuracion.md` y `../ESTADO-ACTUAL.md`.

## 1. Baseline real de la base local

Obtenido con `npm run verificar` (el script declara explícitamente que no modifica el archivo):

| Dato | Valor |
|---|---|
| Base | `data/danimarvis.db`, 15.03 MB, modificada 2026-11-30T11:57:47Z |
| Grupos / productos | 107 / 490 (490 activos) |
| Publicaciones | 3484 (3009 publicadas, 395 canceladas, 129 archivadas, 96 error, 33 omitidas) |
| Pendientes / vencidos / duplicados | 0 / 0 / 0 |
| `master.on` | `true` |
| `autopublish` | `enabled: false`, `mode: publish` |
| `agenda` | `auto: true`, `tick_min: 1`, `catchup_hours: 24`, `grupos_por_post: 9`, `min_gap_min: 1`, `gap_modo: rango`, `gap_max_min: 3`, `max_per_hour: 21`, `dedupe_hours: 1`, `breaker_failures: 3`, `breaker_cooldown_min: 7`, `auto_retry: true`, `retry_max: 2`, `retry_delay_min: 2`, `lote_retry: true` |
| `cuentas` | `modo: alternado` guardado, pero el módulo fuerza cuenta A; `A.profileDir = /home/dani/Proyectos/Publicador/fb-leave/fb-debug-perfil`, `A.debugPort = 9222` |
| Plantilla | presente |

**Divergencia documental:** `README.md` / `ESTADO-ENTORNO.md` describen `master.on: false`, 29 pendientes vencidos y rutas de perfil `C:/Users/Dani/...`. El estado real es distinto. La documentación debe reescribirse desde este baseline antes de cualquier cambio.

## 2. Leyenda

- **Igual**: mismo default, mismo clamp y mismo consumidor.
- **Divergente**: cambió default, semántica o validación.
- **Solo backend**: existe en código/DB pero no tiene control en la UI.
- **UI-estrecha**: la UI permite menos valores que el backend.
- **Huérfano**: se escribe o siembra pero no se lee.

Rutas: `R` = referencia (`backend/`), `L` = local (`src/`).

## 3. Matriz de claves `publish_config`

| Clave | Default R / L | Validación R / L | Consumidor principal | UI local | Estado |
|---|---|---|---|---|---|
| `master.on` | `true` / `true` | `!== false` | `schedulers.js:55,376`, `cola.js:614` | Sí (`ms_on`) | Igual |
| `autopublish.enabled` | `false` / `false` | solo spread | `schedulers.js:51` | Sí | Igual |
| `autopublish.mode` | `publish` / `publish` | enum `publish|prepare` | `cola.js:339` / `:334` | Parcial | Igual |
| `autopublish.daily_cap` | `6` / `6` | `≥1` | `cola.js:158` | Sí | Igual |
| `autopublish.hours_from` / `hours_to` | `8` / `21` | sin clamp (numérico en lectura) | `estado.js:127` | Sí | Igual |
| `autopublish.min_gap_min` | `45` / `45` | `≥5` | `cola.js:166` | Sí | Igual |
| `autopublish.worker_batch` | `3` / `3` | `1..20` | `cola.js:148,662` | Sí | Igual |
| `autopublish.tick_min` | `5` / `5` | `1..120` | `schedulers.js:20` | Sí (UI `1..60`) | UI-estrecha |
| `autopublish.cooldown_min` | eliminado | migración lo borra | ninguno | No | Huérfano |
| `agenda.auto` | `true` / `true` | `!== false` | `schedulers.js:371,487` | Sí | Igual |
| `agenda.tick_min` | `1` / `1` | `1..15` | `schedulers.js:215` | Sí (UI `1..10`) | UI-estrecha |
| `agenda.catchup_hours` | `24` / `24` | `0..168`, NaN→default | `schedulers.js:392` | Sí (UI `1..168`) | UI-estrecha |
| `agenda.grupos_por_post` | `9` / `9` | `1..30` | `cola.js:473` / `:469` | Sí (UI `1..20`) | UI-estrecha |
| `agenda.lote_desde` | `''` / `''` | solo string | `config.js:123`, `coordination.js:84,180` | No | Solo backend (cursor vivo) |
| `agenda.min_gap_min` | `5` / `5` | `1..1440` | `limites.js:115,128,160` | Sí (UI `1..180`) | UI-estrecha |
| `agenda.gap_modo` | `fijo` / `fijo` | enum `fijo|rango` | `limites.js:114,129` | Sí | Igual |
| `agenda.gap_max_min` | `= min_gap_min` | `max(min, min(1440, >0))` | `limites.js:116,130,162` | Sí (UI `1..180`) | UI-estrecha |
| `agenda.max_per_hour` | `12` / `12` | `1..60` | `limites.js:191`, `schedulers.js:305` | Sí | Igual |
| `agenda.dedupe_hours` | `6` / `6` | `0..168` con `Number.isFinite` | `schedulers.js:306,411` | Sí | Igual |
| `agenda.breaker_failures` | `3` / `3` | `1..20` | `limites.js:80` | Sí | Igual |
| `agenda.breaker_cooldown_min` | `60` / `60` | `5..1440` | `limites.js:85` | Sí | Igual |
| `agenda.auto_retry` | `true` / `true` | `!== false` | `cola.js:282` / `:280` | Sí | Semántica divergente |
| `agenda.retry_max` | `2` / `2` | **`0..10` / `1..6`** | `cola.js:284` / `:281` | Sí | **Divergente** |
| `agenda.retry_delay_min` | **`15` / `2`** | `1..1440` | `cola.js:287` / `:283` | Sí (UI `1..120`) | **Divergente** |
| `agenda.lote_retry` | `false` / `false` | `=== true` | `cola.js:681` / `:683` | Sí | Igual |
| `metodo_texto` | `teclado` / `teclado` | whitelist de 4 | `config.js:189` → `poster.js:95` | **No** | Solo backend |
| `tiempos.perfil` | `seguro` / `seguro` | `PERFIL_NOMBRES` al escribir | `tiempos.js:99-105` | Sí | Igual |
| `tiempos.valores.*` | `tiempos.js:21-28` | rangos `tiempos.js:32-39` | `tiempos.js:105` → `poster.js:102` | **No** (heredado) | Solo backend |
| `tiempos.confirm_red` | `false` | `=== true` | `config.js:200` → `poster.js:100` | Sí | Igual |
| `confirm_red` (legacy root) | — | `=== true` | `tiempos.js:97-104` | No | Compatibilidad |
| `cuentas.A.*` | ver `accountConfig.js:22-25` | puerto `1024..65535`, proxy string, `fbProfile` normalizado | `accountConfig.js:139-155` | Sí (A) | Igual |
| `cuentas.B.*` | ídem | ídem | ídem | **No** | Solo backend |
| `cuentas.modo` | `alternado` / `alternado` | string no vacío al escribir | `accountConfig.js:84` / `:92` | **No** | **Divergente** (R lo respeta; L lo fuerza a A) |
| `cuentas.ultima` | — | string al escribir | **nunca se lee** | No | Huérfano |
| `coordination.turno.*`, `coordination.destino_cursor` | inline | defensiva en lectura | `coordination.js:60,118` | No | Solo backend (A/B) |
| `_breaker` | — | sin validación | `limites.js:20,39` | No | Estado runtime |
| `_ultimoIntento` (`at`, `ms`, `gap_ms`) | — | sin validación | `limites.js:63-67`, `estado.js:63,77` | No | Estado runtime |
| `_agenda_migrated` | — | sin validación | migración DB | No | Marcador interno |

## 4. Divergencias que importan

### 4.1 Modelo de reintento (P0)

La referencia tiene un modelo conservador documentado: **solo fallos transitorios reconocidos**, un reintento diferido por ejecución, espera mínima de **15 min**, `retry_max` `0..10` donde `0` desactiva. Local cambió la semántica a "cualquier fallo salvo `revisar`", **dos intentos consecutivos sin gap**, espera de **2 min**, y clamp `1..6`.

Consecuencias:
- El valor `retry_max: 0` **ya no desactiva** los reintentos aunque el comentario local diga lo contrario (`L/config.js:178-179` vs clamp `:181`).
- El helper `shouldAutoRetry()` / `esFalloTransitorio()` de la referencia fue eliminado en local; el bucle está inline en `cola.js:426-455`.
- El patrón de "dos intentos seguidos sin separación" es exactamente el que la referencia describe como causante del corte silencioso de Facebook del 2026-10-03 (30 publicaciones en 2 h).

### 4.2 Selección de cuenta (P0 para el alcance A/B)

- R: respeta `cuentas.modo` guardado (`alternado` / `A` / `B`).
- L: `FB_FORCE_ACCOUNT` (default `A`) **sobrescribe** el modo guardado. El baseline confirma `modo: alternado` en BD pero publicación forzada en A.
- Existe código A/B vivo en local (turnos, cursores compartidos, coordinación HTTP, `lote_retry`), aunque `.env.example` y `README.md` digan "módulo de una sola cuenta".

### 4.3 Superficie HTTP y secretos (P1)

- `settingsMerge.js` y `secrets.js` son **idénticos** (salvo CRLF): máscara `•`×8, validación ASCII, flags `remove_*` ganan, enmascarado = "no enviado", `.env` como respaldo y **BD gana**.
- R valida la key antes de construir `Authorization: Bearer …` y rearma el worker de Page Routines al guardar settings; L no hace ninguna de las dos cosas.
- R protege `/api` con JWT + rate limits; L es explícitamente sin autenticación (panel local).
- R tiene un import muerto de `reconciliarApiKey`; L carga `.env` vía `src/env.js`, lo que permite que `FB_FORCE_ACCOUNT`, `FB_DEBUG_PORT`, `DANIMARVIS_AI_KEY` etc. lleguen a `process.env`.

### 4.4 UI vs backend (P1)

La UI local expone bastantes más knobs de agenda que la referencia (tick, grupos por post, gap modo, breake r, reintentos, lote_retry), pero **no expone**:

- cuenta B ni `cuentas.modo`;
- `metodo_texto`;
- valores finos de `tiempos.valores` (solo perfil + `confirm_red`);
- `ai.api_key`, `facebook.access_token`, flags de eliminación;
- `agenda.lote_desde`, `_breaker`, `_ultimoIntento`, `exchange_rate`.

Además, varios inputs locales son **más estrechos que el clamp del backend** (`tick_min` 1..10 vs 1..15, gap 1..180 vs 1..1440, `retry_delay_min` 1..120 vs 1..1440, `grupos_por_post` 1..20 vs 1..30). El backend acepta lo que la UI no puede pedir.

### 4.5 Claves huérfanas / sin validar (P3)

Huérfanas: `cuentas.ultima`, `autopublish.cooldown_min`, `ai.*` y `facebook.access_token` (sin consumidor de publicación a grupos en ninguno de los dos), `template`.

Escritas sin validación: `_breaker`, `_ultimoIntento`, `_agenda_migrated`, `coordination.*`, `agenda.lote_desde` (solo tipo), `metodo_texto` y `confirm_red` (validadas al leer, no al guardar), `cuentas.modo` (sanitizada al leer).

### 4.6 Riesgos específicos de la UI local

1. **Perfil `normal` inválido.** `settingsView.js:163` ofrece `normal`, pero `tiempos.js:51` solo acepta `seguro`, `rapido`, `personalizado`. `settingsMerge.js:118-119` hace fallback silencioso, así que al recargar la selección vuelve a `seguro`.
2. **Valores finos de tiempos no editables.** El guardado local envía solo `perfil` y `confirm_red` (`settingsView.js:223-226`); el merge conserva `valores`, pero no hay campos para cambiarlos. El original expone los seis campos.
3. **Campos numéricos sin clamp en el cliente.** `num()` (`settingsView.js:5-8`) no valida y `Number('') === 0`; los atributos `min/max` del HTML no se enforcean en JS. Un campo vacío puede escribir `0` (el backend luego reclampa y el `render()` repinta, lo que parece un guardado "que no tomó"). El original usa `limite()` explícito (`O-SET:34-38, 876-893`).
4. **`lote_retry` inerte en la práctica.** Está en la UI local (`settingsView.js:107-110`) y el backend lo respeta, pero `FB_FORCE_ACCOUNT=A` (`accountConfig.js:77-79`) fuerza cuenta A y el scheduler exige `alternado` (`schedulers.js:530, 688-690`). El checkbox no produce el efecto documentado. **(Resuelto en 6.4: el force pasó a ser opt-in y el modo alternado manda.)**
5. **Cuenta A se pinta con datos guardados, no efectivos.** La original muestra la resolución base → entorno → default (`O-SET:40-67`); la local toma solo lo guardado o `status.debugPort` (`settingsView.js:31-32,142-145`). Guardar con campos vacíos puede congelar valores que antes venían del entorno.
6. **`publicationsView.js` es idéntico** al original (salvo EOL), incluido el polling de 45 s. El planificador, duplicar día, distribución y gestión de grupos no son una diferencia; no hay que tocarlos.
7. **El breaker no se muestra en ninguna UI.** Solo se editan los umbrales; el estado de corte (`_breaker`) no se visualiza en el calendario ni en ajustes.

## 5. Conclusión de la matriz

El backend de `fb-publisher` es **casi idéntico** al original en configuración de publicación a grupos. Las diferencias reales no son de cantidad de parámetros sino de **semántica** (reintentos, cuenta forzada), **superficie UI** (lo que el usuario puede ver/cambiar) y **documentación** (baseline desactualizado). Eso confirma la hipótesis inicial: el trabajo pendiente es de configuración, no del motor de publicación.

# Estado actual medido — FB Publisher

**Medición:** 2026-11-30 · `npm run verificar` sobre `data/danimarvis.db` (15,03 MB,
mtime `2026-11-30T11:57:47.832Z`). **El script solo lee: no modifica la base.**

Este documento reemplaza las cifras históricas que todavía aparecen en `README.md`
y `ESTADO-ENTORNO.md` (que describen la preparación del equipo Fedora del
2026-11-12). Cuando haya discrepancia, manda esta medición.

---

## 1. Configuración guardada en la base

| Clave | Valor real | Default del código (si falta la clave) |
|---|---|---|
| `master.on` | **true** | true |
| `autopublish.enabled` | **false** (`mode: publish`) | false |
| `agenda.auto` | **true** | true |
| `agenda.tick_min` | 1 min | 1 |
| `agenda.catchup_hours` | 24 h | 24 |
| `agenda.grupos_por_post` | 9 | 9 |
| `agenda.min_gap_min` | 1 min | 5 |
| `agenda.gap_modo` / `gap_max_min` | `rango` / 3 min | `fijo` / = mínimo |
| `agenda.max_per_hour` | 21 | 12 |
| `agenda.dedupe_hours` | 1 h | 6 |
| `agenda.breaker_failures` / `breaker_cooldown_min` | 3 / 7 min | 3 / 60 |
| `agenda.auto_retry` | true | true |
| `agenda.retry_max` | 2 | 2 |
| `agenda.retry_delay_min` | **15 min** (migrado el 2026-11-30 al reiniciar) | 15 |
| `agenda.lote_retry` | true (ahora sí aplica: modo alternado) | false |
| `cuentas.modo` guardado | `alternado` — **activo**, sin `FB_FORCE_ACCOUNT` | — |
| `cuentas.A.debugPort` | 9222 | 9222 |

> **Importante:** la columna de Defaults es lo que usa el código si la clave no
> está guardada; la columna de Valor real es lo que manda la BD heredada. No se
> cambiaron los valores guardados para alinearlos con los defaults.

### Cambio de reintentos (lote 6.2)

Ahora `retry_max` cuenta **reintentos adicionales** (0..10; `0` desactiva) y cada
uno es una corrida diferida de al menos 15 min, solo para fallos de red/timeout.
Al arrancar el servidor, la migración única ajusta la base: `retry_delay_min` de
2 a 15 y un `retry_max: 1` heredado a 0. Ya se aplicó en el reinicio del lote 6.4
(2026-11-30 10:09 -0500); la BD quedó en `retry_delay_min: 15` y `retry_max: 2`.

---

## 2. Cola e historial

| Estado | Filas |
|---|---:|
| `published` | 3009 |
| `cancelled` | 395 |
| `archived` | 129 |
| `error` (histórico) | 96 |
| `omitted` | 33 |
| `pending` | **0** |

- Pendientes vencidos ahora: **0**.
- Publicaciones: 3484 · Grupos: 107 · Productos: 490 (todos activos).
- Filas publicadas repetidas (mismo grupo + publicación): 0.

No quedan pendientes: el documento viejo que hablaba de 29 vencidos describía
otro momento de la misma base.

---

## 3. Cuenta y sesión

- `cuentas.modo: alternado` está **activo**: `FB_FORCE_ACCOUNT` quedó comentado en
  `.env` y el force ya solo aplica si vale exactamente `A` o `B`. Cada corrida
  alterna A, B, A, B…; la primera de un proceso arranca en A.
- Cuenta A: perfil dedicado `PublisherFbWeb/chrome-profiles/account-a`, puerto
  9222, Facebook `id=61591067843509`. Cuenta B: perfil dedicado
  `PublisherFbWeb/chrome-profiles/account-b`, puerto 9223,
  `id=100064307757305`. Los perfiles históricos compartidos se dejan intactos;
  las sesiones deben iniciarse una vez en los perfiles nuevos.
- `lote_retry` está en `true` y ahora sí cumple su condición de modo alternado:
  puede crear el reintento del lote en la cuenta contraria. Sigue siendo opt-in
  y no se probó con publicación real.
- La verificación de B fue `dry-run` en un grupo: se escribió el compositor, **no
  se publicó**. No se automatiza el login; la sesión la deja el usuario a mano.

---

## 4. Cómo verificar sin riesgo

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

## 5. Estado de los lotes de configuración

| Lote | Contenido | Estado |
|---|---|---|
| 6.1 | Clamp en cliente, técnica de texto y tiempos finos | Ejecutado y validado |
| 6.2 | Reintentos diferidos, transitorios y `0 = desactivar` | Ejecutado y validado |
| 6.3 | Panel de estado del publicador, solo lectura | Ejecutado y validado |
| 6.5 | Secretos en UI con máscara y banderas `_set` | Ejecutado y validado |
| 6.6 | Documentación desde el baseline y constantes centralizadas | Ejecutado y validado |
| 6.4 | Activación A+B (cuenta B, turnos y dry-run) | Ejecutado y validado; alternancia activa, sin publicación real de prueba |

Detalle, hashes y puntos de revert: `docs/analisis/plan-configuracion.md`.
Matriz de claves: `docs/analisis/matriz-configuracion-fb-publisher.md`.
Diferencias contra la referencia: `docs/analisis/diferencias-grupos-vs-danimarvis.md`.

> El proyecto **no es un repositorio git**. No hay `git checkout` para revertir:
> cada lote dejó en el plan los bloques exactos que hay que deshacer.

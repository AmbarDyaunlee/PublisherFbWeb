// Constantes duras del módulo C que antes estaban repetidas o escondidas en
// distintos archivos. Valores INALTERADOS: esto es una extracción, no un cambio
// de política. El poster hijo es CommonJS y mantiene su propio `600` en
// src/poster/group_poster.js (no puede importar este módulo ESM); acá se
// documenta el vínculo para que los dos se actualicen juntos.

/** Máximo de imágenes por publicación (tope nuestro, no de Facebook). */
export const MAX_IMAGENES_PUBLICACION = 50;

/** Tamaño máximo de cada imagen subida al servidor (5 MiB). */
export const MAX_BYTES_IMAGEN = 5 * 1024 * 1024;

/** Guarda interna del poster: `--max-seconds`, 600 s por grupo. */
export const MAX_SEGUNDOS_POSTER = 600;

/** Margen que el padre le da al hijo antes de matarlo (60 s). */
export const MARGEN_SEGUNDOS_POSTER = 60;

/** Timeout del `execFile` que lanza el poster: (600 + 60) * 1000 = 660000 ms. */
export const TIMEOUT_POSTER_MS = (MAX_SEGUNDOS_POSTER + MARGEN_SEGUNDOS_POSTER) * 1000;

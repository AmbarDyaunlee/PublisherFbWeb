// La extracción de constantes no debe cambiar NI UN VALOR: se comprueba el
// número y que los consumidores ya no tengan el literal suelto.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  MAX_IMAGENES_PUBLICACION, MAX_BYTES_IMAGEN,
  MAX_SEGUNDOS_POSTER, MARGEN_SEGUNDOS_POSTER, TIMEOUT_POSTER_MS,
} from '../src/lib/constantes.js';

assert.equal(MAX_IMAGENES_PUBLICACION, 50);
assert.equal(MAX_BYTES_IMAGEN, 5 * 1024 * 1024);
assert.equal(MAX_SEGUNDOS_POSTER, 600);
assert.equal(MARGEN_SEGUNDOS_POSTER, 60);
assert.equal(TIMEOUT_POSTER_MS, 660000);
console.log('OK  constantes: 50 imágenes, 5 MiB, 600 + 60 s = 660000 ms');

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');
const server = leer('src/server.js');
assert.ok(server.includes('fileSize: MAX_BYTES_IMAGEN'), 'multer no usa la constante');
assert.ok(!server.includes('5 * 1024 * 1024'), 'quedó el literal 5 MiB suelto');
console.log('OK  server.js: límite de subida centralizado');

for (const ruta of ['src/routes/pubQueue.js', 'src/routes/agenda.js', 'src/lib/groupPublisher/cola.js']) {
  const codigo = leer(ruta);
  assert.ok(codigo.includes('MAX_IMAGENES_PUBLICACION'), `${ruta} no usa la constante`);
  assert.ok(!/MAX_IMAGES\b/.test(codigo), `${ruta} todavía define MAX_IMAGES`);
}
assert.ok(!/out\.length >= 50\b/.test(leer('src/lib/groupPublisher/cola.js')), 'quedó el 50 suelto en la cola');
console.log('OK  tope de imágenes: una sola definición para rutas y cola');

const poster = leer('src/lib/groupPublisher/poster.js');
assert.ok(poster.includes('timeout: TIMEOUT_POSTER_MS'), 'el padre no usa la constante');
assert.ok(!poster.includes('660000'), 'quedó el literal 660000 suelto');
// El hijo es CommonJS y no puede importar el módulo ESM: su 600 se mantiene a
// propósito, pero queda detectado por si alguien lo cambia sin avisar.
const hijo = leer('src/poster/group_poster.js');
assert.ok(/'--max-seconds'\) \|\| '600'/.test(hijo), 'el guarda interno del hijo ya no es 600 s');
console.log('OK  timeout del poster: 660000 ms centralizado, guarda del hijo vigilado');

console.log('\nTEST DE CONSTANTES: OK (valores idénticos a los originales)');

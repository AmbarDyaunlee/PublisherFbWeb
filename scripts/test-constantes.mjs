// La extracción de constantes no debe cambiar NI UN VALOR: se comprueba el
// número y que los consumidores ya no tengan el literal suelto.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  MAX_IMAGENES_PUBLICACION, MAX_BYTES_IMAGEN,
  MAX_SEGUNDOS_POSTER, MARGEN_SEGUNDOS_POSTER, TIMEOUT_POSTER_MS,
} from '../src/lib/constantes.js';
import {
  DEFAULT_ORDEN_COMPOSITOR, ORDENES_COMPOSITOR, ordenCompositorDeConfig,
  agregarGruposCompositorDeConfig,
} from '../src/lib/groupPublisher/config.js';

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

assert.equal(DEFAULT_ORDEN_COMPOSITOR, 'imagenes-grupos-texto');
assert.equal(ordenCompositorDeConfig({}), 'imagenes-grupos-texto');
assert.equal(ordenCompositorDeConfig({ orden_compositor: 'texto-imagenes-grupos' }), 'texto-imagenes-grupos');
assert.equal(ordenCompositorDeConfig({ orden_compositor: 'invalido' }), DEFAULT_ORDEN_COMPOSITOR);
assert.deepEqual(ORDENES_COMPOSITOR, ['imagenes-grupos-texto', 'texto-imagenes-grupos']);
assert.equal(agregarGruposCompositorDeConfig({}), true);
assert.equal(agregarGruposCompositorDeConfig({ agregar_grupos_compositor: true }), true);
assert.equal(agregarGruposCompositorDeConfig({ agregar_grupos_compositor: false }), false);
const settings = leer('public/js/views/settingsView.js');
assert.ok(settings.includes('id="pc_orden_compositor"'), 'Ajustes no muestra el selector de orden');
assert.ok(settings.includes('orden_compositor:'), 'Ajustes no guarda el orden');
assert.ok(settings.includes('id="pc_agregar_grupos_compositor"'), 'Ajustes no muestra el interruptor de grupos');
assert.ok(settings.includes('agregar_grupos_compositor: checked('), 'Ajustes no guarda el interruptor de grupos');
assert.ok(settings.includes('id="cu_port"') && settings.includes('id="cuB_port"'), 'Ajustes no permite un puerto por cuenta');
assert.ok(settings.includes('puerto 9222') && settings.includes('9224'), 'Ajustes no explica cómo evitar un conflicto con el puerto 9222');
const posterSrc = leer('src/lib/groupPublisher/poster.js');
assert.ok(posterSrc.includes("'--orden-compositor=' + getOrdenCompositor()"), 'el poster no recibe el orden configurado');
assert.ok(posterSrc.includes('localhost:\\d{1,5}'), 'la clasificación no reconoce puertos personalizados');
assert.ok(leer('src/poster/group_poster.js').includes('${DEBUG_PORT}'), 'el error de conexión no muestra el puerto efectivo');
assert.ok(leer('src/lib/groupPublisher/cola.js').includes('loteN: agregarGruposCompositor ? agendaCfg.grupos_por_post : 1'),
  'el interruptor no omite la fase de grupos en el compositor');
console.log('OK  orden del compositor: default, validación, selector y paso al poster');

console.log('\nTEST DE CONSTANTES Y ORDEN DEL COMPOSITOR: OK');

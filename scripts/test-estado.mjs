// Panel de estado del publicador: solo lectura, sin escribir ni disparar nada.
// BD y .env temporales; nunca toca data/danimarvis.db.
import { readFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';

const TMP = 'C:/Users/Admin/AppData/Local/Temp/opencode/fb-publisher-test-estado';
rmSync(TMP, { recursive: true, force: true });
process.env.DANIMARVIS_DB = `${TMP}/db.sqlite`;
process.env.DANIMARVIS_UPLOADS = `${TMP}/uploads`;
process.env.DANIMARVIS_ENV_PATH = `${TMP}/.env`;

const { initDB, getDB } = await import('../src/db/database.js');
const { estadoDelPublicador, leerUltimoIntento } = await import('../src/lib/groupPublisher/index.js');

await initDB();
const db = getDB();
const sql = 'SELECT publish_config FROM settings WHERE id = 1';
const leer = () => JSON.parse(db.prepare(sql).get().publish_config);
const escribir = (pc) => db.prepare('UPDATE settings SET publish_config = ? WHERE id = 1').run(JSON.stringify(pc));

const ahora = Date.now();
const pc = leer();
pc.agenda = { ...(pc.agenda || {}), lote_desde: 'Grupo 47' };
pc._breaker = {
  failures: 2, fallos: 3, until: ahora + 7 * 60000,
  reason: 'ritmo rechazado', at: new Date(ahora - 60000).toISOString(),
};
pc._ultimoIntento = {
  at: new Date(ahora - 4 * 60000).toISOString(), ms: ahora - 4 * 60000, gap_ms: 180000,
};
escribir(pc);
const crudoAntes = db.prepare(sql).get().publish_config;

const est = estadoDelPublicador(ahora);
assert.equal(est.breaker.en_pausa, true, 'un corte vigente se marca en pausa');
assert.equal(est.breaker.reanuda_en_min, 7);
assert.equal(est.breaker.hasta_ms, ahora + 7 * 60000);
assert.equal(est.breaker.fallos_seguidos, 2);
assert.equal(est.breaker.ultimos_fallos, 3);
assert.equal(est.breaker.razon, 'ritmo rechazado');
assert.equal(est.ultimo_intento.gap_ms, 180000);
assert.equal(est.ultimo_intento.hace_min, 4);
assert.equal(est.lote_desde, 'Grupo 47');
assert.equal(db.prepare(sql).get().publish_config, crudoAntes, 'el panel NO escribe en la BD');
console.log('OK  estadoDelPublicador: breaker, último intento y cursor, sin escribir');

const expirado = leer();
expirado._breaker = { failures: 0, until: ahora - 1000, fallos: 0, reason: '', at: '' };
escribir(expirado);
const inactivo = estadoDelPublicador(ahora);
assert.equal(inactivo.breaker.en_pausa, false);
assert.equal(inactivo.breaker.reanuda_en_min, 0);
assert.equal(inactivo.breaker.hasta_ms, null);
console.log('OK  corte vencido deja de mostrarse como activo');

const sinMarca = leer();
delete sinMarca._ultimoIntento;
escribir(sinMarca);
assert.equal(leerUltimoIntento(ahora), null);
assert.equal(estadoDelPublicador(ahora).ultimo_intento, null);
console.log('OK  sin marca de intento devuelve null, no un objeto inventado');

const server = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
assert.ok(server.includes('estado: estadoDelPublicador()'), '/api/status no sirve el estado');
const ui = readFileSync(new URL('../public/js/views/settingsView.js', import.meta.url), 'utf8');
assert.ok(ui.includes('Estado del publicador (solo lectura)'), 'falta el panel en la UI');
assert.ok(!/id="estado_[a-z]+"[^>]*type="(number|text)"/.test(ui), 'el panel debe ser solo lectura');
console.log('OK  /api/status y la UI muestran el estado sin controles de edición');

rmSync(TMP, { recursive: true, force: true });
console.log('\nTEST DE ESTADO: OK (BD temporal, datos reales intactos)');

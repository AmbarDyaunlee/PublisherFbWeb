// Reintentos automáticos: decisión pura, defaults/clamps y migración única.
// Usa SIEMPRE una BD temporal (DANIMARVIS_DB) y un .env temporal; nunca toca
// data/danimarvis.db ni el .env real del proyecto.
import { readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const TMP = 'C:/Users/Admin/AppData/Local/Temp/opencode/fb-publisher-test-reintentos';
const DB = `${TMP}/db.sqlite`;
const entorno = () => {
  process.env.DANIMARVIS_DB = DB;
  process.env.DANIMARVIS_UPLOADS = `${TMP}/uploads`;
  process.env.DANIMARVIS_ENV_PATH = `${TMP}/.env`;
};
entorno();

const { shouldAutoRetry, esFalloTransitorio } = await import('../src/lib/groupPublisher/poster.js');
const { initDB, getDB, saveDB } = await import('../src/db/database.js');
const { getAgendaConfig } = await import('../src/lib/groupPublisher/config.js');

// El hijo vuelve a abrir la MISMA BD con el caché de módulos limpio: así se
// ejecuta la migración otra vez y se comprueba que es idempotente. Importa que
// esta rama vaya ANTES del rmSync: si el hijo limpiara el directorio, se crearía
// una BD nueva y el test pasaría aunque la migración estuviera rota.
if (process.env.TEST_MIGRATE_CHILD === '1') {
  await initDB();
  const row = getDB().prepare('SELECT publish_config FROM settings WHERE id = 1').get();
  process.stdout.write(`__PC__${row.publish_config}__FIN__`);
  process.exit(0);
}

rmSync(TMP, { recursive: true, force: true });

const TRANSITORIO = 'Navigation failed: net::ERR_CONNECTION_RESET';
const base = {
  mode: 'publish', cancelled: false, status: 'error', message: TRANSITORIO,
  enabled: true, retriesUsed: 0, maxRetries: 2,
};

// 1) Solo fallos transitorios reconocidos.
assert.equal(esFalloTransitorio(TRANSITORIO), true);
assert.equal(esFalloTransitorio(''), false);
assert.equal(shouldAutoRetry(base), true, 'un timeout de red sí se reintenta');
for (const mensaje of [
  'No se encontró el compositor del grupo',
  'Se hizo clic en Publicar pero el post no se envió',
  'Sesión de Facebook requerida',
  'No se pudo conectar a Chrome en el puerto 9222',
]) {
  assert.equal(shouldAutoRetry({ ...base, message: mensaje }), false, `no reintentar: ${mensaje}`);
}

// 2) Ninguna de las condiciones de seguridad habilita el reintento.
assert.equal(shouldAutoRetry({ ...base, status: 'revisar' }), false);
assert.equal(shouldAutoRetry({ ...base, mode: 'prepare' }), false);
assert.equal(shouldAutoRetry({ ...base, cancelled: true }), false);
assert.equal(shouldAutoRetry({ ...base, enabled: false }), false);
assert.equal(shouldAutoRetry({ ...base, maxRetries: 0 }), false, '0 desactiva');
assert.equal(shouldAutoRetry({ ...base, retriesUsed: 2, maxRetries: 2 }), false);
assert.equal(shouldAutoRetry({ ...base, retriesUsed: 1, maxRetries: 2 }), true);

// La cola debe usar la decisión pura y ya no las rondas de 2 intentos seguidos.
const cola = readFileSync(new URL('../src/lib/groupPublisher/cola.js', import.meta.url), 'utf8');
assert.ok(cola.includes('shouldAutoRetry({'), 'la cola no consulta shouldAutoRetry');
assert.ok(!/\bretryBatch\b/.test(cola), 'quedaron las rondas de 2 intentos seguidos');
console.log('OK  shouldAutoRetry: solo transitorios, con tope y llave de apagado');
console.log('OK  cola.js: un intento por corrida, sin rondas rápidas');

// 3) Defaults y clamps desde la BD temporal.
await initDB();
const db = getDB();
const leer = () => JSON.parse(db.prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config);
const escribir = (pc) => db.prepare('UPDATE settings SET publish_config = ? WHERE id = 1').run(JSON.stringify(pc));

let pc = leer();
delete pc.agenda?.retry_max;
delete pc.agenda?.retry_delay_min;
escribir(pc);
assert.equal(getAgendaConfig().retry_max, 2);
assert.equal(getAgendaConfig().retry_delay_min, 15, 'el default ahora es 15 min');

const patch = (cambios) => { const c = leer(); c.agenda = { ...(c.agenda || {}), ...cambios }; escribir(c); };
patch({ retry_max: -5, retry_delay_min: 99999 });
assert.equal(getAgendaConfig().retry_max, 0, 'clamp inferior 0');
assert.equal(getAgendaConfig().retry_delay_min, 1440, 'clamp superior 1440');
patch({ retry_max: 99, retry_delay_min: 0 });
assert.equal(getAgendaConfig().retry_max, 10, 'clamp superior 10');
assert.equal(getAgendaConfig().retry_delay_min, 1, '0 se reclampa a 1, no cae al default');
patch({ retry_max: 0 });
assert.equal(getAgendaConfig().retry_max, 0, '0 sobrevive al clamp');
console.log('OK  getAgendaConfig: default 15 min, retry_max 0..10 y 0 desactiva');

// 4) Migración única de una config con el modelo viejo (2 min, 1 intento total).
patch({ retry_delay_min: 2, retry_max: 1 });
pc = leer();
delete pc._retry_migrado;
escribir(pc);
saveDB();

const salida = execFileSync(process.execPath, [new URL(import.meta.url).pathname.replace(/^\/(\w):/, '$1:')], {
  env: { ...process.env, TEST_MIGRATE_CHILD: '1' },
  encoding: 'utf8',
});
const marcador = salida.match(/__PC__(.*)__FIN__/);
assert.ok(marcador, `el hijo no devolvió el marcador. Salida: ${salida}`);
const migrado = JSON.parse(marcador[1]);
assert.equal(migrado.agenda?.retry_delay_min, 15, `la espera vieja de 2 min se migra. PC: ${marcador[1]}`);
assert.equal(migrado.agenda?.retry_max, 0, 'el viejo "1 intento total" pasa a 0 reintentos');
assert.equal(migrado._retry_migrado, true);
console.log('OK  migración única: 2 min → 15 min y retry_max 1 → 0');

rmSync(TMP, { recursive: true, force: true });
console.log('\nTEST DE REINTENTOS: OK (BD temporal, datos reales intactos)');

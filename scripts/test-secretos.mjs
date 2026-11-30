// D8 — secretos en la UI sin repetir el bug de la máscara guardada como clave.
// Dos partes: (1) merge y enmascarado puros contra BD temporal, (2) ciclo HTTP
// real con otro servidor efímero y otra BD temporal. Nunca toca data/danimarvis.db.
import { readFileSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TMP = 'C:/Users/Admin/AppData/Local/Temp/opencode/fb-publisher-test-secretos';
rmSync(TMP, { recursive: true, force: true });
process.env.DANIMARVIS_DB = `${TMP}/db.sqlite`;
process.env.DANIMARVIS_UPLOADS = `${TMP}/uploads`;
process.env.DANIMARVIS_ENV_PATH = `${TMP}/.env`;

const { initDB, getDB } = await import('../src/db/database.js');
const { MASCARA, settingsConMascaras, mergePublishConfig } =
  await import('../src/lib/settingsMerge.js');

await initDB();
const db = getDB();
const sql = 'SELECT publish_config FROM settings WHERE id = 1';
const leer = () => JSON.parse(db.prepare(sql).get().publish_config);
const escribir = (pc) => db.prepare(
  "UPDATE settings SET publish_config = ?, updated_at = datetime('now') WHERE id = 1"
).run(JSON.stringify(pc));

const KEY = 'sk-or-v1-ABC123XYZ';
const TOKEN = 'EAACtokenDePrueba';
const base = leer();
base.ai = { ...(base.ai || {}), api_key: KEY, api_url: 'https://openrouter.ai/api/v1', model: 'modelo' };
base.facebook = { ...(base.facebook || {}), access_token: TOKEN, page_id: '123' };
base.agenda = { ...(base.agenda || {}), lote_desde: 'Grupo 47' };
base.cuentas = { ...(base.cuentas || {}), B: { ...(base.cuentas?.B || {}), proxy: 'http://b:1@host:80' } };
base.coordination = { owner: 'B', cursor: 7 };
escribir(base);

// 1. El GET nunca filtra secretos reales y entrega las banderas que usa la UI.
const vista = settingsConMascaras(leer());
assert.equal(vista.ai.api_key, MASCARA);
assert.equal(vista.ai._api_key_set, true);
assert.equal(vista.facebook.access_token, MASCARA);
assert.equal(vista.facebook._access_token_set, true);
assert.ok(!JSON.stringify(vista).includes(KEY) && !JSON.stringify(vista).includes(TOKEN),
  'el GET filtró un secreto real');
console.log('OK  GET enmascara ambos secretos y entrega _api_key_set / _access_token_set');

// 2. Guardar el formulario sin tocar los secretos los conserva, junto con el
//    cursor de lote, la cuenta B y la coordinación.
const nuevo = mergePublishConfig(leer(), {
  ai: { api_key: vista.ai.api_key, api_url: 'https://openrouter.ai/api/v1' },
  facebook: { access_token: vista.facebook.access_token, page_id: '123' },
  agenda: { tick_min: 2 },
  master: { on: false },
});
escribir(nuevo);
assert.equal(nuevo.ai.api_key, KEY, 'la máscara reemplazó la API key');
assert.equal(nuevo.facebook.access_token, TOKEN, 'la máscara reemplazó el token');
assert.equal(nuevo.agenda.lote_desde, 'Grupo 47');
assert.equal(nuevo.agenda.tick_min, 2);
assert.equal(nuevo.cuentas.B.proxy, 'http://b:1@host:80');
assert.deepEqual(nuevo.coordination, { owner: 'B', cursor: 7 });
assert.equal(nuevo.master.on, false);
console.log('OK  máscara, vacío y demás campos: merge conserva secretos y estado vivo');

const vacio = mergePublishConfig(leer(), { ai: { api_key: '' }, facebook: { access_token: 'Clave • no ASCII' } });
assert.equal(vacio.ai.api_key, KEY);
assert.equal(vacio.facebook.access_token, TOKEN);
const reemplazo = mergePublishConfig(leer(), { ai: { api_key: 'sk-nueva-ASCII-1' }, facebook: { access_token: 'EAACnuevo' } });
assert.equal(reemplazo.ai.api_key, 'sk-nueva-ASCII-1');
assert.equal(reemplazo.facebook.access_token, 'EAACnuevo');
console.log('OK  vacío/basura conservan; un valor ASCII válido reemplaza');

const borrado = mergePublishConfig(leer(), {
  ai: { api_key: 'otra', remove_ai_key: true },
  facebook: { remove_fb_token: true },
});
assert.equal('api_key' in borrado.ai, false, 'el flag de borrado no ganó');
assert.equal('access_token' in borrado.facebook, false);
assert.equal('remove_ai_key' in borrado.ai, false, 'el flag quedó guardado');
assert.equal('remove_fb_token' in borrado.facebook, false);
assert.equal(mergePublishConfig(borrado, { master: { on: true } }).ai.api_key, undefined,
  'un flag guardado se volvería a aplicar');
console.log('OK  remove_* borra, gana sobre el valor nuevo y no queda persistido');

// 3. La vista sigue el patrón: input vacío cuando está configurado y flags.
const ui = readFileSync(new URL('../public/js/views/settingsView.js', import.meta.url), 'utf8');
assert.ok(ui.includes("type=\"password\" id=\"sec_ai_key\""), 'falta el input de API key');
assert.ok(ui.includes("type=\"password\" id=\"sec_fb_token\""), 'falta el input de token');
assert.ok(ui.includes('ai._api_key_set') && ui.includes('fb._access_token_set'),
  'la vista no usa las banderas del GET');
assert.ok(ui.includes('MASCARA_UI'), 'la vista no reconoce la máscara de un servidor anterior');
assert.ok(ui.includes('value="" placeholder='), 'la vista pinta un valor en el input de secreto');
assert.ok(!/value="\$\{escAttr\((?:ai|fb)\.(?:api_key|access_token)\)/.test(ui),
  'la vista pinta el secreto (aunque sea enmascarado) como valor');
assert.ok(ui.includes('secreto.ai = { remove_ai_key: true }'));
assert.ok(ui.includes('secreto.facebook = { remove_fb_token: true }'));
assert.ok(ui.includes('...secreto'), 'el payload no incluye los secretos');
assert.ok(!/api_key:\s*ai\.api_key/.test(ui), 'el payload reenvía el valor del GET');
console.log('OK  UI: password, campo vacío si hay secreto, flags de borrado, sin reenviar máscara');

// 4. Ciclo HTTP contra un servidor efímero con OTRA base temporal.
const PUERTO = '3975';
const URL_BASE = `http://127.0.0.1:${PUERTO}`;
const entornoHijo = {
  ...process.env,
  PORT: PUERTO,
  DANIMARVIS_DB: `${TMP}/http.sqlite`,
  DANIMARVIS_UPLOADS: `${TMP}/http-uploads`,
  DANIMARVIS_ENV_PATH: `${TMP}/http.env`,
};
let registro = '';
const servidor = spawn(process.execPath, ['src/server.js'], { cwd: RAIZ, env: entornoHijo });
servidor.stdout.on('data', (d) => { registro += d.toString(); });
servidor.stderr.on('data', (d) => { registro += d.toString(); });

const get = async () => {
  const r = await fetch(`${URL_BASE}/api/settings`);
  assert.equal(r.status, 200);
  return (await r.json()).publish_config;
};
const put = async (publish_config) => {
  const r = await fetch(`${URL_BASE}/api/settings`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publish_config }),
  });
  assert.equal(r.status, 200);
  return (await r.json()).publish_config;
};
// Lectura directa y SOLO de lectura del archivo: así se ve el valor real guardado
// sin abrir la BD con initDB() (que reinyectaría la key desde el .env de respaldo).
const volcar = () => {
  const codigo = [
    "import('sql.js').then(async (m) => {",
    "  const fs = await import('node:fs');",
    '  const SQL = await m.default();',
    '  const db = new SQL.Database(fs.readFileSync(process.env.DANIMARVIS_DB));',
    "  const r = db.exec('SELECT publish_config FROM settings WHERE id = 1');",
    "  console.log(r[0].values[0][0]);",
    '}).catch((e) => { console.error(e); process.exit(1); })',
  ].join('\n');
  const r = spawnSync(process.execPath, ['-e', codigo], { cwd: RAIZ, env: entornoHijo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split('\n').pop());
};

const esperarServidor = async (etiqueta) => {
  let listo = false;
  for (let i = 0; i < 60 && !listo; i++) {
    try { listo = (await fetch(`${URL_BASE}/api/status`)).ok; } catch { /* todavía no escucha */ }
    if (!listo) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(listo, `el servidor de prueba (${etiqueta}) no arrancó:\n${registro}`);
};

try {
  await esperarServidor('inicial');

  await put({ ai: { api_key: 'sk-http-123', api_url: 'https://x' }, facebook: { access_token: 'EAAChttp' } });
  let cfg = await get();
  assert.equal(cfg.ai.api_key, MASCARA);
  assert.equal(cfg.ai._api_key_set, true);
  assert.equal(cfg.facebook.access_token, MASCARA);
  assert.equal(cfg.facebook._access_token_set, true);
  console.log('OK  HTTP: PUT real → GET enmascarado con banderas');

  // Otra pestaña de Ajustes guarda sin tocar los secretos: lo que vuelve es la
  // máscara, y el PUT debe conservar los valores reales en la BD.
  await put({
    ai: { api_key: cfg.ai.api_key, api_url: 'https://x' },
    facebook: { access_token: cfg.facebook.access_token },
    master: { on: false },
  });
  cfg = await get();
  assert.equal(cfg.ai._api_key_set, true, 'la bandera se perdió tras guardar');
  assert.equal(cfg.facebook._access_token_set, true);
  let guardado = volcar();
  assert.equal(guardado.ai.api_key, 'sk-http-123', 'el ciclo HTTP borró la API key');
  assert.equal(guardado.facebook.access_token, 'EAAChttp', 'el ciclo HTTP borró el token');
  assert.equal(guardado.master.on, false);
  console.log('OK  HTTP: guardar con la máscara conserva los secretos reales en la BD');

  // El borrado explícito sí los quita, sin dejar los flags guardados. Se hace en
  // el MISMO proceso: al reiniciar, secrets.js reinyecta la key desde .env.
  cfg = await put({ ai: { remove_ai_key: true }, facebook: { remove_fb_token: true } });
  assert.equal(cfg.ai._api_key_set, false);
  assert.equal(cfg.facebook._access_token_set, false);
  assert.equal(cfg.ai.api_key, '');
  assert.equal(cfg.facebook.access_token, '');
  const sinSecretos = volcar();
  assert.equal('api_key' in sinSecretos.ai, false);
  assert.equal('access_token' in sinSecretos.facebook, false);
  assert.equal('remove_ai_key' in sinSecretos.ai, false);
  assert.equal('remove_fb_token' in sinSecretos.facebook, false);
  console.log('OK  HTTP: eliminar los quita de la BD y no persiste el flag');

  servidor.kill();
  await new Promise((r) => servidor.once('exit', r));

  // Comportamiento documentado: el respaldo en .env es red de seguridad y
  // devuelve la API key en el próximo arranque. El token no tiene respaldo.
  const reinicio = spawn(process.execPath, ['src/server.js'], { cwd: RAIZ, env: entornoHijo });
  reinicio.stdout.on('data', (d) => { registro += d.toString(); });
  reinicio.stderr.on('data', (d) => { registro += d.toString(); });
  try {
    await esperarServidor('reinicio');
    cfg = await get();
    assert.equal(cfg.ai._api_key_set, true, 'el respaldo .env no restauró la API key');
    assert.equal(cfg.facebook._access_token_set, false, 'el token volvió sin respaldo');
    console.log('OK  HTTP: tras reiniciar, el respaldo .env restaura solo la API key');
  } finally {
    if (!reinicio.killed) reinicio.kill();
  }
} finally {
  if (!servidor.killed) servidor.kill();
}

rmSync(TMP, { recursive: true, force: true });
console.log('\nTEST DE SECRETOS: OK (BD temporales, datos reales intactos)');

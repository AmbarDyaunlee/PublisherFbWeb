// 6.4 — cuenta B / modo A+B. Prueba sin publicar nada: decide turnos, respeta
// la precedencia entorno → base y comprueba el ciclo HTTP con una BD temporal.
// Nunca toca data/danimarvis.db ni el .env real del proyecto.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const TMP = mkdtempSync(join(tmpdir(), 'fb-publisher-test-cuentas-'));
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));
process.env.DANIMARVIS_DB = `${TMP}/db.sqlite`;
process.env.DANIMARVIS_UPLOADS = `${TMP}/uploads`;
process.env.DANIMARVIS_ENV_PATH = `${TMP}/.env`;
// El test controla el force a mano; el .env real no debe colarse.
process.env.FB_FORCE_ACCOUNT = '';
process.env.FB_DEBUG_PROFILE = '';
process.env.FB_DEBUG_PORT = '';

const {
  ACCOUNT_IDS, cuentaForzadaPorEnv, getCuentasConfig, getAccountConfig, setCuentaActiva,
} = await import('../src/lib/accountConfig.js');
const { siguienteCuenta } = await import('../src/lib/groupPublisher/cola.js');
const { mergePublishConfig } = await import('../src/lib/settingsMerge.js');
const { initDB, getDB } = await import('../src/db/database.js');

await initDB();
const db = getDB();
const leer = () => JSON.parse(db.prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config);
const escribir = (pc) => db.prepare(
  'UPDATE settings SET publish_config = ?, updated_at = datetime(\'now\') WHERE id = 1'
).run(JSON.stringify(pc));

const PERFIL_A = 'C:/Users/Admin/AppData/Local/PublisherFbWebTestProfiles/account-a';
const PERFIL_B = 'C:/Users/Admin/AppData/Local/PublisherFbWebTestProfiles/account-b';
const FB_A = 'https://www.facebook.com/profile.php?id=61591067843509';
const FB_B = 'https://www.facebook.com/profile.php?id=100064307757305';

let pc = leer();
pc.cuentas = {
  A: { profileDir: PERFIL_A, debugPort: 9222, proxy: '', fbProfile: FB_A },
  B: { profileDir: PERFIL_B, debugPort: 9223, proxy: '', fbProfile: FB_B },
  modo: 'alternado',
};
escribir(pc);

// 1) Alternancia pura: sin publicar, sin Chrome y sin BD.
assert.deepEqual(ACCOUNT_IDS, ['A', 'B']);
assert.equal(siguienteCuenta(), 'A', 'la primera corrida arranca en A');
assert.equal(siguienteCuenta({ ultima: 'A' }), 'B');
assert.equal(siguienteCuenta({ ultima: 'B' }), 'A');
assert.equal(siguienteCuenta({ ultima: 'A', modo: 'A' }), 'A');
assert.equal(siguienteCuenta({ ultima: 'A', modo: 'B' }), 'B');
assert.equal(siguienteCuenta({ ultima: 'B', modo: 'b' }), 'B');
assert.equal(siguienteCuenta({ ultima: 'B', modo: 'basura' }), 'A', 'un modo inválido cae a alternado');
console.log('OK  siguienteCuenta: A, B, A… y modos fijos sin publicar');

// 2) FB_FORCE_ACCOUNT solo fuerza si vale exactamente A o B.
assert.equal(cuentaForzadaPorEnv(), null, 'vacío no fuerza');
assert.equal(getCuentasConfig().modo, 'alternado');
assert.equal(setCuentaActiva('B'), 'B');
for (const valor of ['A', ' a ', 'b']) {
  process.env.FB_FORCE_ACCOUNT = valor;
  const esperado = valor.trim().toUpperCase();
  assert.equal(cuentaForzadaPorEnv(), esperado, `${valor} debe forzar`);
  assert.equal(getCuentasConfig().modo, esperado, 'el force tapa el modo guardado');
  assert.equal(setCuentaActiva('A'), esperado, 'el force gana a la cuenta de la corrida');
}
process.env.FB_FORCE_ACCOUNT = 'otra';
assert.equal(cuentaForzadaPorEnv(), null, 'un valor inválido no fuerza');
process.env.FB_FORCE_ACCOUNT = '';
assert.equal(cuentaForzadaPorEnv(), null);
console.log('OK  FB_FORCE_ACCOUNT: vacío/inválido no tapa el modo; A/B sí');

// 3) La B se lee completa de la base (su perfil/proxy no dependen del entorno).
const b = getAccountConfig('B');
assert.equal(b.id, 'B');
assert.equal(b.debugPort, 9223);
assert.equal(b.profileDir, PERFIL_B);
assert.equal(b.fbProfile, FB_B);
assert.equal(b.proxy, '');
const a = getAccountConfig('A');
assert.equal(a.debugPort, 9222);
assert.equal(a.profileDir, PERFIL_A);
assert.equal(a.fbProfile, FB_A);
console.log('OK  getAccountConfig(A|B): perfiles, puertos y FB esperados desde la base');

// 3b) Los perfiles históricos compartidos se resuelven a carpetas dedicadas
// del publicador, sin modificar ni copiar el perfil original.
const configAnterior = leer();
escribir({
  ...configAnterior,
  cuentas: {
    ...(configAnterior.cuentas || {}),
    A: { ...(configAnterior.cuentas?.A || {}), profileDir: 'C:/Users/Dani/fb-leave/fb-debug-perfil' },
    B: { ...(configAnterior.cuentas?.B || {}), profileDir: 'C:/Users/Dani/fb-leave/fb-debug-perfil-b' },
  },
});
const perfilDedicadoA = getAccountConfig('A').profileDir;
const perfilDedicadoB = getAccountConfig('B').profileDir;
assert.ok(perfilDedicadoA.includes('PublisherFbWeb') && perfilDedicadoA.endsWith('account-a'));
assert.ok(perfilDedicadoB.includes('PublisherFbWeb') && perfilDedicadoB.endsWith('account-b'));
assert.notEqual(perfilDedicadoA, 'C:/Users/Dani/fb-leave/fb-debug-perfil');
assert.notEqual(perfilDedicadoB, 'C:/Users/Dani/fb-leave/fb-debug-perfil-b');
escribir({
  ...configAnterior,
  cuentas: {
    ...(configAnterior.cuentas || {}),
    A: {
      ...(configAnterior.cuentas?.A || {}),
      profileDir: 'C:/Users/Admin/AppData/Local/DaniMarvisPublisher/chrome-profiles/account-a',
    },
  },
});
assert.equal(getAccountConfig('A').profileDir.endsWith('account-a'), true);
assert.ok(getAccountConfig('A').profileDir.includes('PublisherFbWeb'));
escribir(configAnterior);
console.log('OK  perfiles históricos aislados en carpetas propias del publicador');

// 4) Guardar solo A no borra B ni el modo; un `modo` inválido tampoco lo pisa.
const fusion = mergePublishConfig(leer(), {
  cuentas: { A: { debugPort: 9224 }, modo: 'B' },
});
assert.equal(fusion.cuentas.A.debugPort, 9224);
assert.equal(fusion.cuentas.B.profileDir, PERFIL_B);
assert.equal(fusion.cuentas.B.debugPort, 9223);
assert.equal(fusion.cuentas.modo, 'B');
const sinModo = mergePublishConfig(leer(), { cuentas: { modo: '' } });
assert.equal(sinModo.cuentas.modo, 'alternado');
console.log('OK  merge: A y B se mezclan por cuenta y el modo válido sobrevive');

// 5) La vista expone B y el modo, con botones propios y sin publicar sola.
const ui = readFileSync(new URL('../public/js/views/settingsView.js', import.meta.url), 'utf8');
for (const id of ['cu_modo', 'cuB_profile', 'cuB_port', 'cuB_proxy', 'cuB_fb',
  'btn-abrir-chrome-b', 'btn-ver-perfil-b']) {
  assert.ok(ui.includes(`id="${id}"`), `falta el control ${id}`);
}
assert.ok(ui.includes("openAccountLogin('B'"), 'el botón B no abre su Chrome');
assert.ok(ui.includes("getAccountProfile('B')"), 'el botón B no consulta su sesión');
assert.ok(ui.includes('modoGuardado'), 'la vista no recuerda el modo guardado');
assert.ok(ui.includes('modoForzado'), 'la vista no avisa del force del entorno');
assert.ok(ui.includes('cuentas: {'), 'el payload no manda cuentas');
assert.ok(ui.includes("modo: MODOS_OK.includes"), 'el payload no manda cuentas.modo');
assert.ok(ui.includes('El perfil se guarda en una carpeta dedicada'), 'la vista no explica el perfil aislado');
const chromeLauncher = readFileSync(new URL('../src/lib/chromeLauncher.js', import.meta.url), 'utf8');
assert.ok(chromeLauncher.includes('args.push(url)'), 'el launcher no permite abrir una URL distinta');
const cola = readFileSync(new URL('../src/lib/groupPublisher/cola.js', import.meta.url), 'utf8');
assert.ok(cola.includes("url: 'https://www.facebook.com/'"), 'el publicador programado sigue abriendo la biblioteca de contenido');
const ejemplo = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
assert.ok(ejemplo.includes('# FB_FORCE_ACCOUNT=A'), 'el ejemplo todavía fuerza A');
console.log('OK  UI: modo A/B, cuenta B, botones propios y aviso de force');

// 6) Ciclo HTTP real contra otro servidor efímero y OTRA base temporal.
const PUERTO = '3976';
const URL_BASE = `http://127.0.0.1:${PUERTO}`;
const entornoHijo = {
  ...process.env,
  PORT: PUERTO,
  DANIMARVIS_DB: `${TMP}/http.sqlite`,
  DANIMARVIS_UPLOADS: `${TMP}/http-uploads`,
  DANIMARVIS_ENV_PATH: `${TMP}/http.env`,
  FB_FORCE_ACCOUNT: '', // sin force: manda lo guardado
  FB_DEBUG_PROFILE: '',
  FB_DEBUG_PORT: '',
};
let registro = '';
const iniciar = () => {
  const hijo = spawn(process.execPath, ['src/server.js'], { cwd: RAIZ, env: entornoHijo });
  hijo.stdout.on('data', (d) => { registro += d.toString(); });
  hijo.stderr.on('data', (d) => { registro += d.toString(); });
  return hijo;
};
const esperar = async (etiqueta) => {
  let listo = false;
  for (let i = 0; i < 60 && !listo; i++) {
    try { listo = (await fetch(`${URL_BASE}/api/auth/status`)).ok; } catch { /* espera */ }
    if (!listo) await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(listo, `el servidor ${etiqueta} no arrancó:\n${registro}`);
  if (!cookie) {
    let setupToken = '';
    for (let i = 0; i < 20 && !setupToken; i++) {
      setupToken = registro.match(/Clave de un solo uso: ([A-Za-z0-9_-]+)/)?.[1] || '';
      if (!setupToken) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(setupToken, `no apareció la clave de configuración inicial:\n${registro}`);
    const response = await fetch(`${URL_BASE}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        setupToken,
        username: 'admin',
        name: 'Administrador',
        password: 'StrongPass123!',
      }),
    });
    assert.equal(response.status, 201, 'la configuración de prueba debe crear la cuenta');
    cookie = response.headers.get('set-cookie').split(';')[0];
  }
};
let cookie = '';
const getJson = async (ruta) => {
  const r = await fetch(`${URL_BASE}${ruta}`, { headers: { Cookie: cookie } });
  assert.equal(r.ok, true, `GET ${ruta} falló`);
  return r.json();
};
const putJson = async (cuerpo) => {
  const r = await fetch(`${URL_BASE}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ publish_config: cuerpo }),
  });
  const texto = await r.text();
  assert.equal(r.ok, true, `PUT settings falló: ${texto}`);
  return JSON.parse(texto);
};

const servidor = iniciar();
try {
  await esperar('sin force');
  let status = await getJson('/api/status');
  assert.equal(status.modo, 'alternado');
  assert.equal(status.account, 'A');
  assert.deepEqual(status.cuentas.map((c) => c.id), ['A', 'B']);
  assert.equal(status.cuentas[1].debugPort, 9223);
  console.log('OK  HTTP: /api/status anuncia modo alternado y la cuenta B configurada');

  await putJson({ cuentas: { ...pc.cuentas, modo: 'B' } });
  status = await getJson('/api/status');
  assert.equal(status.modo, 'B', 'el modo guardado no se aplicó');
  assert.equal(status.account, 'B', 'la cuenta activa no pasó a B');
  console.log('OK  HTTP: guardar modo B cambia la cuenta efectiva sin disparar corridas');

  servidor.kill();
  await new Promise((r) => servidor.once('exit', r));

  // Con el force explícito, el mismo modo guardado queda tapado: es el aviso
  // que muestra la UI y el estado real del .env actual hasta que se comente.
  entornoHijo.FB_FORCE_ACCOUNT = 'A';
  const forzado = iniciar();
  try {
    await esperar('con force A');
    status = await getJson('/api/status');
    assert.equal(status.modo, 'A');
    assert.equal(status.account, 'A');
    console.log('OK  HTTP: FB_FORCE_ACCOUNT=A tapa el modo B guardado (aviso de la UI)');
  } finally {
    if (!forzado.killed) forzado.kill();
  }
} finally {
  if (!servidor.killed) servidor.kill();
}

console.log('\nTEST DE CUENTAS: OK (sin publicar; BD temporales, datos reales intactos)');

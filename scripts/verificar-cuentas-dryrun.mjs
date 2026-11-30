// 6.4b — comprobación real OPCIONAL de la cuenta B, SIN publicar.
//
// Uso:
//   node scripts/verificar-cuentas-dryrun.mjs "https://www.facebook.com/groups/269594587552830/"
//
// Abre el Chrome ya logueado de B (9223), escribe un texto de prueba en UN grupo
// y termina con --mode=dry-run: el poster NO hace clic en Publicar. Todo corre
// contra una BD temporal; el calendario automático queda apagado en esa BD.
// No está en `npm run check` porque necesita el Chrome de B abierto.
import { rmSync } from 'node:fs';
import { v4 as uuid } from 'uuid';
import assert from 'node:assert/strict';

const grupo = String(process.argv[2] || '').trim();
if (!/^https?:\/\/(www\.)?facebook\.com\/groups\/\d+\/?$/i.test(grupo)) {
  console.error('Uso: node scripts/verificar-cuentas-dryrun.mjs "https://www.facebook.com/groups/ID/"');
  process.exit(2);
}

const TMP = 'C:/Users/Admin/AppData/Local/Temp/opencode/fb-publisher-test-cuentas-dryrun';
rmSync(TMP, { recursive: true, force: true });
process.env.DANIMARVIS_DB = `${TMP}/db.sqlite`;
process.env.DANIMARVIS_UPLOADS = `${TMP}/uploads`;
process.env.DANIMARVIS_ENV_PATH = `${TMP}/.env`;
process.env.FB_FORCE_ACCOUNT = ''; // manda el modo guardado en la BD temporal
process.env.FB_DEBUG_PROFILE = '';
process.env.FB_DEBUG_PORT = '';

const { initDB, getDB, saveDB } = await import('../src/db/database.js');
const { startGroupPublish } = await import('../src/lib/groupPublisher/cola.js');
const { groupPublishStatus } = await import('../src/lib/groupPublisher/schedulers.js');
const { ensureUploadsDir } = await import('../src/lib/imageResolver.js');

ensureUploadsDir(); // el servidor lo hace al arrancar; acá no hay servidor
await initDB();
const db = getDB();
const idFila = uuid();
const texto = `PRUEBA SEGURA A+B — dry-run ${new Date().toISOString()} (NO PUBLICAR)`;

let pc = JSON.parse(db.prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config || '{}');
pc.master = { ...(pc.master || {}), on: true };
pc.autopublish = { ...(pc.autopublish || {}), enabled: false };
pc.agenda = {
  ...(pc.agenda || {}),
  auto: false,          // el reloj de agenda NO toma esta fila
  lote_retry: false,    // ni el reintento nocturno
  grupos_por_post: 1,   // sin lote de 9 en una prueba de un destino
};
pc.cuentas = {
  A: {
    label: 'Cuenta A',
    profileDir: 'C:/Users/Admin/AppData/Local/DaniMarvisPublisher/chrome-profiles/account-a',
    debugPort: 9222, proxy: '',
    fbProfile: 'https://www.facebook.com/profile.php?id=61591067843509',
  },
  B: {
    label: 'Cuenta B',
    profileDir: 'C:/Users/Admin/AppData/Local/DaniMarvisPublisher/chrome-profiles/account-b',
    debugPort: 9223, proxy: '',
    fbProfile: 'https://www.facebook.com/profile.php?id=100064307757305',
  },
  modo: 'B', // esta corrida debe hablar con el Chrome de B
};
db.prepare("UPDATE settings SET publish_config = ?, updated_at = datetime('now') WHERE id = 1")
  .run(JSON.stringify(pc));

db.prepare(`
  INSERT INTO publication_queue
    (id, group_name, group_url, status, scheduled_at, variant_text, images, notes)
  VALUES (?, ?, ?, 'pending', NULL, ?, '[]', ?)
`).run(idFila, 'PRUEBA SEGURA DRY-RUN', grupo, texto, 'verificación 6.4b: dry-run, nunca publicar');

const arranque = startGroupPublish({ ids: [idFila], mode: 'dry-run', force: true, origen: 'verificacion_6.4b' });
assert.equal(arranque.accepted, true, `no arrancó: ${JSON.stringify(arranque)}`);

let estado;
const limite = Date.now() + 240000;
while (Date.now() < limite) {
  estado = await groupPublishStatus();
  if (!estado.running && estado.current?.finished) break;
  await new Promise((r) => setTimeout(r, 1000));
}
assert.ok(!estado.running && estado.current?.finished, `la corrida no terminó: ${JSON.stringify(estado?.current)}`);

const actual = estado.current;
const resultado = estado.lastResult || {};
const fila = db.prepare('SELECT status, notes FROM publication_queue WHERE id = ?').get(idFila);

console.log(`cuenta=${actual.account} puerto=${actual.account_port} perfil=${actual.account_profile}`);
console.log(`modo=${actual.mode} fase=${actual.phase} ok=${resultado.ok} publicados=${resultado.published ?? 0}`);
for (const r of resultado.results || []) {
  console.log(`  ${r.group}: ${r.status} — ${r.message || ''}`);
}
console.log(`fila en BD: ${fila?.status}`);

assert.equal(actual.account, 'B', 'la corrida no usó la cuenta B');
assert.equal(actual.account_port, 9223, 'B no habló con su Chrome');
assert.equal(actual.mode, 'dry-run', 'no se respetó el modo de simulación');
assert.equal(resultado.ok, true, 'la simulación falló');
assert.equal(resultado.published, 0, 'el dry-run intentó contar un post publicado');
assert.equal((resultado.results || [])[0]?.status, 'dry-run', 'el poster no devolvió dry-run');
assert.equal(fila?.status, 'dry-run', 'la fila no quedó marcada como simulada');
assert.ok(!/status = 'published'/.test(String(fila?.status)), 'la fila se marcó como publicada');

saveDB();
console.log('\nDRY-RUN A+B: OK — se escribió el compositor de B, NO se publicó nada.');

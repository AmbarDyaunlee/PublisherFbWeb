import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'fb-publisher-test-group-filter-'));
process.env.DANIMARVIS_DB = join(tmp, 'db.sqlite');
process.env.DANIMARVIS_UPLOADS = join(tmp, 'uploads');
process.env.DANIMARVIS_ENV_PATH = join(tmp, '.env');

const { getDB, initDB } = await import('../src/db/database.js');
const express = (await import('express')).default;
const publicationsRouter = (await import('../src/routes/publications.js')).default;
const { getAgregarGruposCompositor } = await import('../src/lib/groupPublisher/config.js');
await initDB();
const db = getDB();

assert.equal(getAgregarGruposCompositor(), true, 'configuración antigua conserva el flujo de grupos');
const publishConfig = JSON.parse(db.prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config);
publishConfig.agregar_grupos_compositor = false;
db.prepare('UPDATE settings SET publish_config = ? WHERE id = 1').run(JSON.stringify(publishConfig));
assert.equal(getAgregarGruposCompositor(), false, 'el interruptor apagado se aplica al publicador');

const app = express();
app.use(express.json());
app.use('/api/publications', publicationsRouter);
const server = app.listen(0, '127.0.0.1');

try {
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/publications`;
  const createdResponse = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publish_text: 'test', composer_group_filter: '  venta maxima  ' }),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.equal(created.composer_group_filter, 'venta maxima');

  const updateResponse = await fetch(`${base}/${created.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ composer_group_filter: 'alquiler' }),
  });
  assert.equal(updateResponse.status, 200);
  assert.equal((await updateResponse.json()).composer_group_filter, 'alquiler');

  const duplicateResponse = await fetch(`${base}/${created.id}/duplicate`, { method: 'POST' });
  assert.equal(duplicateResponse.status, 201);
  assert.equal((await duplicateResponse.json()).composer_group_filter, 'alquiler');

  const invalidResponse = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publish_text: 'test', composer_group_filter: 'x'.repeat(161) }),
  });
  assert.equal(invalidResponse.status, 400);
  console.log('OK criterio de grupos: crear, editar, duplicar y validar longitud');
} finally {
  await new Promise(resolve => server.close(resolve));
  rmSync(tmp, { recursive: true, force: true });
}

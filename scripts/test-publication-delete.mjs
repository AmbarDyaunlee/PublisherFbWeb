import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'fb-publisher-test-publication-delete-'));
process.env.DANIMARVIS_DB = join(tmp, 'db.sqlite');
process.env.DANIMARVIS_UPLOADS = join(tmp, 'uploads');
process.env.DANIMARVIS_ENV_PATH = join(tmp, '.env');

const { getDB, initDB } = await import('../src/db/database.js');
const express = (await import('express')).default;
const publicationsRouter = (await import('../src/routes/publications.js')).default;
let server;

try {
  await initDB();
  const db = getDB();
  for (const [id, text] of [
    ['origin', 'origin'],
    ['clone', 'clone'],
    ['other-origin', 'other origin'],
    ['other-clone', 'other clone'],
  ]) {
    db.prepare('INSERT INTO publications (id, publish_text) VALUES (?, ?)').run(id, text);
  }

  db.prepare(`
    INSERT INTO publication_clones (id, origen_id, clon_id)
    VALUES (?, ?, ?)
  `).run('link-clone', 'origin', 'clone');
  db.prepare(`
    INSERT INTO publication_clones (id, origen_id, clon_id)
    VALUES (?, ?, ?)
  `).run('link-other', 'other-origin', 'other-clone');
  db.prepare(`
    INSERT INTO publication_queue (id, publication_id, group_name)
    VALUES (?, ?, ?)
  `).run('queue-clone', 'clone', 'test group');
  db.prepare(`
    INSERT INTO publication_plans (id, publication_id)
    VALUES (?, ?)
  `).run('plan-clone', 'clone');

  const app = express();
  app.use('/api/publications', publicationsRouter);
  app.use((err, req, res, next) => res.status(500).json({ error: err.message }));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const base = `http://127.0.0.1:${server.address().port}/api/publications`;
  for (const id of ['clone', 'origin']) {
    const response = await fetch(`${base}/${id}`, { method: 'DELETE' });
    assert.equal(response.status, 200);
    assert.equal(db.prepare('SELECT id FROM publications WHERE id = ?').get(id), undefined);
  }

  assert.equal(db.prepare('SELECT id FROM publications WHERE id = ?').get('other-origin').id, 'other-origin');
  assert.equal(db.prepare('SELECT id FROM publications WHERE id = ?').get('other-clone').id, 'other-clone');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM publication_clones').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM publication_queue WHERE publication_id = ?').get('clone').n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM publication_plans WHERE publication_id = ?').get('clone').n, 0);

  console.log('OK borrar publicaciones: elimina vínculos de copia, destinos y planes');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  rmSync(tmp, { recursive: true, force: true });
}

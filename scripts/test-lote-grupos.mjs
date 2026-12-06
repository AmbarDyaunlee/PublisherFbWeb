import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { elegirIndicesLote, normGrupo } = require('../src/poster/lote_grupos.js');
const tmp = mkdtempSync(join(tmpdir(), 'fb-publisher-test-lote-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
process.env.DANIMARVIS_DB = join(tmp, 'db.sqlite');
process.env.DANIMARVIS_UPLOADS = join(tmp, 'uploads');
process.env.DANIMARVIS_ENV_PATH = join(tmp, '.env');

const { initDB, getDB } = await import('../src/db/database.js');
const { localGetLote, localCommitLote } = await import('../src/lib/coordination.js');
await initDB();
const grupos = Array.from({ length: 14 }, (_, i) => `Grupo ${i + 1}`);

assert.deepEqual(elegirIndicesLote(grupos, 9, ''), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
assert.deepEqual(elegirIndicesLote(grupos, 9, 'Grupo 9'), [9, 10, 11, 12, 13]);
assert.deepEqual(elegirIndicesLote(grupos, 9, 'Grupo 14'), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
assert.deepEqual(elegirIndicesLote(grupos.slice(0, 5), 9, 'Grupo 3'), [0, 1, 2, 3, 4]);
assert.equal(normGrupo('☆Grupo Máximo☆'), 'grupo maximo');

localCommitLote('Grupo global');
localCommitLote('Grupo café', ' Criterio Café ');
localCommitLote('Grupo flores', 'Flores');
assert.equal(localGetLote(), 'Grupo global', 'el cursor legado sin criterio se conserva');
assert.equal(localGetLote('criterio cafe'), 'Grupo café', 'cada criterio conserva su cursor normalizado');
assert.equal(localGetLote('FLORES'), 'Grupo flores');

const db = getDB();
assert.ok(db.prepare('PRAGMA table_info(publications)').all()
  .some(column => column.name === 'composer_group_filter'), 'la migración crea el campo del criterio');
db.prepare('INSERT INTO publications (id, composer_group_filter) VALUES (?, ?)')
  .run('test-filter', 'grupo con texto');
assert.equal(db.prepare('SELECT composer_group_filter FROM publications WHERE id = ?')
  .get('test-filter').composer_group_filter, 'grupo con texto');

console.log('OK lote grupos: cola parcial, vuelta, lista corta, cursores por criterio y filtro persistente');

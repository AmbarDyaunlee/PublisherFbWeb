import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-publisher-backup-test-'));
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DANIMARVIS_DB = path.join(tempDir, 'source.sqlite');
process.env.DANIMARVIS_ENV_PATH = path.join(tempDir, '.env');

try {
  const { getDB, initDB } = await import(pathToFileURL(path.join(root, 'src', 'db', 'database.js')));
  const {
    createBackup, createScheduledBackups, listBackups, restoreDatabaseBackup,
  } = await import(pathToFileURL(path.join(root, 'src', 'lib', 'backup.js')));
  await initDB();
  const db = getDB();
  db.prepare('INSERT INTO categories (id, name, sort_order) VALUES (?, ?, ?)').run('backup-test', 'Backup test', 0);

  const backupDir = path.join(tempDir, 'backups');
  const daily = await createScheduledBackups({ db, directory: backupDir, now: new Date(2026, 11, 6, 3) });
  assert.equal(daily.length, 2, 'el domingo crea respaldo diario y semanal');
  assert.ok(daily.every(item => item.created));
  assert.equal(listBackups(backupDir).length, 2);

  const manual = await createBackup({ db, directory: backupDir, kind: 'manual', now: new Date('2026-12-04T15:00:00Z') });
  assert.equal(manual.created, true);

  const restorePath = path.join(tempDir, 'restored.sqlite');
  await restoreDatabaseBackup(manual.path, { databasePath: restorePath });
  const SQL = (await import('sql.js')).default;
  const runtime = await SQL();
  const restored = new runtime.Database(fs.readFileSync(restorePath));
  const rows = restored.exec("SELECT name FROM categories WHERE id = 'backup-test'");
  assert.deepEqual(rows[0].values, [['Backup test']]);
  restored.close();

  fs.writeFileSync(restorePath, 'keep current DB');
  const forced = await restoreDatabaseBackup(manual.path, {
    databasePath: restorePath,
    force: true,
    now: new Date('2026-12-04T15:01:00Z'),
  });
  assert.ok(forced.preserved && fs.existsSync(forced.preserved));
  assert.equal(fs.readFileSync(forced.preserved, 'utf8'), 'keep current DB');
  console.log('OK respaldos: diario/semanal, manual, integridad y restauración preservando la base previa');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

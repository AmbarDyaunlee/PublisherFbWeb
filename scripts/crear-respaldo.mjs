import '../src/env.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackup } from '../src/lib/backup.js';
import { initDB } from '../src/db/database.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const databasePath = process.env.DANIMARVIS_DB || path.join(root, 'data', 'danimarvis.db');

if (!fs.existsSync(databasePath)) {
  console.error(`No existe la base de datos: ${databasePath}`);
  process.exit(1);
}

try {
  await initDB();
  const backup = await createBackup({ kind: 'manual' });
  console.log(`Respaldo ${backup.created ? 'creado' : 'ya existente'}: ${backup.path}`);
} catch (err) {
  console.error('[Backup] No se pudo crear el respaldo:', err.message);
  process.exit(1);
}

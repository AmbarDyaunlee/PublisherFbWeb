import '../src/env.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreDatabaseBackup } from '../src/lib/backup.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.argv.slice(2).find(arg => !arg.startsWith('--'));
const force = process.argv.includes('--force');
const databasePath = process.env.DANIMARVIS_DB || path.join(root, 'data', 'danimarvis.db');

if (!source) {
  console.error('Uso: node scripts/restaurar-backup.mjs <respaldo.sqlite> [--force]');
  process.exit(2);
}

try {
  const result = await restoreDatabaseBackup(source, { databasePath, force });
  if (result.preserved) console.log(`Base anterior preservada en: ${result.preserved}`);
  console.log(`Respaldo restaurado en: ${result.destination}`);
  console.log('Reinicia el publicador para que cargue la base restaurada.');
} catch (err) {
  console.error('[Restore] No se pudo restaurar:', err.message);
  process.exit(1);
}

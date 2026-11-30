// Importa un respaldo JSON (GET /api/backup del sistema original) a un archivo
// SQLite con el esquema de este proyecto.
//
// Uso:
//   node scripts/importar-backup.mjs /ruta/backup.json [--force]
//
// Por defecto escribe en data/danimarvis.db. No sobrescribe una base existente
// salvo que se pase --force.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const origen = args.find((a) => !a.startsWith('--'));
const force = args.includes('--force');
const destino = process.env.DANIMARVIS_DB || path.join(root, 'data', 'danimarvis.db');

if (!origen) {
  console.error('Falta el archivo de respaldo.');
  console.error('Uso: node scripts/importar-backup.mjs /ruta/backup.json [--force]');
  process.exit(2);
}
if (!fs.existsSync(origen)) {
  console.error(`No existe el respaldo: ${origen}`);
  process.exit(2);
}
if (fs.existsSync(destino) && !force) {
  console.error(`Ya existe ${destino}. Se niega a sobrescribir sin --force.`);
  process.exit(3);
}

process.env.DANIMARVIS_DB = destino;
const { initDB, getDB, saveDB } = await import('../src/db/database.js');

console.log(`Respaldo: ${origen}`);
console.log(`Destino:  ${destino}`);

await initDB();
const db = getDB();

let backup;
try {
  backup = JSON.parse(fs.readFileSync(origen, 'utf8'));
} catch (e) {
  console.error('El respaldo no es JSON válido:', e.message);
  process.exit(4);
}

const tablas = db.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
).all().map((r) => r.name);
const setTablas = new Set(tablas);

db.exec('PRAGMA foreign_keys = OFF;');
db.enTransaccion = true;

let filas = 0;
const importadas = [];
try {
  for (const [tabla, rows] of Object.entries(backup)) {
    if (!Array.isArray(rows) || !setTablas.has(tabla)) continue;
    db.exec(`DELETE FROM "${tabla}"`);
    for (const row of rows) {
      const claves = Object.keys(row);
      if (!claves.length) continue;
      const cols = claves.map((k) => `"${String(k).replace(/"/g, '""')}"`).join(', ');
      const ph = claves.map(() => '?').join(', ');
      db.prepare(`INSERT INTO "${tabla}" (${cols}) VALUES (${ph})`)
        .run(...claves.map((k) => row[k]));
      filas++;
    }
    importadas.push([tabla, rows.length]);
  }
} catch (e) {
  db.enTransaccion = false;
  console.error('Error al importar:', e.message);
  process.exit(5);
}

db.enTransaccion = false;
db.exec('PRAGMA foreign_keys = ON;');
saveDB();

console.log('\nTablas importadas:');
for (const [t, n] of importadas) console.log(`  ${t}: ${n} fila(s)`);
console.log(`\nTotal: ${filas} filas. Base escrita en ${destino}`);

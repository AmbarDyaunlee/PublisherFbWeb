import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import initSqlJs from 'sql.js';
import { getDB } from '../db/database.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BACKUP_DIR = process.env.DANIMARVIS_BACKUP_DIR || path.join(ROOT, 'data', 'backups');
const RETENTION = { daily: 7, weekly: 4, manual: 20 };

function dateKey(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

function backupName(kind, date) {
  if (kind === 'manual') {
    const stamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    return `manual-${stamp}-${randomUUID().slice(0, 8)}.sqlite`;
  }
  return `${kind}-${dateKey(date)}.sqlite`;
}

export async function verifyDatabaseFile(filePath) {
  const SQL = await initSqlJs();
  const candidate = new SQL.Database(fs.readFileSync(filePath));
  try {
    const result = candidate.exec('PRAGMA integrity_check');
    const status = result[0]?.values?.[0]?.[0];
    if (status !== 'ok') throw new Error(`PRAGMA integrity_check devolvió: ${status || 'sin resultado'}`);
    return true;
  } finally {
    candidate.close();
  }
}

export function listBackups(directory = BACKUP_DIR) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter(name => /^(daily|weekly|manual)-[A-Za-z0-9T_-]+\.sqlite$/.test(name))
    .map(name => {
      const filePath = path.join(directory, name);
      const stat = fs.statSync(filePath);
      return {
        name,
        kind: name.slice(0, name.indexOf('-')),
        size: stat.size,
        created_at: stat.mtime.toISOString(),
      };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

export function pruneBackups(directory = BACKUP_DIR) {
  const backups = listBackups(directory);
  const removed = [];
  for (const kind of Object.keys(RETENTION)) {
    const matching = backups.filter(backup => backup.kind === kind);
    for (const backup of matching.slice(RETENTION[kind])) {
      fs.unlinkSync(path.join(directory, backup.name));
      removed.push(backup.name);
    }
  }
  return removed;
}

export async function createBackup({
  db = getDB(),
  directory = BACKUP_DIR,
  kind = 'manual',
  now = new Date(),
} = {}) {
  if (!Object.hasOwn(RETENTION, kind)) throw new Error(`Tipo de respaldo inválido: ${kind}`);
  fs.mkdirSync(directory, { recursive: true });

  const name = backupName(kind, now);
  const destination = path.join(directory, name);
  if (fs.existsSync(destination)) {
    await verifyDatabaseFile(destination);
    return { name, path: destination, size: fs.statSync(destination).size, created: false };
  }

  const temporary = `${destination}.${process.pid}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, Buffer.from(db.export()), { flag: 'wx', mode: 0o600 });
    await verifyDatabaseFile(temporary);
    fs.renameSync(temporary, destination);
    const size = fs.statSync(destination).size;
    pruneBackups(directory);
    return { name, path: destination, size, created: true };
  } catch (err) {
    try { fs.rmSync(temporary, { force: true }); } catch (cleanupError) {
      console.error('[Backup] No se pudo limpiar el temporal:', cleanupError.message);
    }
    throw err;
  }
}

export async function createScheduledBackups(options = {}) {
  const now = options.now || new Date();
  const daily = await createBackup({ ...options, kind: 'daily', now });
  const backups = [daily];
  if (now.getDay() === 0) {
    backups.push(await createBackup({ ...options, kind: 'weekly', now }));
  }
  return backups;
}

export function startBackupScheduler() {
  let timer;
  let stopped = false;

  const scheduleNext = () => {
    if (stopped) return;
    const now = new Date();
    const next = new Date(now);
    next.setHours(3, 0, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    timer = setTimeout(async () => {
      try {
        const backups = await createScheduledBackups();
        console.log(`[Backup] Respaldo programado: ${backups.map(item => item.name).join(', ')}`);
      } catch (err) {
        console.error('[Backup] Falló el respaldo programado:', err.message);
      } finally {
        scheduleNext();
      }
    }, next.getTime() - now.getTime());
    timer.unref?.();
  };

  void createScheduledBackups().then(backups => {
    const created = backups.filter(item => item.created);
    if (created.length) console.log(`[Backup] Respaldo inicial: ${created.map(item => item.name).join(', ')}`);
  }).catch(err => {
    console.error('[Backup] Falló el respaldo inicial:', err.message);
  });
  scheduleNext();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

export async function restoreDatabaseBackup(sourcePath, {
  databasePath,
  force = false,
  now = new Date(),
} = {}) {
  if (!databasePath) throw new Error('Falta la ruta de la base de datos destino');
  const source = path.resolve(sourcePath);
  const destination = path.resolve(databasePath);
  if (source === destination) throw new Error('El respaldo y la base destino no pueden ser el mismo archivo');
  if (!fs.existsSync(source)) throw new Error(`No existe el respaldo: ${source}`);
  await verifyDatabaseFile(source);

  const exists = fs.existsSync(destination);
  if (exists && !force) throw new Error(`Ya existe ${destination}; confirma con --force para preservarla y restaurar`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });

  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const preserved = exists ? `${destination}.pre-restore-${stamp}` : null;
  const temporary = `${destination}.${process.pid}.${randomUUID()}.restore`;
  fs.copyFileSync(source, temporary);

  try {
    if (exists) fs.renameSync(destination, preserved);
    fs.renameSync(temporary, destination);
  } catch (err) {
    try { fs.rmSync(temporary, { force: true }); } catch {}
    if (preserved && fs.existsSync(preserved) && !fs.existsSync(destination)) {
      fs.renameSync(preserved, destination);
    }
    throw err;
  }

  return { destination, preserved };
}

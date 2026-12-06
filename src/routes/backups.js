import { Router } from 'express';
import path from 'node:path';
import { BACKUP_DIR, createBackup, listBackups } from '../lib/backup.js';

const router = Router();

router.get('/', (req, res) => {
  try {
    res.json(listBackups());
  } catch (err) {
    console.error('[Backup] No se pudo listar respaldos:', err.message);
    res.status(500).json({ error: 'No se pudieron listar los respaldos' });
  }
});

router.post('/', async (req, res) => {
  try {
    const backup = await createBackup({ kind: 'manual' });
    res.status(201).json({ name: backup.name, size: backup.size, created: backup.created });
  } catch (err) {
    console.error('[Backup] No se pudo crear respaldo manual:', err.message);
    res.status(500).json({ error: 'No se pudo crear el respaldo. Revise el registro del servidor.' });
  }
});

router.get('/:name/download', (req, res) => {
  const name = req.params.name;
  if (path.basename(name) !== name || !/^(daily|weekly|manual)-[A-Za-z0-9T_-]+\.sqlite$/.test(name)) {
    return res.status(400).json({ error: 'Nombre de respaldo inválido' });
  }
  const backup = listBackups().find(item => item.name === name);
  if (!backup) return res.status(404).json({ error: 'Respaldo no encontrado' });

  res.download(path.join(BACKUP_DIR, name), name, err => {
    if (err && !res.headersSent) {
      console.error('[Backup] No se pudo descargar respaldo:', err.message);
      res.status(500).json({ error: 'No se pudo descargar el respaldo' });
    }
  });
});

export default router;

import './env.js';

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import compression from 'compression';
import { dirname, extname, join } from 'path';
import { fileURLToPath } from 'url';
import { v4 as uuid } from 'uuid';

import { initDB, getDB } from './db/database.js';
import { mergePublishConfig, settingsConMascaras, pareceSecretoValido } from './lib/settingsMerge.js';
import {
  rescheduleGroupPublish, groupPublishSchedulerState,
  startGroupPublishScheduler, stopGroupPublishScheduler,
  startAgendaScheduler, stopAgendaScheduler, rescheduleAgenda, agendaSchedulerState,
  startLoteRetryScheduler, stopLoteRetryScheduler,
  estadoDelPublicador,
} from './lib/groupPublisher/index.js';
import { getAccountConfig, getCuentasConfig, ACCOUNT_IDS } from './lib/accountConfig.js';
import { UPLOADS_DIR, ensureUploadsDir } from './lib/imageResolver.js';
import { MAX_BYTES_IMAGEN } from './lib/constantes.js';

import publicationsRouter from './routes/publications.js';
import agendaRouter from './routes/agenda.js';
import groupsRouter from './routes/groups.js';
import pubQueueRouter from './routes/pubQueue.js';
import groupPublishRouter from './routes/groupPublish.js';
import coordinationRouter from './routes/coordination.js';
import backupsRouter from './routes/backups.js';
import authRouter, { configureInitialSetup, requireAuth } from './routes/auth.js';
import { startBackupScheduler } from './lib/backup.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3457;

ensureUploadsDir();

const storage = multer.diskStorage({
  destination: UPLOADS_DIR,
  filename: (req, file, cb) => cb(null, uuid() + (extname(file.originalname) || '.jpg')),
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES_IMAGEN },
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    if (allowed.includes(extname(file.originalname).toLowerCase())) return cb(null, true);
    cb(new Error('Solo se permiten imágenes (jpg, png, gif, webp)'));
  },
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(compression());
app.use(express.static(join(__dirname, '..', 'public')));
app.use('/api/auth', authRouter);
app.use('/api/coordination', coordinationRouter);
app.use('/api', requireAuth);
app.use('/uploads', requireAuth, express.static(UPLOADS_DIR));

app.use('/api/backups', backupsRouter);
app.use('/api/publications', publicationsRouter);
app.use('/api/agenda', agendaRouter);
app.use('/api/pub-queue', pubQueueRouter);
app.use('/api/group-publish', groupPublishRouter);
app.use('/api/groups', groupsRouter);

// ── Products (solo lectura: el Planificador busca productos para el texto) ──
app.get('/api/products', (req, res) => {
  const db = getDB();
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  let sql = `SELECT id, name, description, category, price, status, catalog_visible,
                    images, publish_text, image_url
             FROM products`;
  const params = [];
  if (status) { sql += ' WHERE status = ?'; params.push(status); }
  sql += ' ORDER BY name ASC';
  const rows = db.prepare(sql).all(...params);
  for (const row of rows) {
    try { row.images = JSON.parse(row.images || '[]'); } catch { row.images = []; }
  }
  res.json(rows);
});

app.get('/api/products/:id', (req, res) => {
  const db = getDB();
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Producto no encontrado' });
  try { row.images = JSON.parse(row.images || '[]'); } catch { row.images = []; }
  res.json(row);
});

app.post('/api/upload', (req, res) => {
  upload.single('image')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'La imagen no puede superar los 5MB' : err.message });
    }
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No se seleccionó ningún archivo' });
    res.json({ url: `/uploads/${req.file.filename}` });
  });
});

app.get('/api/counts', (req, res) => {
  const db = getDB();
  res.json({
    products: db.prepare('SELECT COUNT(*) as c FROM products WHERE catalog_visible = 1').get().c,
    providers: db.prepare('SELECT COUNT(*) as c FROM providers').get().c,
    sales: db.prepare('SELECT COUNT(*) as c FROM sales').get().c,
  });
});

app.get('/api/settings', (req, res) => {
  const db = getDB();
  const settings = db.prepare('SELECT exchange_rate, publish_config FROM settings WHERE id = 1').get();
  let pc = {};
  try { pc = JSON.parse(settings.publish_config || '{}'); } catch { pc = {}; }
  res.json({ exchange_rate: settings.exchange_rate, publish_config: settingsConMascaras(pc) });
});

app.put('/api/settings', (req, res) => {
  const db = getDB();
  const { publish_config } = req.body || {};
  let activeBefore = false;
  try { activeBefore = Boolean(groupPublishSchedulerState().active); } catch { activeBefore = false; }

  if (publish_config !== undefined) {
    let merged = publish_config;
    if (typeof publish_config === 'object' && publish_config !== null) {
      let existing = {};
      try {
        existing = JSON.parse(db.prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config || '{}');
      } catch { existing = {}; }
      merged = mergePublishConfig(existing, publish_config);
    }
    db.prepare("UPDATE settings SET publish_config = ?, updated_at = datetime('now') WHERE id = 1")
      .run(JSON.stringify(merged));

    if (publish_config && publish_config.autopublish) {
      const r = rescheduleGroupPublish({ wasActive: activeBefore });
      if (r.rescheduled) console.log('[settings] worker rearmado sin reiniciar');
    }
    if (publish_config && publish_config.agenda) {
      let agendaWasActive = false;
      try { agendaWasActive = Boolean(agendaSchedulerState().active); } catch { agendaWasActive = false; }
      const r = rescheduleAgenda({ wasActive: agendaWasActive });
      if (r.rescheduled) console.log('[settings] disparador por fecha rearmado sin reiniciar');
    }
  }

  const settings = db.prepare('SELECT exchange_rate, publish_config FROM settings WHERE id = 1').get();
  let pc = {};
  try { pc = JSON.parse(settings.publish_config || '{}'); } catch { pc = {}; }
  res.json({ exchange_rate: settings.exchange_rate, publish_config: settingsConMascaras(pc) });
});

app.get('/api/status', (req, res) => {
  const acc = getAccountConfig();
  const cuentasCfg = getCuentasConfig();
  res.json({
    account: acc.id,
    label: acc.label,
    role: 'coordinador',
    port: PORT,
    debugPort: acc.debugPort,
    proxy: acc.proxy,
    uploadsDir: UPLOADS_DIR,
    // Sin `modo` guardado el publicador arranca en alternado (ver elegirCuenta):
    // mostrar 'A' acá hacía creer que estaba forzado cuando no lo estaba.
    modo: String(cuentasCfg.modo || 'alternado'),
    cuentas: ACCOUNT_IDS.map((id) => {
      const c = getAccountConfig(id);
      return { id, label: c.label, profileDir: c.profileDir, debugPort: c.debugPort, proxy: c.proxy, fbProfile: c.fbProfile };
    }),
    // Estado vivo del ritmo, solo lectura: el panel lo muestra pero no lo edita.
    estado: estadoDelPublicador(),
  });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Ruta no encontrada' });
  res.sendFile(join(__dirname, '..', 'public', 'index.html'));
});

async function start() {
  try {
    await initDB();
    console.log('[DB] Base de datos inicializada');
    const setupToken = configureInitialSetup();
    if (setupToken) {
      console.warn(`[Auth] Configuración inicial requerida. Clave de un solo uso: ${setupToken}`);
    }
  } catch (err) {
    console.error('[DB] Error fatal al iniciar:', err);
    process.exit(1);
  }

  // Aviso temprano si un secreto quedó guardado como la máscara. No rompe el
  // publicador, pero deja la generación de contenido caída sin que se note.
  try {
    const pc = JSON.parse(getDB().prepare('SELECT publish_config FROM settings WHERE id = 1').get().publish_config || '{}');
    for (const [campo, valor] of [['API key de IA', pc.ai?.api_key], ['token de Facebook', pc.facebook?.access_token]]) {
      if (valor && !pareceSecretoValido(valor)) {
        console.warn(`[Server] AVISO: la ${campo} guardada no es válida (llegó enmascarada).`);
      }
    }
  } catch { /* sin settings todavía */ }

  app.listen(PORT, () => {
    console.log(`[Server] Publicador de grupos en http://localhost:${PORT}`);
  });

  startGroupPublishScheduler();
  startAgendaScheduler();
  startLoteRetryScheduler();
  stopBackupScheduler = startBackupScheduler();
}

let stopBackupScheduler = null;
function apagar() {
  try { stopGroupPublishScheduler(); } catch {}
  try { stopAgendaScheduler(); } catch {}
  try { stopLoteRetryScheduler(); } catch {}
  try { stopBackupScheduler?.(); } catch {}
  process.exit(0);
}
process.on('SIGINT', apagar);
process.on('SIGTERM', apagar);

start();

// Verificación de la base heredada ANTES de arrancar el publicador.
//
// Abre el archivo en memoria y NO escribe nada: sirve para confirmar que la
// copia de danimarvis.db llegó completa y que los límites de seguridad y el
// historial están intactos. Se corre con `npm run verificar`.
import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_PATH = process.env.DANIMARVIS_DB || path.join(root, 'data', 'danimarvis.db');

const ok = (t) => console.log(`\n== ${t} ==`);
const fmt = (v) => (v === undefined || v === null || v === '' ? '(vacío)' : v);

if (!fs.existsSync(DB_PATH)) {
  console.error(`No existe la base: ${DB_PATH}`);
  console.error('Copiá DaniMarvis-Store/backend/danimarvis.db a fb-publisher/data/danimarvis.db');
  process.exit(2);
}

const SQL = await initSqlJs({
  locateFile: (file) => path.join(root, 'node_modules', 'sql.js', 'dist', file),
});
const db = new SQL.Database(fs.readFileSync(DB_PATH));

const one = (sql, params = []) => {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return row;
};
const all = (sql, params = []) => {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
};
const hasTable = (name) => !!one("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [name]);
const count = (table, where = '') => {
  if (!hasTable(table)) return 0;
  return one(`SELECT COUNT(*) AS c FROM ${table} ${where}`)?.c || 0;
};

console.log(`Base: ${DB_PATH}`);
console.log(`Tamaño: ${(fs.statSync(DB_PATH).size / 1024 / 1024).toFixed(2)} MB`);
console.log(`Modificada: ${fs.statSync(DB_PATH).mtime.toISOString()}`);

ok('Tablas del módulo C');
for (const t of ['settings', 'publications', 'publication_queue', 'facebook_groups', 'products']) {
  console.log(`${hasTable(t) ? 'OK ' : 'FALTA'}  ${t}`);
}

ok('Configuración de publicación (publish_config)');
const row = one('SELECT publish_config, exchange_rate FROM settings WHERE id = 1');
let pc = {};
try { pc = JSON.parse(row?.publish_config || '{}'); } catch { console.log('ADVERTENCIA: publish_config no es JSON válido'); }

const agenda = pc.agenda || {};
const claves = [
  'auto', 'tick_min', 'catchup_hours', 'grupos_por_post',
  'min_gap_min', 'gap_modo', 'gap_max_min', 'max_per_hour',
  'dedupe_hours', 'breaker_failures', 'breaker_cooldown_min',
  'auto_retry', 'retry_max', 'retry_delay_min', 'lote_retry',
];
for (const k of claves) console.log(`  ${k}: ${fmt(agenda[k])}`);

console.log(`  master.on: ${fmt(pc.master?.on)}`);
console.log(`  autopublish.enabled: ${fmt(pc.autopublish?.enabled)} | mode: ${fmt(pc.autopublish?.mode)}`);
console.log(`  cuentas.modo guardado: ${fmt(pc.cuentas?.modo)}  (el módulo fuerza A igual)`);
console.log(`  cuentas.A.profileDir: ${fmt(pc.cuentas?.A?.profileDir)}`);
console.log(`  cuentas.A.debugPort: ${fmt(pc.cuentas?.A?.debugPort)}`);
console.log(`  template presente: ${pc.template ? 'sí' : 'no'}`);

ok('Historial y cola');
console.log(`Grupos: ${count('facebook_groups')}`);
console.log(`Productos: ${count('products')} | activos: ${count('products', "WHERE status = 'active'")}`);
console.log(`Publicaciones: ${count('publications')}`);

const estados = all('SELECT status, COUNT(*) AS c FROM publication_queue GROUP BY status ORDER BY c DESC');
if (estados.length) {
  for (const e of estados) console.log(`  ${e.status}: ${e.c}`);
} else {
  console.log('  (cola vacía)');
}

const destinosActivos = all(`
  SELECT publication_id, COUNT(*) AS c
  FROM publication_queue
  WHERE publication_id IS NOT NULL AND status IN ('pending', 'published', 'error')
  GROUP BY publication_id
  HAVING c > 1
  ORDER BY c DESC
`);
if (destinosActivos.length) {
  console.log(`\nADVERTENCIA: ${destinosActivos.length} publicación(es) tienen más de un destino activo.`);
  console.log('Al arrancar, la migración deja UN destino y archiva el resto (diseño de este módulo):');
  for (const d of destinosActivos.slice(0, 10)) console.log(`  ${d.publication_id} -> ${d.c} destinos`);
  if (destinosActivos.length > 10) console.log(`  ... y ${destinosActivos.length - 10} más`);
} else {
  console.log('\nSin destinos múltiples por publicación: la migración no archivará nada.');
}

ok('Pendientes');
const ahoraIso = new Date().toISOString().replace(/\.\d{3}Z$/, '.000Z');
const pendientes = all(`
  SELECT group_name, scheduled_at, attempts
  FROM publication_queue
  WHERE status = 'pending'
  ORDER BY COALESCE(scheduled_at, created_at) ASC
  LIMIT 10
`);
if (!pendientes.length) {
  console.log('  (ninguno)');
} else {
  for (const p of pendientes) {
    const vencido = p.scheduled_at && p.scheduled_at <= ahoraIso ? '  <-- VENCIDO' : '';
    console.log(`  ${p.scheduled_at || 'sin fecha'} | intentos ${p.attempts} | ${p.group_name}${vencido}`);
  }
}

const vencidos = one(
  "SELECT COUNT(*) AS c FROM publication_queue WHERE status = 'pending' AND scheduled_at IS NOT NULL AND scheduled_at <= ?",
  [ahoraIso]
)?.c || 0;
const errores = one("SELECT COUNT(*) AS c FROM publication_queue WHERE status = 'error'")?.c || 0;
console.log(`\nPendientes vencidos ahora: ${vencidos}`);
console.log(`Filas en error (histórico): ${errores}`);

if (pc.master?.on && vencidos > 0) {
  console.log(`\nADVERTENCIA: master.on = true y hay ${vencidos} pendiente(s) vencido(s).`);
  console.log('Al arrancar, el disparador intentará publicarlos. Poné master en false');
  console.log('desde Ajustes hasta estar listo.');
}

const dup = one(`
  SELECT COUNT(*) AS c FROM (
    SELECT publication_id, group_url, COUNT(*) AS n
    FROM publication_queue
    WHERE status = 'published'
    GROUP BY publication_id, group_url
    HAVING n > 1
  )
`);
console.log(`\nFilas publicadas repetidas (mismo grupo+publicación): ${dup?.c ?? 0}`);

db.close();

ok('Resultado');
console.log('La base se abrió y se leyó correctamente. No se modificó el archivo.');
console.log('Siguiente paso: respaldar el .db y arrancar con `npm start`.');

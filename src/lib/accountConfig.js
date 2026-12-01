import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';
import { homedir } from 'os';
import { getDB } from '../db/database.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Cada cuenta usa un perfil propio del publicador. Compartir --user-data-dir
// con el Chrome normal u otro proyecto hace que Chrome reenvíe la URL a la
// instancia existente e ignore el puerto de depuración pedido.
const APP_DATA_DIR = process.platform === 'win32'
  ? (process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'))
  : (process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'));
const PROFILE_ROOT = join(APP_DATA_DIR, 'PublisherFbWeb', 'chrome-profiles');
const DEFAULT_PROFILES = {
  A: join(PROFILE_ROOT, 'account-a'),
  B: join(PROFILE_ROOT, 'account-b'),
};

// Rutas antiguas que podían compartirse con el proyecto original. Se sustituyen
// por perfiles nuevos y separados; el perfil anterior no se modifica ni copia.
const LEGACY_SHARED_PROFILES = {
  A: [
    'C:/Users/Dani/fb-leave/fb-debug-perfil',
    '/home/dani/Proyectos/Publicador/fb-leave/fb-debug-perfil',
  ],
  B: [
    'C:/Users/Dani/fb-leave/fb-debug-perfil-b',
    '/home/dani/Proyectos/Publicador/fb-leave/fb-debug-perfil-b',
  ],
};

function profilePathKey(value) {
  return String(value || '').trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function dedicatedProfile(id, value) {
  const key = profilePathKey(value);
  const legacyAppProfile = `/danimarvispublisher/chrome-profiles/account-${id.toLowerCase()}`;
  return LEGACY_SHARED_PROFILES[id].some(path => profilePathKey(path) === key)
    || key.endsWith(legacyAppProfile)
    ? DEFAULT_PROFILES[id]
    : value;
}

/**
 * Defaults de las dos cuentas de Facebook. A y B tienen perfiles y puertos
 * separados para que Chrome no reutilice la instancia de otro perfil/proyecto.
 */
export const ACCOUNT_DEFAULTS = {
  A: { id: 'A', label: 'Cuenta A', profileDir: DEFAULT_PROFILES.A, debugPort: 9222, proxy: '', fbProfile: '' },
  B: { id: 'B', label: 'Cuenta B', profileDir: DEFAULT_PROFILES.B, debugPort: 9223, proxy: '', fbProfile: '' },
};

/**
 * Normaliza a una URL de perfil de Facebook canónica, o '' si no la reconoce.
 * Acepta lo que el usuario pegue: la URL completa, `profile.php?id=…`, el id
 * pelado, o un `facebook.com/<usuario>`. Se guarda siempre como URL, que es lo
 * que después se compara contra lo que devuelve la sesión abierta.
 */
export function normalizarFbProfile(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  // id numérico pelado -> profile.php?id=
  if (/^\d{5,}$/.test(s)) return `https://www.facebook.com/profile.php?id=${s}`;
  // profile.php?id=... (con o sin dominio)
  const m = s.match(/profile\.php\?id=(\d{5,})/i);
  if (m) return `https://www.facebook.com/profile.php?id=${m[1]}`;
  // URL completa de facebook.com/<usuario>
  if (/^https?:\/\/(www\.)?facebook\.com\//i.test(s)) {
    return s.replace(/\/+$/, '').split('?')[0];
  }
  // nombre de usuario pelado
  if (/^[A-Za-z0-9.]{5,}$/.test(s)) return `https://www.facebook.com/${s}`;
  return '';
}

export const ACCOUNT_IDS = ['A', 'B'];

// Cuenta que está usando este proceso en este momento. La fija el publicador al
// arrancar una corrida y la leen el resto de los que publican (spawnPoster,
// chromeLauncher, /api/status) para que TODOS hablen de la misma cuenta sin
// tener que pasar el id a mano en cada llamada.
let cuentaActivaId = null;

/**
 * `FB_FORCE_ACCOUNT` fuerza una cuenta SOLO si su valor es exactamente A o B.
 *
 * Antes, ausente o inválido caía a A y tapaba el `cuentas.modo` guardado, así
 * que la base decía "alternado" pero el publicador nunca alternaba. Ahora no
 * hace falta inventar un valor centinela en el `.env`: con la variable
 * ausente/vacía manda lo que el usuario eligió en Ajustes.
 */
export function cuentaForzadaPorEnv() {
  const valor = String(process.env.FB_FORCE_ACCOUNT || '').trim().toUpperCase();
  return ACCOUNT_IDS.includes(valor) ? valor : null;
}

/** Fija la cuenta que va a publicar esta corrida. `null` vuelve al modo config. */
export function setCuentaActiva(id) {
  const forzada = cuentaForzadaPorEnv();
  const limpio = forzada || String(id || '').toUpperCase();
  cuentaActivaId = ACCOUNT_IDS.includes(limpio) ? limpio : null;
  return cuentaActivaId;
}

/** `cuentas.modo` guardado en Ajustes: 'alternado' | 'A' | 'B'. */
export function getCuentasConfig() {
  try {
    const db = getDB();
    const row = db.prepare('SELECT publish_config FROM settings WHERE id = 1').get();
    const pc = JSON.parse(row?.publish_config || '{}');
    const cuentas = pc && typeof pc.cuentas === 'object' && pc.cuentas ? pc.cuentas : {};
    const forzada = cuentaForzadaPorEnv();
    return forzada ? { ...cuentas, modo: forzada } : cuentas;
  } catch {
    // base no inicializada todavía, o sin settings: la config vive en el entorno
    return {};
  }
}

/**
 * Cuenta activa según el modo guardado, pero SIN la asignación de corrida.
 * `alternado` arranca siempre en A: si no hubiera corrida previa, no hay con
 * qué alternar todavía.
 */
function cuentaSegunModo() {
  const modo = String(getCuentasConfig().modo || 'alternado').toUpperCase();
  return ACCOUNT_IDS.includes(modo) ? modo : 'A';
}

/** Cuenta que publica ahora: la de la corrida, o la del modo, o la del entorno. */
export function getCuentaActivaId() {
  if (cuentaActivaId) return cuentaActivaId;
  const modo = cuentaSegunModo();
  if (ACCOUNT_IDS.includes(modo)) return modo;
  const env = String(process.env.ACCOUNT_ID || '').toUpperCase();
  return ACCOUNT_IDS.includes(env) ? env : 'A';
}

/** ¿`id` es la cuenta que este proceso declara por entorno? Solo a esa le aplica. */
function esCuentaDeEntorno(id) {
  const env = String(process.env.ACCOUNT_ID || 'A').toUpperCase();
  return ACCOUNT_IDS.includes(env) ? env === id : id === 'A';
}

function puertoValido(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const i = Math.round(n);
  return i >= 1024 && i <= 65535 ? i : null;
}

/**
 * Config de una cuenta concreta.
 *
 * Precedencia **base (Ajustes) → entorno → default**: lo que el usuario guardó
 * en Ajustes manda y se aplica en caliente (se lee en cada uso, no al arrancar);
 * el entorno sigue funcionando como override para quien ya lo venía usando; y
 * el default es el comportamiento histórico de A.
 *
 * Sin argumentos devuelve la cuenta activa de este proceso.
 *
 * @param {string} [id] 'A' | 'B'
 * @returns {{id:string,label:string,debugPort:number,profileDir:string,proxy:string}}
 */
export function getAccountConfig(id) {
  const cuentas = getCuentasConfig();
  const idFinal = (() => {
    const c = String(id || getCuentaActivaId() || '').toUpperCase();
    return ACCOUNT_IDS.includes(c) ? c : 'A';
  })();

  const def = ACCOUNT_DEFAULTS[idFinal] || ACCOUNT_DEFAULTS.A;
  const guardada = cuentas[idFinal] && typeof cuentas[idFinal] === 'object' ? cuentas[idFinal] : null;
  const esDeEntorno = esCuentaDeEntorno(idFinal);

  const envPort = puertoValido(process.env.FB_DEBUG_PORT);
  const envPerfil = String(process.env.FB_DEBUG_PROFILE || '').trim();
  const envProxy = String(process.env.PROXY_SERVER || '').trim();

  // label
  const label = String(guardada?.label || '').trim() || def.label;
  // puerto de depuración de Chrome
  const debugPort = puertoValido(guardada?.debugPort) ?? (esDeEntorno && envPort ? envPort : def.debugPort);
  // perfil de Chrome (sesión de Facebook); convertir el perfil histórico
  // compartido evita que Chrome reenvíe la URL al proceso del proyecto original.
  const perfilGuardado = String(guardada?.profileDir || '').trim();
  const perfilConfigurado = perfilGuardado || (esDeEntorno && envPerfil ? envPerfil : def.profileDir);
  const profileDir = dedicatedProfile(idFinal, perfilConfigurado);
  // proxy por cuenta: es lo que le da una IP distinta a cada cuenta.
  // 'proxy' guardado como cadena vacía es "sin proxy" explícito y GANA al env.
  let proxy;
  if (guardada && typeof guardada.proxy === 'string') proxy = guardada.proxy.trim();
  else if (esDeEntorno) proxy = envProxy;
  else proxy = def.proxy;
  // Perfil de Facebook esperado para esta cuenta (referencia + verificación).
  // Vacío = no se verifica. Se normaliza para comparar manzanas con manzanas.
  const fbProfile = normalizarFbProfile(guardada?.fbProfile || def.fbProfile);

  return { id: idFinal, label, debugPort, profileDir, proxy, fbProfile };
}

/**
 * Carpeta de uploads de esta instancia. Por defecto la histórica
 * (backend/uploads); la cuenta B usa una propia para no mezclar imágenes ni
 * derrames archivos temporales en la de A.
 */
export function getUploadsDir() {
  return process.env.DANIMARVIS_UPLOADS
    ? resolve(process.env.DANIMARVIS_UPLOADS)
    : join(__dirname, '..', '..', 'uploads');
}

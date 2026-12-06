import { Router } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { v4 as uuid } from 'uuid';
import {
  getDB, hashPassword, signToken, verifyPassword, verifyToken,
} from '../db/database.js';

const router = Router();
const SESSION_COOKIE = 'dm_session';
const SESSION_SECONDS = 8 * 60 * 60;
const failedLogins = new Map();
let initialSetupToken = null;

router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

function sessionCookie(token, maxAge = SESSION_SECONDS) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

function tokenFromRequest(req) {
  const cookies = String(req.headers.cookie || '').split(';');
  const entry = cookies.map(value => value.trim()).find(value => value.startsWith(`${SESSION_COOKIE}=`));
  if (!entry) return null;
  try { return decodeURIComponent(entry.slice(SESSION_COOKIE.length + 1)); } catch { return null; }
}

function userFromRequest(req) {
  const payload = verifyToken(tokenFromRequest(req));
  if (!payload || !Number.isFinite(payload.exp) || payload.exp <= Date.now() || typeof payload.sub !== 'string') return null;
  return getDB().prepare('SELECT id, username, name, role FROM users WHERE id = ?').get(payload.sub) || null;
}

function validarPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    return 'La contraseña debe tener entre 12 y 256 caracteres.';
  }
  return null;
}

function setSession(res, user) {
  const token = signToken({
    sub: user.id,
    exp: Date.now() + SESSION_SECONDS * 1000,
  });
  res.setHeader('Set-Cookie', sessionCookie(token));
}

function sameSecret(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function configureInitialSetup() {
  const count = getDB().prepare('SELECT COUNT(*) AS count FROM users').get().count;
  initialSetupToken = count === 0 ? randomBytes(32).toString('base64url') : null;
  return initialSetupToken;
}

export function requireAuth(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  const user = userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Sesión expirada o no autenticada' });
  req.user = user;
  next();
}

router.get('/status', (req, res) => {
  const user = userFromRequest(req);
  const userCount = getDB().prepare('SELECT COUNT(*) AS count FROM users').get().count;
  res.json({
    setupRequired: userCount === 0,
    authenticated: Boolean(user),
    user: user ? { id: user.id, username: user.username, name: user.name, role: user.role } : null,
  });
});

router.post('/setup', (req, res) => {
  const { setupToken, username, name, password } = req.body || {};
  const userCount = getDB().prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount !== 0 || !initialSetupToken) {
    return res.status(409).json({ error: 'La configuración inicial ya fue completada.' });
  }
  if (!sameSecret(setupToken, initialSetupToken)) {
    return res.status(403).json({ error: 'Clave de configuración inválida. Consúltala en la consola del servidor.' });
  }
  const normalizedUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  if (!/^[a-z0-9_-]{3,32}$/.test(normalizedUsername)) {
    return res.status(400).json({ error: 'El usuario debe tener 3–32 caracteres: letras, números, guion o guion bajo.' });
  }
  const passwordError = validarPassword(password);
  if (passwordError) return res.status(400).json({ error: passwordError });
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
    return res.status(400).json({ error: 'Indica un nombre de hasta 100 caracteres.' });
  }

  const user = {
    id: uuid(),
    username: normalizedUsername,
    name: name.trim(),
    role: 'admin',
  };
  try {
    getDB().prepare('INSERT INTO users (id, username, name, password, role) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, user.username, user.name, hashPassword(password), user.role);
  } catch (err) {
    console.error('[Auth] No se pudo crear el administrador inicial:', err.message);
    return res.status(500).json({ error: 'No se pudo crear la cuenta inicial.' });
  }

  initialSetupToken = null;
  setSession(res, user);
  res.status(201).json({ user });
});

router.post('/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = failedLogins.get(key);
  if (attempt?.lockedUntil > now) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos antes de volver a probar.' });
  }

  const user = getDB().prepare('SELECT id, username, name, role, password FROM users WHERE username = ?').get(username);
  const storedPassword = user?.password || '$invalid$';
  let valid = false;
  try { valid = password.length <= 256 && verifyPassword(password, storedPassword); } catch { valid = false; }

  if (!user || !valid) {
    const failures = attempt?.windowStart > now - 15 * 60 * 1000 ? attempt.failures + 1 : 1;
    failedLogins.set(key, {
      failures,
      windowStart: failures === 1 ? now : attempt.windowStart,
      lockedUntil: failures >= 10 ? now + 15 * 60 * 1000 : 0,
    });
    return res.status(failures >= 10 ? 429 : 401).json({
      error: failures >= 10
        ? 'Demasiados intentos. Espera 15 minutos antes de volver a probar.'
        : 'Usuario o contraseña incorrectos.',
    });
  }

  failedLogins.delete(key);
  setSession(res, user);
  res.json({ user: { id: user.id, username: user.username, name: user.name, role: user.role } });
});

router.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', sessionCookie('', 0));
  res.status(204).end();
});

router.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = getDB().prepare('SELECT password FROM users WHERE id = ?').get(req.user.id);
  let currentValid = false;
  try { currentValid = verifyPassword(currentPassword, user?.password || ''); } catch { currentValid = false; }
  if (!currentValid) return res.status(401).json({ error: 'La contraseña actual no es correcta.' });

  const passwordError = validarPassword(newPassword);
  if (passwordError) return res.status(400).json({ error: passwordError });

  getDB().prepare('UPDATE users SET password = ? WHERE id = ?')
    .run(hashPassword(newPassword), req.user.id);
  getDB().prepare('UPDATE settings SET auth_secret = ? WHERE id = 1')
    .run(`${randomBytes(32).toString('hex')}`);
  res.setHeader('Set-Cookie', sessionCookie('', 0));
  res.json({ message: 'Contraseña actualizada. Inicia sesión de nuevo.' });
});

export default router;

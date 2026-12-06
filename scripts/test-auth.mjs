import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-publisher-auth-test-'));
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DANIMARVIS_DB = path.join(tempDir, 'auth.sqlite');

let server;
try {
  const { initDB } = await import(pathToFileURL(path.join(root, 'src', 'db', 'database.js')));
  const { default: authRouter, configureInitialSetup, requireAuth } =
    await import(pathToFileURL(path.join(root, 'src', 'routes', 'auth.js')));
  await initDB();
  const setupToken = configureInitialSetup();
  assert.ok(setupToken, 'una base vacía debe solicitar configuración inicial');

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.use('/api', requireAuth);
  app.get('/api/private', (req, res) => res.json({ username: req.user.username }));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  let response = await fetch(`${base}/api/private`);
  assert.equal(response.status, 401, 'las rutas privadas rechazan solicitudes sin sesión');

  response = await fetch(`${base}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupToken: 'invalid',
      username: 'admin',
      name: 'Administrador',
      password: 'StrongPass123!',
    }),
  });
  assert.equal(response.status, 403, 'la clave inicial debe ser obligatoria');

  response = await fetch(`${base}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupToken,
      username: 'admin',
      name: 'Administrador',
      password: 'StrongPass123!',
    }),
  });
  assert.equal(response.status, 201);
  let cookie = response.headers.get('set-cookie').split(';')[0];

  response = await fetch(`${base}/api/private`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { username: 'admin' });

  response = await fetch(`${base}/api/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      currentPassword: 'StrongPass123!',
      newPassword: 'AnotherStrongPass456!',
    }),
  });
  assert.equal(response.status, 200);

  response = await fetch(`${base}/api/private`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 401, 'cambiar la contraseña invalida las sesiones existentes');

  response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'AnotherStrongPass456!' }),
  });
  assert.equal(response.status, 200);
  cookie = response.headers.get('set-cookie').split(';')[0];

  response = await fetch(`${base}/api/auth/status`, { headers: { Cookie: cookie } });
  assert.deepEqual((await response.json()).authenticated, true);
  console.log('OK auth: configuración de primera cuenta, protección de API, login y rotación de sesión al cambiar clave');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
}

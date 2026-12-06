import '../src/env.js';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { v4 as uuid } from 'uuid';
import { getDB, hashPassword, initDB } from '../src/db/database.js';

const prompt = createInterface({ input: stdin, output: stdout });

try {
  const username = (await prompt.question('Usuario administrador [admin]: ')).trim().toLowerCase() || 'admin';
  const name = (await prompt.question('Nombre [Administrador]: ')).trim() || 'Administrador';
  const password = await prompt.question('Nueva contraseña (mínimo 12 caracteres): ');
  const confirmation = await prompt.question('Repite la contraseña: ');

  if (!/^[a-z0-9_-]{3,32}$/.test(username)) throw new Error('El usuario debe tener 3–32 caracteres: letras, números, guion o guion bajo.');
  if (password.length < 12 || password.length > 256) throw new Error('La contraseña debe tener entre 12 y 256 caracteres.');
  if (password !== confirmation) throw new Error('Las contraseñas no coinciden.');
  if (name.length > 100) throw new Error('El nombre no puede superar 100 caracteres.');

  await initDB();
  const db = getDB();
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    db.prepare("UPDATE users SET name = ?, password = ?, role = 'admin' WHERE id = ?")
      .run(name, hashPassword(password), existing.id);
  } else {
    db.prepare("INSERT INTO users (id, username, name, password, role) VALUES (?, ?, ?, ?, 'admin')")
      .run(uuid(), username, name, hashPassword(password));
  }
  console.log(`Cuenta administradora "${username}" configurada.`);
  console.log('Inicia o reinicia el servidor y accede con esta cuenta.');
} catch (err) {
  console.error('[Auth] No se pudo configurar el administrador:', err.message);
  process.exitCode = 1;
} finally {
  prompt.close();
}

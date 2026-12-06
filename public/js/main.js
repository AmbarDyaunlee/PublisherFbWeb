import { render as renderPublications } from './views/publicationsView.js';
import { render as renderSettings } from './views/settingsView.js';
import { api } from './db/api.js';

const main = document.getElementById('app-main');
const pageTitle = document.getElementById('page-title');
const statusBadge = document.getElementById('status-badge');
const authScreen = document.getElementById('auth-screen');
const appShell = document.getElementById('app-shell');
const loadingScreen = document.getElementById('loading-screen');

const routes = {
  '#/publications': { title: 'Publicaciones', render: renderPublications },
  '#/settings': { title: 'Ajustes', render: renderSettings },
};

let cleanup = null;
let authenticated = false;

async function go() {
  if (!authenticated) return;
  const hash = location.hash || '#/publications';
  const route = routes[hash] || routes['#/publications'];

  if (typeof cleanup === 'function') {
    try { cleanup(); } catch { /* la vista anterior ya no existe */ }
  }
  cleanup = null;

  pageTitle.textContent = route.title;
  document.querySelectorAll('[data-route]').forEach((a) => {
    a.classList.toggle('active', a.getAttribute('href') === hash);
  });

  main.innerHTML = '';
  cleanup = await route.render(main);
}

async function pintarEstado() {
  try {
    const s = await api.getStatus();
    statusBadge.textContent = `${s.label || s.account} · Chrome :${s.debugPort}`;
    statusBadge.title = s.role === 'coordinador' ? 'Proceso local (sin coordinación A/B)' : s.role;
  } catch {
    statusBadge.textContent = 'servidor sin respuesta';
  }
}

function showAuthScreen(setupRequired, message = '') {
  if (typeof cleanup === 'function') {
    try { cleanup(); } catch {}
  }
  cleanup = null;
  authenticated = false;
  appShell.classList.add('hidden');
  loadingScreen.classList.add('hidden');
  authScreen.classList.remove('hidden');
  authScreen.innerHTML = setupRequired
    ? `<section class="auth-card">
        <h1>Configurar administrador</h1>
        <p>Usa la clave de un solo uso que aparece en la consola del servidor para crear la primera cuenta.</p>
        <form class="auth-form" id="auth-form">
          <label>Clave de configuración<input name="setupToken" required autocomplete="off"></label>
          <label>Usuario<input name="username" minlength="3" maxlength="32" pattern="[a-zA-Z0-9_-]+" required autocomplete="username"></label>
          <label>Nombre<input name="name" maxlength="100" required autocomplete="name"></label>
          <label>Contraseña (mínimo 12 caracteres)<input name="password" type="password" minlength="12" maxlength="256" required autocomplete="new-password"></label>
          <label>Confirmar contraseña<input name="confirmPassword" type="password" minlength="12" maxlength="256" required autocomplete="new-password"></label>
          <div class="auth-error" id="auth-error" role="alert"></div>
          <button class="btn btn--primary" type="submit">Crear cuenta</button>
        </form>
      </section>`
    : `<section class="auth-card">
        <h1>Iniciar sesión</h1>
        <p>Ingresa con tu cuenta para acceder al publicador.</p>
        <form class="auth-form" id="auth-form">
          <label>Usuario<input name="username" required autocomplete="username"></label>
          <label>Contraseña<input name="password" type="password" required autocomplete="current-password"></label>
          <div class="auth-error" id="auth-error" role="alert"></div>
          <button class="btn btn--primary" type="submit">Entrar</button>
        </form>
        <p class="auth-note">Si todavía usabas la clave inicial admin/admin123, está deshabilitada. Con el servidor detenido ejecuta <code>npm run configurar-admin</code>.</p>
      </section>`;

  document.getElementById('auth-error').textContent = message;
  document.getElementById('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button[type="submit"]');
    const error = document.getElementById('auth-error');
    error.textContent = '';
    button.disabled = true;
    try {
      if (setupRequired) {
        if (values.password !== values.confirmPassword) throw new Error('Las contraseñas no coinciden.');
        await api.setupAuth({
          setupToken: values.setupToken,
          username: values.username,
          name: values.name,
          password: values.password,
        });
      } else {
        await api.login({ username: values.username, password: values.password });
      }
      await enterApp();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function enterApp() {
  authenticated = true;
  loadingScreen.classList.add('hidden');
  authScreen.classList.add('hidden');
  appShell.classList.remove('hidden');
  if (!location.hash) location.hash = '#/publications';
  else await go();
  await pintarEstado();
}

async function start() {
  try {
    const status = await api.authStatus();
    if (status.authenticated) await enterApp();
    else showAuthScreen(status.setupRequired);
  } catch (err) {
    showAuthScreen(false, `No se pudo validar la sesión: ${err.message}`);
  }
}

window.addEventListener('hashchange', go);
window.addEventListener('auth:expired', () => showAuthScreen(false, 'La sesión expiró. Inicia sesión nuevamente.'));
document.getElementById('btn-logout').addEventListener('click', async () => {
  try {
    await api.logout();
    showAuthScreen(false);
  } catch (err) {
    window.alert(`No se pudo cerrar la sesión: ${err.message}`);
  }
});

start();

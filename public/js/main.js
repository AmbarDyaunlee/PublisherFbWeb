import { render as renderPublications } from './views/publicationsView.js';
import { render as renderSettings } from './views/settingsView.js';
import { api } from './db/api.js';

const main = document.getElementById('app-main');
const pageTitle = document.getElementById('page-title');
const statusBadge = document.getElementById('status-badge');

const routes = {
  '#/publications': { title: 'Publicaciones', render: renderPublications },
  '#/settings': { title: 'Ajustes', render: renderSettings },
};

let cleanup = null;

async function go() {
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

window.addEventListener('hashchange', go);
if (!location.hash) location.hash = '#/publications';
else go();
pintarEstado();

document.getElementById('loading-screen')?.classList.add('hidden');
document.getElementById('app-shell')?.classList.remove('hidden');

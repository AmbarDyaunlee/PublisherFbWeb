import { API_BASE } from '../core/config.js';

async function request(method, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(res.ok ? 'Respuesta inválida del servidor' : `Error del servidor (${res.status})`);
  }
  if (!res.ok) {
    const publicAuthEndpoint = ['/auth/status', '/auth/login', '/auth/setup', '/auth/logout'].includes(path);
    if (res.status === 401 && !publicAuthEndpoint) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new Error(data.error || 'Error en la solicitud');
  }
  return data;
}

export const api = {
  // Productos (lectura, para el buscador del Planificador)
  getProducts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request('GET', `/products${qs ? '?' + qs : ''}`);
  },
  getProduct: (id) => request('GET', `/products/${id}`),

  // Ajustes / estado
  getSettings: () => request('GET', '/settings'),
  updateSettings: (data) => request('PUT', '/settings', data),
  getStatus: () => request('GET', '/status'),
  authStatus: () => request('GET', '/auth/status'),
  login: (data) => request('POST', '/auth/login', data),
  setupAuth: (data) => request('POST', '/auth/setup', data),
  logout: () => request('POST', '/auth/logout', {}),
  changePassword: (data) => request('POST', '/auth/change-password', data),
  getBackups: () => request('GET', '/backups'),
  createBackup: () => request('POST', '/backups', {}),

  // Subida de imágenes
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: formData });
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { throw new Error('Error al subir imagen'); }
    if (!res.ok) throw new Error(data.error || 'Error al subir imagen');
    return data;
  },

  // Publicaciones
  getPublications: () => request('GET', '/publications'),
  getPublication: (id) => request('GET', `/publications/${id}`),
  createPublication: (data) => request('POST', '/publications', data),
  updatePublication: (id, data) => request('PUT', `/publications/${id}`, data),
  deletePublication: (id) => request('DELETE', `/publications/${id}`),
  duplicatePublication: (id) => request('POST', `/publications/${id}/duplicate`),
  planificarPublication: (id, fecha, grupoId = '') =>
    request('POST', `/publications/${id}/planificar`, grupoId ? { fecha, grupo_id: grupoId } : { fecha }),
  getUsoDia: (fecha, exclude = '') =>
    request('GET', `/agenda/uso-dia?fecha=${encodeURIComponent(fecha)}&exclude=${encodeURIComponent(exclude)}`),
  getRotacionGrupos: (fecha, n) =>
    request('GET', `/agenda/rotacion-grupos?fecha=${encodeURIComponent(fecha)}&n=${encodeURIComponent(n)}`),
  discardAgendaDestino: (pubId, destId) => request('PATCH', `/agenda/${pubId}/destinos/${destId}`, {}),
  reorderPublications: (order) => request('PATCH', '/publications/reorder', { order }),

  // Agenda / calendario
  getAgenda: (from, to) => request('GET', `/agenda${from && to ? `?from=${from}&to=${to}` : ''}`),
  getAgendaConflicts: (at, groups, windowH = 2, exclude = '') =>
    request('GET', `/agenda/conflicts?at=${encodeURIComponent(at)}&groups=${encodeURIComponent(groups.join(','))}&window_h=${windowH}&exclude=${exclude}`),
  runAgendaEvent: (id) => request('POST', `/agenda/${id}/run`),
  rescheduleAgendaEvent: (id, data) => request('PATCH', `/agenda/${id}`, data),
  retryAgendaEvent: (id) => request('POST', `/agenda/${id}/retry`),

  previewDuplicateAgendaDay: (desde, hasta, horaInicio, opciones = {}) =>
    request('GET', `/agenda/duplicar-dia?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}` +
      (horaInicio ? `&hora_inicio=${encodeURIComponent(horaInicio)}` : '') +
      (opciones.reordenar ? '&reordenar=1' : '') +
      (opciones.rotar_destinos ? '&rotar_destinos=1' : '') +
      (opciones.distribuir ? '&distribuir=1' : '')),
  duplicateAgendaDay: (desde, hasta, ids, horaInicio, opciones = {}) =>
    request('POST', '/agenda/duplicar-dia', {
      desde, hasta,
      ...(ids ? { ids } : {}),
      ...(horaInicio ? { hora_inicio: horaInicio } : {}),
      ...(opciones.reordenar ? { reordenar: true } : {}),
      ...(opciones.rotar_destinos ? { rotar_destinos: true } : {}),
      ...(opciones.distribuir ? { distribuir: true } : {}),
    }),
  undoDuplicateAgendaDay: (clones) => request('POST', '/agenda/duplicar-dia/deshacer', { clones }),
  addToPubQueue: (data) => request('POST', '/pub-queue', data),

  // Publicador / cuentas
  getGroupPublishStatus: () => request('GET', '/group-publish/status'),
  runGroupPublish: (data) => request('POST', '/group-publish/run', data || {}),
  runGroupPublishOne: (id, data) => request('POST', `/group-publish/run/${id}`, data || {}),
  openAccountLogin: (id, data) => request('POST', `/group-publish/accounts/${id}/open`, data || {}),
  getAccountProfile: (id) => request('GET', `/group-publish/accounts/${id}/profile`),

  // Grupos
  getGroups: () => request('GET', '/groups'),
  createGroup: (data) => request('POST', '/groups', data),
  updateGroup: (id, data) => request('PUT', `/groups/${id}`, data),
  deleteGroup: (id) => request('DELETE', `/groups/${id}`),
};

// Helpers de UI compartidos: toast, modal y diálogo de confirmación.
// Es una versión mínima del core/app.js original, sin router ni auth.
const toastEl = document.getElementById('toast');
const overlay = document.getElementById('modal-overlay');
const modalContent = document.getElementById('modal-content');
const modalConfirm = document.getElementById('modal-confirm');
const modalConfirmBox = document.getElementById('modal-confirm-box');

let toastTimer = null;
let modalCloseGuard = null;
let activeConfirmDismiss = null;

export function showToast(msg, type = '') {
  toastEl.textContent = msg;
  toastEl.className = `toast${type ? ` toast--${type}` : ''}`;
  toastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 4000);
}

function hideConfirmDialog() {
  modalConfirm.classList.add('hidden');
  modalConfirmBox.innerHTML = '';
  activeConfirmDismiss = null;
}

export function setModalCloseGuard(guard) {
  modalCloseGuard = guard;
}

export function openModal(html, className) {
  modalCloseGuard = null;
  hideConfirmDialog();
  modalContent.style.maxWidth = '';
  modalContent.style.maxHeight = '';
  modalContent.className = className || 'modal-content';
  modalContent.innerHTML = html;
  overlay.classList.remove('hidden');
}

export async function closeModal(force = false) {
  if (!force && modalCloseGuard) {
    const allow = await modalCloseGuard();
    if (!allow) return;
  }
  modalCloseGuard = null;
  hideConfirmDialog();
  overlay.classList.add('hidden');
  modalContent.innerHTML = '';
}

// Los botones de los modales se generan como HTML con `onclick="closeModal()"`;
// al vivir en un módulo ES, la función NO queda en el scope global y el click
// fallaba con ReferenceError (no cerraba ni pasaba a "Ver detalle").
window.closeModal = closeModal;

export function confirmDialog(message, { title = 'Confirmar', confirmText = 'Eliminar', danger = true } = {}) {
  return new Promise((resolve) => {
    const stacked = !overlay.classList.contains('hidden') && modalContent.innerHTML.trim() !== '';
    const html = `
      <div class="modal-header">
        <h2>${title}</h2>
        <button class="modal-close" id="confirm-dialog-close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <p style="font-size:.9rem;color:var(--text-secondary);margin-bottom:4px">${message}</p>
      <div class="form-actions">
        <button type="button" class="btn btn--secondary" id="confirm-dialog-cancel">Cancelar</button>
        <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" id="confirm-dialog-accept">${confirmText}</button>
      </div>
    `;

    const host = stacked ? modalConfirmBox : modalContent;
    host.innerHTML = html;
    overlay.classList.remove('hidden');
    if (stacked) modalConfirm.classList.remove('hidden');

    const finish = (result) => {
      hideConfirmDialog();
      if (!stacked) {
        overlay.classList.add('hidden');
        modalContent.innerHTML = '';
      }
      resolve(result);
    };

    activeConfirmDismiss = () => finish(false);
    document.getElementById('confirm-dialog-close').addEventListener('click', () => finish(false));
    document.getElementById('confirm-dialog-cancel').addEventListener('click', () => finish(false));
    document.getElementById('confirm-dialog-accept').addEventListener('click', () => finish(true));
  });
}

modalConfirm.addEventListener('click', (e) => {
  if (activeConfirmDismiss && e.target === modalConfirm) activeConfirmDismiss();
});

overlay.addEventListener('click', (e) => {
  if (activeConfirmDismiss) return;
  if (e.target === overlay) closeModal();
});

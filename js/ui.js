export function showToast(message, type = 'success') {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  const bgColor = type === 'success' ? 'bg-emerald-600' : type === 'error' ? 'bg-rose-600' : 'bg-slate-800';
  const icon = type === 'success' ? 'fa-check-circle' : type === 'error' ? 'fa-exclamation-triangle' : 'fa-info-circle';
  toast.className = `${bgColor} text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 transition-all duration-300 transform translate-x-full`;
  const i = document.createElement('i');
  i.className = `fas ${icon}`;
  const span = document.createElement('span');
  span.className = 'font-medium text-sm';
  span.textContent = message;
  toast.append(i, span);
  container.appendChild(toast);
  setTimeout(() => toast.classList.remove('translate-x-full'), 10);
  setTimeout(() => {
    toast.classList.add('opacity-0');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

const openStack = [];

function removeFromStack(id) {
  const idx = openStack.map((o) => o.id).lastIndexOf(id);
  if (idx >= 0) openStack.splice(idx, 1);
}

export function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.tagName === 'DIALOG') {
    if (el.open) return;
    openStack.push({ id });
    el.showModal();
    el.returnValue = '';
    return;
  }
  if (!el.classList.contains('hidden')) return;
  el.classList.remove('hidden');
  openStack.push({ id, invoker: document.activeElement });
  const first = el.querySelector('input, select, textarea, button:not([id^="btn-close"])');
  (first || el).focus?.();
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.tagName === 'DIALOG') {
    if (el.open) el.close();
    return;
  }
  el.classList.add('hidden');
  const idx = openStack.map((o) => o.id).lastIndexOf(id);
  if (idx >= 0) {
    const [{ invoker }] = openStack.splice(idx, 1);
    if (invoker && typeof invoker.focus === 'function') invoker.focus();
  }
}

// Native <dialog> handles Esc, focus containment and focus return itself.
// We only keep our stack tracking in sync when a dialog closes by any path
// (button, Esc, or programmatic close).
export function initEscapeToCloseModals() {
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', () => removeFromStack(dialog.id));
  });
}

export function setSaveStatus(text) {
  const el = document.getElementById('saveStatus');
  if (el) el.textContent = text;
}

export async function withBusyButton(btn, loadingText, fn) {
  if (!btn) return fn();
  const original = btn.innerHTML;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${loadingText}`;
  btn.disabled = true;
  btn.classList.add('opacity-75', 'cursor-not-allowed');
  try {
    return await fn();
  } finally {
    btn.innerHTML = original;
    btn.disabled = false;
    btn.classList.remove('opacity-75', 'cursor-not-allowed');
  }
}

import { createLocalStorageAdapter, createProjectsAdapter } from './storage.js';
import { showToast, setSaveStatus } from './ui.js';

export const adapter = createLocalStorageAdapter();

// Projects live in IndexedDB (localStorage fallback inside the adapter);
// small synchronous settings stay on the localStorage adapter above.
const projectsAdapter = createProjectsAdapter({
  onError: (err) => {
    console.error(err);
    showToast('تعذّر الحفظ في قاعدة البيانات المحلية. جرّب تصدير نسخة JSON احتياطية.', 'error');
  },
});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { void projectsAdapter.flush().catch(() => {}); });
}

export const TEXT_FIELDS = ['businessIdea', 'businessUrl', 'targetCountry', 'dialect', 'products', 'audience', 'painpoints', 'adviceImportant', 'adviceMedium', 'adviceOptional'];

// Single mutable session state shared by app.js and the feature modules.
// Modules read/write through this object (never a copied snapshot) so
// loadProject reassignments stay visible everywhere.
export const store = {
  adapter,
  projects: projectsAdapter,
  allProjects: [],
  appData: null,
  aiConfig: adapter.loadAiConfig(),
};

const $ = (id) => document.getElementById(id);

// --- Persistence -----------------------------------------------------------
export function persistCurrent(showErrorToast = false) {
  if (!store.appData) return false;
  store.appData.updatedAt = new Date().toISOString();
  const idx = store.allProjects.findIndex((p) => p.id === store.appData.id);
  // Never resurrect a project that is no longer in the list (e.g. just deleted):
  // every legitimate new project is pushed to allProjects before it is loaded.
  if (idx === -1) return false;
  store.allProjects[idx] = JSON.parse(JSON.stringify(store.appData));
  const ok = store.projects.saveProjects(store.allProjects);
  if (!ok && showErrorToast) showToast('تعذّر الحفظ: مساحة التخزين المحلية ممتلئة أو غير متاحة', 'error');
  return ok;
}

let autosaveTimer = null;
export function scheduleAutosave() {
  setSaveStatus('جاري الحفظ...');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    syncTextFieldsFromUI();
    if (persistCurrent(true)) {
      const t = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      setSaveStatus(`تم الحفظ تلقائيًا ${t}`);
    } else {
      setSaveStatus('تعذّر الحفظ التلقائي');
    }
  }, 500);
}

export function syncTextFieldsFromUI() {
  if (!store.appData) return;
  TEXT_FIELDS.forEach((f) => { if ($(f)) store.appData[f] = $(f).value; });
}

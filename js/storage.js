import { normalizeProject } from './state.js';

export const PROJECTS_KEY = 'seo_projects_v2';
export const LAST_PROJECT_KEY = 'seo_last_project_id';
export const AI_CONFIG_KEY = 'seo_ai_config';

export const DEFAULT_AI_CONFIG = {
  provider: 'gemini',
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  modelName: 'gemini-3.5-flash-lite',
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function createLocalStorageAdapter() {
  return {
    loadProjects() {
      const list = readJson(PROJECTS_KEY, []);
      if (!Array.isArray(list)) return [];
      return list.map(normalizeProject);
    },
    saveProjects(list) {
      return writeJson(PROJECTS_KEY, list);
    },
    loadLastProjectId() {
      try { return localStorage.getItem(LAST_PROJECT_KEY) || ''; } catch { return ''; }
    },
    saveLastProjectId(id) {
      try { localStorage.setItem(LAST_PROJECT_KEY, id); return true; } catch { return false; }
    },
    loadAiConfig() {
      const cfg = readJson(AI_CONFIG_KEY, null);
      if (!cfg || typeof cfg !== 'object') return { ...DEFAULT_AI_CONFIG };
      const merged = { ...DEFAULT_AI_CONFIG, ...cfg };
      // gemini-1.5-flash now returns HTTP 404 for this API key tier; migrate
      // saved configs that still reference it to the verified free-tier model.
      if (merged.provider === 'gemini' && merged.modelName === 'gemini-1.5-flash') {
        merged.modelName = DEFAULT_AI_CONFIG.modelName;
      }
      return merged;
    },
    saveAiConfig(cfg) {
      return writeJson(AI_CONFIG_KEY, cfg);
    },
  };
}

// --- Projects adapter: IndexedDB primary, localStorage fallback -----------------
export const IDB_DB_NAME = 'seo-app-db';
export const IDB_VERSION = 1;
export const IDB_STORE = 'kv';
const IDB_PROJECTS_KEY = 'projects';
const IDB_OPEN_TIMEOUT_MS = 5000;

function parseProjectsRaw(raw) {
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeProject) : [];
  } catch {
    return [];
  }
}

export function resolveMigration(idbRaw, lsRaw) {
  if (idbRaw != null) return { action: 'use-idb', projects: parseProjectsRaw(idbRaw) ?? [] };
  if (lsRaw != null) return { action: 'migrate', projects: parseProjectsRaw(lsRaw) ?? [] };
  return { action: 'empty', projects: [] };
}

function createLocalStorageProjectsAdapter() {
  const ls = createLocalStorageAdapter();
  return {
    ready: Promise.resolve(),
    loadProjects: () => ls.loadProjects(),
    saveProjects: (list) => ls.saveProjects(list),
    flush: () => Promise.resolve(),
  };
}

function idbOpen() {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) { done = true; reject(new Error('IndexedDB open timeout')); }
    }, IDB_OPEN_TIMEOUT_MS);
    const settle = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(value);
    };
    let req;
    try {
      req = indexedDB.open(IDB_DB_NAME, IDB_VERSION);
    } catch (e) {
      settle(reject, e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => settle(resolve, req.result);
    req.onerror = () => settle(reject, req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => settle(reject, new Error('IndexedDB open blocked'));
  });
}

function idbGet(db, key) {
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error || new Error('IndexedDB read failed'));
  });
}

function idbPut(db, key, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
  });
}

export function createIndexedDBProjectsAdapter({ onError } = {}) {
  let cache = [];
  let db = null;
  let writeChain = Promise.resolve();

  const reportError = (err) => {
    try { onError?.(err); } catch { /* error reporting must never break storage */ }
  };

  async function init() {
    let lsRaw = null;
    try { lsRaw = localStorage.getItem(PROJECTS_KEY); } catch { lsRaw = null; }
    try {
      db = await idbOpen();
      const idbRaw = await idbGet(db, IDB_PROJECTS_KEY);
      const res = resolveMigration(idbRaw, lsRaw);
      cache = res.projects;
      if (res.action === 'migrate') {
        await idbPut(db, IDB_PROJECTS_KEY, JSON.stringify(cache));
        const verify = await idbGet(db, IDB_PROJECTS_KEY);
        if (verify != null) {
          try { localStorage.removeItem(PROJECTS_KEY); } catch { /* IDB copy is authoritative now */ }
        }
      }
    } catch {
      // Any IndexedDB failure (unsupported, private mode, blocked) falls back
      // to the previous localStorage behavior so the app never stops for storage.
      db = null;
      cache = resolveMigration(null, lsRaw).projects;
    }
  }

  function scheduleWrite(snapshot) {
    if (db) {
      writeChain = writeChain
        .catch(() => {})
        .then(() => idbPut(db, IDB_PROJECTS_KEY, snapshot))
        .catch((err) => reportError(err));
    } else {
      try {
        localStorage.setItem(PROJECTS_KEY, snapshot);
      } catch (err) {
        reportError(err);
      }
    }
  }

  const adapter = {
    ready: null,
    loadProjects() {
      return JSON.parse(JSON.stringify(cache));
    },
    saveProjects(list) {
      try {
        cache = JSON.parse(JSON.stringify(list ?? []));
      } catch {
        return false;
      }
      scheduleWrite(JSON.stringify(cache));
      return true;
    },
    flush() {
      return writeChain;
    },
  };
  adapter.ready = init();
  return adapter;
}

export function createProjectsAdapter(options = {}) {
  if (typeof indexedDB === 'undefined') return createLocalStorageProjectsAdapter();
  return createIndexedDBProjectsAdapter(options);
}

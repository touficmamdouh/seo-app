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

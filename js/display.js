import { openModal, closeModal } from './ui.js';

export const DISPLAY_SETTINGS_KEY = 'seo_display_settings';
export const THEMES = ['auto', 'light', 'dark'];
export const FONT_SCALES = [1, 1.125, 1.25];

export const DEFAULT_DISPLAY_SETTINGS = {
  theme: 'auto',
  fontScale: 1,
  highContrast: false,
  reduceMotion: false,
};

export function normalizeDisplaySettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    theme: THEMES.includes(src.theme) ? src.theme : DEFAULT_DISPLAY_SETTINGS.theme,
    fontScale: FONT_SCALES.includes(src.fontScale) ? src.fontScale : DEFAULT_DISPLAY_SETTINGS.fontScale,
    highContrast: src.highContrast === true,
    reduceMotion: src.reduceMotion === true,
  };
}

export function resolveTheme(theme, prefersDark) {
  if (theme === 'dark' || theme === 'light') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function loadDisplaySettings() {
  try {
    const raw = localStorage.getItem(DISPLAY_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_DISPLAY_SETTINGS };
    return normalizeDisplaySettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_DISPLAY_SETTINGS };
  }
}

export function saveDisplaySettings(settings) {
  const normalized = normalizeDisplaySettings(settings);
  try {
    localStorage.setItem(DISPLAY_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Storage unavailable (private mode / blocked): settings still apply for the session.
  }
  return normalized;
}

export function applyDisplaySettings(settings, prefersDark) {
  const normalized = normalizeDisplaySettings(settings);
  if (typeof document === 'undefined') return normalized;
  const root = document.documentElement;
  const resolved = resolveTheme(normalized.theme, prefersDark);
  root.classList.toggle('dark', resolved === 'dark');
  root.classList.toggle('high-contrast', normalized.highContrast);
  root.classList.toggle('reduce-motion', normalized.reduceMotion);
  root.style.fontSize = `${normalized.fontScale * 100}%`;
  root.style.colorScheme = resolved;
  return normalized;
}

const SEG_ACTIVE = 'px-4 py-2 rounded-lg font-bold text-sm transition bg-blue-600 text-white border border-blue-600 shadow-sm';
const SEG_INACTIVE = 'px-4 py-2 rounded-lg font-bold text-sm transition bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600';

export function syncDisplayPanel(settings) {
  const s = normalizeDisplaySettings(settings);
  if (typeof document === 'undefined') return s;
  document.querySelectorAll('[data-theme-option]').forEach((btn) => {
    const active = btn.dataset.themeOption === s.theme;
    btn.setAttribute('aria-pressed', String(active));
    btn.className = active ? SEG_ACTIVE : SEG_INACTIVE;
  });
  document.querySelectorAll('[data-font-option]').forEach((btn) => {
    const active = Number(btn.dataset.fontOption) === s.fontScale;
    btn.setAttribute('aria-pressed', String(active));
    btn.className = active ? SEG_ACTIVE : SEG_INACTIVE;
  });
  [['toggle-contrast', s.highContrast], ['toggle-motion', s.reduceMotion]].forEach(([id, value]) => {
    const sw = document.getElementById(id);
    if (!sw) return;
    sw.setAttribute('aria-checked', String(value));
    const state = sw.querySelector('.switch-state');
    if (state) state.textContent = value ? 'مفعّل' : 'معطّل';
  });
  return s;
}

function prefersDarkNow() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function bindDisplayPanel() {
  if (typeof document === 'undefined') return;
  const update = (patch) => {
    const next = saveDisplaySettings({ ...loadDisplaySettings(), ...patch });
    applyDisplaySettings(next, prefersDarkNow());
    syncDisplayPanel(next);
  };

  document.getElementById('btn-open-display')?.addEventListener('click', () => {
    syncDisplayPanel(loadDisplaySettings());
    openModal('displaySettingsModal');
  });
  document.getElementById('btn-close-display')?.addEventListener('click', () => closeModal('displaySettingsModal'));
  document.querySelectorAll('[data-theme-option]').forEach((btn) => {
    btn.addEventListener('click', () => update({ theme: btn.dataset.themeOption }));
  });
  document.querySelectorAll('[data-font-option]').forEach((btn) => {
    btn.addEventListener('click', () => update({ fontScale: Number(btn.dataset.fontOption) }));
  });
  document.getElementById('toggle-contrast')?.addEventListener('click', () => {
    update({ highContrast: !loadDisplaySettings().highContrast });
  });
  document.getElementById('toggle-motion')?.addEventListener('click', () => {
    update({ reduceMotion: !loadDisplaySettings().reduceMotion });
  });
}

export function initDisplaySettings() {
  const settings = loadDisplaySettings();
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  applyDisplaySettings(settings, mq?.matches ?? false);
  if (mq && typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', (e) => {
      const current = loadDisplaySettings();
      if (current.theme === 'auto') applyDisplaySettings(current, e.matches);
    });
  }
  return settings;
}

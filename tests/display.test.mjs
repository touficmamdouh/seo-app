import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const {
  DEFAULT_DISPLAY_SETTINGS, normalizeDisplaySettings, resolveTheme,
  loadDisplaySettings, saveDisplaySettings,
} = await import('../js/display.js');

test('normalizeDisplaySettings returns defaults for empty or corrupt input', () => {
  assert.deepEqual(normalizeDisplaySettings(null), DEFAULT_DISPLAY_SETTINGS);
  assert.deepEqual(normalizeDisplaySettings('garbage'), DEFAULT_DISPLAY_SETTINGS);
  assert.deepEqual(normalizeDisplaySettings({ theme: 'neon', fontScale: 9, highContrast: 'yes' }), DEFAULT_DISPLAY_SETTINGS);
});

test('normalizeDisplaySettings keeps valid values and resets invalid fields individually', () => {
  assert.deepEqual(
    normalizeDisplaySettings({ theme: 'dark', fontScale: 1.125, highContrast: true, reduceMotion: true }),
    { theme: 'dark', fontScale: 1.125, highContrast: true, reduceMotion: true }
  );
  assert.deepEqual(
    normalizeDisplaySettings({ theme: 'light', fontScale: 4, highContrast: true }),
    { theme: 'light', fontScale: 1, highContrast: true, reduceMotion: false }
  );
});

test('resolveTheme honors explicit choices and falls back to system for auto', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
  assert.equal(resolveTheme('bogus', true), 'dark');
});

test('save then load round-trips through localStorage', () => {
  saveDisplaySettings({ theme: 'dark', fontScale: 1.25, highContrast: true, reduceMotion: false });
  assert.deepEqual(loadDisplaySettings(), { theme: 'dark', fontScale: 1.25, highContrast: true, reduceMotion: false });
});

test('corrupt stored JSON loads defaults instead of throwing', () => {
  store.set('seo_display_settings', '{broken');
  assert.deepEqual(loadDisplaySettings(), DEFAULT_DISPLAY_SETTINGS);
});

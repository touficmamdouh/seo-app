import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};

const { createLocalStorageAdapter, DEFAULT_AI_CONFIG } = await import('../js/storage.js');

test('default Gemini model is a currently available free-tier model', () => {
  assert.equal(DEFAULT_AI_CONFIG.provider, 'gemini');
  assert.equal(DEFAULT_AI_CONFIG.modelName, 'gemini-3.5-flash-lite');
});

test('a saved gemini-1.5-flash config migrates to the current default model', () => {
  store.set('seo_ai_config', JSON.stringify({ provider: 'gemini', apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'gemini-1.5-flash' }));
  const cfg = createLocalStorageAdapter().loadAiConfig();
  assert.equal(cfg.modelName, 'gemini-3.5-flash-lite');
  assert.equal(cfg.apiKey, 'k');
});

test('a custom saved Gemini model is preserved', () => {
  store.set('seo_ai_config', JSON.stringify({ provider: 'gemini', apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'gemini-3.6-flash' }));
  const cfg = createLocalStorageAdapter().loadAiConfig();
  assert.equal(cfg.modelName, 'gemini-3.6-flash');
});

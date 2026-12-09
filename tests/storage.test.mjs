import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};

const { createLocalStorageAdapter, DEFAULT_AI_CONFIG, resolveMigration, createProjectsAdapter } = await import('../js/storage.js');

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

test('resolveMigration prefers IndexedDB data when both stores exist', () => {
  const idb = JSON.stringify([{ id: 'a', projectName: 'من IndexedDB' }]);
  const ls = JSON.stringify([{ id: 'b', projectName: 'من localStorage' }]);
  const res = resolveMigration(idb, ls);
  assert.equal(res.action, 'use-idb');
  assert.deepEqual(res.projects.map((p) => p.id), ['a']);
});

test('resolveMigration migrates localStorage data when IndexedDB is empty', () => {
  const ls = JSON.stringify([{ id: 'b', projectName: 'قديم' }]);
  const res = resolveMigration(null, ls);
  assert.equal(res.action, 'migrate');
  assert.equal(res.projects[0].projectName, 'قديم');
  assert.equal(resolveMigration(null, null).action, 'empty');
  assert.deepEqual(resolveMigration(null, null).projects, []);
});

test('resolveMigration treats corrupt authoritative data as empty without throwing', () => {
  assert.deepEqual(resolveMigration('{broken', '[{"id":"x"}]').projects, []);
  assert.equal(resolveMigration('{broken', null).action, 'use-idb');
  assert.deepEqual(resolveMigration(null, '{broken').projects, []);
});

test('createProjectsAdapter falls back to localStorage when IndexedDB is unavailable', async () => {
  store.set('seo_projects_v2', JSON.stringify([{ id: 'p9', projectName: 'احتياط' }]));
  const adapter = createProjectsAdapter();
  await adapter.ready;
  assert.deepEqual(adapter.loadProjects().map((p) => p.id), ['p9']);
  assert.equal(adapter.saveProjects([{ id: 'p10', projectName: 'محفوظ' }]), true);
  await adapter.flush();
  assert.deepEqual(JSON.parse(store.get('seo_projects_v2')).map((p) => p.id), ['p10']);
});

test('a custom saved Gemini model is preserved', () => {
  store.set('seo_ai_config', JSON.stringify({ provider: 'gemini', apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'gemini-3.6-flash' }));
  const cfg = createLocalStorageAdapter().loadAiConfig();
  assert.equal(cfg.modelName, 'gemini-3.6-flash');
});

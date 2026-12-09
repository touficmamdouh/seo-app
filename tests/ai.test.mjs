import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testConnection, fetchOpenAICompatible, fetchGemini } from '../js/ai.js';

test('testConnection without api key fails locally without any network call', async () => {
  let called = false;
  const fakeFetch = async () => { called = true; throw new Error('should not be called'); };
  const res = await testConnection({ provider: 'gemini', apiKey: '', modelName: 'gemini-1.5-flash' }, fakeFetch);
  assert.equal(res.ok, false);
  assert.match(res.message, /API/);
  assert.equal(called, false);
});

test('fetchOpenAICompatible strips markdown fences from the model reply', async () => {
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content: '```json\n{"a":1}\n```' } }] }),
  });
  const out = await fetchOpenAICompatible('p', 's', { type: 'OBJECT' }, { apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'm' }, fakeFetch);
  assert.deepEqual(out, { a: 1 });
});

const hangingFetch = (url, init) => new Promise((_, reject) => {
  init.signal.addEventListener('abort', () => {
    const e = new Error('The operation was aborted');
    e.name = 'AbortError';
    reject(e);
  });
});

test('fetchOpenAICompatible aborts a hanging provider after the timeout', async () => {
  await assert.rejects(
    fetchOpenAICompatible('p', 's', {}, { apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'm' }, hangingFetch, 30),
    (err) => err.code === 'TIMEOUT'
  );
});

test('fetchGemini aborts a hanging provider after the timeout', async () => {
  await assert.rejects(
    fetchGemini('p', 's', {}, { apiKey: 'k', modelName: 'm' }, hangingFetch, 30),
    (err) => err.code === 'TIMEOUT'
  );
});

test('testConnection reports a timeout instead of hanging', async () => {
  const res = await testConnection({ provider: 'openai', apiKey: 'k', baseUrl: 'https://api.openai.com/v1', modelName: 'm' }, hangingFetch, 30);
  assert.equal(res.ok, false);
  assert.match(res.message, /مهلة/);
});

test('fetchGemini surfaces HTTP status on API error', async () => {
  const fakeFetch = async () => ({ ok: false, status: 403, text: async () => 'forbidden' });
  await assert.rejects(
    fetchGemini('p', 's', {}, { apiKey: 'k', modelName: 'gemini-1.5-flash' }, fakeFetch),
    (err) => err.status === 403 && /403/.test(err.message)
  );
});

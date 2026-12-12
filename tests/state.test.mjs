import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyProject, normalizeProject, normalizeKeyword, mergeDefinedStrings, INTENTS, INTENT_LABELS } from '../js/state.js';

test('normalizeKeyword parses GSC numeric strings and defaults missing metrics', () => {
  const kw = normalizeKeyword({ keyword: 'x', gscClicks: '1,234', gscImpressions: '50', gscCtr: '3.45%', gscPosition: '4.2', gscUpdatedAt: '2026-12-10' });
  assert.equal(kw.gscClicks, 1234);
  assert.equal(kw.gscImpressions, 50);
  assert.equal(kw.gscCtr, 3.45);
  assert.equal(kw.gscPosition, 4.2);
  assert.equal(kw.gscUpdatedAt, '2026-12-10');
  const bare = normalizeKeyword({ keyword: 'y' });
  assert.deepEqual(
    { c: bare.gscClicks, i: bare.gscImpressions, ctr: bare.gscCtr, p: bare.gscPosition, u: bare.gscUpdatedAt },
    { c: 0, i: 0, ctr: 0, p: 0, u: '' }
  );
});

test('normalizeProject fills defaults for an old project missing new fields', () => {
  const old = {
    id: 'p1', projectName: 'قهوة', businessIdea: 'متجر قهوة',
    products: 'بن مختص', keywords: [{ topic: 'بن', keyword: 'شراء بن', intent: 'Transactional', type: 'Service Page', url: '/buy' }],
  };
  const p = normalizeProject(old);
  assert.equal(p.id, 'p1');
  assert.equal(p.projectName, 'قهوة');
  assert.equal(p.businessIdea, 'متجر قهوة');
  assert.equal(p.businessUrl, '');
  assert.equal(p.audience, '');
  assert.equal(p.lastKwAnalysis, null);
  assert.equal(p.keywords.length, 1);
  assert.deepEqual(
    { status: p.keywords[0].status, priority: p.keywords[0].priority, volume: p.keywords[0].volume, difficulty: p.keywords[0].difficulty, notes: p.keywords[0].notes },
    { status: 'idea', priority: 'medium', volume: '', difficulty: '', notes: '' }
  );
  assert.equal(p.keywords[0].keyword, 'شراء بن');
});

test('normalizeKeyword keeps valid values and resets invalid enum values', () => {
  const kw = normalizeKeyword({ keyword: 'x', intent: 'BuyerIntent', status: 'bogus', priority: 'urgent' });
  assert.equal(kw.intent, 'Informational');
  assert.equal(kw.status, 'idea');
  assert.equal(kw.priority, 'medium');

  const ok = normalizeKeyword({ keyword: 'y', intent: 'Commercial', status: 'writing', priority: 'high', volume: '1K', difficulty: 'سهل', notes: 'ملاحظة' });
  assert.equal(ok.intent, 'Commercial');
  assert.equal(ok.status, 'writing');
  assert.equal(ok.priority, 'high');
  assert.equal(ok.volume, '1K');
});

test('normalizeKeyword canonicalizes enum case instead of resetting valid values', () => {
  const kw = normalizeKeyword({ keyword: 'x', intent: 'commercial', status: 'Published', priority: 'HIGH' });
  assert.equal(kw.intent, 'Commercial');
  assert.equal(kw.status, 'published');
  assert.equal(kw.priority, 'high');
});

test('mergeDefinedStrings keeps existing values for fields absent from the patch', () => {
  const current = { products: 'old products', audience: 'old audience', painpoints: 'old pain' };
  const merged = mergeDefinedStrings(current, { products: 'new products' }, ['products', 'audience', 'painpoints']);
  assert.deepEqual(merged, { products: 'new products', audience: 'old audience', painpoints: 'old pain' });
});

test('INTENT_LABELS covers exactly the INTENTS values', () => {
  assert.deepEqual(Object.keys(INTENT_LABELS), [...INTENTS]);
  assert.deepEqual(INTENT_LABELS, { Informational: 'معلوماتي', Commercial: 'تجاري', Transactional: 'شرائي' });
});

test('normalizeProject carries target country and dialect with empty defaults', () => {
  const bare = normalizeProject({ id: 'x', projectName: 'p' });
  assert.equal(bare.targetCountry, '');
  assert.equal(bare.dialect, '');
  const withMarket = normalizeProject({ id: 'x', projectName: 'p', targetCountry: 'السعودية', dialect: 'خليجية' });
  assert.equal(withMarket.targetCountry, 'السعودية');
  assert.equal(withMarket.dialect, 'خليجية');
});

test('createEmptyProject returns a usable project with one default keyword row', () => {
  const p = createEmptyProject('مشروعي');
  assert.equal(typeof p.id, 'string');
  assert.ok(p.id.length > 0);
  assert.equal(p.projectName, 'مشروعي');
  assert.equal(p.keywords.length, 1);
  assert.equal(p.keywords[0].url, '/');
  assert.equal(p.keywords[0].status, 'idea');
});

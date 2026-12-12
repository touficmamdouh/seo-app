import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normText, keywordIdentity, isDuplicate, filterKeywords, summarizeKeywords, findCannibalizationWarnings } from '../js/keywords.js';

test('duplicate when normalized keyword and url match despite spacing/case/trailing slash', () => {
  const existing = [{ keyword: 'شراء بن مختص', url: '/Buy-Coffee/' }];
  assert.equal(isDuplicate(existing, { keyword: '  شراء   بن مختص ', url: '/buy-coffee' }), true);
});

test('same keyword on a different url is not a duplicate', () => {
  const existing = [{ keyword: 'قهوة مختصة', url: '/coffee-guide' }];
  assert.equal(isDuplicate(existing, { keyword: 'قهوة مختصة', url: '/best-coffee' }), false);
});

test('ignoreIndex excludes the row being edited', () => {
  const existing = [{ keyword: 'a', url: '/a' }, { keyword: 'b', url: '/b' }];
  assert.equal(isDuplicate(existing, { keyword: 'A', url: '/A/' }, 0), false);
  assert.equal(isDuplicate(existing, { keyword: 'b', url: '/b' }, 0), true);
});

test('keywordIdentity is stable for equivalent inputs', () => {
  assert.equal(
    keywordIdentity({ keyword: '  Hello   World ', url: '/Page/' }),
    keywordIdentity({ keyword: 'hello world', url: '/page' })
  );
});

test('summarizeKeywords counts non-empty keywords, unique topics and distributions', () => {
  const list = [
    { topic: 'بن', keyword: 'شراء بن', intent: 'Transactional', status: 'published', priority: 'high' },
    { topic: ' بن ', keyword: 'أنواع البن', intent: 'Informational', status: 'idea', priority: 'medium' },
    { topic: 'أدوات', keyword: 'أفضل مطحنة', intent: 'Commercial', status: 'planned', priority: 'high' },
    { topic: '', keyword: '', intent: 'Informational', status: 'idea', priority: 'medium' },
  ];
  const s = summarizeKeywords(list);
  assert.equal(s.total, 3);
  assert.equal(s.topics, 2);
  assert.deepEqual(s.byIntent, { Informational: 1, Commercial: 1, Transactional: 1 });
  assert.equal(s.byStatus.published, 1);
  assert.equal(s.byPriority.high, 2);
  assert.equal(s.publishedPct, 33);
});

test('findCannibalizationWarnings flags two keywords targeting the same URL', () => {
  const list = [
    { keyword: 'شراء بن مختص', url: '/buy/', intent: 'Transactional' },
    { keyword: 'أفضل بن للقهوة', url: '/buy', intent: 'Commercial' },
    { keyword: 'دليل البن', url: '/guide', intent: 'Informational' },
  ];
  const w = findCannibalizationWarnings(list);
  assert.equal(w.length, 1);
  assert.equal(w[0].type, 'same-url');
  assert.deepEqual(w[0].keywords.sort(), ['أفضل بن للقهوة', 'شراء بن مختص']);
});

test('findCannibalizationWarnings flags near-duplicate keywords with the same intent', () => {
  const list = [
    { keyword: 'شراء بن مختص', url: '/a', intent: 'Transactional' },
    { keyword: 'شراء بن مختص فاخر', url: '/b', intent: 'Transactional' },
    { keyword: 'شراء بن مختص بالرياض', url: '/c', intent: 'Informational' },
    { keyword: 'دليل تحميص القهوة', url: '/d', intent: 'Transactional' },
  ];
  const w = findCannibalizationWarnings(list);
  assert.equal(w.length, 1);
  assert.equal(w[0].type, 'similar');
  assert.equal(w[0].intent, 'Transactional');
});

test('filterKeywords combines query, intent and status by inspecting topic/keyword/url/notes', () => {
  const list = [
    { topic: 'بن', keyword: 'شراء بن مختص', url: '/buy', notes: 'أولوية الرياض', intent: 'Transactional', status: 'planned' },
    { topic: 'بن', keyword: 'ما هو البن المختص', url: '/guide', notes: '', intent: 'Informational', status: 'idea' },
    { topic: 'أدوات', keyword: 'أفضل مطحنة', url: '/grinder', notes: 'الرياض', intent: 'Commercial', status: 'planned' },
  ];
  assert.equal(filterKeywords(list, { query: 'الرياض' }).length, 2);
  assert.equal(filterKeywords(list, { intent: 'Commercial' })[0].keyword, 'أفضل مطحنة');
  assert.deepEqual(filterKeywords(list, { status: 'planned', query: 'بن' }).map((k) => k.keyword), ['شراء بن مختص']);
  assert.equal(filterKeywords(list, {}).length, 3);
});

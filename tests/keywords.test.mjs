import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normText, keywordIdentity, isDuplicate, filterKeywords } from '../js/keywords.js';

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

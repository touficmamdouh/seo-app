import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeKeywordsCsv, parseKeywordsCsv, exportProjectJson, parseProjectJson } from '../js/export.js';

const sample = [
  { topic: 'بن, مختص', keyword: 'شراء "بن" مختص', intent: 'Transactional', status: 'planned', priority: 'high', volume: '1K-5K', difficulty: 'متوسط', type: 'Service Page', url: '/buy', notes: 'سطر أول\nسطر ثانٍ' },
  { topic: 'أدوات', keyword: 'أفضل مطحنة قهوة', intent: 'Commercial', status: 'idea', priority: 'medium', volume: '', difficulty: '', type: 'Blog Post', url: '/grinder', notes: '' },
];

test('CSV round-trip preserves commas, quotes, newlines and Arabic with BOM', () => {
  const csv = serializeKeywordsCsv(sample);
  assert.ok(csv.startsWith('\uFEFF'));
  const { keywords, skipped } = parseKeywordsCsv(csv);
  assert.equal(skipped, 0);
  assert.deepEqual(keywords, sample);
});

test('parseKeywordsCsv accepts an old five-column comma file', () => {
  const csv = 'Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL\nبن,شراء بن,Transactional,Service Page,/buy\n';
  const { keywords } = parseKeywordsCsv(csv);
  assert.equal(keywords.length, 1);
  assert.equal(keywords[0].status, 'idea');
  assert.equal(keywords[0].priority, 'medium');
});

test('parseKeywordsCsv handles semicolon delimiter, malformed rows and unknown intent', () => {
  const csv = 'Topic/Cluster;Target Keyword;Search Intent;Content Type;Target URL\nبن;شراء بن;نية عربية مجهولة;Service Page;/buy\nصف ناقص;فقط عمودان\n';
  const { keywords, skipped, warnings } = parseKeywordsCsv(csv);
  assert.equal(keywords.length, 1);
  assert.equal(keywords[0].intent, 'Informational');
  assert.equal(skipped, 1);
  assert.equal(warnings, 1);
});

test('exportProjectJson never contains an apiKey and parseProjectJson assigns a fresh id', () => {
  const project = { id: 'orig1', projectName: 'قهوة', apiKey: 'SECRET-KEY', keywords: sample };
  const json = exportProjectJson(project);
  assert.ok(!json.includes('SECRET-KEY'));
  const parsed = parseProjectJson(json);
  assert.notEqual(parsed.id, 'orig1');
  assert.equal(parsed.projectName, 'قهوة');
  assert.equal(parsed.keywords.length, 2);
  assert.equal(parsed.keywords[0].status, 'planned');
  assert.ok(!('apiKey' in parsed));
});

test('parseKeywordsCsv canonicalizes lowercase enum values without warnings', () => {
  const csv = 'Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL,Status,Priority\nبن,شراء بن,commercial,Service Page,/buy,Published,HIGH\n';
  const { keywords, warnings } = parseKeywordsCsv(csv);
  assert.equal(keywords[0].intent, 'Commercial');
  assert.equal(keywords[0].status, 'published');
  assert.equal(keywords[0].priority, 'high');
  assert.equal(warnings, 0);
});

test('parseKeywordsCsv counts unknown status and priority as warnings', () => {
  const csv = 'Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL,Status,Priority\nبن,شراء بن,Informational,Service Page,/buy,bogus,urgent\n';
  const { keywords, warnings } = parseKeywordsCsv(csv);
  assert.equal(keywords[0].status, 'idea');
  assert.equal(keywords[0].priority, 'medium');
  assert.ok(warnings >= 2);
});

test('parseKeywordsCsv accepts a row with a trailing delimiter', () => {
  const csv = 'Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL\nبن,شراء بن,Transactional,Service Page,/buy,\n';
  const { keywords, skipped } = parseKeywordsCsv(csv);
  assert.equal(keywords.length, 1);
  assert.equal(skipped, 0);
});

test('parseKeywordsCsv rejects an unterminated quote instead of silently swallowing rows', () => {
  const csv = 'Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL\nبن,"شراء بن,Transactional,Service Page,/buy\nبن,صف تالٍ صالح,Informational,Blog Post,/next\n';
  assert.throws(() => parseKeywordsCsv(csv), /اقتباس غير مغلق/);
});

test('parseProjectJson throws a clear error on corrupted input', () => {
  assert.throws(() => parseProjectJson('{broken'), /JSON/);
});

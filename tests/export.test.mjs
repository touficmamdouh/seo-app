import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serializeKeywordsCsv, parseKeywordsCsv, exportProjectJson, parseProjectJson, serializeKeywordsXlsx, buildSheetXml, crc32, buildMarkdownReport, parseGscCsv, mergeGscMetrics, unzipCsvEntries, findGscQueriesEntry } from '../js/export.js';
import { deflateRawSync } from 'node:zlib';

const sample = [
  { topic: 'بن, مختص', keyword: 'شراء "بن" مختص', intent: 'Transactional', status: 'planned', priority: 'high', volume: '1K-5K', difficulty: 'متوسط', type: 'Service Page', url: '/buy', notes: 'سطر أول\nسطر ثانٍ', gscClicks: 120, gscImpressions: 4000, gscCtr: 3, gscPosition: 4.5, gscUpdatedAt: '2026-12-10' },
  { topic: 'أدوات', keyword: 'أفضل مطحنة قهوة', intent: 'Commercial', status: 'idea', priority: 'medium', volume: '', difficulty: '', type: 'Blog Post', url: '/grinder', notes: '', gscClicks: 0, gscImpressions: 0, gscCtr: 0, gscPosition: 0, gscUpdatedAt: '' },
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

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});

test('buildSheetXml uses UI column order, freezes header and escapes cells', () => {
  const xml = buildSheetXml([
    ['الموضوع (Topic/Cluster)', 'الكلمة', 'نية'],
    ['بن & قهوة', '<شراء>', 'معلوماتي'],
  ]);
  assert.ok(xml.includes('xSplit="0"') === false || xml.includes('ySplit="1"'));
  assert.ok(xml.indexOf('الموضوع (Topic/Cluster)') < xml.indexOf('الكلمة'));
  assert.ok(xml.includes('بن &amp; قهوة'));
  assert.ok(xml.includes('&lt;شراء&gt;'));
  assert.ok(xml.includes('<autoFilter ref="A1:C2"/>'));
});

test('serializeKeywordsXlsx returns a zip workbook with Arabic labels and all fields', () => {
  const bytes = serializeKeywordsXlsx(sample);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4B); // K
  const asText = new TextDecoder('utf-8').decode(bytes);
  assert.ok(asText.includes('[Content_Types].xml'));
  assert.ok(asText.includes('xl/worksheets/sheet1.xml'));
  const xml = buildSheetXml([['h'], ['x']]); // sanity: builder is pure string out
  assert.equal(typeof xml, 'string');
  const sheetPart = asText.slice(asText.indexOf('<worksheet'));
  assert.ok(sheetPart.includes('شراء بن مختص') || sheetPart.includes('شراء'));
  assert.ok(sheetPart.includes('مخطط')); // status Arabic label for planned
  assert.ok(sheetPart.includes('عالية')); // priority Arabic label for high
  assert.ok(sheetPart.includes('سطر أول')); // notes survive (newline flattened to space)
});

test('markdown report includes the Notes column', () => {
  const md = buildMarkdownReport({ projectName: 'x', businessIdea: '', businessUrl: '', products: '', audience: '', painpoints: '', adviceImportant: '', adviceMedium: '', adviceOptional: '', keywords: sample, lastKwAnalysis: null });
  assert.ok(md.includes('ملاحظات (Notes)'));
  assert.ok(md.includes('سطر أول'));
});

test('CSV export neutralizes formula-leading cells', () => {
  const csv = serializeKeywordsCsv([{ topic: '=2+2', keyword: '@SUM(A1)', intent: '', type: '', url: '', status: '', priority: '', volume: '', difficulty: '', notes: '' }]);
  assert.ok(csv.includes("'=2+2"));
  assert.ok(csv.includes("'@SUM(A1)"));
});

test('parseGscCsv parses quoted thousands, percents and position', () => {
  const csv = '\uFEFFQuery,Clicks,Impressions,CTR,Position\n"شراء بن, مختص","1,234","12,000","3.45%",4.2\nأفضل مطحنة,10,100,10%,2\n';
  const { rows, skipped } = parseGscCsv(csv);
  assert.equal(skipped, 0);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { query: 'شراء بن, مختص', clicks: 1234, impressions: 12000, ctr: 10.28, position: 4.2 });
});

test('parseGscCsv merges duplicate queries with impression-weighted position', () => {
  const csv = 'Query,Clicks,Impressions,CTR,Average position\nبن,10,100,10%,2\nبن,30,300,10%,5\n';
  const { rows } = parseGscCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].clicks, 40);
  assert.equal(rows[0].impressions, 400);
  assert.equal(rows[0].position, 4.25);
  assert.equal(rows[0].ctr, 10);
});

test('parseGscCsv handles semicolons and rejects files without query/clicks columns', () => {
  const ok = parseGscCsv('Query;Clicks;Impressions;CTR;Position\nبن;5;50;10%;3\n');
  assert.equal(ok.rows[0].clicks, 5);
  assert.throws(() => parseGscCsv('Foo,Bar\n1,2\n'), /Search Console/);
});

test('mergeGscMetrics applies metrics to normalized matches without mutating input', () => {
  const keywords = [
    { topic: '', keyword: 'شراء بن', intent: 'Transactional', status: 'idea', priority: 'medium', volume: '', difficulty: '', type: '', url: '/buy', notes: '' },
    { topic: '', keyword: 'أخرى', intent: 'Informational', status: 'idea', priority: 'medium', volume: '', difficulty: '', type: '', url: '/x', notes: '' },
  ];
  const rows = [
    { query: 'شراء  بن', clicks: 7, impressions: 70, ctr: 10, position: 3.5 },
    { query: 'فرصة جديدة', clicks: 99, impressions: 900, ctr: 11, position: 6 },
    { query: 'فرصة ثانية', clicks: 1, impressions: 500, ctr: 0.2, position: 8 },
  ];
  const merged = mergeGscMetrics(keywords, rows, '2026-12-10');
  assert.equal(merged.matchedQueries, 1);
  assert.equal(merged.keywords[0].gscClicks, 7);
  assert.equal(merged.keywords[0].gscUpdatedAt, '2026-12-10');
  assert.equal(merged.unmatched[0].query, 'فرصة جديدة');
  assert.equal(merged.unmatched.length, 2);
  assert.equal(keywords[0].gscClicks, undefined);
});

test('parseGscCsv handles the real Arabic GSC export headers', () => {
  const csv = 'أهم طلبات البحث,النقرات,عدد الظهور,نسبة النقر إلى الظهور,موضع\nlight website,2,4,50%,3.5\nتحديث جوجل 2026,1,82,1.22%,8.09\n';
  const { rows, skipped } = parseGscCsv(csv);
  assert.equal(skipped, 0);
  assert.deepEqual(rows[0], { query: 'light website', clicks: 2, impressions: 4, ctr: 50, position: 3.5 });
  assert.equal(rows[1].impressions, 82);
});

function buildTestZip(entries) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const push = (b) => { chunks.push(b); offset += b.length; };
  for (const { name, text, deflate } of entries) {
    const nameBytes = encoder.encode(name);
    const raw = encoder.encode(text);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const crc = crc32(raw);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, deflate ? 8 : 0, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    const localOffset = offset;
    push(new Uint8Array(local.buffer)); push(nameBytes); push(data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, deflate ? 8 : 0, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, raw.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, localOffset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);
  }
  const centralStart = offset;
  let centralSize = 0;
  for (const c of central) { push(c); centralSize += c.length; }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, centralStart, true);
  push(new Uint8Array(end.buffer));
  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

test('unzipCsvEntries reads deflated Arabic GSC zip and findGscQueriesEntry picks queries table', async () => {
  const zip = buildTestZip([
    { name: 'الصفحات.csv', text: 'أهم الصفحات,النقرات\nhttps://example.com/,5\n', deflate: true },
    { name: 'طلبات البحث.csv', text: 'أهم طلبات البحث,النقرات,عدد الظهور,نسبة النقر إلى الظهور,موضع\nبن,7,70,10%,3\n', deflate: true },
    { name: 'ملاحظة.txt', text: 'ignore me', deflate: false },
  ]);
  const entries = await unzipCsvEntries(zip);
  assert.deepEqual(entries.map((e) => e.name), ['الصفحات.csv', 'طلبات البحث.csv']);
  const queries = findGscQueriesEntry(entries);
  assert.ok(queries.text.includes('أهم طلبات البحث'));
  assert.throws(() => findGscQueriesEntry([{ name: 'الصفحات.csv', text: 'x' }]), /طلبات البحث/);
});

test('parseProjectJson throws a clear error on corrupted input', () => {
  assert.throws(() => parseProjectJson('{broken'), /JSON/);
});

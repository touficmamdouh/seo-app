import { normalizeKeyword, normalizeProject, createEmptyProject, INTENTS, INTENT_LABELS, KEYWORD_STATUSES, KEYWORD_PRIORITIES, STATUS_LABELS, PRIORITY_LABELS } from './state.js';
import { normText } from './keywords.js';

export const CSV_HEADERS = ['Topic/Cluster', 'Target Keyword', 'Search Intent', 'Content Type', 'Target URL', 'Status', 'Priority', 'Volume', 'Difficulty', 'Notes', 'GSC Clicks', 'GSC Impressions', 'GSC CTR %', 'GSC Avg Position', 'GSC Updated'];
const HEADER_KEYS = {
  'topic/cluster': 'topic', 'topic': 'topic',
  'target keyword': 'keyword', 'keyword': 'keyword',
  'search intent': 'intent', 'intent': 'intent',
  'content type': 'type', 'type': 'type',
  'target url': 'url', 'url': 'url',
  'status': 'status', 'priority': 'priority',
  'volume': 'volume', 'difficulty': 'difficulty', 'notes': 'notes',
  'gsc clicks': 'gscClicks', 'gsc impressions': 'gscImpressions',
  'gsc ctr %': 'gscCtr', 'gsc ctr': 'gscCtr',
  'gsc avg position': 'gscPosition', 'gsc position': 'gscPosition',
  'gsc updated': 'gscUpdatedAt',
};

function csvCell(v) {
  let s = String(v ?? '');
  // Neutralize spreadsheet formula injection when opened in Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function serializeKeywordsCsv(keywords) {
  const bom = '\uFEFF';
  const lines = [CSV_HEADERS.join(',')];
  keywords.forEach((kw) => {
    lines.push([kw.topic, kw.keyword, kw.intent, kw.type, kw.url, kw.status, kw.priority, kw.volume, kw.difficulty, kw.notes, kw.gscClicks, kw.gscImpressions, kw.gscCtr, kw.gscPosition, kw.gscUpdatedAt].map(csvCell).join(','));
  });
  return bom + lines.join('\n') + '\n';
}

function parseRecords(text, delimiter) {
  const records = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      records.push(row); row = [];
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) { row.push(field); records.push(row); }
  return { records, unterminated: inQuotes };
}

export function parseKeywordsCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) throw new Error('ملف CSV فارغ');
  const firstLine = clean.split(/\r?\n/)[0] || '';
  const delimiter = firstLine.includes(';') && firstLine.split(';').length >= firstLine.split(',').length ? ';' : ',';
  const parsed = parseRecords(clean, delimiter);
  if (parsed.unterminated) {
    throw new Error('اقتباس غير مغلق في ملف CSV: تأكد من إغلاق كل علامات الاقتباس ثم أعد الاستيراد');
  }
  const records = parsed.records.filter((r) => !(r.length === 1 && r[0] === ''));
  if (!records.length) throw new Error('ملف CSV فارغ');
  const headers = records[0].map((h) => String(h).trim().toLowerCase());
  const keyByIndex = headers.map((h) => HEADER_KEYS[h] || null);
  if (!keyByIndex.includes('keyword')) {
    throw new Error('أعمدة CSV غير معروفة: مطلوب عمود «Target Keyword» كما في ملف التصدير');
  }
  const keywords = [];
  let skipped = 0, warnings = 0;
  const known = (v, list) => list.some((x) => x.toLowerCase() === String(v).trim().toLowerCase());
  records.slice(1).forEach((rowCells) => {
    if (rowCells.every((c) => !String(c).trim())) return;
    let cells = rowCells;
    if (cells.length > headers.length && cells.slice(headers.length).every((c) => !String(c).trim())) {
      cells = cells.slice(0, headers.length);
    }
    if (cells.length !== headers.length) { skipped++; return; }
    const raw = {};
    keyByIndex.forEach((key, i) => { if (key) raw[key] = String(cells[i] ?? '').trim(); });
    if (!raw.keyword) { skipped++; return; }
    if (raw.intent && !known(raw.intent, INTENTS)) warnings++;
    if (raw.status && !known(raw.status, KEYWORD_STATUSES)) warnings++;
    if (raw.priority && !known(raw.priority, KEYWORD_PRIORITIES)) warnings++;
    keywords.push(normalizeKeyword(raw));
  });
  return { keywords, skipped, warnings };
}

// --- Google Search Console import (Queries table CSV) ---------------------------
// GSC's "Download" produces a ZIP with one CSV per report table
// (Queries/Pages/Countries/...). We unzip in-browser (stored + deflate-raw)
// and pick the queries table; a directly downloaded Queries CSV also works.
export async function unzipCsvEntries(input) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder();
  let eocd = -1;
  const minPos = Math.max(0, data.length - 22 - 65535);
  for (let i = data.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ملف ZIP غير صالح أو تالف');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('ملف ZIP غير صالح أو تالف');
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(data.subarray(p + 46, p + 46 + nameLen));
    if (name.toLowerCase().endsWith('.csv')) {
      if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('ملف ZIP غير صالح أو تالف');
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const comp = data.subarray(dataStart, dataStart + compSize);
      let text;
      if (method === 0) {
        text = decoder.decode(comp);
      } else if (method === 8) {
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('متصفحك لا يدعم فك ضغط ZIP — نزّل جدول طلبات البحث كملف CSV مباشرة');
        }
        text = await new Response(new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      } else {
        throw new Error(`طريقة ضغط غير مدعومة داخل الأرشيف (${name})`);
      }
      entries.push({ name, text });
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export function findGscQueriesEntry(entries) {
  const list = entries ?? [];
  const found = list.find((e) => {
    const n = String(e.name).toLowerCase();
    return n.includes('طلبات البحث') || n.includes('queries');
  }) || list.find((e) => String(e.name).toLowerCase().includes('طلب'));
  if (!found) {
    throw new Error(`لم أجد جدول طلبات البحث داخل الأرشيف (الجداول الموجودة: ${list.map((e) => e.name).join('، ') || 'لا شيء'}). نزّل جدول Queries أو اختر ملفه مباشرة.`);
  }
  return found;
}

const GSC_HEADER_ALIASES = {
  query: 'query', queries: 'query', 'top queries': 'query', 'استعلام': 'query', 'بحث': 'query',
  'أهم طلبات البحث': 'query', 'طلبات البحث': 'query', 'استعلامات البحث': 'query',
  clicks: 'clicks', 'النقرات': 'clicks', 'نقرات': 'clicks',
  impressions: 'impressions', 'مرات الظهور': 'impressions', 'الظهور': 'impressions', 'عدد الظهور': 'impressions',
  ctr: 'ctr', 'ctr %': 'ctr', 'click-through rate': 'ctr', 'نسبة النقر إلى الظهور': 'ctr',
  position: 'position', 'average position': 'position', 'avg. position': 'position', 'avg position': 'position',
  'متوسط الموضع': 'position', 'الموضع': 'position', 'موضع': 'position', 'متوسط الترتيب': 'position', 'الترتيب': 'position',
};

function parseGscNumber(v) {
  const n = Number(String(v ?? '').replace(/,/g, '').replace(/%\s*$/, '').trim());
  return Number.isFinite(n) ? n : NaN;
}

const round2 = (n) => Math.round(n * 100) / 100;

export function parseGscCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) throw new Error('ملف Search Console فارغ');
  const firstLine = clean.split(/\r?\n/).find((l) => l.trim()) || '';
  const delimiter = firstLine.includes(';') && firstLine.split(';').length >= firstLine.split(',').length ? ';' : ',';
  const parsed = parseRecords(clean, delimiter);
  if (parsed.unterminated) {
    throw new Error('اقتباس غير مغلق في ملف CSV — تأكد من سلامة الملف ثم أعد الاستيراد');
  }
  const records = parsed.records.filter((r) => !(r.length === 1 && r[0] === ''));
  if (!records.length) throw new Error('ملف Search Console فارغ');
  const headers = records[0].map((h) => GSC_HEADER_ALIASES[String(h).trim().toLowerCase()] || null);
  const idx = {};
  headers.forEach((key, i) => { if (key && !(key in idx)) idx[key] = i; });
  if (!('query' in idx) || !('clicks' in idx)) {
    throw new Error('ملف Search Console غير متوقع: يجب أن يحتوي على عمودي Query وClicks كما في تصدير جدول Queries من تقرير الأداء — تأكد أن الملف المختار هو جدول طلبات البحث (Queries)، لا الصفحات أو البلدان أو الأجهزة');
  }
  const byQuery = new Map();
  let skipped = 0;
  records.slice(1).forEach((cells) => {
    if (cells.every((c) => !String(c).trim())) return;
    const query = String(cells[idx.query] ?? '').trim();
    if (!query) { skipped++; return; }
    const clicksRaw = parseGscNumber(cells[idx.clicks]);
    const impressionsRaw = idx.impressions != null ? parseGscNumber(cells[idx.impressions]) : 0;
    const ctrRaw = idx.ctr != null ? parseGscNumber(cells[idx.ctr]) : NaN;
    const positionRaw = idx.position != null ? parseGscNumber(cells[idx.position]) : NaN;
    const clicks = Number.isFinite(clicksRaw) ? clicksRaw : 0;
    const impressions = Number.isFinite(impressionsRaw) ? impressionsRaw : 0;
    const position = Number.isFinite(positionRaw) ? positionRaw : 0;
    const key = normText(query);
    const existing = byQuery.get(key);
    if (!existing) {
      byQuery.set(key, { query, clicks, impressions, ctr: Number.isFinite(ctrRaw) ? ctrRaw : 0, positionWeighted: position * impressions, firstPosition: position });
    } else {
      existing.clicks += clicks;
      existing.impressions += impressions;
      existing.positionWeighted += position * impressions;
    }
  });
  const rows = [...byQuery.values()].map((r) => ({
    query: r.query,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.impressions > 0 ? round2((r.clicks / r.impressions) * 100) : r.ctr,
    position: r.impressions > 0 ? round2(r.positionWeighted / r.impressions) : r.firstPosition,
  }));
  return { rows, skipped };
}

export function mergeGscMetrics(keywords, gscRows, updatedAt) {
  const byQuery = new Map((gscRows ?? []).map((r) => [normText(r.query), r]));
  const matchedNorms = new Set();
  const mergedKeywords = (keywords ?? []).map((raw) => {
    const kw = normalizeKeyword(raw);
    const match = byQuery.get(normText(kw.keyword));
    if (!match) return kw;
    matchedNorms.add(normText(kw.keyword));
    return normalizeKeyword({
      ...kw,
      gscClicks: match.clicks,
      gscImpressions: match.impressions,
      gscCtr: match.ctr,
      gscPosition: match.position,
      gscUpdatedAt: updatedAt || kw.gscUpdatedAt || '',
    });
  });
  const unmatched = (gscRows ?? [])
    .filter((r) => !matchedNorms.has(normText(r.query)))
    .sort((a, b) => (b.clicks - a.clicks) || (b.impressions - a.impressions));
  return { keywords: mergedKeywords, matchedQueries: matchedNorms.size, unmatched };
}

export function exportProjectJson(project) {
  const clone = JSON.parse(JSON.stringify(project || {}));
  delete clone.apiKey;
  delete clone.aiConfig;
  return JSON.stringify(clone, null, 2);
}

export function parseProjectJson(text) {
  let obj;
  try {
    obj = JSON.parse(String(text || ''));
  } catch {
    throw new Error('ملف JSON تالف أو غير صالح');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('ملف JSON تالف أو غير صالح: المحتوى المتوقع بيانات مشروع واحد');
  }
  const normalized = normalizeProject(obj);
  normalized.id = createEmptyProject('x').id;
  return normalized;
}

// --- XLSX writer (minimal stored-zip workbook, no dependencies) ----------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(entries) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const chunks = [];
  const central = [];
  let offset = 0;
  const push = (bytes) => { chunks.push(bytes); offset += bytes.length; };
  for (const { name, data } of entries) {
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 filename flag
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    push(new Uint8Array(local.buffer));
    push(nameBytes);
    push(data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset - 30 - nameBytes.length - data.length, true);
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

function escapeXmlText(s) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

export function buildSheetXml(rows) {
  const safeRows = rows.length ? rows : [['']];
  const colCount = Math.max(...safeRows.map((r) => r.length), 1);
  const widths = [22, 30, 14, 13, 13, 13, 16, 17, 30, 24];
  const lastCol = colLetter(colCount - 1);
  const lastRow = safeRows.length;
  const cols = Array.from({ length: colCount }, (_, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${widths[i] ?? 14}" customWidth="1"/>`).join('');
  const body = safeRows.map((row, r) => {
    const cells = Array.from({ length: colCount }, (_, c) => {
      const ref = `${colLetter(c)}${r + 1}`;
      const style = r === 0 ? ' s="1"' : '';
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXmlText(row[c] ?? '')}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>`
    + `<cols>${cols}</cols>`
    + `<sheetData>${body}</sheetData>`
    + `<autoFilter ref="A1:${lastCol}${lastRow}"/>`
    + `</worksheet>`;
}

const XLSX_COLUMNS = [
  { header: 'الموضوع (Topic/Cluster)', value: (kw) => kw.topic },
  { header: 'الكلمة المستهدفة (Keyword)', value: (kw) => kw.keyword },
  { header: 'نية البحث (Intent)', value: (kw) => INTENT_LABELS[kw.intent] ?? kw.intent },
  { header: 'الحالة (Status)', value: (kw) => STATUS_LABELS[kw.status] ?? kw.status },
  { header: 'الأولوية (Priority)', value: (kw) => PRIORITY_LABELS[kw.priority] ?? kw.priority },
  { header: 'حجم البحث (Volume)', value: (kw) => kw.volume },
  { header: 'الصعوبة (Difficulty)', value: (kw) => kw.difficulty },
  { header: 'نوع المحتوى (Content Type)', value: (kw) => kw.type },
  { header: 'الرابط المستهدف (URL)', value: (kw) => kw.url },
  { header: 'ملاحظات (Notes)', value: (kw) => kw.notes },
  { header: 'نقرات GSC (Clicks)', value: (kw) => kw.gscClicks },
  { header: 'ظهور GSC (Impressions)', value: (kw) => kw.gscImpressions },
  { header: 'نسبة النقر GSC (CTR %)', value: (kw) => kw.gscCtr },
  { header: 'متوسط الترتيب GSC (Avg Position)', value: (kw) => kw.gscPosition },
  { header: 'آخر تحديث GSC', value: (kw) => kw.gscUpdatedAt },
];

export function serializeKeywordsXlsx(keywords) {
  const encoder = new TextEncoder();
  const sheetRows = [
    XLSX_COLUMNS.map((c) => c.header),
    ...keywords.map((kw) => XLSX_COLUMNS.map((c) => String(c.value(kw) ?? ''))),
  ];
  const parts = [
    {
      name: '[Content_Types].xml',
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    },
    {
      name: '_rels/.rels',
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    },
    {
      name: 'xl/workbook.xml',
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="خريطة الكلمات" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    },
    {
      name: 'xl/styles.xml',
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF334155"/><bgColor rgb="FF334155"/></patternFill></fill></fills><borders count="1"><border/></borders><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`),
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: encoder.encode(buildSheetXml(sheetRows)),
    },
  ];
  return zipStored(parts);
}

export function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildMarkdownReport(p) {
  let md = '# تقرير استراتيجية محتوى SEO\n';
  md += `**اسم المشروع:** ${p.projectName}\n\n---\n\n`;
  md += '## 1. تحليل المشروع والجمهور (Business Analysis)\n\n';
  md += `- **فكرة المشروع:** ${p.businessIdea || 'غير محدد'}\n`;
  if (p.businessUrl) md += `- **الرابط:** ${p.businessUrl}\n`;
  if (p.targetCountry) md += `- **الدولة المستهدفة:** ${p.targetCountry}\n`;
  if (p.dialect) md += `- **اللهجة أو الأسلوب اللغوي:** ${p.dialect}\n`;
  md += `\n### 📦 المنتجات / الخدمات الأساسية\n${p.products || 'لم يتم التحديد'}\n\n`;
  md += `### 👥 الجمهور المستهدف\n${p.audience || 'لم يتم التحديد'}\n\n`;
  md += `### 💔 نقاط الألم والمشاكل (Pain Points)\n${p.painpoints || 'لم يتم التحديد'}\n\n`;
  md += '---\n\n## 2. استراتيجيات وتوصيات (SEO Strategies)\n\n';
  md += `### 🔴 نصائح حتمية للمشروع (أولوية قصوى)\n${p.adviceImportant || 'لا توجد'}\n\n`;
  md += `### 🟠 استراتيجية متوسطة الأهمية\n${p.adviceMedium || 'لا توجد'}\n\n`;
  md += `### 🔵 أفكار إضافية للتميز\n${p.adviceOptional || 'لا توجد'}\n\n`;
  md += '---\n\n## 3. خريطة الكلمات المفتاحية (Keyword Mapping)\n\n';
  md += '| الموضوع (Topic) | الكلمة المستهدفة (Keyword) | نية البحث (Intent) | الحالة (Status) | الأولوية (Priority) | حجم البحث (Volume) | الصعوبة (Difficulty) | نوع المحتوى (Content Type) | الرابط (URL) | ملاحظات (Notes) | نقرات GSC | ترتيب GSC |\n';
  md += '|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  if (p.keywords.length > 0) {
    p.keywords.forEach((kw) => {
      const cells = [kw.topic, kw.keyword, kw.intent, kw.status, kw.priority, kw.volume, kw.difficulty, kw.type, kw.url, kw.notes, kw.gscClicks ? String(kw.gscClicks) : '-', kw.gscPosition ? String(kw.gscPosition) : '-']
        .map((v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' '));
      md += `| ${cells.join(' | ')} |\n`;
    });
  } else {
    md += '| - | - | - | - | - | - | - | - | - | - | - | - |\n';
  }
  if (p.lastKwAnalysis) {
    md += `\n---\n\n## 4. آخر تحليل لكلمة مفتاحية (Keyword Analysis)\n\n`;
    md += `- **الكلمة المستهدفة:** ${p.lastKwAnalysis.keyword}\n`;
    md += `- **نية البحث:** ${p.lastKwAnalysis.intent}\n`;
    md += `- **حجم البحث التقديري:** ${p.lastKwAnalysis.volume}\n`;
    md += `- **صعوبة الكلمة:** ${p.lastKwAnalysis.difficulty}\n`;
    md += `- **طبيعة المنافسين:** ${p.lastKwAnalysis.competitors}\n`;
    md += `- **فرصة التفوق:** ${p.lastKwAnalysis.opportunity}\n\n`;
  }
  return md;
}

import { normalizeKeyword, normalizeProject, createEmptyProject, INTENTS, KEYWORD_STATUSES, KEYWORD_PRIORITIES } from './state.js';

export const CSV_HEADERS = ['Topic/Cluster', 'Target Keyword', 'Search Intent', 'Content Type', 'Target URL', 'Status', 'Priority', 'Volume', 'Difficulty', 'Notes'];
const HEADER_KEYS = {
  'topic/cluster': 'topic', 'topic': 'topic',
  'target keyword': 'keyword', 'keyword': 'keyword',
  'search intent': 'intent', 'intent': 'intent',
  'content type': 'type', 'type': 'type',
  'target url': 'url', 'url': 'url',
  'status': 'status', 'priority': 'priority',
  'volume': 'volume', 'difficulty': 'difficulty', 'notes': 'notes',
};

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function serializeKeywordsCsv(keywords) {
  const bom = '\uFEFF';
  const lines = [CSV_HEADERS.join(',')];
  keywords.forEach((kw) => {
    lines.push([kw.topic, kw.keyword, kw.intent, kw.type, kw.url, kw.status, kw.priority, kw.volume, kw.difficulty, kw.notes].map(csvCell).join(','));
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
  md += `\n### 📦 المنتجات / الخدمات الأساسية\n${p.products || 'لم يتم التحديد'}\n\n`;
  md += `### 👥 الجمهور المستهدف\n${p.audience || 'لم يتم التحديد'}\n\n`;
  md += `### 💔 نقاط الألم والمشاكل (Pain Points)\n${p.painpoints || 'لم يتم التحديد'}\n\n`;
  md += '---\n\n## 2. استراتيجيات وتوصيات (SEO Strategies)\n\n';
  md += `### 🔴 نصائح حتمية للمشروع (أولوية قصوى)\n${p.adviceImportant || 'لا توجد'}\n\n`;
  md += `### 🟠 استراتيجية متوسطة الأهمية\n${p.adviceMedium || 'لا توجد'}\n\n`;
  md += `### 🔵 أفكار إضافية للتميز\n${p.adviceOptional || 'لا توجد'}\n\n`;
  md += '---\n\n## 3. خريطة الكلمات المفتاحية (Keyword Mapping)\n\n';
  md += '| الموضوع (Topic) | الكلمة المستهدفة (Keyword) | نية البحث (Intent) | الحالة (Status) | الأولوية (Priority) | حجم البحث (Volume) | الصعوبة (Difficulty) | نوع المحتوى (Content Type) | الرابط (URL) |\n';
  md += '|---|---|---|---|---|---|---|---|---|\n';
  if (p.keywords.length > 0) {
    p.keywords.forEach((kw) => {
      const cells = [kw.topic, kw.keyword, kw.intent, kw.status, kw.priority, kw.volume, kw.difficulty, kw.type, kw.url]
        .map((v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' '));
      md += `| ${cells.join(' | ')} |\n`;
    });
  } else {
    md += '| - | - | - | - | - | - | - | - | - |\n';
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

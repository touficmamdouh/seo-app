export const INTENTS = ['Informational', 'Commercial', 'Transactional'];
export const KEYWORD_STATUSES = ['idea', 'planned', 'writing', 'published'];
export const KEYWORD_PRIORITIES = ['high', 'medium', 'low'];

export const INTENT_LABELS = { Informational: 'معلوماتي', Commercial: 'تجاري', Transactional: 'شرائي' };
export const STATUS_LABELS = { idea: 'فكرة', planned: 'مخطط', writing: 'قيد الكتابة', published: 'منشور' };
export const PRIORITY_LABELS = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, '').replace(/%\s*$/, '').trim());
  return Number.isFinite(n) ? n : 0;
};

const canon = (v, list, fallback) => list.find((x) => x.toLowerCase() === String(v ?? '').trim().toLowerCase()) || fallback;

export function mergeDefinedStrings(current, patch, fields) {
  const out = { ...(current || {}) };
  (fields || []).forEach((f) => {
    if (patch && typeof patch[f] === 'string') out[f] = patch[f];
  });
  return out;
}

export function normalizeKeyword(raw = {}) {
  const kw = raw && typeof raw === 'object' ? raw : {};
  return {
    topic: str(kw.topic),
    keyword: str(kw.keyword),
    intent: canon(kw.intent, INTENTS, 'Informational'),
    status: canon(kw.status, KEYWORD_STATUSES, 'idea'),
    priority: canon(kw.priority, KEYWORD_PRIORITIES, 'medium'),
    volume: str(kw.volume),
    difficulty: str(kw.difficulty),
    type: str(kw.type),
    url: str(kw.url) || '/',
    notes: str(kw.notes),
    gscClicks: num(kw.gscClicks),
    gscImpressions: num(kw.gscImpressions),
    gscCtr: num(kw.gscCtr),
    gscPosition: num(kw.gscPosition),
    gscUpdatedAt: str(kw.gscUpdatedAt),
  };
}

export function createEmptyProject(projectName = 'مشروع جديد') {
  const now = new Date().toISOString();
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    projectName,
    businessIdea: '', businessUrl: '', targetCountry: '', dialect: '',
    products: '', audience: '', painpoints: '',
    adviceImportant: '', adviceMedium: '', adviceOptional: '',
    keywords: [normalizeKeyword({})],
    lastKwAnalysis: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function normalizeProject(raw = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const base = createEmptyProject(str(p.projectName) || 'مشروع جديد');
  return {
    ...base,
    id: str(p.id) || base.id,
    projectName: str(p.projectName) || base.projectName,
    businessIdea: str(p.businessIdea),
    businessUrl: str(p.businessUrl),
    targetCountry: str(p.targetCountry),
    dialect: str(p.dialect),
    products: str(p.products),
    audience: str(p.audience),
    painpoints: str(p.painpoints),
    adviceImportant: str(p.adviceImportant),
    adviceMedium: str(p.adviceMedium),
    adviceOptional: str(p.adviceOptional),
    keywords: Array.isArray(p.keywords) && p.keywords.length ? p.keywords.map(normalizeKeyword) : [normalizeKeyword({})],
    lastKwAnalysis: p.lastKwAnalysis && typeof p.lastKwAnalysis === 'object' ? p.lastKwAnalysis : null,
    createdAt: str(p.createdAt) || base.createdAt,
    updatedAt: str(p.updatedAt) || base.updatedAt,
  };
}

import { INTENTS, KEYWORD_STATUSES, KEYWORD_PRIORITIES } from './state.js';

export function normText(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function normUrl(u) {
  let url = normText(u) || '/';
  if (url.length > 1 && url.endsWith('/')) url = url.slice(0, -1);
  return url;
}

export function keywordIdentity(kw) {
  return `${normText(kw?.keyword)}\n${normUrl(kw?.url)}`;
}

export function isDuplicate(keywords, candidate, ignoreIndex = -1) {
  if (!candidate || !normText(candidate.keyword)) return false;
  const id = keywordIdentity(candidate);
  return keywords.some((kw, i) => i !== ignoreIndex && keywordIdentity(kw) === id);
}

function zeroCounts(keys) {
  return Object.fromEntries(keys.map((k) => [k, 0]));
}

export function summarizeKeywords(keywords) {
  const rows = (keywords ?? []).filter((kw) => normText(kw?.keyword));
  const byIntent = zeroCounts(INTENTS);
  const byStatus = zeroCounts(KEYWORD_STATUSES);
  const byPriority = zeroCounts(KEYWORD_PRIORITIES);
  const topics = new Set();
  rows.forEach((kw) => {
    if (kw.intent in byIntent) byIntent[kw.intent]++;
    if (kw.status in byStatus) byStatus[kw.status]++;
    if (kw.priority in byPriority) byPriority[kw.priority]++;
    const topic = normText(kw.topic);
    if (topic) topics.add(topic);
  });
  return {
    total: rows.length,
    topics: topics.size,
    byIntent,
    byStatus,
    byPriority,
    publishedPct: rows.length ? Math.round((byStatus.published / rows.length) * 100) : 0,
  };
}

export function findCannibalizationWarnings(keywords) {
  const rows = (keywords ?? []).filter((kw) => normText(kw?.keyword));
  const warnings = [];

  const byUrl = new Map();
  rows.forEach((kw) => {
    const url = normUrl(kw.url);
    if (url === '/') return;
    if (!byUrl.has(url)) byUrl.set(url, new Map());
    byUrl.get(url).set(normText(kw.keyword), kw.keyword);
  });
  byUrl.forEach((distinct, url) => {
    if (distinct.size > 1) warnings.push({ type: 'same-url', url, keywords: [...distinct.values()] });
  });

  const tokenSet = (kw) => new Set(normText(kw.keyword).split(' ').filter(Boolean));
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (normText(a.keyword) === normText(b.keyword)) continue;
      if (a.intent !== b.intent) continue;
      if (normUrl(a.url) === normUrl(b.url)) continue;
      const ta = tokenSet(a);
      const tb = tokenSet(b);
      if (!ta.size || !tb.size) continue;
      const intersection = [...ta].filter((t) => tb.has(t)).length;
      if (intersection / Math.min(ta.size, tb.size) >= 0.75) {
        warnings.push({ type: 'similar', intent: a.intent, keywords: [a.keyword, b.keyword] });
      }
    }
  }
  return warnings;
}

export function filterKeywords(keywords, { query = '', intent = '', status = '' } = {}) {
  const q = normText(query);
  return keywords.filter((kw) => {
    if (intent && kw.intent !== intent) return false;
    if (status && kw.status !== status) return false;
    if (!q) return true;
    const haystack = normText(`${kw.topic} ${kw.keyword} ${kw.url} ${kw.notes}`);
    return haystack.includes(q);
  });
}

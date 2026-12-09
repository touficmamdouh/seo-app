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

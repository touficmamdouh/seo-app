import { normalizeKeyword, INTENTS, INTENT_LABELS, KEYWORD_STATUSES, KEYWORD_PRIORITIES, STATUS_LABELS, PRIORITY_LABELS } from './state.js';
import { isDuplicate, filterKeywords, normText, summarizeKeywords, findCannibalizationWarnings } from './keywords.js';
import { store, scheduleAutosave } from './store.js';
import { showToast } from './ui.js';

const $ = (id) => document.getElementById(id);

// --- Keyword table --------------------------------------------------------------
const inputCls = 'w-full p-2 border border-slate-200 dark:border-slate-600 rounded bg-transparent dark:bg-slate-800 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:ring-1 focus:ring-blue-500 outline-none text-sm';

function td(content) {
  const cell = document.createElement('td');
  cell.className = 'p-2 align-top';
  cell.appendChild(content);
  return cell;
}

function textInput(value, placeholder, { ltr = false } = {}) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = inputCls + (ltr ? ' text-left' : '');
  if (ltr) input.dir = 'ltr';
  input.value = value ?? '';
  input.placeholder = placeholder;
  input.title = input.value;
  return input;
}

function selectInput(options, labels, value) {
  const sel = document.createElement('select');
  sel.className = inputCls;
  options.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = labels?.[v] ?? v;
    if (v === value) opt.selected = true;
    sel.appendChild(opt);
  });
  sel.title = sel.options[sel.selectedIndex]?.textContent ?? '';
  return sel;
}

function buildKeywordRow(kw) {
  const tr = document.createElement('tr');
  tr.className = 'hover:bg-slate-50 dark:hover:bg-slate-800 transition group';

  const del = document.createElement('button');
  del.type = 'button';
  del.dataset.deleteRow = '';
  del.className = 'text-slate-300 hover:text-rose-500 transition opacity-0 group-hover:opacity-100 p-2';
  del.setAttribute('aria-label', 'حذف الصف');
  del.title = 'حذف الصف';
  const trash = document.createElement('i');
  trash.className = 'fas fa-trash';
  del.appendChild(trash);
  const actionCell = document.createElement('td');
  actionCell.className = 'p-2 text-center align-middle';
  actionCell.appendChild(del);

  const kwCell = document.createElement('div');
  kwCell.appendChild(textInput(kw.keyword, 'Target Keyword'));
  const hasGsc = (kw.gscClicks || 0) > 0 || (kw.gscImpressions || 0) > 0 || (kw.gscPosition || 0) > 0 || !!kw.gscUpdatedAt;
  if (hasGsc) {
    tr.dataset.gsc = JSON.stringify({
      gscClicks: kw.gscClicks || 0, gscImpressions: kw.gscImpressions || 0,
      gscCtr: kw.gscCtr || 0, gscPosition: kw.gscPosition || 0, gscUpdatedAt: kw.gscUpdatedAt || '',
    });
    const fmt = (n) => Number(n || 0).toLocaleString('en-US');
    const parts = [];
    if (kw.gscClicks > 0) parts.push(`${fmt(kw.gscClicks)} نقرة`);
    if (kw.gscImpressions > 0) parts.push(`${fmt(kw.gscImpressions)} ظهور`);
    if (kw.gscCtr > 0) parts.push(`CTR ${kw.gscCtr}%`);
    if (kw.gscPosition > 0) parts.push(`ترتيب ${kw.gscPosition}`);
    const line = document.createElement('div');
    line.className = 'text-[11px] text-slate-500 dark:text-slate-400 mt-1 whitespace-nowrap overflow-hidden text-ellipsis';
    line.textContent = `GSC: ${parts.join(' • ')}`;
    line.title = `GSC${kw.gscUpdatedAt ? ` • محدث ${kw.gscUpdatedAt}` : ''}: ${parts.join(' • ')}`;
    kwCell.appendChild(line);
  }

  tr.append(
    td(textInput(kw.topic, 'Topic (e.g. SEO)')),
    td(kwCell),
    td(selectInput(INTENTS, INTENT_LABELS, kw.intent)),
    td(selectInput(KEYWORD_STATUSES, STATUS_LABELS, kw.status)),
    td(selectInput(KEYWORD_PRIORITIES, PRIORITY_LABELS, kw.priority)),
    td(textInput(kw.volume, 'مثال: 1K-5K')),
    td(textInput(kw.difficulty, 'سهل / متوسط / صعب')),
    td(textInput(kw.type, 'Pillar, Service Page...')),
    td(textInput(kw.url, '/url-path', { ltr: true })),
    td(textInput(kw.notes, 'ملاحظات')),
    actionCell,
  );
  return tr;
}

export function syncKeywordsFromUI() {
  if (!store.appData) return;
  const rows = document.querySelectorAll('#keywordTableBody tr');
  store.appData.keywords = [...rows].map((row) => {
    const c = row.querySelectorAll('input, select');
    let gsc = {};
    try { gsc = row.dataset.gsc ? JSON.parse(row.dataset.gsc) : {}; } catch { gsc = {}; }
    return normalizeKeyword({
      topic: c[0]?.value, keyword: c[1]?.value, intent: c[2]?.value,
      status: c[3]?.value, priority: c[4]?.value, volume: c[5]?.value,
      difficulty: c[6]?.value, type: c[7]?.value, url: c[8]?.value, notes: c[9]?.value,
      gscClicks: gsc.gscClicks, gscImpressions: gsc.gscImpressions,
      gscCtr: gsc.gscCtr, gscPosition: gsc.gscPosition, gscUpdatedAt: gsc.gscUpdatedAt,
    });
  });
  renderDashboard();
}

function applyKeywordFilters() {
  if (!store.appData) return;
  const visible = new Set(filterKeywords(store.appData.keywords, {
    query: $('kwSearch')?.value || '',
    intent: $('kwIntentFilter')?.value || '',
    status: $('kwStatusFilter')?.value || '',
  }));
  document.querySelectorAll('#keywordTableBody tr').forEach((row, i) => {
    row.hidden = !visible.has(store.appData.keywords[i]);
  });
}

function statCard(value, label) {
  const card = document.createElement('div');
  card.className = 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-center shadow-sm';
  const num = document.createElement('div');
  num.className = 'text-xl font-extrabold text-slate-800 dark:text-slate-100';
  num.textContent = value;
  const lab = document.createElement('div');
  lab.className = 'text-xs text-slate-500 dark:text-slate-400 mt-1';
  lab.textContent = label;
  card.append(num, lab);
  return card;
}

export function renderDashboard() {
  if (!store.appData) return;
  const statsWrap = $('dashboardStats');
  if (statsWrap) {
    const s = summarizeKeywords(store.appData.keywords);
    statsWrap.replaceChildren(
      statCard(s.total, 'كلمة مستهدفة'),
      statCard(s.topics, 'موضوع رئيسي'),
      statCard(`${s.publishedPct}%`, 'منشور'),
      statCard(s.byPriority.high, 'أولوية عالية'),
    );
    const dist = $('dashboardDistribution');
    if (dist) {
      const parts = [
        `${INTENT_LABELS.Informational}: ${s.byIntent.Informational}`,
        `${INTENT_LABELS.Commercial}: ${s.byIntent.Commercial}`,
        `${INTENT_LABELS.Transactional}: ${s.byIntent.Transactional}`,
        `${STATUS_LABELS.idea}: ${s.byStatus.idea}`,
        `${STATUS_LABELS.planned}: ${s.byStatus.planned}`,
        `${STATUS_LABELS.writing}: ${s.byStatus.writing}`,
        `${STATUS_LABELS.published}: ${s.byStatus.published}`,
      ];
      const gscTotal = (store.appData.keywords ?? []).reduce((sum, k) => sum + (k.gscClicks || 0), 0);
      if (gscTotal > 0) parts.push(`نقرات GSC: ${gscTotal.toLocaleString('en-US')}`);
      dist.textContent = parts.join(' • ');
    }
  }

  const box = $('cannibalizationWarnings');
  const list = $('cannibalizationList');
  if (!box || !list) return;
  const warnings = findCannibalizationWarnings(store.appData.keywords);
  if (!warnings.length) {
    box.classList.add('hidden');
    list.replaceChildren();
    return;
  }
  box.classList.remove('hidden');
  const countEl = $('warningsCount');
  if (countEl) countEl.textContent = `(${warnings.length})`;
  list.replaceChildren();
  warnings.slice(0, 5).forEach((w) => {
    const li = document.createElement('li');
    li.textContent = w.type === 'same-url'
      ? `الرابط ${w.url} يستهدف أكثر من كلمة مفتاحية: ${w.keywords.map((k) => `«${k}»`).join('، ')}`
      : `كلمتان متشابهتان بنية ${INTENT_LABELS[w.intent] ?? w.intent}: «${w.keywords[0]}» و«${w.keywords[1]}» — راجع إن لم تكن إحداهما فرعية مقصودة`;
    list.appendChild(li);
  });
  if (warnings.length > 5) {
    const li = document.createElement('li');
    li.textContent = `+ ${warnings.length - 5} تنبيهات أخرى`;
    list.appendChild(li);
  }
}

export function renderKeywords() {
  const tbody = $('keywordTableBody');
  if (!tbody || !store.appData) return;
  tbody.replaceChildren();
  const list = store.appData.keywords.length ? store.appData.keywords : [normalizeKeyword({})];
  list.forEach((kw) => tbody.appendChild(buildKeywordRow(kw)));
  applyKeywordFilters();
  renderDashboard();
}

export function insertKeywords(candidates, { announceSkipped = false } = {}) {
  if (!store.appData) return { added: 0, skipped: 0 };
  syncKeywordsFromUI();
  const accepted = [];
  let skipped = 0;
  candidates.forEach((raw) => {
    const kw = normalizeKeyword(raw);
    if (!normText(kw.keyword)) { skipped++; return; }
    if (isDuplicate(store.appData.keywords, kw) || accepted.some((a) => isDuplicate([a], kw))) { skipped++; return; }
    accepted.push(kw);
  });
  [...accepted].reverse().forEach((kw) => store.appData.keywords.unshift(kw));
  if (accepted.length) {
    renderKeywords();
    scheduleAutosave();
  }
  if (skipped && announceSkipped) showToast(`تم تخطي ${skipped} كلمة مكررة أو فارغة`, 'error');
  return { added: accepted.length, skipped };
}

function addManualKeywordRow() {
  if (!store.appData) return;
  syncKeywordsFromUI();
  store.appData.keywords.unshift(normalizeKeyword({}));
  renderKeywords();
  scheduleAutosave();
  $('keywordTableBody')?.querySelector('tr input')?.focus();
}

export function bindKeywordTableEvents() {
  const tbody = $('keywordTableBody');
  if (tbody) {
    tbody.addEventListener('input', () => { syncKeywordsFromUI(); scheduleAutosave(); });
    tbody.addEventListener('change', () => { syncKeywordsFromUI(); scheduleAutosave(); });
    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-row]');
      if (!btn) return;
      btn.closest('tr')?.remove();
      syncKeywordsFromUI();
      scheduleAutosave();
    });
  }
  $('btn-add-kw')?.addEventListener('click', addManualKeywordRow);
  ['kwSearch', 'kwIntentFilter', 'kwStatusFilter'].forEach((id) => {
    $(id)?.addEventListener('input', applyKeywordFilters);
    $(id)?.addEventListener('change', applyKeywordFilters);
  });
  $('btn-clear-filters')?.addEventListener('click', () => {
    if ($('kwSearch')) $('kwSearch').value = '';
    if ($('kwIntentFilter')) $('kwIntentFilter').value = '';
    if ($('kwStatusFilter')) $('kwStatusFilter').value = '';
    applyKeywordFilters();
  });
}

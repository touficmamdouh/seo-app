import { normalizeKeyword, INTENTS, INTENT_LABELS, KEYWORD_STATUSES, KEYWORD_PRIORITIES, STATUS_LABELS, PRIORITY_LABELS } from './state.js';
import { isDuplicate, filterKeywords, normText } from './keywords.js';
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

  tr.append(
    td(textInput(kw.topic, 'Topic (e.g. SEO)')),
    td(textInput(kw.keyword, 'Target Keyword')),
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
    return normalizeKeyword({
      topic: c[0]?.value, keyword: c[1]?.value, intent: c[2]?.value,
      status: c[3]?.value, priority: c[4]?.value, volume: c[5]?.value,
      difficulty: c[6]?.value, type: c[7]?.value, url: c[8]?.value, notes: c[9]?.value,
    });
  });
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

export function renderKeywords() {
  const tbody = $('keywordTableBody');
  if (!tbody || !store.appData) return;
  tbody.replaceChildren();
  const list = store.appData.keywords.length ? store.appData.keywords : [normalizeKeyword({})];
  list.forEach((kw) => tbody.appendChild(buildKeywordRow(kw)));
  applyKeywordFilters();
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

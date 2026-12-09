import { createEmptyProject, normalizeProject, normalizeKeyword, mergeDefinedStrings, INTENTS, INTENT_LABELS, KEYWORD_STATUSES, KEYWORD_PRIORITIES, STATUS_LABELS, PRIORITY_LABELS } from './state.js';
import { isDuplicate, filterKeywords, normText } from './keywords.js';
import { fetchAI, testConnection } from './ai.js';
import { serializeKeywordsCsv, parseKeywordsCsv, exportProjectJson, parseProjectJson, downloadFile, buildMarkdownReport } from './export.js';
import { createLocalStorageAdapter } from './storage.js';
import { renderProjectsList } from './projects.js';
import { showToast, openModal, closeModal, initEscapeToCloseModals, setSaveStatus } from './ui.js';
import { initDisplaySettings, bindDisplayPanel } from './display.js';

const $ = (id) => document.getElementById(id);
const adapter = createLocalStorageAdapter();

let allProjects = [];
let appData = null;
let aiConfig = adapter.loadAiConfig();

const TEXT_FIELDS = ['businessIdea', 'businessUrl', 'products', 'audience', 'painpoints', 'adviceImportant', 'adviceMedium', 'adviceOptional'];

// --- Persistence -----------------------------------------------------------
function persistCurrent(showErrorToast = false) {
  if (!appData) return false;
  appData.updatedAt = new Date().toISOString();
  const idx = allProjects.findIndex((p) => p.id === appData.id);
  // Never resurrect a project that is no longer in the list (e.g. just deleted):
  // every legitimate new project is pushed to allProjects before it is loaded.
  if (idx === -1) return false;
  allProjects[idx] = JSON.parse(JSON.stringify(appData));
  const ok = adapter.saveProjects(allProjects);
  if (!ok && showErrorToast) showToast('تعذّر الحفظ: مساحة التخزين المحلية ممتلئة أو غير متاحة', 'error');
  return ok;
}

let autosaveTimer = null;
function scheduleAutosave() {
  setSaveStatus('جاري الحفظ...');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    syncTextFieldsFromUI();
    if (persistCurrent(true)) {
      const t = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      setSaveStatus(`تم الحفظ تلقائيًا ${t}`);
    } else {
      setSaveStatus('تعذّر الحفظ التلقائي');
    }
  }, 500);
}

function syncTextFieldsFromUI() {
  if (!appData) return;
  TEXT_FIELDS.forEach((f) => { if ($(f)) appData[f] = $(f).value; });
}

// --- Projects --------------------------------------------------------------
function initProjects() {
  allProjects = adapter.loadProjects();
  if (!allProjects.length) {
    const first = createEmptyProject('المشروع الأول');
    allProjects = [first];
    adapter.saveProjects(allProjects);
    loadProject(first.id);
    return;
  }
  const lastId = adapter.loadLastProjectId();
  const initial = allProjects.find((p) => p.id === lastId) || allProjects[0];
  loadProject(initial.id);
}

function loadProject(id) {
  const project = allProjects.find((p) => p.id === id);
  if (!project) return;
  appData = normalizeProject(JSON.parse(JSON.stringify(project)));
  adapter.saveLastProjectId(id);

  $('currentProjectName').textContent = appData.projectName;
  $('currentProjectName').classList.remove('hidden');
  TEXT_FIELDS.forEach((f) => { if ($(f)) $(f).value = appData[f] || ''; });

  renderKeywords();
  if (appData.lastKwAnalysis) {
    $('targetAnalysisKw').value = appData.lastKwAnalysis.keyword || '';
    renderKwAnalysisData(appData.lastKwAnalysis);
  } else {
    $('targetAnalysisKw').value = '';
    $('kwAnalysisResults').classList.add('hidden');
    $('kwAnalysisResults').classList.remove('grid');
  }
  renderKwAnalysisAddButton();
}

function flushAndSwitch(id) {
  if (appData && appData.id !== id) {
    syncTextFieldsFromUI();
    syncKeywordsFromUI();
    persistCurrent(false);
  }
  loadProject(id);
}

function openProject(id) {
  flushAndSwitch(id);
  closeModal('projectsModal');
  showToast(`تم فتح: ${appData.projectName}`);
}

function createNewProject(defaultName, { promptUser = true } = {}) {
  let name = defaultName;
  if (promptUser) {
    name = prompt('أدخل اسم المشروع الجديد:', defaultName || `مشروع جديد ${allProjects.length + 1}`);
    if (!name) return;
  }
  if (appData) { syncTextFieldsFromUI(); persistCurrent(false); }
  const fresh = createEmptyProject(name);
  allProjects.push(fresh);
  adapter.saveProjects(allProjects);
  loadProject(fresh.id);
  closeModal('projectsModal');
  showToast('تم إنشاء مساحة عمل جديدة بنجاح');
}

function deleteProject(id) {
  const target = allProjects.find((p) => p.id === id);
  if (!target) return;
  if (!confirm(`هل أنت متأكد من حذف مشروع «${target.projectName}» نهائيًا؟ لا يمكن التراجع عن هذا الإجراء!`)) return;
  const wasActive = appData && appData.id === id;
  allProjects = allProjects.filter((p) => p.id !== id);
  adapter.saveProjects(allProjects);
  showToast('تم حذف المشروع للأبد');
  if (wasActive) {
    if (allProjects.length) loadProject(allProjects[0].id);
    else createNewProject('مشروع جديد', { promptUser: false });
  }
  openProjectsModal();
}

// --- Projects modal ----------------------------------------------------------
function openProjectsModal() {
  renderProjectsList($('projectsList'), allProjects, appData?.id, { onOpen: openProject, onDelete: deleteProject });
  openModal('projectsModal');
}

// --- AI settings ---------------------------------------------------------------
function toggleAiFields() {
  const provider = $('aiProvider').value;
  $('openaiFields').classList.toggle('hidden', provider !== 'openai');
  $('geminiFields').classList.toggle('hidden', provider === 'openai');
}

function readAiSettingsFromForm() {
  const provider = $('aiProvider').value;
  return {
    provider,
    apiKey: $('aiApiKey').value.trim(),
    baseUrl: provider === 'openai' ? ($('aiBaseUrl').value.trim() || 'https://api.openai.com/v1') : aiConfig.baseUrl,
    modelName: provider === 'openai'
      ? ($('aiModelName').value.trim() || 'gpt-4o-mini')
      : ($('geminiModelName').value.trim() || 'gemini-3.5-flash-lite'),
  };
}

function openAiSettings() {
  $('aiProvider').value = aiConfig.provider;
  $('aiApiKey').value = aiConfig.apiKey || '';
  $('aiBaseUrl').value = aiConfig.baseUrl;
  if (aiConfig.provider === 'openai') $('aiModelName').value = aiConfig.modelName;
  else $('geminiModelName').value = aiConfig.modelName || 'gemini-3.5-flash-lite';
  $('testConnectionResult').textContent = '';
  toggleAiFields();
  openModal('aiSettingsModal');
}

function saveAiSettings() {
  aiConfig = readAiSettingsFromForm();
  adapter.saveAiConfig(aiConfig);
  closeModal('aiSettingsModal');
  showToast('تم حفظ إعدادات الذكاء الاصطناعي بنجاح');
}

// --- Tabs ----------------------------------------------------------------------
function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach((t) => t.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach((b) => {
    const active = b.dataset.tab === tabId;
    b.classList.toggle('border-blue-600', active);
    b.classList.toggle('text-blue-600', active);
    b.classList.toggle('font-bold', active);
    b.classList.toggle('border-transparent', !active);
    b.classList.toggle('text-slate-500', !active);
  });
  $(tabId).classList.add('active');
}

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

function syncKeywordsFromUI() {
  if (!appData) return;
  const rows = document.querySelectorAll('#keywordTableBody tr');
  appData.keywords = [...rows].map((row) => {
    const c = row.querySelectorAll('input, select');
    return normalizeKeyword({
      topic: c[0]?.value, keyword: c[1]?.value, intent: c[2]?.value,
      status: c[3]?.value, priority: c[4]?.value, volume: c[5]?.value,
      difficulty: c[6]?.value, type: c[7]?.value, url: c[8]?.value, notes: c[9]?.value,
    });
  });
}

function applyKeywordFilters() {
  if (!appData) return;
  const visible = new Set(filterKeywords(appData.keywords, {
    query: $('kwSearch')?.value || '',
    intent: $('kwIntentFilter')?.value || '',
    status: $('kwStatusFilter')?.value || '',
  }));
  document.querySelectorAll('#keywordTableBody tr').forEach((row, i) => {
    row.hidden = !visible.has(appData.keywords[i]);
  });
}

function renderKeywords() {
  const tbody = $('keywordTableBody');
  if (!tbody || !appData) return;
  tbody.replaceChildren();
  const list = appData.keywords.length ? appData.keywords : [normalizeKeyword({})];
  list.forEach((kw) => tbody.appendChild(buildKeywordRow(kw)));
  applyKeywordFilters();
}

function insertKeywords(candidates, { announceSkipped = false } = {}) {
  if (!appData) return { added: 0, skipped: 0 };
  syncKeywordsFromUI();
  const accepted = [];
  let skipped = 0;
  candidates.forEach((raw) => {
    const kw = normalizeKeyword(raw);
    if (!normText(kw.keyword)) { skipped++; return; }
    if (isDuplicate(appData.keywords, kw) || accepted.some((a) => isDuplicate([a], kw))) { skipped++; return; }
    accepted.push(kw);
  });
  [...accepted].reverse().forEach((kw) => appData.keywords.unshift(kw));
  if (accepted.length) {
    renderKeywords();
    scheduleAutosave();
  }
  if (skipped && announceSkipped) showToast(`تم تخطي ${skipped} كلمة مكررة أو فارغة`, 'error');
  return { added: accepted.length, skipped };
}

function addManualKeywordRow() {
  if (!appData) return;
  syncKeywordsFromUI();
  appData.keywords.unshift(normalizeKeyword({}));
  renderKeywords();
  scheduleAutosave();
  $('keywordTableBody')?.querySelector('tr input')?.focus();
}

// --- Keyword analysis display (full AI logic in Task 4) -------------------------
function renderKwAnalysisData(data) {
  const box = $('kwAnalysisResults');
  box.classList.remove('hidden');
  box.classList.add('grid');
  $('kwIntentRes').textContent = data.intent || '-';
  $('kwVolumeRes').textContent = data.volume || '-';
  $('kwDifficultyRes').textContent = data.difficulty || '-';
  $('kwCompetitorsRes').textContent = data.competitors || '-';
  $('kwOpportunityRes').textContent = data.opportunity || '-';
  renderKwAnalysisAddButton();
}

function renderKwAnalysisAddButton() {
  const btn = $('btn-add-to-map');
  if (!btn) return;
  const show = !!appData?.lastKwAnalysis;
  btn.classList.toggle('hidden', !show);
  btn.classList.toggle('inline-flex', show);
}

// --- AI actions -------------------------------------------------------------------
function handleAiError(err) {
  console.error(err);
  if (err?.code === 'MISSING_API_KEY') {
    showToast('تنبيه: يرجى إعداد مفتاح الـ API من «إعدادات الذكاء الاصطناعي» أولًا!', 'error');
    openAiSettings();
    return;
  }
  if (err?.code === 'TIMEOUT') {
    showToast(`${err.message} — لم يصل رد من المزود. جرّب مجددًا أو اختر نموذجًا أسرع من «إعدادات الذكاء الاصطناعي».`, 'error');
    return;
  }
  const provider = aiConfig.provider === 'gemini' ? 'Gemini' : 'الـ API';
  const status = err?.status ? ` (HTTP ${err.status})` : '';
  showToast(`تعذّر الاتصال بـ ${provider}${status}. راجع الإعدادات وحاول مجددًا.`, 'error');
}

async function withBusyButton(btn, loadingText, fn) {
  if (!btn) return fn();
  const original = btn.innerHTML;
  btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${loadingText}`;
  btn.disabled = true;
  btn.classList.add('opacity-75', 'cursor-not-allowed');
  try {
    return await fn();
  } finally {
    btn.innerHTML = original;
    btn.disabled = false;
    btn.classList.remove('opacity-75', 'cursor-not-allowed');
  }
}

function safeIntent(v) {
  const s = String(v || '').toLowerCase();
  if (s.includes('commer') || s.includes('تجاري') || s.includes('مقارنة')) return 'Commercial';
  if (s.includes('trans') || s.includes('شراء') || s.includes('معاملة')) return 'Transactional';
  return 'Informational';
}

function safeUrl(u) {
  const url = String(u || '').trim();
  if (!url) return '/';
  if (/^https?:\/\//i.test(url)) return url;
  return url.startsWith('/') ? url : `/${url}`;
}

function projectContext(includePainpoints = false) {
  const lines = [];
  if (appData.businessIdea) lines.push(`- المجال: ${appData.businessIdea}`);
  if (appData.products) lines.push(`- المنتجات/الخدمات: ${appData.products}`);
  if (appData.audience) lines.push(`- الجمهور: ${appData.audience}`);
  if (includePainpoints && appData.painpoints) lines.push(`- المشاكل/نقاط الألم: ${appData.painpoints}`);
  return lines.length ? `${includePainpoints ? 'بيانات المشروع' : 'السياق العام للمشروع'}:\n${lines.join('\n')}\n` : '';
}

const KEYWORD_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      topic: { type: 'STRING', description: 'الموضوع الرئيسي (Topic Cluster)' },
      keyword: { type: 'STRING', description: 'الكلمة المفتاحية المستهدفة (Target Keyword)' },
      intent: { type: 'STRING', description: 'نية البحث (Informational, Commercial, Transactional)' },
      type: { type: 'STRING', description: 'نوع المحتوى (Pillar Page, Blog Post, Service Page, Tool, etc)' },
      url: { type: 'STRING', description: 'الرابط المستهدف (مثال: /service-name)' },
    },
  },
};

function announceInsert(result, successText) {
  if (result.added) {
    showToast(result.skipped ? `${successText} (تم تخطي ${result.skipped} مكررة/فارغة)` : successText);
  } else {
    showToast('لم تتم إضافة أي كلمات: كلها مكررة أو فارغة', 'error');
  }
}

async function analyzeWithAI() {
  const idea = $('businessIdea').value.trim();
  const url = $('businessUrl').value.trim();
  if (!idea && !url) { showToast('الرجاء إدخال فكرة المشروع أو رابط الموقع على الأقل', 'error'); return; }
  await withBusyButton($('btn-analyze'), 'جاري تحليل البزنس...', async () => {
    try {
      const data = await fetchAI(
        `قم بتحليل المشروع التالي:\nالفكرة/النشاط: ${idea}\nرابط الموقع: ${url}\n\nاستخرج المنتجات، الجمهور، ومشاكلهم. ثم قدم نصائح SEO مقسمة إلى: مهمة جدا، متوسطة، واختيارية. باللغة العربية.`,
        'أنت خبير SEO وتسويق رقمي واستراتيجي محتوى. مهمتك تحليل المشاريع بدقة واستخراج تفاصيلها الأساسية.',
        {
          type: 'OBJECT',
          properties: {
            products: { type: 'STRING', description: 'تفصيل للمنتجات أو الخدمات الأساسية' },
            audience: { type: 'STRING', description: 'وصف دقيق للجمهور المستهدف' },
            painpoints: { type: 'STRING', description: 'أبرز المشاكل والأسئلة (Pain points)' },
            adviceImportant: { type: 'STRING', description: 'نصائح SEO حرجة واستراتيجية لا غنى عنها' },
            adviceMedium: { type: 'STRING', description: 'نصائح متوسطة لزيادة الفعالية' },
            adviceOptional: { type: 'STRING', description: 'أفكار للتميز عن المنافسين' },
          },
        },
        aiConfig,
      );
      const analysisFields = ['products', 'audience', 'painpoints', 'adviceImportant', 'adviceMedium', 'adviceOptional'];
      const currentVals = Object.fromEntries(analysisFields.map((f) => [f, $(f).value]));
      const merged = mergeDefinedStrings(currentVals, data, analysisFields);
      analysisFields.forEach((f) => { $(f).value = merged[f] ?? ''; });
      syncTextFieldsFromUI();
      syncKeywordsFromUI();
      persistCurrent(true);
      showToast('تم التحليل بنجاح! راجع النتائج.');
    } catch (err) { handleAiError(err); }
  });
}

async function generateKeywordsAI() {
  syncTextFieldsFromUI(); syncKeywordsFromUI();
  const topic = $('aiKeywordTopic').value.trim();
  if (!topic) { showToast('الرجاء إدخال الموضوع المراد توليد الكلمات له', 'error'); return; }
  await withBusyButton($('btn-generate-kw'), 'جاري التوليد...', async () => {
    try {
      const keywords = await fetchAI(
        `${projectContext()}\nبناءً على السياق السابق، قم بتوليد خريطة كلمات (5 كلمات مفتاحية ممتازة ومتنوعة النية) للموضوع التالي: "${topic}".\nتأكد من تحديد نية البحث (Informational أو Commercial أو Transactional)، ونوع الصفحة المقترح، ورابط URL قصير ومناسب (باللغة الإنجليزية للرابط). الكلمة المفتاحية تكون غالبا باللغة العربية.`,
        'أنت خبير SEO مخضرم متخصص في Keyword Research و Content Mapping. لا تعطي كلمات عشوائية بل اختر كلمات لها قيمة تجارية ونية بحث واضحة.',
        KEYWORD_SCHEMA,
        aiConfig,
      );
      const mapped = (Array.isArray(keywords) ? keywords : []).map((kw) => ({
        topic: kw.topic || topic, keyword: kw.keyword || '', intent: safeIntent(kw.intent),
        type: kw.type || '', url: safeUrl(kw.url),
      }));
      announceInsert(insertKeywords(mapped), 'تمت إضافة الكلمات للخريطة بنجاح!');
      $('aiKeywordTopic').value = '';
    } catch (err) { handleAiError(err); }
  });
}

async function suggestLongTailAI() {
  syncTextFieldsFromUI(); syncKeywordsFromUI();
  if (!appData.businessIdea && !appData.products && !appData.audience) {
    showToast('الرجاء إدخال تفاصيل المشروع في تبويب «تحليل البزنس» أولًا لاكتشاف الكلمات المناسبة.', 'error');
    switchTab('analysis');
    return;
  }
  await withBusyButton($('btn-suggest-longtail'), 'جاري التنقيب عن الكلمات الطويلة...', async () => {
    try {
      const keywords = await fetchAI(
        `${projectContext(true)}\nبناءً على هذه البيانات، استنتج واقترح 5 كلمات مفتاحية طويلة الذيل (Long-Tail) باللغة العربية. يجب أن تكون هذه الكلمات عبارة عن أسئلة محددة للعملاء أو استعلامات ذات نية شراء واضحة يبحثون عنها (Low competition, High intent). حدد النية ونوع المحتوى المناسب ورابط URL لكل كلمة.`,
        'أنت خبير SEO متخصص في اكتشاف الكلمات المفتاحية طويلة الذيل (Long-tail Keywords) التي تتميز بمنافسة منخفضة ومعدل تحويل عالي. ابحث عن فرص ذهبية (Content Gaps) تناسب هذا المشروع بدقة بناءً على جمهوره ونقاط ألمه.',
        KEYWORD_SCHEMA,
        aiConfig,
      );
      const mapped = (Array.isArray(keywords) ? keywords : []).map((kw) => ({
        topic: kw.topic || 'فرصة Long-Tail', keyword: kw.keyword || '', intent: safeIntent(kw.intent),
        type: kw.type || '', url: safeUrl(kw.url),
      }));
      announceInsert(insertKeywords(mapped), 'تم اكتشاف كلمات Long-Tail بنجاح!');
    } catch (err) { handleAiError(err); }
  });
}

async function analyzeSingleKeywordAI() {
  syncTextFieldsFromUI(); syncKeywordsFromUI();
  const kw = $('targetAnalysisKw').value.trim();
  if (!kw) { showToast('الرجاء إدخال الكلمة المفتاحية المراد تحليلها', 'error'); return; }
  await withBusyButton($('btn-analyze-kw'), 'جاري التحليل...', async () => {
    try {
      const result = await fetchAI(
        `${projectContext()}\nالرجاء تحليل هذه الكلمة المفتاحية بعمق: "${kw}"\n\nقم بتقديم التقديرات التالية:\n1. نية البحث (Intent).\n2. حجم البحث التقديري (مثال: عالي جداً فوق 10K، متوسط 1K-5K، منخفض Long-tail).\n3. صعوبة المنافسة (سهل، متوسط، صعب جداً) مع ذكر السبب باختصار.\n4. طبيعة المنافسين المتصدرين عادة (هل هي مواقع كبيرة مثل أمازون؟ منتديات؟ مدونات متخصصة؟).\n5. فرصة المحتوى (Content Gap): كيف يمكن لهذا المشروع التفوق عليهم؟ ما هي الزاوية المفقودة التي يجب التركيز عليها في المحتوى؟`,
        'أنت خبير SEO ومدير أدوات مثل Ahrefs و Semrush. مهمتك هي تحليل الكلمات المفتاحية بالنيابة عن المستخدم. لا يمكنك الوصول لبيانات حقيقية محدثة يومياً، لكن بناءً على تدريبك وفهمك لتركيبة الكلمات وسلوك البحث، ستقوم بتقديم تقديرات للكلمة المفتاحية في سياق المشروع المطلوب.',
        {
          type: 'OBJECT',
          properties: {
            intent: { type: 'STRING', description: 'نية البحث (معلوماتي، تجاري، الخ)' },
            volume: { type: 'STRING', description: 'حجم البحث التقديري (نصي)' },
            difficulty: { type: 'STRING', description: 'صعوبة الكلمة وسببها' },
            competitors: { type: 'STRING', description: 'وصف لنوعية المنافسين' },
            opportunity: { type: 'STRING', description: 'ثغرة المحتوى ونصيحة التفوق' },
          },
        },
        aiConfig,
      );
      appData.lastKwAnalysis = {
        keyword: kw, intent: result.intent, volume: result.volume,
        difficulty: result.difficulty, competitors: result.competitors, opportunity: result.opportunity,
      };
      renderKwAnalysisData(appData.lastKwAnalysis);
      persistCurrent(true);
      showToast('تم فحص الكلمة بنجاح!');
    } catch (err) { handleAiError(err); }
  });
}

function addAnalysisToMap() {
  const a = appData?.lastKwAnalysis;
  if (!a) return;
  const result = insertKeywords([{
    topic: '', keyword: a.keyword, intent: safeIntent(a.intent),
    volume: a.volume || '', difficulty: a.difficulty || '',
    type: '', url: '/', status: 'idea', priority: 'medium', notes: '',
  }], { announceSkipped: true });
  if (result.added) {
    showToast('أُضيفت الكلمة إلى الخريطة — أكمل الموضوع والرابط من الجدول');
    switchTab('mapping');
  }
}

async function runTestConnection() {
  const cfg = readAiSettingsFromForm();
  const out = $('testConnectionResult');
  await withBusyButton($('btn-test-connection'), 'جاري الاختبار...', async () => {
    const res = await testConnection(cfg);
    out.textContent = res.message;
    out.className = `text-sm font-bold me-auto ${res.ok ? 'text-emerald-600' : 'text-rose-600'}`;
    showToast(res.message, res.ok ? 'success' : 'error');
  });
}

// --- Import / export --------------------------------------------------------------
function syncAllFromUI() {
  syncTextFieldsFromUI();
  syncKeywordsFromUI();
}

function exportCSV() {
  syncAllFromUI();
  if (!appData.keywords.length) { showToast('لا يوجد كلمات لتصديرها', 'error'); return; }
  downloadFile(`SEO_Keywords_${appData.projectName}.csv`, serializeKeywordsCsv(appData.keywords), 'text/csv;charset=utf-8;');
  showToast('تم تصدير الجدول بصيغة CSV بنجاح');
}

function exportMarkdown() {
  syncAllFromUI();
  downloadFile(`SEO_Strategy_${appData.projectName}.md`, buildMarkdownReport(appData), 'text/markdown;charset=utf-8;');
  showToast('تم تصدير التقرير بصيغة Markdown بنجاح');
}

function exportJSON() {
  syncAllFromUI();
  downloadFile(`SEO_Project_${appData.projectName}.json`, exportProjectJson(appData), 'application/json;charset=utf-8;');
  showToast('تم تصدير النسخة الاحتياطية JSON بنجاح');
}

async function importCsvFile(file) {
  if (!file || !appData) return;
  try {
    const parsed = parseKeywordsCsv(await file.text());
    const result = insertKeywords(parsed.keywords);
    const skipped = parsed.skipped + result.skipped;
    showToast(`استيراد CSV: أُضيف ${result.added}، تُخطي ${skipped}${parsed.warnings ? `، منها ${parsed.warnings} تحذير نية غير معروفة` : ''}`, result.added ? 'success' : 'error');
  } catch (err) {
    showToast(err.message || 'تعذّر استيراد ملف CSV', 'error');
  }
}

async function importJsonFile(file) {
  if (!file) return;
  try {
    const parsed = parseProjectJson(await file.text());
    syncAllFromUI();
    persistCurrent(false);
    let name = parsed.projectName || 'مشروع مستورد';
    if (allProjects.some((p) => p.projectName === name)) {
      let i = 1;
      let candidate = `${name} (مستورد)`;
      while (allProjects.some((p) => p.projectName === candidate)) { i++; candidate = `${name} (مستورد ${i})`; }
      name = candidate;
    }
    parsed.projectName = name;
    allProjects.push(parsed);
    adapter.saveProjects(allProjects);
    loadProject(parsed.id);
    showToast(`تم استيراد المشروع «${name}» كمشروع جديد`);
  } catch (err) {
    showToast(err.message || 'تعذّر استيراد ملف JSON', 'error');
  }
}

// --- Wiring ---------------------------------------------------------------------
function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  $('btn-open-projects').addEventListener('click', openProjectsModal);
  $('btn-close-projects').addEventListener('click', () => closeModal('projectsModal'));
  $('btn-create-project').addEventListener('click', () => createNewProject());

  $('btn-open-ai-settings').addEventListener('click', openAiSettings);
  $('btn-close-ai').addEventListener('click', () => closeModal('aiSettingsModal'));
  $('btn-cancel-ai').addEventListener('click', () => closeModal('aiSettingsModal'));
  $('btn-save-ai').addEventListener('click', saveAiSettings);
  $('btn-test-connection')?.addEventListener('click', runTestConnection);
  $('aiProvider').addEventListener('change', toggleAiFields);

  $('btn-analyze')?.addEventListener('click', analyzeWithAI);
  $('btn-generate-kw')?.addEventListener('click', generateKeywordsAI);
  $('btn-suggest-longtail')?.addEventListener('click', suggestLongTailAI);
  $('btn-analyze-kw')?.addEventListener('click', analyzeSingleKeywordAI);
  $('btn-add-to-map')?.addEventListener('click', addAnalysisToMap);

  $('btn-export-csv')?.addEventListener('click', exportCSV);
  $('btn-export-md')?.addEventListener('click', exportMarkdown);
  $('btn-export-json')?.addEventListener('click', exportJSON);
  $('importCsvFile')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    importCsvFile(f);
  });
  $('importJsonFile')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    importJsonFile(f);
  });

  $('btn-save').addEventListener('click', () => {
    syncTextFieldsFromUI();
    syncKeywordsFromUI();
    if (persistCurrent(true)) {
      setSaveStatus('تم الحفظ');
      showToast('تم حفظ المشروع بنجاح');
    }
  });

  TEXT_FIELDS.forEach((f) => {
    const input = $(f);
    if (input) input.addEventListener('input', scheduleAutosave);
  });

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

  bindDisplayPanel();
  initEscapeToCloseModals();
}

initDisplaySettings();
bindEvents();
initProjects();

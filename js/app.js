import { createEmptyProject, normalizeProject } from './state.js';
import { serializeKeywordsCsv, serializeKeywordsXlsx, parseKeywordsCsv, parseGscCsv, mergeGscMetrics, unzipCsvEntries, findGscQueriesEntry, exportProjectJson, parseProjectJson, downloadFile, buildMarkdownReport } from './export.js';
import { renderProjectsList } from './projects.js';
import { showToast, openModal, closeModal, initEscapeToCloseModals, setSaveStatus } from './ui.js';
import { initDisplaySettings, bindDisplayPanel } from './display.js';
import { store, TEXT_FIELDS, persistCurrent, scheduleAutosave, syncTextFieldsFromUI } from './store.js';
import { renderKeywords, syncKeywordsFromUI, insertKeywords, bindKeywordTableEvents } from './keywordsTable.js';
import { initAiActions } from './aiActions.js';

const $ = (id) => document.getElementById(id);
// --- Projects --------------------------------------------------------------
async function initProjects() {
  await store.projects.ready;
  store.allProjects = store.projects.loadProjects();
  if (!store.allProjects.length) {
    const first = createEmptyProject('المشروع الأول');
    store.allProjects = [first];
    store.projects.saveProjects(store.allProjects);
    loadProject(first.id);
    return;
  }
  const lastId = store.adapter.loadLastProjectId();
  const initial = store.allProjects.find((p) => p.id === lastId) || store.allProjects[0];
  loadProject(initial.id);
}

function loadProject(id) {
  const project = store.allProjects.find((p) => p.id === id);
  if (!project) return;
  store.appData = normalizeProject(JSON.parse(JSON.stringify(project)));
  store.adapter.saveLastProjectId(id);

  $('currentProjectName').textContent = store.appData.projectName;
  $('currentProjectName').classList.remove('hidden');
  TEXT_FIELDS.forEach((f) => { if ($(f)) $(f).value = store.appData[f] || ''; });

  renderKeywords();
  if (store.appData.lastKwAnalysis) {
    $('targetAnalysisKw').value = store.appData.lastKwAnalysis.keyword || '';
    renderKwAnalysisData(store.appData.lastKwAnalysis);
  } else {
    $('targetAnalysisKw').value = '';
    $('kwAnalysisResults').classList.add('hidden');
    $('kwAnalysisResults').classList.remove('grid');
  }
  renderKwAnalysisAddButton();
}

function flushAndSwitch(id) {
  if (store.appData && store.appData.id !== id) {
    syncTextFieldsFromUI();
    syncKeywordsFromUI();
    persistCurrent(false);
  }
  loadProject(id);
}

function openProject(id) {
  flushAndSwitch(id);
  closeModal('projectsModal');
  showToast(`تم فتح: ${store.appData.projectName}`);
}

function createNewProject(defaultName, { promptUser = true } = {}) {
  let name = defaultName;
  if (promptUser) {
    name = prompt('أدخل اسم المشروع الجديد:', defaultName || `مشروع جديد ${store.allProjects.length + 1}`);
    if (!name) return;
  }
  if (store.appData) { syncTextFieldsFromUI(); persistCurrent(false); }
  const fresh = createEmptyProject(name);
  store.allProjects.push(fresh);
  store.projects.saveProjects(store.allProjects);
  loadProject(fresh.id);
  closeModal('projectsModal');
  showToast('تم إنشاء مساحة عمل جديدة بنجاح');
}

function deleteProject(id) {
  const target = store.allProjects.find((p) => p.id === id);
  if (!target) return;
  if (!confirm(`هل أنت متأكد من حذف مشروع «${target.projectName}» نهائيًا؟ لا يمكن التراجع عن هذا الإجراء!`)) return;
  const wasActive = store.appData && store.appData.id === id;
  store.allProjects = store.allProjects.filter((p) => p.id !== id);
  store.projects.saveProjects(store.allProjects);
  showToast('تم حذف المشروع للأبد');
  if (wasActive) {
    if (store.allProjects.length) loadProject(store.allProjects[0].id);
    else createNewProject('مشروع جديد', { promptUser: false });
  }
  openProjectsModal();
}

// --- Projects modal ----------------------------------------------------------
function openProjectsModal() {
  renderProjectsList($('projectsList'), store.allProjects, store.appData?.id, { onOpen: openProject, onDelete: deleteProject });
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
    baseUrl: provider === 'openai' ? ($('aiBaseUrl').value.trim() || 'https://api.openai.com/v1') : store.aiConfig.baseUrl,
    modelName: provider === 'openai'
      ? ($('aiModelName').value.trim() || 'gpt-4o-mini')
      : ($('geminiModelName').value.trim() || 'gemini-3.5-flash-lite'),
  };
}

function openAiSettings() {
  $('aiProvider').value = store.aiConfig.provider;
  $('aiApiKey').value = store.aiConfig.apiKey || '';
  $('aiBaseUrl').value = store.aiConfig.baseUrl;
  if (store.aiConfig.provider === 'openai') $('aiModelName').value = store.aiConfig.modelName;
  else $('geminiModelName').value = store.aiConfig.modelName || 'gemini-3.5-flash-lite';
  $('testConnectionResult').textContent = '';
  toggleAiFields();
  openModal('aiSettingsModal');
}

function saveAiSettings() {
  store.aiConfig = readAiSettingsFromForm();
  store.adapter.saveAiConfig(store.aiConfig);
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
  const show = !!store.appData?.lastKwAnalysis;
  btn.classList.toggle('hidden', !show);
  btn.classList.toggle('inline-flex', show);
}

// --- Import / export --------------------------------------------------------------
function syncAllFromUI() {
  syncTextFieldsFromUI();
  syncKeywordsFromUI();
}

function exportXLSX() {
  syncAllFromUI();
  if (!store.appData.keywords.length) { showToast('لا يوجد كلمات لتصديرها', 'error'); return; }
  downloadFile(`SEO_Keywords_${store.appData.projectName}.xlsx`, serializeKeywordsXlsx(store.appData.keywords), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  showToast('تم تصدير الجدول بصيغة Excel (XLSX) بنجاح');
}

function exportCSV() {
  syncAllFromUI();
  if (!store.appData.keywords.length) { showToast('لا يوجد كلمات لتصديرها', 'error'); return; }
  downloadFile(`SEO_Keywords_${store.appData.projectName}.csv`, serializeKeywordsCsv(store.appData.keywords), 'text/csv;charset=utf-8;');
  showToast('تم تصدير الجدول بصيغة CSV بنجاح');
}

function exportMarkdown() {
  syncAllFromUI();
  downloadFile(`SEO_Strategy_${store.appData.projectName}.md`, buildMarkdownReport(store.appData), 'text/markdown;charset=utf-8;');
  showToast('تم تصدير التقرير بصيغة Markdown بنجاح');
}

function exportJSON() {
  syncAllFromUI();
  downloadFile(`SEO_Project_${store.appData.projectName}.json`, exportProjectJson(store.appData), 'application/json;charset=utf-8;');
  showToast('تم تصدير النسخة الاحتياطية JSON بنجاح');
}

async function importCsvFile(file) {
  if (!file || !store.appData) return;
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
    if (store.allProjects.some((p) => p.projectName === name)) {
      let i = 1;
      let candidate = `${name} (مستورد)`;
      while (store.allProjects.some((p) => p.projectName === candidate)) { i++; candidate = `${name} (مستورد ${i})`; }
      name = candidate;
    }
    parsed.projectName = name;
    store.allProjects.push(parsed);
    store.projects.saveProjects(store.allProjects);
    loadProject(parsed.id);
    showToast(`تم استيراد المشروع «${name}» كمشروع جديد`);
  } catch (err) {
    showToast(err.message || 'تعذّر استيراد ملف JSON', 'error');
  }
}

async function importGscFile(file) {
  if (!file || !store.appData) return;
  try {
    let text;
    if (/\.zip$/i.test(file.name) || file.type === 'application/zip' || file.type === 'application/x-zip-compressed') {
      const entries = await unzipCsvEntries(new Uint8Array(await file.arrayBuffer()));
      text = findGscQueriesEntry(entries).text;
    } else {
      text = await file.text();
    }
    const parsed = parseGscCsv(text);
    syncKeywordsFromUI();
    const updatedAt = new Date().toISOString().slice(0, 10);
    const merged = mergeGscMetrics(store.appData.keywords, parsed.rows, updatedAt);
    store.appData.keywords = merged.keywords;
    renderKeywords();

    let added = 0;
    if (merged.unmatched.length) {
      const top = merged.unmatched.slice(0, 20);
      const wantsAdd = confirm(
        `وُجدت ${merged.unmatched.length} كلمة من بحث جوجل غير موجودة في الخريطة.\n`
        + `إضافة أعلى ${top.length} حسب النقرات كصفوف جديدة (فرص Search Console)؟`
      );
      if (wantsAdd) {
        const result = insertKeywords(top.map((r) => ({
          topic: 'فرصة Search Console', keyword: r.query, intent: 'Informational',
          status: 'idea', priority: r.clicks >= 10 ? 'high' : 'medium',
          volume: '', difficulty: '', type: '', url: '/',
          notes: `GSC: ${r.clicks} نقرة • ${r.impressions} ظهور • CTR ${r.ctr}% • ترتيب ${r.position}`,
          gscClicks: r.clicks, gscImpressions: r.impressions, gscCtr: r.ctr,
          gscPosition: r.position, gscUpdatedAt: updatedAt,
        })));
        added = result.added;
      }
    }
    persistCurrent(false);
    showToast(
      `استيراد Search Console: طابَق ${merged.matchedQueries}، أُضيف جديد ${added}، تُخطي ${parsed.skipped}`,
      merged.matchedQueries || added ? 'success' : 'error',
    );
  } catch (err) {
    showToast(err.message || 'تعذّر استيراد ملف Search Console', 'error');
  }
}

const { analyzeWithAI, generateKeywordsAI, suggestLongTailAI, analyzeSingleKeywordAI, addAnalysisToMap, runTestConnection } = initAiActions({ openAiSettings, switchTab, renderKwAnalysisData, readAiSettingsFromForm, insertKeywords });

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

  $('btn-export-xlsx')?.addEventListener('click', exportXLSX);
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
  $('importGscFile')?.addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    importGscFile(f);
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

  bindKeywordTableEvents();
  bindDisplayPanel();
  initEscapeToCloseModals();
}

initDisplaySettings();
bindEvents();
await initProjects();

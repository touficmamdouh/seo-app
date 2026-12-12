import { mergeDefinedStrings } from './state.js';
import { fetchAI, testConnection } from './ai.js';
import { store, persistCurrent, syncTextFieldsFromUI } from './store.js';
import { syncKeywordsFromUI } from './keywordsTable.js';
import { showToast, withBusyButton } from './ui.js';

const $ = (id) => document.getElementById(id);

let ctx;

// --- AI actions -------------------------------------------------------------------
function handleAiError(err) {
  console.error(err);
  if (err?.code === 'MISSING_API_KEY') {
    showToast('تنبيه: يرجى إعداد مفتاح الـ API من «إعدادات الذكاء الاصطناعي» أولًا!', 'error');
    ctx.openAiSettings();
    return;
  }
  if (err?.code === 'TIMEOUT') {
    showToast(`${err.message} — لم يصل رد من المزود. جرّب مجددًا أو اختر نموذجًا أسرع من «إعدادات الذكاء الاصطناعي».`, 'error');
    return;
  }
  const provider = store.aiConfig.provider === 'gemini' ? 'Gemini' : 'الـ API';
  const status = err?.status ? ` (HTTP ${err.status})` : '';
  showToast(`تعذّر الاتصال بـ ${provider}${status}. راجع الإعدادات وحاول مجددًا.`, 'error');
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
  if (store.appData.businessIdea) lines.push(`- المجال: ${store.appData.businessIdea}`);
  if (store.appData.products) lines.push(`- المنتجات/الخدمات: ${store.appData.products}`);
  if (store.appData.audience) lines.push(`- الجمهور: ${store.appData.audience}`);
  if (includePainpoints && store.appData.painpoints) lines.push(`- المشاكل/نقاط الألم: ${store.appData.painpoints}`);
  if (store.appData.targetCountry) lines.push(`- الدولة المستهدفة: ${store.appData.targetCountry}`);
  if (store.appData.dialect) lines.push(`- اللهجة أو الأسلوب اللغوي المطلوب: ${store.appData.dialect} — اجعل صياغة الكلمات والمحتوى مناسبة لها`);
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
        `قم بتحليل المشروع التالي:\nالفكرة/النشاط: ${idea}\nرابط الموقع: ${url}\n${$('targetCountry')?.value.trim() ? `الدولة المستهدفة: ${$('targetCountry').value.trim()}\n` : ''}${$('dialect')?.value.trim() ? `اللهجة أو الأسلوب اللغوي المطلوب: ${$('dialect').value.trim()}\n` : ''}\nاستخرج المنتجات، الجمهور، ومشاكلهم. ثم قدم نصائح SEO مقسمة إلى: مهمة جدا، متوسطة، واختيارية. باللغة العربية مع مراعاة الدولة واللهجة المذكورتين إن وُجدتا.`,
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
        store.aiConfig,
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
        store.aiConfig,
      );
      const mapped = (Array.isArray(keywords) ? keywords : []).map((kw) => ({
        topic: kw.topic || topic, keyword: kw.keyword || '', intent: safeIntent(kw.intent),
        type: kw.type || '', url: safeUrl(kw.url),
      }));
      announceInsert(ctx.insertKeywords(mapped), 'تمت إضافة الكلمات للخريطة بنجاح!');
      $('aiKeywordTopic').value = '';
    } catch (err) { handleAiError(err); }
  });
}

async function suggestLongTailAI() {
  syncTextFieldsFromUI(); syncKeywordsFromUI();
  if (!store.appData.businessIdea && !store.appData.products && !store.appData.audience) {
    showToast('الرجاء إدخال تفاصيل المشروع في تبويب «تحليل البزنس» أولًا لاكتشاف الكلمات المناسبة.', 'error');
    ctx.switchTab('analysis');
    return;
  }
  await withBusyButton($('btn-suggest-longtail'), 'جاري التنقيب عن الكلمات الطويلة...', async () => {
    try {
      const keywords = await fetchAI(
        `${projectContext(true)}\nبناءً على هذه البيانات، استنتج واقترح 5 كلمات مفتاحية طويلة الذيل (Long-Tail) باللغة العربية. يجب أن تكون هذه الكلمات عبارة عن أسئلة محددة للعملاء أو استعلامات ذات نية شراء واضحة يبحثون عنها (Low competition, High intent). حدد النية ونوع المحتوى المناسب ورابط URL لكل كلمة.`,
        'أنت خبير SEO متخصص في اكتشاف الكلمات المفتاحية طويلة الذيل (Long-tail Keywords) التي تتميز بمنافسة منخفضة ومعدل تحويل عالي. ابحث عن فرص ذهبية (Content Gaps) تناسب هذا المشروع بدقة بناءً على جمهوره ونقاط ألمه.',
        KEYWORD_SCHEMA,
        store.aiConfig,
      );
      const mapped = (Array.isArray(keywords) ? keywords : []).map((kw) => ({
        topic: kw.topic || 'فرصة Long-Tail', keyword: kw.keyword || '', intent: safeIntent(kw.intent),
        type: kw.type || '', url: safeUrl(kw.url),
      }));
      announceInsert(ctx.insertKeywords(mapped), 'تم اكتشاف كلمات Long-Tail بنجاح!');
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
        store.aiConfig,
      );
      store.appData.lastKwAnalysis = {
        keyword: kw, intent: result.intent, volume: result.volume,
        difficulty: result.difficulty, competitors: result.competitors, opportunity: result.opportunity,
      };
      ctx.renderKwAnalysisData(store.appData.lastKwAnalysis);
      persistCurrent(true);
      showToast('تم فحص الكلمة بنجاح!');
    } catch (err) { handleAiError(err); }
  });
}

function addAnalysisToMap() {
  const a = store.appData?.lastKwAnalysis;
  if (!a) return;
  const result = ctx.insertKeywords([{
    topic: '', keyword: a.keyword, intent: safeIntent(a.intent),
    volume: a.volume || '', difficulty: a.difficulty || '',
    type: '', url: '/', status: 'idea', priority: 'medium', notes: '',
  }], { announceSkipped: true });
  if (result.added) {
    showToast('أُضيفت الكلمة إلى الخريطة — أكمل الموضوع والرابط من الجدول');
    ctx.switchTab('mapping');
  }
}

async function runTestConnection() {
  const cfg = ctx.readAiSettingsFromForm();
  const out = $('testConnectionResult');
  await withBusyButton($('btn-test-connection'), 'جاري الاختبار...', async () => {
    const res = await testConnection(cfg);
    out.textContent = res.message;
    out.className = `text-sm font-bold me-auto ${res.ok ? 'text-emerald-600' : 'text-rose-600'}`;
    showToast(res.message, res.ok ? 'success' : 'error');
  });
}


export function initAiActions(deps) {
  ctx = deps;
  return { analyzeWithAI, generateKeywordsAI, suggestLongTailAI, analyzeSingleKeywordAI, addAnalysisToMap, runTestConnection };
}

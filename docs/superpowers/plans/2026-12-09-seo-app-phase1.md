# SEO Strategy Hub Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** تحويل أحدث نسخة `seo_localhost (5).html` إلى تطبيق ويب ثابت منظم يعمل على `http://seoapp.test/` للاستخدام الشخصي، مع الحفظ التلقائي، وربط تحليل الكلمات بخريطتها، ومنع التكرار، والاستيراد والتصدير الكاملين، وإصلاح ثغرة XSS، واختبار اتصال الـ API — دون Backend أو إعادة تصميم بصرية.

**Architecture:** نفس واجهة وتبويبات النسخة (5) ولغة عربية RTL، لكن الكود مقسّم إلى `index.html` للبنية و`css/styles.css` وES Modules في `js/` بلا خطوة build وبلا تبعيات جديدة. طبقة تخزين واحدة (`storage.js`) تنفذ `localStorage` الآن خلف واجهة قابلة للتبديل لاحقًا بـ API عند النشر أونلاين. مصدر التطوير `/home/t8/seo-app/`، وخطوة نشر أخيرة تنسخ الملفات الثابتة إلى جذر موقع النطاق الحالي `/home/t8/www/seoapp.test/`.

**Tech Stack:** HTML/CSS/JS خالص (ES Modules)، Tailwind CDN وFont Awesome CDN كما في النسخة الأصلية، خط Cairo، `localStorage`، اختبارات Node المدمجة (`node --test`) للمنطق النقي، تحقق يدوي في المتصفح عبر `http://seoapp.test/`.

**Spec:** `docs/superpowers/specs/2026-12-09-seo-app-phase1-design.md`

## Global Constraints

- المصدر الوحيد للتطوير هو `seo_localhost (5).html`؛ لا يُحذف أي ملف قديم، تُنقل الثمانية HTML إلى `archive/legacy-html/`، وملف `seo-app.tar.gz` لا يُمسّ.
- التشغيل على أصل HTTP واحد `http://seoapp.test/` فقط (لا `file://`)؛ جذر Nginx الحالي للمجال هو `/home/t8/www/seoapp.test/`، فيُنسخ إليه الناتج الثابت في مهمة النشر الأخيرة.
- لا فريم وورك، لا خطوة build، لا تبعيات حزم جديدة.
- نفس مفاتيح التخزين: `seo_projects_v2` و`seo_last_project_id` و`seo_ai_config`؛ لا بيانات حقيقية حاليًا، والبداية الفارغة متوقعة، وتُنشأ مشاريع تجريبية للتحقق بعد البناء.
- النية تبقى `Informational`/`Commercial`/`Transactional`؛ الحالة `idea`/`planned`/`writing`/`published`؛ الأولوية `high`/`medium`/`low`.
- حجم البحث والصعوبة تقديرات نموذج ذكاء اصطناعي تُعرض كنص حر، لا بيانات حقيقية.
- مفتاح الـ API لا يدخل في أي ملف تصدير (CSV/JSON/Markdown).
- لا حذف تلقائي لأي تكرار قديم أو مكتوب داخل صف موجود؛ المنع عند حدود الإدخال فقط بهوية: كلمة مُطبّعة + رابط مُطبّع.
- المشروع ليس مستودع git؛ تنتهي كل مهمة بتحقق مشغّل بدل خطوة commit.
- كل القيم المعروضة من المستخدم أو الذكاء الاصطناعي تُبنى بـ `textContent`/DOM أو تُعقّم قبل `innerHTML` — صفر حقن HTML.

## Review Focus

- أول تشغيل على `http://seoapp.test/` بلا بيانات: يبدأ بمشروع افتراضي فارغ قابل للاستخدام، وبيانات `seo_projects_v2` الموجودة على نفس الأصل — إن وُجدت — تُقرأ وتُعرض كما هي.
- اسم مشروع أو كلمة فيها `<script>` أو اقتباسات: تُعرض كنص حرفي في القائمة والجدول والتقرير ولا تُنفذ ولا تكسر الصفحة.
- تكرار مكتوب يدويًا داخل صف قائم أو مخزن من نسخة أقدم: يبقى كما هو عند الحفظ التلقائي، ولا يُحذف ولا يُرتدّ نص المستخدم أثناء الكتابة.
- ملف CSV من Excel عربي بفاصلة منقوطة وBOM واقتباسات تحتوي فواصل: يُقرأ الأعمدة الصحيحة، والصفوف المشوّهة تُتخطى وتُعدّ في التنبيه بدل إدخال قمامة.
- مزود ذكاء اصطناعي بلا مفتاح أو نموذج محلي لا يدعم JSON: رسالة خطأ واضحة، والزر يعود مفعّلًا، ولا يُضاف أي صف جزئي للجدول.

---

## File Structure

- إنشاء: `index.html` — بنية النسخة (5) كاملة بلا أي `<script>` مدمج كبير وبلا `onclick` مدمج.
- إنشاء: `css/styles.css` — كتلة `<style>` الخاصة من النسخة (5) كما هي.
- إنشاء: `js/state.js` — ثوابت الحالة والأولوية، `createEmptyProject`، `normalizeProject`، `normalizeKeyword`، وافتراضيات الحقول الجديدة.
- إنشاء: `js/storage.js` — `createLocalStorageAdapter` واجهة `loadProjects/saveProjects/loadLastProjectId/saveLastProjectId/loadAiConfig/saveAiConfig`.
- إنشاء: `js/keywords.js` — تطبيع النصوص وهوية التكرار والبحث/الفلترة (منطق نقي قابل للاختبار).
- إنشاء: `js/export.js` — `serializeKeywordsCsv` و`parseKeywordsCsv` وتصدير/استيراد JSON وMarkdown وتنزيل الملفات.
- إنشاء: `js/ai.js` — `fetchGemini` و`fetchOpenAICompatible` و`fetchAI` و`testConnection` كما في النسخة (5) مع أخطاء أوضح.
- إنشاء: `js/ui.js` — `showToast` والتبويبات والنوافذ (Esc وتركيز أول حقل) ومؤشر حالة الحفظ.
- إنشاء: `js/projects.js` — إنشاء/فتح/حذف المشاريع وعرض القائمة ببناء DOM آمن.
- إنشاء: `js/app.js` — نقطة البداية: ربط كل الأحداث، وبناء صفوف الجدول، والحفظ التلقائي، ومنطق تحليل الكلمة و«إضافة إلى الخريطة».
- إنشاء: `tests/state.test.mjs` و`tests/keywords.test.mjs` و`tests/export.test.mjs` — اختبارات Node للمنطق النقي.
- إنشاء: `README.md` — التشغيل على `seoapp.test` وجهاز بديل، والحفظ والنسخ الاحتياطي، وتنبيه المفتاح، وأمر المزامنة للنشر.
- نقل: ملفات HTML الثمانية إلى `archive/legacy-html/` (محتوى `seo_localhost.html` مطابق لـ `(1)` لكن يُنقلان كلاهما باسمَيهما).

### Task 1: أرشفة النسخ القديمة وهيكل التطبيق الجديد

**Files:**
- Move: `seo.html`, `gemini-code-1789934585149.html`, `seo_localhost.html`, `seo_localhost (1).html` … `(5).html` → `archive/legacy-html/`
- Create: `index.html`, `css/styles.css`, `js/app.js` (نقطة دخول فارغة مؤقتًا تستورد بقية الوحدات عند وجودها)

**Interfaces:**
- Consumes: محتوى `seo_localhost (5).html` حرفيًا كمصدر للبنية والتنسيق.
- Produces: صفحة تعمل فارغة النطق عند `seoapp.test` بعد النشر المؤقت، ومرجع `archive/legacy-html/seo_localhost (5).html` للنسخ في المهام التالية.

- [ ] **Step 1: نقل كل ملفات HTML القديمة الثمانية إلى `archive/legacy-html/` وإثبات عددها**

أمر التحقق: `ls archive/legacy-html | wc -l` والمتوقع `8`، و`seo-app.tar.gz` ما زال في الجذر بلا مساس.

- [ ] **Step 2: استخراج بنية النسخة (5) إلى `index.html`**

نقل وسوم `<head>` والتنقل والتبويبات الثلاثة والنوافذ وحاوية التنبيهات كما هي، مع استبدال كل `onclick="..."` المدمج بـ `id`/سمة `data-action` واضحة لربطها لاحقًا من `app.js`، وإضافة أعمدة الحالة/الأولوية/الحجم/الصعوبة/الملاحظات إلى رأس جدول الكلمات وحقلي البحث والفلتر وزر «إضافة إلى الخريطة»، وزر اختبار الاتصال داخل نافذة إعدادات الذكاء الاصطناعي، وحقل حالة الحفظ بجوار زر الحفظ. سكربت الدخول الوحيد: `<script type="module" src="js/app.js">`.

- [ ] **Step 3: نقل كتلة `<style>` الخاصة إلى `css/styles.css` وربطها**

يبقى Tailwind CDN وFont Awesome وخط Cairo كما في الأصل.

- [ ] **Step 4: تحقق خادم**

تشغيل `python3 -m http.server 8765` داخل `seo-app/` ثم `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8765/` والمتوقع `200`، و`curl` لملف CSS والمتوقع `200`.

### Task 2: الحالة والتخزين والمشاريع والحفظ التلقائي الآمن

**Files:**
- Create: `js/state.js`, `js/storage.js`, `js/projects.js`, `js/ui.js`, `tests/state.test.mjs`
- Modify: `js/app.js`, `index.html` (عند الحاجة لمعرّفات)

**Interfaces:**
- Consumes: مفاتيح `seo_projects_v2` و`seo_last_project_id` و`seo_ai_config`.
- Produces:
  - `KEYWORD_STATUSES = ['idea','planned','writing','published']` و`KEYWORD_PRIORITIES = ['high','medium','low']` و`INTENTS = ['Informational','Commercial','Transactional']`
  - `createEmptyProject(name) -> project` بحقول النسخة (5) نفسها مضافًا: `id` فريد، `createdAt`/`updatedAt`، وصف كلمة افتراضي واحد بحقول جديدة فارغة.
  - `normalizeProject(raw) -> project` يملأ الغائب بالافتراضيات ويبقي كل قيمة موجودة؛ `normalizeKeyword(raw) -> keyword` بافتراضيات `status:'idea'`, `priority:'medium'`, `volume:''`, `difficulty:''`, `notes:''`.
  - `createLocalStorageAdapter()` يعيد `{ loadProjects(), saveProjects(list), loadLastProjectId(), saveLastProjectId(id), loadAiConfig(), saveAiConfig(cfg) }` مع JSON آمن عند فساد التخزين (قائمة فارغة بدل انهيار).
  - `showToast(message, type)` كما في الأصل، و`openModal(id)`/`closeModal(id)` يدعمان Esc وتركيز أول حقل.
  - رندر قائمة المشاريع عبر `document.createElement` و`textContent` فقط.

- [ ] **Step 1: كتابة اختبارات `state.test.mjs` الفاشلة أولًا**

حالات: مشروع قديم بلا حقول جديدة يُطبّع بافتراضيات كاملة ويحتفظ بقيمه؛ كلمة قديمة بلا `status` تصبح `idea`؛ كلمة بها قيم موجودة لا تتغير.

- [ ] **Step 2: تشغيل الاختبارات للتأكد من الفشل**

أمر: `node --test tests/state.test.mjs` والمتوقع فشل لعدم وجود الوحدة.

- [ ] **Step 3: تنفيذ `state.js` و`storage.js`**

ثوابت المفاتيح الثلاثة كما هي، والواجهة أعلاه حرفيًا، معالجة `JSON.parse` الفاسد بالقيم الافتراضية.

- [ ] **Step 4: تنفيذ `projects.js` و`ui.js` وربط `app.js`**

التهيئة تقرأ المشاريع وآخر مشروع مفتوح أو تنشئ «المشروع الأول» عند الخلو، والحفظ التلقائي بـ debounce قدره 500ms بعد أي `input` على حقول النموذج أو الجدول يكتب المشروع الحالي ويحدّث مؤشر «تم الحفظ» و`updatedAt`، مع بقاء زر الحفظ اليدوي. فتح مشروع آخر يجمع بيانات الواجهة الحالية قبل التبديل.

- [ ] **Step 5: تشغيل الاختبارات والتحقق في المتصفح**

`node --test tests/state.test.mjs` والمتوقع PASS؛ في المتصفح: إنشاء مشروع تجريبي باسم فيه `<script>alert(1)</script>` يُعرض حرفيًا في القائمة بلا تنفيذ، وتعديل حقل ثم إعادة تحميل على نفس الأصل يُبقي القيمة.

### Task 3: جدول الكلمات — أعمدة جديدة، منع تكرار، بحث وفلترة

**Files:**
- Create: `js/keywords.js`, `tests/keywords.test.mjs`
- Modify: `js/app.js`, `index.html`

**Interfaces:**
- Consumes: `normalizeKeyword` من `state.js`.
- Produces:
  - `normText(s) -> string` (قص الأطراف، دمج المسافات، تصغير الأحرف)
  - `keywordIdentity(kw) -> string` بصيغة `normText(keyword) + '\n' + normText(url)` بعد إزالة شرطة `/` الأخيرة من الرابط.
  - `isDuplicate(keywords, candidate, ignoreIndex = -1) -> boolean`
  - `filterKeywords(keywords, { query = '', intent = '', status = '' }) -> keyword[]` مطابقة نصية على الموضوع والكلمة والرابط والملاحظات.

- [ ] **Step 1: كتابة اختبارات `keywords.test.mjs` الفاشلة**

حالات: تكرار بنفس الكلمة والرابط مع اختلاف مسافات/أحرف/شرطة أخيرة = تكرار؛ نفس الكلمة برابط مختلف = ليس تكرارًا؛ الترميز الخاص في الكلمة/الرابط لا يكسر الهوية؛ الفلترة بالنية والحالة والبحث تجتمع.

- [ ] **Step 2: تشغيل الاختبارات للتأكد من الفشل**

أمر: `node --test tests/keywords.test.mjs` والمتوقع فشل لعدم وجود الوحدة.

- [ ] **Step 3: تنفيذ `keywords.js` وبناء صفوف الجدول في `app.js`**

كل صف: موضوع، كلمة، نية (select)، حالة (select)، أولوية (select)، حجم بحث (نص)، صعوبة (نص)، نوع محتوى، رابط، ملاحظات، وحذف — تُبنى القيم بـ `value`/`textContent` لا `innerHTML`. المقدمة للصفوف الجديدة فقط تمر بفحص `isDuplicate` قبل الإدراج، وعند التكرار تنبيه «كلمة مكررة تم تخطيها» وعدّاد إجمالي تخطيات الذكاء الاصطناعي/الاستيراد في تنبيه واحد ختامي.

- [ ] **Step 4: ربط البحث والفلتر**

إدخال البحث وفلترا النية والحالة يعيدان عرض الصفوف المطابقة فقط دون مساس ببيانات `appData.keywords`، وزر مسح الفلاتر يعيد الكل.

- [ ] **Step 5: تشغيل الاختبارات والتحقق في المتصفح**

`node --test tests/keywords.test.mjs` PASS؛ يدويًا: إضافة صف يدوي مكرر بالكلمة والرابط لا تنشئ صفًا ثانيًا، وكتابة نفس الكلمة على صف موجود لا تُحذف عند الحفظ التلقائي أو إعادة التحميل.

### Task 4: طبقة الذكاء الاصطناعي واختبار الاتصال

**Files:**
- Create: `js/ai.js`
- Modify: `js/app.js`, `index.html`

**Interfaces:**
- Consumes: كائن إعدادات `{ provider, apiKey, baseUrl, modelName }` من `storage.js`.
- Produces:
  - `fetchAI(promptText, systemText, schema, config) -> Promise<any>` يفرّع لـ Gemini أو OpenAI-compatible بنفس طريقة النسخة (5) (بنية `responseSchema` لGemini، ورد JSON صريح للآخر مع تنظيف أسوار ```).
  - `testConnection(config) -> Promise<{ ok: boolean, message: string }>` طلب صغير واحد بمخرج JSON أدنى تجريبي، ورسالة فيها رمز HTTP أو اسم النموذج عند النجاح، ولا يعيد المفتاح في الرسالة.
  - دوال الإجراءات الأربع بنفس أسماء الأزرار: `analyzeWithAI` و`generateKeywordsAI` و`suggestLongTailAI` و`analyzeSingleKeywordAI` تعيد تعبئة النموذج أو الجدول أو نتيجة التحليل.

- [ ] **Step 1: نقل دوال `fetchGemini` و`fetchOpenAICompatible` و`fetchAI` إلى `ai.js` حرفيًا**

مع تغيير واحد: كل رمي خطأ يحمل `status` ورسالة مختصرة، وتظهر في تنبيه من موضع الاستدعاء نص النوع «تعذّر الاتصال بـ Gemini (HTTP 403) — راجع الإعدادات» دون مطبوعة مفتاح.

- [ ] **Step 2: تنفيذ `testConnection` وزرّه في نافذة الإعدادات**

بلا مفتاح ومع مزود غير محلي: رسالة «أدخل مفتاح API أولًا» وتبقى النافذة مفتوحة؛ مع مفتاح خاطئ: رسالة بالرمز؛ مع مزود سليم: «الاتصال ناجح بالنموذج X». الزر يتعطّل أثناء الطلب ويعود مفعّلًا في كل الحالات.

- [ ] **Step 3: إعادة ربط إجراءات الذكاء الاصطناعي عبر `app.js`**

نتائج الكلمات تمر بفحص التكرار من Task 3 قبل الإدراج، وأي رمي أثناءها لا يضيف صفوفًا جزئية ولا يترك زرًا معطّلًا. نتيجة تحليل كلمة مفردة تُخزن في `lastKwAnalysis` كما في الأصل.

- [ ] **Step 4: إضافة «إضافة إلى الخريطة» بعد نتيجة التحليل**

ينشئ صفًا واحدًا يمر بفحص التكرار: الكلمة والنية والحجم والصعوبة من النتيجة، و`topic:''` و`type:''` و`url:'/'` و`status:'idea'` و`priority:'medium'`.

- [ ] **Step 5: تحقق يدوي بلا مفتاح حقيقي**

من غير مفتاح: كل زر ذكاء اصطناعي يفتح أو يركّز على الإعدادات بتنبيه أكبر واضح، والأزرار تعود لحالتها، وصفحة الجدول بلا صفوف جديدة. (لا تُستخدم مفاتيح حقيقية في الاختبار.)

### Task 5: التصدير والاستيراد — CSV وJSON وMarkdown

**Files:**
- Create: `js/export.js`, `tests/export.test.mjs`
- Modify: `js/app.js`, `index.html`

**Interfaces:**
- Consumes: `normalizeKeyword` و`isDuplicate` من المهام السابقة.
- Produces:
  - `serializeKeywordsCsv(keywords) -> string` بعناوين `Topic/Cluster,Target Keyword,Search Intent,Content Type,Target URL,Status,Priority,Volume,Difficulty,Notes` مع BOM واقتباس الحقول الحاملة لفواصل/أسطر/اقتباسات.
  - `parseKeywordsCsv(text) -> { keywords, skipped, warnings }` يقبل BOM وفاصلة أو فاصلة منقوطة تُكتشف من عنوانها، وعناوين إنجليزية بأي حالة ترتيب اكتفاءً بالأعمدة الخمسة الأصلية (الباقية افتراضية)، ويتخطى الصفوف الفارغة/الناقصة مع عدّها، ويحوّل نية مجهولة لـ`Informational` في `warnings`.
  - `exportProjectJson(project) -> string` و`parseProjectJson(text) -> project` (يمر بـ`normalizeProject` ويولّد `id` جديدًا عند المعاينة ولا يستبدل أي مشروع).
  - تقرير Markdown بنسخة (5) مع عمودي الحالة/الأولوية والحجم/الصعوبة إن وُجدا.

- [ ] **Step 1: كتابة اختبارات `export.test.mjs` الفاشلة**

حالات: جولة ذهاب وإياب CSV بحقول فيها فواصل وعلامات اقتباس وعربية وBOM؛ CSV قديم بخمسة أعمدة؛ CSV بفاصلة منقوطة وصف ناقص يُعدّ متخطى؛ نية عربية مجهولة تصبح `Informational` مع تحذير؛ JSON فاسد يرمي خطأ مفهومًا؛ JSON المصدّر لا يحتوي `apiKey` بأي صيغة.

- [ ] **Step 2: تشغيل الاختبارات للتأكد من الفشل**

أمر: `node --test tests/export.test.mjs` والمتوقع فشل لعدم وجود الوحدة.

- [ ] **Step 3: تنفيذ `export.js`**

مُحلّل CSV صغير يدوي الحالة-بحالة (اقتباسات مضاعفة وهروبها) دون تبعية، يُكتب من الاختبارات مباشرة.

- [ ] **Step 4: ربط الأزرار في `app.js`**

تصدير CSV للمشروع الحالي كما في الأصل، وتصدير JSON وMarkdown، واستيراد JSON ينشئ مشروعًا جديدًا باسم الملف مع لاحقة عند تشابه اسم، واستيراد CSV يُلحق بالمشروع الحالي عبر فحص التكرار، وتنبيه ختامي «أُضيف X، تُخطي Y».

- [ ] **Step 5: تشغيل جميع الاختبارات**

أمر: `node --test tests/` والمتوقع كلها PASS.

### Task 6: إمكانية وصول أساسية لملفات وREADME والنشر على seoapp.test

**Files:**
- Modify: `js/ui.js`, `index.html` (سمات `aria-label` للأزرار الأيقونية فقط، أدوار النوافذ)
- Create: `README.md`

**Interfaces:**
- Consumes: التطبيق كاملًا من المهام 1–5.
- Produces: `README.md` بأقسام: التشغيل على `http://seoapp.test/`، بديل `python3 -m http.server` عند غياب ضبط النطاق، الحفظ التلقائي ومكان البيانات (`localStorage` لهذا الأصل)، النسخ الاحتياطي JSON، تنبيه مفتاح الـ API، وأمر مزامنة النشر:
  `rsync -a --delete --exclude archive --exclude docs --exclude tests --exclude seo-app.tar.gz /home/t8/seo-app/ /home/t8/www/seoapp.test/`

- [ ] **Step 1: إغلاق النوافذ بـ Esc ونقل التركيز**

فتح أي نافذة ينقل التركيز لأول حقل مدخل فيها وإغلاقها يعيد التركيز لزر فتحها؛ Esc يغلق الأعلى فقط؛ التبويبات تبقى أزرارًا تعمل بلوحة المفاتيح.

- [ ] **Step 2: كتابة `README.md`**

بالأقسام المذكورة أعلاه حرفيًا، مع ملحوظة أن `archive/` و`docs/` لا تُنشر للنطاق.

- [ ] **Step 3: مزامنة النشر إلى جذر النطاق والتحقق**

تشغيل أمر المزامنة من الواجهة أعلاه، ثم `curl -s -o /dev/null -w '%{http_code}' http://seoapp.test/` والمتوقع `200`، و`curl -s http://seoapp.test/js/app.js | head -1` يعرض سطر استيراد أول وحدة.

- [ ] **Step 4: جولة تحقق نهائية في المتصفح على `http://seoapp.test/`**

إنشاء مشروعين تجريبيين، تعبئة تحليل يدويًا وكلمات بأعمدة جديدة، تكرار مقصود يُتخطى، اسم فيه `<script>` يُعرض حرفيًا، بحث وفلترة، حفظ تلقائي مع إعادة تحميل، تصدير JSON فحذف المشروع ثم استيراده بنفس الكلمات، استيراد CSV قديم وفاصلة منقوطة، تصدير CSV وMarkdown، زر اختبار اتصال بلا مفتاح، وإغلاق النوافذ بـ Esc.

- [ ] **Step 5: تشغيل كل الاختبارات مرة أخيرة وتسجيل النتيجة**

أمر: `node --test tests/` والمتوقع كلها PASS؛ بلا commit لعدم وجود مستودع git (قيد عام أعلاه).

---

## Self-Review Notes

- تغطية المواصفات: الأرشفة Task 1؛ الترحيل والحفظ التلقائي Task 2؛ الأعمدة والتكرار والبحث Task 3؛ الذكاء الاصطناعي واختبار الاتصال و«إضافة إلى الخريطة» Task 4؛ CSV/JSON/Markdown Task 5؛ Esc/التركيز وREADME والنشر Task 6. لا بنية متبقية في التصميم بلا مهمة.
- أسماء الواجهات موحّدة في كل المهام: `normalizeProject`/`normalizeKeyword` من `state.js`، `isDuplicate` من `keywords.js`، `fetchAI`/`testConnection` من `ai.js`، `parseKeywordsCsv`/`serializeKeywordsCsv` من `export.js`.
- لا خطوة تحمل قرارًا مفتوحًا لقارئ الخطة: كل قيمة (مفاتيح، قيم enum، عناوين CSV، مدة debounce 500ms، مسار النشر) مثبّتة نصًا أعلاه أو في Global Constraints.
- الاختبارات الآلية للمنطق النقي فقط (`node --test`)؛ سلوك المتصفح يُثبت بجولة Task 6 خطوة بخطوة لأن المشروع بلا إطار اختبار واجهة — معيار مقبول لاستخدام شخصي ولا يُدّعى عكسه.

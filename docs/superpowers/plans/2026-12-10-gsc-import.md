# GSC Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** استيراد بيانات Google Search Console الحقيقية (نقرات/ظهور/CTR/ترتيب) ومطابقتها بكلمات الخريطة مع اكتشاف فرص جديدة.

**Architecture:** محلّل ودمج نقيان في `js/export.js`، وحقول قياس اختيارية في نموذج الصف (`js/state.js`) تُحفظ عبر `dataset` الصف في `js/keywordsTable.js` دون تغيير ترتيب العناصر الضابطة، وعرض سطر قياسات تحت حقل الكلمة. الاستيراد اليدوي لملف Queries CSV واحد فقط في هذه المرحلة.

**Tech Stack:** JS خالص بلا تبعيات، اختبارات Node للتحليل والدمج، تحقق Chromium عبر CDP بملف GSC حقيقي البنية.

**Spec:** `docs/superpowers/specs/2026-12-10-gsc-import-design.md`

## Global Constraints

- لا OAuth ولا أسرار ولا شبكة في هذه الميزة؛ الملف يقرأ محليًا في المتصفح فقط.
- ترتيب العناصر الضابطة العشرة في الصف وعددها بلا تغيير (عقد المزامنة الحالي).
- قيم CSV القياسية تبقى إنجليزية قابلة لإعادة الاستيراد؛ عربي فقط في XLSX والعرض.
- الاستيراد لا يحذف ولا يستبدل أي صف؛ يحدّث قياسات المطابق فقط، والإضافة للجدد بتأكيد المستخدم وبحد 20.
- الاختبارات الحالية 47/47 تبقى خضراء مضافًا إليها اختبارات هذه الميزة.

## Review Focus

- ملف GSC بعناوين عربية أو Position بدل Average position: المرادفات تغطيها أو خطأ واضح بلا أي تغيير بيانات.
- استعلامان متطابقان نصيًا لكلمتين مختلفتي الرابط: القياسات تُطبق على الكل وتُحتسب المطابقة مرة في التلخيص.
- صفوف بآلاف النقرات وفواصل ونسب: أرقام صحيحة لا نصوص خام تصل للنموذج.
- ملف ضخم (آلاف الصفوف): المطابقة خطية بخرائط تجميع لا بحث متداخل، والإضافة الجديدة محدودة بـ20.
- تصدير ثم إعادة استيراد CSV العام: قياسات GSC تعود كما هي بفضل أسماء الأعمدة القياسية.

---

### Task 1: تحليل ودمج GSC وحقول القياس

**Files:**
- Modify: `js/export.js` (`parseGscCsv`, `mergeGscMetrics`)، `js/state.js` (حقول `gsc*`)
- Test: `tests/export.test.mjs`, `tests/state.test.mjs`

**Interfaces:**
- Consumes: `parseRecords` الداخلية الحالية ومطابقة `normText` من `keywords.js`.
- Produces:
  - حقول `gscClicks/gscImpressions/gscCtr` أرقام افتراضيها 0، و`gscPosition` رقم افتراضيه 0 (يعني غير متاح)، و`gscUpdatedAt` نص افتراضيه `''`، وتُطبَّع من نصوص الأرقام أيضًا.
  - `parseGscCsv(text) -> { rows, skipped }` حيث كل صف `{ query, clicks, impressions, ctr, position }` بأرقام، والصفوف المكررة مدموجة (جمع + متوسط ترتيب مرجح بالظهور)، ورمي خطأ عربي عند غياب عمودي الاستعلام أو النقرات.
  - `mergeGscMetrics(keywords, gscRows, updatedAt) -> { keywords, matchedQueries, unmatched }` بنسخ جديدة بلا تعديل الأصل: المطابَق تُكتب قياساته وتاريخه، وغير المطابق مرتّبًا (نقرات ثم ظهور تنازليًا).

- [ ] **Step 1: كتابة اختبارات فاشلة للتحليل والدمج والتطبيع**

حالات: عناوين إنجليزية بمقتبسات وفواصل آلاف ونسبة `%`؛ عنوان `Average position`؛ دمج مكرر بمتوسط مرجح؛ فاصلة منقوطة؛ أعمدة ناقصة ترمي؛ مطابقة عربية بحالة/مسافات مختلفة؛ غير المطابق مرتّب؛ تطبيع قياسات نصية في `normalizeKeyword`.

- [ ] **Step 2: تشغيلها للتأكد من الفشل**

Run: `node --test tests/export.test.mjs tests/state.test.mjs`
Expected: FAIL لعدم وجود الدوال/الحقول.

- [ ] **Step 3: تنفيذ `parseGscCsv` و`mergeGscMetrics` وحقول `state.js`**

إعادة استخدام `parseRecords` الداخلية بذات كشف الفاصل الحالي، وخريطة مرادفات للعناوين (إنجليزي + عربي شائع)، وتنظيف أرقام بلا فواصل/نسب.

- [ ] **Step 4: تشغيل كل الاختبارات**

Run: `node --test tests/` — Expected: الكل PASS.

### Task 2: واجهة الاستيراد وعرض القياسات والتصدير

**Files:**
- Modify: `index.html` (زر/مدخل استيراد GSC)، `js/keywordsTable.js` (سطر القياسات وحفظ `dataset`)، `js/app.js` (معالج الاستيراد)، `js/export.js` (أعمدة CSV/XLSX/MD للقياسات)
- Test: `scripts/browser-check.mjs` (خطوة تحقق جديدة)

**Interfaces:**
- Consumes: `parseGscCsv` و`mergeGscMetrics` من Task 1 و`insertKeywords` الحالي.
- Produces: مدخل `id="importGscFile"` مقترن بزر استيراد؛ و`importGscFile(file)` في `app.js` يدمج ويعرض ملخصًا ويؤكد إضافة حتى 20 فرصة جديدة؛ وصفوف الجدول تحمل قياساتها في `dataset.gsc` وتقرؤها المزامنة.

- [ ] **Step 1: إضافة مدخل الاستيراد وزرّه بجانب CSV/JSON في `index.html`**

مع تلميح نصي: حمّل جدول Queries كـ CSV من تقرير أداء Search Console.

- [ ] **Step 2: حفظ القياسات في `dataset` الصف وعرض سطرها تحت الكلمة في `keywordsTable.js`**

`buildKeywordRow` يضبط `tr.dataset.gsc` (JSON القياسات عند وجود أي قيمة >0 أو تاريخ) ويضيف عنصر قياسات تحت حقل الكلمة؛ و`syncKeywordsFromUI` يقرأ `dataset` لكل صف ويعيد القياسات للكائن المُزامن.

- [ ] **Step 3: تنفيذ `importGscFile` في `app.js` وربطه بالمدخل**

مزامنة فورية قبل الدمج، إعادة عرض، تأكيد إضافة الفرص، حفظ، وتنبيه ملخص (مطابَق/مضاف/متخطى).

- [ ] **Step 4: إضافة أعمدة القياسات إلى CSV وXLSX وMD في `export.js`**

أعمدة CSV قياسية `GSC Clicks,GSC Impressions,GSC CTR %,GSC Avg Position,GSC Updated` مع مرادفات استيراد عكسي في `HEADER_KEYS`، وXLSX بأسماء عربية بعد الملاحظات، وMD بعمودي نقرات/ترتيب GSC.

- [ ] **Step 5: إضافة خطوة تحقق للسكربت الدائم وتشغيل الكل**

في `scripts/browser-check.mjs`: استيراد ملف GSC مولّد بصفوف مطابقة وغير مطابقة، والتأكد من سطر القياسات وبقاء الدولة... (تفاصيل النجاح في خطوة التنفيذ)، ثم `node --test tests/` وفحص المتصفح كاملًا.

### Task 3: نشر محلي وتوثيق

**Files:**
- Modify: `README.md`, `AGENTS.md`
- Deploy: عبر `scripts/deploy.sh` إلى `seoapp.test` فقط (بلا دمج في `main`)

**Interfaces:**
- Consumes: المهام 1–2.
- Produces: توثيق محدّث لصيغة الاستيراد وحدوده، ونسخة منشورة محليًا للتجربة.

- [ ] **Step 1: تحديث README وAGENTS**

- [ ] **Step 2: نشر محلي وتحقق نهائي**

Run: `./scripts/deploy.sh` ثم `node scripts/browser-check.mjs http://seoapp.test/` والكل PASS.

---

## Self-Review

- تغطية: تحليل/دمج Task 1؛ واجهة وعرض وتصدير Task 2؛ توثيق ونشر محلي Task 3. بندا التصميم غير الأهداف (لا OAuth ولا حذف) محفوظان بنيويًا في الكود.
- اتساق: أسماء الحقول والعناوين مثبّتة مرة واحدة هنا وتُستهلك بنفسها في الواجهة والتصدير؛ عقد عناصر الصف لم يُلمس.
- لا قرار مفتوح لقارئ الخطة: حدود الإضافة (20) وسياسة المطابقة والتكرار مثبّتة نصًا.

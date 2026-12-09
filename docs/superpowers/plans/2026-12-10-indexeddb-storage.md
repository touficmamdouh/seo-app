# IndexedDB Storage Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** نقل تخزين المشاريع إلى IndexedDB مع ترحيل آمن من `localStorage` ورجوع تلقائي عند الغياب/الفشل.

**Architecture:** محوّل مشاريع بذاكرة تخزين مؤقتة متزامنة الواجهة خلف `ready` وعد غير متزامن: التحميل مرة عند البدء (مع الترحيل والتحقق العائد)، والحفظ يكتب خلفيًا بسلسلة متسلسلة. إعدادات صغيرة تبقى `localStorage` متزامنة كما هي.

**Tech Stack:** IndexedDB API أصلية، `localStorage` احتياط/ترحيل، اختبارات Node للمنطق النقي والرجوع، تحقق Chromium عبر CDP ببروفايل نظيف.

**Spec:** `docs/superpowers/specs/2026-12-10-indexeddb-storage-design.md`

## Global Constraints

- شكل بيانات المشاريع والتصدير لا يتغير؛ المصدر الحاكم بعد الترحيل هو IndexedDB وحده.
- حذف مفتاح `seo_projects_v2` من `localStorage` يتم فقط بعد كتابة IndexedDB وقراءة عائدة ناجحة.
- عند أي فشل IndexedDB يعمل التطبيق على `localStorage` بالسلوك السابق نفسه بلا توقف.
- `seo_last_project_id` و`seo_ai_config` و`seo_display_settings` تبقى `localStorage` كما هي.
- الاختبارات الحالية تبقى خضراء، وكل خطوة متماسكة في commit مستقل.

## Review Focus

- مستخدم موجود لديه مشاريع في `localStorage`: تظهر بعد الترحيل ولا تُفقَد ولا تظهر مكررة من المصدرين.
- متصفح بلا IndexedDB أو وضع خاص يرفضه: رجوع كامل لـ `localStorage` بلا أخطاء ظاهرة للمستخدم.
- حفظان متتاليان سريعان: الكتابة المتسلسلة تضمن أن آخر لقطة هي الباقية بعد إعادة التحميل.
- إغلاق الصفحة أثناء كتابة خلفية: `pagehide` يفصل السلسلة قبل المغادرة قدر الإمكان.
- قاعدة IndexedDB فاسدة/غير مقروءة بمفتاح موجود: لا تُحيي نسخة `localStorage` الأقدم بعد الترحيل.

---

### Task 1: قرار الترحيل النقي ومحوّل IndexedDB مع رجوع

**Files:**
- Modify: `js/storage.js`
- Test: `tests/storage.test.mjs`

**Interfaces:**
- Consumes: `PROJECTS_KEY` و`normalizeProject` الحاليان.
- Produces:
  - `resolveMigration(idbRaw, lsRaw) -> { action: 'use-idb' | 'migrate' | 'empty', projects }` حيث `idbRaw/lsRaw` نص JSON أو `null`؛ وجود `idbRaw` (حتى لو فاسد) يجعل القرار `use-idb` بقائمة محلّلة أو فارغة.
  - `createProjectsAdapter({ onError } = {}) -> { ready: Promise<void>, loadProjects(), saveProjects(list) -> boolean, flush() -> Promise<void> }` بواجهة متزامنة بعد `ready`، وذاكرة تخزين مؤقت منسوخة عند كل حفظ، وكتابات خلفية متسلسلة، ورجوع شفاف لـ `localStorage` عند غياب IndexedDB أو فشل فتحه خلال 5 ثوانٍ.

- [ ] **Step 1: كتابة اختبارات فاشلة في `tests/storage.test.mjs`**

حالات `resolveMigration`: مصدران موجودان ← `use-idb` ببيانات IndexedDB؛ غياب IndexedDB ووجود `localStorage` ← `migrate`؛ غياب الاثنين ← `empty` فارغة؛ JSON فاسد في الحاكم ← فارغة بلا رمي. وحالة رجوع: بلا `indexedDB` في البيئة يكون `createProjectsAdapter().ready` محلولًا و`load/saveProjects` يعملان على `localStorage` المدروس.

- [ ] **Step 2: تشغيلها للتأكد من الفشل**

Run: `node --test tests/storage.test.mjs`
Expected: FAIL لعدم وجود الدالتين.

- [ ] **Step 3: تنفيذ الدالتين في `js/storage.js`**

فتح القاعدة بمخزن `kv` ومفتاح `projects`، ترحيل مع قراءة عائدة ثم حذف مفتاح `localStorage`، مهلة فتح 5 ثوانٍ، سلسلة كتابات `writeChain`، و`flush()` يعيدها. أخطاء الكتابة الخلفية تمر لـ `onError` مرة لكل فشل مميز السلسلة ولا تُبتلع.

- [ ] **Step 4: تشغيل كل الاختبارات**

Run: `node --test tests/` — Expected: الكل PASS.

### Task 2: ربط الـ store وبدء التشغيل غير المتزامن

**Files:**
- Modify: `js/store.js`, `js/app.js`

**Interfaces:**
- Consumes: `createProjectsAdapter` من Task 1.
- Produces: `store.projects` محوّل المشاريع، و`persistCurrent` يحفظ عبره، و`initProjects` غير متزامنة تنتظر `store.projects.ready` قبل التحميل الأول، وبدء التشغيل يستعمل `await` علويًا.

- [ ] **Step 1: إنشاء المحوّل في `js/store.js` داخل كائن `store`**

مع `onError` يعرض تنبيه «تعذّر الحفظ في قاعدة البيانات المحلية» عبر `showToast`، وتفريغ عند `pagehide`.

- [ ] **Step 2: تحويل كل حفظ/تحميل مشاريع في `app.js` إلى `store.projects`**

`saveProjects` في الإنشاء والحذف والاستيراد والحفظ التلقائي، و`loadProjects` في `initProjects` بعد انتظار `ready`. يبقى `seo_last_project_id` و`seo_ai_config` على `store.adapter` كما هما.

- [ ] **Step 3: تحقق متصفح بالترحيل الكامل**

ببروفايل نظيف: زرع مشروع في `localStorage`، إعادة تحميل ⇒ يظهر المشروع، ومفتاح `localStorage` محذوف، وقاعدة `seo-app-db` موجودة؛ تعديل ثم إعادة تحميل ⇒ باقٍ؛ قراءة IndexedDB مباشرة تطابق المحفوظ.

### Task 3: نشر وتوثيق وإغلاق

**Files:**
- Modify: `README.md` (قسم البيانات)، `AGENTS.md` (خريطة التخزين)

**Interfaces:**
- Consumes: المهام 1–2 منشورة عبر `scripts/deploy.sh`.
- Produces: توثيق محدّث يعكس IndexedDB أساسًا و`localStorage` رجوعًا/ترحيلًا وإعدادات صغيرة باقية.

- [ ] **Step 1: تحديث `README.md` و`AGENTS.md`**

- [ ] **Step 2: نشر وتحقق نهائي على النطاق**

Run: `./scripts/deploy.sh` ثم سيناريو Task 2 Step 3 على `http://seoapp.test/`، و`node --test tests/` الكل PASS.

---

## Self-Review

- تغطية: الترحيل والتحقق والحذف المشروط Task 1؛ الرجوع عند الغياب Task 1 (اختبار) و2 (سلوك)؛ التسلسل والتفريغ Task 1–2؛ التوثيق والنشر Task 3.
- اتساق: واجهة المحوّل (`ready/load/save/flush`) تُعرّف مرة في Task 1 وتُستهلك بنفس الأسماء في Task 2؛ مفاتيح التخزين الصغيرة بلا تغيير.
- لا قرار مفتوح: اسم القاعدة والمخزن والمفتاح والمهلة وسياسة الفساد مثبّتة في التصميم والخطة.

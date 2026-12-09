# SEO UX Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for checking off tasks.

**Goal:** إصلاح قصّ النصوص داخل حقول جدول الكلمات وتحسين لمس/كيبورد الواجهة دون تغيير البيانات أو الشكل العام.

**Architecture:** نفس بنية النسخة الحالية. الجدول يحصل على `<colgroup>` بعروض دنيا وبعرض أدنى إجمالي فيمرّر أفقيًا بدل العصر، والقوائم المنسدلة تعرض عربية فقط بقيم داخلية كما هي، وحقول النص تحمل `title` كاملًا. إصلاحات لمس/تركيز عبر CSS صغير وتعديل كلاس قائمة التصدير وحقول النصوص الكبيرة.

**Tech Stack:** HTML/CSS/JS خالص كما هو حاليًا، اختبارات Node المدمجة، تحقق متصفح على `http://seoapp.test/`.

**Spec:** `docs/superpowers/specs/2026-12-09-seo-ux-polish-design.md`

## Global Constraints

- لا تغيير نموذج البيانات أو التخزين أو التصدير؛ قيم القوائم الداخلية تبقى `Informational/Commercial/Transactional` و`idea/planned/writing/published` و`high/medium/low`.
- لا تغيير ترتيب عناصر التحكم العشرة داخل صف الكلمة ولا عددها، حتى تبقى مزامنة الجدول من ترتيب DOM سليمة.
- لا مكتبات جديدة ولا إعادة تصميم ألوان أو تبويبات.
- مصدر الحقيقة `/home/t8/seo-app/` والنشر بـ rsync إلى `/home/t8/www/seoapp.test/` كما في المرحلة الأولى.
- الاختبارات الحالية 28/28 يجب أن تبقى خضراء بعد كل مهمة.

## Review Focus

- كلمة عربية طويلة الذيل ورابط طويل: الحقل بعرضه الأدنى المعلن والقيمة كاملة في `title`، والقائمة المنسدلة بلا قصّ.
- شاشة ضيقة (~1280px): حاوية الجدول تمرّر أفقيًا والجدول لا يعصر الأعمدة تحت حدودها.
- مستخدم لمس: زر حذف الصف مرئي دون ماوس.
- مستخدم كيبورد: قائمة التصدير تُفتح عند تركيز عناصرها، والنوافذ تعمل كما قبل.
- بيانات قديمة: قيم القوائم المخزنة بالإنجليزية تُعرض بالعربية وتُحفظ بقيمتها الإنجليزية نفسها.

---

### Task 1: عروض الجدول وتسميات القوائم وعناوين الحقول

**Files:**
- Modify: `index.html` (جدول الكلمات: `<colgroup>` وعرض أدنى)
- Modify: `js/state.js` (`INTENT_LABELS`)
- Modify: `js/app.js` (`textInput`/`selectInput` وصفوف الجدول)
- Test: `tests/state.test.mjs`

**Interfaces:**
- Consumes: `INTENTS` و`STATUS_LABELS` و`PRIORITY_LABELS` الحالية من `state.js`.
- Produces: `INTENT_LABELS = { Informational: 'معلوماتي', Commercial: 'تجاري', Transactional: 'شرائي' }` بترتيب `INTENTS` نفسه؛ و`selectInput` تعرض `labels[v]` فقط إن وُجدت وإلا القيمة نفسها، وتضع `title` على العنصر؛ و`textInput` تضع `title` بقيمة الحقل.

- [ ] **Step 1: كتابة اختبار فاشل في `tests/state.test.mjs`**

```js
test('INTENT_LABELS covers exactly the INTENTS values', () => {
  assert.deepEqual(Object.keys(INTENT_LABELS), [...INTENTS]);
  assert.deepEqual(INTENT_LABELS, { Informational: 'معلوماتي', Commercial: 'تجاري', Transactional: 'شرائي' });
});
```

- [ ] **Step 2: تشغيله للتأكد من الفشل**

Run: `node --test tests/state.test.mjs`
Expected: FAIL — `INTENT_LABELS` غير معرّفة.

- [ ] **Step 3: إضافة `INTENT_LABELS` إلى `state.js` بجانب `STATUS_LABELS`**

- [ ] **Step 4: تعديل جدول `index.html`**

إضافة `<colgroup>` قبل `<thead>` بالأعمدة بالترتيب وبعروض: Topic 160، Keyword 215، Intent 140، Status 125، Priority 115، Volume 105، Difficulty 125، Type 145، URL 190، Notes 165، Action 56 (المجموع 1541px)، وكلاس الجدول يصبح `text-sm text-right` مع `style="min-width:1541px"` بدل `w-full` وحده.

- [ ] **Step 5: تعديل `textInput` و`selectInput` في `js/app.js`**

`textInput`: تعيين `input.title = value ?? ''`.
`selectInput`: نص الخيار `labels?.[v] ?? v` فقط (بلا `(value)` اللاحق)، وتعيين `sel.title` لنص الخيار المختار. استدعاء النية يمرر `INTENT_LABELS`.

- [ ] **Step 6: تشغيل الاختبارات والتحقق في المتصفح**

Run: `node --test tests/` — Expected: الكل PASS (29).
متصفح: بزرع صفوف ببيانات الصورة، التأكد أن كل `select` بلا قصّ (`scrollWidth <= clientWidth + 1`) وأن عرض حقل الكلمة لا يقل عن 200px، وأن `title` على الحقول يساوي القيمة الكاملة.

### Task 2: لمس وكبيورد وتكبير الحقول النصية

**Files:**
- Modify: `css/styles.css`
- Modify: `index.html` (قائمة التصدير وكلاسات `textarea`)

**Interfaces:**
- Consumes: زر حذف الصف الحالي بـ `[data-delete-row]` وكلاس `opacity-0`.
- Produces: قاعدة `@media (hover: none)` تجعل `[data-delete-row].opacity-0` بopacity ‏1؛ وقائمة التصدير بكلاس `group-focus-within:block` إضافي؛ وحقول المخرجات والنصائح بكلاس `resize-y` بدل `resize-none`.

- [ ] **Step 1: إضافة قاعدة اللمس إلى نهاية `css/styles.css`**

```css
@media (hover: none) {
  [data-delete-row].opacity-0 { opacity: 1; }
}
```

- [ ] **Step 2: تعديل قائمة التصدير في `index.html`**

إضافة `group-focus-within:block` بجانب `group-hover:block` على عناصر القائمة المنسدلة.

- [ ] **Step 3: استبدال `resize-none` بـ `resize-y` في كل حقول `textarea` التسعة**

- [ ] **Step 4: تحقق متصفح**

تركيز زر CSV داخل قائمة التصدير يجعل القائمة مرئية (`getComputedStyle` ليست `none`)، وقاعدة اللمس موجودة في ورقة الأنماط المحمّلة.

### Task 3: نشر وتحقق نهائي

**Files:**
- Deploy: `/home/t8/www/seoapp.test/` عبر rsync المعتاد

**Interfaces:**
- Consumes: المهام 1–2.
- Produces: نسخة منشورة مطابقة للمصدر وتعمل على `http://seoapp.test/`.

- [ ] **Step 1: تشغيل كل الاختبارات**

Run: `node --test tests/` — Expected: الكل PASS.

- [ ] **Step 2: المزامنة والتحقق**

```bash
rsync -a --delete --exclude archive --exclude docs --exclude tests --exclude seo-app.tar.gz --exclude .superpowers /home/t8/seo-app/ /home/t8/www/seoapp.test/
curl -s -o /dev/null -w '%{http_code}\n' http://seoapp.test/
```
Expected: `200`.

- [ ] **Step 3: جولة متصفح أخيرة على النطاق ببيانات الصورة**

زرع كلمات ورابط طويل كما في الصورة، قياس القوائم والحقول كما في خطوة 6 من Task 1، والتأكد أن الحفظ التلقائي والتصدير يعملان كما قبل.

---

## Self-Review

- تغطية: عروض الأعمدة والتمرير وعناوين الحقول Task 1؛ قوائم عربية بلا قصّ Task 1؛ لمس/كيبورد/تكبير Task 2؛ نشر وتحقق Task 3. بندا التصميم المتبقيان (لا تغيير بيانات/قيم داخلية) مقيدان في Global Constraints ويُتحقق منهما ببقاء الاختبارات والتصدير كما هما.
- لا أسئلة مفتوحة: كل العروض والتسميات والقيم مثبّتة أعلاه؛ لا دالة جديدة بلا مستهلك.
- اتساق: `INTENT_LABELS` تُعرّف في Task 1 وتُستهلك في الخطوة نفسها؛ ترتيب عناصر الصف لم يتغير.

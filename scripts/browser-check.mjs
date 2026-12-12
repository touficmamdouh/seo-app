// Browser smoke checks against a running instance (default http://seoapp.test/).
// Usage: node scripts/browser-check.mjs [url]
// Drives a fresh Chromium profile over CDP and exits non-zero on any failure.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const URL_TO_CHECK = process.argv[2] || 'http://seoapp.test/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const port = await freePort();
const profileDir = mkdtempSync(join(tmpdir(), 'seo-browser-check-'));
const downloadDir = mkdtempSync(join(tmpdir(), 'seo-browser-check-dl-'));
const chrome = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profileDir}`,
  '--window-size=1280,900',
  'about:blank',
], { stdio: 'ignore' });

let ws;
const pageErrors = [];
const consoleErrors = [];
try {
  let wsUrl = null;
  for (let i = 0; i < 40 && !wsUrl; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/new?${URL_TO_CHECK}`, { method: 'PUT' });
      const j = await r.json();
      if (j.webSocketDebuggerUrl) wsUrl = j.webSocketDebuggerUrl;
    } catch { /* retry until Chromium listens */ }
    if (!wsUrl) await sleep(250);
  }
  if (!wsUrl) throw new Error('Chromium CDP endpoint did not come up (is chromium installed?)');

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let seq = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') {
      pageErrors.push(d.params.exceptionDetails?.exception?.description || d.params.exceptionDetails?.text || 'exception');
    }
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
      // The app logs handled AI errors here (e.g. missing API key); those are expected.
      consoleErrors.push((d.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((res) => {
    const i = ++seq;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) {
      throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || 'evaluate failed');
    }
    return r.result?.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir, eventsEnabled: true }).catch(() => {});
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });

  async function waitForValue(expr, timeoutMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const v = await evalJs(expr);
        if (v) return v;
      } catch { /* page still loading */ }
      await sleep(250);
    }
    throw new Error(`Timed out waiting for condition: ${expr.slice(0, 90)}`);
  }

  // 1) App boots with its default project.
  await waitForValue(`!!document.getElementById('currentProjectName')`);
  const bootName = await evalJs(`document.getElementById('currentProjectName').textContent`);
  check('app boots with a default project', !!bootName, bootName);

  // 2) localStorage -> IndexedDB migration.
  await evalJs(`(async () => {
    localStorage.clear();
    const p = { id: 'old1', projectName: 'مشروع قديم', businessIdea: 'فكرة قديمة', businessUrl: '', products: '', audience: '', painpoints: '', adviceImportant: '', adviceMedium: '', adviceOptional: '', keywords: [{ topic: 'بن', keyword: 'شراء بن', intent: 'Transactional', status: 'planned', priority: 'high', volume: '', difficulty: '', type: 'Service Page', url: '/buy', notes: '' }], lastKwAnalysis: null };
    localStorage.setItem('seo_projects_v2', JSON.stringify([p]));
    await new Promise((res) => { const r = indexedDB.deleteDatabase('seo-app-db'); r.onsuccess = () => res(); r.onerror = () => res(); r.onblocked = () => res(); });
    return 'seeded';
  })()`);
  await send('Page.reload');
  await waitForValue(`document.getElementById('currentProjectName')?.textContent === 'مشروع قديم'`);
  const migration = await evalJs(`(async () => {
    const dbs = await indexedDB.databases();
    return { shown: document.getElementById('currentProjectName').textContent, lsGone: localStorage.getItem('seo_projects_v2') === null, hasDb: dbs.some((d) => d.name === 'seo-app-db') };
  })()`);
  check('localStorage project migrates to IndexedDB', migration.shown === 'مشروع قديم' && migration.lsGone && migration.hasDb, JSON.stringify(migration));

  // 3) Autosave persists into IndexedDB and survives reload.
  await evalJs(`(() => { const el = document.getElementById('businessIdea'); el.value = 'فكرة محدثة'; el.dispatchEvent(new Event('input', { bubbles: true })); return 'edited'; })()`);
  await sleep(1500);
  const idbIdea = await evalJs(`(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('seo-app-db', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const val = await new Promise((res, rej) => { const rq = db.transaction('kv').objectStore('kv').get('projects'); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
    return JSON.parse(val)[0].businessIdea;
  })()`);
  check('autosave writes to IndexedDB', idbIdea === 'فكرة محدثة', idbIdea);
  await send('Page.reload');
  await waitForValue(`document.getElementById('businessIdea')?.value === 'فكرة محدثة'`);
  const ideaAfterReload = await evalJs(`document.getElementById('businessIdea').value`);
  check('edit survives reload', ideaAfterReload === 'فكرة محدثة', ideaAfterReload);

  // 4) Keyword table layout at 1280px viewport.
  await evalJs(`document.querySelector('button[data-tab="mapping"]').click(); 'tab'`);
  await sleep(300);
  const table = await evalJs(`(() => {
    const row = document.querySelector('#keywordTableBody tr');
    if (!row) return { error: 'no rows' };
    const sels = [...row.querySelectorAll('select')];
    const kw = row.querySelectorAll('input')[1];
    const tbl = row.closest('table');
    return { clipped: sels.some((s) => s.scrollWidth > s.clientWidth + 1), keywordW: kw.clientWidth, titleOk: kw.title === kw.value, tableW: tbl.getBoundingClientRect().width, wrapScrollW: tbl.parentElement.scrollWidth };
  })()`);
  check('table does not clip selects at 1280px', table.clipped === false, JSON.stringify(table));
  check('table scrolls instead of crushing columns', table.tableW >= 1500 && table.wrapScrollW >= table.tableW, `table ${table.tableW}px`);

  // 4b) Excel export downloads a real .xlsx workbook.
  await evalJs(`document.getElementById('btn-export-xlsx').click(); 'exporting'`);
  let downloaded = '';
  for (let i = 0; i < 20 && !downloaded; i++) {
    await sleep(250);
    downloaded = readdirSync(downloadDir).find((f) => f.endsWith('.xlsx')) || '';
  }
  check('Excel export downloads an .xlsx file', downloaded.startsWith('SEO_Keywords_'), downloaded);

  // 4c) Dashboard stats, warnings box, and target-market persistence.
  const dash = await evalJs(`document.getElementById('dashboardStats')?.textContent || ''`);
  check('dashboard stats render', /\d/.test(dash), dash.trim().slice(0, 80));
  const warnHidden = await evalJs(`document.getElementById('cannibalizationWarnings')?.classList.contains('hidden')`);
  check('no cannibalization warnings for clean seed data', warnHidden === true);
  await evalJs(`(() => { const el = document.getElementById('targetCountry'); document.querySelector('button[data-tab="analysis"]').click(); el.value = 'السعودية'; el.dispatchEvent(new Event('input', { bubbles: true })); return 'set'; })()`);
  await sleep(1200);
  await send('Page.reload');
  await waitForValue(`document.querySelectorAll('#keywordTableBody tr').length > 0`);
  const countryBack = await evalJs(`document.getElementById('targetCountry')?.value`);
  check('target country persists after reload', countryBack === 'السعودية', countryBack);

  // 4d) Search Console import merges metrics onto the matching keyword row.
  await evalJs(`document.querySelector('button[data-tab="mapping"]').click(); window.confirm = () => false; 'mapping'`);
  await evalJs(`(() => {
    const csv = 'أهم طلبات البحث,النقرات,عدد الظهور,نسبة النقر إلى الظهور,موضع\\nشراء بن,42,1000,4.2%,3.2\\nكلمة جديدة للبحث,5,50,10%,9\\n';
    const input = document.getElementById('importGscFile');
    const dt = new DataTransfer();
    dt.items.add(new File([csv], 'gsc.csv', { type: 'text/csv' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return 'dispatched';
  })()`);
  await waitForValue(`[...document.querySelectorAll('#keywordTableBody tr')].some((r) => r.textContent.includes('GSC:'))`);
  const gscLine = await evalJs(`[...document.querySelectorAll('#keywordTableBody tr')].map((r) => r.textContent).find((t) => t.includes('GSC:'))`);
  check('GSC metrics line renders under matched keyword', !!gscLine && gscLine.includes('42'), (gscLine || '').trim().slice(0, 120));

  // 5) Display & reading panel.
  await evalJs(`document.getElementById('btn-open-display').click(); 'open'`);
  await sleep(300);
  const dialogOpen = await evalJs(`document.getElementById('displaySettingsModal').open`);
  check('display dialog opens', dialogOpen === true);
  await evalJs(`document.querySelector('[data-theme-option="dark"]').click();
    document.querySelector('[data-font-option="1.25"]').click();
    document.getElementById('toggle-contrast').click();
    document.getElementById('toggle-motion').click(); 'set'`);
  await sleep(400);
  const displayState = await evalJs(`(() => {
    const root = document.documentElement;
    return { dark: root.classList.contains('dark'), rootFont: getComputedStyle(root).fontSize, productsFont: getComputedStyle(document.getElementById('products')).fontSize, tabAnim: getComputedStyle(document.querySelector('.tab-content.active')).animationName, pressed: document.querySelector('[data-theme-option="dark"]').getAttribute('aria-pressed') };
  })()`);
  check('dark + larger font + reduced motion apply', displayState.dark && displayState.rootFont === '20px' && displayState.productsFont === '17.5px' && displayState.tabAnim === 'none' && displayState.pressed === 'true', JSON.stringify(displayState));
  const ltContrast = await evalJs(`(() => {
    const b = document.getElementById('btn-suggest-longtail');
    const cs = getComputedStyle(b);
    const lum = (rgb) => { const [r,g,bl] = rgb.match(/\\d+/g).map(Number).map((v) => { const c = v/255; return c <= 0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); }); return 0.2126*r + 0.7152*g + 0.0722*bl; };
    const l1 = lum(cs.backgroundColor), l2 = lum(cs.color);
    return Math.round(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05))*100)/100;
  })()`);
  check('long-tail button readable in dark mode (contrast >= 4.5)', ltContrast >= 4.5, `contrast ${ltContrast}:1`);
  await send('Page.reload');
  await waitForValue(`document.documentElement.classList.contains('dark') && document.querySelectorAll('#keywordTableBody tr').length > 0`);
  const displayPersisted = await evalJs(`(() => { const r = document.documentElement; return r.classList.contains('dark') && getComputedStyle(r).fontSize === '20px'; })()`);
  check('display settings persist after reload', displayPersisted === true);
  await evalJs(`document.getElementById('btn-open-display').click(); 'open'`);
  await waitForValue(`document.getElementById('displaySettingsModal').open === true`);
  await evalJs(`document.querySelector('[data-theme-option="light"]').click(); 'light'`);
  await sleep(300);
  const backToLight = await evalJs(`!document.documentElement.classList.contains('dark')`);
  check('switching back to light removes dark', backToLight === true);

  // 6) AI analyze without a key opens settings and restores the button.
  await evalJs(`(() => { const cfg = JSON.parse(localStorage.getItem('seo_ai_config') || '{}'); cfg.apiKey = ''; cfg.provider = 'gemini'; localStorage.setItem('seo_ai_config', JSON.stringify(cfg)); return 'no key'; })()`);
  await send('Page.reload');
  await waitForValue(`document.querySelectorAll('#keywordTableBody tr').length > 0`);
  await evalJs(`(() => { const el = document.getElementById('businessIdea'); if (!el.value) { el.value = 'متجر تجريبي'; el.dispatchEvent(new Event('input', { bubbles: true })); } document.getElementById('btn-analyze').click(); return 'clicked'; })()`);
  await sleep(900);
  const noKey = await evalJs(`(() => ({ open: document.getElementById('aiSettingsModal').open, disabled: document.getElementById('btn-analyze').disabled, toast: document.getElementById('toast-container').textContent.includes('API') }))()`);
  check('analyze without API key opens settings and restores button', noKey.open === true && noKey.disabled === false && noKey.toast, JSON.stringify(noKey));

  // 7) Fully local assets: no external requests at all (Tailwind is built locally now).
  const external = await evalJs(`[...new Set(performance.getEntriesByType('resource').map((r) => { try { return new URL(r.name).host; } catch { return ''; } }).filter((h) => h && h !== location.host))]`);
  check('no external resources at all', external.length === 0, external.join(', '));

  check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300) || `${consoleErrors.length} handled console error(s) logged by the app`);
} catch (err) {
  check('browser-check completed without harness errors', false, err.message);
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  chrome.kill('SIGKILL');
  rmSync(profileDir, { recursive: true, force: true });
  rmSync(downloadDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed against ${URL_TO_CHECK}`);
process.exit(failed ? 1 : 0);

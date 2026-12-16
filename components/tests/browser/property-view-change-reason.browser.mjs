#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
//
// The answers of simai.property-view-port 1.23.0 shown to the person by this
// package's copy of sf-view-properties (1.38.0; owner decision C460, variant
// R-B, ported from the View set's sf-view-properties 1.39), and the
// conversation's words of sf-message-log in every registry language (2.1.1).
// Served over HTTP as a distr, driven by real clicks and typing:
//
// 1. optional: a host with change-reason. The edit draws «Указать причину» and
//    no field; a press opens the field with the focus in it; the save carries
//    the reason; once applied the field is gone.
// 2. refused: the host refuses a save without a reason (reason_required, with
//    its message). The field opens with the host's words under it, nothing is
//    written and the typed value stays; with a reason the save is applied.
// 3. required: the record's change_reason says required. The field is open
//    from the start, «Указать причину» is not drawn, Save with it empty sends
//    nothing and says «Укажите причину изменения»; with a reason it is sent.
// 4. delete: the host confirms a delete first (confirm_required, summary and
//    digest). The delete icon opens the question window «Удалить запись
//    «Клиент 12»?» with the host's summary and the reason field; «Отмена»
//    deletes nothing; «Удалить» raises record.delete again with the digest and
//    the reason, and the window closes. sf-modal and sf-confirm are not on the
//    page: the card asks the Loader for them.
// 5. none: a host without change-reason sees nothing new and is sent no reason.
// 6. languages (once per browser): the reason words and the delete question in
//    German; sf-message-log's loading and failure words in de, ja, ar and zh-CN.
//
// Environment: PROBE_BROWSERS (chromium,firefox,webkit; default chromium),
// PROBE_WIDTHS (default 1440,390), PROBE_THEMES (default light), PROBE_LOADS
// (default 1), PROBE_JSON (a file for the full report).
import {createServer} from 'node:http';
import {readFile, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import * as playwright from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const BROWSERS = (process.env.PROBE_BROWSERS || 'chromium').split(',').filter(Boolean);
const WIDTHS = (process.env.PROBE_WIDTHS || '1440,390').split(',').map(Number).filter(Boolean);
const THEMES = (process.env.PROBE_THEMES || 'light').split(',').filter(Boolean);
const LOADS = Number(process.env.PROBE_LOADS || 1);

const styles = [
  'core/core/css/core.css', 'core/core/css/utility.full.css',
  'component/component/badges/css/badges.css', 'component/component/inputs/css/inputs.css',
  'component/component/buttons/css/buttons.css', 'component/component/dropdown/css/dropdown.css',
  'smart/smart/drawer/css/drawer.css', 'component/component/textarea/css/textarea.css',
  'smart/smart/popover/css/popover.css', 'component/component/icon-buttons/css/icon-buttons.css',
  'smart/smart/button-copy/css/button-copy.css', 'smart/smart/empty-state/css/empty-state.css',
  'component/component/featured-icon/css/featured-icon.css', 'component/component/skeleton/css/skeleton.css',
  'smart/smart/view-properties/css/view-properties.css',
];
// No sf-modal, sf-confirm or sf-input-textarea: the card asks for them.
const modules = [
  'core/core/js/core.js', 'core/core/js/smart-base.js', 'smart/smart/icon/js/icon.js', 'smart/smart/badge/js/badge.js',
  'smart/smart/input/js/input.js', 'smart/smart/button-icon/js/button-icon.js', 'smart/smart/button/js/button.js',
  'smart/smart/dropdown/js/dropdown.js', 'smart/smart/list-item/js/list-item.js', 'smart/smart/spinner/js/spinner.js',
  'smart/smart/drawer/js/drawer.js', 'smart/smart/field-renderers/js/field-renderers.js',
  'smart/smart/menu-context/js/menu-context.js', 'smart/smart/tabs/js/tabs.js', 'smart/smart/popover/js/popover.js',
  'smart/smart/button-copy/js/button-copy.js', 'smart/smart/empty-state/js/empty-state.js',
  'smart/smart/view-properties/js/view-properties.js',
];
const feedModules = ['core/core/js/core.js', 'core/core/js/smart-base.js', 'smart/smart/spinner/js/spinner.js',
  'smart/smart/button/js/button.js', 'smart/smart/empty-state/js/empty-state.js',
  'smart/smart/list-feed/js/list-feed.js', 'smart/smart/message-log/js/message-log.js'];
const PRODUCTS = {core: ['core', 'core'], rule: ['core', 'rule'], component: ['component', 'component'], smart: ['smart', 'smart'], utility: ['utility', 'utility']};
const served = (path) => `/d/${path.split('/').slice(1).join('/')}`;
const head = (lang, theme) => `<!doctype html><html class="theme-${theme}" lang="${lang}"><head><meta charset="utf-8">
${styles.map((path) => `<link rel="stylesheet" href="${served(path)}">`).join('\n')}</head>`;

// The model host. ?cap=reason announces change-reason; ?mode=refuse refuses a
// save without a reason; ?mode=required answers change_reason required; every
// delete is confirmed first.
const CARD = (lang, theme) => `${head(lang, theme)}<body style="margin:0;padding:16px">
<script>
const params = new URLSearchParams(location.search);
const capabilities = params.get('cap') === 'reason' ? ['change-reason'] : [];
const mode = params.get('mode') || '';
window.asked = [];
window.state = {revision: '41', title: 'ООО Ромашка', deleted: false};
const record = () => ({record_id: 'r12', collection: 'clients', revision: window.state.revision, label: 'Клиент 12',
  actions: ['record.edit', 'record.delete'],
  ...(mode === 'required' ? {change_reason: {required: true, max_length: 200, hint: 'Например: условия договора'}} : {}),
  sections: [{key: 'main', label: 'Основное', groups: [{key: 'terms', label: 'Условия', fields: [
    {key: 'title', label: 'Название', propertyType: 'string', value: window.state.title}]}]}]});
window.host = {version: '1.23.0', capabilities,
  async raise(intent, payload) {
    window.asked.push({intent, reason: payload?.reason ?? null, confirm: payload?.confirm ?? null});
    if (intent === 'record.load') return {answer: 'applied', record: record()};
    if (intent === 'group.save') {
      if (mode === 'refuse' && !payload.reason) return {answer: 'refused', reason: 'reason_required', message: 'Без причины не сохраню: так требует договор'};
      window.state.revision = String(Number(window.state.revision) + 1);
      window.state.title = payload.values.title ?? window.state.title;
      return {answer: 'applied', record: record(), revision: window.state.revision};
    }
    if (intent === 'record.delete') {
      if (payload.confirm !== 'd41') return {answer: 'refused', reason: 'confirm_required', confirm: {summary: 'Удалятся клиент и три его сделки', digest: 'd41'}};
      window.state.deleted = true;
      return {answer: 'applied'};
    }
    return {answer: 'unavailable', reason: 'unknown-intent'};
  }};
document.addEventListener('sf-host-port-request', (event) => {
  if (event.target.id === 'v') event.detail.component.setHostPort(window.host);
});
</script>
<sf-view-properties id="v" collection="clients" mode="auto" record-id="r12"></sf-view-properties>
${modules.map((path) => `<script type="module" src="${served(path)}"></script>`).join('\n')}</body></html>`;

const FEED = (lang) => `${head(lang, 'light')}<body style="margin:0">
<sf-message-log id="a" loading style="display:block;height:200px"></sf-message-log>
<sf-message-log id="b" style="display:block;height:200px"></sf-message-log>
${feedModules.map((path) => `<script type="module" src="${served(path)}"></script>`).join('\n')}</body></html>`;

const TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8'};
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const send = (body) => {
    response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    response.end(body);
  };
  if (url.pathname === '/card.html') return send(CARD(url.searchParams.get('lang') || 'ru', url.searchParams.get('theme') || 'light'));
  if (url.pathname === '/feed.html') return send(FEED(url.searchParams.get('lang') || 'de'));
  if (url.pathname.startsWith('/d/')) {
    const [product, ...rest] = decodeURIComponent(url.pathname.slice(3)).split('/');
    if (!PRODUCTS[product]) { response.writeHead(404); return response.end(); }
    const file = join(out, ...PRODUCTS[product], ...rest);
    if (!file.startsWith(out)) { response.writeHead(403); return response.end(); }
    try {
      const body = await readFile(file);
      response.writeHead(200, {'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Access-Control-Allow-Origin': '*'});
      return response.end(body);
    } catch {
      response.writeHead(404);
      return response.end();
    }
  }
  response.writeHead(404);
  response.end();
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

// Firefox reports the icon subset font as failed when the probe's own
// navigation aborts its download (status 2152398850, NS_BINDING_ABORTED); the
// desks recorded the same. Not the card's.
const KNOWN = /downloadable font: download failed .*status=2152398850/u;
const consoleError = (errors) => (message) => {
  if (message.type() === 'error' && !KNOWN.test(message.text())) errors.push(message.text());
};

const failures = [];
const runs = [];
let checks = 0;
const expect = (run, ok, detail) => {
  checks += 1;
  if (!ok) failures.push({...run, ...detail});
};

const ready = (page) => page.waitForFunction(() => customElements.get('sf-view-properties')
  && document.getElementById('v')?.getAttribute('data-state') === 'ready', null, {timeout: 15000});
const REASON = '#v sf-input-textarea[data-reason="edit"]';
const look = (page) => page.evaluate((REASON) => {
  const view = document.getElementById('v');
  const field = view.querySelector(REASON);
  const add = view.querySelector('[data-action="reason"]');
  return {
    asked: window.asked.filter((entry) => entry.intent !== 'record.load'),
    state: {...window.state},
    field: field ? {
      shown: field.getBoundingClientRect().height > 0 || Boolean(field.querySelector('textarea')?.getBoundingClientRect().height),
      required: field.hasAttribute('required'),
      error: field.getAttribute('error-message') || '',
      label: field.getAttribute('label') || '',
      upgraded: Boolean(customElements.get('sf-input-textarea')),
      focused: field.contains(document.activeElement),
    } : null,
    add: add ? {text: add.getAttribute('text') || add.textContent.trim(), visible: add.getBoundingClientRect().width > 0} : null,
    input: view.querySelector('.sf-property-view-field[data-field="title"] input')?.value ?? null,
    editing: Boolean(view.editing),
    message: view.message ?? null,
    modal: {defined: Boolean(customElements.get('sf-modal')), confirm: Boolean(customElements.get('sf-confirm')),
      open: Boolean(document.querySelector('sf-modal.sf-property-view-delete-window')),
      markup: document.querySelector('sf-modal.sf-property-view-delete-window')?.outerHTML?.slice(0, 600) ?? null},
  };
}, REASON);
const settle = (page) => page.waitForTimeout(250);
const typeTitle = async (page, text) => {
  await page.locator('#v [data-action="edit"]').filter({visible: true}).first().click();
  const input = page.locator('#v .sf-property-view-field[data-field="title"] input').first();
  await input.click();
  await input.fill('');
  await page.keyboard.type(text);
};
const typeReason = async (page, text) => {
  const area = page.locator(`${REASON} textarea`).first();
  await area.waitFor({timeout: 8000});
  await area.click();
  await page.keyboard.type(text);
};
const save = (page) => page.locator('#v [data-action="save"]').filter({visible: true}).first().click();

const scenario = {
  async optional(page, run) {
    await typeTitle(page, 'Ромашка-2');
    await settle(page);
    const before = await look(page);
    expect(run, before.add?.visible && !before.field, {case: 'optional: «Указать причину» is drawn and the field is not', got: before});
    await page.locator('#v [data-action="reason"]').filter({visible: true}).first().click();
    const pressed = Date.now();
    await page.locator(`${REASON} textarea`).first().waitFor({timeout: 8000});
    // The focus follows the field once its element is there (a lazy relation).
    const focusMs = await page.waitForFunction((REASON) => document.querySelector(REASON)?.contains(document.activeElement), REASON, {timeout: 4000})
      .then(() => Date.now() - pressed, () => null);
    const opened = {...await look(page), focusMs};
    expect(run, opened.field?.shown && opened.field.focused && !opened.add && opened.field.label === 'Причина изменения',
      {case: 'optional: the press opens «Причина изменения» with the focus in it and the button goes', got: opened});
    await page.keyboard.type('Скидка по договору');
    await save(page);
    await page.waitForFunction(() => window.asked.some((entry) => entry.intent === 'group.save'), null, {timeout: 8000});
    await settle(page);
    const after = await look(page);
    expect(run, after.asked.length === 1 && after.asked[0].reason === 'Скидка по договору' && after.state.title === 'Ромашка-2'
      && !after.field && !after.editing, {case: 'optional: the save carries the reason, applies, and the field is gone', got: after});
  },
  async refuse(page, run) {
    await typeTitle(page, 'Ромашка-3');
    await save(page);
    await page.locator(`${REASON} textarea`).first().waitFor({timeout: 8000});
    await settle(page);
    const refused = await look(page);
    expect(run, refused.asked.length === 1 && refused.asked[0].reason === null && refused.state.title === 'ООО Ромашка'
      && refused.field?.error === 'Без причины не сохраню: так требует договор' && refused.input === 'Ромашка-3' && refused.editing,
    {case: 'refused: reason_required shows the host words under the field, nothing written, the entry kept', got: refused});
    const shown = await page.locator(REASON).first().innerText().catch(() => '');
    expect(run, shown.includes('Без причины не сохраню'), {case: 'refused: the host words are on screen', got: shown});
    await typeReason(page, 'Новые условия');
    await save(page);
    await page.waitForFunction(() => window.asked.filter((entry) => entry.intent === 'group.save').length === 2, null, {timeout: 8000});
    await settle(page);
    const after = await look(page);
    expect(run, after.asked[1]?.reason === 'Новые условия' && after.state.title === 'Ромашка-3' && !after.field,
      {case: 'refused: with a reason the save is applied', got: after});
  },
  async required(page, run) {
    await typeTitle(page, 'Ромашка-4');
    await page.locator(`${REASON} textarea`).first().waitFor({timeout: 8000});
    await settle(page);
    const open = await look(page);
    expect(run, open.field?.shown && open.field.required && !open.add,
      {case: 'required: the field is open from the start, required, and «Указать причину» is not drawn', got: open});
    await save(page);
    await settle(page);
    const held = await look(page);
    expect(run, held.asked.length === 0 && held.field?.error === 'Укажите причину изменения' && held.editing,
      {case: 'required: Save with the field empty sends nothing and asks for the reason', got: held});
    await typeReason(page, 'По письму клиента');
    await save(page);
    await page.waitForFunction(() => window.asked.some((entry) => entry.intent === 'group.save'), null, {timeout: 8000});
    await settle(page);
    const after = await look(page);
    expect(run, after.asked[0]?.reason === 'По письму клиента' && after.state.title === 'Ромашка-4',
      {case: 'required: with a reason it is sent and applied', got: after});
  },
  async remove(page, run) {
    // sf-modal draws its content in the layer it opens, not under itself: the
    // question is found by its sf-confirm (confirm-id delete-<record>).
    const modal = 'sf-modal.sf-property-view-delete-window';
    const ask = 'sf-confirm[confirm-id="delete-r12"]';
    await page.locator('#v [data-action="delete"]').filter({visible: true}).first().click();
    await page.locator(`${ask} sf-input-textarea[data-reason="delete"] textarea`).first().waitFor({timeout: 10000});
    await page.waitForTimeout(400);
    const asked = await page.evaluate(([modal, ask]) => {
      const window_ = document.querySelector(modal);
      return {heading: window_?.getAttribute('heading'), text: document.querySelector(ask)?.innerText ?? '',
        modal: Boolean(customElements.get('sf-modal')), confirm: Boolean(customElements.get('sf-confirm')),
        deletes: window.asked.filter((entry) => entry.intent === 'record.delete')};
    }, [modal, ask]);
    expect(run, asked.heading === 'Удалить запись «Клиент 12»?' && asked.text.includes('Удалятся клиент и три его сделки')
      && asked.modal && asked.confirm && asked.deletes.length === 1 && asked.deletes[0].confirm === null,
    {case: 'delete: the host asks first; the window says «Удалить запись «Клиент 12»?» with its summary and a reason field', got: asked});
    // «Отмена» deletes nothing.
    await page.locator(`${ask} [data-action="decline"]`).filter({visible: true}).first().click();
    await page.waitForFunction((modal) => !document.querySelector(modal), modal, {timeout: 8000}).catch(() => {});
    const kept = await page.evaluate(() => ({deleted: window.state.deleted, deletes: window.asked.filter((entry) => entry.intent === 'record.delete').length}));
    expect(run, !kept.deleted && kept.deletes === 1, {case: 'delete: «Отмена» deletes nothing', got: kept});
    // Again, with a reason, and «Удалить».
    await page.locator('#v [data-action="delete"]').filter({visible: true}).first().click();
    const area = page.locator(`${ask} sf-input-textarea[data-reason="delete"] textarea`).first();
    await area.waitFor({timeout: 10000});
    await area.click();
    await page.keyboard.type('Дубль карточки');
    await page.locator(`${ask} [data-action="accept"]`).filter({visible: true}).first().click();
    await page.waitForFunction(() => window.state.deleted, null, {timeout: 8000}).catch(() => {});
    await page.waitForTimeout(700);
    const done = await page.evaluate((modal) => ({deleted: window.state.deleted, window: Boolean(document.querySelector(modal)),
      deletes: window.asked.filter((entry) => entry.intent === 'record.delete')}), modal);
    const last = done.deletes.at(-1) ?? {};
    expect(run, done.deleted && !done.window && last.confirm === 'd41' && last.reason === 'Дубль карточки',
      {case: 'delete: «Удалить» raises record.delete again with the digest and the reason, and the window closes', got: done});
  },
  async none(page, run) {
    await typeTitle(page, 'Ромашка-5');
    await settle(page);
    const before = await look(page);
    expect(run, !before.add && !before.field, {case: 'none: without change-reason no button and no field', got: before});
    await save(page);
    await page.waitForFunction(() => window.asked.some((entry) => entry.intent === 'group.save'), null, {timeout: 8000});
    const after = await look(page);
    expect(run, after.asked[0]?.reason === null && after.state.title === 'Ромашка-5', {case: 'none: the save carries no reason', got: after});
  },
};
const PAGES = {optional: 'cap=reason', refuse: 'cap=reason&mode=refuse', required: 'cap=reason&mode=required', remove: 'cap=reason', none: ''};

const one = async (browserName, browser, width, theme, load) => {
  for (const [name, query] of Object.entries(PAGES)) {
    const run = {browser: browserName, width, theme, load, scenario: name};
    const context = await browser.newContext({viewport: {width, height: 900}});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', consoleError(errors));
    page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${new URL(response.url()).pathname}`); });
    try {
      await page.goto(`${origin}/card.html?theme=${theme}&${query}`);
      await ready(page);
      await scenario[name](page, run);
    } catch (error) {
      expect(run, false, {case: `${name}: the run did not finish`, message: String(error.message).split('\n')[0], got: await look(page).catch(() => null)});
    }
    expect(run, !errors.length, {case: `${name}: console clean`, errors: errors.slice(0, 5)});
    runs.push(run);
    await context.close();
  }
};

const languages = async (browserName, browser) => {
  const run = {browser: browserName, width: 1440, theme: 'light', load: 'languages'};
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', consoleError(errors));
  try {
    await page.goto(`${origin}/card.html?lang=de&cap=reason`);
    await ready(page);
    await typeTitle(page, 'Kamille');
    await settle(page);
    const button = await look(page);
    expect(run, /Grund angeben/u.test(button.add?.text ?? ''), {case: 'de: «Grund angeben»', got: button.add});
    await page.locator('#v [data-action="reason"]').filter({visible: true}).first().click();
    await page.locator(`${REASON} textarea`).first().waitFor({timeout: 8000});
    const field = await look(page);
    expect(run, field.field?.label === 'Grund der Änderung', {case: 'de: «Grund der Änderung»', got: field.field});
    await page.locator('#v [data-action="cancel"]').filter({visible: true}).first().click();
    await page.locator('#v [data-action="delete"]').filter({visible: true}).first().click();
    await page.locator('sf-confirm[confirm-id="delete-r12"] sf-input-textarea[data-reason="delete"]').first().waitFor({timeout: 10000});
    const heading = await page.evaluate(() => document.querySelector('sf-modal.sf-property-view-delete-window')?.getAttribute('heading'));
    expect(run, heading === 'Datensatz „Kunde 12“ löschen?' || heading === 'Datensatz „Клиент 12“ löschen?', {case: 'de: the delete question in German', got: heading});
  } catch (error) {
    expect(run, false, {case: 'de card: the run did not finish', message: String(error.message).split('\n')[0]});
  }
  const WANT = {
    de: ['Nachrichten werden geladen', 'Die Nachrichten konnten nicht geladen werden'],
    ja: ['メッセージを読み込んでいます', 'メッセージを読み込めませんでした'],
    ar: ['جارٍ تحميل الرسائل', 'تعذّر تحميل الرسائل'],
    'zh-CN': ['正在加载消息', '无法加载消息'],
    ru: ['Загружаю сообщения', 'Не удалось загрузить сообщения'],
  };
  for (const [lang, [loading, failed]] of Object.entries(WANT)) {
    try {
      await page.goto(`${origin}/feed.html?lang=${lang}`);
      await page.waitForFunction(() => customElements.get('sf-message-log') && document.getElementById('b')?.loadFailed, null, {timeout: 15000});
      await page.evaluate(() => document.getElementById('b').loadFailed({kind: 'error'}));
      const words = await page.waitForFunction(([loading, failed]) => {
        const a = document.getElementById('a')?.innerText ?? '';
        const b = document.getElementById('b')?.innerText ?? '';
        return a.includes(loading) && b.includes(failed) ? {a, b} : false;
      }, [loading, failed], {timeout: 8000}).then((handle) => handle.jsonValue(), async () => page.evaluate(() => ({
        a: document.getElementById('a')?.innerText, b: document.getElementById('b')?.innerText})));
      expect(run, words.a?.includes(loading) && words.b?.includes(failed), {case: `sf-message-log in ${lang}: «${loading}», «${failed}»`, got: words});
    } catch (error) {
      expect(run, false, {case: `sf-message-log in ${lang}: the run did not finish`, message: String(error.message).split('\n')[0]});
    }
  }
  expect(run, !errors.length, {case: 'languages: console clean', errors: errors.slice(0, 5)});
  runs.push(run);
  await context.close();
};

try {
  for (const name of BROWSERS) {
    const browser = await playwright[name].launch(name === 'chromium' ? {ignoreDefaultArgs: ['--hide-scrollbars']} : {});
    try {
      for (const width of WIDTHS) for (const theme of THEMES) for (let load = 1; load <= LOADS; load += 1) await one(name, browser, width, theme, load);
      await languages(name, browser);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}

const report = {browsers: BROWSERS, widths: WIDTHS, themes: THEMES, loads: LOADS, runs: runs.length, checks, failed: failures.length, failures};
if (process.env.PROBE_JSON) await writeFile(process.env.PROBE_JSON, `${JSON.stringify(report, null, 1)}\n`);
if (failures.length) {
  console.error(JSON.stringify(failures.slice(0, 12), null, 1));
  process.exit(1);
}
console.log(JSON.stringify({ok: true, runs: runs.length, checks, browsers: BROWSERS, widths: WIDTHS, themes: THEMES, loads: LOADS}));

#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
//
// simai.property-view-port 1.24.0 (Larena T-039) in this package's copy of
// sf-view-properties (1.41.0, ported from the View set's sf-view-properties
// 1.40.0, View 1.28.0), measured on the built bytes by real clicks and typing.
// The View set's probe of the same name, served over HTTP as a distr and run
// in every engine:
//
// 1. lost: the host writes and then loses its answer (it throws a network
//    error once). The first press carries client_key, 32 lowercase hex digits,
//    and the host writes once.
// 2. again: the person presses again with the same values; the same client
//    key reaches the host, which answers it with what the first press did --
//    one write, one record, no conflict with itself.
// 3. created (create only): the created record is shown in mode auto with its
//    edit (the mode is set before record-id, so the read is not a create's).
// 4. new: the save after an applied one has a new client key; a host that
//    throws before writing keeps it; a value changed after the error goes with
//    a new one and is applied.
// 5. double: a double click while the save is on its way sends one request.
// 6. legacy: a host on 1.23.0 gets no client_key at all.
//
// group.save (mode auto), record.save (mode edit, every group open) and
// record.create (mode create) each.
//
// Environment: PROBE_BROWSERS (chromium,firefox,webkit; default chromium),
// PROBE_WIDTHS (default 1440,390), PROBE_THEMES (default light; dark also
// emulates prefers-color-scheme), PROBE_LOADS (default 1), PROBE_JSON (a file
// for the full report).
import {createServer} from 'node:http';
import {readFile, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import * as playwright from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const BROWSERS = (process.env.PROBE_BROWSERS || 'chromium').split(',').filter(Boolean);
const WIDTHS = (process.env.PROBE_WIDTHS || '1440,390').split(',').map(Number).filter(Boolean);
const THEMES = (process.env.PROBE_THEMES || 'light').split(',').filter(Boolean);
const LOADS = Math.max(1, Number.parseInt(process.env.PROBE_LOADS || '1', 10) || 1);
const HEX = /^[0-9a-f]{32}$/u;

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
const modules = [
  'core/core/js/core.js', 'core/core/js/smart-base.js', 'smart/smart/icon/js/icon.js', 'smart/smart/badge/js/badge.js',
  'smart/smart/input/js/input.js', 'smart/smart/button-icon/js/button-icon.js', 'smart/smart/button/js/button.js',
  'smart/smart/dropdown/js/dropdown.js', 'smart/smart/list-item/js/list-item.js', 'smart/smart/spinner/js/spinner.js',
  'smart/smart/drawer/js/drawer.js', 'smart/smart/field-renderers/js/field-renderers.js',
  'smart/smart/menu-context/js/menu-context.js', 'smart/smart/tabs/js/tabs.js', 'smart/smart/popover/js/popover.js',
  'smart/smart/button-copy/js/button-copy.js', 'smart/smart/empty-state/js/empty-state.js',
  'smart/smart/view-properties/js/view-properties.js',
];
const PRODUCTS = {core: ['core', 'core'], rule: ['core', 'rule'], component: ['component', 'component'], smart: ['smart', 'smart'], utility: ['utility', 'utility']};
const served = (path) => `/d/${path.split('/').slice(1).join('/')}`;

// The data's owner: one record, its revision, and the answers it gave per
// client key (client-key-replay). `lose` makes the next save write and then
// throw, as an answer lost on the network; `fail` throws before writing;
// `delay` answers after that many ms.
const CARD = (mode, version, theme) => `<!doctype html><html class="theme-${theme}" lang="ru"><head><meta charset="utf-8">
${styles.map((path) => `<link rel="stylesheet" href="${served(path)}">`).join('\n')}</head>
<body style="margin:0;padding:16px">
<script>
window.db = {revision: '8', title: 'Альфа', records: 0, writes: 0, replays: {}, lose: false, fail: false, delay: 0};
window.asked = [];
const record = (empty) => ({record_id: empty ? null : 'client-1', collection: 'clients', revision: empty ? null : window.db.revision,
  label: 'Клиент', actions: empty ? [] : ['record.edit'],
  sections: [{key: 'main', label: 'Основное', groups: [{key: 'about', label: 'О клиенте', fields: [
    {key: 'title', label: 'Название', propertyType: 'string', value: empty ? null : window.db.title}]}]}]});
window.host = {
  version: ${JSON.stringify(version)}, capabilities: ['client-key-replay'],
  async raise(intent, payload) {
    if (intent === 'record.load') return {answer: 'applied', record: record(payload?.mode === 'create')};
    if (!['group.save', 'record.save', 'record.create'].includes(intent)) return {answer: 'unavailable', reason: 'unknown-intent'};
    window.asked.push({intent, key: Object.hasOwn(payload, 'client_key') ? payload.client_key : '(none)',
      revision: payload.revision ?? null, title: payload.values?.title ?? null});
    const db = window.db;
    if (db.delay) await new Promise((done) => setTimeout(done, db.delay));
    if (db.fail) {
      db.fail = false;
      throw new TypeError('Failed to fetch');
    }
    if (payload.client_key && db.replays[payload.client_key]) return db.replays[payload.client_key];
    let answer;
    if (intent === 'record.create') {
      db.records += 1;
      db.title = payload.values.title;
      answer = {answer: 'applied', record_id: 'client-1', record: record(false)};
    } else {
      if (String(payload.revision) !== db.revision) {
        return {answer: 'refused', reason: 'revision_moved', revision: db.revision, message: 'Запись уже изменена'};
      }
      db.revision = String(Number(db.revision) + 1);
      db.title = payload.values.title ?? db.title;
      answer = {answer: 'applied', record: record(false), revision: db.revision};
    }
    db.writes += 1;
    if (payload.client_key) db.replays[payload.client_key] = answer;
    if (db.lose) {
      db.lose = false;
      throw new TypeError('Failed to fetch');
    }
    return answer;
  },
};
document.addEventListener('sf-host-port-request', (event) => {
  if (event.target.id === 'v') event.detail.component.setHostPort(window.host);
});
</script>
<sf-view-properties id="v" collection="clients" mode="${mode}" full${mode === 'create' ? '' : ' record-id="client-1"'}></sf-view-properties>
${modules.map((path) => `<script type="module" src="${served(path)}"></script>`).join('\n')}</body></html>`;

const TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8'};
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/card.html') {
    response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    return response.end(CARD(url.searchParams.get('mode') || 'auto', url.searchParams.get('version') || '1.24.0', url.searchParams.get('theme') || 'light'));
  }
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
// navigation aborts its download (status 2152398850, NS_BINDING_ABORTED), as
// the earlier desks recorded; the probe's host throws "Failed to fetch" on
// purpose (a lost answer), which the card may log. Neither is the card's fault.
const KNOWN = /downloadable font: download failed .*status=2152398850|Failed to fetch/u;

const failures = [];
const runs = [];
let checks = 0;
const expect = (run, ok, detail) => {
  checks += 1;
  if (!ok) failures.push({...run, ...detail});
  return ok;
};

const intentOf = {auto: 'group.save', edit: 'record.save', create: 'record.create'};
const MODES = (process.env.PROBE_MODES || 'auto,edit,create').split(',').filter(Boolean);

const open = async (browser, {mode, version, width, theme}) => {
  const context = await browser.newContext({viewport: {width, height: width < 768 ? 844 : 900}, colorScheme: theme === 'dark' ? 'dark' : 'light'});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => {
    if (!/Automatic publicPath/u.test(error.message) && !KNOWN.test(error.message)) errors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' && !KNOWN.test(message.text())) errors.push(message.text());
  });
  await page.goto(`${origin}/card.html?mode=${mode}&version=${version}&theme=${theme}`);
  await page.waitForFunction(() => document.querySelector('#v .sf-property-view-field[data-field="title"]'), null, {timeout: 15000});
  await page.waitForTimeout(300);
  return {context, page, errors};
};

const look = (page) => page.evaluate(() => {
  const view = document.getElementById('v');
  const input = view.querySelector('.sf-property-view-field[data-field="title"] input');
  return {
    asked: window.asked.splice(0),
    db: {revision: window.db.revision, title: window.db.title, records: window.db.records, writes: window.db.writes},
    input: input ? input.value : null,
    mode: view.getAttribute('mode'),
    state: view.getAttribute('data-state'),
    alert: [...view.querySelectorAll('.sf-property-view-conflict[role="alert"]')].map((node) => node.textContent.trim()),
  };
});

const type = async (page, text) => {
  const input = page.locator('#v .sf-property-view-field[data-field="title"] input').filter({visible: true}).first();
  await input.click();
  await input.fill('');
  await page.keyboard.type(text);
};
const saveButton = (page) => page.locator('#v [data-action="save"], #v [data-action="create"]').filter({visible: true}).first();
const press = async (page) => {
  await saveButton(page).click();
  await page.waitForTimeout(500);
};
// False when the record offers no edit (a mutant, a created record not shown):
// the case is noted rather than the probe stopped by a timeout.
const startEdit = async (page, mode) => {
  if (mode !== 'auto') return true;
  const edit = page.locator('#v [data-action="edit"]').filter({visible: true}).first();
  if (!await edit.waitFor({timeout: 4000}).then(() => true, () => false)) return false;
  await edit.click();
  await page.waitForTimeout(200);
  return true;
};

const run = async (browser, base) => {
  const {mode} = base;
  const result = {...base, cases: {}};
  const at = (name) => ({...base, case: name});
  let context = null;
  let page = null;
  let errors = [];
  try {
    // A card that refuses the host's edition never draws its fields: noted.
    ({context, page, errors} = await open(browser, {...base, version: '1.24.0'}));
    // 1. A press whose answer is lost: the host wrote, then threw.
    expect(at('edit offered'), await startEdit(page, mode), {});
    await type(page, 'Бета');
    await page.evaluate(() => { window.db.lose = true; });
    await press(page);
    const lost = await look(page);
    result.cases.lost = lost;
    const first = lost.asked[0]?.key;
    expect(at('lost: one press, a 32-hex client_key, one write'),
      lost.asked.length === 1 && lost.asked[0].intent === intentOf[mode] && HEX.test(first ?? '') && lost.db.writes === 1, {got: lost});
    // 2. Pressed again with the same values: the same client key, answered by the replay.
    await press(page);
    const again = await look(page);
    result.cases.again = again;
    expect(at('again: the same client key, nothing written twice, no conflict'),
      again.asked.length === 1 && again.asked[0].key === first && again.db.writes === 1
        && (mode === 'create' ? again.db.records === 1 : again.db.revision === '9') && !again.alert.length, {got: again, first});
    if (mode === 'create') {
      // 3. The created record is shown as any record: read in auto, with its edit.
      const shown = await page.locator('#v [data-action="edit"]').filter({visible: true}).first()
        .waitFor({timeout: 4000}).then(() => true, () => false);
      const held = await page.evaluate(() => ({mode: document.getElementById('v').getAttribute('mode'), id: document.getElementById('v').record?.record_id ?? null}));
      result.cases.created = {shown, held};
      expect(at('created: shown in mode auto with its edit'), shown && held.mode === 'auto' && held.id === 'client-1', {got: {shown, held}});
      await page.evaluate(() => { window.asked.length = 0; });
    }
    // 4. After the applied answer the next save has a new client key; a network
    //    error before the write keeps it; a changed value makes a new one.
    if (!expect(at('edit offered after the save'), await startEdit(page, mode === 'create' ? 'auto' : mode), {got: await look(page)})) return result;
    await type(page, 'Гамма');
    await page.evaluate(() => { window.db.fail = true; });
    await press(page);
    const failed = await look(page);
    result.cases.failed = failed;
    const third = failed.asked[0]?.key;
    expect(at('new: the save after an applied one has a new client key'),
      failed.asked.length === 1 && HEX.test(third ?? '') && third !== first, {got: failed, first});
    await type(page, 'Дельта');
    await press(page);
    const changed = await look(page);
    result.cases.changed = changed;
    const fourth = changed.asked[0]?.key;
    expect(at('changed: a value changed after an error has a new client key and is applied'),
      changed.asked.length === 1 && HEX.test(fourth ?? '') && fourth !== third && changed.db.title === 'Дельта', {got: changed, third});
    // 5. A double click while the save is on its way: one request (the busy guard).
    if (expect(at('edit offered before the double click'), await startEdit(page, mode === 'create' ? 'auto' : mode), {got: await look(page)})) {
      await type(page, 'Эпсилон');
      await page.evaluate(() => { window.db.delay = 1200; });
      await saveButton(page).dblclick();
      await page.waitForTimeout(1900);
      await page.evaluate(() => { window.db.delay = 0; });
      const twice = await look(page);
      result.cases.twice = twice;
      expect(at('double: a double click while the save is on its way sends one request'),
        twice.asked.length === 1 && HEX.test(twice.asked[0]?.key ?? '') && twice.asked[0].key !== fourth && twice.db.title === 'Эпсилон', {got: twice, fourth});
    }
    expect(at('console clean'), errors.length === 0, {got: errors});
  } catch (error) {
    expect(at('ran to the end'), false, {got: String(error?.stack || error).slice(0, 600)});
  } finally {
    await context?.close();
  }
  return result;
};

// A host on 1.23.0 gets no client_key: its payloads are closed.
const legacy = async (browser, base) => {
  const {mode} = base;
  const at = (name) => ({...base, legacy: true, case: name});
  let got = null;
  let context = null;
  let page = null;
  let errors = [];
  try {
    ({context, page, errors} = await open(browser, {...base, version: '1.23.0'}));
    expect(at('edit offered'), await startEdit(page, mode), {});
    await type(page, 'Бета');
    await press(page);
    got = await look(page);
    expect(at('legacy: a 1.23.0 host gets no client_key and one write'),
      got.asked.length === 1 && got.asked[0].key === '(none)' && got.db.writes === 1, {got});
    expect(at('console clean'), errors.length === 0, {got: errors});
  } catch (error) {
    expect(at('ran to the end'), false, {got: String(error?.stack || error).slice(0, 600)});
  } finally {
    await context?.close();
  }
  return {...base, legacy: true, got};
};

try {
  for (const name of BROWSERS) {
    const browser = await playwright[name].launch({headless: true, ...(name === 'chromium' ? {ignoreDefaultArgs: ['--hide-scrollbars']} : {})});
    try {
      for (let load = 1; load <= LOADS; load += 1) {
        for (const width of WIDTHS) {
          for (const theme of THEMES) {
            for (const mode of MODES) runs.push(await run(browser, {browser: name, load, width, theme, mode}));
          }
        }
      }
      for (const mode of MODES) runs.push(await legacy(browser, {browser: name, load: 1, width: WIDTHS[0], theme: 'light', mode}));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}

const report = {browsers: BROWSERS, widths: WIDTHS, themes: THEMES, loads: LOADS, runs: runs.length, checks, failed: failures.length, failures, results: runs};
if (process.env.PROBE_JSON) await writeFile(process.env.PROBE_JSON, `${JSON.stringify(report, null, 2)}\n`);
if (failures.length) {
  console.error(JSON.stringify(failures.slice(0, 20), null, 2));
  console.error(`PROPERTY_VIEW_SAVE_CLIENT_KEY_FAILED ${failures.length} of ${checks} checks, ${runs.length} runs`);
  process.exit(1);
}
console.log(`PROPERTY_VIEW_SAVE_CLIENT_KEY_OK ${runs.length} runs, ${checks} checks, ${BROWSERS.join(',')} x ${WIDTHS.join('/')} x ${THEMES.join('/')} x ${LOADS} load(s)`);

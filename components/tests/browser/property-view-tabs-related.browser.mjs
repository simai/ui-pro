#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
//
// The record card tabs fix of the View set (View 1.27.0, view-5440809a1c9b),
// ported to this package's copies (sf-view-properties 1.37.2, sf-view 1.47.2).
// This probe is the View set's own (ui-view package/tests/browser at that
// release) with the pro bundle's modules (no view-common: these copies are
// older than it), the phone's list of sections, and the event and attribute
// semantics checked as well.
//
// A record card with three tabs -- «Обзор» (fields), «Сайты» and «Лицензии»
// (each a related group drawn by sf-view) -- served over HTTP with a model
// host, driven by real clicks (Larena, the update-server cabinet, 2026-12-14):
//
// 1. Switching «Лицензии» -> «Сайты» shows the sites, never a licence, not
//    even while the sites are on their way (the host answers slowly): before
//    1.37.2 the card kept one sf-view for every section and wrote only
//    port-group on it, so «Сайты» listed the licences through the port it was
//    given for them. Every turn sends sf-view-properties-section
//    {section, record_id}; opening the card sends none.
// 2. «Показать все» under «Сайты» opens the sites (list.open goes to the port
//    of the group on screen).
// 3. Back from that list, and Back from another page, open the card on the
//    tab the person left: the host keeps the key from
//    sf-view-properties-section (?record_section=) and writes it back as the
//    attribute section (1.37.2). On the phone the card opens that section's
//    screen.
// 4. Another composer: a bare sf-view whose port-group is written again asks
//    for its port again (sf-view 1.47.2), and its «Показать все» goes to the
//    new group.
// 5. The attribute section (wide only): written at load it wins over the
//    section group.load answers and sends nothing; an unknown key is ignored;
//    written after ready the card turns quietly; a person's press after it
//    sends the event.
//
// The page refuses the back-forward cache (Cache-Control: no-store and an
// unload listener), so Back draws the card anew; a page restored from the
// cache is reported, not counted.
//
// Environment (the package gate runs the defaults): PROBE_BROWSERS
// (chromium,firefox,webkit; default chromium), PROBE_WIDTHS (default
// 1440,390), PROBE_LOADS (default 1), PROBE_JSON (a file for the full report).
import {createServer} from 'node:http';
import {readFile, writeFile} from 'node:fs/promises';
import {extname, join, resolve} from 'node:path';
import * as playwright from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const BROWSERS = (process.env.PROBE_BROWSERS || 'chromium').split(',').filter(Boolean);
const WIDTHS = (process.env.PROBE_WIDTHS || '1440,390').split(',').map(Number).filter(Boolean);
const LOADS = Number(process.env.PROBE_LOADS || 1);
const SLOW = 600;

const styles = [
  'core/core/css/core.css', 'core/core/css/utility.full.css',
  'component/component/badges/css/badges.css', 'component/component/avatars/css/avatars.css',
  'component/component/reference-link/css/reference-link.css',
  'component/component/inputs/css/inputs.css', 'component/component/tree/css/tree.css',
  'component/component/buttons/css/buttons.css', 'component/component/dropdown/css/dropdown.css',
  'smart/smart/drawer/css/drawer.css', 'smart/smart/popover/css/popover.css',
  'component/component/icon-buttons/css/icon-buttons.css', 'smart/smart/button-copy/css/button-copy.css',
  'smart/smart/empty-state/css/empty-state.css', 'component/component/featured-icon/css/featured-icon.css',
  'component/component/skeleton/css/skeleton.css', 'smart/smart/view-properties/css/view-properties.css',
  'smart/smart/sortable/css/sortable.css', 'smart/smart/view-table/css/view-table.css',
  'smart/smart/resizer/css/resizer.css', 'component/component/pagination/css/pagination.css',
];
const modules = [
  'core/core/js/core.js', 'core/core/js/smart-base.js', 'smart/smart/icon/js/icon.js', 'smart/smart/badge/js/badge.js',
  'smart/smart/avatar/js/avatar.js', 'smart/smart/reference-link/js/reference-link.js',
  'smart/smart/input/js/input.js', 'smart/smart/tree/js/tree.js', 'smart/smart/tree-item/js/tree-item.js',
  'smart/smart/button-icon/js/button-icon.js', 'smart/smart/button/js/button.js',
  'smart/smart/dropdown/js/dropdown.js', 'smart/smart/list-item/js/list-item.js',
  'smart/smart/checkbox/js/checkbox.js', 'smart/smart/spinner/js/spinner.js', 'smart/smart/drawer/js/drawer.js',
  'smart/smart/tag/js/tag.js', 'smart/smart/switch/js/switch.js', 'smart/smart/segmented/js/segmented.js',
  'smart/smart/field-renderers/js/field-renderers.js', 'smart/smart/sortable/js/sortable.js',
  'smart/smart/menu-context/js/menu-context.js', 'smart/smart/tabs/js/tabs.js',
  'smart/smart/pagination/js/pagination.js', 'smart/smart/resizer/js/resizer.js',
  'smart/smart/view-table/js/view-table.js',
  'smart/smart/view/js/view.js', 'smart/smart/popover/js/popover.js',
  'smart/smart/button-copy/js/button-copy.js', 'smart/smart/empty-state/js/empty-state.js',
  'smart/smart/view-properties/js/view-properties.js',
];
// Served as a distr (/d/<product>/...), so the Loader finds what it fetches
// beside core.js: the probe output holds <product>/<product>/... (the free
// output's layout, scripts/probe-layout.mjs), the rule product in core/rule.
const PRODUCTS = {core: ['core', 'core'], rule: ['core', 'rule'], component: ['component', 'component'], smart: ['smart', 'smart'], utility: ['utility', 'utility']};
const served = (path) => `/d/${path.split('/').slice(1).join('/')}`;
const head = () => `<!doctype html><html class="theme-light" lang="ru"><head><meta charset="utf-8">
${styles.map((path) => `<link rel="stylesheet" href="${served(path)}">`).join('\n')}</head>`;
const scripts = () => modules.map((path) => `<script type="module" src="${served(path)}"></script>`).join('\n');

// The model host, shared by the card and the composer page: a list port per
// group (8 rows, so a cap of 5 offers «Показать все»), answered after SLOW ms.
const HOST = `
window.__log = [];
window.__restored = false;
addEventListener('pageshow', (event) => { if (event.persisted) window.__restored = true; });
addEventListener('unload', () => {});
const NAMES = {sites: 'Сайт', licences: 'Лицензия'};
const listPort = (group, record) => ({
  version: '1.6.0', capabilities: [],
  async raise(intent, payload) {
    window.__log.push({intent, group, record});
    if (intent === 'list.open') {
      setTimeout(() => location.assign('/list.html?group=' + group + '&record=' + record), 0);
      return {answer: 'applied'};
    }
    if (intent !== 'query.change') return {answer: 'applied'};
    await new Promise((done) => setTimeout(done, ${SLOW}));
    const records = Array.from({length: 8}, (_, index) => ({id: group + '-' + index, name: NAMES[group] + ' ' + (index + 1), revision: 'r1', actions: []}));
    return {answer: 'applied', sequence: payload.sequence, data: {records, total: 8,
      columns: [{key: 'name', label: 'Название', role: 'title', width: 240}],
      echo: {search: payload.query?.search ?? '', filters: {}, sort: [], page: payload.query?.page ?? 1, per_page: 10}}};
  },
});
document.addEventListener('sf-host-port-request', (event) => {
  const context = event.detail?.context ?? {};
  window.__log.push({intent: 'port-request', owner: context.owner, record: context.record, group: context.group});
  if (event.target.localName === 'sf-view' && context.group) event.detail.component.setHostPort(listPort(context.group, context.record));
});
`;

const CARD = () => `${head()}<body style="margin:0">
<script>${HOST}
const SECTIONS = [
  {key: 'overview', label: 'Обзор', groups: [{key: 'about', label: 'Сервер', fields: [{key: 'title', label: 'Название', propertyType: 'string', value: 'Сервер обновлений'}]}]},
  {key: 'sites', label: 'Сайты', groups: [{key: 'sites', label: 'Сайты', kind: 'related', fields: []}]},
  {key: 'licences', label: 'Лицензии', groups: [{key: 'licences', label: 'Лицензии', kind: 'related', fields: []}]},
];
const SECTION_OF = {about: 'overview', sites: 'sites', licences: 'licences'};
const record = (only) => ({record_id: 'r1', collection: 'servers', revision: '1', label: 'Сервер обновлений', actions: [],
  sections: SECTIONS.map((section) => ({...section, groups: section.groups.map((group) => (group.key === only || group.kind === 'related'
    ? group : {...group, fields: [], field_count: group.fields.length}))}))});
window.cardPort = {version: '1.15.0', capabilities: ['group-load'],
  async raise(intent, payload) {
    window.__log.push({intent, group: payload?.group ?? null});
    if (intent === 'group.load') {
      const group = payload.group ?? 'about';
      return {answer: 'applied', record: record(group), group, section: SECTION_OF[group], revision: '1'};
    }
    return {answer: 'unavailable', reason: 'unknown-intent'};
  }};
// The host part Larena builds: the section is kept in the address and written back.
const params = new URLSearchParams(location.search);
document.addEventListener('sf-view-properties-section', (event) => {
  window.__log.push({intent: 'section-event', section: event.detail?.section, record: event.detail?.record_id});
  const next = new URLSearchParams(location.search);
  next.set('record_section', event.detail.section);
  history.replaceState(history.state, '', location.pathname + '?' + next);
});
document.addEventListener('sf-host-port-request', (event) => {
  if (event.target.id === 'v') event.detail.component.setHostPort(window.cardPort);
});
</script>
<sf-view-properties id="v" collection="servers" mode="view" full sections-as="tabs"${''}></sf-view-properties>
<script>
const view = document.getElementById('v');
if (params.get('record_section')) view.setAttribute('section', params.get('record_section'));
view.setAttribute('record-id', params.get('record') || 'r1');
</script>
<p><a id="away" href="/other.html">Другая страница</a></p>
${scripts()}</body></html>`;

const COMPOSER = () => `${head()}<body style="margin:0"><script>${HOST}</script>
<sf-view id="list" chrome="" row-cap="5" port-owner="dashboard" port-record="r1" port-group="sites">
  <sf-view-table slot="content" toolbar="false"></sf-view-table>
</sf-view>
${scripts()}</body></html>`;

// View 1.27.1 (sf-view 1.47.3 here): the same composer with the table's own
// toolbar, so a person can search before the group changes.
const COMPOSER_SEARCH = () => `${head()}<body style="margin:0"><script>${HOST}</script>
<sf-view id="list" row-cap="5" port-owner="dashboard" port-record="r1" port-group="sites">
  <sf-view-table slot="content"></sf-view-table>
</sf-view>
<button id="elsewhere" type="button">elsewhere</button>
${scripts()}</body></html>`;

const PLAIN = (title, id) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${title}</title></head><body><h1 id="${id}">${title}</h1><script>addEventListener('unload', () => {});</script></body></html>`;

const TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8'};
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const send = (body, type = 'text/html; charset=utf-8') => {
    response.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-store'});
    response.end(body);
  };
  if (url.pathname === '/card.html') return send(CARD());
  if (url.pathname === '/composer.html') return send(COMPOSER());
  if (url.pathname === '/composer-search.html') return send(COMPOSER_SEARCH());
  if (url.pathname === '/list.html') return send(PLAIN(`list:${url.searchParams.get('group')}`, 'list'));
  if (url.pathname === '/other.html') return send(PLAIN('other', 'other'));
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

const failures = [];
const runs = [];
const note = (run, detail) => { failures.push({...run, ...detail}); };

// The related rows on screen: table rows wide, list rows on a phone.
const ROWS = 'sf-view.sf-property-view-related tbody tr, sf-view.sf-property-view-related .sf-table-list-item';
// What the card shows: the chosen section, the selected tab's text and the
// related rows on screen.
const card = (page) => page.evaluate((ROWS) => {
  const view = document.getElementById('v');
  const rows = [...document.querySelectorAll(ROWS)]
    .map((row) => row.innerText.trim()).filter(Boolean);
  const tab = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')]
    .map((node) => node.textContent.trim()).filter(Boolean);
  return {section: view?.selectedSection ?? null, tab, rows, restored: window.__restored, url: location.pathname + location.search};
}, ROWS);
const ready = (page) => page.waitForFunction(() => customElements.get('sf-view-properties')
  && document.getElementById('v')?.getAttribute('data-state') === 'ready', null, {timeout: 15000});
const rowsOf = (page, word) => page.waitForFunction(([word, ROWS]) => {
  const rows = [...document.querySelectorAll(ROWS)].map((row) => row.innerText);
  return rows.length > 0 && rows.every((text) => text.includes(word));
}, [word, ROWS], {timeout: 10000}).then(() => true, () => false);
// A real press on the tab named so: the first visible element with that name
// and role tab (sf-tabs draws buttons with role tab). On the phone this copy
// draws the sections as a list, each its own screen: back to the list when a
// section's screen is open, then the section's own button.
const pressTab = async (page, name) => {
  const tab = page.getByRole('tab', {name, exact: true}).filter({visible: true}).first();
  if (await tab.count()) return tab.click();
  const back = page.locator('sf-view-properties [data-action="phone-back"]').filter({visible: true}).first();
  if (await back.count()) {
    await back.click();
    await page.locator('sf-view-properties [data-phone-section]').filter({visible: true}).first().waitFor({timeout: 5000});
  }
  await page.locator('sf-view-properties [data-phone-section]').filter({visible: true, hasText: name}).first().click();
};
// The sf-view-properties-section events since the page loaded, as section@record.
const events = (page) => page.evaluate(() => window.__log.filter((entry) => entry.intent === 'section-event')
  .map((entry) => `${entry.section}@${entry.record}`));

const one = async (browserName, browser, width, load) => {
  const run = {browser: browserName, width, load};
  const context = await browser.newContext({viewport: {width, height: 900}});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const steps = {};
  try {
    await page.goto(`${origin}/card.html?record=r1`);
    await ready(page);
    steps.opened = await card(page);
    if (steps.opened.section !== 'overview') note(run, {case: 'the card opens on «Обзор»', got: steps.opened});
    if ((await events(page)).length) note(run, {case: 'opening the card sends no section event', got: await events(page)});

    await pressTab(page, 'Лицензии');
    const licences = await rowsOf(page, 'Лицензия');
    steps.licences = await card(page);
    if (!licences) note(run, {case: '«Лицензии» lists the licences', got: steps.licences});

    // Bug 1: «Сайты» after «Лицензии». Looked at while the sites are on
    // their way, then once they came.
    await pressTab(page, 'Сайты');
    await page.waitForTimeout(SLOW / 3);
    steps.sitesWaiting = await card(page);
    if (steps.sitesWaiting.rows.some((text) => text.includes('Лицензия'))) {
      note(run, {case: '«Сайты» shows no licence while the sites are on their way', got: steps.sitesWaiting});
    }
    const sites = await rowsOf(page, 'Сайт');
    steps.sites = await card(page);
    if (!sites || steps.sites.section !== 'sites') note(run, {case: '«Сайты» after «Лицензии» lists the sites', got: steps.sites});
    steps.events = await events(page);
    if (steps.events.join() !== 'licences@r1,sites@r1') {
      note(run, {case: 'each press sends sf-view-properties-section {section, record_id}: licences@r1, then sites@r1', got: steps.events});
    }

    // «Показать все» goes to the sites.
    const showAll = page.locator('sf-view.sf-property-view-related [data-show-all]').filter({visible: true}).first();
    await Promise.all([page.waitForURL(/\/list\.html/u, {timeout: 10000}), showAll.click()]);
    steps.list = new URL(page.url()).searchParams.get('group');
    if (steps.list !== 'sites') note(run, {case: '«Показать все» under «Сайты» opens the sites', got: steps.list});

    // Bug 2: Back from the list opens the card on «Сайты».
    await page.goBack();
    await ready(page);
    await rowsOf(page, 'Сайт');
    steps.backFromList = await card(page);
    if (steps.backFromList.restored) note(run, {case: 'Back drew the card anew (not from the back-forward cache)', got: steps.backFromList});
    if (steps.backFromList.section !== 'sites' || !steps.backFromList.rows.length
      || !steps.backFromList.rows.every((text) => text.includes('Сайт'))) {
      note(run, {case: 'Back from «Показать все» opens «Сайты» with the sites', got: steps.backFromList});
    }
    if ((await events(page)).length) note(run, {case: 'a card opened on the section the host wrote sends no event', got: await events(page)});

    // Back from another page opens the tab left: «Лицензии» this time.
    await pressTab(page, 'Лицензии');
    await rowsOf(page, 'Лицензия');
    await Promise.all([page.waitForURL(/\/other\.html/u, {timeout: 10000}), page.locator('#away').click()]);
    await page.goBack();
    await ready(page);
    await rowsOf(page, 'Лицензия');
    steps.backFromOther = await card(page);
    if (steps.backFromOther.section !== 'licences' || !steps.backFromOther.rows.length
      || !steps.backFromOther.rows.every((text) => text.includes('Лицензия'))) {
      note(run, {case: 'Back from another page opens «Лицензии» with the licences', got: steps.backFromOther});
    }
  } catch (error) {
    note(run, {case: 'the run did not finish', message: String(error.message).split('\n')[0], steps});
  }
  if (errors.length) note(run, {case: 'console errors', errors: errors.slice(0, 5)});
  runs.push({...run, steps});
  await context.close();
};

// The attribute section, wide: at load, unknown, written after ready, then a press.
const semantics = async (browserName, browser) => {
  const run = {browser: browserName, width: 1440, load: 'semantics'};
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const steps = {};
  try {
    await page.goto(`${origin}/card.html?record=r1&record_section=licences`);
    await ready(page);
    const licences = await rowsOf(page, 'Лицензия');
    steps.atLoad = {...await card(page), events: await events(page)};
    if (!licences || steps.atLoad.section !== 'licences' || steps.atLoad.events.length) {
      note(run, {case: 'section="licences" at load wins over the answered «Обзор» and sends nothing', got: steps.atLoad});
    }
    await page.goto(`${origin}/card.html?record=r1&record_section=nope`);
    await ready(page);
    steps.unknown = {...await card(page), events: await events(page)};
    if (steps.unknown.section !== 'overview' || steps.unknown.events.length) {
      note(run, {case: 'an unknown section key is ignored and sends nothing', got: steps.unknown});
    }
    await page.evaluate(() => document.getElementById('v').setAttribute('section', 'sites'));
    const sites = await rowsOf(page, 'Сайт');
    steps.written = {...await card(page), events: await events(page)};
    if (!sites || steps.written.section !== 'sites' || steps.written.events.length) {
      note(run, {case: 'section written after ready turns to «Сайты» quietly', got: steps.written});
    }
    await pressTab(page, 'Лицензии');
    await rowsOf(page, 'Лицензия');
    steps.pressed = await events(page);
    if (steps.pressed.join() !== 'licences@r1') note(run, {case: 'a press after the host wrote the section sends licences@r1', got: steps.pressed});
  } catch (error) {
    note(run, {case: 'the semantics run did not finish', message: String(error.message).split('\n')[0], steps});
  }
  runs.push({...run, steps});
  await context.close();
};

// Another composer: port-group written again on a connected sf-view.
const composer = async (browserName, browser) => {
  const run = {browser: browserName, width: 1440, load: 'composer'};
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const steps = {};
  try {
    await page.goto(`${origin}/composer.html`);
    await page.waitForFunction(() => customElements.get('sf-view') && document.querySelectorAll('#list tbody tr, #list .sf-table-list-item').length > 0, null, {timeout: 15000});
    await page.evaluate(() => document.getElementById('list').setAttribute('port-group', 'licences'));
    const moved = await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('#list tbody tr, #list .sf-table-list-item')].map((row) => row.innerText);
      return rows.length > 0 && rows.every((text) => text.includes('Лицензия'));
    }, null, {timeout: 6000}).then(() => true, () => false);
    steps.asked = await page.evaluate(() => window.__log.filter((entry) => entry.intent === 'port-request').map((entry) => entry.group));
    if (!moved || steps.asked.join() !== 'sites,licences') note(run, {case: 'a written port-group asks for the port again and lists the new group', got: steps});
    const showAll = page.locator('#list [data-show-all]').filter({visible: true}).first();
    await Promise.all([page.waitForURL(/\/list\.html/u, {timeout: 6000}), showAll.click()]);
    steps.list = new URL(page.url()).searchParams.get('group');
    if (steps.list !== 'licences') note(run, {case: '«Показать все» after a written port-group opens the new group', got: steps.list});
  } catch (error) {
    note(run, {case: 'the composer run did not finish', message: String(error.message).split('\n')[0], steps});
  }
  runs.push({...run, steps});
  await context.close();
};

// A search typed in the toolbar, then port-group written again: the box shows
// the new group's (empty) search, as the query does (View 1.27.1, sf-view 1.47.3).
// focused: the person's focus is still in the box when the group is written;
// the box follows too (View 1.28.0, sf-view 1.51.3 there, desk R2-a; sf-view
// 1.47.4 here), and keeps the focus.
const composerSearch = async (browserName, browser, {focused = false} = {}) => {
  const run = {browser: browserName, width: 1440, load: focused ? 'composer-search-focused' : 'composer-search'};
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const page = await context.newPage();
  const steps = {};
  try {
    await page.goto(`${origin}/composer-search.html`);
    await page.waitForFunction(() => customElements.get('sf-view') && document.querySelectorAll('#list tbody tr, #list .sf-table-list-item').length > 0, null, {timeout: 15000});
    const box = page.locator('#list .sf-search-input input, #list sf-input[name="sf_table_search"] input').filter({visible: true}).first();
    await box.click();
    await page.keyboard.type('Сайт 1');
    await page.waitForFunction(() => document.getElementById('list').query?.search === 'Сайт 1', null, {timeout: 6000});
    if (!focused) await page.locator('#elsewhere').click();
    steps.typed = await box.inputValue();
    steps.focusedBefore = await box.evaluate((node) => node === node.getRootNode().activeElement || node.contains(document.activeElement) || document.activeElement === node);
    await page.evaluate(() => document.getElementById('list').setAttribute('port-group', 'licences'));
    // While the new group is on its way (the host answers after SLOW ms).
    await page.waitForTimeout(SLOW / 4);
    steps.waiting = await box.inputValue();
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('#list tbody tr, #list .sf-table-list-item')].map((row) => row.innerText);
      return rows.length > 0 && rows.every((text) => text.includes('Лицензия'));
    }, null, {timeout: 6000}).catch(() => {});
    steps.after = {box: await box.inputValue(), query: await page.evaluate(() => document.getElementById('list').query?.search ?? null)};
    if (steps.typed !== 'Сайт 1' || steps.waiting !== '' || steps.after.box !== '' || steps.after.query !== '') {
      note(run, {case: `a written port-group empties the search box at once, with the query, not when the new group answers${focused ? ' (focus in the box)' : ''}`, got: steps});
    }
    if (focused && !steps.focusedBefore) note(run, {case: 'the focus was in the box when port-group was written', got: steps});
  } catch (error) {
    note(run, {case: 'the composer search run did not finish', message: String(error.message).split('\n')[0], steps});
  }
  runs.push({...run, steps});
  await context.close();
};

try {
  for (const name of BROWSERS) {
    const browser = await playwright[name].launch(name === 'chromium' ? {ignoreDefaultArgs: ['--hide-scrollbars']} : {});
    try {
      for (const width of WIDTHS) for (let load = 1; load <= LOADS; load += 1) await one(name, browser, width, load);
      await composer(name, browser);
      await composerSearch(name, browser);
      await composerSearch(name, browser, {focused: true});
      await semantics(name, browser);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}

const report = {browsers: BROWSERS, widths: WIDTHS, loads: LOADS, runs: runs.length, failed: failures.length, failures, measured: runs};
if (process.env.PROBE_JSON) await writeFile(process.env.PROBE_JSON, `${JSON.stringify(report, null, 1)}\n`);
if (failures.length) {
  console.error(JSON.stringify(failures.slice(0, 12), null, 1));
  process.exit(1);
}
console.log(JSON.stringify({ok: true, runs: runs.length, browsers: BROWSERS, widths: WIDTHS, loads: LOADS}));

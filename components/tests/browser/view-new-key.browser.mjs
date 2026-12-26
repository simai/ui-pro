#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A new view is written over no other (the desk's finding F1; sf-view-table
// 1.45.11): its key was the number of views + 1. Ported from the View set's probe
// of the same name (ui-view 0617c02a); the button has this table's own name.
// Real presses in the table's own toolbar, a host that keeps what a save brings under the key it comes with:
// - deleted: of the views 2, 3 and 4 the 2 is deleted in the filter window, then
//   a new one is saved by «Сохранить шаблон фильтра»: one more view, 3 and 4 as
//   they were;
// - twice: two new ones while the first save is on its way: two more views;
// - named: the name of a view listed writes into that view, no new one.
// 1440 and 768 (the phone's list has no such button), light and dark, three
// loads; the console clean.
import {resolve, join, extname, sep} from 'node:path';
import {existsSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const registered = /registerPackage\(\s*["']([a-z][a-z0-9-]*)["']/u.exec(readFileSync(join(out, 'smart', 'smart', 'rule.js'), 'utf8'));
const PACKAGE = registered ? registered[1] : 'pro';
const mounts = [['/distr/core/', join(out, 'core', 'core')], ['/distr/rule/', join(out, 'core', 'rule')],
  ['/distr/component/', join(out, 'component', 'component')], ['/distr/utility/', join(out, 'utility', 'utility')],
  ['/distr/smart/', join(out, 'smart', 'smart')]];
const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.html': 'text/html', '.png': 'image/png'};
const file = (path) => {
  for (const [prefix, root] of mounts) {
    if (!path.startsWith(prefix)) continue;
    const target = resolve(root, path.slice(prefix.length));
    if (target.startsWith(root + sep) && existsSync(target) && statSync(target).isFile()) return target;
  }
  return null;
};

const HOSTS = {deleted: {}, twice: {slow: 4000}, named: {}};
const PAGE = (theme, name) => `<!doctype html>
<html lang="ru" class="theme-${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,"><link rel="stylesheet" href="/distr/core/css/core.css">
<script>
window.sfPath = '/distr/'; window.sfSmartPath = '/distr/';
window.SF_BOOT_CONFIG = {cacheVersion: 'p', pluginListVersion: 'p', theme: false, preloader: {enabled: false}, packages: {${PACKAGE}: {base: '/distr/smart/'}}};
</script>
<script src="/distr/core/lang/ru.js"></script>
<script src="/distr/core/js/core.js"></script>
<style>html,body{background:var(--sf-surface-page);margin:0}body{padding:16px}</style>
</head><body><main id="root">
<sf-view id="v" aria-label="Сайты">
  <sf-view-table id="t" slot="content" aria-label="Сайты"></sf-view-table>
  <sf-pagination slot="pagination" page-size="8" page-sizes="8,16"></sf-pagination>
</sf-view></main>
<script>
(function(){
  var HOST=${JSON.stringify(HOSTS[name])};
  var copy=function(value){return JSON.parse(JSON.stringify(value))};
  var ST=[{value:'new',label:'Новый'},{value:'live',label:'Работает'}];
  var FIELDS=[{key:'status',label:'Состояние',propertyType:'choice',filter:{options:ST}},{key:'domain',label:'Домен',propertyType:'string'}];
  var COLS=[{key:'title',label:'Сайт',role:'title',sortable:true},{key:'domain',label:'Домен',sortable:true}];
  var ROWS=[1,2,3].map(function(i){return {id:'s'+i,revision:'1',actions:['view'],title:'Сайт '+i,domain:'site'+i+'.test'}});
  var one=function(n,label){return {key:'filter_template_'+n,label:label,level:'personal',revision:'1',query:{sort:[{key:'domain',direction:'desc'}],per_page:16},layout:{columns:[{key:'domain'}]},settings:{filter_fields:['status']}}};
  var VIEWS={filter_template_2:one(2,'Вторая'),filter_template_3:one(3,'Третья'),filter_template_4:one(4,'Четвёртая')};
  window.__views=VIEWS;window.__sent=[];window.__query=null;
  var view=document.getElementById('v'),table=document.getElementById('t');
  var port={version:'1.18.0',capabilities:['row-actions','saved-views','shared-saved-views'],
    describe:function(){return {fields:FIELDS}},
    raise:function(intent,p){p=copy(p||{});
      if(intent==='query.change'){window.__query=p.query;return Promise.resolve({answer:'applied',sequence:p.sequence,
        data:{columns:COLS,records:ROWS,total:3,saved_views:copy(Object.keys(VIEWS).map(function(key){return VIEWS[key]})),echo:p.query}})}
      window.__sent.push({intent:intent,payload:p});
      if(intent==='view.open')return Promise.resolve({answer:'applied',data:{echo:copy(VIEWS[p.key].query)}});
      if(intent==='view.delete')delete VIEWS[p.key];
      if(intent==='view.save')return new Promise(function(done){setTimeout(function(){
        VIEWS[p.key]=Object.assign({},VIEWS[p.key],p,{revision:(p.revision||0)+'+'});done({answer:'applied'})},HOST.slow||0)});
      return Promise.resolve({answer:'applied'})}};
  Promise.all([customElements.whenDefined('sf-view'),customElements.whenDefined('sf-view-table')]).then(function(){table.setFilterFields(FIELDS);view.setHostPort(port)});
})();
</script></body></html>`;

const SHOTS = process.env.PROBE_SHOTS;
const failures = [];
const results = [];
// The page says whether its theme is the one drawn: by its class and its ink.
const drawnTheme = (page) => page.evaluate(() => {
  const canvas = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  canvas.fillStyle = getComputedStyle(document.body).color;
  canvas.fillRect(0, 0, 1, 1);
  const ink = [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
  return {classes: document.documentElement.className, ink, theme: ink[0] + ink[1] + ink[2] > 384 ? 'dark' : 'light'};
});
const browser = await chromium.launch(process.env.PROBE_CHANNEL
  ? {channel: process.env.PROBE_CHANNEL, headless: true, ignoreDefaultArgs: ['--hide-scrollbars']} : {});
try {
  for (const name of Object.keys(HOSTS)) for (const width of [1440, 768]) for (const theme of ['light', 'dark']) for (let load = 1; load <= 3; load += 1) {
    const host = HOSTS[name];
    const scene = `${name} ${width} ${theme} load ${load}`;
    const fail = (check, got = null) => failures.push({scene, check, got});
    const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: theme});
    await context.route('http://probe.test/**', (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === '/') return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: PAGE(theme, name)});
      const target = file(path);
      if (!target) return route.fulfill({status: 404, body: ''});
      const type = TYPES[extname(target)] ?? 'application/octet-stream';
      return route.fulfill({status: 200, contentType: /^(text|application\/json)/u.test(type) ? `${type}; charset=utf-8` : type, body: readFileSync(target)});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' || (message.type() === 'warning' && !/preload|event sf-tab-change was due to leave/u.test(message.text()))) errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
    });
    page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    const opener = page.locator('#t .sf-table-toolbar-start sf-button button').first();
    const keep = page.getByRole('button', {name: 'Сохранить шаблон фильтра', exact: true}).filter({visible: true}).first();
    const sheet = page.locator('.sf-table-context-menu').filter({visible: true}).first();
    const row = (key) => sheet.locator(`[data-filter-template-key="${key}"]`);
    const apply = async () => { await sheet.getByRole('button', {name: /^Применить/u}).click(); await page.waitForTimeout(500); };
    // «Сохранить шаблон фильтра», the name, «Применить».
    const saveAs = async (name) => {
      await keep.click();
      await sheet.locator('input[name="template_name"], [name="template_name"] input').first().fill(name);
      await apply();
    };
    const views = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__views)));
    const saves = () => page.evaluate(() => window.__sent.filter((one) => one.intent === 'view.save').map((one) => ({key: one.payload.key, label: one.payload.label})));
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const [two, three, four] = ['filter_template_2', 'filter_template_3', 'filter_template_4'];
    try {
      await page.goto('http://probe.test/');
      await opener.waitFor({state: 'visible', timeout: 20000});
      await page.waitForFunction(() => document.querySelectorAll('#t [data-row-id]').length > 0);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const drawn = await drawnTheme(page);
      if (drawn.theme !== theme || !drawn.classes.includes(`theme-${theme}`)) fail(`the page is drawn ${theme}`, drawn);
      if (name === 'deleted') {
        await opener.click();
        await sheet.waitFor();
        await page.waitForTimeout(300);
        await sheet.getByRole('tab').first().click();
        await row(two).locator('[data-settings] button, button[data-settings]').first().click();
        await page.getByRole('menuitem', {name: 'Удалить', exact: true}).or(page.getByRole('button', {name: 'Удалить', exact: true})).filter({visible: true}).first().click();
        await apply();
        const left = Object.keys(await views());
        if (!same(left, [three, four])) fail('the view is deleted, the others stay', left);
      }
      // «Сохранить шаблон фильтра» waits for a condition in the toolbar. No view is
      // open here, so none is drawn (a view's own fields come with its opening):
      // one is chosen on the fields' tab of the filter window.
      await opener.click();
      await sheet.waitFor();
      await page.waitForTimeout(300);
      await sheet.getByRole('tab').nth(1).click();
      await sheet.getByText('Состояние', {exact: true}).first().click();
      await apply();
      await page.locator('#t .sf-tag').first().waitFor();
      const start = await views();
      const names = name === 'named' ? ['Третья'] : name === 'twice' ? ['Моя', 'Ещё моя'] : ['Моя'];
      for (const label of names) await saveAs(label);
      if (host.slow && Object.keys(await views()).length !== Object.keys(start).length) fail('both presses came before the answer');
      await page.waitForTimeout((host.slow ?? 0) + 500);
      const [asked, after] = [await saves(), await views()];
      if (!same(asked.map((one) => one.label), names)) fail('each press saves once', asked);
      if (name === 'named') {
        if (asked[0]?.key !== three || Object.keys(after).length !== Object.keys(start).length) fail('the name of a view writes into it', asked);
        for (const key of [two, four]) if (!same(after[key], start[key])) fail(`${key} is as it was`, after[key]);
      } else {
        if (Object.keys(after).length !== Object.keys(start).length + names.length) fail('as many more views as saved', Object.keys(after));
        for (const key of Object.keys(start)) if (!same(after[key], start[key])) fail(`${key} is as it was`, after[key]);
        for (const one of asked) if (!/^filter_template_\d+$/u.test(one.key)) fail('the form of the key', one.key);
      }
      results.push({scene, ink: drawn.ink});
    } catch (error) { fail('the walk stopped', String(error.message).split('\n').slice(0, 3).join(' ')); }
    if (errors.length) fail('the console is clean', errors);
    await context.close();
  }
} finally {
  await browser.close();
}
const report = {probe: 'view-new-key', result: failures.length ? 'VIEW_NEW_KEY_FAIL' : 'VIEW_NEW_KEY_OK', scenes: results.length, failures, results};
if (process.env.PROBE_JSON) writeFileSync(process.env.PROBE_JSON, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (failures.length || !results.length) process.exitCode = 1;

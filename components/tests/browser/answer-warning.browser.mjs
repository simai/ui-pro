#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// Done, with something left to do (sf-view 1.48.1 on simai.dataview-port 1.19.0,
// sf-view-properties 1.42.1 on simai.property-view-port 1.25.0; the View set's
// view-answer-warning over this package's copies): the host answers applied with
// message and message_status "warning".
// Real presses of a row's action from its menu and of «Сохранить» in the card:
// - the words are on screen once, as a warning, whole, inside the window, with
//   the command wrapped and no sideways scroll; they can be selected;
// - after 11 seconds, longer than any timed message, they are still there;
// - another answer's words stand beside them; Escape in one closes that one alone;
// - without the field nothing is said.
// 1440, 768 and 390, light and dark, three loads, each page drawn in its theme; the console clean.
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

const COMMAND = 'php artisan larena:pages:access --site=main --path=/var/www/larena/shared/storage/pages/2026/12/documents-and-reports-of-the-year';
const TODO = `Доступ к файлам страниц не обновлён. Обновите его командой: ${COMMAND}`;
const OTHER = 'Поиск по сайту не обновлён. Он обновится ночью.';
const PAGE = (theme) => `<!doctype html>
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
<sf-view id="v" aria-label="Страницы" collection="pages" size="1/2">
  <sf-view-table slot="content" aria-label="Страницы"></sf-view-table>
</sf-view>
<sf-view-properties id="c" record-id="7" collection="pages" mode="edit"></sf-view-properties></main>
<script>
(function(){
  window.__answer={answer:'applied'};window.__writes=[];
  var write=function(intent){window.__writes.push(intent);return Promise.resolve(window.__answer)};
  var port={version:'1.19.0',capabilities:['row-actions'],
    describe:function(){return {fields:[],layouts:['table'],permissions:{}}},
    raise:function(intent,p){
      if(intent!=='query.change')return write(intent);
      return Promise.resolve({answer:'applied',sequence:p.sequence,data:{columns:[{key:'title',label:'Название',role:'title'}],total:1,
        row_actions:[{id:'publish',label:'Опубликовать',icon:'publish'}],records:[{id:'7',revision:'1',actions:['publish'],title:'Главная'}],
        echo:{filters_chosen:[],filters:{},search:'',sort:[],page:1,per_page:20}}})}};
  var record={record_id:'7',revision:'1',actions:['record.edit'],sections:[{key:'m',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,
    fields:[{key:'name',label:'Имя',propertyType:'string',value:'Главная'}]}]}]};
  var card={version:'1.25.0',capabilities:[],raise:function(intent){
      return intent==='record.load'?Promise.resolve({answer:'applied',record:record}):write(intent)}};
  customElements.whenDefined('sf-view').then(function(){document.getElementById('v').setHostPort(port)});
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort(card)});
})();
</script></body></html>`;

// A row's menu button: the table's, or the phone list's, which has no mark of its own.
const ROW_MENU = '#v :is([data-sf-row-menu], .sf-table-list-menu button):visible';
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
  for (const width of [1440, 768, 390]) for (const theme of ['light', 'dark']) for (let load = 1; load <= 3; load += 1) for (const by of ['row', 'card']) {
    const scene = `${by} ${width} ${theme} load ${load}`;
    const fail = (check, got = null) => failures.push({scene, check, got});
    const context = await browser.newContext({viewport: {width, height: 844}, colorScheme: theme, hasTouch: width < 768});
    await context.route('http://probe.test/**', (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === '/') return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: PAGE(theme)});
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
      if (message.type() === 'error' || (message.type() === 'warning' && !/preload/u.test(message.text()))) errors.push(`${message.type()}: ${message.text().slice(0, 300)}`);
    });
    page.on('response', (response) => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    const toasts = page.locator('.sf-notifications .sf-toast');
    const toast = (words) => toasts.filter({hasText: words});
    let entry = 0;
    const act = async (answer) => {
      const before = await page.evaluate((next) => { window.__answer = next; return window.__writes.length; }, answer);
      if (by === 'row') {
        await page.locator(ROW_MENU).first().click();
        await page.getByRole('menuitem').filter({visible: true, hasText: 'Опубликовать'}).first().click();
      } else {
        const input = page.locator('#c [data-field="name"] input').first();
        entry += 1;
        await input.fill(`Главная ${entry}`);
        await page.locator('#c').getByRole('button', {name: 'Сохранить'}).filter({visible: true}).last().click();
      }
      await page.waitForFunction((count) => window.__writes.length === count + 1, before);
    };
    try {
      await page.goto('http://probe.test/');
      await page.locator(ROW_MENU).first().waitFor({timeout: 20000});
      await page.locator('#c [data-field="name"] input').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const drawn = await drawnTheme(page);
      if (drawn.theme !== theme || !drawn.classes.includes(`theme-${theme}`)) fail(`the page is drawn ${theme}`, drawn);
      // Without the field, and with a word the port does not know.
      await act({answer: 'applied', message: TODO});
      await act({answer: 'applied', message: TODO, message_status: 'later'});
      await page.waitForTimeout(500);
      if (await toasts.count()) fail('without the field nothing is said', await toasts.allInnerTexts());
      await act({answer: 'applied', message: TODO, message_status: 'warning'});
      await toast(TODO).waitFor();
      await page.waitForTimeout(600);
      if (process.env.PROBE_SHOTS && load === 1) await page.screenshot({path: join(process.env.PROBE_SHOTS, `answer-warning-${by}-${width}-${theme}.png`)});
      const got = await toast(TODO).evaluate((node) => {
        const box = node.getBoundingClientRect();
        const words = [...node.querySelectorAll('*')].find((one) => !one.children.length && one.textContent.includes('php artisan'));
        const range = document.createRange(); range.selectNodeContents(words);
        const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
        const chosen = selection.toString(); selection.removeAllRanges();
        const line = words.getBoundingClientRect();
        return {warning: node.classList.contains('sf-toast--warning'), chosen, select: getComputedStyle(words).userSelect,
          inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
          whole: words.scrollWidth <= words.clientWidth && line.right <= box.right && line.left >= box.left,
          sideways: document.documentElement.scrollWidth > innerWidth};
      });
      if (await toasts.count() !== 1) fail('said once', await toasts.allInnerTexts());
      if (!got.warning) fail('it is a warning', got);
      if (got.chosen !== TODO || got.select === 'none') fail('the command can be selected', got);
      if (!got.inside || !got.whole || got.sideways) fail('whole on screen, wrapped', got);
      await page.mouse.move(1, 1);
      await page.waitForTimeout(11000);
      if (!await toast(TODO).isVisible()) fail('it stays until closed');
      await act({answer: 'applied', message: OTHER, message_status: 'warning'});
      await toast(OTHER).waitFor();
      await page.waitForTimeout(600);
      if (await toasts.count() !== 2) fail('the two stand together', await toasts.allInnerTexts());
      // By the keyboard: the focus on its close button, Escape.
      await toast(OTHER).getByRole('button').last().focus();
      await page.keyboard.press('Escape');
      await toast(OTHER).waitFor({state: 'detached'});
      if (!await toast(TODO).isVisible()) fail('the first one is left');
      await toast(TODO).getByRole('button').last().click();
      await toast(TODO).waitFor({state: 'detached'});
    } catch (error) { fail(`probe error: ${String(error.message).split('\n')[0]}`); }
    if (errors.length) fail('the console is clean', errors);
    results.push({scene});
    await context.close();
  }
} finally {
  await browser.close();
}
const report = {probe: 'answer-warning', result: failures.length ? 'ANSWER_WARNING_FAIL' : 'ANSWER_WARNING_OK', scenes: results.length, failures, results};
if (process.env.PROBE_JSON) writeFileSync(process.env.PROBE_JSON, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (failures.length || !results.length) process.exitCode = 1;

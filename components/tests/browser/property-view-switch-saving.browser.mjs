#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// Another group's «Изменить» while the save of the edited one is on its way
// (sf-view-properties 1.42.3, 1.42.4). The host's answer is held until the
// probe lets it go; real presses. What has to hold:
// - applied: the group pressed waits, nothing is asked, and it opens with the
//   answer; pressed twice it is one save;
// - refused, conflict, unavailable: the edit stays with what was typed, the
//   other group is not opened, the person is told;
// - later: something typed after the save is asked about; «Сохранить» sends it
//   once the first save applied, and then the group opens;
// - left: «Отмена» of the edit while its save is on its way, another group
//   edited, a third pressed, the question answered «Отмена»: the third opens,
//   and no entry of the first is in either, nor in another save.
// 1440, 768 and 390, light and dark, two loads; the console clean.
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
<sf-view-properties id="c" record-id="o1" collection="orders" mode="auto" aria-label="Заказ"></sf-view-properties></main>
<script>
(function(){
  var values={address:'Тверская 1',city:'Москва',method:'Картой',note:'Позвонить'},revision=1;
  window.__saves=[];window.__held=[];
  var field=function(key,label){return {key:key,label:label,propertyType:'string',value:values[key]}};
  var record=function(){return {record_id:'o1',collection:'orders',revision:String(revision),title:'Заказ 1042',actions:['record.edit'],sections:[{key:'main',label:'Заказ',groups:[
    {key:'delivery',label:'Доставка',fields:[field('address','Адрес'),field('city','Город')]},
    {key:'payment',label:'Оплата',fields:[field('method','Способ')]},
    {key:'notes',label:'Заметки',fields:[field('note','Заметка')]}]}]}};
  var ANSWERS={refused:{answer:'refused',message:'Сервер не принял'},unavailable:{answer:'unavailable',message:'Сервер недоступен'}};
  // The oldest save held is answered: applied writes what it carried.
  window.__say=function(what){
    var one=window.__held.shift();
    if(what==='applied'){Object.assign(values,one.payload.values);revision+=1;return one.done({answer:'applied',record:record(),revision:String(revision)})}
    one.done(what==='conflict'?{answer:'conflict',message:'Запись изменил другой человек',revision:String(revision)}:ANSWERS[what])};
  var card={version:'1.25.0',capabilities:[],raise:function(intent,payload){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record()});
    if(intent!=='group.save')return Promise.resolve({answer:'applied'});
    payload=JSON.parse(JSON.stringify(payload));window.__saves.push({group:payload.group,values:payload.values});
    return new Promise(function(done){window.__held.push({payload:payload,done:done})})}};
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort(card)});
})();
</script></body></html>`;

const failures = [];
const results = [];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const browser = await chromium.launch(process.env.PROBE_CHANNEL
  ? {channel: process.env.PROBE_CHANNEL, headless: true, ignoreDefaultArgs: ['--hide-scrollbars']} : {});
try {
  for (const width of [1440, 768, 390]) for (const theme of ['light', 'dark']) for (let load = 1; load <= 2; load += 1) for (const what of ['applied', 'refused', 'conflict', 'unavailable', 'later', 'left']) {
    const phone = width < 768;
    const scene = `${what} ${width} ${theme} load ${load}`;
    const want = (good, check, got = null) => { if (!good) failures.push({scene, check, got}); };
    const context = await browser.newContext({viewport: {width, height: phone ? 844 : 900}, colorScheme: theme, hasTouch: phone, isMobile: phone});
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
    const card = page.locator('#c');
    const press = async (locator) => {
      const one = locator.filter({visible: true}).first();
      if (phone) await one.tap(); else await one.click();
      await page.waitForTimeout(250);
    };
    const edit = (group) => press(card.locator(`[data-group="${group}"] [data-action="edit"] button`));
    const action = (name) => press(card.locator(`[data-action="${name}"] button`));
    const input = (key) => card.locator(`[data-key="${key}"] input, [data-key="${key}"] textarea, [data-field="${key}"] input, [data-field="${key}"] textarea`).filter({visible: true}).first();
    const type = async (key, value) => { await input(key).fill(value); await page.waitForTimeout(100); };
    const say = async (answer) => { await page.evaluate((one) => window.__say(one), answer); await page.waitForTimeout(400); };
    const saves = () => page.evaluate(() => window.__saves);
    // The group open is the one with fields to type into.
    const open = async () => {
      const found = [];
      for (const [group, key] of [['delivery', 'address'], ['payment', 'method'], ['notes', 'note']]) if (await input(key).count()) found.push(group);
      return found.join();
    };
    const asked = () => card.locator('[data-switching]').filter({visible: true}).count();
    try {
      await page.goto('http://probe.test/');
      await card.locator('[data-group="delivery"] [data-action="edit"] button').filter({visible: true}).first().waitFor({timeout: 20000});
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      await edit('delivery');
      await type('address', 'Арбат 5');
      await action('save');
      want(same(await saves(), [{group: 'delivery', values: {address: 'Арбат 5'}}]), 'the save is sent', await saves());
      if (what === 'left') {
        await action('cancel');
        await edit('payment');
        want(await input('method').inputValue() === 'Картой', 'the second group opens with its own value');
        await type('method', 'Наличными');
        await edit('notes');
        want(await asked() === 1, 'the second group asks about its own entry');
        await action('switch-cancel');
        want(await open() === 'notes' && await input('note').inputValue() === 'Позвонить', 'the third group opens', await open());
        await say('applied');
        want(await open() === 'notes', 'the answer to the save left leaves the third group open', await open());
        await type('note', 'Написать');
        await action('save');
        want(same((await saves()).slice(1), [{group: 'notes', values: {note: 'Написать'}}]), 'its save carries its own entry only', await saves());
        await say('applied');
        want(await card.getByText('Арбат 5').filter({visible: true}).count() === 1, 'the entry of the save left is read from the record');
      } else if (what === 'later') {
        await type('city', 'Тверь');
        await edit('payment');
        want(await asked() === 1 && (await saves()).length === 1, 'what was typed after the save is asked about');
        await action('switch-save');
        want((await saves()).length === 1 && await open() === 'delivery', 'nothing goes before the first answer', await saves());
        await say('applied');
        want(same((await saves()).slice(1), [{group: 'delivery', values: {city: 'Тверь'}}]), 'the later entry goes after it', await saves());
        await say('applied');
        want(await open() === 'payment', 'and the group asked for opens', await open());
      } else {
        await edit('payment');
        await edit('payment');
        want(await asked() === 0 && await open() === 'delivery' && (await saves()).length === 1, 'the group pressed waits, without a question', {open: await open(), saves: await saves()});
        await say(what);
        if (what === 'applied') {
          want(await open() === 'payment', 'it opens with the answer', await open());
          want(await card.getByText('Арбат 5').filter({visible: true}).count() === 1, 'the value saved is read');
        } else {
          want(await open() === 'delivery' && await input('address').inputValue() === 'Арбат 5', 'the edit stays with what was typed', await open());
          want(await card.getByRole('alert').filter({visible: true}).count() > 0, 'the person is told');
          await action('save');
          want((await saves()).length === 2, 'it can be saved again', await saves());
          await say('applied');
          want(await open() === '', 'the group asked for before is not opened by a later save', await open());
        }
      }
      if (process.env.PROBE_SHOTS && load === 1) await page.screenshot({path: join(process.env.PROBE_SHOTS, `switch-saving-${what}-${width}-${theme}.png`)});
    } catch (error) { want(false, `probe error: ${String(error.message).split('\n')[0]}`); }
    want(errors.length === 0, 'the console is clean', errors);
    results.push({scene});
    await context.close();
  }
} finally {
  await browser.close();
}
const report = {probe: 'property-view-switch-saving', result: failures.length ? 'PROPERTY_VIEW_SWITCH_SAVING_FAIL' : 'PROPERTY_VIEW_SWITCH_SAVING_OK', scenes: results.length, failures, results};
if (process.env.PROBE_JSON) writeFileSync(process.env.PROBE_JSON, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (failures.length || !results.length) process.exitCode = 1;

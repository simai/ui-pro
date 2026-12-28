#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the package laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// What a person saved or typed is not lost (sf-view 1.48.2, sf-view-table
// 1.45.10, sf-view-properties 1.42.2). Real presses, a host that keeps what
// view.save brings:
// - views: another view chosen in the filter window opens and writes nothing;
//   one the host refuses to open leaves the window on the view on screen;
//   nothing is written over either;
// - refused: a query the host refused has no «Повторить»; one that could not
//   come has it;
// - card: what is typed while a save is on its way stays in the field, the edit
//   open, and the next save carries it; what was typed for one record is not
//   written into the next; a field's refusal is on screen once;
// - switching: another group opened over an unsaved entry asks first; the
//   focus is on «Сохранить», Esc goes back to the pressed «Изменить»; «Отмена»
//   opens the other group, «Сохранить» does once the save applies, and a save
//   the host did not answer is said beside Save;
// - arranging: the same question before the arranging of the card, in one group
//   and with every group open, once on screen, asked from the card's own menu;
// - leaving: a card open all at once, an edit and a create, is arranged and left by
//   «Готово» and by «Отмена», with nothing typed and with an entry dropped by the
//   question: every group is open again;
// - viewing: another view of the card chosen in «⋯» over an entry asks the same question;
//   Esc stays, «Отмена» drops the entry and opens the view, «Сохранить» saves first
//   (sf-view-properties 1.42.7); text typed for one record is not in the next one, nor in the
//   same one opened again, and there another view opens at once (1.42.12, 1.42.13);
// - file: «Сохранить» over a file on its way sends nothing and is busy until it is in, then sends it
//   with the text, once; a file of another record is written nowhere (sf-view-properties 1.42.9);
//   with one view there is no «⋯»;
// - filing: the way out pressed while «Сохранить» waits for the file, the card a panel: the
//   cross and Escape ask the page at once, with the entries and the file counted, and once it
//   closes the card nothing is sent; refused by the page, the wait goes on and the save goes;
//   another view opens once the save applies, and a file that does not load or never comes
//   opens none (sf-view-properties 1.42.9);
// - turning: one record's data is not saved into another (sf-view-properties 1.42.14): the card taken
//   off the page, given another record and put back; the same number in another collection, read
//   once; Delete, its question open and the fields while the next record is on its way; a view
//   renamed in the arranging bar meanwhile;
// - link (390): a link in the phone list asks the host for its record.
// Light and dark, three loads, the console clean.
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

const PAGE = (theme, scene) => `<!doctype html>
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
${(scene === 'card' || /^(?:switching|arranging|leaving|viewing|file|filing|turning)/u.test(scene)) ? `<sf-view-properties id="c"${scene === 'filing' ? ' panel="true" open="true"' : ''} record-id="r1" collection="pages" mode="${scene === 'leaving-create' ? 'create' : ['card', 'arranging-all', 'leaving-edit', 'turning'].includes(scene) ? 'edit' : 'auto'}"></sf-view-properties>`
  : `<sf-view id="v" aria-label="Сайты" collection="sites">
  <sf-view-table id="t" slot="content" aria-label="Сайты"></sf-view-table>
</sf-view>`}</main>
<script>
(function(){
  var copy=function(value){return JSON.parse(JSON.stringify(value))};
  var FIELDS=[{key:'status',label:'Состояние',propertyType:'choice',filter:{options:[{value:'new',label:'Новый'},{value:'live',label:'Работает'}]}},{key:'domain',label:'Домен',propertyType:'string'}];
  var COLS=[{key:'title',label:'Сайт',role:'title'},{key:'domain',label:'Домен'},{key:'file',label:'Файл',renderer:'link'}];
  var ROWS=[1,2,3].map(function(i){return {id:'s'+i,revision:'1',actions:['view'],title:'Сайт '+i,domain:'site'+i+'.test',file:{text:'Файл '+i,href:'/files/'+i}}});
  var VIEWS={a:{key:'a',label:'Новые сайты',revision:'1',query:{filters:{status:['new']}},layout:{columns:[{key:'domain'}]},settings:{filter_fields:['status']}},
    b:{key:'b',label:'Работающие сайты',revision:'4',query:{filters:{status:['live']}},layout:{columns:[{key:'domain'}]},settings:{filter_fields:['status']}}};
  window.__sent=[];window.__reads=[];window.__hold=false;window.__views=VIEWS;window.__open={answer:'applied'};window.__query=null;window.__save=null;
  var port={version:'1.19.0',capabilities:['row-actions','saved-views'],
    describe:function(){return {fields:FIELDS}},
    raise:function(intent,p){p=copy(p||{});
      if(intent!=='query.change')window.__sent.push([intent,p]);
      if(intent==='query.change')return Promise.resolve(window.__query||{answer:'applied',sequence:p.sequence,
        data:{columns:COLS,records:ROWS,total:3,saved_views:copy([VIEWS.a,VIEWS.b]),echo:p.query}});
      if(intent==='view.open')return Promise.resolve(window.__open.answer==='applied'?{answer:'applied',data:{echo:copy(VIEWS[p.key].query)}}:window.__open);
      if(intent==='view.save'){VIEWS[p.key]=Object.assign({},VIEWS[p.key],p,{revision:p.revision+'+'})}
      return Promise.resolve({answer:'applied'})}};
  var record=function(id){return {record_id:id,revision:id,actions:['record.edit'${scene === 'turning' ? ",'record.delete'" : ''}],view:${scene === 'turning' ? "{profiles:[{id:'full',label:'Полный'}],profile:'full',editable:['personal'],layers:{}}" : ['viewing', 'filing'].includes(scene) ? "{profiles:[{id:'full',label:'Полный'},{id:'short',label:'Краткий'}],profile:window.__profile||'full',editable:[],layers:{}}" : "{editable:['personal'],layers:{}}"},sections:[{key:'m',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,
    fields:[{key:'name',label:'Имя',propertyType:'string',value:'Запись '+id}${['file', 'filing'].includes(scene) ? ",{key:'doc',label:'Документ',propertyType:'file',value:null}" : ''}]},{key:'h',label:'Адрес',columns:1,fields:[{key:'city',label:'Город',propertyType:'string',value:''}]}]}]}};
  var card={version:'1.25.0',capabilities:${/^(?:arranging|leaving|turning)/u.test(scene) ? "['view-settings']" : ['file', 'filing'].includes(scene) ? "['field-upload']" : '[]'},raise:function(intent,p){p=copy(p||{});
    if(intent==='record.load'){window.__reads.push([p.record_id,p.collection]);
      if(window.__hold)return new Promise(function(done){window.__arrive=function(){done({answer:'applied',record:record(p.record_id)})}});
      return Promise.resolve({answer:'applied',record:record(p.record_id)})}
    if(intent==='record.delete'&&!p.confirm){window.__sent.push([intent,p]);return Promise.resolve({answer:'refused',reason:'confirm_required',confirm:{digest:'d',summary:'Запись будет удалена'}})}
    window.__sent.push([intent,p]);
    if(intent==='field.upload')return new Promise(function(done){window.__land=done});
    if(intent==='view.profile'){window.__profile=p.profile;return Promise.resolve({answer:'applied',record:record(p.record_id)})}
    return new Promise(function(done){window.__save=done})}};
  window.__record=record;
  if(document.getElementById('c'))customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort(card)});
  else Promise.all([customElements.whenDefined('sf-view'),customElements.whenDefined('sf-view-table')]).then(function(){
    document.getElementById('t').setFilterFields(FIELDS);document.getElementById('v').setHostPort(port)});
})();
</script></body></html>`;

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
const WALKS = {
  async views(page, fail) {
    const opener = page.locator('#t .sf-table-toolbar-start sf-button button').first();
    await opener.waitFor({timeout: 20000});
    await page.locator('#t').getByText('site1.test').first().waitFor();
    const before = await page.evaluate(() => JSON.stringify(window.__views));
    const choose = async (key) => {
      await opener.click();
      const row = page.locator(`.sf-table-context-menu [data-filter-template-key="${key}"]`);
      await row.waitFor();
      const chosen = await page.locator('.sf-table-context-menu [data-filter-template-key]:has(input[type="radio"]:checked)').getAttribute('data-filter-template-key').catch(() => null);
      await row.locator('label').first().click();
      await page.locator('.sf-table-context-menu').getByRole('button', {name: /^Применить/u}).click();
      await page.waitForTimeout(500);
      return chosen;
    };
    await choose('b');
    let sent = await page.evaluate(() => window.__sent.map(([intent, {key}]) => [intent, key]));
    if (JSON.stringify(sent) !== '[["view.open","b"]]') fail('another view opens and nothing is written', sent);
    await page.evaluate(() => { window.__open = {answer: 'refused', reason: 'gone', message: 'Представление удалено'}; });
    if (await choose('a') !== 'b') fail('the window says the view on screen');
    if (await choose('a') !== 'b') fail('a view not opened: the window is back on the one on screen');
    sent = await page.evaluate(() => window.__sent.filter(([intent]) => intent === 'view.save'));
    if (sent.length) fail('a view not opened is not written', sent);
    if (await page.evaluate(() => JSON.stringify(window.__views)) !== before) fail('both views are as they were kept');
  },
  async refused(page, fail) {
    const search = page.locator('#t .sf-table-toolbar input[type="text"]').first();
    await search.waitFor({timeout: 20000});
    await page.locator('#t').getByText('site1.test').first().waitFor();
    const retry = page.locator('#t').getByRole('button', {name: 'Повторить'});
    for (const [answer, expected] of [[{answer: 'refused', reason: 'query_invalid', message: 'Слишком длинный запрос'}, 0], [{answer: 'unavailable', message: 'Список готовится'}, 1]]) {
      await page.evaluate((next) => { window.__query = next; }, answer);
      await search.fill(`запрос ${answer.answer}`);
      await search.press('Enter');
      await page.locator('#t').getByText(answer.message).first().waitFor();
      if (await retry.filter({visible: true}).count() !== expected) fail(`«Повторить» under ${answer.answer}`, {expected});
    }
  },
  async card(page, fail) {
    const input = page.locator('#c [data-field="name"] input').first();
    await input.waitFor({timeout: 20000});
    const press = () => page.locator('#c').getByRole('button', {name: 'Сохранить'}).filter({visible: true}).last().click();
    const answer = async (next) => {
      await page.waitForFunction(() => window.__save);
      await page.evaluate((one) => { const done = window.__save; window.__save = null; done(one.answer === 'applied' ? {answer: 'applied', record: window.__record('r1')} : one); }, next);
      await page.waitForTimeout(400);
    };
    await input.fill('Первое');
    await press();
    await page.waitForFunction(() => window.__save);
    await input.fill('Первое и второе');
    await answer({answer: 'applied'});
    if (await input.inputValue().catch(() => null) !== 'Первое и второе') fail('typed during a save stays in the field');
    await press();
    await page.waitForFunction(() => window.__save);
    const last = await page.evaluate(() => window.__sent.at(-1)[1].values);
    if (last?.name !== 'Первое и второе') fail('the next save carries it', last);
    await answer({answer: 'refused', reason: 'invalid', errors: {name: 'Такое имя уже есть'}});
    const said = await page.locator('#c').getByText('Такое имя уже есть').filter({visible: true}).count();
    if (said !== 1) fail('a refusal of a field is said once', said);
    const writes = await page.evaluate(() => { document.getElementById('c').setAttribute('record-id', 'r2'); return window.__sent.length; });
    await page.waitForFunction(() => document.querySelector('#c [data-field="name"] input')?.value === 'Запись r2');
    const save = page.locator('#c').getByRole('button', {name: 'Сохранить'}).filter({visible: true}).last();
    if (await save.count() && await save.isEnabled()) await save.click();
    await page.waitForTimeout(300);
    if (await page.evaluate(() => window.__sent.length) !== writes) fail('nothing typed for one record is written into the next');
  },
  async switching(page, fail) {
    const edit = (group) => page.locator(`#c [data-group="${group}"] button[data-action="edit"]`);
    const input = page.locator('#c [data-field="name"] input').first();
    const plate = page.locator('#c [data-switching]');
    const focused = () => page.evaluate(() => {
      const at = document.activeElement;
      return [at?.closest('[data-action]')?.dataset.action ?? null, at?.closest('[data-group]')?.dataset.group ?? null];
    });
    const ask = async (text) => {
      if (!await input.count()) await edit('g').click();
      await input.waitFor();
      await input.fill(text);
      await edit('h').click();
      await plate.waitFor();
      await page.waitForTimeout(300);
    };
    await edit('g').waitFor({timeout: 20000});
    await ask('Первое');
    if (!(await plate.innerText()).includes('Сохранить изменения?')) fail('the group asks', await plate.innerText());
    if (await plate.getByRole('button').count() !== 2) fail('two answers');
    if (await page.locator('#c .sf-property-view-actions [data-action="save"]').count()) fail('one Save on screen while it asks');
    if ((await focused())[0] !== 'switch-save') fail('the focus is on Save of the question', await focused());
    if (!await plate.evaluate((node) => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight && node.scrollWidth <= node.clientWidth; })) fail('the question is whole on screen');
    if (process.env.PROBE_SHOTS) await page.screenshot({path: join(process.env.PROBE_SHOTS, `saved-work-kept-question-${page.viewportSize().width}.png`)});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if (await plate.count() || await input.inputValue() !== 'Первое') fail('Esc stays with the entry');
    if (String(await focused()) !== 'edit,h') fail('the focus is back on the pressed Edit', await focused());
    await ask('Второе');
    await plate.locator('button[data-action="switch-cancel"]').click();
    await page.locator('#c [data-field="city"] input').waitFor();
    if (await page.evaluate(() => window.__sent.length)) fail('«Отмена» writes nothing');
    const answer = async (next) => {
      await page.waitForFunction(() => window.__save);
      await page.evaluate((one) => { const done = window.__save; window.__save = null; done(one.answer === 'applied' ? {answer: 'applied', record: window.__record('r1')} : one); }, next);
      await page.waitForTimeout(400);
    };
    await ask('Третье');
    await plate.locator('button[data-action="switch-save"]').click();
    await answer({answer: 'unavailable'});
    if (await input.inputValue().catch(() => null) !== 'Третье') fail('a save not made keeps the entry');
    if (!await page.locator('#c .sf-property-view-actions').getByText('Не удалось сохранить').count()) fail('a save not made is said beside Save');
    await ask('Третье и ещё');
    await plate.locator('button[data-action="switch-save"]').click();
    await answer({answer: 'applied'});
    await page.locator('#c [data-field="city"] input').waitFor();
    const last = await page.evaluate(() => window.__sent.at(-1)[1]);
    if (last.group !== 'g' || last.values.name !== 'Третье и ещё') fail('«Сохранить» saves the edited group', last);
  },
  async arranging(page, fail) {
    const input = page.locator('#c [data-field="name"] input').first();
    const edit = page.locator('#c [data-group="g"] button[data-action="edit"]');
    const plate = page.locator('#c [data-switching]');
    const bar = page.locator('#c .sf-property-view-configure-bar');
    const action = () => page.evaluate(() => document.activeElement?.closest('[data-action]')?.dataset.action ?? null);
    const ask = async (text) => {
      await input.or(edit).first().waitFor({timeout: 20000});
      if (!await input.count()) await edit.click();
      await input.waitFor();
      await input.fill(text);
      await page.locator('#c [data-action="menu"]').first().click();
      await page.getByRole('menuitem', {name: 'Настроить вид'}).click();
      await plate.first().waitFor();
      await page.waitForTimeout(400);
    };
    await ask('Первое');
    const asks = await plate.allInnerTexts();
    if (asks.length !== 1 || await plate.getByRole('button').count() !== 2) fail('one question, two answers', asks);
    if (!asks[0].includes('Сохранить изменения?')) fail('arranging asks', asks);
    if (await page.locator('#c [data-action="save"]').count()) fail('one Save on screen while it asks');
    if (await action() !== 'switch-save') fail('the focus is on Save of the question', await action());
    if (process.env.PROBE_SHOTS) await page.screenshot({path: join(process.env.PROBE_SHOTS, `saved-work-kept-arranging-${page.viewportSize().width}.png`)});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    if (await plate.count() || await bar.count() || await input.inputValue() !== 'Первое') fail('Esc stays with the entry');
    if (await action() !== 'menu') fail('the focus is back on the menu', await action());
    await ask('Второе');
    await plate.locator('button[data-action="switch-save"]').click();
    await page.waitForFunction(() => window.__save);
    await page.evaluate(() => { const done = window.__save; window.__save = null; done({answer: 'unavailable'}); });
    await page.waitForTimeout(400);
    if (await bar.count() || await input.inputValue().catch(() => null) !== 'Второе') fail('a save not made keeps the entry');
    await ask('Третье');
    await plate.locator('button[data-action="switch-save"]').click();
    await page.waitForFunction(() => window.__save);
    if ((await page.evaluate(() => window.__sent.at(-1)[1].values)).name !== 'Третье') fail('«Сохранить» saves the entry');
    await page.evaluate(() => { const done = window.__save; window.__save = null; done({answer: 'applied', record: window.__record('r1')}); });
    await bar.waitFor();
    await bar.locator('button[data-action="done-configuring"]').click();
    await bar.waitFor({state: 'detached'});
    const before = await page.evaluate(() => window.__sent.length);
    await ask('Четвёртое');
    await plate.locator('button[data-action="switch-cancel"]').click();
    await bar.waitFor();
    if (await page.evaluate(() => window.__sent.length) !== before) fail('«Отмена» writes nothing');
  },
  async leaving(page, fail, scene) {
    const input = page.locator('#c [data-field="name"] input').first();
    const bar = page.locator('#c .sf-property-view-configure-bar');
    const menu = page.locator('#c [data-action="menu"]').first();
    const record = page.locator(`#c button[data-action="${scene === 'leaving-create' ? 'create' : 'save'}"]`);
    const plate = page.locator('#c [data-switching]');
    const arrange = async () => {
      await menu.click();
      await page.getByRole('menuitem', {name: 'Настроить вид'}).click();
    };
    const back = async (exit) => {
      await bar.waitFor();
      // The arranging of a field has controls of its own; its value has none.
      const typed = await page.locator('#c [data-field="name"] .sf-property-view-field-value input').count();
      if (typed || await record.count()) fail(`${exit}: arranged, no fields to type into and no Save`, {typed, saves: await record.count()});
      await page.waitForTimeout(400);
      if (process.env.PROBE_SHOTS) await page.screenshot({path: join(process.env.PROBE_SHOTS, `saved-work-kept-${scene}-${page.viewportSize().width}.png`)});
      await bar.locator(`button[data-action="${exit}"]`).click();
      await bar.waitFor({state: 'detached'});
      await input.waitFor();
      await menu.waitFor();
      if (await record.count() !== 1) fail(`${exit}: every group is open again, with its Save`, await record.count());
    };
    await input.waitFor({timeout: 20000});
    const was = await input.inputValue();
    for (const exit of ['done-configuring', 'cancel-configuring']) {
      await arrange();
      await back(exit);
      await input.fill('Первое');
      await arrange();
      await plate.waitFor();
      await plate.locator('button[data-action="switch-cancel"]').click();
      await back(exit);
      if (await input.inputValue() !== was) fail(`${exit}: «Отмена» drops the entry`, await input.inputValue());
    }
    if (await page.evaluate(() => window.__sent.length)) fail('nothing is written', await page.evaluate(() => window.__sent));
  },
  async viewing(page, fail) {
    const input = page.locator('#c [data-field="name"] input').first();
    const edit = page.locator('#c [data-group="g"] button[data-action="edit"]');
    const plate = page.locator('#c [data-switching]');
    const view = () => page.evaluate(() => document.getElementById('c').viewProfile);
    const sent = () => page.evaluate(() => window.__sent.map(([intent]) => intent).join());
    const choose = async (text) => {
      await input.or(edit).first().waitFor({timeout: 20000});
      if (!await input.count()) await edit.click();
      await input.waitFor();
      await input.fill(text);
      await page.locator('#c [data-action="menu"]').first().click();
      // The submenu of the views: its row is the first of the menu.
      await page.getByRole('menuitem').first().click();
      await page.getByRole('menuitemradio', {name: 'Краткий'}).click();
      await plate.waitFor();
      if (!(await plate.innerText()).includes('Сохранить изменения?')) fail('another view asks', await plate.innerText());
      if (await view() !== 'full') fail('the view is not changed yet', await view());
      // The question takes the focus a frame after it is drawn; a key goes to it from then on.
      await page.waitForFunction(() => document.activeElement?.closest('#c [data-switching] [data-action="switch-save"]'));
    };
    await choose('Первое');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    if (await plate.count() || await input.inputValue() !== 'Первое' || await sent()) fail('Esc stays with the entry', await sent());
    await choose('Второе');
    await plate.locator('button[data-action="switch-save"]').click();
    await page.waitForFunction(() => window.__save);
    if (await sent() !== 'group.save') fail('the save goes first', await sent());
    await page.evaluate(() => { const done = window.__save; window.__save = null; done({answer: 'applied', record: window.__record('r1')}); });
    await page.waitForFunction(() => document.getElementById('c').viewProfile === 'short');
    await page.reload();
    await choose('Третье');
    await plate.locator('button[data-action="switch-cancel"]').click();
    await page.waitForFunction(() => document.getElementById('c').viewProfile === 'short');
    if (await sent() !== 'view.profile') fail('«Отмена» writes nothing and opens the view', await sent());
    // Another record while the text is typed: nothing of it there, and a view opens at once.
    await page.reload();
    await edit.click({timeout: 20000});
    await input.fill('Четвёртое');
    for (const id of ['r2', 'r1', 'r2']) {
      await page.evaluate((next) => document.getElementById('c').setAttribute('record-id', next), id);
      await page.waitForTimeout(200);
      const left = await page.evaluate(() => [document.getElementById('c').unsavedFields, document.getElementById('c').textContent.includes('Четвёртое')]);
      if (left[0] || left[1]) fail(`${id}: nothing typed for the record before`, left);
    }
    await page.locator('#c [data-action="menu"]').first().click();
    await page.getByRole('menuitem').first().click();
    await page.getByRole('menuitemradio', {name: 'Краткий'}).click();
    await page.waitForFunction(() => document.getElementById('c').viewProfile === 'short');
    if (await plate.count() || await sent() !== 'view.profile') fail('another view of the next record opens with no question', await sent());
  },
  async file(page, fail) {
    const input = page.locator('#c [data-field="name"] input').first();
    const save = page.locator('#c .sf-property-view-actions [data-action="save"]').first();
    const sent = () => page.evaluate(() => window.__sent);
    const begin = async () => {
      await page.locator('#c [data-group="g"] button[data-action="edit"]').click();
      await input.fill('Первое');
      await page.locator('#c [data-group="g"] input[type="file"]').first().setInputFiles({name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('text')});
      await page.waitForFunction(() => window.__land);
    };
    const land = () => page.evaluate(() => { const done = window.__land; window.__land = null; done({answer: 'applied', file: {value: 'f1', label: 'a.txt'}}); });
    await begin();
    await save.click();
    await page.waitForTimeout(400);
    if ((await sent()).length !== 1 || !await save.evaluate((node) => node.closest('sf-button').hasAttribute('loading'))) fail('nothing is sent before the file, «Сохранить» is busy', await sent());
    await land();
    await page.waitForFunction(() => window.__save);
    const [, [intent, payload]] = await sent();
    if (intent !== 'group.save' || payload.values.name !== 'Первое' || payload.values.doc?.[0]?.value !== 'f1') fail('sent together', payload);
    await page.reload();
    await begin();
    await page.evaluate(() => document.getElementById('c').setAttribute('record-id', 'r2'));
    await page.waitForTimeout(400);
    await land();
    await page.waitForTimeout(400);
    if (await page.evaluate(() => document.getElementById('c').changed.size)) fail('the file of another record is written nowhere', await sent());
    if (await page.locator('#c [data-action="menu"]').count()) fail('no «⋯» on a card with one view and nothing else');
  },
  async filing(page, fail) {
    const seen = (selector) => page.locator(selector).filter({visible: true});
    const input = seen('[data-field="name"] input').first();
    const save = seen('.sf-property-view-actions [data-action="save"]').first();
    const now = () => page.evaluate(() => ({sent: window.__sent.map(([intent]) => intent).join(), closes: window.__closes, view: document.getElementById('c').viewProfile}));
    const land = async (answer) => {
      await page.evaluate((next) => { const done = window.__land; window.__land = null; done(next); }, answer);
      await page.waitForTimeout(400);
    };
    const FILE = {answer: 'applied', file: {value: 'f1', label: 'a.txt'}};
    // Typed, a file chosen, «Сохранить» pressed; the page answers a close as told.
    const begin = async (closes) => {
      await seen('[data-group="g"] button[data-action="edit"]').first().waitFor({timeout: 20000});
      await page.evaluate((lets) => {
        window.__closes = [];
        document.getElementById('c').addEventListener('sf-view-properties-close', (event) => {
          window.__closes.push(event.detail.unsaved_fields);
          if (lets) event.currentTarget.setAttribute('open', 'false'); else event.preventDefault();
        });
      }, closes);
      await seen('[data-group="g"] button[data-action="edit"]').first().click();
      await input.fill('Первое');
      await page.locator('[data-group="g"] input[type="file"]').first().setInputFiles({name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('text')});
      await page.waitForFunction(() => window.__land);
      await save.click();
      await page.waitForTimeout(400);
    };
    const WAYS = {
      cross: () => seen('button[data-action="close"], [data-action="close"] button').first().click(),
      escape: () => page.keyboard.press('Escape'),
      view: async () => {
        await seen('[data-action="menu"]').first().click();
        await page.getByRole('menuitem').first().click();
        await page.getByRole('menuitemradio', {name: 'Краткий'}).click();
      },
    };
    const again = async () => { await page.reload(); };
    for (const way of ['cross', 'escape']) {
      await begin(true);
      await WAYS[way]();
      await page.waitForTimeout(400);
      let is = await now();
      if (is.closes.join() !== '2' || is.sent !== 'field.upload') fail(`${way}: the page is asked at once, two entries unsaved`, is);
      await land(FILE);
      is = await now();
      if (is.sent !== 'field.upload') fail(`${way}: nothing is sent from a closed card`, is);
      await again();
      await begin(false);
      await WAYS[way]();
      await page.waitForTimeout(400);
      if (await input.inputValue().catch(() => null) !== 'Первое') fail(`${way}: refused by the page, the card stays with the text`, await now());
      await land(FILE);
      is = await now();
      if (is.sent !== 'field.upload,group.save') fail(`${way}: refused by the page, the save goes with the file`, is);
      await again();
    }
    for (const how of ['lands', 'fails', 'never']) {
      await begin(true);
      await WAYS.view();
      await page.waitForTimeout(400);
      let is = await now();
      if (is.sent !== 'field.upload' || is.view !== 'full' || await page.locator('[data-switching]').count()) fail(`another view, ${how}: waits, with no question`, is);
      if (how === 'never') await seen('.sf-property-view-actions [data-action="cancel"]').first().click();
      await land(how === 'fails' ? {answer: 'refused', reason: 'too_big', message: 'Файл слишком большой'} : FILE);
      if (how === 'lands') {
        await page.waitForFunction(() => window.__save);
        await page.evaluate(() => { const done = window.__save; window.__save = null; done({answer: 'applied', record: window.__record('r1')}); });
        await page.waitForFunction(() => document.getElementById('c').viewProfile === 'short');
        is = await now();
        if (is.sent !== 'field.upload,group.save,view.profile') fail('another view opens once the save applies', is);
      } else {
        is = await now();
        if (is.sent !== 'field.upload' || is.view !== 'full') fail(`another view, ${how}: nothing is sent and the view stays`, is);
        if (how === 'fails' && await input.inputValue().catch(() => null) !== 'Первое') fail('another view, fails: the card stays with the text');
      }
      await again();
    }
  },
  async turning(page, fail) {
    const input = page.locator('#c [data-field="name"] input').first();
    const save = page.locator('#c').getByRole('button', {name: 'Сохранить'}).filter({visible: true});
    const remove = page.locator('#c [data-action="delete"]').first();
    const sent = () => page.evaluate(() => window.__sent.map(([intent, {record_id: id}]) => `${intent} ${id}`).join());
    // Changes written in one go, on the page or off it; the reads they make are held.
    const turn = (changes, {away = false} = {}) => page.evaluate(([list, off]) => {
      window.__reads.length = window.__sent.length = 0;
      window.__hold = true;
      const card = document.getElementById('c');
      const place = card.parentNode;
      if (off) card.remove();
      for (const [name, value] of list) card.setAttribute(name, value);
      if (off) place.append(card);
    }, [changes, away]);
    const pressSave = async () => { if (await save.count() && await save.last().isEnabled()) await save.last().click({force: true, timeout: 1000}).catch(() => {}); };
    const arrive = async () => {
      await page.waitForFunction(() => window.__arrive);
      await page.evaluate(() => { const done = window.__arrive; window.__arrive = null; window.__hold = false; done(); });
      await page.waitForFunction(() => !document.querySelector('#c .sf-property-view-layout')?.inert);
      await page.waitForTimeout(200);
    };
    await input.waitFor({timeout: 20000});
    const WAYS = [
      ['off the page', [['record-id', 'r2']], true, '[["r2","pages"]]'],
      ['another collection', [['collection', 'news']], false, '[["r2","news"]]'],
      ['both at once', [['collection', 'pages'], ['record-id', 'r1']], false, '[["r1","pages"]]'],
    ];
    for (const [way, changes, away, reads] of WAYS) {
      await input.fill('Первое');
      await turn(changes, {away});
      await page.waitForTimeout(200);
      if (!await page.evaluate(() => document.querySelector('#c .sf-property-view-layout').inert)) fail(`${way}: the record before is read only while the next one is on its way`);
      await pressSave();
      if (await sent()) fail(`${way}: nothing is written before the next record is here`, await sent());
      await arrive();
      const asked = await page.evaluate(() => JSON.stringify(window.__reads));
      if (asked !== reads) fail(`${way}: read once`, asked);
      const text = await input.inputValue();
      if (text === 'Первое' || await page.evaluate(() => document.getElementById('c').unsavedFields)) fail(`${way}: nothing of the first record in the next`, text);
      await pressSave();
      if (await sent()) fail(`${way}: nothing of the first record is saved into the next`, await sent());
    }
    // Delete: pressed while the next record is on its way, and its question open as the record changes.
    // A form open all at once has none: the card is read.
    await page.evaluate(() => document.getElementById('c').setAttribute('mode', 'auto'));
    await remove.waitFor();
    await turn([['record-id', 'r2']]);
    await page.waitForTimeout(200);
    await remove.click({force: true, timeout: 1000}).catch(() => {});
    await page.evaluate(() => document.getElementById('c').deleteRecord());
    if (await sent()) fail('Delete does nothing while the next record is on its way', await sent());
    await arrive();
    await remove.click();
    // The window draws its content in a layer of its own, not under itself.
    const question = page.getByText('Запись будет удалена').filter({visible: true});
    await question.first().waitFor();
    await turn([['record-id', 'r1']]);
    await arrive();
    await page.waitForTimeout(600);
    if (await question.count()) {
      fail('the question about the record before is closed');
      await page.getByRole('dialog').getByRole('button', {name: 'Удалить'}).last().click();
      await page.waitForTimeout(300);
    }
    if (await sent()) fail('and it deletes nothing', await sent());
    // The arranging bar stands beside the part that takes no press: a view renamed there meanwhile.
    await page.locator('#c [data-action="menu"]').first().click();
    await page.getByRole('menuitem', {name: 'Настроить вид'}).click();
    await page.locator('#c .sf-property-view-configure-bar').waitFor();
    await turn([['record-id', 'r2']]);
    await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#c sf-profile-picker').dispatchEvent(new CustomEvent('sf-profile-picker-rename', {bubbles: true, detail: {id: 'full', label: 'Мой'}})));
    if (await sent()) fail('a view is not renamed while the next record is on its way', await sent());
    await arrive();
    const here = await page.evaluate(() => { const card = document.getElementById('c'); return [card.record?.record_id, card.getAttribute('data-state')].join(); });
    if (here !== 'r2,ready') fail('and the next record comes', here);
  },
  async link(page, fail) {
    const link = page.locator('#t a[href="/files/2"]').filter({visible: true}).first();
    await link.waitFor({timeout: 20000});
    if (!await link.evaluate((node) => Boolean(node.closest('.sf-table-list-value')))) fail('the link stands in the phone list');
    await page.evaluate(() => { window.__href = location.href; });
    await link.click();
    await page.waitForTimeout(500);
    const sent = await page.evaluate(() => window.__sent.filter(([intent]) => intent === 'record.open').map(([, one]) => one));
    if (sent.length !== 1) fail('the press asks the host for the record, once', sent);
  },
};
const SCENES = [['views', [1440, 768]], ['refused', [1440, 768]], ['card', [1440, 768, 390]], ['switching', [1440, 768, 390]], ['arranging', [1440, 768, 390]], ['arranging-all', [1440, 768, 390]], ['leaving-edit', [1440, 768, 390]], ['leaving-create', [1440, 768, 390]], ['viewing', [1440, 768, 390]], ['file', [1440, 768, 390]], ['filing', [1440, 768, 390]], ['turning', [1440, 768, 390]], ['link', [390]]];
try {
  for (const [name, widths] of SCENES) for (const width of widths) for (const theme of ['light', 'dark']) for (let load = 1; load <= 3; load += 1) {
    const scene = `${name} ${width} ${theme} load ${load}`;
    const fail = (check, got = null) => failures.push({scene, check, got});
    const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: theme, hasTouch: width < 768});
    await context.route('http://probe.test/**', (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      if (path === '/') return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: PAGE(theme, name)});
      if (path.startsWith('/files/')) return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>file</title>'});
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
    try {
      await page.goto('http://probe.test/');
      await (WALKS[name] ?? WALKS[name.split('-')[0]])(page, fail, name);
      const drawn = await drawnTheme(page);
      if (drawn.theme !== theme) fail(`the page is drawn ${theme}`, drawn);
      if (process.env.PROBE_SHOTS && load === 1) await page.screenshot({path: join(process.env.PROBE_SHOTS, `saved-work-kept-${name}-${width}-${theme}.png`)});
    } catch (error) { fail(`probe error: ${String(error.message).split('\n')[0]}`); }
    if (errors.length) fail('the console is clean', errors);
    results.push({scene});
    await context.close();
  }
} finally {
  await browser.close();
}
const report = {probe: 'saved-work-kept', result: failures.length ? 'SAVED_WORK_KEPT_FAIL' : 'SAVED_WORK_KEPT_OK', scenes: results.length, failures, results};
if (process.env.PROBE_JSON) writeFileSync(process.env.PROBE_JSON, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
if (failures.length || !results.length) process.exitCode = 1;

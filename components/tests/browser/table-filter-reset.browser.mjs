#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// «Сбросить» of the filter windows, by real presses. A column is hidden, a
// filter is set. Then:
// - one field's window: «Сбросить» takes the condition off and closes, the
//   field stays;
// - the filter window: «Сбросить» unticks the fields and stays open, the list is
//   not asked; «Применить» takes the conditions off;
// - the page is loaded anew: the column is still hidden, no filter is left;
// - an empty list: after «Сбросить фильтры» a new filter from the window works.
// - with saved views: «Сбросить», or one field unticked, then another view chosen
//   and «Применить»: that view opens with its own fields and conditions, nothing
//   is offered to be saved, and nothing is written.
// Hosts: one that keeps no columns of a person (the browser remembers them) and
// one that keeps them; the first never hears of a column save, the second only
// of the hiding itself.
import {probe, SCENES} from '../fixtures/probe-stand.mjs';

const BODY = ({keeps, views}) => `<main><sf-view id="v" aria-label="Страницы сайта" preferences-key="filter-reset">
  <sf-view-table id="t" slot="content" aria-label="Страницы сайта"></sf-view-table>
</sf-view></main>
<script>
(function(){
  var KEEPS=${Boolean(keeps)},VIEWS=${Boolean(views)};
  var view=function(key,label,conditions,selected){var tags={};Object.keys(conditions).forEach(function(one){tags[one]={active:true,label:one==='title'?'Название':'Путь',control:'text'}});
    return {key:key,label:label,level:'personal',revision:'1',selected:selected,query:{filters:conditions},data:{tags:tags,values:conditions},settings:{filter_fields:Object.keys(conditions)}}};
  var has=function(value){return {operator:'contains',value:value}};
  var SAVED=VIEWS?[view('mine','Мои',{path:has('/p')},true),view('late','Вторые',{title:has('Страница 2'),path:has('/p')},false)]:[];
  window.raised=[];
  var COLS=[{key:'title',label:'Страница',role:'title'},{key:'path',label:'Адрес'},{key:'owner',label:'Владелец'}];
  var ROWS=[1,2,3].map(function(i){return {id:'p'+i,revision:'1',actions:['view'],title:'Страница '+i,path:'/p'+i,owner:'Иван '+i}});
  // The host's own store lives past a reload.
  var layer=function(){return JSON.parse(localStorage.getItem('probe-host')||'{"revision":0,"columns":{}}')};
  var found=function(filters){return ROWS.filter(function(row){return Object.keys(filters||{}).every(function(key){
    var text=JSON.stringify(filters[key]);return text.indexOf('нет такой')<0&&(text.indexOf('Страница 2')<0||row.id==='p2')})})};
  var port={version:'1.18.0',capabilities:['row-actions'].concat(KEEPS?['personal-column-settings']:[],VIEWS?['saved-views']:[]),describe:function(){return {fields:COLS}},
    raise:function(intent,p){window.raised.push(Object.assign({intent:intent},JSON.parse(JSON.stringify(p))));
      var own=layer();
      if(intent==='settings.save_personal'){localStorage.setItem('probe-host',JSON.stringify({revision:own.revision+1,columns:p.columnSettings}));return Promise.resolve({answer:'applied'})}
      // The host lists its views with the open one selected. It went on naming the first one,
      // and the table went back to that one's fields, as it was told.
      if(intent==='view.open')SAVED.forEach(function(one){one.selected=one.key===p.key});
      if(intent==='view.open')return Promise.resolve({answer:'applied',data:{echo:{filters:SAVED.filter(function(one){return one.key===p.key})[0].query.filters}}});
      if(intent!=='query.change')return Promise.resolve({answer:'applied'});
      var filters=(p.query||{}).filters||{},rows=found(filters);
      return Promise.resolve({answer:'applied',sequence:p.sequence,data:Object.assign({columns:COLS.map(function(one){return Object.assign({},one,KEEPS?own.columns[one.key]||{}:{})}),records:rows,total:rows.length,echo:{sort:[],per_page:20,filters:filters}},VIEWS?{saved_views:JSON.parse(JSON.stringify(SAVED))}:{},
        KEEPS?{column_settings:{layers:{personal:{revision:own.revision,columns:own.columns}},target:{kind:'personal',revision:own.revision}}}:{})})}};
  Promise.all(['sf-view','sf-view-table'].map(function(name){return customElements.whenDefined(name)})).then(function(){
    document.getElementById('t').setFilterFields([{key:'title',label:'Название',filter:{control:'text'}},{key:'path',label:'Путь',filter:{control:'text'}}]);
    document.getElementById('v').setHostPort(port)});
})();
</script>`;

const scenes = [{name: 'browser', keeps: false}, {name: 'host', keeps: true}, {name: 'views', views: true}].flatMap((host) => SCENES.map((scene) => ({...scene, ...host})));

// Not the package's: the Framework's sf-menu-context listens to the former name on purpose, only
// to keep that event of its tabs inside the menu. The Framework takes the needless warning away in
// GB43; this goes when Pro moves to GB43. By the whole text, so any other warning is red.
const known = [{
  text: '[SIMAI Framework] sf-tabs: event sf-tab-change was due to leave after 2026-12-01; write sf-tabs-change. See contracts/changes/journal.json.',
  why: 'sf-menu-context keeps the former event of its tabs inside the menu; the warning leaves with GB43',
}];
await probe({ok: 'TABLE_FILTER_RESET_OK', body: BODY, scenes, known, steps: async ({page, scene, phone, want, press}) => {
  const ready = async () => {
    await page.locator('#t').getByText('Страница 1').first().waitFor({state: 'visible', timeout: 20000});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
  };
  const box = page.locator(phone ? '[data-sf-drawer-panel]:visible' : '.sf-table-context-menu:visible').first();
  const button = (name) => box.getByRole('button', {name});
  const settle = () => page.waitForTimeout(500);
  const chips = () => page.locator('#t .sf-tag:visible').count();
  const rows = () => page.evaluate(() => (document.getElementById('t').getTableData().rows ?? []).length);
  // getColumns() gives the columns that are drawn: a hidden one is not among them.
  const hidden = () => page.evaluate(() => { const table = document.getElementById('t'); return table.getColumnSetting('owner')?.visible === false && !table.getColumns().some((one) => one.key === 'owner'); });
  const raised = (intent) => page.evaluate((name) => window.raised.filter((one) => one.intent === name), intent);
  const asked = async () => (await raised('query.change')).length;
  const openFields = async () => { await press(page.locator('#t .sf-table-toolbar').getByRole('button', {name: /Фильтр/u})); await box.waitFor({state: 'visible'}); await settle(); };
  const openField = async () => { await press(page.locator('#t .sf-tag:visible')); await box.waitFor({state: 'visible'}); await settle(); };
  const field = () => box.locator('sf-checkbox input').first();
  const choose = async () => { await openFields(); if (!await field().isChecked()) await press(box.locator('sf-checkbox label')); await press(button(/^Применить/u)); await settle(); };
  const ask = async (text) => { await openField(); await box.locator('input[type="text"], input:not([type])').first().fill(text); await settle(); await press(button(/^Применить/u)); await settle(); };

  await ready();
  if (scene.views) {
    const tab = async (at) => { await press(box.getByRole('tab').nth(at)); await settle(); };
    const pick = async (key) => { await press(box.locator(`[data-filter-template-key="${key}"] label`)); await settle(); };
    const labels = async () => (await page.locator('#t .sf-tag:visible').allInnerTexts()).map((text) => /Название|Путь/u.exec(text)?.[0]).sort().join();
    for (const way of ['«Сбросить»', 'a field unticked']) {
      await openFields(); await tab(1);
      if (way === '«Сбросить»') await press(button('Сбросить'));
      // «Путь» is a field of both views.
      else await press(box.locator('sf-checkbox').filter({hasText: 'Путь'}).locator('label'));
      await settle(); await tab(0); await pick('late');
      await press(button(/^Применить/u)); await settle();
      want(await labels() === 'Название,Путь', `${way}, then another view: it is not shown with its own fields`, await labels());
      want(await rows() === 1, `${way}, then another view: the list is not filtered by it`, await rows());
      const query = (await raised('query.change')).at(-1)?.query ?? {};
      want(Object.keys(query.filters ?? {}).sort().join() === 'path,title', `${way}, then another view: the list is asked without its conditions`, query);
      want(await page.locator('#t .sf-table-toolbar').getByRole('button', {name: 'Сохранить', exact: true}).count() === 0, `${way}, then another view: it is marked as changed`);
      want((await raised('view.save')).length === 0, `${way}, then another view: a view was written`);
      await page.reload(); await ready();
    }
    return;
  }
  // The column goes as the column window takes it: the setting and its save.
  // The setting says itself that it changed: said once more here, the host was told twice.
  await page.evaluate(() => { const table = document.getElementById('t'); table.setColumnSettings({owner: {visible: false}}); });
  await settle();
  want(await hidden(), 'the column is not hidden to begin with');
  const saves = (await raised('settings.save_personal')).length;
  want(scene.keeps ? saves === 1 : saves === 0, 'the hiding went to the host another number of times', saves);

  await choose(); await ask('Страница 2');
  want(await rows() === 1 && await chips() === 1, 'the filter is not set', [await rows(), await chips()]);
  await openField();
  await press(button('Сбросить')); await settle();
  want(!await box.isVisible(), 'one field: «Сбросить» left the window open');
  want(await rows() === 3 && await chips() === 1, 'one field: the condition stayed, or the field went', [await rows(), await chips()]);

  await ask('Страница 2');
  want(await rows() === 1, 'the filter is not set again', await rows());
  await openFields();
  const before = await asked();
  await press(button('Сбросить')); await settle();
  want(await box.isVisible() && !await field().isChecked(), 'the filter window: closed by «Сбросить», or the field is still ticked');
  want(await asked() === before && await rows() === 1, 'the filter window: «Сбросить» asked the list before «Применить»', await rows());
  await press(button(/^Применить/u)); await settle();
  want(await rows() === 3 && await chips() === 0, 'the filter is not gone', [await rows(), await chips()]);
  const query = (await raised('query.change')).at(-1)?.query ?? {};
  want(Object.keys(query.filters ?? {}).length === 0, 'the host is still asked with a condition', query);
  want(await hidden(), '«Сбросить» brought the hidden column back');
  want((await raised('settings.save_personal')).length === saves, '«Сбросить» asked the host to save columns');

  await page.reload(); await ready();
  want(await hidden(), 'after a reload the hidden column is back');
  want(await rows() === 3 && await chips() === 0, 'after a reload a filter is left', [await rows(), await chips()]);

  await choose(); await ask('нет такой');
  const clear = page.locator('#t').getByRole('button', {name: 'Сбросить фильтры'});
  await clear.first().waitFor({state: 'visible'});
  await press(clear); await settle();
  want(await rows() === 3 && await chips() === 0, '«Сбросить фильтры» left the filter', [await rows(), await chips()]);
  await choose(); await ask('Страница 2');
  want(await rows() === 1 && await chips() === 1, 'a filter set after «Сбросить фильтры» is lost', [await rows(), await chips()]);
}});

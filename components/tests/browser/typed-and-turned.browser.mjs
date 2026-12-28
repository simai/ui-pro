#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET.
// A person types, and before the focus leaves the field the page puts another record, list
// or page under it. Chrome says the field's last `change` as the render takes it off, so what
// was typed for the one before may be written into the next. Typed by keys, the focus never
// moved by the probe; the host answers at once (within a frame) and late:
// - record: a field of the card, then another collection: nothing of it in the next record;
// - arranging: the name of a field typed in its settings, then another collection: its
//   arrangement is not written (sf-view-properties 1.42.16);
// - filter: a condition typed in a field's window, then another list: the window is gone, and
//   opened in the new list it is empty (sf-view-table 1.45.22);
// - search: a search typed, then another list within the half second: it is not searched there;
// - page: the address of a picture typed in the editor, then another Document: its block of
//   the same number stays without a picture (sf-editor-content 1.5.6);
// - made: «Создать», and the person goes on typing while the host makes the record and then
//   gives it: the focus stays in the field, and all that was typed is there, unsaved.
import {probe} from '../fixtures/probe-stand.mjs';

const card = (act) => `<main><sf-view-properties id="c" aria-label="Заказ" collection="orders"
  mode="${act === 'made' ? 'create' : act === 'arranging' ? 'auto' : 'edit'}"${act === 'made' ? '' : ' record-id="r1"'}></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.slow=0;window.making=0;var made={};
  var copy=function(value){return JSON.parse(JSON.stringify(value||{}))};
  var record=function(id,of){var own=made[id]||{};return {record_id:id,revision:'1',actions:['record.edit'],
    view:{profiles:[{id:'full',label:'Полный'}],profile:'full',editable:['personal'],layers:{}},
    sections:[{key:'s',label:'Общее',groups:[{key:'g',label:'Главное',columns:1,fields:[
      {key:'name',label:'Имя',propertyType:'string',value:own.name||(id?of+' '+id:'')},{key:'city',label:'Город',propertyType:'string',value:own.city||''}]}]}]}};
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort({version:'1.23.0',capabilities:['view-settings'],
    raise:function(intent,p){p=copy(p);
      if(intent!=='record.load')window.sent.push({intent:intent,collection:p.collection,record:p.record_id,values:p.values});
      if(intent==='record.create'){made.r9=p.values;return new Promise(function(done){setTimeout(function(){done({answer:'applied',record_id:'r9'})},window.making)})}
      var answer={answer:'applied',record:record(p.record_id||null,p.collection),revision:'1'};
      return intent==='record.load'&&window.slow?new Promise(function(done){setTimeout(function(){done(answer)},window.slow)}):Promise.resolve(answer)}})});
})();
</script>`;

const list = () => `<main><sf-view id="v" aria-label="Заявки" collection="first">
  <sf-view-table id="t" slot="content" aria-label="Заявки"></sf-view-table>
</sf-view></main>
<script>
(function(){
  window.reads=[];
  window.list=function(name,wait){return {version:'1.19.0',capabilities:['row-actions'],raise:function(intent,p){p=JSON.parse(JSON.stringify(p||{}));
    if(intent!=='query.change')return Promise.resolve({answer:'applied'});
    var query=p.query||{};window.reads.push({list:name,filters:query.filters||{},search:query.search||''});
    var answer={answer:'applied',sequence:p.sequence,data:{columns:[{key:'title',label:'Название',role:'title'}],
      records:[1,2,3].map(function(i){return {id:'p'+i,revision:'1',title:name+' '+i}}),total:3,total_exact:true,
      echo:{filters:query.filters||{},search:query.search||'',sort:[],page:1,per_page:20}}};
    return wait?new Promise(function(done){setTimeout(function(){done(answer)},wait)}):Promise.resolve(answer)}}};
  window.turn=function(wait){var view=document.getElementById('v');view.setAttribute('collection','second');view.setHostPort(window.list('Заказ',wait))};
  Promise.all(['sf-view','sf-view-table'].map(function(name){return customElements.whenDefined(name)})).then(function(){
    document.getElementById('t').setFilterFields([{key:'title',label:'Название',filter:{control:'text'}}]);
    document.getElementById('v').setHostPort(window.list('Страница',0))});
})();
</script>`;

const editor = () => `<main><sf-editor-content id="e"></sf-editor-content></main>
<script>
(function(){
  window.told=[];
  window.page_=function(id){return {schema:'simai.composition.document',schema_version:1,id:id,profile:'structured-content',root:{id:'root',type:'content.document',data:{title:id},
    slots:{default:[{id:'n1',type:'content.figure',data:{src:'',alt:''}}]}}}};
  var one=document.getElementById('e');
  one.addEventListener('sf-editor-content-change',function(event){window.told.push([event.detail.document.id,event.detail.document.root.slots.default[0].data])});
  customElements.whenDefined('sf-editor-content').then(function(){one.document=window.page_('first')});
})();
</script>`;

const body = ({act}) => (['filter', 'search'].includes(act) ? list() : act === 'page' ? editor() : card(act));

const scenes = [];
for (const act of ['record', 'arranging', 'filter', 'search', 'page', 'made']) for (const width of [1440, 390]) for (const slow of [0, 400]) {
  if (act === 'page' && slow) continue;
  scenes.push({width, theme: 'light', loads: 3, act, slow, name: `${act}, ${slow ? 'late' : 'at once'}`});
}

await probe({ok: 'TYPED_AND_TURNED_OK', body, scenes, steps: async ({page, scene, phone, want, press}) => {
  const {act, slow} = scene;
  const settle = (ms = 600) => page.waitForTimeout(ms);
  const sent = () => page.evaluate(() => window.sent);
  // The focus and the last key are in the field, or the scene says nothing.
  const type = async (input, text) => {
    await press(input);
    await page.keyboard.press('End');
    await page.keyboard.type(text);
    want(await input.evaluate((node) => document.activeElement === node), 'the person is in the field as the page turns');
  };

  if (act === 'record' || act === 'arranging' || act === 'made') {
    const input = (key) => page.locator(`#c [data-field="${key}"] .sf-property-view-field-value input`).filter({visible: true}).first();
    await page.waitForFunction(() => document.getElementById('c')?.record, null, {timeout: 20000});
    await page.evaluate(() => document.fonts.ready);
    await settle(1000);
    if (act === 'made') {
      await page.evaluate((wait) => { window.making = 1500; window.slow = wait * 4; }, slow);
      await type(input('name'), 'Казань');
      await press(page.locator('#c [data-action="create"]').filter({visible: true}));
      await page.waitForFunction(() => window.sent.length === 1);
      await type(input('name'), ', дом');
      want(await page.evaluate(() => !document.getElementById('c').recordId), 'typed before the host answered (else the scene says nothing)');
      await page.waitForFunction(() => document.getElementById('c').recordId === 'r9');
      await settle(200);
      const inField = () => page.evaluate(() => Boolean(document.activeElement?.closest('[data-field="name"]')));
      want(await inField(), 'the record is made: the focus stays in the field');
      await page.keyboard.type(' 1');
      await settle(slow * 4 + 800);
      want(await inField(), 'the record is read: the focus stays in the field');
      await page.keyboard.type('а');
      const got = await page.evaluate(() => { const one = document.getElementById('c'); return {value: document.querySelector('#c [data-field="name"] input')?.value, changed: Object.fromEntries(one.changed)}; });
      want(got.value === 'Казань, дом 1а' && got.changed.name === 'Казань, дом 1а', 'all that was typed is there, unsaved', got);
      want((await sent()).length === 1, 'nothing more is sent', await sent());
      return;
    }
    if (act === 'record') await type(input('name'), ' набрано');
    else {
      want(await page.evaluate(() => document.getElementById('c').startConfiguringView()), 'the arranging did not start');
      await press(page.locator('#c [data-settings-for="name"] [data-action="field-settings"]').filter({visible: true}));
      await type(page.locator('[data-action="field-label"] input').filter({visible: true}).first(), ' набрано');
    }
    await page.evaluate((wait) => { window.slow = wait; document.getElementById('c').setAttribute('collection', 'news'); }, slow);
    await page.waitForFunction(() => JSON.stringify(document.getElementById('c').sections).includes('news r1'));
    await settle(slow + 600);
    want((await sent()).length === 0, 'something was written after the turn', await sent());
    if (act === 'record') {
      want(await input('name').inputValue() === 'news r1', 'the next record shows what was typed for the one before', await input('name').inputValue());
      want(await page.evaluate(() => document.getElementById('c').changed.size) === 0, 'the next record has something unsaved');
    } else want(!await page.evaluate(() => JSON.stringify(document.getElementById('c').layerDraft ?? {}).includes('набрано')), 'the name stands in the next arrangement');
    return;
  }

  if (act === 'page') {
    const link = page.locator('#e [data-sf-zone-action="link"]');
    await link.first().waitFor({timeout: 20000});
    await settle(1000);
    await press(link);
    await type(page.locator('#e [data-sf-zone-src] input').first(), 'https://first.test/a.png');
    await page.evaluate(() => { document.getElementById('e').document = window.page_('second'); });
    await settle();
    const told = await page.evaluate(() => window.told.filter(([id]) => id === 'second'));
    want(told.length === 0, 'the next page was told to be changed', told);
    want(await page.evaluate(() => document.getElementById('e').doc.root.slots.default[0].data.src) === '', 'the picture of the page before is in the next one');
    return;
  }

  const row = (title) => page.locator('#t').getByText(title, {exact: true}).filter({visible: true}).first();
  await row('Страница 1').waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle(1000);
  const reads = () => page.evaluate(() => window.reads.filter((one) => one.list === 'Заказ'));
  if (act === 'search') {
    const box = page.locator('#t input[name="sf_table_search"]').filter({visible: true}).first();
    await type(box, 'Стр');
    await page.evaluate((wait) => window.turn(wait), slow);
    await row('Заказ 1').waitFor();
    await settle(1000);
    want((await reads()).every((one) => one.search === ''), 'what was typed for the list before is searched in the new one', await reads());
    want(await box.inputValue() === '', 'the box shows a search the list does not have', await box.inputValue());
    return;
  }
  const window_ = page.locator(phone ? '[data-sf-drawer-panel]:visible' : '.sf-table-context-menu:visible').first();
  const tag = page.locator('#t .sf-tag:visible');
  const field = window_.locator('input[type="text"], input:not([type])').first();
  const open = async (what) => { await press(what); await window_.waitFor({state: 'visible'}); await settle(); };
  await open(page.locator('#t .sf-table-toolbar').getByRole('button', {name: /Фильтр/u}));
  if (!await window_.locator('sf-checkbox input').first().isChecked()) await press(window_.locator('sf-checkbox label'));
  await press(window_.getByRole('button', {name: /^Применить/u}));
  await settle();
  await open(tag);
  await type(field, 'Страница');
  await page.evaluate((wait) => window.turn(wait), slow);
  await row('Заказ 1').waitFor();
  await settle(800);
  want(await window_.count() === 0, 'the window of the list before stays open');
  await open(tag);
  want(await field.inputValue() === '', 'the condition typed for the list before stands in the new one', await field.inputValue());
  await press(window_.getByRole('button', {name: /^Применить/u}));
  await settle();
  want((await reads()).every((one) => !Object.keys(one.filters).length), 'the condition went to the new list', await reads());
}});

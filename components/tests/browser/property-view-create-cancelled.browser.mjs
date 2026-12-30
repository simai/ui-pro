#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. sf-view-properties 1.42.40 (2026-12-30): a card without a panel, «Отмена»
// pressed while a create is on its way, another record typed, then the late answer of the
// first. The card turned to the first record and what was typed became its edit. By real
// typing and presses:
// - typed: another value, or the same as before: the card is still a new record with it, the
//   page is told of the first, and «Создать» asks for a second record with what is typed;
// - half: a text being typed as the answer comes stays, with the focus;
// - nothing: the card shows the record made, with nothing unsaved.
// Expected red on bb1601bb in every scene.
import {probe} from '../fixtures/probe-stand.mjs';

const SECOND = {other: 'Вторая', same: 'Первая', half: 'Втор', nothing: null};
const scenes = Object.keys(SECOND).flatMap((name) => [1440, 390].map((width) => ({name, width, theme: 'light', loads: 3})));
const body = `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" mode="create" style="display:block"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.created=[];window.answered=0;var card=document.getElementById('c');
  var record=function(id,values){return {record_id:id||null,collection:'orders',revision:'1',actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[
      {key:'name',label:'Название',propertyType:'string',value:values.name||''},{key:'note',label:'Заметка',propertyType:'string',value:values.note||''}]}]}]}};
  var made={};
  card.addEventListener('sf-view-properties-created',function(event){window.created.push(event.detail.record_id)});
  customElements.whenDefined('sf-view-properties').then(function(){card.setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record(p.record_id,made[p.record_id]||{})});
    if(!/save|create/.test(intent))return Promise.resolve({answer:'applied',items:[]});
    window.sent.push({intent:intent,values:JSON.parse(JSON.stringify(p.values||{}))});
    var id='r'+window.sent.length;made[id]=p.values;
    return new Promise(function(done){setTimeout(function(){window.answered+=1;
      done({answer:'applied',record_id:id,revision:'1',record:record(id,p.values)})},window.sent.length===1?3000:50)})}})});
})();
</script>`;

await probe({ok: 'PROPERTY_VIEW_CREATE_CANCELLED_OK', body, scenes, steps: async ({page, scene, want, press}) => {
  const input = (key) => page.locator(`#c :is([data-field="${key}"], [data-key="${key}"]) input`).filter({visible: true}).last();
  const button = (action) => page.locator(`#c [data-action="${action}"]`).filter({visible: true}).first();
  const type = async (key, text) => { await press(input(key)); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text, {delay: 20}); };
  const state = () => page.evaluate(() => { const card = document.getElementById('c');
    return {mode: card.getAttribute('mode'), id: card.getAttribute('record-id'), changed: Object.fromEntries(card.changed), sent: window.sent, created: window.created}; });
  await input('name').waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await type('name', 'Первая');
  await press(button('create'));
  await page.waitForFunction(() => window.sent.length === 1);
  await press(button('cancel'));
  await page.waitForTimeout(200);
  want(await input('name').inputValue() === '', '«Отмена» did not empty the field', await input('name').inputValue());
  const second = SECOND[scene.name];
  if (second) await type('name', second);
  if (second && scene.name !== 'half') await input('note').focus();
  want(await page.evaluate(() => window.answered) === 0, 'the scene tries nothing: answered before the second was typed');
  await page.waitForFunction(() => window.answered === 1);
  await page.waitForTimeout(600);
  const now = await state();
  want(JSON.stringify(now.created) === '["r1"]', 'the page is not told of the record made', now);
  if (!second) {
    want(now.id === 'r1' && Object.keys(now.changed).length === 0, 'the record made is not shown, or something is unsaved in it', now);
    return;
  }
  want(now.mode === 'create' && now.id === null, 'the card turned to the first record', now);
  if (scene.name === 'half') {
    await page.keyboard.type('ая', {delay: 20});
    want(await input('name').inputValue() === 'Вторая', 'the typing was broken off by the answer', await input('name').inputValue());
  }
  const typed = scene.name === 'half' ? 'Вторая' : second;
  want(await input('name').inputValue() === typed, 'what was typed is lost', await input('name').inputValue());
  await press(button('create'));
  await page.waitForFunction(() => window.sent.length === 2);
  want(JSON.stringify((await state()).sent[1]) === JSON.stringify({intent: 'record.create', values: {name: typed}}), 'the second record is not asked for as typed', (await state()).sent[1]);
}});

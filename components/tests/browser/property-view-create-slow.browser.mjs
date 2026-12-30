#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. sf-view-properties 1.42.38 (Larena; View's 1.42.0): «Создать» in a host
// that answers after 12 seconds, by real typing and presses:
// - slow: the button shows the Framework's loading at once and is off; a press where it
//   stands and Enter in a field send nothing, right away and after ten seconds, a field
//   edited meanwhile or not; one record.create in all; what was typed meanwhile stays, as
//   an edit of the new record;
// - refused: the button is back with the host's words and the focus, and the next press goes;
// - never: «Отмена» lets go of a host that never answers: the button is there again.
import {probe} from '../fixtures/probe-stand.mjs';

const scenes = ['slow', 'refused', 'never'].flatMap((name) => [1440, 390].map((width) => ({name, width, theme: 'light', loads: name === 'slow' ? 1 : 3})));
const body = ({name}) => `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" mode="create" style="display:block"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.answered=0;var card=document.getElementById('c');
  var record=function(id,values){return {record_id:id||null,collection:'orders',revision:'1',actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[
      {key:'name',label:'Название',propertyType:'string',value:values.name||''},{key:'note',label:'Заметка',propertyType:'string',value:values.note||''}]}]}]}};
  var made={};
  customElements.whenDefined('sf-view-properties').then(function(){card.setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record(p.record_id,p.record_id?made:{})});
    if(!/save|create/.test(intent))return Promise.resolve({answer:'applied',items:[]});
    window.sent.push({intent:intent,values:JSON.parse(JSON.stringify(p.values||{}))});
    if(${JSON.stringify(name)}==='never')return new Promise(function(){});
    return new Promise(function(done){setTimeout(function(){window.answered+=1;
      if(${JSON.stringify(name)}==='refused')return done({answer:'refused',message:'Название занято'});
      Object.assign(made,p.values);done({answer:'applied',record_id:'r9',revision:'2',record:record('r9',made)})},${name === 'slow' ? 12000 : 700})})}})});
})();
</script>`;

await probe({ok: 'PROPERTY_VIEW_CREATE_SLOW_OK', body, scenes, steps: async ({page, scene, want, press}) => {
  const input = (key) => page.locator(`#c :is([data-field="${key}"], [data-key="${key}"]) input`).filter({visible: true}).last();
  const create = () => page.locator('#c [data-action="create"]').filter({visible: true}).first();
  const type = async (key, text) => { await press(input(key)); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text, {delay: 20}); };
  const button = () => page.evaluate(() => {
    const host = document.querySelector('#c [data-action="create"]');
    const inner = host?.localName === 'button' ? host : host?.querySelector('button');
    return inner ? {off: inner.disabled, busy: inner.getAttribute('aria-busy'), focus: document.activeElement === inner} : null;
  });
  const sent = () => page.evaluate(() => window.sent);
  // Where the button stands, whether it is on or off.
  const pressAt = async () => {
    const box = await create().boundingBox();
    const at = [box.x + box.width / 2, box.y + box.height / 2];
    if (scene.width === 390) await page.touchscreen.tap(...at); else await page.mouse.click(...at);
    await page.waitForTimeout(150);
  };
  await input('name').waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await type('name', 'Новая запись');
  await press(create());
  await page.waitForFunction(() => window.sent.length === 1);
  await page.waitForTimeout(200);
  const waits = await button();

  if (scene.name === 'slow') {
    want(waits?.off === true && waits.busy === 'true', 'the button does not show that it waits', waits);
    await pressAt();
    await type('note', 'набрано при создании');
    await page.keyboard.press('Enter');
    await pressAt();
    await page.waitForTimeout(10200);
    want(await page.evaluate(() => window.answered) === 0, 'the scene tries nothing: answered within ten seconds');
    await pressAt();
    await press(input('note'));
    await page.keyboard.press('Enter');
    want((await sent()).length === 1, 'a press during the wait asked for another record', await sent());
    await page.waitForFunction(() => window.answered === 1, null, {timeout: 12000});
    await page.waitForTimeout(1000);
    want((await sent()).length === 1, 'the answer sent something', await sent());
    want(await page.locator('#c').getAttribute('record-id') === 'r9', 'the record made is not in the card');
    want(await input('note').inputValue().catch(() => null) === 'набрано при создании', 'the text typed meanwhile is lost');
    return;
  }
  if (scene.name === 'refused') {
    await page.waitForFunction(() => window.answered === 1);
    await page.waitForTimeout(500);
    const back = await button();
    want(back?.off === false && back.busy !== 'true', 'the button is not back after a refusal', back);
    want(back?.focus === true, 'the focus did not come back to the button', back);
    want(await page.getByText('Название занято').filter({visible: true}).count() > 0, 'the host\'s words are not shown');
    await press(create());
    await page.waitForTimeout(300);
    want((await sent()).length === 2, 'the next press does not go', await sent());
    return;
  }
  await press(page.locator('#c [data-action="cancel"]').filter({visible: true}).first());
  await page.waitForTimeout(400);
  const free = await button();
  want(free?.off === false && free.busy !== 'true', '«Отмена» did not let go of the create', free);
  await type('name', 'Другая запись');
  await press(create());
  await page.waitForTimeout(300);
  want((await sent()).length === 2, 'the next record cannot be made', await sent());
}});

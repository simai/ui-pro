#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. sf-view-properties 1.42.41 (2026-12-31): the host asks before it writes
// a group (confirm_required), and the page turns the card to a new record while the person
// reads the question, or before the host has asked. The confirmed save of the group went
// out as record.create and made a second record (desk msg-de7ee765). By real typing and
// presses:
// - over a new record the question is not asked, nothing goes out, what was typed stays;
// - back in the edit the question stands again, and its answer sends the same group.save
//   with the digest;
// - "plain": nobody turns the card, the answer sends the group.save with the digest.
// Expected red on 89a6d42 in "over" and "before".
import {probe} from '../fixtures/probe-stand.mjs';

const ASK = 'Изменятся два сайта';
const scenes = ['plain', 'over', 'before'].flatMap((name) => [1440, 390].map((width) => ({name, width, theme: 'light', loads: 3})));
const body = `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" record-id="r1" style="display:block"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.answer=null;var card=document.getElementById('c');
  var record={record_id:'r1',collection:'orders',revision:'1',actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[
      {key:'name',label:'Название',propertyType:'string',value:'Первая'},{key:'note',label:'Заметка',propertyType:'string',value:''}]}]}]};
  customElements.whenDefined('sf-view-properties').then(function(){card.setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:JSON.parse(JSON.stringify(record))});
    if(!/save|create/.test(intent))return Promise.resolve({answer:'applied',items:[]});
    window.sent.push([intent,p.record_id||null,p.confirm||null,JSON.parse(JSON.stringify(p.values||{}))]);
    if(p.confirm)return Promise.resolve({answer:'applied',revision:'2'});
    return new Promise(function(done){window.answer=function(){done({answer:'refused',reason:'confirm_required',confirm:{digest:'d1',summary:${JSON.stringify(ASK)}}})}})}})});
})();
</script>`;
const FIRST = ['group.save', 'r1', null, {name: 'Вторая'}];
const SAME = ['group.save', 'r1', 'd1', {name: 'Вторая'}];

await probe({ok: 'PROPERTY_VIEW_CONFIRM_WHAT_WAS_ASKED_OK', body, scenes, steps: async ({page, scene, want, press}) => {
  const input = page.locator('#c :is([data-field="name"], [data-key="name"]) input').filter({visible: true}).last();
  const question = page.getByText(ASK).filter({visible: true});
  const accept = page.getByRole('button', {name: 'Подтвердить и сохранить'}).filter({visible: true});
  const sent = () => page.evaluate(() => window.sent);
  const turn = async (mode) => { await page.evaluate((mode) => document.getElementById('c').setAttribute('mode', mode), mode); await page.waitForTimeout(300); };
  const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  const edit = page.locator('#c :is([data-action="edit"], .sf-property-view-edit)').filter({visible: true}).first();
  await edit.waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await press(edit);
  await press(input);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Вторая', {delay: 20});
  await press(page.locator('#c [data-action="save"]').filter({visible: true}).first());
  await page.waitForFunction(() => window.sent.length === 1);
  want(same(await sent(), [FIRST]), 'the group is not what is sent', await sent());
  if (scene.name === 'before') await turn('create');
  await page.evaluate(() => window.answer());
  if (scene.name !== 'before') await question.first().waitFor();
  if (scene.name === 'over') await turn('create');
  await page.waitForTimeout(400);
  if (scene.name !== 'plain') {
    const [shown, answers] = [await question.count(), await accept.count()];
    want(shown === 0 && answers === 0, 'the question of the group is asked over a new record', {shown, answers});
    // On the code before: pressed as a person would.
    if (answers) { await press(accept); await page.waitForTimeout(400); }
    want(same(await sent(), [FIRST]), 'something else was sent', await sent());
    want(await page.evaluate(() => document.getElementById('c').changed.get('name')) === 'Вторая', 'what was typed is lost');
    await turn('auto');
    await question.first().waitFor();
  }
  await press(accept);
  await page.waitForFunction(() => window.sent.length > 1);
  want(same(await sent(), [FIRST, SAME]), 'the answer did not send the save it was asked about', await sent());
}});

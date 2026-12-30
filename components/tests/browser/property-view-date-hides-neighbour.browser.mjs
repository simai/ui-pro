#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. sf-view-properties 1.42.39 (2026-12-30): as property-view-date-closes-neighbour,
// but the date typed beside hides the field (when.visible), and is taken back before any
// save. The field came back empty, over the date the host had written, and the next save sent
// `day: null`. Expected red on bb1601bb and green from 1.42.39.
// sf-input-date before 1.19.0 puts a refused text back to the value it held, so the
// field holds none when the answer comes and there is nothing to lose: over such a build a
// scene ends there and says SKIPPED. That is told by the version of the build, not by the
// missing text, which is a failure from 1.19.0 on.
// The scenes: the field was empty; it held a day; it held one of its own and the save puts the
// inherited day back, by a tick the answer has no more (Larena, over 1.47.1: the day before the
// answer came back and was saved over the one of the host).
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {probe} from '../fixtures/probe-stand.mjs';

if (!process.argv[2]) throw new Error('Build output root is required');
const dateField = JSON.parse(readFileSync(join(resolve(process.argv[2]), 'smart/smart/input-date/component.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/u.test(dateField)) throw new Error(`sf-input-date of the build has no version: ${dateField}`);
const [major, minor] = dateField.split('.').map(Number);
const keepsText = major > 1 || (major === 1 && minor >= 19);

const BODY = ({name}) => `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" record-id="r1" mode="edit" panel></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.closes=[];window.answered=0;var card=document.getElementById('c');
  var held={name:'Заказ',day:${name === 'empty' ? 'null' : "'2026-03-04'"},due:null};
  var record=function(){return {record_id:'r1',collection:'orders',revision:String(window.answered+1),actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[
      {key:'name',label:'Название',propertyType:'string',value:held.name},
      {key:'day',label:'Дата оплаты',propertyType:'date',value:held.day,when:{visible:{field:'due',op:'empty'}}},
      {key:'due',label:'Дата отмены',propertyType:'date',value:held.due}]
        .concat(${name === 'inherited'}&&!window.answered?[{key:'reset',label:'Вернуть унаследованную дату',propertyType:'boolean',value:false}]:[])}]}]}};
  card.addEventListener('sf-view-properties-close',function(event){event.preventDefault();window.closes.push(event.detail)});
  customElements.whenDefined('sf-view-properties').then(function(){card.setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record()});
    if(intent!=='record.save')return Promise.resolve({answer:'applied',items:[]});
    window.sent.push(JSON.parse(JSON.stringify(p.values||{})));
    return new Promise(function(done){setTimeout(function(){window.answered+=1;Object.assign(held,p.values);
      if(window.answered===1)held.day='2026-11-05';
      done({answer:'applied',revision:String(window.answered+1),record:record()})},window.sent.length===1?2500:50)})}})});
})();
</script>`;

const scenes = ['empty', 'date', 'inherited'].flatMap((name) => [1440, 390].map((width) => ({name, width, theme: 'light', loads: 3})));
await probe({ok: 'PROPERTY_VIEW_DATE_HIDES_NEIGHBOUR_OK', body: BODY, scenes, steps: async ({page, scene, want, press}) => {
  // The panel stands outside the element.
  const field = (key) => page.locator(`[data-field="${key}"]`).filter({visible: true}).last();
  const input = (key) => field(key).locator('input').first();
  const save = () => page.locator('[data-action="save"]').filter({visible: true}).first();
  // Entered by the focus: a press opens the calendar, which takes the first Escape.
  const type = async (key, text) => { await input(key).focus(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text, {delay: 20}); };
  const state = () => page.evaluate(() => { const card = document.getElementById('c'); return {sent: window.sent, closes: window.closes, changed: [...card.changed]}; });
  await input('name').waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  want(await input('day').inputValue() === (scene.name === 'empty' ? '' : '04.03.2026'), 'the scene tries nothing: the day before is another', await input('day').inputValue());
  if (scene.name === 'inherited') await input('reset').click({force: true});
  else await type('name', 'Заказ 2');
  await press(save());
  await page.waitForFunction(() => window.sent.length === 1);
  want(JSON.stringify((await state()).sent[0]) === (scene.name === 'inherited' ? '{"reset":true}' : '{"name":"Заказ 2"}'), 'the scene tries nothing: the first save is another', (await state()).sent[0]);
  await type('day', '31.1');
  await input('name').focus();
  await page.waitForTimeout(100);
  want(await page.evaluate(() => window.answered) === 0, 'the scene tries nothing: answered before the text was typed');
  await page.waitForFunction(() => window.answered === 1);
  await page.waitForTimeout(400);
  const kept = await input('day').inputValue().catch(() => null);
  if (!keepsText && kept !== '31.1') {
    console.log(`SKIPPED ${scene.name} ${scene.width} ${scene.theme}: sf-input-date ${dateField} keeps no refused text`);
    return;
  }
  want(kept === '31.1', 'the scene tries nothing: the refused text is not in its field', kept);

  await type('due', '31.12.2026');
  want(!(await state()).changed.some(([key]) => key === 'due'), 'the scene tries nothing: the date beside was said before it was left');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const asked = await state();
  want(asked.closes.length === 1 && asked.closes[0].unsaved_fields === 1, 'the close does not count the one date typed', asked);
  want(await page.locator('[data-field="day"]').filter({visible: true}).count() === 0, 'the scene tries nothing: the date beside did not hide the field');

  // Taken back: the field is there again, with the date the host wrote.
  await type('due', '');
  await page.keyboard.press('Delete');
  await input('name').focus();
  await page.waitForTimeout(400);
  want(await input('day').inputValue().catch(() => null) === '05.11.2026', 'the field came back without the date the host wrote', await input('day').inputValue().catch(() => null));
  // The date taken back is an entry still, '' over the null of the record: older, and not this probe's.
  want(!(await state()).changed.some(([key]) => key !== 'due'), 'more than the date taken back is unsaved', (await state()).changed);
  await type('name', 'Заказ 3');
  await input('due').focus();
  await press(save());
  await page.waitForFunction(() => window.sent.length === 2);
  const {due = '', ...rest} = (await state()).sent[1];
  want(due === '' && JSON.stringify(rest) === '{"name":"Заказ 3"}', 'the save sends more than the name typed and the date taken back', (await state()).sent[1]);
}});

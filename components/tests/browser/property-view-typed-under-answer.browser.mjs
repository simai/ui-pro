#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// After the View set's probe of this name (ui-view 5765d89b).
//
// What a person types while a save is on its way belongs to the person: the answer never
// takes its place. Real typing in a date, a text, a number, a number with steps and a
// choice, in an edit and in a create, over a save answered after 4 s. The answer brings the
// value read before (same), another one (other), the field without a value (novalue) or no
// record at all (norecord). What has to hold in each scene:
// - after the answer the field shows what was typed, the focus and the caret where they were;
// - typed on, it holds the whole («1», the answer, «2» is 12, not 2);
// - the next save sends the whole, once.
// The same by the arrow key in the number with steps (5, up, the answer, up: 7), and when
// the save is refused for another field: the focus stays where the person types.
// Repaired in sf-view-properties 1.42.30: before it the number with steps was left and entered
// again by the answer, the next digit took the place of the first, and 2 was sent for 12; a
// day half typed was gone when the answer brought another. It must be red on 1.42.29. The same
// typing with no save (NOSAVE=1) gives 12. A mistake said before the field is left is a line of its own,
// «OBSERVED an early mark», and makes nothing red.
// KINDS, MODES, ANSWERS narrow the scenes; TAG and PROBE_SHOTS take pictures.
import {join} from 'node:path';
import {probe} from '../fixtures/probe-stand.mjs';
const KINDS = {
  day: {first: '2026-10-14', other: '2026-11-05', typed: '31.1', rest: '2.2026', full: '31.12.2026', sent: '2026-12-31', def: "propertyType:'date'"},
  text: {first: 'Старое', other: 'С сервера', typed: 'Нов', rest: 'ое', full: 'Новое', sent: 'Новое', def: "propertyType:'string'"},
  num: {first: 5, other: 7, typed: '1', rest: '2', full: '12', sent: '12', def: "propertyType:'number'"},
  step: {first: 5, other: 7, typed: '1', rest: '2', full: '12', sent: '12', def: "propertyType:'number',template:'stepper',step:1,max:100"},
  list: {first: 'a', other: 'b', typed: 'Третий', rest: '', full: 'Третий', sent: 'c', def: "propertyType:'choice',options:[{value:'a',label:'Первый'},{value:'b',label:'Второй'},{value:'c',label:'Третий'},{value:'d',label:'Четвёртый'},{value:'e',label:'Пятый'},{value:'f',label:'Шестой'},{value:'g',label:'Седьмой'},{value:'h',label:'Восьмой'}]"},
};
const only = (process.env.KINDS || Object.keys(KINDS).join()).split(','); const modes = (process.env.MODES || 'edit,create').split(','); const answers = (process.env.ANSWERS || 'same,other,novalue,norecord').split(',');
const SCENES = [];
for (const mode of modes) for (const kind of only) for (const answer of answers) SCENES.push({name: `${mode} ${kind} ${answer}`, mode, kind, answer, width: 1440, theme: 'light', loads: 1});
if (only.includes('step') && modes.includes('edit') && !process.env.ANSWERS) for (const answer of ['same', 'other']) SCENES.push({name: `edit step ${answer}, by the arrow key`, mode: 'edit', kind: 'step', answer, arrow: true, width: 1440, theme: 'light', loads: 1});
if (!process.env.ANSWERS) for (const mode of modes) for (const kind of only) if (kind !== 'list') SCENES.push({name: `${mode} ${kind} refused for another field`, mode, kind, answer: 'refused', width: 1440, theme: 'light', loads: 1});
// By the arrow key the person comes to 7, so the answer of the server is 9 there: with 7 there is nothing left to save.
const body = ({mode, kind, answer, arrow}) => { const K = arrow ? {...KINDS[kind], other: 9} : KINDS[kind]; return `<main><sf-view-properties id="c" aria-label="Заказ" collection="orders" ${mode === 'create' ? 'mode="create"' : 'record-id="r1" mode="edit"'} style="display:block"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.answered=0;var rev=1,V=${JSON.stringify(mode === 'create' ? {name: '', x: null} : {name: 'Имя', x: K.first})};
  var record=function(id,bare){var x={key:'x',label:'Поле',${K.def}};if(!bare)x.value=V.x;return {record_id:id,revision:String(rev),actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[{key:'name',label:'Название',propertyType:'string',value:V.name},x]}]}]}};
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record((p&&p.record_id)||'r1')});
    if(!/save|create/.test(intent))return Promise.resolve({answer:'applied',items:[]});
    window.sent.push({intent:intent,values:JSON.parse(JSON.stringify(p.values||{}))});
    return new Promise(function(done){setTimeout(function(){var first=rev===1;if(first&&'${answer}'==='refused'){window.answered+=1;return done({answer:'refused',errors:{name:'Имя занято'}})}Object.assign(V,p.values);if(first&&'${answer}'==='other')V.x=${JSON.stringify(K.other)};rev+=1;window.answered+=1;
      var id=intent==='record.create'?'r9':'r1',a={answer:'applied',revision:String(rev)};if(id==='r9')a.record_id=id;if(!(first&&'${answer}'==='norecord'))a.record=record(id,first&&'${answer}'==='novalue');done(a)},4000)})}})});
})();
</script>`; };
await probe({ok: 'PROPERTY_VIEW_TYPED_UNDER_ANSWER_OK', body, scenes: SCENES, steps: async ({page, scene, want, press}) => {
  const K = scene.arrow ? {typed: '6', rest: '', full: '7', sent: '7'} : KINDS[scene.kind]; const shown = (selector) => page.locator(selector).filter({visible: true});
  const row = shown('#c :is([data-field="x"], [data-key="x"])').last();
  const control = scene.kind === 'list' ? row.locator(':is([role="combobox"], select, input, button)').filter({visible: true}).first() : row.locator('input').first();
  const save = () => shown('#c :is([data-action="save"], [data-action="create"])').first();
  await control.waitFor({timeout: 20000}); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
  if (process.env.NOSAVE) await page.evaluate(() => { window.__none = true; });
  const read = async () => (await control.count()) ? control.evaluate((node) => ({value: node.value || node.textContent.replace(/\s+/gu, ' ').trim(), caret: node.selectionStart ?? null, focused: document.activeElement === node || node.contains(document.activeElement), invalid: node.getAttribute('aria-invalid')})) : null;
  const name = shown('#c :is([data-field="name"], [data-key="name"]) input').last();
  await press(name); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Другое имя', {delay: 15});
  if (process.env.NOSAVE) await page.evaluate(() => setTimeout(() => { window.answered = 1; }, 4000)); else { await press(save()); await page.waitForFunction(() => window.sent.length === 1); }
  await press(control);
  if (scene.kind === 'list') { await page.waitForTimeout(300); await press(shown('[role="option"], option').filter({hasText: 'Третий'})); await page.waitForTimeout(200); }
  else if (scene.arrow) await page.keyboard.press('ArrowUp');
  else { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(K.typed, {delay: 40}); }
  const before = await read(); const early = await page.evaluate(() => window.answered);
  await page.waitForFunction(() => window.answered === 1, null, {timeout: 12000}); await page.waitForTimeout(1000);
  const after = await read(); const words = await row.innerText().catch(() => '');
  if (process.env.TAG) await page.screenshot({path: join(process.env.PROBE_SHOTS, `${process.env.TAG}-${scene.name.replaceAll(' ', '-')}.png`)});
  if (scene.arrow) { await page.keyboard.press('ArrowUp'); await page.keyboard.press('Tab'); await page.waitForTimeout(400); }
  if (K.rest) { await page.keyboard.type(K.rest, {delay: 40}); await page.keyboard.press('Tab'); if (scene.kind === 'day') await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
  const end = await read(); if (await save().count() && await save().isEnabled()) await press(save()); await page.waitForTimeout(400);
  const sent = await page.evaluate(() => window.sent.slice(window.__none ? 0 : 1).map((one) => one.values));
  const row_ = {before, after, end, sent};
  if (process.env.ROWS) console.log(JSON.stringify({scene: scene.name, ...row_}));
  want(early === 0 && before.value.includes(K.typed), 'the scene tries nothing: not typed before the answer', row_);
  want(after?.value === before.value, 'after the answer: the text typed is lost', row_);
  want(after?.focused === before.focused, 'after the answer: the focus is lost', row_);
  want(scene.kind === 'list' || after?.caret === before.caret, 'after the answer: the caret has moved', row_);
  want(end?.value === K.full, 'typed on: not the whole', row_);
  want(sent.length === 1 && String(sent[0].x) === K.sent, 'the next save does not send the whole, once', row_);
  if (/Введите дату|не позже/u.test(words)) console.log(`OBSERVED an early mark: ${scene.name}: the mistake is shown before the field is left: «${after?.value}»`);
}});

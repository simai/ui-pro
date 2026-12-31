#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A date half typed («14.1») is held by its control alone, by real keys at
// 1440 and 390 (sf-view-properties 1.42.17 and 1.42.18):
// - condition: the date above it goes by its condition: the text stays under its own name,
//   in the same control, and the next date shows its own value;
// - rows: the row of the text is taken out, or moved down: no other row shows it; a row
//   added at the end leaves it where it is; a share of 200 % goes with its row, marked, and
//   shuts Save until that row is taken out (1.42.20);
// - section: another section shows its own date, and Save is shut while the text waits; back
//   in the first one the field shows the value it holds, for the text is not kept over the
//   turn (a known limit), with no mistake under it, and Save is open again;
// - mask: a phone half typed is kept over the same turn, for it is written as typed: Save is
//   shut, and the field says why (1.42.21), until it is whole; hidden by its condition it
//   shuts nothing, and does again when it is back with its text (1.42.23).
// Save is dim here while a mistake holds it (the View set's can be pressed and names the
// field), so each time it is pressed all the same, as a finger does, and nothing may be
// sent; in «mask» the same press sends the whole phone, or it proves nothing.
// In «section» the field is named beside Save, at 390 too, where the way there is the list
// of the sections (1.42.22).
// sf-input-date keeps a text it refuses since 1.19.0: over an older one the scenes of a date
// («condition», «rows», «section») are skipped, by name; SKIPPED says why.
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {probe} from '../fixtures/probe-stand.mjs';

if (!process.argv[2]) throw new Error('Build output root is required');
// The scenes that say nothing about the card over an older control, by name. A build whose
// control is of the named version or newer runs them all.
const SKIPPED = [
  {names: ['condition', 'rows', 'section'], control: 'input-date', since: '1.19.0', why: 'which puts a half-typed day back at once: there is no text to keep'},
].filter(({control, since}) => {
  const {version} = JSON.parse(readFileSync(join(resolve(process.argv[2]), 'smart/smart', control, 'component.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error(`${control} of the build has no version: ${version}`);
  const [is, wanted] = [version, since].map((one) => one.split('.').map(Number));
  const at = is.findIndex((part, index) => part !== wanted[index]);
  return at >= 0 && is[at] < wanted[at];
});
for (const {names, control, since, why} of SKIPPED) console.log(`SKIPPED ${names.join(', ')}: sf-${control} is older than ${since}, ${why}`);

const BODY = `<main><sf-view-properties id="c" aria-label="Заказ" collection="orders" sections-as="tabs" mode="edit" record-id="r1"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];
  var date=function(key,label,value,when){return Object.assign({key:key,label:label,propertyType:'date',value:value},when?{when:when}:{})};
  var record=function(){return {record_id:'r1',revision:'1',actions:['record.edit'],sections:[
    {key:'main',label:'Сроки',groups:[
      {key:'dates',label:'Даты',columns:1,fields:[date('planned','План','2026-10-01',{visible:{field:'kind',op:'empty'}}),date('from','Начало','2026-10-14'),
        date('till','Конец','2026-10-20'),{key:'kind',label:'Вид',propertyType:'string',value:''},{key:'phone',label:'Телефон',propertyType:'string',mask:'+7 (000) 000-00-00',value:'',when:{visible:{field:'kind',op:'empty'}}}]},
      {key:'steps',label:'Этапы',columns:1,fields:[{key:'plan',label:'Этапы',propertyType:'items',columns:[{key:'day',label:'День',propertyType:'date'},{key:'share',label:'Доля',propertyType:'percent'},{key:'note',label:'Что',propertyType:'string'}],
        value:[{day:'2026-10-01',share:'10',note:'первый'},{day:'2026-10-02',share:'20',note:'второй'},{day:'2026-10-03',share:'30',note:'третий'}]}]}]},
    {key:'more',label:'Прочее',groups:[{key:'other',label:'Прочее',columns:1,fields:[date('paid','Оплачен','2026-11-05')]}]}]}};
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort({version:'1.23.0',capabilities:[],
    raise:function(intent,p){if(intent!=='record.load')window.sent.push(intent);return Promise.resolve({answer:'applied',record:record(),revision:'1'})}})});
})();
</script>`;

const HALF = '14.1';
const scenes = [];
for (const act of ['condition', 'rows', 'section', 'mask'].filter((one) => !SKIPPED.some(({names}) => names.includes(one)))) for (const width of [1440, 390]) scenes.push({width, theme: 'light', loads: 3, act, name: act});

await probe({ok: 'PROPERTY_VIEW_CONTROL_BY_KEY_OK', body: BODY, scenes, steps: async ({page, scene, phone, want, press}) => {
  const {act} = scene;
  const seen = (selector) => page.locator(`#c ${selector}`).filter({visible: true});
  const input = (key) => seen(`[data-field="${key}"] input`).first();
  const cell = (row, column) => seen(`[data-items="plan"] [data-row="${row}"] [data-column="${column}"] input`).first();
  const settle = (ms = 500) => page.waitForTimeout(ms);
  await page.waitForFunction(() => document.getElementById('c')?.record, null, {timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle(1000);
  // On the phone the card may open on the list of its sections.
  const section = async (name) => {
    if (phone) {
      const back = seen('[data-action="phone-back"]').first();
      if (await back.count()) await press(back);
      await press(seen('[data-phone-section]').filter({hasText: name}));
    } else await press(page.getByRole('tab', {name, exact: true}).filter({visible: true}));
    await settle();
  };
  if (phone && !await input('from').count()) await section('Сроки');
  // Typed over what stands there; the calendar that a press opens is closed by Escape.
  const type = async (field, text) => {
    await press(field);
    await page.keyboard.press('Escape');
    await field.focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(text);
  };
  const half = async (field, away) => {
    await type(field, HALF);
    await away.focus();
    await settle();
    want(await field.inputValue() === HALF, 'the text is kept by its field (else the scene says nothing)', await field.inputValue());
  };

  const save = seen('[data-action="save"]').first();
  const shut = () => save.evaluate((node) => node.hasAttribute('disabled') || Boolean(node.querySelector('button')?.disabled));
  const sent = () => page.evaluate(() => window.sent);
  // By the point, for a press through the locator waits until the button is on.
  const pressSave = async () => {
    const at = await save.evaluate(async (node) => {
      const button = node.querySelector('button') ?? node;
      button.scrollIntoView({block: 'nearest'});
      // The page scrolls smoothly: the press waits until the button stands still under its point.
      let [last, still, spot] = ['', 0, null];
      for (const end = performance.now() + 3000; performance.now() < end && still < 5;) {
        await new Promise(requestAnimationFrame);
        const box = button.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        spot = {x, y, hit: node.contains(document.elementFromPoint(x, y))};
        still = spot.hit && last === `${x} ${y}` ? still + 1 : 0;
        last = `${x} ${y}`;
      }
      return {...spot, hit: still >= 5};
    });
    want(at.hit, 'Save is not under the press (else the scene says nothing)', at);
    if (phone) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await settle();
  };
  const holds = async (what) => {
    want(await shut(), `${what}: Save is open`);
    await pressSave();
    want((await sent()).length === 0, `${what}: Save sent the record`, await sent());
  };

  if (act === 'condition') {
    const [planned, till] = [await input('planned').inputValue(), await input('till').inputValue()];
    await half(input('from'), input('kind'));
    await input('from').evaluate((node) => { node.closest('sf-input-date').typedIn = 'from'; });
    await type(input('kind'), 'срочно');
    await settle();
    want(await seen('[data-field="planned"]').count() === 0, 'the date above is still there (else the scene says nothing)');
    want(await input('from').inputValue() === HALF, 'the half-typed date is not under its own name', await input('from').inputValue());
    want(await input('from').evaluate((node) => node.closest('sf-input-date').typedIn) === 'from', 'the field lost its control');
    want(await input('till').inputValue() === till, 'the next date does not show its own value', await input('till').inputValue());
    want(await input('kind').evaluate((node) => document.activeElement === node), 'the focus left the field typed in');
    await input('kind').press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await settle();
    want(await input('planned').inputValue() === planned && await input('from').inputValue() === HALF, 'the date above is back: one of the two shows another text', [await input('planned').inputValue(), await input('from').inputValue()]);
    return;
  }

  if (act === 'rows') {
    const days = () => seen('[data-items="plan"] [data-row] [data-column="day"] input').evaluateAll((all) => all.map((node) => node.value));
    const notes = () => seen('[data-items="plan"] [data-row] [data-column="note"] input').evaluateAll((all) => all.map((node) => node.value));
    const act_ = async (row, name) => { await press(seen(`[data-items="plan"] [data-row="${row}"] [data-action="${name}"]`)); await settle(); };
    const [first, second, third] = await days();
    want([first, second, third].every(Boolean), 'three rows with their days', [first, second, third]);
    await half(cell(0, 'day'), cell(0, 'note'));
    await press(seen('[data-items="plan"] [data-action="row-add"]'));
    await settle();
    want((await days()).join() === [HALF, second, third, ''].join(), 'a row added moved the text', await days());
    await act_(0, 'row-remove');
    want((await days()).join() === [second, third, ''].join() && (await notes()).join() === 'второй,третий,', 'the text of the row taken out is in another one', [await days(), await notes()]);
    await half(cell(0, 'day'), cell(0, 'note'));
    await act_(0, 'row-down');
    want((await days()).join() === [third, second, ''].join() && (await notes()).join() === 'третий,второй,', 'the text of the row moved is in another one', [await days(), await notes()]);
    // The rows now: третий, второй and the empty one.
    await type(cell(0, 'share'), '200');
    await cell(0, 'note').focus();
    const wrong = () => seen('[data-items="plan"] [data-row] [data-column="share"] sf-input').evaluateAll((all) => all.map((node) => node.hasAttribute('invalid')).join());
    for (const [row, name, marks] of [[0, null, 'true,false,false'], [0, 'row-down', 'false,true,false'], [0, 'row-remove', 'true,false']]) {
      if (name) await act_(row, name); else await settle();
      want(await wrong() === marks, `${name ?? 'typed'}: the wrong share is not marked in its row`, await wrong());
      await holds(`${name ?? 'typed'}, a wrong share`);
    }
    await act_(0, 'row-remove');
    want(!await shut(), 'the wrong row is taken out and Save stays shut');
    return;
  }

  if (act === 'mask') {
    // The words and the mark at the field, in sight.
    const reason = () => page.evaluate(() => {
      const field = [...document.querySelectorAll('#c [data-field="phone"]')].find((node) => node.checkVisibility());
      const control = field?.querySelector('sf-input');
      const words = control?.getAttribute('error-message') || field?.querySelector('.sf-property-view-field-error')?.textContent.trim() || '';
      return {marked: Boolean(control?.hasAttribute('invalid')), words, seen: Boolean(words) && field.innerText.includes(words)};
    });
    const says = (one) => one.marked && one.seen;
    await press(input('phone'));
    await page.keyboard.type('912');
    await input('kind').focus();
    await settle();
    const typed = await input('phone').inputValue();
    want(/912/u.test(typed) && await shut() && says(await reason()), 'left half typed, the phone holds Save and says why (else the scene says nothing)', [typed, await shut(), await reason()]);
    await holds('left half typed');
    await section('Прочее');
    await holds('the section of the phone is shut');
    await section('Сроки');
    want(await input('phone').inputValue() === typed, 'back in the section the phone is not as it was left', await input('phone').inputValue());
    want(await shut() && says(await reason()), 'Save is shut and the field does not say why', [await shut(), await reason()]);
    await holds('back in the section');
    await type(input('kind'), 'срочно');
    await settle();
    want(await seen('[data-field="phone"]').count() === 0 && !await shut(), 'the phone hidden by its condition still holds Save', [await seen('[data-field="phone"]').count(), await shut()]);
    await input('kind').press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    await settle();
    want(await input('phone').inputValue() === typed && says(await reason()), 'the phone is back without its text or its reason', [await input('phone').inputValue(), await reason()]);
    await holds('back by its condition');
    await press(input('phone'));
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('9120000000');
    await input('kind').focus();
    await settle();
    want(!await shut() && !(await reason()).marked, 'the phone is whole and still holds Save', [await input('phone').inputValue(), await shut(), await reason()]);
    await pressSave();
    want((await sent()).join() === 'record.save', 'the same press does not send the whole phone (else the presses before say nothing)', await sent());
    return;
  }

  const from = await input('from').inputValue();
  // Something to save, or Save is shut without the text.
  await type(input('kind'), 'срочно');
  await settle();
  want(!await shut(), 'Save is open before the text');
  await half(input('from'), input('kind'));
  await section('Прочее');
  const paid = await input('paid').inputValue();
  want(paid !== HALF && /05/u.test(paid), 'the date of another section does not show its own value', paid);
  await holds('the section of the half-typed date is shut');
  want(/Начало: /u.test(await page.locator('#c').innerText()), 'nothing names the field that holds Save');
  await section('Сроки');
  want(await input('from').inputValue() === from, 'back in the section the field does not show the value it holds', {is: await input('from').inputValue(), held: from});
  want(await page.evaluate(() => document.getElementById('c').inputErrors.size) === 0, 'the mistake of a text that is gone stands under the field');
  want(!await shut(), 'Save stays shut by a text that is gone');
  want((await sent()).length === 0, 'something was sent', await sent());
}});

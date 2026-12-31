#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A mistake once said stays until the value is right (sf-view-properties
// 1.42.25), with the Framework's own fields and by real keys and presses:
// - number: 500 where at most 100 is taken; email: an address of a wrong form. Another
//   section and back, by the tabs at 1440 and by the list of the sections at 390 (straight
//   back, and through another section), and the rare fields hidden and shown again: the field
//   has its text, its mark and its words, and Save is shut;
// - date: a day before the first one is held by its control alone and is not written, so back
//   in its section the field shows the day the record has. The words it had said stand under
//   it, as a mistake does, and Save is open. They stand while a new day is being typed, and
//   go as the field is left with it (sf-view-properties 1.42.28).
// The «number» scenes are skipped, by name, over an sf-input-quantity before 1.13.4 and the
// «date» scenes over an sf-input-date before 1.19.0: SKIPPED says why.
// Every way is gone twice: as it is, and with the fields drawing themselves 1.5 s late. From
// the way back until then the state is read at every frame and Save is pressed: at no moment
// is it open, and nothing is sent. The right value opens Save, and the same press sends it,
// or the presses before prove nothing.
//
// It must be red on a build of fcd2f570 (sf-view-properties 1.42.24) over such controls, in every "number"
// scene: "Save was open on the way back". Or in a copy of a right build: in the bundle of
// view-properties turn the one «.isRendered===!1» (or «!1===….isRendered») into a comparison
// with null. The "email" scenes are green there too: its renderer reports the mistake itself.
// The "date" scenes must be red on 47160d32 and before it: "the words of the typed day are gone".
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {probe} from '../fixtures/probe-stand.mjs';

if (!process.argv[2]) throw new Error('Build output root is required');
// The scenes that say nothing about the card over an older control, by name. A build whose
// control is of the named version or newer runs them all.
const SKIPPED = [
  {names: ['number'], control: 'input-quantity', since: '1.13.4', why: 'which writes «50,00» while 500 is being typed in a number without a step: no wrong value is left'},
  {names: ['date'], control: 'input-date', since: '1.19.0', why: 'which puts a day before the first one back at once: there is no mistake to keep'},
].filter(({control, since}) => {
  const {version} = JSON.parse(readFileSync(join(resolve(process.argv[2]), 'smart/smart', control, 'component.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/u.test(version)) throw new Error(`${control} of the build has no version: ${version}`);
  const [is, wanted] = [version, since].map((one) => one.split('.').map(Number));
  const at = is.findIndex((part, index) => part !== wanted[index]);
  return at >= 0 && is[at] < wanted[at];
});
for (const {names, control, since, why} of SKIPPED) console.log(`SKIPPED ${names.join(', ')}: sf-${control} is older than ${since}, ${why}`);

const BODY = `<main><sf-view-properties id="c" aria-label="Заказ" collection="orders" sections-as="tabs" mode="edit" record-id="r1" show-rare></sf-view-properties></main>
<script>
(function(){
  window.sent=[];
  var record=function(){return {record_id:'r1',revision:'1',actions:['record.edit'],sections:[
    {key:'main',label:'Заказ',groups:[{key:'what',label:'Что',columns:1,fields:[{key:'kind',label:'Вид',propertyType:'string',value:''},
      {key:'number',label:'Количество',propertyType:'number',template:'stepper',min:0,max:100,value:5,rare:true},
      {key:'email',label:'Почта',propertyType:'email',value:'a@example.com',rare:true},
      {key:'date',label:'Срок',propertyType:'date',min:'2026-01-01',value:'2026-10-14',rare:true}]}]},
    {key:'more',label:'Прочее',groups:[{key:'other',label:'Прочее',columns:1,fields:[{key:'note',label:'Заметка',propertyType:'string',value:'о заказе'}]}]}]}};
  customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort({version:'1.23.0',capabilities:[],
    raise:function(intent,p){if(intent!=='record.load')window.sent.push({intent:intent,values:JSON.parse(JSON.stringify(p.values||{}))});return Promise.resolve({answer:'applied',record:record(),revision:'1'})}})});
})();
</script>`;

const KINDS = {
  number: {tag: 'sf-input-quantity', wrong: '500', shown: '500,00', right: '50', sends: 50},
  email: {tag: 'sf-input', wrong: 'no-at-sign', right: 'b@example.com', sends: 'b@example.com'},
  date: {tag: 'sf-input-date', wrong: '01.01.2020', sends: '2026-11-15'},
};
const WAYS = {tab: 1440, 'rare wide': 1440, list: 390, 'through another section': 390, 'rare narrow': 390};
const LATE = 1500;
const scenes = [];
for (const kind of Object.keys(KINDS).filter((one) => !SKIPPED.some(({names}) => names.includes(one)))) for (const [way, width] of Object.entries(WAYS)) scenes.push({width, theme: 'light', loads: 2, kind, way, name: `${kind}, ${way}`});

await probe({ok: 'PROPERTY_VIEW_MISTAKE_KEPT_OK', body: BODY, scenes, steps: async ({page, scene, phone, want, press}) => {
  const {kind, way} = scene;
  const {tag, wrong, shown = wrong, right, sends} = KINDS[kind];
  const seen = (selector) => page.locator(`#c ${selector}`).filter({visible: true});
  const input = (key) => seen(`[data-field="${key}"] input`).first();
  const settle = (ms = 500) => page.waitForTimeout(ms);
  await page.waitForFunction(() => document.getElementById('c')?.record, null, {timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle(1000);

  const list = async () => { await press(seen('[data-action="phone-back"]')); await settle(); };
  const open = (name) => press(phone ? seen('[data-phone-section]').filter({hasText: name}) : page.getByRole('tab', {name, exact: true}).filter({visible: true}));
  // The menu's «Скрыть редкие поля» and «Показать редкие поля» call this one.
  const rare = () => page.evaluate(() => { document.getElementById('c').toggleShowRare(); });
  const [away, back] = {
    tab: [() => open('Прочее'), () => open('Заказ')],
    list: [list, () => open('Заказ')],
    'through another section': [async () => { await list(); await open('Прочее'); await settle(); await list(); }, () => open('Заказ')],
  }[way] ?? [rare, rare];
  if (phone && !await input('kind').count()) { await open('Заказ'); await settle(); }

  const type = async (field, text) => {
    await press(field);
    await page.keyboard.press('Escape');
    await field.focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(text);
  };
  // The mark and the words at the field, in sight, and what the field holds.
  const at = () => page.evaluate(([key, name]) => {
    const field = [...document.querySelectorAll(`#c [data-field="${key}"]`)].find((node) => node.checkVisibility());
    const control = field?.querySelector(name);
    const box = control?.querySelector('input:not([type="hidden"])');
    // What a person reads: the line the control draws (the number and the date of the pair GB41
    // say their own words and set no attribute), or the card's own under it. Only a line of this
    // very field, and only one that is seen.
    const line = [...(control?.querySelectorAll('[data-field-message="error"]') ?? [])].find((node) => node.checkVisibility({visibilityProperty: true, opacityProperty: true}));
    const words = line?.textContent.trim() || control?.getAttribute('error-message') || field?.querySelector('.sf-property-view-field-error')?.textContent.trim() || '';
    return {marked: box?.getAttribute('aria-invalid') === 'true', words, inSight: Boolean(words) && field.innerText.includes(words), text: box?.value ?? null, drawn: control?.isRendered ?? null};
  }, [kind, tag]);
  const says = (one) => one.marked && one.inSight;
  const save = seen('[data-action="save"]').first();
  const shut = () => save.evaluate((node) => node.hasAttribute('disabled') || Boolean(node.querySelector('button')?.disabled));
  const sent = () => page.evaluate(() => window.sent);
  // By the point, for a press through the locator waits until the button is on.
  const pressSave = async () => {
    const spot = await save.evaluate(async (node) => {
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
    want(spot.hit, 'Save is not under the press (else the scene says nothing)', spot);
    if (phone) await page.touchscreen.tap(spot.x, spot.y); else await page.mouse.click(spot.x, spot.y);
  };
  // Every frame from now on: whether Save is open, and whether a field in sight is still to draw itself.
  const watch = () => page.evaluate(([key, name]) => {
    const card = document.getElementById('c');
    const log = window.watched = {frames: 0, open: 0, undrawn: 0, on: true};
    const read = () => {
      if (!log.on) return;
      log.frames += 1;
      const node = [...card.querySelectorAll('[data-action="save"]'), ...document.querySelectorAll('.sf-property-view-panel [data-action="save"]')].find((one) => one.checkVisibility());
      if (node && !node.hasAttribute('disabled') && !node.querySelector('button')?.disabled) log.open += 1;
      if (card.querySelector(`[data-field="${key}"] ${name}`)?.isRendered === false) log.undrawn += 1;
      requestAnimationFrame(read);
    };
    read();
  }, [kind, tag]);
  const watched = () => page.evaluate(() => { window.watched.on = false; return window.watched; });

  // Something else to save, or Save is shut without the mistake.
  await type(input('kind'), 'срочно');
  await settle();
  want(!await shut(), 'Save is open before the mistake (else the scene says nothing)');
  const stored = await input(kind).inputValue();
  for (const late of [0, LATE]) {
    const what = late ? 'drawn late' : 'drawn at once';
    await type(input(kind), wrong);
    await input('kind').focus();
    await settle();
    const typed = await at();
    want(typed.text === shown && says(typed), `${what}: left with a wrong value the field says so (else the scene says nothing)`, typed);
    await page.evaluate(([name, ms]) => {
      const proto = customElements.get(name).prototype;
      window.ready ??= proto.whenRenderedStylesReady;
      proto.whenRenderedStylesReady = ms ? async function (...given) { await window.ready.apply(this, given); await new Promise((done) => { setTimeout(done, ms); }); } : window.ready;
    }, [tag, late]);
    await away();
    await settle();
    want(await seen(`[data-field="${kind}"]`).count() === 0, `${what}: the field is still in sight (else the scene says nothing)`);
    want(await shut(), `${what}: away from the field Save is open`);
    if (kind !== 'date') {
      await watch();
      await back();
      for (let ms = 0; ms < late + 600; ms += 200) { if (await save.count()) await pressSave(); await settle(150); }
      const log = await watched();
      want(log.frames > 10 && (!late || log.undrawn > 10), `${what}: the way back was not watched while the field drew itself (else the scene says nothing)`, log);
      want(log.open === 0, `${what}: Save was open on the way back`, log);
      const kept = await at();
      want(kept.drawn === true && kept.text === shown && says(kept), `${what}: back at the field it does not say its mistake`, kept);
      want(await shut(), `${what}: back at the field Save is open`);
    } else {
      await back();
      await settle(late + 600);
      const kept = await at();
      want(kept.text === stored, `${what}: the day the record has is not shown`, kept);
      want(kept.inSight && kept.words === typed.words, `${what}: the words of the typed day are gone`, [typed.words, kept]);
      want(!await shut(), `${what}: Save stays shut by a day that is gone`);
    }
    want((await sent()).length === 0, `${what}: something was sent`, await sent());
  }
  if (kind !== 'date') {
    await type(input(kind), right);
    await input('kind').focus();
    await settle(LATE + 600);
    want(!await shut() && !says(await at()), 'the value is right and Save stays shut, or the mark stays', [await shut(), await at()]);
  }
  if (kind === 'date') {
    const next = '15.11.2026';
    const before = await at();
    await type(input(kind), next.slice(0, 5));
    await settle();
    const typing = await at();
    want(typing.text.startsWith(next.slice(0, 5)) && typing.words === before.words, 'while a new day is typed its text or the words are gone', [before, typing]);
    await page.keyboard.type(next.slice(5));
    await input('kind').focus();
    await settle();
    const left = await at();
    want(left.text === next && !left.words && !left.marked, 'the field is left with a new day and the words stay, or the day is gone', left);
  }
  await pressSave();
  await settle();
  const last = await sent();
  want(last.length === 1 && last[0].values.kind === 'срочно' && String(last[0].values[kind]) === String(sends),
    'the same press does not send what is right (else the presses before say nothing)', last);
}});

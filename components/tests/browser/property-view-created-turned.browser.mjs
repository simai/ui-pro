#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A page turns the card inside sf-view-properties-created, and the person typed on while
// the slow create (3 s) was on its way. Real typing and presses. Both collections have a
// record r9, the number the create gives. The scenes: the page goes to another record, to
// another record of another collection, to another collection alone; it writes the new
// number itself; it does nothing. What has to hold:
// - the card stands where the page turned it and shows that record's own values;
// - the next save the page offers, if any, writes nothing typed for the new record elsewhere;
// - what is typed there afterwards goes to that record alone;
// - where the page does not turn the card away, the text typed stays and goes to r9, once.
// Repaired in sf-view-properties 1.42.32: before it the card went back to r9, in the
// collection the page had chosen, and Save wrote the text into the r9 there. It must be
// red on 1.42.31 and on the released pro-ad8878d76c81.
import {probe} from '../fixtures/probe-stand.mjs';
const TURNS = {
  'another record': {write: {mode: 'edit', 'record-id': 'r7'}, at: ['orders', 'r7'], shows: 'orders r7'},
  'another record of another collection': {write: {mode: 'edit', collection: 'products', 'record-id': 'p5'}, at: ['products', 'p5'], shows: 'products p5'},
  'another collection': {write: {collection: 'products'}, at: ['products', ''], shows: '', create: true},
  'the new number itself': {write: {mode: 'auto', 'record-id': 'r9'}, at: ['orders', 'r9'], stays: true},
  'nothing': {write: {}, at: ['orders', 'r9'], stays: true},
};
const scenes = [];
for (const width of [1440, 390]) for (const turn of Object.keys(TURNS)) scenes.push({name: `the page writes ${turn}`, turn, width, theme: 'light', loads: 1});
const body = ({turn}) => `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" mode="create" style="display:block"></sf-view-properties></main>
<script>
(function(){
  window.sent=[];window.heard=[];window.answered=0;var rev=1,card=document.getElementById('c');
  var record=function(where,id,values){return {record_id:id||null,collection:where,revision:String(rev),actions:['record.edit'],sections:[
    {key:'s',label:'Основное',groups:[{key:'g',label:'Группа',columns:1,fields:[
      {key:'name',label:'Название',propertyType:'string',value:values.name},{key:'note',label:'Заметка',propertyType:'string',value:values.note}]}]}]}};
  var store={};
  var held=function(where,id){return store[where+' '+id]||(store[where+' '+id]=id?{name:where+' '+id,note:''}:{name:'',note:''})};
  card.addEventListener('sf-view-properties-created',function(event){window.heard.push(event.detail.record_id);
    var write=${JSON.stringify(TURNS[turn].write)};Object.keys(write).forEach(function(name){card.setAttribute(name,write[name])})});
  customElements.whenDefined('sf-view-properties').then(function(){card.setHostPort({version:'1.18.0',capabilities:[],raise:function(intent,p){
    var where=(p&&p.collection)||'orders',id=(p&&p.record_id)||'';
    if(intent==='record.load')return Promise.resolve({answer:'applied',record:record(where,id,held(where,id))});
    if(!/save|create/.test(intent))return Promise.resolve({answer:'applied',items:[]});
    window.sent.push({intent:intent,where:where,id:id,values:JSON.parse(JSON.stringify(p.values||{}))});
    return new Promise(function(done){setTimeout(function(){window.answered+=1;rev+=1;id=id||'r9';if(intent==='record.create')store[where+' '+id]={name:'',note:''};
      Object.assign(held(where,id),p.values);done({answer:'applied',record_id:id,revision:String(rev),record:record(where,id,held(where,id))})},intent==='record.create'?3000:50)})}})});
})();
</script>`;
await probe({ok: 'PROPERTY_VIEW_CREATED_TURNED_OK', body, scenes, steps: async ({page, scene, want, press}) => {
  const turn = TURNS[scene.turn];
  const shown = (selector) => page.locator(selector).filter({visible: true});
  const input = (key) => shown(`#c :is([data-field="${key}"], [data-key="${key}"]) input`).last();
  const save = () => shown('#c :is([data-action="save"], [data-action="create"])').first();
  const type = async (key, text) => { await press(input(key)); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(text, {delay: 20}); };
  const at = () => page.evaluate(() => { const card = document.getElementById('c'); return [card.getAttribute('collection') || '', card.getAttribute('record-id') || '']; });
  // A value stands in its input, or is read as text where the card is not in edit.
  const says = async (text) => page.evaluate((words) => { const card = document.getElementById('c'); const nodes = [...document.querySelectorAll('input, textarea')].filter((node) => node.getClientRects().length);
    return card.innerText.includes(words) || nodes.some((node) => node.value === words); }, text);
  const writes = () => page.evaluate(() => window.sent.slice(1));
  await input('name').waitFor({timeout: 20000}); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
  await type('name', 'Новая запись');
  await press(save()); await page.waitForFunction(() => window.sent.length === 1);
  await type('note', 'набрано при создании');
  const early = await page.evaluate(() => window.answered);
  await page.waitForFunction(() => window.answered === 1, null, {timeout: 12000}); await page.waitForTimeout(1200);
  const stood = {at: await at(), typed: await says('набрано при создании'), own: turn.shows ? await says(turn.shows) : null, heard: await page.evaluate(() => window.heard)};
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}-${scene.width}-${Object.keys(TURNS).indexOf(scene.turn)}.png`});
  want(early === 0 && stood.heard.join() === 'r9', 'the scene tries nothing: not typed before the answer', {early, ...stood});
  const enabled = async () => await save().count() > 0 && await save().isEnabled();
  // An empty create offers its button as well: pressed, it only makes an empty record.
  if (!(turn.create && String(stood.at) === String(turn.at)) && await enabled()) { await press(save()); await page.waitForTimeout(500); }
  const after = await writes();
  if (turn.stays) {
    want(String(stood.at) === String(turn.at), 'the card is not on the record just made', stood);
    want(stood.typed, 'the text typed while the record was made is lost', stood);
    want(after.length === 1 && after[0].intent === 'record.save' && `${after[0].where} ${after[0].id}` === 'orders r9' && after[0].values.note === 'набрано при создании', 'what was typed does not go to the record just made, once', after);
    return;
  }
  want(!after.some((one) => `${one.where} ${one.id}` !== 'orders r9' && JSON.stringify(one.values).includes('набрано при создании')), 'what was typed for the new record went into another record', after);
  want(String(stood.at) === String(turn.at), 'the card is not where the page turned it', stood);
  want(!stood.typed && stood.own !== false, 'the card does not show the values of the record the page chose', stood);
  if (String(stood.at) !== String(turn.at)) return;
  want(after.length === 0, 'something is written before anything is typed there', after);
  await type('name', 'Своё имя'); await press(save());
  const last = await page.waitForFunction(() => window.sent.length > 1 && window.sent.slice(1), null, {timeout: 5000}).then((found) => found.jsonValue()).catch(() => writes());
  const [one] = last;
  want(last.length === 1 && one.intent === (turn.create ? 'record.create' : 'record.save') && String([one.where, one.id]) === String(turn.at) && JSON.stringify(one.values).includes('Своё имя') && !JSON.stringify(one.values).includes('набрано'), 'what is typed there does not go there alone', last);
}});

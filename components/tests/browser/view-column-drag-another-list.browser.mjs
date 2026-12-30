#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. A column held by the mouse while the page puts another list under the view
// by setHostPort alone (2026-12-30). Both hosts keep the person's columns under the same keys;
// the drop, with the new list on screen, wrote the width or the order into the new list. By
// the mouse, the edge of «Домен» and the heading of «Владелец»:
// - the drop sends nothing to either host, and the columns stand as the new list has them;
// - the same drag once more, begun in the new list, is saved there and nowhere else.
// The unit scenes: view-columns-another-host. Expected red on the code before.
import {probe} from '../fixtures/probe-stand.mjs';

const body = `<main>
<sf-view id="v" aria-label="Сайты"><sf-view-table id="t" slot="content" aria-label="Сайты"></sf-view-table></sf-view></main>
<script>
(function(){
  var COLS=[{key:'title',label:'Сайт',role:'title'},{key:'domain',label:'Домен'},{key:'state',label:'Состояние'},{key:'owner',label:'Владелец'}];
  var copy=function(value){return JSON.parse(JSON.stringify(value))};
  var host=function(name,columns){
    var layer={revision:1,columns:columns},one={sent:[],port:null};
    var settings=function(){return {layers:{personal:copy(layer)},target:{kind:'personal',key:null,revision:layer.revision}}};
    one.port={version:'1.19.0',capabilities:['row-actions','personal-column-settings'],describe:function(){return {fields:COLS}},raise:function(intent,p){
      if(intent==='query.change')return Promise.resolve({answer:'applied',sequence:p.sequence,data:{columns:copy(COLS),column_settings:settings(),total:3,echo:{sort:[],per_page:20},
        records:[1,2,3].map(function(i){return {id:'s'+i,revision:'1',actions:['view'],title:name+' '+i,domain:'site'+i+'.test',state:'ок',owner:'Имя '+i}})}});
      if(intent!=='settings.save_personal')return Promise.resolve({answer:'applied'});
      one.sent.push(copy(p.columnSettings));
      if(p.base_revision!==layer.revision)return Promise.resolve({answer:'conflict',current_revision:layer.revision,data:{column_settings:settings()}});
      layer={revision:layer.revision+1,columns:copy(p.columnSettings)};
      return Promise.resolve({answer:'applied',data:{column_settings:settings()}})}};
    return one};
  var all=function(domain){return {title:{width:'220px'},domain:{width:domain},state:{width:'160px'},owner:{width:'180px'}}};
  window.hosts={a:host('Старый',all('200px')),b:host('Новый',all('260px'))};
  customElements.whenDefined('sf-view').then(function(){document.getElementById('v').setHostPort(window.hosts.a.port)});
})();
</script>`;

const KEYS = ['title', 'domain', 'state', 'owner'];
const scenes = ['edge', 'heading'].map((name) => ({name, width: 1440, theme: 'light', loads: 3}));
await probe({ok: 'VIEW_COLUMN_DRAG_ANOTHER_LIST_OK', body, scenes, steps: async ({page, scene, want}) => {
  const there = async (title) => { await page.locator('#t').getByText(title).first().waitFor({state: 'visible', timeout: 20000}); await page.waitForTimeout(600); };
  const drawn = () => page.evaluate((keys) => {
    const cells = [...document.querySelectorAll('#t thead th[data-key]')].filter((cell) => keys.includes(cell.dataset.key));
    return {keys: cells.map((cell) => cell.dataset.key).join(), widths: Object.fromEntries(cells.map((cell) => [cell.dataset.key, Math.round(cell.getBoundingClientRect().width)]))};
  }, KEYS);
  const sent = () => page.evaluate(() => [window.hosts.a.sent, window.hosts.b.sent]);
  const near = (one, two) => one.keys === two.keys && KEYS.every((key) => Math.abs(one.widths[key] - two.widths[key]) <= 1);
  const take = async () => {
    const box = await page.locator(scene.name === 'edge' ? '#t thead th[data-key="domain"] .sf-table-column-resizer' : '#t thead th[data-key="owner"]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + (scene.name === 'edge' ? 30 : -30), y, {steps: 5});
    want(await page.evaluate(() => document.documentElement.classList.contains('sf-table-column-resizing') || document.documentElement.hasAttribute('data-sf-sortable-active')), 'the scene tries nothing: no column is held');
    return [x, y];
  };
  const drop = async ([x, y]) => {
    if (scene.name === 'edge') await page.mouse.move(x + 80, y, {steps: 5});
    else {
      const onto = await page.locator('#t thead th[data-key="state"]').boundingBox();
      await page.mouse.move(onto.x + onto.width * 0.2, y, {steps: 10});
    }
    await page.mouse.up();
    await page.waitForTimeout(900);
  };

  await there('Старый 1');
  await page.evaluate(() => document.fonts.ready);
  // How the new list is drawn with nothing held, on a page of its own.
  const other = await page.context().newPage();
  await other.goto('http://probe.test/');
  await other.locator('#t').getByText('Старый 1').first().waitFor({state: 'visible', timeout: 20000});
  await other.evaluate(() => document.getElementById('v').setHostPort(window.hosts.b.port));
  await other.locator('#t').getByText('Новый 1').first().waitFor({state: 'visible', timeout: 20000});
  await other.waitForTimeout(600);
  const plain = await other.evaluate((keys) => {
    const cells = [...document.querySelectorAll('#t thead th[data-key]')].filter((cell) => keys.includes(cell.dataset.key));
    return {keys: cells.map((cell) => cell.dataset.key).join(), widths: Object.fromEntries(cells.map((cell) => [cell.dataset.key, Math.round(cell.getBoundingClientRect().width)]))};
  }, KEYS);
  await other.close();
  await page.bringToFront();

  const at = await take();
  await page.evaluate(() => document.getElementById('v').setHostPort(window.hosts.b.port));
  await there('Новый 1');
  await drop(at);
  want(JSON.stringify(await sent()) === '[[],[]]', 'the column held in the list before is sent', await sent());
  const after = await drawn();
  want(near(after, plain), 'the columns do not stand as the new list has them', {after, plain});

  await drop(await take());
  const [a, b] = await sent();
  want(a.length === 0 && b.length === 1, 'a drag begun in the new list is not saved there, or not there alone', {a, b});
  if (scene.name === 'edge') want(Math.abs(parseFloat(b[0]?.domain?.width) - plain.widths.domain - 80) <= 1, 'the width saved is another', b);
  else want((await drawn()).keys === 'title,domain,owner,state', 'the order dropped is another', await drawn());
}});

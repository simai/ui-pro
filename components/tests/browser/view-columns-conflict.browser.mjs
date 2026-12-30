#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// One list in two windows (Larena, 2026-12-29), both real pages over one host,
// whose conflict names the layer it holds (data.column_settings). By the mouse:
// - edges: window 1 widens «Домен»; window 2 sizes «Состояние» and meets a
//   conflict: «Домен» takes the width of window 1, «Состояние» keeps its own,
//   the conflict is said once; the next move of the same edge saves both;
// - drag: window 1 widens «Домен»; the answer to a change of window 2 comes
//   while the edge of «Состояние» is dragged there: no column moves under the
//   pointer but the dragged one, and the drop saves the widths of both;
// - heading: the same with the heading of «Владелец» dragged before
//   «Состояние»: the drop saves the order and the width of window 1;
// - hidden: window 1 hides «Владелец» while window 2 sizes «Состояние»: the
//   column goes in window 2 and stays hidden with the next move;
// - bare: the host answers a save with «applied» alone. Window 2 has saved once;
//   window 1 widens «Домен»; window 2 sizes «Состояние»: the list is read once,
//   the width of window 1 is drawn, said once; the next move saves both.
// Each ends with a reload of both windows: one and the same set of columns.
// Ported from the View set (ui-view 9fa728f2). NOT RUN YET.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = ({name}) => `<main>
<sf-view id="v" aria-label="Сайты" preferences-key="columns-conflict">
  <sf-view-table id="t" slot="content" aria-label="Сайты"></sf-view-table>
</sf-view></main>
<script>
(function(){
  var COLS=[{key:'title',label:'Сайт',role:'title'},{key:'domain',label:'Домен'},{key:'state',label:'Состояние'},{key:'owner',label:'Владелец'}];
  var ROWS=[1,2,3].map(function(i){return {id:'s'+i,revision:'1',actions:['view'],title:'Сайт '+i,domain:'site'+i+'.test',state:'ок',owner:'Имя '+i}});
  var copy=function(value){return JSON.parse(JSON.stringify(value))};
  // One store for both windows.
  var read=function(){return JSON.parse(localStorage.getItem('probe-host')||'null')||{revision:1,columns:{}}};
  var settings=function(){var layer=read();return {layers:{personal:layer},target:{kind:'personal',key:null,revision:layer.revision}}};
  window.saves=[];window.slow=0;window.reads=0;
  var BARE=${JSON.stringify(name === 'bare')};
  var port={version:'1.19.0',capabilities:['row-actions','personal-column-settings'],
    describe:function(){return {fields:COLS}},
    raise:function(intent,p){
      if(intent==='query.change'&&p.reason==='settings-late')window.reads+=1;
      if(intent==='query.change')return Promise.resolve({answer:'applied',sequence:p.sequence,data:{columns:COLS,column_settings:settings(),records:ROWS,total:3,echo:{sort:[],per_page:20}}});
      if(intent!=='settings.save_personal')return Promise.resolve({answer:'applied'});
      var layer=read(),answer;
      if(p.base_revision!==layer.revision)answer={answer:'conflict',current_revision:layer.revision,data:{column_settings:settings()}};
      else{localStorage.setItem('probe-host',JSON.stringify({revision:layer.revision+1,columns:copy(p.columnSettings)}));answer=BARE?{answer:'applied'}:{answer:'applied',data:{column_settings:settings()}}}
      window.saves.push(answer.answer);
      return new Promise(function(done){setTimeout(function(){done(answer)},window.slow)})}};
  customElements.whenDefined('sf-view').then(function(){document.getElementById('v').setHostPort(port)});
})();
</script>`;

const SCENES = ['edges', 'drag', 'heading', 'hidden', 'bare'].flatMap((name) => [{width: 1440, theme: 'light', loads: 3, name}, {width: 1440, theme: 'dark', loads: 1, name}]);
const KEYS = ['title', 'domain', 'state', 'owner'];

await probe({ok: 'VIEW_COLUMNS_CONFLICT_OK', body: BODY, scenes: SCENES, steps: async ({page: one, scene, want}) => {
  const two = await one.context().newPage();
  two.setDefaultTimeout(8000);
  const errors = [];
  two.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  two.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)); });
  const ready = async (page) => { await page.locator('#t').getByText('Сайт 1').first().waitFor({state: 'visible', timeout: 20000}); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600); };
  /** The columns as drawn: their keys in the order they stand, and their widths. */
  const drawn = (page) => page.evaluate((keys) => {
    const cells = [...document.querySelectorAll('#t thead th[data-key]')].filter((cell) => keys.includes(cell.dataset.key));
    return {keys: cells.map((cell) => cell.dataset.key).join(), widths: Object.fromEntries(cells.map((cell) => [cell.dataset.key, Math.round(cell.getBoundingClientRect().width)]))};
  }, KEYS);
  const layer = () => two.evaluate(() => JSON.parse(localStorage.getItem('probe-host')).columns);
  const saves = () => two.evaluate(() => window.saves.join());
  const said = () => two.evaluate(() => [...document.querySelectorAll('.sf-notifications .sf-toast')].filter((node) => node.getClientRects().length && node.textContent.trim()).length);
  const near = (a, b) => Math.abs(a - b) <= 1;
  const take = async (page, selector) => {
    await page.bringToFront();
    const box = await page.locator(selector).boundingBox();
    const at = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(...at);
    await page.mouse.down();
    return at;
  };
  const edge = (key) => `#t thead th[data-key="${key}"] .sf-table-column-resizer`;
  const size = async (page, key, by) => { const [x, y] = await take(page, edge(key)); await page.mouse.move(x + by, y, {steps: 6}); await page.mouse.up(); await page.waitForTimeout(600); };
  await two.goto('http://probe.test/');
  await Promise.all([ready(one), ready(two)]);

  const bare = scene.name === 'bare';
  if (bare) {
    await size(two, 'owner', 20);
    want(await saves() === 'applied', 'the first change of window 2 is not saved', await saves());
    await one.reload();
    await ready(one);
  }
  if (scene.name === 'hidden') {
    await one.bringToFront();
    await one.locator('#t sf-button-icon[icon="settings"] button').filter({visible: true}).first().click();
    await one.locator('.sf-settings-row-main[data-sf-option="owner"]').filter({visible: true}).first().click();
    await one.waitForTimeout(600);
  } else await size(one, 'domain', 90);
  const given = await layer();
  const first = await drawn(two);

  if (['edges', 'hidden', 'bare'].includes(scene.name)) {
    await size(two, 'state', 40);
    const after = await drawn(two);
    want(await saves() === (bare ? 'applied' : 'conflict'), 'the change was sent again by itself', await saves());
    want(await said() === 1, 'the conflict is not said once', await said());
    want(near(after.widths.state, first.widths.state + 40), 'window 2 lost its own width', {first, after});
    if (scene.name !== 'hidden') want(near(after.widths.domain, parseFloat(given.domain.width)), 'the width of window 1 is not on screen', {after, given});
    else want(after.keys === 'title,domain,state', 'the column hidden in window 1 is on screen', after);
    await size(two, 'state', 20);
    want(await saves() === (bare ? 'applied,applied' : 'conflict,applied'), 'the next move is not saved', await saves());
    want(await two.evaluate(() => window.reads) === (bare ? 1 : 0), 'the list is read more than it was', await two.evaluate(() => window.reads));
  } else {
    await two.bringToFront();
    // A change on its way, answered while the next drag goes on.
    await two.evaluate(() => { window.slow = 900; document.getElementById('t').patchColumnSettings('title', {pinned: true}); });
    const [x, y] = await take(two, scene.name === 'drag' ? edge('state') : '#t thead th[data-key="owner"]');
    if (scene.name === 'drag') await two.mouse.move(x + 30, y, {steps: 5});
    else await two.mouse.move(x - 30, y, {steps: 5});
    const under = await drawn(two);
    await two.waitForTimeout(1300);
    want(await saves() === 'conflict', 'no conflict came during the drag', await saves());
    const still = await drawn(two);
    want(JSON.stringify(still) === JSON.stringify(under), 'columns moved under the drag', {under, still});
    if (scene.name === 'drag') await two.mouse.move(x + 40, y, {steps: 3});
    else {
      const onto = await two.locator('#t thead th[data-key="state"]').boundingBox();
      await two.mouse.move(onto.x + onto.width * 0.2, y, {steps: 10});
    }
    await two.mouse.up();
    await two.waitForTimeout(1500);
    const after = await drawn(two);
    want(await saves() === 'conflict,applied', 'the drop is not saved', await saves());
    want(near(after.widths.domain, parseFloat(given.domain.width)), 'the width of window 1 is not on screen after the drop', {after, given});
    if (scene.name === 'drag') want(near(after.widths.state, first.widths.state + 40), 'the dropped width is another', {first, after});
    else want(after.keys === 'title,domain,owner,state', 'the dropped order is another', after);
  }
  const kept = await layer();
  if (scene.name === 'hidden') want(kept.owner?.visible === false, 'the host does not hold the hidden column any more', kept);
  else want(kept.domain?.width === given.domain.width, 'the host does not hold the width of window 1 any more', {kept, given});
  await Promise.all([one.reload(), two.reload()]);
  await Promise.all([ready(one), ready(two)]);
  want(JSON.stringify(await drawn(one)) === JSON.stringify(await drawn(two)), 'the two windows show different columns after a reload', [await drawn(one), await drawn(two)]);
  want(errors.length === 0, 'the console of window 2 is not clean', errors);
}});

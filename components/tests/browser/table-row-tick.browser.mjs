#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A marked row draws the tick. The row's box is written as class markup, and
// without an icon in it a marked row was a filled square and nothing more
// (sf-view-table 1.45.34; ui-view fbcb5473). At 1440 (rows) and 390 (the list),
// light and dark: a row marked by a press has the glyph, drawn, in the middle of
// its box, and no other row has; no row moves; at 1440 it is of the size, the
// colour and on the ground of the box in the head, once the page is marked from
// there; taken off, it goes. After ui-view 101c46e5. NOT RUN YET.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<main><sf-view id="v" aria-label="Заявки"><sf-view-table id="t" slot="content" aria-label="Заявки"></sf-view-table></sf-view></main>
<script>
(function(){
  var ROWS=[0,1,2,3,4,5].map(function(at){return {id:'r'+at,revision:'1',title:'Заявка '+at,state:'Новая',actions:['view']}});
  customElements.whenDefined('sf-view').then(function(){
    var view=document.getElementById('v');view.bulkActions=[{id:'archive',label:'В архив'}];
    view.setHostPort({version:'1.18.0',capabilities:['row-actions','bulk-under-filter'],raise:function(intent,p){
      return Promise.resolve(intent==='query.change'?{answer:'applied',sequence:p.sequence,data:{total:6,records:ROWS,columns:[{key:'title',label:'Заявка',role:'title'},{key:'state',label:'Состояние'}]}}:{answer:'applied'})}})});
})();
</script>`;
const SCENES = [1440, 390].flatMap((width) => [{width, theme: 'light', loads: 3}, {width, theme: 'dark', loads: 1}]);
const HEAD = '#t thead th[data-key="select"]';

await probe({ok: 'TABLE_ROW_TICK_OK', body: BODY, scenes: SCENES, steps: async ({page, phone, want, press}) => {
  const rows = page.locator('#t :is(tbody tr, li)[data-row-id]').filter({visible: true});
  const look = () => page.evaluate((head) => {
    const read = (cell) => {
      const square = cell?.querySelector('.sf-checkbox-box');
      const icon = square?.querySelector('.sf-icon');
      if (!icon) return {checked: square?.querySelector('input')?.checked ?? null, name: null};
      const [outer, inner, style] = [square.getBoundingClientRect(), icon.getBoundingClientRect(), getComputedStyle(icon)];
      return {checked: square.querySelector('input').checked, name: icon.textContent.trim(), seen: icon.checkVisibility({visibilityProperty: true, opacityProperty: true}) && inner.width > 0 && inner.height > 0,
        off: Math.max(Math.abs(inner.x + inner.width / 2 - outer.x - outer.width / 2), Math.abs(inner.y + inner.height / 2 - outer.y - outer.height / 2)),
        same: [style.fontSize, style.color, Math.round(inner.width), Math.round(inner.height), getComputedStyle(square).backgroundColor, Math.round(outer.width), Math.round(outer.height)].join()};
    };
    const all = [...document.querySelectorAll('#t :is(tbody tr, li)[data-row-id]')].filter((row) => row.checkVisibility());
    return {head: read(document.querySelector(head)), rows: all.map((row) => read(row.querySelector(':is(td[data-key="select"], .sf-table-list-select)'))),
      places: all.map((row) => { const at = row.getBoundingClientRect(); return [at.y, at.height].map(Math.round).join('+'); }).join()};
  }, HEAD);
  const ticked = (one) => one?.checked === true && one.name === 'check' && one.seen && one.off <= 1;
  const settle = () => page.waitForTimeout(700);
  await rows.first().waitFor({timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle();
  const before = await look();
  want(before.rows.length === 6 && before.rows.every((one) => one.checked === false && !one.name), 'a glyph in a row not marked', before.rows);
  const box = rows.first().locator(':is(td[data-key="select"], .sf-table-list-select) label');
  await press(box);
  await settle();
  const marked = await look();
  want(ticked(marked.rows[0]), 'the marked row has no tick', marked.rows[0]);
  want(marked.rows.slice(1).every((one) => !one.name), 'a row not marked has one', marked.rows);
  // The bar of the marks may come above the list: the rows go together or stay.
  want(new Set(marked.places.split(',').map((one, at) => parseInt(one, 10) - parseInt(before.places.split(',')[at], 10))).size === 1, 'a row moved against the others', [before.places, marked.places]);
  if (!phone) {
    await press(page.locator(`${HEAD} label`));
    await settle();
    const all = await look();
    want(ticked(all.head) && all.rows.every(ticked), 'the page marked from the head: a tick is missing', all);
    want(all.rows.every((one) => one.same === all.head.same), 'the tick of a row is not as the head\'s', all);
    await press(page.locator(`${HEAD} label`));
  } else await press(box);
  await settle();
  const none = await look();
  want(none.rows.every((one) => one.checked === false && !one.name), 'taken off, a glyph stays', none.rows);
}});

#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// «Фильтр» of a list on a phone (Larena, 2026-12-28), as in the View set, by real
// presses:
// - at 390 it is a bottom sheet: named «Фильтр», at the screen's lower edge and
//   as wide as it, its close and its two buttons in sight and on top;
// - the close, Escape and «Применить» each take it away; it opens again, and
//   the page can be pressed after it;
// - a template's «⋯» opens its menu over the sheet, and the sheet stays;
// - at 768 and 1440 it is the window at its button, not a sheet.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<main><sf-view id="v" aria-label="Страницы сайта">
  <sf-view-table id="t" slot="content" aria-label="Страницы сайта"></sf-view-table>
</sf-view></main>
<script>
(function(){
  var COLS=[{key:'title',label:'Страница',role:'title'},{key:'path',label:'Адрес'}];
  var VIEWS=['mine','late'].map(function(key,i){return {key:key,label:['Мои','Просроченные'][i],level:'personal',revision:'1',query:{},settings:{}}});
  var ROWS=[1,2,3].map(function(i){return {id:'p'+i,revision:'1',actions:['view'],title:'Страница '+i,path:'/p'+i}});
  var port={version:'1.18.0',capabilities:['row-actions','saved-views'],describe:function(){return {fields:COLS}},
    raise:function(intent,p){return Promise.resolve(intent==='query.change'?{answer:'applied',sequence:p.sequence,data:{columns:COLS,records:ROWS,saved_views:VIEWS,total:3,echo:{sort:[],per_page:20}}}:{answer:'applied'})}};
  Promise.all(['sf-view','sf-view-table'].map(function(name){return customElements.whenDefined(name)})).then(function(){
    document.getElementById('t').setFilterFields([{key:'path',label:'Адрес',filter:{control:'text'}},{key:'title',label:'Страница',filter:{control:'text'}}]);
    document.getElementById('v').setHostPort(port)});
})();
</script>`;

await probe({ok: 'TABLE_FILTER_SHEET_OK', body: BODY, steps: async ({page, phone, want, press}) => {
  await page.locator('#t').getByText('Страница 3').first().waitFor({state: 'visible', timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  const filter = page.locator('#t .sf-table-toolbar').getByRole('button', {name: /Фильтр/u});
  const apply = page.getByRole('button', {name: /^Применить/u});
  if (!phone) {
    await press(filter);
    await page.locator('.sf-table-context-menu').first().waitFor({state: 'visible'});
    want(await page.locator('[data-sf-drawer-panel]:visible').count() === 0, 'a table opens a sheet');
    return;
  }
  const dialog = page.getByRole('dialog', {name: 'Фильтр'});
  const open = async (what) => {
    await press(filter);
    await dialog.waitFor({state: 'visible'}).catch(() => want(false, `${what}: no sheet named «Фильтр»`));
    await page.waitForTimeout(600);
  };
  const gone = async (what) => {
    await dialog.waitFor({state: 'hidden'}).catch(() => want(false, `${what}: the sheet stays`));
    await page.waitForTimeout(400);
  };
  await open('at first');
  // The views' tab: the menu of one lies over the sheet.
  const more = dialog.getByRole('button', {name: /: Просроченные$/u}).last();
  await press(dialog.getByRole('tab').first());
  await press(more);
  const rename = page.getByRole('menuitem', {name: 'Переименовать'});
  await rename.waitFor({state: 'visible'}).catch(() => want(false, 'no menu at «⋯» of a view'));
  want(await rename.evaluate((one) => { const at = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)); }).catch(() => false), 'the menu of a view lies under the sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  want(await dialog.isVisible(), 'the menu took the sheet away with it');
  await press(dialog.getByRole('tab').nth(1));
  const look = await page.evaluate(() => {
    const panel = [...document.querySelectorAll('[data-sf-drawer-panel]')].find((one) => one.getBoundingClientRect().height);
    const box = panel.getBoundingClientRect();
    const buttons = [...panel.querySelectorAll('button')].filter((one) => one.getBoundingClientRect().height);
    const onTop = (one) => { const at = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)); };
    return {left: box.left, right: innerWidth - box.right, bottom: innerHeight - box.bottom, top: box.top, wide: document.documentElement.scrollWidth - innerWidth,
      close: buttons.filter((one) => /Закрыть/u.test(one.ariaLabel ?? '')).map(onTop), foot: [...panel.querySelectorAll('[data-sf-drawer-foot] button')].map(onTop), words: [...panel.querySelectorAll('[data-sf-drawer-foot] button')].map((one) => one.textContent.trim()), fields: panel.querySelectorAll('.sf-table-filter-sheet .sf-settings-context-menu-item, .sf-table-filter-sheet sf-checkbox').length};
  });
  want(Math.abs(look.left) <= 1 && Math.abs(look.right) <= 1 && Math.abs(look.bottom) <= 1 && look.top > 0, 'the sheet does not stand at the lower edge', look);
  want(look.close.length === 1 && look.close[0], 'the close is not there, or lies under something', look);
  want(look.foot.length === 2 && look.foot.every(Boolean) && /^Применить/u.test(look.words[0]), 'the two buttons are not at the foot in sight, «Применить» first', look);
  want(look.fields > 0 && look.wide <= 0, 'no fields, or the page scrolls sideways', look);
  await press(dialog.getByRole('button', {name: 'Закрыть'}));
  await gone('the close');
  await open('after the close');
  await page.keyboard.press('Escape');
  await gone('Escape');
  await open('after Escape');
  await press(apply);
  await gone('«Применить»');
  // The page is free again: no layer or lock is left over it.
  const free = await page.evaluate(() => { const row = [...document.querySelectorAll('#t .sf-table-list-item')][0]; const at = row.getBoundingClientRect(); return row.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)); });
  want(free, 'something lies over the list after the sheet');
}});

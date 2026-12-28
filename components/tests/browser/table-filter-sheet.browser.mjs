#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// «Фильтр» of a list on a phone (Larena, 2026-12-28), as in the View set, by real
// presses:
// - at 390 it is a bottom sheet: named «Фильтр», at the screen's lower edge and
//   as wide as it, its close and its two buttons in sight and on top;
// - the close, Escape, a press outside and «Применить» each take it away and give
//   the focus back to the filter's button; it opens again, and the page can be
//   pressed after it;
// - «Сбросить» drops what was marked, asks the host once and leaves it open; a host
//   that keeps no columns of a person is not asked and no error is shown;
// - a template's «⋯» opens its menu over the sheet, and the sheet stays; its
//   «Переименовать», «Удалить» and «Восстановить» do so, and the host is told of
//   the deletion only by «Применить»;
// - at 768 and 1440 it is the window at its button, not a sheet.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<main><sf-view id="v" aria-label="Страницы сайта">
  <sf-view-table id="t" slot="content" aria-label="Страницы сайта"></sf-view-table>
</sf-view></main>
<script>
(function(){
  window.raised=[];
  var COLS=[{key:'title',label:'Страница',role:'title'},{key:'path',label:'Адрес'}];
  var VIEWS=['mine','late'].map(function(key,i){return {key:key,label:['Мои','Просроченные'][i],level:'personal',revision:'1',query:{},settings:{}}});
  var ROWS=[1,2,3].map(function(i){return {id:'p'+i,revision:'1',actions:['view'],title:'Страница '+i,path:'/p'+i}});
  var port={version:'1.18.0',capabilities:['row-actions','personal-column-settings','saved-views'],describe:function(){return {fields:COLS}},
    raise:function(intent,p){window.raised.push(Object.assign({intent:intent},JSON.parse(JSON.stringify(p))));
      if(intent==='view.save')VIEWS=VIEWS.map(function(one){return one.key===p.key?Object.assign({},one,{label:p.label,revision:'2'}):one});
      if(intent==='view.delete')VIEWS=VIEWS.filter(function(one){return one.key!==p.key});
      return Promise.resolve(intent==='query.change'?{answer:'applied',sequence:p.sequence,data:{columns:COLS,records:ROWS,saved_views:VIEWS,total:3,column_settings:{layers:{personal:{revision:'p1',columns:{}}},target:{kind:'personal',revision:'p1'}},echo:{sort:[],per_page:20}}}:{answer:'applied'})}};
  window.port=port;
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
  // Every way of closing gives the focus back to the button that opened it.
  const gone = async (what) => {
    await dialog.waitFor({state: 'hidden'}).catch(() => want(false, `${what}: the sheet stays`));
    await page.waitForTimeout(400);
    const active = await filter.first().evaluate((one) => { const at = one.getRootNode().activeElement; return at === one ? null : at?.outerHTML.slice(0, 200) ?? 'none'; });
    want(active === null, `${what}: the focus is not back on the filter's button`, active);
  };
  const raised = (intent) => page.evaluate((name) => window.raised.filter((one) => one.intent === name), intent);
  await open('at first');
  // The views' tab: the menu of one lies over the sheet.
  const row = dialog.locator('[data-filter-template-key="late"]');
  const more = row.getByRole('button', {name: /^Действия с шаблоном/u});
  const menu = page.getByRole('menuitem');
  const views = () => press(dialog.getByRole('tab').first());
  const item = async (name) => {
    await press(more);
    const one = menu.filter({hasText: name}).first();
    await one.waitFor({state: 'visible'}).catch(() => want(false, `no «${name}» at «⋯» of a view`));
    return one;
  };
  const pick = async (name) => {
    await press(await item(name));
    await menu.first().waitFor({state: 'hidden'}).catch(() => want(false, `the menu stays after «${name}»`));
    await page.waitForTimeout(300);
    want(await dialog.isVisible(), `«${name}» took the sheet away`);
  };
  const faded = () => row.evaluate((one) => Number(getComputedStyle(one).opacity) < 1);
  await views();
  const rename = await item('Переименовать');
  want(await rename.evaluate((one) => { const at = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2)); }).catch(() => false), 'the menu of a view lies under the sheet');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  want(await dialog.isVisible(), 'the menu took the sheet away with it');
  // Renamed: the new name is in the row, and the host has it once.
  await pick('Переименовать');
  // Both buttons are found by their names; the first leaves the view as it was.
  await press(row.getByRole('button', {name: 'Отмена: Просроченные'}));
  await row.getByText('Просроченные').first().waitFor({state: 'visible'}).catch(() => want(false, '«Отмена» did not end the renaming'));
  want((await raised('view.save')).length === 0, '«Отмена» saved the view');
  await pick('Переименовать');
  await row.locator('sf-input input').fill('Сроки вышли');
  await press(row.getByRole('button', {name: 'Сохранить: Просроченные'}));
  await row.getByText('Сроки вышли').first().waitFor({state: 'visible'}).catch(() => want(false, 'the new name is not in the row'));
  await page.waitForTimeout(400);
  const saves = await raised('view.save');
  want(saves.length === 1 && saves[0].key === 'late' && saves[0].label === 'Сроки вышли', 'the new name did not go to the host once', saves);
  // Deleted and restored before «Применить»: nothing is deleted.
  await pick('Удалить');
  want(await faded(), 'a deleted view is not marked in its row');
  await pick('Восстановить');
  want(!await faded(), 'a restored view is still marked as deleted');
  await press(apply);
  await gone('«Применить» after a view restored');
  want((await raised('view.delete')).length === 0, 'a restored view was deleted', await raised('view.delete'));
  // Deleted and applied: the host is told once, and the row is gone.
  await open('after a view restored');
  await views();
  want(await row.count() === 1, 'the restored view is not in the list');
  await pick('Удалить');
  want((await raised('view.delete')).length === 0, 'a view was deleted before «Применить»');
  await press(apply);
  await gone('«Применить» after a view deleted');
  const deleted = await raised('view.delete');
  want(deleted.length === 1 && deleted[0].key === 'late', 'the host was not told of the deleted view once', deleted);
  await open('after a view deleted');
  await views();
  want(await row.count() === 0 && await dialog.locator('[data-filter-template-key="mine"]').count() === 1, 'the deleted view is still in the list, or the other one is gone');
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
  // «Сбросить» drops what was marked and asks the host once; the sheet stays.
  const box = dialog.locator('sf-checkbox input').first();
  const count = async () => /\(1\)/u.test(await apply.first().innerText());
  const before = await box.isChecked();
  await press(dialog.locator('sf-checkbox label'));
  await page.waitForTimeout(300);
  want(await box.isChecked() !== before && await count(), 'a field marked is not counted at «Применить»', await apply.first().innerText());
  await press(dialog.getByRole('button', {name: 'Сбросить', exact: true}));
  await page.waitForTimeout(400);
  want(await dialog.isVisible(), '«Сбросить» took the sheet away');
  want(await box.isChecked() === before && !await count(), '«Сбросить» left the mark or the count', await apply.first().innerText());
  const resets = await raised('settings.save_personal');
  want(resets.length === 1 && Object.keys(resets[0].columnSettings ?? {}).length === 0, '«Сбросить» did not ask the host once for the defaults', resets);
  // A host that keeps no columns of a person is not asked, and nothing is said.
  await page.evaluate(() => { window.said = []; document.addEventListener('sf-notification', (event) => window.said.push(event.detail)); window.port.capabilities = window.port.capabilities.filter((one) => one !== 'personal-column-settings'); });
  await press(dialog.getByRole('button', {name: 'Сбросить', exact: true}));
  await page.waitForTimeout(400);
  const quiet = await page.evaluate(() => window.said);
  want((await raised('settings.save_personal')).length === 1 && quiet.length === 0, '«Сбросить» asks a host that keeps no columns, or says an error', quiet);
  // A press outside, over the sheet's upper edge.
  await page.touchscreen.tap(195, look.top / 2);
  await gone('a press outside');
  await open('after a press outside');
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

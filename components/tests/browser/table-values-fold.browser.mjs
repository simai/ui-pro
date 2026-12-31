#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// Badges in a cell fold into «+N» only where the next one does not fit whole,
// at 1440 and 390, as a table at both. Each cell is asked against the widths
// its values have unfolded:
// - the last column, wide at 1440: its three badges all stand; with a long third
//   one that is wider than the room left, that one alone is folded and named;
// - the middle column, whose three badges take less than the widest a column
//   grows by itself (320 px, 304 inside): it is as wide as they are, all stand;
// - no room to spare (390, and a window of 900): Pro does not fit its columns to
//   the room, it scrolls. The middle column stays as wide and whole, and the last
//   one is at that widest, its badges folded: until 1.45.21 it held what the
//   narrow column had given up, and showed them all;
// - a column 9rem wide by the host: folded, the rest named by «+N»;
// - that column widened by hand (by its edge at 1440) shows them all, and
//   narrowed again folds;
// - in another window the middle column is as wide as its values are there, which is not the
//   same number of pixels: from 1440 to 900 the steps of the Framework's spaces get smaller,
//   and the same three badges take 264 for 320. The probe asked for equal pixels and was red
//   over a right table (2026-12-29). It asks that all of them stand, in a column between the
//   floor of 160 and the widest of 320;
// - a window made narrow and wide again: every column is as wide as it was and
//   shows as many badges; drawn again while narrow, no column creeps;
// - a first badge wider than its column ends in an ellipsis inside the cell,
//   with «+2» after it (Larena, 2026-12-28).
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<main><sf-view id="v" aria-label="Страницы сайта" preferences-key="values-fold">
  <sf-view-table id="t" slot="content" layout="table" aria-label="Страницы сайта"></sf-view-table>
</sf-view></main>
<script>
(function(){
  var OPTIONS=[{value:'published',label:'Опубликовано',color:'success'},{value:'draft',label:'Черновик',color:'neutral'},{value:'closed',label:'Закрыто',color:'warning'}];
  var badges=function(key,label,more){return Object.assign({key:key,label:label,property_type:'choices',template:'badges',options:OPTIONS},more||{})};
  var COLS=[{key:'title',label:'Страница',role:'title'},badges('kinds','Языки'),badges('small','Узкая',{width:'9rem'}),badges('publication','Публикация')];
  var three=function(third){return [{value:'published',text:'ru · Опубликовано'},{value:'draft',text:'en · Черновик'},{value:'closed',text:third}]};
  var ROWS=[1,2,3].map(function(i){return {id:'p'+i,revision:'1',actions:['view'],title:'Страница '+i,kinds:three('Закрыто'),small:i===2?[{value:'closed',text:'Закрыто пространством «Карьера и вакансии компании»'}].concat(three('Закрыто').slice(1)):three('Закрыто'),
    publication:three(i===3?'Только участники · закрыто пространством «Отдел сопровождения и внедрения порталов» до конца следующего квартала':'Закрыто')}});
  ROWS.forEach(function(row){row.kinds=[{value:'published',text:'Открыто'},{value:'draft',text:'Черновик'},{value:'closed',text:'Закрыто'}]});
  var port={version:'1.18.0',capabilities:['row-actions'],describe:function(){return {fields:COLS}},
    raise:function(intent,p){return Promise.resolve(intent==='query.change'?{answer:'applied',sequence:p.sequence,data:{columns:COLS,records:ROWS,total:3,echo:{sort:[],per_page:20}}}:{answer:'applied'})}};
  customElements.whenDefined('sf-view').then(function(){document.getElementById('v').setHostPort(port)});
})();
</script>`;

await probe({ok: 'TABLE_VALUES_FOLD_OK', body: BODY, scenes: [{width: 1440, theme: 'light', loads: 3}, {width: 1440, theme: 'dark', loads: 1}, {width: 390, theme: 'light', loads: 3}], steps: async ({page, scene, phone, want}) => {
  await page.locator('#t').getByText('Страница 3').first().waitFor({state: 'visible', timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  // Each cell: how many values it shows, and how many it has room for.
  const look = () => page.evaluate(() => {
    const cells = [...document.querySelectorAll('#t tbody .sf-table-cell-values')].map((box) => {
      const more = box.querySelector('.sf-table-cell-more');
      const items = [...box.children].filter((one) => one !== more);
      const drawn = (one) => (getComputedStyle(one).display === 'contents' ? one.firstElementChild : one);
      const shown = items.filter((one) => !drawn(one).classList.contains('sf-table-cell-folded')).length;
      // The widths unfolded, read from a copy of the line out of the flow.
      const copy = box.cloneNode(true);
      copy.style.cssText = 'position:absolute;visibility:hidden;inline-size:max-content';
      copy.querySelectorAll('.sf-table-cell-folded').forEach((one) => one.classList.remove('sf-table-cell-folded'));
      box.after(copy);
      const last = copy.querySelector('.sf-table-cell-more');
      const wide = (count) => {
        [...copy.children].filter((one) => one !== last).forEach((one, at) => { one.style.display = at < count ? '' : 'none'; });
        last.hidden = count === items.length;
        last.textContent = `+${items.length - count}`;
        return copy.getBoundingClientRect().width;
      };
      const widths = items.map((_, at) => Math.round(wide(at + 1)));
      let room = items.length;
      while (room > 1 && wide(room) > box.clientWidth + 1) room -= 1;
      copy.remove();
      return {row: box.closest('tr').dataset.rowId, key: box.closest('td').dataset.key, shown, room, of: items.length, widths, client: box.clientWidth,
        more: more.hidden ? null : more.textContent, title: more.title, rest: items.slice(shown).map((one) => one.textContent.trim()).join(', ')};
    });
    return {cells, columns: Object.fromEntries([...document.querySelectorAll('#t thead th[data-key]')].map((one) => [one.dataset.key, Math.round(one.getBoundingClientRect().width)]))};
  });
  const one = (now, key, row = 'p1') => now.cells.find((cell) => cell.key === key && cell.row === row);
  const honest = (now, what) => {
    want(now.cells.length === 9, `${what}: not nine cells of values`, now.cells.length);
    for (const cell of now.cells) {
      want(cell.shown === cell.room, `${what}: ${cell.key} shows another number of badges than it has room for`, cell);
      want(cell.more === (cell.shown === cell.of ? null : `+${cell.of - cell.shown}`) && cell.title === cell.rest, `${what}: ${cell.key}: «+N» does not name the rest`, cell);
    }
  };
  const settle = () => page.waitForTimeout(700);
  const set = async (width) => { await page.evaluate((value) => document.getElementById('t').patchColumnSettingsBatch({small: {width: value}}), width); await settle(); };

  const first = await look();
  honest(first, 'at first');
  // No room to spare: every column at its own width, the last at the widest it grows to.
  const tight = (now, what) => {
    want(Math.abs(now.columns.publication - 320) <= 1 && one(now, 'publication').shown < 3, `${what}: the last column is not at the widest it grows to, folding the rest`, {columns: now.columns, cell: one(now, 'publication')});
  };
  if (phone) tight(first, 'at first');
  else want(one(first, 'publication').shown === 3, 'the last column folds badges that fit', one(first, 'publication'));
  want(one(first, 'publication', 'p3').shown < 3, 'the long badge is not folded: the scene does not try it', one(first, 'publication', 'p3'));
  want(one(first, 'kinds').shown === 3, 'a column at its content folds', one(first, 'kinds'));
  want(Math.abs(first.columns.small - 144) <= 1 && one(first, 'small').shown < 3, 'the narrow column is not at its 9rem, folding', {columns: first.columns, cell: one(first, 'small')});

  // A window made narrow and wide again (a phone turned on its side).
  const [narrow, height] = phone ? [844, 390] : [900, 900];
  await page.setViewportSize({width: narrow, height});
  await settle();
  const small = await look();
  honest(small, 'the other window');
  const whole = (now, what) => want(one(now, 'kinds').shown === 3 && now.columns.kinds >= 160 && now.columns.kinds <= 320, `${what}: the middle column does not show all its values, or is not between 160 and 320`, {columns: now.columns, cell: one(now, 'kinds')});
  whole(first, 'at first');
  whole(small, 'the other window');
  want(Math.abs(small.columns.small - 144) <= 1, 'the other window: the narrow column is not at its 9rem', small.columns);
  if (!phone) tight(small, 'the narrow window');
  for (let turn = 0; turn < 2; turn += 1) { await page.evaluate(() => document.getElementById('t').requestComponentUpdate('probe')); await settle(); }
  const still = await look();
  want(JSON.stringify(still.columns) === JSON.stringify(small.columns), 'drawn again, the columns have other widths', {before: small.columns, after: still.columns});
  await page.setViewportSize({width: scene.width, height: phone ? 844 : 900});
  await settle();
  const back = await look();
  honest(back, 'the window as it was');
  want(JSON.stringify(back.columns) === JSON.stringify(first.columns), 'the window as it was, the columns have other widths', {before: first.columns, after: back.columns});
  want(back.cells.every((cell, at) => cell.shown === first.cells[at].shown), 'the window as it was, another number of badges', {before: first.cells.map((cell) => cell.shown), after: back.cells.map((cell) => cell.shown)});

  // The narrow column widened by hand, and narrowed again.
  if (phone) await set('480px');
  else {
    const edge = await page.locator('#t thead th[data-key="small"] .sf-table-column-resizer').boundingBox();
    const [x, y] = [edge.x + edge.width / 2, edge.y + edge.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 320, y, {steps: 8});
    await page.mouse.up();
    await settle();
  }
  const wide = await look();
  honest(wide, 'the column widened');
  want(one(wide, 'small').shown === 3, 'the column widened by hand still folds', one(wide, 'small'));
  await set('150px');
  const again = await look();
  honest(again, 'the column narrowed');
  want(one(again, 'small').shown < 3, 'the column narrowed by hand does not fold', one(again, 'small'));

  // The second row's first badge is wider than that column.
  const cut = await page.evaluate(() => {
    const box = document.querySelector('#t tbody tr[data-row-id="p2"] td[data-key="small"] .sf-table-cell-values');
    const text = box.querySelector('.sf-badge-text');
    const more = box.querySelector('.sf-table-cell-more').getBoundingClientRect();
    const [line, badge] = [box.getBoundingClientRect(), text.closest('.sf-badge').getBoundingClientRect()];
    return {marked: box.hasAttribute('data-sf-first-cut'), ellipsis: getComputedStyle(text).textOverflow, short: text.scrollWidth > text.clientWidth,
      before: badge.left - line.left, after: more.left - badge.right, end: line.right - more.right};
  });
  want(cut.marked && cut.short && cut.ellipsis === 'ellipsis' && cut.before > -1 && cut.after > -1 && cut.end > -1, 'the first badge wider than its cell does not end in an ellipsis inside it', cut);
}});

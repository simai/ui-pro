#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// The least width of the table is its columns at the widths they are drawn at
// (sf-view-table 1.45.21). A column of several values, wide by its content, is
// kept at 120px by the person, or declared 9rem by the host, in rooms of 1408,
// 1068 and 788 and in one just wide enough for the columns:
// - the least width gives back exactly what the column gave up;
// - the table scrolls by what its columns lack of room, and not at all where
//   they fit; the column stands at its width wherever another takes the room;
// - its values fold into «+N», and the width taken back brings all as it was.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = '<div id="room"><sf-view-table id="t" layout="table" toolbar="false" aria-label="Решения"></sf-view-table></div>';
const scenes = [];
for (const [by, width] of [['person', 120], ['host', 144]]) for (const room of [1408, 1068, 788, 'own']) {
  scenes.push({name: `${by}, room ${room}`, width: 1500, theme: 'light', loads: 3, by, given: width, room});
}

await probe({ok: 'TABLE_LEAST_WIDTH_OK', body: BODY, scenes, steps: async ({page, scene, want}) => {
  const settle = () => page.waitForTimeout(700);
  const room = async (width) => { await page.evaluate((to) => { document.getElementById('room').style.inlineSize = `${to}px`; }, width); await settle(); };
  const columns = (declared) => page.evaluate((width) => {
    const options = [['a', 'Портал'], ['b', 'Интеграции'], ['c', 'Платежи'], ['d', 'Отчёты']].map(([value, label]) => ({value, label}));
    document.getElementById('t').setColumns([{key: 'title', label: 'Название'}, {key: 'code', label: 'Код решения'},
      {key: 'tags', label: 'Теги', propertyType: 'choices', options, ...(width ? {width} : {})},
      {key: 'section', label: 'Раздел'}, {key: 'status', label: 'Статус'}, {key: 'updated', label: 'Обновлено'}]);
  }, declared);
  const look = () => page.evaluate(() => {
    const table = document.querySelector('#t table');
    const box = table.parentElement;
    const more = table.querySelector('tbody td[data-key="tags"] .sf-table-cell-more');
    return {least: Number.parseFloat(table.style.getPropertyValue('--sf-table--content-inline-size')), box: box.clientWidth, scroll: box.scrollWidth - box.clientWidth,
      column: Number.parseFloat(table.querySelector('col[data-key="tags"]').style.width), more: more && !more.hidden ? more.textContent : '',
      at: Object.fromEntries([...table.querySelectorAll('thead th[data-key]')].map((one) => [one.dataset.key, Math.round(one.getBoundingClientRect().width)]))};
  });
  await page.waitForFunction(() => Boolean(customElements.get('sf-view-table')), null, {timeout: 20000});
  await room(scene.room === 'own' ? 788 : scene.room);
  await columns(null);
  await page.evaluate(() => document.getElementById('t').setRows([1, 2, 3].map((id) => ({id: String(id), title: `Решение ${id}`, code: `simai.solution.${id}`,
    tags: ['a', 'b', 'c', 'd'], section: 'Корпоративный портал', status: 'В работе', updated: '2026-12-25'}))));
  await page.locator('#t tbody tr').nth(2).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await settle();
  const before = await look();
  want(before.column > scene.given + 40, 'the column is no wider by its content: the scene does not try it', before);

  if (scene.by === 'person') await page.evaluate((width) => document.getElementById('t').patchColumnSettingsBatch({tags: {width: `${width}px`}}), scene.given);
  else await columns('9rem');
  await settle();
  let now = await look();
  const least = before.least - before.column + scene.given;
  want(Math.abs(now.least - least) <= 1, 'the least width does not give back what the column gave up', {want: least, before, now});
  if (scene.room === 'own') { await room(least + 2); now = await look(); want(now.box >= least && now.box <= least + 4, 'the room is not the columns’ own: the scene does not try it', now); }
  want(Math.abs(now.scroll - Math.max(0, Math.ceil(least) - now.box)) <= 1, 'the table scrolls by another width than its columns lack', {want: Math.max(0, least - now.box), now});
  want(Math.abs(now.at.tags - scene.given) <= 1, 'the column does not stand at its width', now);
  want(/^\+\d+$/u.test(now.more), 'the values of the narrow column do not fold', now);

  if (scene.by === 'person') await page.evaluate(() => document.getElementById('t').patchColumnSettingsBatch({tags: {width: null}}));
  else await columns(null);
  if (scene.room === 'own') await room(788);
  await settle();
  const after = await look();
  want(JSON.stringify(after) === JSON.stringify(before), 'the width taken back, the table is not as it was', {before, after});
}});

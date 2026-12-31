#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// A list opens at the widths it keeps, frame by frame (sf-view-table 1.45.29).
// A column of 120px, declared or kept by the person, holds a word of some 300:
// before the first measurement it is drawn as wide as the word. Read from that
// drawing, the system columns were counted too narrow and the last column opened
// squeezed, until the next drawing moved it (5a384cde, desk return B1). That fault is
// NOT seen here: over the pair GB41 and over ed3ba142, in rooms of 358 to 1000, 5a384cde
// is as green as the repaired table. The seven unit tests that are red on it hold the repair
// (table-least-width.contract.test.mjs); this probe is red on the released ad8878d7, whose
// columns move several times. From the first frame that shows the rows:
// - every column stands where it stands at the end, drawn again too;
// - the column stands at its 120px, and the least width is the columns' sum.
// Known, and said on a line of its own: the free column «title» moves once, 244 to 260 at
// 1440 or 216 to 224 at 390, when the sheet utility/table comes after the rows are drawn
// (its cell paddings are not there for the first reading); in the room of 1000 the last
// column gives the same 16 back, 386 to 370. To be taken off when the table
// has that sheet before its first drawing. Any other movement is red.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<div id="room"><sf-view-table id="t" layout="table" toolbar="false" selectable aria-label="Решения"></sf-view-table></div>
<script>
window.frames_ = [];
document.addEventListener('load', function (event) { if (event.target.localName === 'link' && event.target.href.indexOf('/utility/table/') > 0) window.sheet_ = performance.now(); }, true);
(function look() {
  var table = document.querySelector('#t table');
  var cell = table && table.querySelector('tbody td[data-key="title"]');
  if (cell && cell.getBoundingClientRect().height && getComputedStyle(cell).visibility === 'visible') {
    var at = {};
    table.querySelectorAll('thead th[data-key]').forEach(function (one) { at[one.dataset.key] = Math.round(one.getBoundingClientRect().width); });
    var now = JSON.stringify(at);
    var last = window.frames_[window.frames_.length - 1];
    if (last && last.at === now) last.frames += 1; else window.frames_.push({at: now, frames: 1, ms: performance.now()});
  }
  requestAnimationFrame(look);
})();
</script>`;
const scenes = [];
for (const by of ['host', 'person']) for (const [width, room] of [[1440, 400], [1440, 520], [1440, 1000], [390, 358]]) {
  scenes.push({name: `${by}, room ${room}`, width, theme: 'light', loads: 3, by, room});
}

await probe({ok: 'TABLE_FIRST_WIDTH_OK', body: BODY, scenes, steps: async ({page, scene, want}) => {
  await page.waitForFunction(() => Boolean(customElements.get('sf-view-table')), null, {timeout: 20000});
  await page.evaluate(({by, room}) => {
    document.getElementById('room').style.inlineSize = `${room}px`;
    const table = document.getElementById('t');
    table.setColumns([{key: 'title', label: 'Название'}, {key: 'tags', label: 'Адрес', ...(by === 'host' ? {width: 120} : {})}, {key: 'code', label: 'Код'}]);
    if (by === 'person') table.patchColumnSettingsBatch({tags: {width: '120px'}});
    table.setRows([1, 2, 3].map((id) => ({id: String(id), title: `Решение для отдела продаж ${id}`, tags: 'адрес_одним_словом_которое_не_перенести', code: `S-${id}`})));
  }, scene);
  await page.locator('#t tbody td[data-key="title"]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const read = () => page.evaluate(() => ({sheet: window.sheet_ ?? null, frames: window.frames_.map((one) => ({...one})), least: Math.round(Number.parseFloat(document.querySelector('#t table').style.getPropertyValue('--sf-table--content-inline-size'))),
    box: document.querySelector('#t table').parentElement.clientWidth}));
  for (let turn = 0; turn < 2; turn += 1) { await page.evaluate(() => document.getElementById('t').requestComponentUpdate('probe')); await page.waitForTimeout(400); }
  const now = await read();
  const at = JSON.parse(now.frames.at(-1).at);
  const sum = Object.values(at).reduce((all, one) => all + one, 0);
  want(Object.keys(at).length > 3, 'no system column: the scene does not try it', now);
  const [was, is] = now.frames.map((one) => JSON.parse(one.at));
  const moved = is ? Object.keys(is).filter((key) => is[key] !== was[key]).join() : '';
  const gives = scene.room === 1000 ? moved === 'title,code' && was.code === 386 && is.code === 370 : moved === 'title';
  const known = now.frames.length === 2 && gives && `${was.title}-${is.title}` === (scene.width === 390 ? '216-224' : '244-260')
    && now.sheet !== null && now.frames[1].ms >= now.sheet && now.frames[1].ms - now.sheet < 250;
  if (known) console.log(`KNOWN the free column moves once with the sheet utility/table: ${scene.name} ${was.title} to ${is.title}`);
  want(known || now.frames.length === 1, 'the columns move after they are first seen', now);
  want(Math.abs(at.tags - 120) <= 1, 'the column does not stand at its 120px', now);
  want(sum > now.box + 1 ? Math.abs(now.least - sum) <= 2 : now.least <= sum + 1, 'the least width is not the columns together', {...now, sum});
}});

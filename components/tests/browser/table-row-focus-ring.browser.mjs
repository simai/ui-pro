#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// The keyboard focus ring of a table row moves nothing (sf-view-table 1.45.3,
// ui-admin N1, 2026-12-16). The ring was the row's own absolutely positioned
// ::after, and a table with a fixed layout lays such a box out as one more
// cell: on focus the column that takes the spare room lost half its width and
// every row grew (162 to 81 and 48 to 56 in ui-admin), in all three engines.
// In WebKit the rows shrank back under the next press, and a press on another
// row's title ended beside it and opened nothing.
//
// On the built bytes, in Chromium, Firefox and WebKit, at 1440, 768 and 390,
// light and dark, each stand loaded three times: a real click puts the person
// on the first row (a pointer focus, no ring), ArrowDown moves the keyboard
// focus to the second row (:focus-visible, the ring). Then
// 1. no column of the head and no cell of either row changes its width, and
//    no row changes its height (0.5 px), against the widths before the focus;
// 2. the ring is there: the focused row matches :focus-visible, and a strip
//    of pixels just inside its top edge, in a loose cell, is drawn in the
//    shared ring's colour (--sf-focus--color, read from the page) where the
//    same strip of the row without focus is not;
// 3. a press on the third row's title opens it (the host's open-record event
//    names it), the pointer going down and up on the same title;
// 4. the console stays clean.
import {join, resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {chromium, firefox, webkit} from 'playwright';

if (!process.argv[2]) throw new Error('Build output root is required');
const out = resolve(process.argv[2]);
const styles = [
  'core/core/css/core.css', 'core/core/css/utility.full.css',
  'component/component/tooltip/css/tooltip.css', 'component/component/icon-buttons/css/icon-buttons.css',
  'component/component/badges/css/badges.css', 'component/component/button-group/css/button-group.css',
  'component/component/buttons/css/buttons.css', 'component/component/context-menu/css/context-menu.css',
  'smart/smart/view-table/css/view-table.css', 'smart/smart/resizer/css/resizer.css',
].map((path) => join(out, path));
const modules = [
  'core/core/js/core.js', 'core/core/js/smart-base.js', 'component/component/tooltip/js/tooltip.js',
  'smart/smart/icon/js/icon.js', 'smart/smart/button/js/button.js', 'smart/smart/button-icon/js/button-icon.js',
  'smart/smart/badge/js/badge.js', 'smart/smart/segmented/js/segmented.js', 'smart/smart/input/js/input.js',
  'smart/smart/checkbox/js/checkbox.js', 'smart/smart/spinner/js/spinner.js',
  'smart/smart/menu-context/js/menu-context.js', 'smart/smart/list-item/js/list-item.js',
  'smart/smart/pagination/js/pagination.js', 'smart/smart/resizer/js/resizer.js', 'smart/smart/view-table/js/view-table.js',
].map((path) => join(out, path));
const absent = [...styles, ...modules].filter((path) => !existsSync(path));
if (absent.length) throw new Error(`${absent.length} build asset(s) not found under ${out}: ${absent.slice(0, 3).join(', ')}`);

// The ui-admin shape: a linked title, two fixed columns, and one without a
// width that takes the spare room (the dates).
const COLUMNS = [
  {key: 'title', label: 'Название', role: 'title', width: 260},
  {key: 'code', label: 'Код', width: 160},
  {key: 'updated', label: 'Обновлено'},
];
const ROWS = Array.from({length: 5}, (_, index) => ({
  id: `r-${index + 1}`,
  title: `Решение ${index + 1}`,
  code: `solution-${index + 1}`,
  updated: `2026-12-${String(10 + index).padStart(2, '0')} 12:0${index}`,
  actions: ['view'],
}));

const ENGINES = {chromium, firefox, webkit};
const WIDTHS = [1440, 768, 390];
const LOADS = 3;
const failures = [];
const report = [];

const measure = (page) => page.evaluate(() => {
  const round = (value) => Math.round(value * 100) / 100;
  const table = document.querySelector('#t table');
  const rows = [...table.querySelectorAll('tbody tr[data-row-id]')];
  return {
    layout: getComputedStyle(table).tableLayout,
    titleLinks: table.querySelectorAll('tbody .sf-table-title-link').length,
    head: [...table.querySelectorAll('thead th')].map((cell) => round(cell.getBoundingClientRect().width)),
    cells: rows.slice(0, 3).map((row) => [...row.children].map((cell) => round(cell.getBoundingClientRect().width))),
    heights: rows.map((row) => round(row.getBoundingClientRect().height)),
  };
});

// A picture of a row's loose «Код» cell, and the line inside its top edge
// half the shared ring's width down (the ring's width read from the page).
const strip = async (page, rowId) => {
  const box = await page.evaluate((id) => {
    const cell = document.querySelector(`#t tbody tr[data-row-id="${id}"] td[data-key="code"]`);
    const rect = cell.getBoundingClientRect();
    const probe = document.createElement('div');
    probe.style.blockSize = 'var(--sf-focus--width)';
    document.body.append(probe);
    const ring = probe.getBoundingClientRect().height;
    probe.remove();
    // On a phone the cell runs past the table's scroll area: the part in it
    // is enough (inside the area's own scroll bar, which a picture shows).
    const area = cell.closest('.sf-table-scroll');
    const areaRight = area ? area.getBoundingClientRect().left + area.clientLeft + area.clientWidth : Infinity;
    const right = Math.min(rect.right, areaRight, window.innerWidth);
    return {x: Math.round(rect.left), y: Math.round(rect.top), width: Math.floor(right - rect.left), height: Math.round(rect.height), line: Math.floor(ring / 2)};
  }, rowId);
  const png = await page.screenshot({clip: {x: box.x, y: box.y, width: box.width, height: box.height}});
  return {png, line: box.line};
};

const browsers = {};
try {
  for (const [engine, type] of Object.entries(ENGINES)) {
    browsers[engine] = await type.launch(engine === 'chromium' ? {ignoreDefaultArgs: ['--hide-scrollbars']} : {});
    for (const width of WIDTHS) for (const theme of ['light', 'dark']) for (let load = 1; load <= LOADS; load += 1) {
      const stand = `${engine}-${width}-${theme}-${load}`;
      const note = (detail) => failures.push({stand, ...detail});
      const page = await browsers[engine].newPage({viewport: {width, height: 900}});
      await page.emulateMedia({colorScheme: theme});
      const errors = [];
      // Scripts added by path have no address for webpack's automatic publicPath
      // (the same allowance as table-look-points); every other error counts.
      page.on('console', (message) => { if (message.type() === 'error' && !/publicPath/u.test(message.text())) errors.push(message.text()); });
      page.on('pageerror', (error) => { if (!/publicPath/u.test(error.message)) errors.push(error.message); });
      await page.setContent(`<!doctype html><html class="theme-${theme}" lang="ru"><head><meta charset="utf-8"></head><body style="margin:0;padding:16px;background:var(--sf-surface-page)">
        <sf-view-table id="t" layout="table" toolbar="false" selectable="false" row-actions="false" aria-label="Решения"></sf-view-table></body></html>`);
      for (const path of styles) await page.addStyleTag({path});
      for (const path of modules) await page.addScriptTag({path, type: 'module'});
      await page.waitForFunction(() => Boolean(customElements.get('sf-view-table')), null, {timeout: 15000});
      await page.evaluate(({columns, rows}) => {
        const table = document.querySelector('#t');
        window.opened = [];
        table.addEventListener('sf-view-table-apply', (event) => {
          if (event.detail?.action === 'view') window.opened.push({name: event.type, id: event.detail.ids?.[0] ?? null});
        });
        table.setColumns(columns);
        table.setRows(rows);
      }, {columns: COLUMNS, rows: ROWS});
      await page.waitForFunction(() => document.querySelectorAll('#t tbody tr[data-row-id]').length === 5, null, {timeout: 10000});
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);

      const idle = await measure(page);
      const idleStrip = await strip(page, 'r-2');
      // A real click on the first row's title cell, beside its link (the
      // title column is pinned, so it is in the window at every width): the
      // pointer puts the person there (no ring), then the key moves them on
      // (the ring).
      const first = page.locator('#t tbody tr[data-row-id="r-1"] td[data-key="title"]');
      const firstBox = await first.boundingBox();
      await first.click({position: {x: firstBox.width - 6, y: firstBox.height / 2}});
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(250);
      const focused = await page.evaluate(() => {
        const row = document.activeElement?.closest?.('tr');
        return {id: row?.getAttribute('data-row-id') ?? null, visible: Boolean(row?.matches(':focus-visible')),
          ring: getComputedStyle(document.documentElement).getPropertyValue('--sf-focus--color').trim(),
          ringColour: (() => { const probe = document.createElement('div'); probe.style.color = 'var(--sf-focus--color)'; document.body.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; })()};
      });
      const ringed = await measure(page);
      const ringStrip = await strip(page, 'r-2');

      const moved = [];
      const compare = (label, before, after) => before.forEach((value, index) => {
        if (Math.abs(value - (after[index] ?? NaN)) > 0.5 || Number.isNaN(after[index] ?? NaN)) moved.push(`${label}[${index}] ${value} -> ${after[index]}`);
      });
      compare('head', idle.head, ringed.head);
      idle.cells.forEach((row, index) => {
        if (row.length !== ringed.cells[index].length) moved.push(`row ${index + 1} cells ${row.length} -> ${ringed.cells[index].length}`);
        compare(`row ${index + 1}`, row, ringed.cells[index]);
      });
      compare('height', idle.heights, ringed.heights);
      if (focused.id !== 'r-2' || !focused.visible) note({point: 2, said: 'ArrowDown puts the keyboard focus on the second row', got: focused});
      if (moved.length) note({point: 1, said: 'the ring moves no column and no row', got: moved, layout: idle.layout});
      if (Buffer.compare(idleStrip.png, ringStrip.png) === 0) note({point: 2, said: 'the ring is drawn along the focused row\'s top edge', got: 'the strip is the same with and without the ring'});
      const [, r, g, b] = focused.ringColour.match(/rgba?\((\d+), (\d+), (\d+)/u) ?? [];
      const pixels = await page.evaluate(async ({png, line, rgb}) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height});
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        // Eight pixels in the middle of the line, clear of the cell's sides
        // (the pages have a device scale of 1, so a CSS pixel is a pixel).
        const data = context.getImageData(Math.floor(image.width / 2) - 4, line, 8, 1).data;
        let worst = 0;
        for (let index = 0; index < data.length; index += 4) {
          worst = Math.max(worst, ...[0, 1, 2].map((channel) => Math.abs(data[index + channel] - rgb[channel])));
        }
        return worst;
      }, {png: ringStrip.png.toString('base64'), line: ringStrip.line, rgb: [Number(r), Number(g), Number(b)]});
      if (!(pixels <= 24)) note({point: 2, said: 'the strip inside the top edge is the ring colour', got: {ring: focused.ringColour, worstChannelStep: pixels}});

      // 3: a press on the third row's title, as the person makes it.
      const title = page.locator('#t tbody tr[data-row-id="r-3"] .sf-table-title-link').first();
      if (idle.titleLinks !== 5) note({point: 3, said: 'every row\'s title is its link', got: idle.titleLinks});
      const target = await title.boundingBox();
      await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(60);
      const during = await title.boundingBox();
      await page.mouse.up();
      await page.waitForTimeout(250);
      const opened = await page.evaluate(() => window.opened);
      const shift = Math.round(Math.abs(during.y - target.y) * 100) / 100;
      if (shift > 0.5) note({point: 3, said: 'the pressed title stays where it was pressed', got: {shift}});
      if (!opened.some((entry) => entry.id === 'r-3')) note({point: 3, said: 'a press on the third row\'s title opens it', got: opened});
      if (errors.length) note({point: 4, said: 'the console is clean', got: errors});
      report.push({stand, layout: idle.layout, head: idle.head, heights: [idle.heights[1], ringed.heights[1]], focused: focused.id, ring: focused.ringColour, ringStep: pixels, shift, opened: opened.map((entry) => entry.name)});
      await page.close();
    }
    await browsers[engine].close();
    delete browsers[engine];
  }
} finally {
  for (const browser of Object.values(browsers)) await browser.close();
}
console.log(JSON.stringify({probe: 'table-row-focus-ring', result: failures.length ? 'TABLE_ROW_FOCUS_RING_FAIL' : 'TABLE_ROW_FOCUS_RING_OK', stands: report.length, failures, report}, null, 1));
if (failures.length) process.exit(1);

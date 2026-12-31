import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';
import {drawn, fromSource} from './fixtures/class-harness.mjs';

// A marked row of the table was a filled square with no tick in it: the row's box is
// written as class markup, and its input had no icon beside it to draw (sf-view-table
// 1.45.34, as ui-view fbcb5473). Run from the row's own strings and values, so a value
// that slips by one place shows.
const template = 'src/smart/view-table/js/templates/default.js';
const row = (kinds, checked) => {
  const strings = fromSource(template, 'rowStrings')(kinds);
  const source = readFileSync(new URL(`../${template}`, import.meta.url), 'utf8');
  const pushed = /kinds\.push\('box'\);\s*values\.push\((.*)\);\n/u.exec(source)[1];
  const mark = {size: '1', value: 'r1', checked, label: 'Выбрать', change: 'CHANGE'};
  return {strings, box: new Function('mark', `return [${pushed}]`)(mark)};
};

test('the row\'s box has an icon after its input: the tick when marked, nothing when not', () => {
  for (const [checked, word] of [[true, 'check'], [false, '']]) {
    const {strings, box} = row(['box'], checked);
    const head = strings.length - 1 - 4 - box.length;
    assert.equal(head, 15, 'the row, its cell and its box take as many values as they have places');
    const html = drawn({strings, values: [...Array(head + 4).fill(''), ...box.map(String)]});
    assert.match(html, new RegExp(`\\.checked=${checked} aria-label=Выбрать @change=CHANGE><i class="sf-icon sf-icon--weight-regular pointer-events-none" aria-hidden="true" \\.textContent=${word}></i></span></label></td>`, 'u'));
  }
});

test('the cells after the box keep their own values', () => {
  const {strings, box} = row(['box', 'text'], true);
  const html = drawn({strings, values: [...Array(19).fill(''), ...box.map(String), 'title', 'r1_title', '', '', 'sf-table-cell-text', 'T', 'Заявка']});
  assert.match(html, /<td data-key=title data-item=r1_title[^>]*><span class=sf-table-cell-text title=T \.textContent=Заявка><\/span><\/td><\/tr>$/u);
});

test('the printed first paint has the same icon in every row\'s box', () => {
  const folder = new URL('../src/smart/view-table/static/default/', import.meta.url);
  let boxes = 0;
  for (const name of readdirSync(folder).filter((one) => one.endsWith('.html'))) {
    for (const [, checked, icon] of readFileSync(new URL(name, folder), 'utf8').matchAll(/<input type="checkbox" data-sf-row-box[^>]*?( checked(?:="")?)?>(<i class="sf-icon sf-icon--weight-regular pointer-events-none" aria-hidden="true">(?:check)?<\/i>)?/gu)) {
      boxes += 1;
      assert.equal(icon, `<i class="sf-icon sf-icon--weight-regular pointer-events-none" aria-hidden="true">${checked ? 'check' : ''}</i>`, name);
    }
  }
  assert.ok(boxes > 0, 'no row box is printed');
});

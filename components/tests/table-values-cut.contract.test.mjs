import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';

// fitCellValues over a stand-in of the page that counts how often it is laid
// out: a width read after something was written is one layout. In a browser:
// the probe table-values-fold.
const GAP = 4;
const COUNTER = 20;
function cells(rows, room) {
  const page = {layouts: 0, dirty: false};
  const write = () => { page.dirty = true; };
  const read = (value) => { if (page.dirty) { page.layouts += 1; page.dirty = false; } return value; };
  const boxes = rows.map((widths) => {
    const items = widths.map((width, at) => {
      const names = new Set();
      return {localName: 'span', textContent: `v${at}`, names, classList: {add: (name) => { names.add(name); write(); }, remove: (name) => { names.delete(name); write(); }},
        getBoundingClientRect: () => read({width})};
    });
    const attributes = new Set();
    const more = {_hidden: true, textContent: '', title: '', get hidden() { return this._hidden; }, set hidden(value) { this._hidden = value; write(); },
      removeAttribute() { this.title = ''; }, getBoundingClientRect: () => read({width: COUNTER})};
    return {items, more, attributes, children: [...items, more], querySelector: () => more,
      setAttribute: (name) => { attributes.add(name); write(); }, removeAttribute: (name) => { attributes.delete(name); write(); },
      get clientWidth() { return read(room); },
      get scrollWidth() {
        const shown = items.filter((item) => !item.names.has('sf-table-cell-folded')).map((item) => item.getBoundingClientRect().width);
        if (!more.hidden) shown.push(COUNTER);
        return read(Math.max(room, shown.reduce((sum, width) => sum + width, 0) + GAP * (shown.length - 1)));
      }};
  });
  const Table = tableClass({getComputedStyle: () => ({display: 'inline-flex', columnGap: `${GAP}px`})});
  const one = new Table();
  one.querySelectorAll = (selector) => (selector.endsWith('.sf-table-cell-values') ? boxes : []);
  one.fitCellValues();
  return {page, seen: boxes.map(({items, more, attributes}) => ({
    shown: items.filter((item) => !item.names.has('sf-table-cell-folded')).length,
    more: more.hidden ? null : more.textContent, title: more.title, cut: attributes.has('data-sf-first-cut')}))};
}

test('what fits stands, the rest folds into «+N», a first value wider than its cell is cut', () => {
  const {seen} = cells([[40, 40, 40], [80, 80, 80], [40, 100, 40], [300, 40], [300]], 140);
  assert.deepEqual(seen, [
    {shown: 3, more: null, title: '', cut: false},
    {shown: 1, more: '+2', title: 'v1, v2', cut: false},
    {shown: 1, more: '+2', title: 'v1, v2', cut: false},
    {shown: 1, more: '+1', title: 'v1', cut: true},
    {shown: 1, more: null, title: '', cut: true},
  ]);
});

test('the page is laid out twice, whatever the number of cells and values', () => {
  const row = [60, 60, 60, 60, 60, 60];
  assert.equal(cells([row], 140).page.layouts, 2);
  assert.equal(cells(Array.from({length: 50}, () => row), 140).page.layouts, 2);
});

test('a column is measured by all its values, the folded ones too, and without the counter', () => {
  const css = readFileSync(new URL('../src/smart/view-table/js/templates/default.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, names, body]) => [names.split(/,\s*\n/u).map((one) => one.trim()), body]);
  const hides = rules.filter(([names]) => names.some((one) => one.endsWith('.sf-table-cell-folded')));
  assert.equal(hides.length, 1);
  assert.ok(hides[0][0].every((one) => one.includes('table:not(.sf-table-measuring) ')), hides[0][0].join());
  const counter = rules.filter(([names]) => names.some((one) => one.includes('table.sf-table-measuring .sf-table-cell-more')));
  assert.match(counter[0]?.[1] ?? '', /display: none/u);
});

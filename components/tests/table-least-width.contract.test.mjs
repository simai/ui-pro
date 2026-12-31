import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {fromSource, tableClass} from './fixtures/class-harness.mjs';

// The least width of the table is its columns at the widths they are drawn at:
// the person's, else the declared one, else the content's within the cap
// (sf-view-table 1.45.21). Counted at its content's, a column made narrower kept
// the table wider than its columns, and the list scrolled sideways for nothing.
// By a real page: tests/browser/column-readable-floor.browser.mjs, owed on the build.
const columnStyle = fromSource('src/smart/view-table/js/templates/default.js', 'columnStyle', {Directive: class {}, AsyncDirective: class {}});
const LEAST = '--sf-table--content-inline-size';
const SYSTEM = 48;

// The table laid out by the rules of a fixed layout: as wide as its box, its least
// width or its columns together, whichever is most; a column without a width takes
// what is left, and where every column has one they all share it. Before the first
// measurement it is laid out by its content (w-max min-w-full): a column no narrower
// than its longest unbreakable line, whatever width it was given.
function stand(t, {content, columns = {}, box = 600, cap = 320, floor = 0, system = SYSTEM}) {
  class Table {}
  const was = {};
  const put = {HTMLTableElement: Table, document: {documentElement: {hasAttribute: () => false}}, CSS: {escape: String},
    getComputedStyle: () => ({tableLayout: 'auto', fontSize: '16px', getPropertyValue: (name) => (floor && name === '--sf-table--column-min-inline-size' ? `${floor}px` : '')})};
  for (const [name, value] of Object.entries(put)) { was[name] = globalThis[name]; globalThis[name] = value; }
  t.after(() => { for (const [name, value] of Object.entries(was)) if (value === undefined) delete globalThis[name]; else globalThis[name] = value; });

  const keys = Object.keys(content);
  const one = new (tableClass({columnStyle}))();
  one.state = {...one.state, columnSettings: {}};
  one.getTableData = () => ({columns: keys.map((key) => ({key, ...columns[key]})), rows: [{id: 1}]});
  one.getSystemColumns = () => [{key: 'settings', system: true, width: SYSTEM}];
  Object.assign(one, {columnWidthCap: () => cap, remeasureWhenDrawn() {}});
  one.refs.scroll.value = {clientWidth: box};
  one.querySelectorAll = (selector) => (selector.startsWith('thead th') ? shown().map(cell) : []);
  const [cols, vars] = [new Map(), new Map()];
  let measuring = false;
  const shown = () => ['settings', ...keys];
  const sum = (values) => Object.values(values).reduce((all, value) => all + value, 0);
  const layout = () => {
    // The table steps a content width up to the next four pixels, one to spare.
    if (measuring) return {settings: system, ...Object.fromEntries(keys.map((key) => [key, content[key] - 1]))};
    const given = Object.fromEntries(shown().map((key) => {
      const text = /(?:^|; )width: ([^;]+)/u.exec(cols.get(key) ?? '')?.[1] ?? '';
      return [key, (Number.parseFloat(text) || 0) * (/em$/u.test(text) ? 16 : /px$/u.test(text) ? 1 : 0)];
    }));
    if (!vars.has(LEAST)) {
      const auto = Object.fromEntries(shown().map((key) => [key, key === 'settings' ? system : Math.max(given[key], content[key])]));
      const more = Math.max(1, box / sum(auto));
      return Object.fromEntries(Object.entries(auto).map(([key, width]) => [key, width * more]));
    }
    const left = Math.max(box, Number.parseFloat(vars.get(LEAST)) || 0, sum(given)) - sum(given);
    const open = shown().filter((key) => !given[key]);
    return Object.fromEntries(shown().map((key) => [key, open.length
      ? given[key] + (open.includes(key) ? left / open.length : 0) : given[key] * (1 + left / sum(given))]));
  };
  const cells = Object.fromEntries(['settings', ...keys].map((key) => [key, {dataset: {key}, getBoundingClientRect: () => ({width: layout()[key]})}]));
  const cell = (key) => cells[key];
  const col = (key) => ({dataset: {key}, getAttribute: () => cols.get(key) ?? null, setAttribute: (_name, text) => cols.set(key, text), removeAttribute: () => cols.delete(key)});
  one.refs.table.value = Object.setPrototypeOf({
    isConnected: true, parentElement: {clientWidth: box},
    classList: {add: () => { measuring = true; }, remove: () => { measuring = false; }, toggle() {}},
    style: {getPropertyValue: (name) => vars.get(name) ?? '', setProperty: (name, value) => vars.set(name, value), removeProperty: (name) => vars.delete(name)},
    getBoundingClientRect: () => ({width: sum(layout())}),
    querySelector: (selector) => (selector === 'tbody tr td' ? {} : null),
    querySelectorAll: (selector) => shown().map(selector.startsWith('thead') ? cell : col),
  }, Table.prototype);
  cols.set('settings', `width: ${SYSTEM}px`);
  const draw = (kept = {}) => {
    one.state = {...one.state, columnSettings: Object.fromEntries(Object.entries(kept).map(([key, width]) => [key, {width}]))};
    for (const column of one.getColumns()) cols.set(column.key, columnStyle(one, column));
    if (one.measureContentWidths()) one.applyColumnWidths();
    const at = layout();
    return {at, whole: sum(at), least: Number.parseFloat(vars.get(LEAST)), scrolls: sum(at) > box};
  };
  return {draw};
}

const CONTENT = {title: 200, tags: 300, code: 100};

test('a column the person made narrower: the table fits its box and does not scroll', (t) => {
  const {draw} = stand(t, {content: CONTENT, box: 500});
  assert.equal(draw().scrolls, true, '648 of content in 500');
  const own = draw({tags: '120px'});
  assert.deepEqual([own.least, own.whole, own.scrolls], [SYSTEM + 200 + 120 + 100, 500, false]);
  assert.equal(own.at.tags, 120);
  assert.equal(draw().least, SYSTEM + 600, 'and its content again after a reset');
});

test('every column kept, as after a drag: each stands at the width the person left', (t) => {
  const kept = {title: '200px', tags: '120px', code: '100px'};
  const own = stand(t, {content: CONTENT, box: 400}).draw(kept);
  assert.deepEqual([own.at, own.least], [{settings: SYSTEM, title: 200, tags: 120, code: 100}, 468]);
});

test('a declared width, in px, a number, rem or em, by width or by size', (t) => {
  for (const [declared, width] of [[{width: '144px'}, 144], [{width: 144}, 144], [{width: '9rem'}, 144], [{size: '9em'}, 144], [{size: 120}, 120]]) {
    const own = stand(t, {content: CONTENT, columns: {tags: declared}, box: 400}).draw();
    assert.deepEqual([own.at.tags, own.least, own.whole], [width, SYSTEM + 300 + width, SYSTEM + 300 + width], JSON.stringify(declared));
  }
});

test('the person’s width over the declared one', (t) => {
  const {draw} = stand(t, {content: CONTENT, columns: {tags: {width: '9rem'}}, box: 400});
  assert.equal(draw({tags: '250px'}).least, SYSTEM + 300 + 250);
  assert.equal(draw().least, SYSTEM + 300 + 144);
});

test('a column wider than its content is not paid for by the column of the spare room', (t) => {
  const own = stand(t, {content: CONTENT, box: 400}).draw({title: '400px'});
  assert.deepEqual([own.at.title, own.at.tags, own.at.code], [400, 300, 100]);
});

test('no width of its own, or one that cannot be counted: the content within the cap, as before', (t) => {
  assert.equal(stand(t, {content: {...CONTENT, tags: 700}, box: 400}).draw().least, SYSTEM + 300 + 320);
  for (const width of ['30%', 'auto', '', null]) {
    assert.equal(stand(t, {content: CONTENT, columns: {tags: {width}}, box: 400}).draw().least, SYSTEM + 600, String(width));
  }
});

test('every column kept in a wide box: the columns share what is left, and the least width counts none of it', (t) => {
  const own = stand(t, {content: CONTENT, box: 936}).draw({title: '200px', tags: '120px', code: '100px'});
  assert.deepEqual([own.whole, own.at.settings, own.least], [936, 2 * SYSTEM, 468]);
});

test('the last column stops at the floor where the room is short, and is counted at it', (t) => {
  // 160 px a column: 48 + 200 + 300 + max(160, content) in a box too narrow for three floors.
  const floor = (code, box, kept) => {
    const {draw} = stand(t, {content: {...CONTENT, code}, box, floor: 160});
    const own = draw(kept);
    return [own.at.code, own.least, own.whole];
  };
  assert.deepEqual(floor(100, 400), [160, 708, 708], 'a short content');
  assert.deepEqual(floor(240, 400), [240, 788, 788], 'a wider one is not squeezed to it');
  assert.deepEqual(floor(100, 600), [100, 648, 648], 'room for three floors: at its content');
  assert.deepEqual(floor(100, 1000), [452, 648, 1000], 'room to spare: it takes it');
});

test('a last column the person made narrower stands at the width given, under the floor too', (t) => {
  for (const [box, floor] of [[400, 160], [600, 160], [400, 0]]) {
    const own = stand(t, {content: CONTENT, box, floor}).draw({code: '80px'});
    assert.deepEqual([own.at.code, own.least], [80, 628], `${box}`);
  }
});

test('the floor is no width of a column once the content is measured', () => {
  const last = {columnsAreCramped: true, columnTakesFloor: () => true, contentWidth: () => ''};
  assert.equal(columnStyle({...last, hasContentWidths: true}, {key: 'updated'}), '');
  assert.equal(columnStyle({...last, hasContentWidths: false}, {key: 'updated'}), 'width: var(--sf-table--column-min-inline-size)', 'not measured yet: as before');
});

test('the first drawing, by content, gives the widths of the next one: nothing moves', (t) => {
  // A column narrower than its content is drawn wider before the first measurement.
  // The share it was taken for made a system column of 48 px one of 20.
  for (const [what, given, kept, least, code] of [
    ['declared', {columns: {tags: {width: 120}}}, {}, 468, 100],
    ['kept by the person', {}, {tags: '120px'}, 468, 100],
    ['kept, the last column at the floor', {floor: 160}, {tags: '80px'}, 488, 160],
    ['a heading wider than the declared width', {content: {...CONTENT, tags: 150}, columns: {tags: {width: 120}}}, {}, 468, 100],
    ['a wide box', {columns: {tags: {width: 120}}, box: 1000}, {}, 468, 632],
    ['room for the floors, but not by the first drawing', {columns: {tags: {width: 120}}, floor: 160, box: 500}, {}, 468, 132],
  ]) {
    const {draw} = stand(t, {content: CONTENT, box: 400, ...given});
    const [first, next] = [draw(kept), draw(kept)];
    assert.deepEqual([first.least, first.at.code], [least, code], what);
    assert.deepEqual(first, next, `${what}: the next drawing`);
  }
});

test('the floor is not pressed on a last column with a least width of its own', (t) => {
  for (const own of [{min_width: '80px'}, {minWidth: 80}]) {
    const {draw} = stand(t, {content: CONTENT, columns: {code: own}, box: 400, floor: 160});
    assert.deepEqual([draw().at.code, draw().least], [100, SYSTEM + 600]);
  }
});

test('measured, the system columns keep the width of their col', () => {
  const css = readFileSync('src/smart/view-table/js/templates/default.css', 'utf8');
  assert.match(css, /table\.sf-table-measuring col:not\(\[data-key="select"\], \[data-key="settings"\], \[data-key="actions"\]\) \{\s*inline-size: auto !important;/u);
});

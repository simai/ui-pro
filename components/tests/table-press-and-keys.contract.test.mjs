import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';

// Three repairs of the View set, in this copy since sf-view-table 1.45.37: the height of the
// table while it is measured (ui-view 5e334f8e), the focus of a row's button (364cd1de) and
// Enter in the search (430bce9a). Of the page's scroll, of the menu's focus and of the keys as
// a browser gives them nothing is shown here.
const globals = (t, put) => {
  const was = {};
  for (const [name, value] of Object.entries(put)) { was[name] = globalThis[name]; globalThis[name] = value; }
  t.after(() => { for (const [name, value] of Object.entries(was)) if (value === undefined) delete globalThis[name]; else globalThis[name] = value; });
};

function measured(t, {layout = 'auto', own = '', fails = false} = {}) {
  class Table {}
  globals(t, {HTMLTableElement: Table, getComputedStyle: () => ({tableLayout: layout, fontSize: '16px', getPropertyValue: () => ''})});
  const one = new (tableClass())();
  const style = new Map(own ? [['min-block-size', own]] : []);
  const seen = [];
  let measuring = false;
  const cell = {dataset: {key: 'title'}, getBoundingClientRect: () => {
    if (measuring) seen.push(style.get('min-block-size') ?? null);
    if (measuring && fails) throw new Error('no width');
    return {width: 100, height: 20};
  }};
  Object.assign(one, {columnWidthCap: () => 320, remeasureWhenDrawn() {}, getColumns: () => [{key: 'title'}]});
  one.refs.table.value = Object.setPrototypeOf({
    isConnected: true, parentElement: {clientWidth: 600},
    classList: {add: () => { measuring = true; }, remove: () => { measuring = false; }, toggle() {}},
    style: {getPropertyValue: (name) => style.get(name) ?? '', setProperty: (name, value) => style.set(name, value), removeProperty: (name) => style.delete(name)},
    getBoundingClientRect: () => ({width: 600, height: measuring ? 90 : 412.5}),
    querySelector: (selector) => (selector === 'tbody tr td' ? {} : null), querySelectorAll: () => [cell],
  }, Table.prototype);
  if (fails) assert.throws(() => one.measureContentWidths(), /no width/u); else one.measureContentWidths();
  return {seen, after: style.get('min-block-size') ?? null, measuring};
}

test('the table keeps its height while its columns are measured, and lets go of it after', (t) => {
  const plain = measured(t);
  assert.deepEqual([[...new Set(plain.seen)], plain.after, plain.measuring], [['412.5px'], null, false]);
  assert.deepEqual([measured(t, {own: '10rem'}).seen[0], measured(t, {own: '10rem'}).after], ['412.5px', '10rem'], 'a height of its own comes back');
  assert.deepEqual([measured(t, {layout: 'fixed'}).after, measured(t, {fails: true}).after], [null, null], 'not measured, or failed: let go of as well');
});

test('a press on a button of a row leaves the focus to it; elsewhere in the row it goes to the row', (t) => {
  class Element {
    constructor(tag) { this.tag = tag; }
    closest(selector) { return selector.split(',').map((part) => part.trim()).includes(this.tag) ? this : null; }
  }
  globals(t, {Element});
  const one = new (tableClass())();
  const focused = [];
  Object.assign(one, {getRowKey: () => 'r1', openReferenceFromCell() {}, focusRow: (key, {focus}) => focused.push([key, focus])});
  const press = (list, tag) => {
    Object.defineProperty(one, 'isList', {value: list, configurable: true});
    one.handleRowClick({target: new Element(tag)}, {id: 'r1'}, 0);
    return focused.pop();
  };
  for (const tag of ['button', 'sf-button-icon', '[role="button"]']) assert.deepEqual(press(false, tag), ['r1', false], `table, ${tag}`);
  for (const tag of ['td', 'a[href]', 'input']) assert.deepEqual(press(false, tag), ['r1', true], `table, ${tag}`);
  for (const [tag, focus] of [['button', false], ['a[href]', false], ['li', true]]) assert.deepEqual(press(true, tag), ['r1', focus], `list, ${tag}`);
});

test('Enter in the search says what is typed at once and once; with nothing typed, or while letters are composed, it does nothing', (t) => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const one = new (tableClass())();
  const said = [];
  one.updateSearchState = (props) => said.push(props.value);
  one.scheduleSearchChange({value: 'ива'});
  one.handleSearchKeyDown({key: 'Enter', isComposing: true});
  assert.deepEqual(said, []);
  one.handleSearchKeyDown({key: 'Enter', isComposing: false});
  assert.deepEqual(said, ['ива']);
  one.handleSearchKeyDown({key: 'Enter', isComposing: false});
  one.handleSearchKeyUp({key: 'Enter'});
  t.mock.timers.tick(2000);
  assert.deepEqual(said, ['ива'], 'the pause does not say it again');
  one.scheduleSearchChange({value: 'иван'});
  t.mock.timers.tick(499);
  assert.deepEqual(said, ['ива']);
  t.mock.timers.tick(1);
  assert.deepEqual(said, ['ива', 'иван'], 'without Enter, after the pause as before');
});

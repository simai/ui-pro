import assert from 'node:assert/strict';
import test from 'node:test';
import {drawn, fromSource, handlers, tableClass} from './fixtures/class-harness.mjs';

// A choice is told by its value, a record by its key, however the host wrote them:
// a condition saved as words over options that are numbers was shown not ticked and
// a tick added the number beside the word; the yes/no boxes of records that have a
// value and no id were all one box by name.
const FILTER = {options: [{value: 1, label: 'One'}, {value: 2, label: 'Two'}, {value: 3, label: 'Three'}]};
const ticksOf = (template) => {
  const found = [];
  const walk = (one) => {
    if (Array.isArray(one)) return one.forEach(walk);
    return one?.values?.forEach((value, at) => (one.strings[at].endsWith('?checked=') ? found.push(value) : walk(value)));
  };
  walk(template);
  return found;
};

test('a condition saved as words over number options: ticked, and no value twice', () => {
  const control = fromSource('src/smart/field-renderers/index.js', 'renderMultiSelectFilterControl', {Directive: class {}, AsyncDirective: class {}, PROPERTY_TYPES: []});
  const one = new (tableClass({renderFilterField: control}))();
  const field = {key: 'state', filter: FILTER};
  one.setFilterFields([field]);
  one.set((state) => ({filter: {...state.filter, selectedTemplateKey: '', unnamed: {values: {state: {values: ['1', '2'], operator: 'in'}}}}}));
  const ticks = () => ticksOf(one.renderFilterControl(field));
  const press = (at, checked) => handlers(one.renderFilterControl(field), 'change', '').at(at - 3)({target: {checked}});
  const values = () => one.tempSettings.filter.values.state.values;
  assert.deepEqual(ticks(), [true, true, false]);
  press(2, true);
  assert.deepEqual([ticks(), values()], [[true, true, true], ['1', '2', 3]]);
  press(0, true);
  assert.deepEqual(values(), ['1', '2', 3]);
  press(0, false);
  assert.deepEqual([ticks(), values()], [[false, true, true], ['2', 3]]);
});

test('a chosen option of an address stays in the list for a value kept as a number', () => {
  const one = new (tableClass())();
  one.getEndpointFilterPage = () => ({selected: [{value: '7', label: 'Seven'}, {value: '8', label: 'Eight'}], items: [{value: '1', label: 'One'}]});
  one.getFilterControlValue = () => ({operator: 'in', values: [7]});
  assert.deepEqual(one.getFilterOptions({key: 'client', filter: {optionsSource: {type: 'endpoint', url: '/o'}}}).map((option) => option.label), ['Seven', 'One']);
});

// The yes/no cell as the table's template draws it.
function cells(one) {
  const file = 'src/smart/view-table/js/templates/default.js';
  const kept = [];
  const more = {Directive: class {}, directive: (made) => (...values) => ({made, values}), keyed: (key, template) => { kept.push(key); return template; }};
  const whole = fromSource(file, 'renderTableTemplate', more).toString();
  const from = whole.indexOf('    function renderCellValue(row, column) {');
  const draw = fromSource(file, `(context) => { ${whole.slice(from, whole.indexOf('\n    }\n', from) + 7)} return renderCellValue; }`, more)({component: one, size: '1'});
  return {draw, kept};
}

test('yes/no in records with a value and no id: each box is of its record, and so is its answer', () => {
  const one = new (tableClass({keyWord: String}))();
  one.cellEditable = () => true;
  one.cellPending = (row, column) => one._pendingCells?.has(`${one.getRowKey(row)}\u0000${column.key}`) === true;
  const {draw, kept} = cells(one);
  const column = {key: 'live', label: 'Live', type: 'boolean'};
  const rows = [{value: 'a', live: true}, {value: 'b', live: false}, {id: 3, live: false}];
  const boxes = rows.map((row) => draw(row, column));
  const ids = boxes.map((box) => /\sid=(\S+)/u.exec(drawn(box))[1]);
  assert.equal(new Set(ids).size, 3, ids.join());
  assert.equal(new Set(kept).size, 3, 'a box is not lent to another record');
  handlers(boxes[1], 'change', '')[0]({target: {checked: true}});
  const [, sent] = one.events.find(([name]) => /cell-set/u.test(name));
  assert.deepEqual([sent.id, sent.key, sent.value], ['b', 'live', true]);
  assert.deepEqual(rows.map((row) => one.cellPending(row, column)), [false, true, false]);
});

test('a yes/no refused gives the box back what its record holds, a record with a value and no id too', async () => {
  const View = fromSource('src/smart/view/index.js', 'SfDataView', {HTMLElement: class {}, customElements: {get: () => null, define() {}}});
  const back = [];
  const asked = [];
  const view = {records: [{value: 'a', live: false, revision: 1}, {value: 'b', live: true, revision: 2}],
    table: {clearCellPending() {}, resetCellControl: (...given) => back.push(given)},
    _raise: async (_name, payload) => { asked.push(payload); return {answer: 'refused'}; }};
  await View.prototype.setCell.call(view, {id: 'b', key: 'live', value: false});
  assert.deepEqual([asked[0].record_id, asked[0].revision, back], ['b', 2, [['b', 'live', true]]]);
});

// «None of» turned over to «any of» as soon as an option was ticked or unticked.
function asked(entry, filter = FILTER) {
  const control = fromSource('src/smart/field-renderers/index.js', 'renderMultiSelectFilterControl', {Directive: class {}, AsyncDirective: class {}, PROPERTY_TYPES: []});
  const one = new (tableClass({renderFilterField: control}))();
  const field = {key: 'state', label: 'State', filter};
  one.setFilterFields([field]);
  one.set((state) => ({filter: {...state.filter, selectedTemplateKey: '', unnamed: {values: entry ? {state: entry} : {}}}}));
  one.closeContextMenu = () => {};
  return {
    ticks: () => ticksOf(one.renderFilterControl(field)),
    press(at, checked) { handlers(one.renderFilterControl(field), 'change', '').at(at - 3)({target: {checked}}); },
    apply() {
      handlers(one.renderTagsSettingsContextMenu({fieldKey: 'state'}), 'click', 'Применить').at(-1)();
      return JSON.parse(JSON.stringify(one.getCurrentFilterValues())).state ?? null;
    },
  };
}

test('a tick changes the values of a condition and not its sense', () => {
  for (const operator of ['not_in', 'neq', 'ne', 'not_eq']) for (const filter of [FILTER, {...FILTER, defaultOperator: 'in'}]) {
    const more = asked({operator, values: [1]}, filter);
    more.press(1, true);
    assert.deepEqual(more.apply(), {operator, values: [1, 2]}, 'ticked');
    const less = asked({operator, values: [1, 2]}, filter);
    less.press(0, false);
    assert.deepEqual(less.apply(), {operator, values: [2]}, 'unticked');
    const again = asked({operator, values: [1]}, filter);
    again.press(0, false);
    again.press(2, true);
    assert.deepEqual(again.apply(), {operator, values: [3]}, 'all off, and another ticked');
  }
  const any = asked({operator: 'in', values: [1]}, {...FILTER, defaultOperator: 'not_in'});
  any.press(1, true);
  assert.deepEqual(any.apply(), {operator: 'in', values: [1, 2]}, 'nor «any of» by the field\'s own first word');
});

test('the last tick taken off, there is no condition; the first one starts with the field\'s own word', () => {
  for (const entry of [{operator: 'not_in', values: [1]}, {operator: 'in', values: [1]}, {operator: 'neq', value: 1}]) {
    const off = asked(entry);
    off.press(0, false);
    assert.equal(off.apply(), null, JSON.stringify(entry));
  }
  const first = asked(null);
  first.press(0, true);
  assert.deepEqual(first.apply(), {operator: 'in', values: [1]});
  const own = asked(null, {...FILTER, defaultOperator: 'not_in'});
  own.press(0, true);
  assert.deepEqual(own.apply(), {operator: 'not_in', values: [1]});
});

test('a condition of one value is ticked and grows by the words the field takes', () => {
  const grown = (operator, operators) => {
    const one = asked({operator, value: '1'}, {...FILTER, ...(operators ? {operators} : {})});
    assert.deepEqual(one.ticks(), [true, false, false], operator);
    one.press(1, true);
    return one.apply();
  };
  assert.deepEqual(grown('neq'), {operator: 'not_in', values: ['1', 2]});
  assert.deepEqual(grown('neq', ['eq', 'neq', 'not_in']), {operator: 'not_in', values: ['1', 2]});
  assert.deepEqual(grown('neq', ['eq', 'neq']), {operator: 'neq', values: ['1', 2]});
  assert.deepEqual(grown('eq'), {operator: 'in', values: ['1', 2]});
});

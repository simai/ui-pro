import assert from 'node:assert/strict';
import test from 'node:test';
import {instancePath, partId} from '../src/core/js/instance-path.js';
import {drawn, fromSource, handlers, tableClass} from './fixtures/class-harness.mjs';

// A label presses the first box on the page that carries its box's id. A box without an id
// takes one from its place when it is drawn; the filter sheet of a phone list is drawn before
// the rows and then moved after them, so its first field pressed the first row (sf-view-table
// 1.45.25). The ids below are counted by the Framework's own rule, in the order of drawing.
function page() {
  const doc = {nodes: [], querySelectorAll: (kind) => doc.nodes.filter((one) => one.localName === kind)};
  const inputs = [];
  return {
    inputs,
    // Boxes are [tag, id]: put into the page, then drawn.
    draw(boxes, {first = false} = {}) {
      const nodes = boxes.map(([localName, id]) => ({nodeType: 1, localName, id, isConnected: true, ownerDocument: doc, parentNode: null, getAttribute: () => null}));
      doc.nodes = first ? [...nodes, ...doc.nodes] : [...doc.nodes, ...nodes];
      inputs.push(...nodes.map((one) => partId(instancePath(one, {kind: one.localName}), 'input')));
    },
  };
}
const boxesOf = (template) => [...drawn(template).matchAll(/<sf-(checkbox|radio|switch)\b([^>]*)>/gu)]
  .map(([, kind, rest]) => [`sf-${kind}`, /\sid="?([^\s">]+)/u.exec(rest)?.[1] ?? '']);
const twice = (ids) => ids.filter((one, at) => ids.indexOf(one) !== at);

const KEYS = ['state', 'домен', 'город', 'a.b', 'a-b'];
function table() {
  const one = new (tableClass())();
  one.renderSmartElement = (type, props) => ({strings: [`<sf-${type} id=`, ' >'], values: [props.id ?? '']});
  one.setFilterFields(KEYS.map((key) => ({key, label: key})));
  one.setTemplates({mine: {key: 'mine', label: 'Мои'}, late: {key: 'late', label: 'Просроченные'}});
  return one;
}
const cell = (one, column) => one.renderSmartElement(column.component.type, column.component.props);
const list = (one, rows = ['1', '2', '3']) => rows.map((id) => cell(one, one.getDefaultRowCell(one.getSelectColumn(), {id})));

for (const tabs of [false, true]) for (const selection of [true, false]) {
  test(`the open filter sheet has no id of the list: ${tabs ? 'with' : 'without'} the views' tabs, ${selection ? 'with' : 'without'} row selection`, () => {
    const one = table();
    one.offersFilterTemplates = () => tabs;
    const at = page();
    if (selection) at.draw(boxesOf([cell(one, one.getSelectColumn()), list(one)]));
    for (const tab of tabs ? ['templates', 'fields'] : ['fields']) {
      one._filterTab = tab;
      const sheet = boxesOf(one.renderFilterSettingsContextMenu({}, {sheet: true}));
      assert.equal(sheet.length, tab === 'fields' ? KEYS.length : one.getSortedFilterTemplates(one.getPendingFilterState()).length);
      at.draw(sheet, {first: true});
    }
    assert.deepEqual(twice(at.inputs), []);
  });
}

test('the options of a condition, the columns and «Вид» have ids of their own too', () => {
  const one = table();
  const at = page();
  at.draw(boxesOf(list(one)));
  const field = {key: 'state', filter: {}};
  const options = boxesOf(['new', 'в работе', 'закрыто'].map((value) => one.renderFilterOption(field, {value})));
  assert.equal(options.length, 3);
  at.draw(options, {first: true});
  one.getColumnItems = () => KEYS.map((key) => ({key, label: key}));
  at.draw(boxesOf(one.getColumnCheckboxItems({refPrefix: 'table-column'})), {first: true});
  at.draw(boxesOf(one.renderTableViewSettings()), {first: true});
  assert.deepEqual(twice(at.inputs), []);
});

test('a row that comes in front of the list takes no id of another row', () => {
  const one = table();
  const at = page();
  at.draw(boxesOf(list(one)));
  at.draw(boxesOf(list(one, ['0'])), {first: true});
  assert.deepEqual(twice(at.inputs), []);
});

// The renderers' boxes carry no id: the card names them before they draw themselves.
const ERROR = 'src/smart/view-properties/js/field-error.js';
const parts = {Directive: class {}, PartType: {CHILD: 2}, directive: (one) => one, OWN_ERROR_CONTROLS: ['sf-checkbox', 'sf-switch']};
const box = (inside = null) => {
  const held = {};
  return {localName: 'sf-checkbox', parentElement: {closest: () => inside}, getAttribute: (name) => held[name] ?? null, setAttribute: (name, value) => { held[name] = value; }, hasAttribute: (name) => name in held};
};

test('the boxes of a card\'s field are named by the card and the field, once, whatever stands before them', () => {
  const Named = fromSource(ERROR, 'FieldErrorDirective', parts);
  const boxId = fromSource(ERROR, 'boxId', parts);
  const [card, other] = [{}, {}];
  const draw = (name, boxes, held) => {
    const root = {querySelectorAll: () => boxes, querySelector: () => null};
    const part = {type: 2, parentNode: {querySelector: () => root}};
    const one = held ?? new Named(part);
    one.update(part, [null, {box: name}]);
    return one;
  };
  const [first, second, foreign] = [box(), box(), box({})];
  const held = draw(boxId(card, 'город'), [first, foreign]);
  const was = first.getAttribute('id');
  draw(boxId(card, 'город'), [second, first, foreign], held);
  assert.equal(first.getAttribute('id'), was);
  assert.equal(foreign.getAttribute('id'), null, 'a box inside another control is that control\'s');
  const third = box();
  draw(boxId(card, 'домен'), [third]);
  const fourth = box();
  draw(boxId(other, 'город'), [fourth]);
  const at = page();
  for (const one of [first, second, third, fourth]) at.draw([['sf-checkbox', one.getAttribute('id') ?? '']], {first: true});
  assert.deepEqual(twice(at.inputs), []);
  assert.ok([first, second, third, fourth].every((one) => one.getAttribute('id')));
});

test('a yes/no cell and «for all» of the bulk bar have ids of their own', () => {
  const one = table();
  one.cellEditable = () => true;
  one.cellPending = () => false;
  const file = 'src/smart/view-table/js/templates/default.js';
  const whole = fromSource(file, 'renderTableTemplate').toString();
  const from = whole.indexOf('    function renderCellValue(row, column) {');
  const cellValue = fromSource(file, `(context) => { ${whole.slice(from, whole.indexOf('\n    }\n', from) + 7)} return renderCellValue; }`)({component: one, size: '1'});
  const column = (key) => ({key, label: key});
  const at = page();
  const cells = boxesOf(['1', '2'].flatMap((id) => ['live', 'открыт'].map((key) => cellValue({id, [key]: true}, column(key)))));
  assert.equal(cells.length, 4);
  at.draw(cells);
  at.draw(boxesOf(cellValue({id: '0', live: false}, column('live'))), {first: true});
  const View = fromSource('src/smart/view/index.js', 'SfDataView', {HTMLElement: class {}, customElements: {get: () => null, define() {}}});
  for (const instanceId of ['sf-view-1', 'sf-view-2']) {
    const node = () => ({dataset: {}, addEventListener() {}, setAttribute() {}, removeAttribute() {}});
    const parts = ['count', 'actions', 'apply', 'for-all', 'for-all-separator', 'clear'].map((name) => ({...node(), localName: 'x', dataset: {sfBulk: name}}));
    const band = {...node(), childElementCount: 0, innerHTML: '', querySelector: node, querySelectorAll: () => parts};
    View.prototype._renderBulkBand.call({instanceId, _bulkIds: View.prototype._bulkIds, bulkBand: band, table: {getSelectedRecordIds: () => ['1']}, pagination: {actions: [{text: 'a', value: 'a'}]}, _shownTotal: String});
    at.draw(boxesOf(band.innerHTML), {first: true});
  }
  assert.equal(at.inputs.length, 7);
  assert.deepEqual(twice(at.inputs), []);
});

// The list of options was not given what is chosen (sf-view-table 1.45.26).
test('a condition with several options opened again shows the chosen ones and keeps them', () => {
  const control = fromSource('src/smart/field-renderers/index.js', 'renderMultiSelectFilterControl', {Directive: class {}, AsyncDirective: class {}, PROPERTY_TYPES: []});
  const one = new (tableClass({renderFilterField: control}))();
  const options = ['new', 'live', 'closed'].map((value) => ({value, label: value}));
  const field = {key: 'state', filter: {options}};
  one.setFilterFields([field]);
  one.set((state) => ({filter: {...state.filter, selectedTemplateKey: '', unnamed: {values: {state: {values: ['new', 'live'], operator: 'in'}}}}}));
  const chosen = () => {
    const ticks = [];
    const walk = (template) => {
      if (Array.isArray(template)) template.forEach(walk);
      else template?.values?.forEach((value, at) => (template.strings[at].endsWith('?checked=') ? ticks.push(value) : walk(value)));
    };
    walk(one.renderFilterControl(field));
    return options.filter((_option, at) => ticks[at]).map((option) => option.value);
  };
  const tick = (at, checked) => handlers(one.renderFilterControl(field), 'change', '').at(at - options.length)({target: {checked}});
  assert.deepEqual(chosen(), ['new', 'live']);
  tick(2, true);
  assert.deepEqual(chosen(), ['new', 'live', 'closed']);
  tick(0, false);
  assert.deepEqual(chosen(), ['live', 'closed']);
  assert.deepEqual(one.tempSettings.filter.values.state.values, ['live', 'closed']);
});

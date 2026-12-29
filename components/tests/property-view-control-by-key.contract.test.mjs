import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import * as decimals from '../src/smart/view-properties/js/decimal.js';
import * as money from '../src/smart/view-properties/js/money.js';
import * as requisites from '../src/smart/view-properties/js/requisites.js';
import * as rows from '../src/smart/view-properties/js/rows.js';
import {cardClass, fromSource, handlers} from './fixtures/class-harness.mjs';

// What is half typed is held by the control alone, so a control kept for its place and
// given to another field, or to another row, shows it there (sf-view-properties 1.42.17).
// Each control here is the list of keys it is drawn under.
const keyed = (key, one) => ({strings: ['', ''], values: [one], key});
const repeat = (items, keyOf, draw) => items.map((one, at) => keyed(keyOf(one, at), draw(one, at)));
function controls(one, under = [], found = []) {
  if (Array.isArray(one)) one.forEach((each, at) => controls(each, [...under, each?.key === undefined ? `at ${at}` : `key ${each.key}`], found));
  else if (one?.control) found.push([one.control, under.join('/')]);
  else if (one?.strings) one.values.forEach((each) => controls(each, each?.key === undefined || Array.isArray(each) ? under : [...under, `key ${each.key}`], found));
  return found;
}

test('a field keeps its control when the one above it goes, and gives it to no other', () => {
  const renderGroup = fromSource('src/smart/view-properties/js/templates/default.js', 'renderGroup',
    {keyed, repeat, renderFieldValue: (_context, field) => ({control: field.key}), renderEntryName: () => '', fieldError: () => ''});
  const entriesKey = {};
  const draw = (keys, configuring = false) => Object.fromEntries(controls(renderGroup({component: {}, entriesKey, configuring, openAll: true, visible: (list) => list ?? [], errors: new Map(), entryError: () => null,
    fieldChoices: () => [], groupAt: () => 0, groupCount: 1, canChangeVisibility: () => true, layerDenied: () => '', word: (key) => key},
  {key: 's'}, {key: 'g', fields: keys.map((key) => ({key}))})));
  const before = draw(['reason', 'from', 'till']);
  const after = draw(['from', 'till']);
  assert.equal(after.from, before.from);
  assert.equal(after.till, before.till);
  assert.notEqual(after.from, before.reason, 'the place of the field that went');
  assert.notEqual(draw(['paid']).paid, before.reason, 'another section');
});

test('a row taken out or moved leaves no control to the next one; a row added touches none', () => {
  const renderSetField = fromSource('src/smart/view-properties/js/set-fields.js', 'renderSetField',
    {keyed, ...decimals, ...money, ...requisites, ...rows, pageLocale: () => 'en', pageText: (_table, key) => key, renderViewField: () => null, renderEditField: (field) => ({control: field.key})});
  const node = {entriesKey: {}, requestComponentUpdate() {}};
  const field = {key: 'plan', propertyType: 'items', columns: [{key: 'day', type: 'date'}], value: [{day: '2026-01-01'}, {day: '2026-01-02'}, {day: '2026-01-03'}]};
  const draw = () => renderSetField(field, field.value, true, {setFieldValue: (_field, value) => { field.value = value; }, setFieldError() {}}, {node, size: '1'});
  const under = () => Object.fromEntries(controls(draw()));
  const press = (action, at = 0) => handlers(draw(), 'click', '')[at];
  const first = under();
  const clicks = handlers(draw(), 'click', '');
  assert.equal(clicks.length, 10, 'three for a row, and the row added');
  press('add', 9)();
  assert.equal(field.value?.length ?? 0, 4);
  assert.equal(under()['plan[1].day'], first['plan[1].day'], 'a row added');
  const added = under();
  const same = (now, then, rows_) => rows_.map((row) => now[`plan[${row}].day`] === then[`plan[${row}].day`]);
  press('remove', 5)();
  const removed = under();
  assert.deepEqual(same(removed, added, [0, 1, 2]), [true, false, false], 'the second row taken out: the first keeps its controls');
  press('down', 1)();
  const moved = under();
  assert.deepEqual(same(moved, removed, [0, 1, 2]), [false, false, true], 'the first two changed places: the third keeps its own');
  assert.equal(new Set(Object.values(moved)).size, 3);
});

// sf-view-properties 1.42.18: a refused text goes with the control it was typed in, and so
// does the hold on Save. What it said stays under the field since 1.42.27: a typed date was
// lost without a word (tests/property-view-gone-words).
test('the mistake of a half-typed date goes with its control, and holds the save while its section is shut', () => {
  const page = {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}};
  const Card = cardClass({SaveKeys, document: page, CSS: {escape: String}, versionAtLeast: () => true, fieldRefusal: () => null,
    fieldConditions: (field, values) => ({visible: field.key !== 'from' || !values.get('kind'), enabled: true})});
  const make = () => {
    const one = new Card();
    let drawnThen = null;
    Object.assign(one, {sections: [{key: 's1', groups: [{key: 'a', fields: [{key: 'kind', value: ''}, {key: 'from', value: '2026-10-14'}]}]}, {key: 's2', groups: [{key: 'b', fields: [{key: 'paid'}]}]}],
      selectedSection: 's1', record: {}, wide: true, hostPort: {version: '1.24.0'}, _readShownGroups() {}, _sectionChanged() {}, whenRendered: (done) => { drawnThen = done; }});
    Object.defineProperty(one, 'openAll', {value: true});
    one._fieldRoot = (key) => (one._fieldsOnScreen().here.some((field) => field.key === key) ? {} : null);
    const control = {localName: 'sf-input-date', isConnected: true, addEventListener() {}};
    one.askedErrors.hold('from', {control, message: 'no such date'});
    one.askedErrors.askAll = () => {};
    return {one, control, draw: () => { const done = drawnThen; drawnThen = null; done?.(); }, held: () => [...one.inputErrors.keys()]};
  };
  const turned = make();
  assert.deepEqual(turned.held(), ['from']);
  turned.one.selectSection('s2');
  turned.control.isConnected = false;
  turned.draw();
  assert.deepEqual(turned.held(), ['from'], 'its section is shut');
  turned.one.selectSection('s1');
  turned.draw();
  assert.deepEqual(turned.held(), [], 'drawn anew with the value it holds');
  assert.equal(turned.one.goneWords.get('from').words, 'no such date');
  const hidden = make();
  hidden.one.changeField({key: 'kind', value: ''}, 'x');
  hidden.control.isConnected = false;
  hidden.draw();
  assert.deepEqual(hidden.held(), [], 'hidden by its condition');
  const kept = make();
  kept.one.changeField({key: 'paid'}, '2026-01-01');
  kept.draw();
  assert.deepEqual(kept.held(), ['from'], 'still on screen');
});

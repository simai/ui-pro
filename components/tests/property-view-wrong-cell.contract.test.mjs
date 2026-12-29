import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import * as decimals from '../src/smart/view-properties/js/decimal.js';
import * as money from '../src/smart/view-properties/js/money.js';
import * as requisites from '../src/smart/view-properties/js/requisites.js';
import * as rows from '../src/smart/view-properties/js/rows.js';
import {cardClass, drawn, fromSource, handlers} from './fixtures/class-harness.mjs';

// A wrong cell of an items field holds the save wherever its row goes, and is seen
// there; with its row taken out it goes (sf-view-properties 1.42.20).
function items() {
  const edits = [];
  const said = [];
  const set = fromSource('src/smart/view-properties/js/set-fields.js', 'renderSetField', {...decimals, ...money, ...requisites, ...rows, keyed: (_key, one) => one,
    pageLocale: () => 'en', pageText: (_table, key) => key, renderViewField: () => null, fieldError: (message, {own}) => { said.push([message ?? null, own]); return ''; },
    renderEditField: (field, _value, host) => { edits.push([field.key, host]); return 'control'; }});
  const node = {entriesKey: {}, requestComponentUpdate() {}};
  const field = {key: 'plan', propertyType: 'items', columns: [{key: 'share', propertyType: 'percent'}, {key: 'phone', propertyType: 'string'}],
    value: ['10', '20', '30'].map((share) => ({share, phone: 'as it was'}))};
  let error = null;
  const draw = () => { edits.length = 0; said.length = 0; return set(field, field.value, true, {setFieldValue: (_field, value) => { field.value = value; }, setFieldError: (_field, message) => { error = message; }}, {node, size: '1'}); };
  const three = ['up', 'down', 'remove'];
  return {field, held: () => Boolean(error), text: () => drawn(draw()), said: () => { draw(); return said.map(([message, own]) => own && message); },
    share: (row, value) => { handlers(draw(), 'input', '')[row]({target: {value}}); handlers(draw(), 'focusout', '')[row]({}); },
    phone: (row, value, message) => { draw(); const host = edits.find(([key]) => key === `plan[${row}].phone`)[1]; host.setFieldError(null, message); host.setFieldValue(null, value); },
    press: (what, row) => { const all = handlers(draw(), 'click', ''); (what === 'add' ? all.at(-1) : all[row * 3 + three.indexOf(what)])(); },
    shares: () => field.value.map((row) => row.share)};
}
// Where the mistake is said: the message stands right before the path of its input.
const marked = (one) => [...one.text().matchAll(/error-message=(\S*)\s+aria-label=\S*\s+data-path=(\S+)/gu)].filter(([, message]) => message).map(([, , path]) => path);

test('a wrong share holds the save as rows are added, moved and taken out, and is seen in its row', () => {
  const one = items();
  one.share(1, '200');
  assert.deepEqual([one.held(), marked(one)], [true, ['plan[1].share']]);
  one.press('add');
  assert.deepEqual([one.held(), marked(one)], [true, ['plan[1].share']], 'a row added');
  one.press('down', 1);
  assert.deepEqual([one.held(), marked(one), one.shares()], [true, ['plan[2].share'], ['10', '30', '200', undefined]], 'moved down');
  one.press('remove', 0);
  assert.deepEqual([one.held(), marked(one), one.shares()], [true, ['plan[1].share'], ['30', '200', undefined]], 'a row above taken out');
  one.press('up', 1);
  assert.deepEqual([one.held(), marked(one)], [true, ['plan[0].share']], 'moved up');
  one.press('remove', 0);
  assert.deepEqual([one.held(), marked(one)], [false, []], 'taken out itself');
});

test('two wrong shares: the save is held until both are gone, and corrected in the new place one is right', () => {
  const one = items();
  one.share(0, '200');
  one.share(2, '300');
  one.press('remove', 0);
  assert.deepEqual([one.held(), marked(one)], [true, ['plan[1].share']]);
  one.share(1, '40');
  assert.deepEqual([one.held(), marked(one), one.shares()], [false, [], ['20', '40']]);
});

test('a phone half typed holds the save after a move and says so in its new place, until it is whole', () => {
  const one = items();
  one.phone(0, '+7 9', 'not whole');
  assert.deepEqual(one.said(), ['not whole', null, null]);
  one.press('down', 0);
  // The place draws another control, which says it (property-view-one-error).
  assert.deepEqual([one.held(), one.said()], [true, [null, 'not whole', null]]);
  one.phone(1, '+7 900 000-00-00', null);
  assert.deepEqual([one.held(), one.said()], [false, [null, null, null]]);
});

test('a refused text gone with its cell: the other wrong cell of the field goes on holding the save', () => {
  let shown = [];
  const page = {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}};
  const Card = cardClass({SaveKeys, document: page, CSS: {escape: String}, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true})});
  const one = new Card();
  let then = null;
  Object.assign(one, {sections: [{key: 's', groups: [{key: 'g', fields: [{key: 'plan', value: []}]}]}], selectedSection: 's', record: {}, wide: true, hostPort: {version: '1.24.0'}, whenRendered: (done) => { then = done; }});
  Object.defineProperty(one, 'openAll', {value: true});
  one._fieldRoot = () => ({querySelectorAll: () => shown});
  const control = (message) => ({localName: 'sf-input-date', isConnected: true, validity: {valid: false}, validationMessage: message, addEventListener() {}, contains: () => false});
  const [gone, left] = [control('no such date'), control('past its bounds')];
  one.askedErrors.hold('plan', {control: gone, message: 'no such date'});
  shown = [gone, left];
  one.changeField({key: 'plan', value: []}, [{}]);
  gone.isConnected = false;
  shown = [left];
  then();
  assert.deepEqual([...one.inputErrors], [['plan', 'past its bounds']]);
  left.isConnected = false;
  shown = [];
  one._forgetGoneEntries();
  then();
  assert.equal(one.inputErrors.size, 0);
});

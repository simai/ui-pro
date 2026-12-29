import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass} from './fixtures/class-harness.mjs';

// What a person half typed goes on holding the save where its field is not drawn, and the
// card says whose it is (sf-view-properties 1.42.22).
const Card = cardClass({SaveKeys, document: {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}}, CSS: {escape: String}, versionAtLeast: () => true,
  fieldConditions: (field, values) => ({visible: field.when !== 'no kind' || !values.get('kind'), enabled: true})});
const [KIND, FROM, PHONE] = [{key: 'kind', value: ''}, {key: 'from', label: 'Начало', value: '2026-10-14', rare: true}, {key: 'phone', label: 'Телефон', value: '', when: 'no kind'}];

// A card open in `s1`; `drawn` says which fields are on screen, `render` lets lit finish.
function open({wide}) {
  const one = new Card();
  let after = null;
  let date = {localName: 'sf-input-date', isConnected: true, validity: {valid: false}, validationMessage: 'no such date', sfFormValue: () => '', querySelectorAll: () => [], addEventListener() {}};
  Object.assign(one, {sections: [{key: 's1', groups: [{key: 'a', fields: [KIND, FROM, PHONE]}]}, {key: 's2', groups: [{key: 'b', fields: [{key: 'paid'}]}]}],
    selectedSection: 's1', phoneSection: wide ? null : 's1', record: {}, wide, hostPort: {version: '1.24.0'}, _readShownGroups() {}, _sectionChanged() {}, whenRendered: (done) => { after = done; }});
  Object.defineProperty(one, 'openAll', {value: true});
  let rare = true;
  Object.defineProperty(one, 'showRare', {get: () => rare});
  one.toggleAttribute = (_name, on) => { rare = on; };
  const drawn = () => rare && one.selectedSection === 's1' && (one.wide || one.phoneSection === 's1');
  let shown = drawn();
  one._fieldRoot = (key) => (shown && key === 'from' ? date : null);
  const render = () => {
    if (shown && !drawn()) date.isConnected = false;
    if (!shown && drawn()) date = {...date, isConnected: true, validity: {valid: true}};
    shown = drawn();
    const done = after;
    after = null;
    done?.();
  };
  const held = () => [[...one.inputErrors.keys()].join(), one._heldElsewhere?.() ?? null];
  return {one, render, held};
}
const NAMED = ['from', 'Начало: no such date'];

test('a date half typed on the phone holds the save from the list of the sections on, by its name', () => {
  const {one, render, held} = open({wide: false});
  one.closePhoneSection();
  render();
  assert.deepEqual(held(), NAMED, 'the list');
  one.openPhoneSection('s2');
  render();
  assert.deepEqual(held(), NAMED, 'another section');
  one.closePhoneSection();
  render();
  one.openPhoneSection('s1');
  render();
  assert.deepEqual(held(), ['', null], 'drawn anew with the value it holds');
});

test('on a wide screen the mistake left in another section is named too, and one in sight is not', () => {
  const {one, render, held} = open({wide: true});
  one._askFields();
  assert.deepEqual(held(), ['from', null], 'it says it itself');
  one.selectSection('s2');
  render();
  assert.deepEqual(held(), NAMED);
});

test('a window made as narrow as a phone shows the list of the sections, and what was half typed holds the save', () => {
  const {one, render, held} = open({wide: true});
  one._widthChanged(false);
  render();
  assert.deepEqual(held(), NAMED);
  one._widthChanged(true);
  render();
  assert.deepEqual(held(), ['', null], 'drawn anew with the value it holds');
});

test('«Hide rare fields» over a rare date half typed: it holds the save by its name until it is shown again', () => {
  const {one, render, held} = open({wide: true});
  one.toggleShowRare();
  render();
  assert.deepEqual(held(), NAMED);
  one._askFields();
  assert.deepEqual(held(), NAMED, 'asked again by Save');
  one.toggleShowRare();
  render();
  assert.deepEqual(held(), ['', null], 'drawn anew with the value it holds');
});

test('a phone half typed and hidden by its condition holds no save, and holds it again when it is back', async () => {
  const {one} = open({wide: true});
  const sent = [];
  one._fieldRoot = () => null;
  one._raiseSave = async (intent, {values}) => { sent.push([intent, values]); return null; };
  one.reportFieldError(PHONE, 'not whole');
  one.changeField(PHONE, '+7 9');
  assert.equal((await one.saveAll())?.reason, 'input_invalid');
  one.changeField(KIND, 'x');
  await one.saveAll();
  assert.deepEqual(sent, [['record.save', {kind: 'x'}]], 'hidden: neither sent nor in the way');
  one.changeField(KIND, 'y');
  one.changeField(KIND, '');
  one.changeField(FROM, '2026-10-15');
  assert.deepEqual([(await one.saveAll())?.errors, one.changed.get('phone'), sent.length], [{phone: 'not whole'}, '+7 9', 1], 'back with its text and its reason');
  one.selectSection('s2');
  assert.deepEqual([(await one.saveAll())?.errors, one._heldElsewhere(), sent.length], [{phone: 'not whole'}, 'Телефон: not whole', 1], 'only in another section');
  one.changeField(KIND, 'x');
  assert.equal(one._heldElsewhere(), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass} from './fixtures/class-harness.mjs';

// A mistake once said stays until the value is right: another section and back, or the rare
// fields hidden and shown again, draw the field anew, and a control judges its value only as
// it draws itself. Asked before that it refused nothing, and the mark of a number over its
// maximum was gone with the held save (sf-view-properties 1.42.25).
const Card = cardClass({SaveKeys, document: {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}}, CSS: {escape: String}, versionAtLeast: () => true,
  fieldConditions: () => ({visible: true, enabled: true})});
const later = () => new Promise((done) => { setTimeout(done, 0); });

// What a control of each kind says of the value it is given, once it is drawn. `typed` is the
// value the card holds; a half-typed date writes none, so its new control has the stored one.
const KINDS = {
  'a number over its maximum': {tag: 'sf-input-quantity', typed: 500, right: 50, says: (value) => (value > 100 ? 'at most 100' : '')},
  'a date before the first one': {tag: 'sf-input-date', typed: '1999-01-01', right: '2026-01-01', says: (value) => (value < '2000' ? 'too early' : '')},
  'an address of a wrong form': {tag: 'sf-input', typed: 'no-at-sign', right: 'a@b.c', says: (value) => (value.includes('@') ? '' : 'not an address')},
};
const WAYS = {
  'another tab and back': [{wide: true}, (one) => one.selectSection('s2'), (one) => one.selectSection('s1')],
  'the phone\'s list of the sections and back': [{wide: false}, (one) => one.closePhoneSection(), (one) => one.openPhoneSection('s1')],
  'the phone\'s other section and back': [{wide: false}, (one) => { one.closePhoneSection(); one.openPhoneSection('s2'); }, (one) => { one.closePhoneSection(); one.openPhoneSection('s1'); }],
  'the rare fields hidden and shown again': [{wide: true}, (one) => one.toggleShowRare?.(), (one) => one.toggleShowRare?.()],
};

function open({wide}, {tag, says}) {
  const field = {key: 'one', label: 'One', value: '', rare: true};
  const one = new Card();
  const after = [];
  const waiting = [];
  Object.assign(one, {sections: [{key: 's1', groups: [{key: 'a', fields: [field]}]}, {key: 's2', groups: [{key: 'b', fields: [{key: 'two'}]}]}],
    selectedSection: 's1', phoneSection: wide ? null : 's1', record: {}, wide, hostPort: {version: '1.24.0'}, _readShownGroups() {}, _sectionChanged() {}, whenRendered: (done) => { after.push(done); }});
  Object.defineProperty(one, 'openAll', {value: true});
  let rare = true;
  Object.defineProperty(one, 'showRare', {get: () => rare});
  one.toggleAttribute = (_name, on) => { rare = on; };
  const control = (isRendered) => ({localName: tag, isConnected: true, isRendered, querySelectorAll: () => [], addEventListener() {},
    // A value typed is judged at once, drawn or not.
    get said() { return this.isRendered || this.typed ? says(one.changed.get('one') ?? 0) : ''; },
    get validity() { return {valid: !this.said}; }, get validationMessage() { return this.said; }, sfFormValue: () => String(one.changed.get('one') ?? ''),
    whenRendered(done) { waiting.push(done); }});
  let drawn = control(true);
  one._fieldRoot = (key) => (key === 'one' ? drawn : null);
  // The card draws first; the controls in it draw themselves after.
  const render = async ({stuck = false} = {}) => {
    const shown = rare && one.selectedSection === 's1' && (one.wide || one.phoneSection === 's1');
    if (!shown && drawn) { drawn.isConnected = false; drawn = null; }
    if (shown && !drawn) drawn = control(false);
    for (const done of after.splice(0)) done();
    const between = one.inputErrors.get('one') ?? null;
    if (drawn && !stuck) drawn.isRendered = true;
    if (!stuck) for (const done of waiting.splice(0)) done();
    await later();
    return between;
  };
  return {one, field, render, control: () => drawn, lose: () => { drawn = {localName: tag, isConnected: true, querySelectorAll: () => []}; }, shows: () => one.templateContext().errors.get('one') ?? null};
}

for (const [way, [size, away, back]] of Object.entries(WAYS)) for (const [name, kind] of Object.entries(KINDS)) {
  test(`${name}, ${way}: the mistake stands until the value is right`, async () => {
    const {one, field, render, shows} = open(size, kind);
    one.createTemplateContext = (context) => context;
    const said = kind.says(kind.typed);
    one._typeField(field, kind.typed);
    assert.equal(shows(), null, 'nothing is said early');
    away(one);
    await render();
    assert.equal((await one.saveAll())?.reason, 'input_invalid');
    assert.equal(one.conflict, `One: ${said}`, 'named at Save');
    back(one);
    assert.equal(await render(), said, 'before the control has drawn itself');
    assert.equal(shows(), said, 'at the field');
    one._typeField(field, kind.right);
    assert.equal(shows(), null, 'right');
  });
}

test('what the host refused, a value it asks for too, stays at the field the same way', async () => {
  for (const [way, [size, away, back]] of Object.entries(WAYS)) {
    const {one, field, render, shows} = open(size, {tag: 'sf-input', says: () => ''});
    one.createTemplateContext = (context) => context;
    one.changeField(field, 'x');
    one._takeRefusal({answer: 'refused', errors: {one: 'fill it in'}});
    away(one);
    await render();
    back(one);
    await render();
    assert.equal(shows(), 'fill it in', way);
    one.changeField(field, 'y');
    assert.equal(shows(), null);
  }
});

test('a phone half typed stays at the field the same way', async () => {
  for (const [way, [size, away, back]] of Object.entries(WAYS)) {
    const {one, field, render, shows} = open(size, {tag: 'sf-input', says: () => ''});
    one.createTemplateContext = (context) => context;
    one.reportFieldError(field, 'not whole');
    one._typeField(field, '+7 9');
    away(one);
    await render();
    back(one);
    await render();
    assert.equal(shows(), 'not whole', way);
  }
});

test('the wait of a control for a record that is gone says nothing of the next one', async () => {
  const {one, field, render, shows} = open({wide: true}, KINDS['a number over its maximum']);
  one.createTemplateContext = (context) => context;
  one.changeField(field, 500);
  one.selectSection('s2');
  await render();
  one.selectSection('s1');
  one.whenRendered = () => {};
  one._clearInputs();
  one.changed.clear();
  await render();
  assert.equal(shows(), null);
});

// sf-view-properties 1.42.26.
const NUMBER = KINDS['a number over its maximum'];
const [TAB, AWAY, BACK] = WAYS['another tab and back'];
async function awayWithMistake() {
  const card = open(TAB, NUMBER);
  card.one.createTemplateContext = (context) => context;
  card.one._typeField(card.field, 500);
  AWAY(card.one);
  await card.render();
  await card.one.saveAll();
  assert.equal(card.shows(), 'at most 100');
  return card;
}

test('a control that never finishes drawing keeps the mistake, and it is typed right or left all the same', async () => {
  const {one, field, render, shows, control} = await awayWithMistake();
  BACK(one);
  await render({stuck: true});
  assert.equal(shows(), 'at most 100');
  assert.equal((await one.saveAll())?.reason, 'input_invalid');
  AWAY(one);
  await render({stuck: true});
  assert.equal(one.selectedSection, 's2', 'left');
  BACK(one);
  await render({stuck: true});
  control().typed = true;
  one._typeField(field, 700);
  assert.equal(shows(), 'at most 100', 'typed wrong again');
  one._typeField(field, 50);
  assert.equal(shows(), null, 'typed right');
});

test('a control whose component did not load keeps the mistake', async () => {
  const {one, field, render, shows, lose} = await awayWithMistake();
  BACK(one);
  lose();
  await render({stuck: true});
  assert.equal(shows(), 'at most 100');
  assert.equal((await one.saveAll())?.reason, 'input_invalid');
  one._clearInputs();
  assert.equal(shows(), null, 'cancelled');
});

test('a value the page gives while the section is away lets its mistake go; what a control sends as it goes does not', async () => {
  const {one, field, shows} = await awayWithMistake();
  one.changeField(field, 500);
  assert.equal(shows(), 'at most 100', 'the same value');
  one._typeField(field, 501);
  assert.equal(shows(), 'at most 100', 'sent late by a control');
  one.changeField(field, 50);
  assert.equal(shows(), null);
  const phone = open(TAB, {tag: 'sf-input', says: () => ''});
  phone.one.createTemplateContext = (context) => context;
  phone.one.reportFieldError(phone.field, 'not whole');
  phone.one._typeField(phone.field, '+7 9');
  AWAY(phone.one);
  await phone.render();
  phone.one.changeField(phone.field, '+7 900 000-00-00');
  assert.equal(phone.shows(), null, 'a phone');
});

test('a value the page gives to a field on screen is judged once the control has it', async () => {
  const {one, field, render, shows, control} = await awayWithMistake();
  BACK(one);
  await render();
  let has = 500;
  Object.defineProperty(control(), 'said', {get: () => NUMBER.says(has)});
  one.changeField(field, 50);
  assert.equal(shows(), 'at most 100');
  has = 50;
  await render();
  assert.equal(shows(), null);
});

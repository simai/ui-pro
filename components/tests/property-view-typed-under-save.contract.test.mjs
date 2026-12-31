import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {FieldAsking} from '../src/smart/view-properties/js/field-validity.js';
import {cardClass, fromSource} from './fixtures/class-harness.mjs';

// What is typed while a save is on its way (2026-12-29): the answer brings another value
// of the field, and the text its control refused, or that is half typed, stays in it.
// After the View set's sf-view-properties 1.47.32, 1.47.34 and 1.47.36; Pro has no form edit.
const page = {activeElement: null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}};
globalThis.document = page;
let nextFrame = null;
const Card = cardClass({requestAnimationFrame: (call) => nextFrame?.(call), SaveKeys, FieldAsking, CSS: {escape: String}, document: page, versionAtLeast: () => true, fieldConditions: (field, values) => ({visible: !(field?.when?.visible === 'no due' && values.get('due')), enabled: field?.when?.enabled !== 'off' && !(field?.when?.enabled === 'no due' && values.get('due'))}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const draw = fromSource('src/smart/view-properties/js/field-value.js', 'renderFieldValue', {renderSetField: () => null,
  renderEditField: (field, value, host) => ({field, value, host})});
const settle = async () => { for (let turn = 0; turn < 10; turn += 1) await new Promise((next) => { setTimeout(next, 0); }); };
const OLD = '2026-10-14';
const NEW = '2026-11-05';
const record = (id, day) => ({record_id: id, revision: `${id}-${day}`, actions: ['record.edit'],
  sections: [{key: 's', groups: [{key: 'g', fields: [{key: 'name', value: 'A name'}, {key: 'day', value: day}, {key: 'due', value: day}]}]}]});

// As sf-input-date takes it: a refused text is the control's own and sends nothing, a value
// drawn anew takes its place, a text of the value it holds is said to nobody.
class Day {
  constructor(card, key) { Object.assign(this, {card, key, localName: 'sf-input-date', isConnected: true, willValidate: true, text: null, heard: []}); }
  addEventListener(type, call) { if (type === 'change') this.heard.push(call); }
  removeEventListener() {}
  hasAttribute() { return false; }
  setAttribute() {}
  querySelectorAll() { return []; }
  contains(node) { return node === this; }
  drawn() {
    const at = this.card._fieldAt(this.key);
    if (!at) return;
    const one = draw({component: this.card, changed: this.card.changed}, at, true);
    this.field = one.field;
    this.host = one.host;
    if ((one.value ?? '') !== this.value) { this.value = one.value ?? ''; this.text = null; }
  }
  get validity() { return {valid: this.text === null, badInput: this.text !== null}; }
  get validationMessage() { return this.text === null ? '' : `not a date: ${this.text}`; }
  sfFormValue() { return this.text === null ? this.value : null; }
  get shown() { return this.text ?? this.value; }
  type(text) {
    if (/^\d{4}-\d\d-\d\d$/u.test(text) || text === '') {
      const told = text !== this.value;
      this.text = null;
      this.value = text;
      if (told) this.host.setFieldValue(this.field, text || null);
    } else this.text = text;
    for (const call of this.heard) call({target: this});
  }
}

function card(mode) {
  const one = new Card();
  one.contains = () => true;
  one.whenRendered = (call) => call?.();
  one.dispatchEvent = () => true;
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  const first = mode === 'create' ? null : OLD;
  one.setAttribute('mode', mode === 'group' ? 'auto' : mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  Object.assign(one, {record: record(mode === 'create' ? null : 'r1', first), sections: record('r1', first).sections});
  one.sent = [];
  one.waits = [];
  one.hostPort = {version: '1.25.0', capabilities: [], raise(intent, payload) {
    one.sent.push([intent, structuredClone(payload.values)]);
    return new Promise((next) => { one.waits.push(next); });
  }};
  if (mode === 'group') one.editGroup('s', 'g');
  one.controls = {day: new Day(one, 'day'), due: new Day(one, 'due')};
  one._fieldRoot = (key) => (one.controls[key]?.isConnected ? one.controls[key] : null);
  one.render = () => Object.values(one.controls).forEach((control) => control.isConnected && control.drawn());
  // Drawn once the call is over, as a component is.
  one.requestComponentUpdate = () => { queueMicrotask(one.render); };
  one.enter = (key, value) => one.changeField(one._fieldAt(key), value);
  one.render();
  return one;
}
const MODES = ['edit', 'group', 'create'];
const save = (one) => (one.editing ? one.saveGroup() : one.saveAll());
const answer = async (one, given) => { one.waits.shift()(given); await settle(); one.render(); };
const applied = (mode, day = NEW) => ({answer: 'applied', ...(mode === 'create' ? {record_id: 'r9'} : {}), record: record(mode === 'create' ? 'r9' : 'r1', day)});
async function under(mode, typed, given = applied(mode)) {
  const one = card(mode);
  one.enter('name', 'Another');
  save(one);
  await settle();
  typed?.(one.controls.day, one);
  await answer(one, given);
  return one;
}
const values = (one) => one.sent.at(-1)[1];

for (const mode of MODES) {
  test(`${mode}: a text half typed stays, the field beside takes the answer`, async () => {
    const one = await under(mode, (day) => day.type('31.1'));
    assert.deepEqual([one.controls.day.shown, one.inputErrors.get('day')], ['31.1', 'not a date: 31.1']);
    assert.deepEqual([one.controls.due.shown, one.inputErrors.has('due')], [NEW, false]);
    assert.equal(one._fieldAt('day').value, NEW, 'the record holds the answer');
    assert.equal(one.changed.has('day'), false, 'it is no entry');
    one.controls.day.type('2026-12-31');
    await settle();
    assert.deepEqual([one.controls.day.shown, one.inputErrors.size, one.changed.get('day')], ['2026-12-31', 0, '2026-12-31']);
    save(one);
    await settle();
    assert.deepEqual(values(one), {day: '2026-12-31'});
  });

  test(`${mode}: from now on a change is counted from what the server holds`, async () => {
    const back = await under(mode, (day) => day.type('31.1'));
    back.controls.day.type(NEW);
    await settle();
    assert.deepEqual([back.controls.day.shown, back.changed.size, back.inputErrors.size], [NEW, 0, 0], 'the value of the answer is no change');
    const old = await under(mode, (day) => day.type('31.1'));
    old.controls.day.type(mode === 'create' ? '' : OLD);
    await settle();
    assert.deepEqual([old.controls.day.shown, old.changed.get('day'), old.inputErrors.size], [mode === 'create' ? '' : OLD, mode === 'create' ? null : OLD, 0], 'the value before it is');
  });

  test(`${mode}: the control gone, the field shows what the server holds`, async () => {
    const one = await under(mode, (day) => day.type('31.1'));
    one.controls.day.isConnected = false;
    one._forgetGoneEntries();
    one.controls.day = new Day(one, 'day');
    one._forgetGoneEntries();
    one.render();
    assert.deepEqual([one.controls.day.shown, one.changed.size, one.inputErrors.size], [NEW, 0, 0]);
  });

  test(`${mode}: the same day answered, a day typed whole, a field not touched`, async () => {
    const same = await under(mode, (day) => day.type('31.1'), applied(mode, mode === 'create' ? null : OLD));
    assert.deepEqual([same.controls.day.shown, same.changed.size], ['31.1', 0]);
    const whole = await under(mode, (day) => day.type('2026-12-31'));
    assert.deepEqual([whole.controls.day.shown, whole.changed.get('day')], ['2026-12-31', '2026-12-31']);
    const none = await under(mode);
    assert.deepEqual([none.controls.day.shown, none.inputErrors.size, none.changed.size], [NEW, 0, 0]);
  });
}

// The person is still in the field when the answer comes.
function typing(one, text, key = 'day') {
  const day = one.controls[key];
  const box = {value: text, isConnected: true, matches: () => true, focus() { page.activeElement = box; }, blur() {
    page.activeElement = null;
    one._onTyped?.({type: 'change', composedPath: () => [box, day]});
    day.type(box.value);
  }};
  page.activeElement = box;
  one.typed = (next) => { box.value = next; one._onTyped?.({type: 'input', composedPath: () => [box, day]}); };
  one.typed(text);
  return box;
}
for (const mode of MODES) test(`${mode}: an answer marks nothing under the hands of the person`, async () => {
  try {
    for (const [end, value, changed] of [['31.12', undefined, 0], ['2026-12-31', '2026-12-31', 1], [NEW, undefined, 0], [mode === 'create' ? '' : OLD, mode === 'create' ? null : OLD, 1]]) {
      let box;
      const one = await under(mode, (_day, at) => { box = typing(at, '31.1'); });
      const {day, due} = one.controls;
      assert.deepEqual([page.activeElement === box, day.text, one.inputErrors.size, one.changed.size], [true, null, 0, 0], 'not left, no mistake');
      assert.deepEqual([day.value, due.shown, one.openAll || Boolean(one.editing)], [mode === 'create' ? '' : OLD, NEW, true], 'not drawn anew, the edit is open');
      one.typed(end);
      box.blur();
      await settle();
      const wrong = end === '31.12';
      assert.deepEqual([day.shown, one.inputErrors.get('day'), one.changed.get('day'), one.changed.size], [end, wrong ? 'not a date: 31.12' : undefined, value, changed], end);
    }
  } finally { page.activeElement = null; }
});

test('a day sent, and another half typed over it', async () => {
  for (const mode of MODES) {
    const one = card(mode);
    one.controls.day.type('2026-12-01');
    save(one);
    await settle();
    one.controls.day.type('31.1');
    await answer(one, applied(mode));
    assert.deepEqual([one.controls.day.shown, one.changed.size, one._fieldAt('day').value], ['31.1', 0, NEW], mode);
  }
});

test('a second answer: the text still stays', async () => {
  const one = await under('edit', (day) => day.type('31.1'));
  one.controls.day.type(NEW);
  await settle();
  one.enter('name', 'A third');
  save(one);
  await settle();
  one.controls.day.type('5.');
  await answer(one, applied('edit', '2026-11-20'));
  assert.deepEqual([one.controls.day.shown, one.inputErrors.get('day'), one.controls.due.shown], ['5.', 'not a date: 5.', '2026-11-20']);
});

test('a create answered with its number alone: the text stays through the read', async () => {
  const one = await under('create', (day) => day.type('31.1'), {answer: 'applied', record_id: 'r9'});
  await answer(one, {answer: 'applied', record: record('r9', NEW)});
  assert.deepEqual([one.controls.day.shown, one.inputErrors.get('day'), one._fieldAt('day').value], ['31.1', 'not a date: 31.1', NEW]);
});

test('a conflict read again leaves the text as well', async () => {
  for (const mode of MODES.slice(0, 2)) {
    const one = await under(mode, (day) => day.type('31.1'), {answer: 'conflict'});
    await answer(one, {answer: 'applied', record: record('r1', NEW)});
    assert.deepEqual([one.controls.day.shown, one.inputErrors.get('day'), one.controls.due.shown], ['31.1', 'not a date: 31.1', NEW], mode);
  }
});

test('a field of rows: the rows stay as they are under a cell half typed', async () => {
  const rows = (day) => [{day}, {day}];
  const with_ = (day) => { const one = applied('edit', day); one.record.sections[0].groups[0].fields[1].value = rows(day); return one; };
  const one = card('edit');
  one._fieldAt('day').value = rows(OLD);
  one.controls.day.drawn();
  one.enter('name', 'Another');
  save(one);
  await settle();
  one.controls.day.text = '31.1';
  await answer(one, with_(NEW));
  assert.deepEqual([one.controls.day.shown, one.controls.day.value, one._fieldAt('day').value], ['31.1', rows(OLD), rows(NEW)]);
});

// The number with steppers says each letter itself, from its own node after the
// box's event, says its text once it is left and selects all of it once it is entered.
class Steps extends Day {
  constructor(card, key) { super(card, key); this.localName = 'sf-input-quantity'; this.left = 0; }
  get validity() { return {valid: true, badInput: false}; }
  contains(node) { return node === this || node === this.box; }
  hear(type, from) { this.card._onTyped?.({type, composedPath: () => (from === this.box ? [this.box, this] : [this])}); }
  // What the box shows after a render, with what a person sees of the caret.
  enter() {
    const steps = this;
    this.box = {isConnected: true, all: false, matches: () => true, focus() { page.activeElement = this; this.all = true; },
      blur() { page.activeElement = null; steps.left += 1; steps.hear('focusout', this); }};
    this.box.focus();
    this.box.all = false;
  }
  press(letter) {
    const text = this.box.all ? letter : `${this.shown}${letter}`;
    this.box.all = false;
    this.hear('input', this.box);
    this.tell(text);
  }
  tell(text) {
    this.hear('input', this);
    this.value = text;
    this.host.setFieldValue(this.field, Number(text));
  }
}
const steps = (mode) => {
  const one = card(mode);
  one._fieldAt('day').value = null;
  one.controls.day = new Steps(one, 'day');
  one.render();
  one.enter('name', 'Another');
  save(one);
  one.controls.day.enter();
  return one;
};
for (const mode of MODES) test(`${mode}: an answer leaves the number being typed where it is`, async () => {
  try {
    const one = steps(mode);
    await settle();
    const {day} = one.controls;
    day.press('1');
    await answer(one, applied(mode, null));
    assert.deepEqual([page.activeElement === day.box, day.left, day.box.all], [true, 0, false], 'not left, nothing selected');
    day.press('2');
    await settle();
    assert.deepEqual([Number(day.shown), one.changed.get('day')], [12, 12]);
    // The arrows of the keyboard say the value from the control alone, and that it changed.
    save(one);
    await settle();
    day.tell('13');
    day.hear('change', day);
    await answer(one, applied(mode, 12));
    assert.deepEqual([page.activeElement === day.box, day.left, day.box.all, one.changed.get('day')], [true, 0, false, 13]);
  } finally { page.activeElement = null; }
});

test('another view opens: the number and the day being typed stay where they are', async () => {
  try {
    for (const key of ['number', 'day']) {
      const one = card('group');
      const views = ['a', 'b'].map((id) => ({id, label: id}));
      Object.assign(one, {record: {...one.record, view: {profiles: views, profile: 'a'}}, view: {profiles: views, profile: 'a'}});
      one._chooseView('b');
      await settle();
      if (key === 'number') { one._fieldAt('day').value = null; one.controls.day = new Steps(one, 'day'); one.render(); one.controls.day.enter(); one.controls.day.press('1'); }
      const box = key === 'number' ? one.controls.day.box : typing(one, '31.1');
      await answer(one, {answer: 'applied', record: {...record('r1', key === 'number' ? null : OLD), view: {profiles: views, profile: 'b'}}});
      assert.deepEqual([page.activeElement === box, box.all ?? false, one.inputErrors.size, Boolean(one.editing)], [true, false, 0, true], key);
      if (key === 'number') { one.controls.day.press('2'); assert.equal(one.changed.get('day'), 12); }
    }
  } finally { page.activeElement = null; }
});

test('a number sent as it is, and written otherwise by the server, is no change once it is left', async () => {
  try {
    const one = steps('edit');
    await settle();
    one.controls.day.press('1');
    await answer(one, applied('edit', null));
    save(one);
    await settle();
    await answer(one, applied('edit', 5));
    one.controls.day.box.blur();
    await settle();
    assert.deepEqual([one.changed.size, one.controls.day.shown, one._fieldAt('day').value], [0, 5, 5]);
  } finally { page.activeElement = null; }
});

test('a field only entered during the save is not left and entered again', async () => {
  try {
    const one = steps('edit');
    await settle();
    await answer(one, applied('edit', 7));
    const {day} = one.controls;
    assert.deepEqual([page.activeElement === day.box, day.left, day.shown, one.changed.size], [true, 0, 7, 0]);
  } finally { page.activeElement = null; }
});

// A host that reads by group (group-load) is asked for the group after a conflict.
async function readsGroup(mode) {
  const one = card(mode);
  one.hostPort.capabilities = ['group-load'];
  one._shownGroups = () => [{section: 's', group: 'g'}];
  one.groupReads.set('g', one.revision);
  one.enter('name', 'Another');
  save(one);
  await settle();
  one.waits.shift()({answer: 'conflict', revision: '2'});
  await settle();
  assert.equal(one.sent.at(-1)[0], 'group.load');
  return one;
}
for (const mode of ['edit', 'group']) test(`${mode}: a text typed while the group is read after a conflict stays`, async () => {
  try {
    const left = await readsGroup(mode);
    left.controls.day.type('31.1');
    await answer(left, {answer: 'applied', revision: '2', record: record('r1', NEW)});
    assert.deepEqual([left.controls.day.shown, left.inputErrors.get('day'), left.controls.due.shown, left._fieldAt('day').value], ['31.1', 'not a date: 31.1', NEW, NEW]);
    const one = await readsGroup(mode);
    const box = typing(one, '31.1');
    await answer(one, {answer: 'applied', revision: '2', record: record('r1', NEW)});
    assert.deepEqual([page.activeElement === box, one.controls.day.value, one.inputErrors.size], [true, OLD, 0], 'not left, not drawn anew');
    box.blur();
    await settle();
    assert.deepEqual([one.controls.day.shown, one.inputErrors.get('day')], ['31.1', 'not a date: 31.1']);
  } finally { page.activeElement = null; }
});

test('a field of rows, two cells half typed, the first put back: a second answer leaves the other', async () => {
  const rows = (day) => [{day}, {day}];
  const given = (day) => { const it = applied('edit', day); it.record.sections[0].groups[0].fields[1].value = rows(day); return it; };
  for (const typed of [false, true]) {
    const one = card('edit');
    one._fieldAt('day').value = rows(OLD);
    one.controls.day.drawn();
    one.enter('name', 'Another');
    save(one);
    await settle();
    one.controls.day.text = '31.1';
    await answer(one, given(NEW));
    // The other cell of the same rows holds the text now, left or being typed.
    const second = Object.assign(new Day(one, 'day'), {value: OLD, text: '5.'});
    if (typed) {
      one.controls.day = second;
      typing(one, '5.');
      one._leaveTyped();
    } else {
      one.askedErrors.hold('day', {control: second, message: 'not a date: 5.'});
      one._keepStanding();
    }
    assert.deepEqual([one.standing.get('day').control === second, one.standingValue(one._fieldAt('day'))], [true, rows(OLD)]);
    page.activeElement = null;
  }
});

// The control is held here longer than a page holds it: drawn anew, a closed date is a text.
test('a field the answer closes is drawn with the record\'s value at once, and nothing of it is sent', async () => {
  for (const mode of MODES) for (const closed of ['readonly', 'off']) {
    const one = card(mode);
    one.enter('name', 'Another');
    save(one);
    await settle();
    one.controls.day.type('31.1');
    const given = applied(mode);
    if (closed === 'readonly') given.record.sections[0].groups[0].fields[1].readonly = true;
    else given.record.sections[0].groups[0].fields[1].when = {enabled: 'off'};
    await answer(one, given);
    const field = one._fieldAt('day');
    assert.equal(one.standingValue(one.conditionedField(field)), NEW, `${mode} ${closed}`);
    assert.equal(one.standingValue(field), NEW, `${mode} ${closed}: asked with the host's own field`);
    // Put back to what it held, with the control on the page still.
    one.controls.day.text = null;
    one.askedErrors.hold('day', null);
    one._settleStanding();
    assert.deepEqual([one.changed.size, one.inputErrors.size], [0, 0], `${mode} ${closed}`);
  }
});

// The one way a page has to it: the change of a date beside turns the field off and is asked
// about in the same turn, by Escape, before the card is drawn anew. The field was empty.
for (const part of ['enabled', 'visible']) test(`a field ${part === 'enabled' ? 'turned off' : 'hidden'} by a date typed beside it sends nothing, then or once it is back`, async () => {
  try {
    for (const mode of ['edit', 'group']) for (const cleared of [false, true]) {
      const one = card(mode);
      one._fieldAt('day').value = null;
      one.controls.day.drawn();
      one.enter('name', 'Another');
      save(one);
      await settle();
      one.controls.day.type('31.1');
      const given = applied(mode);
      given.record.sections[0].groups[0].fields[1].when = {[part]: 'no due'};
      given.record.sections[0].groups[0].fields[2].value = null;
      await answer(one, given);
      assert.deepEqual([one.controls.day.shown, one._fieldAt('day').value], ['31.1', NEW]);
      typing(one, '2026-12-31', 'due');
      one._commitFocusedEntry();
      assert.deepEqual([...one.changed], [['due', '2026-12-31']], mode);
      // Drawn anew without its control; the date beside is taken back before any save.
      if (cleared) {
        one.controls.day.isConnected = false;
        one.enter('due', null);
        assert.deepEqual([[...one.changed], one.standingValue(one._fieldAt('day'))], [[], NEW], mode);
        one.enter('name', 'A third');
      }
      save(one);
      await settle();
      assert.deepEqual(values(one), cleared ? {name: 'A third'} : {due: '2026-12-31'}, mode);
    }
  } finally { page.activeElement = null; }
});

// Larena, hidden date on 1.29.1 (2026-12-30): the day held before is not empty, and the save may be
// the one that puts the inherited value back (a tick of its own the answer has no more). The
// neighbour closes the field and is taken back: the day of the answer, never the one before it,
// which 1.47.1 wrote among the entries under a text not taken.
// The number says its text itself (setFieldError): a text not taken there is an entry.
// Drawn as text (a field turned off or read only): its place is on the page, its control is not.
function asText(one) {
  one.controls.day.isConnected = false;
  const rootOf = one._fieldRoot;
  one._fieldRoot = (key) => rootOf(key) ?? (key === 'day' ? {isConnected: true, contains: () => false, querySelectorAll: () => [], addEventListener() {}, hasAttribute: () => true} : null);
}
class Num extends Day {
  get validity() { return {valid: true, badInput: false}; }
  type(text) {
    this.value = text;
    this.host.setFieldError(this.field, /^\d*$/u.test(text) ? null : `not a number: ${text}`);
    this.host.setFieldValue(this.field, text);
  }
}
for (const mode of ['edit', 'group']) for (const part of ['visible', 'enabled']) for (const reset of [false, true]) for (const text of ['31.1', 'number', null]) {
  test(`${mode}: ${reset ? 'the inherited value put back' : 'another field'} saved, ${text ?? 'nothing'} typed meanwhile, the neighbour makes it not ${part} and is taken back`, async () => {
    const number = text === 'number';
    const [OWN, SERVER, WORDS] = number ? ['3', '7', '5x'] : [OLD, NEW, text];
    const one = card(mode);
    const {fields} = one.record.sections[0].groups[0];
    for (const list of [fields, one.sections[0].groups[0].fields]) {
      list[1].value = OWN;
      list[2].value = null;
      list[1].when = {[part]: 'no due'};
      if (reset && !list.some(({key}) => key === 'day:reset')) list.push({key: 'day:reset', value: false});
    }
    if (number) one.controls.day = new Num(one, 'day');
    one.render();
    assert.equal(one.controls.day.shown, OWN, 'the scene tries nothing');
    one.enter(reset ? 'day:reset' : 'name', reset ? true : 'Another');
    save(one);
    await settle();
    if (text) one.controls.day.type(WORDS);
    const given = applied(mode);
    Object.assign(given.record.sections[0].groups[0].fields[1], {value: SERVER, when: {[part]: 'no due'}});
    given.record.sections[0].groups[0].fields[2].value = null;
    await answer(one, given);
    assert.equal(one.controls.day.shown, text ? WORDS : SERVER);
    if (one.editing === null && !one.openAll) one.editGroup('s', 'g');
    // Closed: hidden, or turned off and drawn as text. Its control is off the page either way.
    one.enter('due', '2026-12-31');
    if (part === 'visible') one.controls.day.isConnected = false;
    else asText(one);
    await settle();
    one._forgetGoneEntries();
    await settle();
    one.enter('due', null);
    one.controls.day = new (number ? Num : Day)(one, 'day');
    await settle();
    one._forgetGoneEntries(); // as after the draw, which whenRendered waits for
    await settle();
    assert.equal(one.controls.day.shown, number ? WORDS : SERVER, 'the day of the answer is back');
    assert.deepEqual([...one.changed], number ? [['day', WORDS]] : [], 'and nothing is an entry');
    assert.equal(one.inputErrors.size, number ? 1 : 0, 'no words under a right value');
    if (number) one.controls.day.type(SERVER);
    one.enter('name', 'A third');
    save(one);
    await settle();
    assert.deepEqual(values(one), {name: 'A third'});
  });
}

test('a field one answer closes and the next opens again holds the day of the last', async () => {
  for (const mode of MODES.filter((one) => one !== 'create')) {
    const one = card(mode);
    one.enter('name', 'Another');
    save(one);
    await settle();
    one.controls.day.type('31.1');
    // Something typed meanwhile keeps the edit open.
    one.enter('name', 'A third');
    const given = applied(mode);
    given.record.sections[0].groups[0].fields[1].readonly = true;
    await answer(one, given);
    asText(one);
    one._forgetGoneEntries();
    await settle();
    save(one);
    await settle();
    one.enter('name', 'A fourth');
    one.controls.day = new Day(one, 'day');
    await answer(one, applied(mode, '2026-11-20'));
    assert.deepEqual([one.controls.day.shown, [...one.changed]], ['2026-11-20', [['name', 'A fourth']]], mode);
  }
});

// 1.42.42: the fields are drawn anew with nothing pressed. The text a field did not take, or one
// not left yet, was lost without a word.
function inPanel(size) {
  const one = card('edit');
  Object.assign(one, {wide: true, panelContent: () => one, _widenedPanelWidth: () => 900});
  Object.defineProperty(one, 'panel', {value: true});
  one.attributes.set('panel-size', size);
  one._drawnSectionsLayout = one.sectionsLayout;
  return one;
}
async function drawnAnew(one, turn) {
  let late = [];
  one.whenRendered = (call) => { late.push(call); };
  turn();
  one.controls.day.isConnected = false;
  one.controls.day = new Day(one, 'day');
  one.render();
  late.splice(0).forEach((call) => call());
  await settle();
}
const said = (one) => [one.controls.day.shown, one.changed.get('day'), one.goneWords.get('day')?.words, one.inputErrors.size];
for (const way of ['the page', 'the window', 'the page hides rare fields']) test(`the fields drawn anew by ${way}: a whole text is an entry, a refused one leaves its words`, async () => {
  const [room, listen] = [globalThis.innerWidth, globalThis.addEventListener];
  try {
    for (const left of [true, false]) for (const text of ['31.1', '2026-12-31']) {
      globalThis.innerWidth = way === 'the page' ? 1000 : 2000;
      const one = inPanel(way === 'the page' ? 'full' : '1');
      assert.equal(one.sectionsLayout, 'column');
      let resize = null;
      if (way === 'the window') {
        globalThis.addEventListener = (type, call) => { if (type === 'resize') resize = call; };
        one.load = () => {};
        one.onConnected();
      }
      if (way.endsWith('rare fields')) {
        for (const {groups} of new Set([...one.sections, ...one.record.sections])) groups[0].fields[1].rare = true;
        one.attributes.set('show-rare', '');
      }
      if (left) one.controls.day.type(text);
      else typing(one, text);
      await drawnAnew(one, () => {
        if (way === 'the page') one.setAttribute('panel-size', '1');
        else if (way === 'the window') { globalThis.innerWidth = 1000; nextFrame = (call) => { call(); }; resize(); nextFrame = null; } else {
          one.removeAttribute('show-rare');
          one.attributeChangedCallback('show-rare', '', null);
          one.attributes.set('show-rare', '');
        }
      });
      assert.deepEqual(said(one), text === '31.1' ? [OLD, undefined, 'not a date: 31.1', 0] : [text, text, undefined, 0], `${text} ${left}`);
      page.activeElement = null;
    }
  } finally {
    page.activeElement = null;
    Object.assign(globalThis, {innerWidth: room, addEventListener: listen});
  }
});

// 1.42.43: a field closed by the one beside it. `due` given a date hides the day, or turns it off.
function beside(mode, part, control = Day) {
  const one = card(mode);
  for (const {groups: [{fields}]} of new Set([...one.sections, ...one.record.sections])) {
    fields[1].when = {[part]: 'no due'};
    fields[1].value = control === Num ? '3' : OLD;
    fields[2].value = null;
  }
  one.controls.day = new control(one, 'day');
  one.render();
  return one;
}
const given = (mode, more) => {
  const it = applied(mode, OLD);
  const {fields} = it.record.sections[0].groups[0];
  Object.assign(fields[1], {when: {visible: 'no due'}}, more);
  fields[2].value = '2026-12-31';
  return it;
};
test('edit: what was typed into a field hidden by its condition is not sent and is there when it is back', async () => {
  const one = beside('edit', 'visible');
  one.controls.day.type('2026-12-01');
  one.enter('due', '2026-12-31');
  save(one);
  await settle();
  assert.deepEqual(values(one), {due: '2026-12-31'});
  await answer(one, given('edit'));
  assert.deepEqual([[...one.changed], one.unsavedFields], [[['day', '2026-12-01']], 1]);
  one.createTemplateContext = (it) => it;
  assert.equal(one.templateContext().changed.size, 0, 'Save is dim: there is nothing to send');
  assert.equal(await save(one), null, 'nothing to send while it is hidden');
  assert.equal(one.sent.length, 1);
  one.enter('due', null);
  save(one);
  await settle();
  assert.deepEqual(values(one), {day: '2026-12-01', due: null});
});

test('group: the edit closes over a hidden entry as before, and keeps it where it goes on', async () => {
  for (const later of [false, true]) {
    const one = beside('group', 'visible');
    one.controls.day.type('2026-12-01');
    one.enter('due', '2026-12-31');
    save(one);
    await settle();
    if (later) one.enter('name', 'Another');
    await answer(one, given('group'));
    assert.deepEqual([Boolean(one.editing), [...one.changed]], later ? [true, [['name', 'Another'], ['day', '2026-12-01']]] : [false, []]);
  }
});

test('edit: something else asked for over a hidden entry opens once the save is made', async () => {
  const one = beside('edit', 'visible');
  one.controls.day.type('2026-12-01');
  one.enter('due', '2026-12-31');
  let opened = null;
  one._openAsked = (target) => { opened = target; };
  one.switchAsk = {configure: true};
  one.answerSwitch('save');
  await settle();
  await answer(one, given('edit'));
  assert.deepEqual([opened, one.changed.size], [{configure: true}, 0]);
});

for (const mode of ['edit', 'group']) for (const part of ['enabled', 'visible']) test(`${mode}: a text that is no value yet in a field not ${part} by now holds no save and is not sent`, async () => {
  const one = beside(mode, part, Num);
  one.controls.day.type('5x');
  assert.equal(one._heldEntries.size, 1);
  one.enter('due', '2026-12-31');
  assert.deepEqual([one._heldEntries.size, one.inputErrors.size], [0, 1]);
  one.enter('name', 'Another');
  save(one);
  await settle();
  assert.deepEqual(values(one), {name: 'Another', due: '2026-12-31'});
  one.enter('name', 'A third');
  await answer(one, given(mode, {value: '3', when: {[part]: 'no due'}}));
  assert.deepEqual([[...one.changed], one._heldEntries.size], [[['name', 'A third'], ['day', '5x']], 0]);
  one.enter('due', null);
  assert.deepEqual([one._heldEntries.size, one.controls.day.shown], [1, '5x'], 'open again it holds the save');
  assert.equal((await save(one))?.reason, 'input_invalid');
  assert.equal(one.sent.length, 1);
});

// 1.42.44: a page that leaves by itself reads unsavedFields; nothing was pressed in the card.
for (const mode of MODES) test(`${mode}: a page that reads what is unsaved is told of a text not taken or not left yet`, async () => {
  try {
    const one = card(mode);
    assert.equal(one.unsavedFields, 0);
    one.controls.day.type('31.1');
    assert.deepEqual([one.unsavedFields, one.inputErrors.size, one.changed.size], [1, 0, 0], 'a text the field did not take, and reading it marks nothing');
    one.enter('name', 'Another');
    assert.equal(one.unsavedFields, 2);
    const half = card(mode);
    const box = typing(half, '2026-12-31');
    assert.deepEqual([half.unsavedFields, page.activeElement === box], [1, true], 'not left yet, and the focus stays');
    box.blur();
    await settle();
    assert.equal(half.unsavedFields, 1, 'said, it is counted once');
  } finally { page.activeElement = null; }
});

test('the full page asked for: the listener reads the text not taken', () => {
  const one = card('edit');
  Object.defineProperty(one, 'address', {value: '/r1'});
  one.controls.day.type('31.1');
  let told = null;
  one.onEmit = (verb) => { if (verb === 'open-full') told = one.unsavedFields; };
  one.openFullPage();
  assert.equal(told, 1);
});

// 1.42.45, after 1.47.42 of the View set: the page asks for the save (save-group, a hot key of
// its own) and the box is not left.
for (const mode of MODES) test(`${mode}: a save asked for by the page says what is typed first`, async () => {
  try {
    for (const others of [false, true]) {
      const half = card(mode);
      if (others) half.enter('name', 'Another');
      typing(half, '31.1');
      const told = await Promise.race([save(half), settle()]);
      assert.deepEqual([told?.errors, half.sent.length, half.controls.day.shown], [{day: 'not a date: 31.1'}, 0, '31.1'], 'nothing is sent, the field says why');
      assert.equal(Boolean(half.editing || half.openAll), true, 'the edit is open');

      const whole = card(mode);
      if (others) whole.enter('name', 'Another');
      const box = typing(whole, '2026-12-31');
      save(whole);
      await settle();
      assert.deepEqual([values(whole).day, page.activeElement === box], ['2026-12-31', true], 'sent with the rest, the box not left');
      await answer(whole, applied(mode, '2026-12-31'));
      assert.deepEqual([whole.changed.size, whole.inputErrors.size, whole.editing ?? null], [0, 0, null], 'the answer is the end of it');
    }
  } finally { page.activeElement = null; }
});

test('a box of the card that is no field is not left for a save, nor a number said by the letter', async () => {
  try {
    const one = card('group');
    one.enter('name', 'Another');
    let left = 0;
    const box = {isConnected: true, matches: () => true, focus() { page.activeElement = box; }, blur() { left += 1; page.activeElement = null; }};
    page.activeElement = box;
    one._onTyped({type: 'input', composedPath: () => [box]});
    save(one);
    await settle();
    assert.deepEqual([one.sent.length, left], [1, 0]);
    const number = steps('group');
    await settle();
    await answer(number, {answer: 'refused', errors: {name: 'Taken'}});
    number.controls.day.press('4');
    save(number);
    await settle();
    assert.deepEqual([values(number).day, number.controls.day.left], [4, 0]);
  } finally { page.activeElement = null; }
});

// 1.42.46: «Сохранить» of the question was pressed for nothing, and what was asked for never opened.
for (const mode of ['edit', 'group']) test(`${mode}: something else asked for over a hidden entry alone opens on «Save», and nothing is sent`, async () => {
  const one = beside(mode, 'visible');
  one.enter('due', '2026-12-31');
  one.controls.day.isConnected = false;
  one.enter('day', '2026-12-01');
  save(one);
  await settle();
  one.enter('name', 'Another');
  await answer(one, given(mode));
  one.enter('name', 'A name');
  assert.deepEqual([...one.changed], [['day', '2026-12-01']], 'the hidden entry alone');
  let opened = null;
  one._openAsked = (target) => { opened = target; };
  one._askOver({configure: true});
  assert.deepEqual(one.switchAsk, {configure: true}, 'it is asked about');
  await one.answerSwitch('save');
  assert.deepEqual([opened, one.sent.length, one.changed.size, one.editing ?? null], [{configure: true}, 1, 0, null]);
});

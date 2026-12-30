import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, fromSource} from './fixtures/class-harness.mjs';

// What a person enters while a save is on its way is not lost with its answer
// (View's sf-view-properties 1.42.0, here without its busy buttons). The real
// card's source; the host answers when the test lets it.
const Card = cardClass({SaveKeys, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const tick = () => new Promise((done) => { setTimeout(done, 0); });

const record = (values = {}, revision = '1') => ({revision, actions: ['record.edit'], sections: [{key: 's', groups: [
  {key: 'g', fields: ['name', 'note'].map((key) => ({key, value: values[key] ?? ''}))},
  {key: 'h', fields: [{key: 'city', value: values.city ?? ''}]}]}]});

function card(mode) {
  const one = new Card();
  one.waiting = [];
  one.sent = [];
  const plain = one.setAttribute.bind(one);
  one.setAttribute = (name, value) => {
    const before = one.getAttribute(name);
    plain(name, value);
    if (one.hostPort) one.attributeChangedCallback(name, before, String(value));
  };
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  one.record = record();
  one.sections = record().sections;
  one.hostPort = {version: '1.25.0', capabilities: [], raise(intent, payload) {
    if (intent === 'record.load') return new Promise(() => {});
    one.sent.push({intent, ...payload});
    return new Promise((answer, fail) => { one.waiting.push({answer, fail}); });
  }};
  if (mode === 'auto') one.editGroup('s', 'g');
  return one;
}
const field = (one, key) => one.sections.flatMap(({groups}) => groups).flatMap(({fields}) => fields).find((entry) => entry.key === key);
const type = (one, key, value) => one.changeField(field(one, key), value);
const save = (one) => (one.openAll ? one.saveAll() : one.saveGroup());
const applied = (values) => ({answer: 'applied', record_id: 'r9', revision: '2', record: record(values, '2')});

for (const mode of ['auto', 'edit', 'create']) {
  test(`${mode}: what is entered while the save is on its way stays, unsaved, with the edit open`, async () => {
    for (const [key, value] of [['name', 'AB'], ['note', 'later'], ['name', '']]) {
      const one = card(mode);
      type(one, 'name', 'A');
      const first = save(one);
      type(one, key, value);
      one.waiting[0].answer(applied({name: 'A'}));
      await first;
      assert.deepEqual(Object.fromEntries(one.changed), {[key]: value});
      assert.ok(one.openAll || one.editing, 'the edit stays open');
      save(one);
      assert.deepEqual(one.sent.at(-1).values, {[key]: value}, 'the next press sends it');
      assert.notEqual(one.sent.at(-1).intent, 'record.create');
    }
  });

  test(`${mode}: with nothing entered meanwhile the save ends the edit as before`, async () => {
    const one = card(mode);
    type(one, 'name', 'A');
    const first = save(one);
    one.waiting[0].answer(applied({name: 'A'}));
    await first;
    assert.equal(one.changed.size, 0);
    assert.equal(one.editing, null);
    if (mode === 'create') assert.equal(one.getAttribute('mode'), 'auto');
  });
}

test('a create pressed again after an edit is held: one record is made', async () => {
  const one = card('create');
  type(one, 'name', 'A');
  const first = save(one);
  type(one, 'name', 'AB');
  assert.equal(await Promise.race([save(one), tick().then(() => 'sent')]), null);
  assert.equal(one.sent.length, 1);
  one.waiting[0].answer(applied({name: 'A'}));
  await first;
  assert.deepEqual(Object.fromEntries(one.changed), {name: 'AB'});
});

// Desk N3, 2026-12-27: the id the card gives itself after a create counted as the person leaving.
test('arranging asked for while a create is on its way: «Сохранить» saves what came after it, and it opens', async () => {
  for (const read of [false, true]) for (const [press, second] of [['save', 'applied'], ['save', 'refused'], ['discard', null]]) {
    const what = `${press} ${second} ${read}`;
    const one = card('create');
    one.hostPort.capabilities = ['view-settings'];
    one.view = {editable: ['personal'], layers: {}};
    const {raise} = one.hostPort;
    one.hostPort.raise = (intent, payload) => (intent === 'record.load' ? Promise.resolve({answer: 'applied', record: {...record({name: 'A'}), view: one.view}}) : raise(intent, payload));
    type(one, 'name', 'A');
    save(one);
    type(one, 'note', 'later');
    one.startConfiguringView();
    assert.ok(one.switchAsk, what);
    one.answerSwitch(press);
    // The answer with the record, or with its id alone: then it is read.
    one.waiting[0].answer(read ? {answer: 'applied', record_id: 'r9', revision: '2'} : applied({name: 'A'}));
    await tick();
    await tick();
    if (second) {
      assert.deepEqual(one.sent.slice(1).map(({intent, values}) => [intent, values]), [['record.save', {note: 'later'}]], what);
      assert.equal(Boolean(one.configuring), false, what);
      one.waiting[1].answer(second === 'applied' ? applied({name: 'A', note: 'later'}) : {answer: 'refused', message: 'Taken'});
      await tick();
      await tick();
    }
    assert.deepEqual([Boolean(one.configuring), Object.fromEntries(one.changed), one.sent.length, one._saving, one._sentEntries],
      second === 'refused' ? [false, {note: 'later'}, 2, null, null] : [true, {}, second ? 2 : 1, null, null], what);
  }
});

test('the answer to one group\'s save leaves the entries of the group opened after its Cancel', async () => {
  for (const [answer, words] of [[applied({name: 'A'}), null], [{answer: 'refused', errors: {name: 'Taken'}}, 'Taken'], [{answer: 'conflict', message: 'Moved'}, 'Moved']]) {
    const one = card('auto');
    type(one, 'name', 'A');
    const first = save(one);
    one.cancelEdit();
    one.editGroup('s', 'h');
    type(one, 'city', 'Kazan');
    one.waiting[0].answer(answer);
    await first;
    assert.deepEqual(Object.fromEntries(one.changed), {city: 'Kazan'}, answer.answer);
    assert.equal(one.editing.group, 'h');
    assert.equal(one.conflict, words, 'a save not made is said beside Save');
  }
});

test('what was entered for one record is not written into the next', async () => {
  for (const mode of ['auto', 'edit']) {
    const one = card(mode);
    type(one, 'name', 'for r1');
    one.setAttribute('record-id', 'r2');
    assert.equal(one.changed.size, 0, mode);
    assert.equal(one.editing, null);
    assert.equal(await save(one), null);
    assert.deepEqual(one.sent, []);
  }
});

// Larena, 2026-12-24 (View's 1.42.0): after ten seconds a press went again, for a host that
// never answers; in a slow one that made a second record.
test('a create slower than ten seconds: a press sends nothing, the same values or others, and the button waits', async () => {
  const clock = Date.now;
  try {
    for (const edit of [false, true]) {
      const one = card('create');
      type(one, 'name', 'A');
      const first = save(one);
      if (edit) type(one, 'name', 'AB');
      Date.now = () => clock() + 60000;
      assert.equal(await Promise.race([save(one), tick().then(() => 'sent')]), null);
      assert.equal(one.sent.length, 1, 'one record is asked for');
      assert.equal(one._createOnItsWay, true);
      Date.now = clock;
      one.waiting[0].answer(applied({name: 'A'}));
      await first;
      assert.equal(one._createOnItsWay, false);
      assert.equal(one.getAttribute('record-id'), 'r9');
      assert.deepEqual(Object.fromEntries(one.changed), edit ? {name: 'AB'} : {});
    }
  } finally { Date.now = clock; }
});

test('a create refused, unanswered or broken off goes again with the next press, and the button has the focus back', async () => {
  for (const end of [(one) => one.answer({answer: 'refused', message: 'No'}), (one) => one.answer({answer: 'unavailable'}), (one) => one.answer({answer: 'conflict'}), (one) => one.fail(new TypeError('Failed to fetch'))]) {
    const one = card('create');
    const focused = [];
    one._focusSwitch = (selector, more) => focused.push([selector, more]);
    type(one, 'name', 'A');
    const first = save(one);
    end(one.waiting[0]);
    await first;
    assert.equal(one._createOnItsWay, false);
    assert.deepEqual(focused, [[".sf-property-view-actions [data-action='create']", {lost: true}]]);
    save(one);
    assert.deepEqual(one.sent.map(({values}) => values), [{name: 'A'}, {name: 'A'}]);
  }
});

test('a host that never answers a create is let go of by Cancel, by closing and by another host', () => {
  const LETS = {
    cancel: (one) => one.cancelEdit(),
    close: (one) => { one.sfEmit = () => true; one.closePanel(); },
    host: (one) => { one.load = () => {}; one.setHostPort({...one.hostPort}); },
  };
  for (const [how, let_] of Object.entries(LETS)) {
    const one = card('create');
    type(one, 'name', 'A');
    save(one);
    let_(one);
    assert.equal(one._createOnItsWay, false, how);
    type(one, 'name', 'C');
    save(one);
    assert.equal(one.sent.length, 2, how);
  }
  const stays = card('create');
  stays.sfEmit = () => false;
  type(stays, 'name', 'A');
  save(stays);
  stays.closePanel();
  assert.equal(stays._createOnItsWay, true, 'the page kept the card open: the create is still on its way');
});

// The desk on 04ee4ee7, 2026-12-30: a card without a panel stays after its Cancel, and what
// was typed there for a second record became an edit of the first.
const SECOND = {
  other: [(one) => type(one, 'name', 'B'), {name: 'B'}],
  'the same value': [(one) => type(one, 'name', 'A'), {name: 'A'}],
  'another field': [(one) => type(one, 'note', 'mine'), {note: 'mine'}],
};
for (const [what, [typed, values]] of Object.entries(SECOND)) test(`Cancel during a create, another record typed (${what}), then the late answer: it stays another record`, async () => {
  const one = card('create');
  type(one, 'name', 'A');
  const first = save(one);
  one.cancelEdit();
  typed(one);
  one.waiting[0].answer(applied({name: 'A'}));
  await first;
  assert.deepEqual([one.getAttribute('mode'), one.getAttribute('record-id')], ['create', null]);
  assert.deepEqual(Object.fromEntries(one.changed), values);
  assert.deepEqual(one.events.filter(([name]) => name === 'sf-view-properties-created').map(([, detail]) => detail.record_id), ['r9'], 'the page is told');
  save(one);
  assert.deepEqual([one.sent.length, one.sent[1].intent, one.sent[1].values], [2, 'record.create', values]);
});

test('Cancel during a create, then a text its field refuses, or half typed: the late answer leaves it', async () => {
  for (const typed of [(one) => one.reportFieldError(field(one, 'name'), 'not filled in'), (one) => one.goneWords.set('name', {words: 'not a date'}),
    (one) => { one._leaveTyped = () => { one._halfTyped = {key: 'name', path: [], entries: one._entries}; }; }]) {
    const one = card('create');
    type(one, 'name', 'A');
    const first = save(one);
    one.cancelEdit();
    typed(one);
    const [errors, words] = [one.inputErrors.size, one.goneWords.size];
    one.waiting[0].answer(applied({name: 'A'}));
    await first;
    assert.deepEqual([one.getAttribute('mode'), one.getAttribute('record-id'), one.changed.size, one.inputErrors.size, one.goneWords.size], ['create', null, 0, errors, words]);
  }
});

test('Cancel during a create and nothing typed: the late answer shows the record made, with nothing unsaved', async () => {
  const one = card('create');
  type(one, 'name', 'A');
  const first = save(one);
  one.cancelEdit();
  one.waiting[0].answer(applied({name: 'A'}));
  await first;
  assert.deepEqual([one.getAttribute('mode'), one.getAttribute('record-id'), one.changed.size], ['auto', 'r9', 0]);
});

test('Cancel during a save not made: its words and mistakes are not put over what is typed now', async () => {
  for (const mode of ['create', 'edit']) for (const end of [{answer: 'refused', errors: {name: 'Taken'}}, {answer: 'conflict', message: 'Moved'}, {answer: 'unavailable', message: 'Down'}]) {
    const one = card(mode);
    const focused = [];
    one._focusSwitch = (...given) => focused.push(given);
    type(one, 'name', 'A');
    const first = save(one);
    one.cancelEdit();
    type(one, 'name', 'B');
    one.waiting[0].answer(end);
    await first;
    assert.deepEqual([Object.fromEntries(one.changed), one.errors.size, one.conflict, focused, one.sent.length], [{name: 'B'}, 0, null, [], 1], `${mode} ${end.answer}`);
  }
});

test('Cancel during a save of a whole record that is made: only what was typed since is unsaved', async () => {
  for (const [typed, values] of [[() => {}, {}], [(one) => type(one, 'note', 'mine'), {note: 'mine'}]]) {
    const one = card('edit');
    type(one, 'name', 'A');
    const first = save(one);
    one.cancelEdit();
    typed(one);
    one.waiting[0].answer(applied({name: 'A'}));
    await first;
    assert.deepEqual([Object.fromEntries(one.changed), field(one, 'name').value], [values, 'A']);
  }
});

// The bar as the card draws it, from the card's own context.
const bar = fromSource('src/smart/view-properties/js/templates/default.js', 'renderActions');
const bound = (one, name) => {
  if (Array.isArray(one)) return one.map((part) => bound(part, name)).find((value) => value !== undefined);
  const at = one?.strings?.findIndex((text) => text.endsWith(`?${name}=`)) ?? -1;
  return at >= 0 ? one.values[at] : one?.strings ? bound(one.values, name) : undefined;
};

test('«Создать» shows its loading from the press to the answer, and is drawn again with each', async () => {
  const ends = [(one) => one.answer(applied({name: 'A'})), (one) => one.answer({answer: 'refused', message: 'No'}), (one) => one.answer({answer: 'unavailable'}), (one) => one.answer(undefined),
    (one) => one.fail(new TypeError('Failed to fetch'))];
  for (const [at, end] of [...ends, null].entries()) {
    const one = card('create');
    one.createTemplateContext = (context) => context;
    const drawn = [];
    one.requestComponentUpdate = (reason) => { if (reason === 'saving') drawn.push(bound(bar({hasHostSlot: () => false, ...one.templateContext()}), 'loading')); };
    type(one, 'name', 'A');
    assert.equal(bound(bar({hasHostSlot: () => false, ...one.templateContext()}), 'loading'), false);
    const first = save(one);
    assert.deepEqual(drawn, [true], `${at}: drawn with the press`);
    if (end) {
      end(one.waiting[0]);
      await first;
    } else one.cancelEdit();
    assert.deepEqual(drawn, [true, false], `${at}: drawn once it is over`);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, drawn, fromSource, handlers} from './fixtures/class-harness.mjs';

// «Изменить» of another group over unsaved entries: they were dropped without
// a word. The edited group asks, as the View set's card does (C462, C464).
const Card = cardClass({SaveKeys, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true}),
  CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const tick = () => new Promise((done) => { setTimeout(done, 0); });
const record = (values = {}, revision = '1') => ({revision, actions: ['record.edit'], sections: [
  {key: 's', groups: [{key: 'g', fields: ['name', 'note'].map((key) => ({key, value: values[key] ?? ''}))}, {key: 'h', fields: [{key: 'city', value: ''}]}]},
  {key: 'far', groups: [{key: 'k', fields: [{key: 'zip', value: ''}]}]}]});
const applied = (values, revision = '2') => ({answer: 'applied', revision, record: record(values, revision)});

function card() {
  const one = new Card();
  one.waiting = [];
  one.sent = [];
  one.setAttribute('mode', 'auto');
  one.setAttribute('record-id', 'r1');
  one.record = record();
  one.sections = record().sections;
  one.selectedSection = 's';
  one.wide = true;
  one.hostPort = {version: '1.25.0', capabilities: [], raise(intent, payload) {
    if (intent === 'record.load') return new Promise(() => {});
    one.sent.push({intent, ...payload});
    return new Promise((answer) => { one.waiting.push(answer); });
  }};
  one.editGroup('s', 'g');
  return one;
}
const type = (one, key, value) => one.changeField(one.sections.flatMap(({groups}) => groups).flatMap(({fields}) => fields).find((field) => field.key === key), value);
const cancels = (one) => one.events.filter(([name]) => name === 'sf-view-properties-cancel').map(([, detail]) => detail);

test('another group asks for its turn: the entries stay and the edited group asks', () => {
  const one = card();
  type(one, 'name', 'A');
  one.editGroup('s', 'h');
  assert.deepEqual([one.editing.group, one.changed.get('name')], ['g', 'A']);
  assert.equal(one.switchQuestion, 'Сохранить изменения?');
  assert.deepEqual([cancels(one).length, one.sent.length], [0, 0]);
  // Esc: stays.
  one.answerSwitch('cancel');
  assert.deepEqual([one.editing.group, one.changed.get('name'), one.switchAsk], ['g', 'A', null]);
});

test('nothing typed: the other group opens at once', () => {
  const one = card();
  one.editGroup('s', 'h');
  assert.equal(one.editing.group, 'h');
  assert.ok(!one.switchAsk);
});

test('«Отмена» drops the entries with the cancel event and opens the group asked for', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.editGroup('s', 'h');
  await one.answerSwitch('discard');
  assert.deepEqual([one.editing.group, one.changed.size, one.sent.length], ['h', 0, 0]);
  assert.deepEqual(cancels(one).map(({scope, group}) => [scope, group]), [['group', 'g']]);
});

test('«Сохранить» opens it once the save applies, not when it does not', async () => {
  for (const [answer, group] of [[applied({name: 'A'}), 'h'], [{answer: 'refused', message: 'Taken'}, 'g'], [{answer: 'unavailable'}, 'g']]) {
    const one = card();
    type(one, 'name', 'A');
    one.editGroup('s', 'h');
    const done = one.answerSwitch('save');
    assert.deepEqual([one.sent[0].group, one.sent[0].values], ['g', {name: 'A'}]);
    one.waiting[0](answer);
    await done;
    assert.equal(one.editing.group, group, answer.answer);
    if (group === 'g') assert.equal(one.changed.get('name'), 'A');
    assert.equal(cancels(one).length, 0);
  }
});

test('a confirmation the host asks for stands between', async () => {
  for (const goes of [true, false]) {
    const one = card();
    type(one, 'name', 'A');
    one.editGroup('s', 'h');
    const done = one.answerSwitch('save');
    one.waiting[0]({answer: 'refused', reason: 'confirm_required', confirm: {summary: 'Sure?', digest: 'd'}});
    await done;
    assert.equal(one.editing.group, 'g');
    if (goes) {
      const confirmed = one.confirmSave();
      one.waiting[1](applied({name: 'A'}));
      await confirmed;
    } else one.cancelConfirmation();
    assert.equal(one.editing.group, goes ? 'h' : 'g');
  }
});

test('the question and the group asked for are on screen, whatever section they are in', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.selectSection('far');
  one.editGroup('far', 'k');
  assert.deepEqual([one.selectedSection, one.editing.group], ['s', 'g']);
  await one.answerSwitch('discard');
  assert.deepEqual([one.selectedSection, one.editing.group], ['far', 'k']);
});

test('another section pressed under the question keeps the edit, without the question', () => {
  const one = card();
  type(one, 'name', 'A');
  one.editGroup('s', 'h');
  one.selectSection('far');
  assert.deepEqual([one.switchAsk, one.editing.group, one.changed.get('name')], [null, 'g', 'A']);
});

test('asked while a save is on its way, «Сохранить» waits for it and saves the rest', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  type(one, 'note', 'later');
  one.editGroup('s', 'h');
  assert.ok(one.switchAsk);
  const done = one.answerSwitch('save');
  assert.equal(one.sent.length, 1);
  one.waiting[0](applied({name: 'A'}));
  await tick();
  assert.deepEqual([one.sent.length, one.sent[1].values, one.sent[1].revision], [2, {note: 'later'}, '2']);
  one.waiting[1](applied({name: 'A', note: 'later'}, '3'));
  await done;
  assert.equal(one.editing.group, 'h');
});

test('that save not made takes the question away, and its words are seen', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  type(one, 'note', 'later');
  one.editGroup('s', 'h');
  one.waiting[0]({answer: 'refused', message: 'Taken'});
  await tick();
  assert.deepEqual([one.switchAsk, one.editing.group, one.conflict], [null, 'g', 'Taken']);
  assert.deepEqual(Object.fromEntries(one.changed), {name: 'A', note: 'later'});
});

// Desk N1, 2026-12-27: the other group opened at once, and an entry whose save was not made was gone.
const CONFIRM = {answer: 'refused', reason: 'confirm_required', confirm: {summary: 'Sure?', digest: 'd'}};
for (const [name, answer] of Object.entries({applied: applied({name: 'A'}), refused: {answer: 'refused', message: 'Taken'}, 'refused at the field': {answer: 'refused', errors: {name: 'Taken'}},
  conflict: {answer: 'conflict', message: 'Moved'}, unavailable: {answer: 'unavailable'}})) {
  test(`another group pressed while everything is on its way waits: ${name}`, async () => {
    for (const later of [false, true]) {
      const one = card();
      const {raise} = one.hostPort;
      // A conflict reads the record again, and the wait is for that too.
      one.hostPort.raise = (intent, payload) => (intent === 'record.load' ? Promise.resolve(applied({})) : raise(intent, payload));
      type(one, 'name', 'A');
      one.saveGroup();
      if (later) type(one, 'note', 'later');
      one.editGroup('far', 'k');
      one.editGroup('s', 'h');
      assert.equal(Boolean(one.switchAsk), later);
      if (later) await one.answerSwitch('discard');
      assert.equal(one.editing.group, 'g', 'waited for');
      one.waiting[0](answer);
      await tick();
      const opens = name === 'applied';
      assert.deepEqual([one.editing.group, Object.fromEntries(one.changed), one.sent.length, one._switchAfterSave, cancels(one).length], [opens ? 'h' : 'g', opens ? {} : {name: 'A'}, 1, null, 0], `${later}`);
      if (!opens) assert.ok(one.conflict || one.errors.size, 'the person is told');
    }
  });
}

test('a group waited for: what is entered meanwhile keeps the edit, and Cancel does not wait', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  one.editGroup('s', 'h');
  type(one, 'note', 'later');
  one.waiting[0](applied({name: 'A'}));
  await tick();
  assert.deepEqual([one.editing.group, Object.fromEntries(one.changed), one._switchAfterSave], ['g', {note: 'later'}, null]);
  one.saveGroup();
  one.editGroup('s', 'h');
  one.cancelEdit();
  one.editGroup('far', 'k');
  assert.equal(one.editing.group, 'k');
  one.waiting[1](applied({name: 'A', note: 'later'}, '3'));
  await tick();
  assert.equal(one.editing.group, 'k');
});

test('a group waited for opens through a confirmation', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  one.editGroup('s', 'h');
  one.waiting[0](CONFIRM);
  await tick();
  assert.equal(one.editing.group, 'g');
  one.confirmSave();
  one.waiting[1](applied({name: 'A'}));
  await tick();
  assert.equal(one.editing.group, 'h');
});

// Desk N2: the wish outlived the confirmation, and opened after a later confirmed save.
for (const [name, instead] of Object.entries({
  'types on': (one) => type(one, 'note', 'more'),
  'asks for another and stays': (one) => { one.editGroup('far', 'k'); return one.answerSwitch('cancel'); },
})) {
  test(`a confirmation not given, the person ${name}: the group asked for does not open later`, async () => {
    const one = card();
    type(one, 'name', 'A');
    one.editGroup('s', 'h');
    const done = one.answerSwitch('save');
    one.waiting[0](CONFIRM);
    await done;
    assert.ok(one.confirmation);
    await instead(one);
    assert.equal(one._switchAfterSave, null);
    one.saveGroup();
    one.waiting[1](CONFIRM);
    await tick();
    one.confirmSave();
    one.waiting[2](applied({name: 'A', note: 'more'}));
    await tick();
    assert.deepEqual([one.sent.length, one.editing], [3, null]);
  });
}

// Desk B1, 2026-12-27: after Cancel the save on its way is no longer the edit's. Its entry
// went into the group edited next, and that group's save carried it.
const ANSWERS = {applied: applied({name: 'A'}), refused: {answer: 'refused', message: 'Taken'}, conflict: {answer: 'conflict', message: 'Moved'}, 'a confirmation': CONFIRM, unavailable: {answer: 'unavailable'}, 'no answer': null};
for (const [name, answer] of Object.entries(ANSWERS)) {
  test(`saved, cancelled, another group edited: its question is about its own entries, the host says ${name}`, async () => {
    const left = (typed) => {
      const one = card();
      type(one, 'name', 'A');
      one.saveGroup();
      one.cancelEdit();
      one.editGroup('s', 'h');
      if (typed) type(one, 'city', 'B');
      one.editGroup('far', 'k');
      return one;
    };
    const say = async (one) => { if (answer) one.waiting[0](answer); await tick(); };
    // Nothing typed: nothing to ask about.
    const idle = left(false);
    assert.deepEqual([idle.switchAsk, idle.editing.group, idle.changed.size], [null, 'k', 0]);
    await say(idle);
    assert.deepEqual([idle.editing.group, idle.changed.size], ['k', 0]);
    // «Отмена»: its own entry goes, the group opens at once.
    const dropped = left(true);
    assert.ok(dropped.switchAsk);
    await dropped.answerSwitch('discard');
    assert.deepEqual([dropped.editing.group, dropped.changed.size, dropped._switchAfterSave], ['k', 0, null]);
    await say(dropped);
    assert.deepEqual([dropped.editing.group, dropped.changed.size, dropped.sent.length], ['k', 0, 1]);
    // «Сохранить»: a second save, of its own entry; the first answer does not end its wait.
    const saved = left(true);
    const done = saved.answerSwitch('save');
    assert.deepEqual([saved.sent[1].group, saved.sent[1].values], ['h', {city: 'B'}]);
    await say(saved);
    assert.deepEqual([saved.editing.group, Object.fromEntries(saved.changed), saved._switchAfterSave?.group], ['h', {city: 'B'}, 'k']);
    saved.waiting[1](applied({city: 'B'}, '3'));
    await done;
    assert.deepEqual([saved.editing.group, saved.changed.size, saved.sent.length], ['k', 0, 2]);
  });
}

test('«Сохранить» of the question waits for a save, the edit is cancelled: the next edit is not saved unasked, its wish stays', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  type(one, 'note', 'later');
  one.editGroup('s', 'h');
  one.answerSwitch('save');
  one.cancelEdit();
  one.editGroup('s', 'h');
  type(one, 'city', 'B');
  one.waiting[0](applied({name: 'A'}));
  await tick();
  assert.deepEqual([one.sent.length, one.editing.group, Object.fromEntries(one.changed)], [1, 'h', {city: 'B'}]);
});

test('a confirmed save is cancelled: its answer does not take the wish of the next edit', async () => {
  const one = card();
  type(one, 'name', 'A');
  one.saveGroup();
  one.waiting[0](CONFIRM);
  await tick();
  const confirmed = one.confirmSave();
  one.cancelEdit();
  one.editGroup('s', 'h');
  type(one, 'city', 'B');
  one.editGroup('far', 'k');
  const done = one.answerSwitch('save');
  one.waiting[1](applied({name: 'A'}));
  await confirmed;
  assert.deepEqual([one.editing.group, one._switchAfterSave?.group], ['h', 'k']);
  one.waiting[2](applied({city: 'B'}, '3'));
  await done;
  assert.equal(one.editing.group, 'k');
});

test('arranging asked for after Cancel is about the edit that is open', async () => {
  const one = card();
  one.hostPort.capabilities = ['view-settings'];
  one.view = {editable: ['personal'], layers: {}};
  type(one, 'name', 'A');
  one.saveGroup();
  one.cancelEdit();
  one.editGroup('s', 'h');
  type(one, 'city', 'B');
  one.startConfiguringView();
  await one.answerSwitch('discard');
  assert.deepEqual([one.configuring, one.changed.size, one.sent.length], [true, 0, 1]);
});

const arranged = (one, mode) => {
  one.hostPort.capabilities = ['view-settings'];
  one.view = {editable: ['personal'], layers: {}};
  one.setAttribute('mode', mode);
  if (mode !== 'auto') one.editing = null;
  type(one, 'name', 'A');
  return one;
};
const MODES = ['auto', 'edit', 'create'];

test('arranging the card asks too, and Esc stays', async () => {
  for (const mode of MODES) {
    const one = arranged(card(), mode);
    one.chooseMenuItem('configure');
    assert.deepEqual([one.configuring, one.changed.get('name'), one.switchQuestion], [false, 'A', 'Сохранить изменения?'], mode);
    await one.answerSwitch('cancel');
    assert.deepEqual([one.configuring, one.changed.get('name'), one.sent.length, cancels(one).length], [false, 'A', 0, 0]);
  }
});

test('arranging: «Отмена» drops the entries and opens it, in a panel without closing it', async () => {
  for (const mode of MODES) for (const panel of [false, true]) {
    const one = arranged(card(), mode);
    const closed = [];
    if (panel) Object.defineProperty(one, 'panel', {value: true});
    one.panelContent = () => null;
    one.closePanel = (reason) => closed.push(reason);
    one.startConfiguringView();
    await one.answerSwitch('discard');
    assert.deepEqual([one.configuring, one.changed.size, one.sent.length, closed.length, cancels(one).length], [true, 0, 0, 0, mode === 'auto' ? 1 : 0], `${mode} ${panel}`);
  }
});

test('arranging: «Сохранить» saves and opens it, a save not made keeps the entries', async () => {
  for (const mode of MODES) for (const [answer, opens] of [[{...applied({name: 'A'}), record_id: 'r1'}, true], [{answer: 'unavailable'}, false]]) {
    const one = arranged(card(), mode);
    const plain = one.setAttribute.bind(one);
    one.setAttribute = (name, value) => { const before = one.getAttribute(name); plain(name, value); one.attributeChangedCallback(name, before, String(value)); };
    if (mode === 'create') { plain('record-id', ''); answer.record_id = 'r9'; }
    one.startConfiguringView();
    const done = one.answerSwitch('save');
    assert.deepEqual(one.sent.map(({values}) => values), [{name: 'A'}], mode);
    one.waiting[0](answer);
    await done;
    assert.deepEqual([one.configuring, one.changed.get('name')], [opens, opens ? undefined : 'A'], `${mode} ${answer.answer}`);
  }
});

test('arranging waits for a save on its way, and through a confirmation', async () => {
  for (const mode of ['auto', 'edit']) {
    const one = arranged(card(), mode);
    one.saveGroup();
    type(one, 'note', 'later');
    one.startConfiguringView();
    const done = one.answerSwitch('save');
    one.waiting[0](applied({name: 'A'}));
    await tick();
    assert.deepEqual(one.sent[1].values, {note: 'later'}, mode);
    one.waiting[1]({answer: 'refused', reason: 'confirm_required', confirm: {summary: 'Sure?', digest: 'd'}});
    await done;
    assert.equal(one.configuring, false);
    const confirmed = one.confirmSave();
    one.waiting[2](applied({name: 'A', note: 'later'}, '3'));
    await confirmed;
    assert.equal(one.configuring, true, mode);
  }
});

test('arranging pressed while everything is on its way waits, and a save not made keeps the entries', async () => {
  for (const mode of ['auto', 'edit']) for (const later of [false, true]) for (const [answer, opens] of [[applied({name: 'A'}), true], [{answer: 'refused', message: 'Taken'}, false]]) {
    const one = arranged(card(), mode);
    one.saveGroup();
    if (later) type(one, 'note', 'later');
    assert.equal(one.startConfiguringView(), false);
    assert.equal(Boolean(one.switchAsk), later);
    if (later) await one.answerSwitch('discard');
    assert.equal(one.configuring, false, 'waited for');
    one.waiting[0](answer);
    await tick();
    assert.deepEqual([one.configuring, Object.fromEntries(one.changed), one.sent.length], [opens, opens ? {} : {name: 'A'}, 1], `${mode} ${later} ${answer.answer}`);
    if (!opens) assert.equal(one.conflict, 'Taken');
  }
});

test('arranging asked for, a confirmation not given: it does not start after a later save', async () => {
  for (const mode of ['auto', 'edit']) {
    const one = arranged(card(), mode);
    one.startConfiguringView();
    const done = one.answerSwitch('save');
    one.waiting[0](CONFIRM);
    await done;
    type(one, 'note', 'more');
    if (one.openAll) one.saveAll(); else one.saveGroup();
    one.waiting[1](CONFIRM);
    await tick();
    one.confirmSave();
    one.waiting[2](applied({name: 'A', note: 'more'}));
    await tick();
    assert.deepEqual([one.sent.length, one.configuring], [3, false], mode);
  }
});

test('nothing typed: arranging opens at once, and a surface open all at once is not cancelled', () => {
  for (const mode of ['edit', 'create']) {
    const one = arranged(card(), mode);
    one.changed.clear();
    assert.equal(one.startConfiguringView(), true);
    assert.equal(cancels(one).length, 0);
  }
});

// The browser, 2026-12-28: a surface open all at once asked under every group and at the foot.
test('one question on screen: under the edited group, or at the foot of a surface open all at once', () => {
  const template = 'src/smart/view-properties/js/templates/default.js';
  const [group, foot] = [fromSource(template, 'renderGroup'), fromSource(template, 'renderActions')];
  const section = {key: 's', groups: [{key: 'g', fields: []}, {key: 'h', fields: []}]};
  for (const [mode, openAll, place] of [['auto', false, 'g'], ['edit', true, 'foot'], ['create', true, 'foot']]) {
    const context = {switchAsk: {configure: true}, switchQuestion: 'Сохранить изменения?', openAll, mode, mayEdit: true,
      editing: openAll ? null : {section: 's', group: 'g'}, changed: new Map([['name', 'A']]), errors: new Map(), recordActions: [], hasHostSlot: () => false,
      visible: (list) => list ?? [], component: {}};
    const parts = [...section.groups.map((one) => [one.key, group(context, section, one)]), ['foot', foot(context)]];
    const asks = parts.flatMap(([key, one]) => Array.from(drawn(one).matchAll(/data-switching="true"/gu), () => key));
    assert.deepEqual(asks, [place], mode);
  }
});

test('a surface open all at once is arranged as any card is: the bar of the arranging, no fields to type into, and back', async () => {
  const template = 'src/smart/view-properties/js/templates/default.js';
  const [group, foot] = [fromSource(template, 'renderGroup'), fromSource(template, 'renderActions')];
  const section = {key: 's', groups: [{key: 'g', fields: []}]};
  const actions = (one) => Array.from(drawn(one).matchAll(/data-action="?(done-configuring|cancel-configuring|reset-view)"|data-action=(save|create)\b/gu), ([, arranging, record]) => arranging ?? record);
  for (const mode of ['edit', 'create']) {
    const one = arranged(card(), mode);
    one.changed.clear();
    const look = () => {
      const context = {configuring: one.configuring, canConfigureView: true, openAll: one.openAll, mode, mayEdit: true, editing: null, changed: one.changed, errors: new Map(),
        recordActions: [], hasHostSlot: () => false, visible: (list) => list ?? [], entryError: () => null, canChangeVisibility: () => true, canDeleteViewProfile: () => false,
        groupAt: () => 0, groupCount: 1, fieldChoices: () => [], saveText: 'save', createText: 'create', component: one};
      return [actions(foot(context)), /sf-property-view-group--editing/u.test(drawn(group(context, section, section.groups[0])))];
    };
    const open = [[mode === 'edit' ? 'save' : 'create'], true];
    assert.deepEqual(look(), open, mode);
    for (const leave of ['stopConfiguringView', 'cancelConfiguringView']) {
      assert.equal(one.startConfiguringView(), true);
      assert.ok(!one.panelMenuItems.some(({id}) => id === 'configure'), mode);
      assert.deepEqual(look(), [['reset-view', 'cancel-configuring', 'done-configuring'], false], `${mode} ${leave}`);
      await one[leave]();
      assert.deepEqual([one.configuring, one.openAll, one.sent.length], [false, true, 0], `${mode} ${leave}`);
      assert.ok(one.panelMenuItems.some(({id}) => id === 'configure'), mode);
      assert.deepEqual(look(), open, `${mode} ${leave}`);
    }
  }
});

// Another view chosen in «⋯» (1.42.7): the answer ended the edit, and what was entered went without a word.
const VIEWS = ['a', 'b', 'c'].map((id) => ({id, label: id}));
const viewed = (id) => ({answer: 'applied', record: {...record(), view: {profiles: VIEWS, profile: id}}});
const viewing = (mode) => {
  const one = card();
  one.setAttribute('mode', mode);
  if (mode !== 'auto') one.editing = null;
  one.view = {profiles: VIEWS, profile: 'a'};
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  return one;
};
const choose = (one, id) => one._chooseStandardEntry(`view-profile:${id}`);
const intents = (one) => one.sent.map(({intent, profile}) => (intent === 'view.profile' ? `view ${profile}` : intent));
const entered = (one) => Object.fromEntries(one.changed);
const WRITE = {auto: 'group.save', edit: 'record.save', create: 'record.create'};
for (const mode of MODES) {
  const made = {...applied({name: 'A'}), ...(mode === 'create' ? {record_id: 'n1'} : {})};
  made.record.view = {profiles: VIEWS, profile: 'a'};

  test(`${mode}: another view chosen over unsaved entries asks first`, async () => {
    for (const answer of ['cancel', 'discard', 'save']) {
      const one = viewing(mode);
      type(one, 'name', 'A');
      choose(one, 'b');
      assert.deepEqual([one.switchQuestion, entered(one), intents(one)], ['Сохранить изменения?', {name: 'A'}, []], 'asked, kept, nothing sent');
      one.answerSwitch(answer);
      await tick();
      if (answer === 'cancel') {
        assert.deepEqual([one.switchAsk, entered(one), intents(one), one.viewProfile], [null, {name: 'A'}, [], 'a']);
        continue;
      }
      if (answer === 'save') {
        assert.deepEqual(intents(one), [WRITE[mode]], 'the save is waited for');
        one.waiting[0](made);
        await tick();
      }
      assert.deepEqual(intents(one), [...(answer === 'save' ? [WRITE[mode]] : []), 'view b'], answer);
      one.waiting.at(-1)(viewed('b'));
      await tick();
      assert.deepEqual([one.viewProfile, one.changed.size], ['b', 0], answer);
    }
  });

  test(`${mode}: a save that does not apply keeps the view and the entries, chosen before it or while it is on its way`, async () => {
    for (const end of [{answer: 'refused', message: 'No'}, {answer: 'conflict', message: 'Moved'}, {answer: 'unavailable'}, null, ...(mode === 'create' ? [] : [CONFIRM])]) for (const before of [true, false]) {
      const one = viewing(mode);
      type(one, 'name', 'A');
      if (before) { choose(one, 'b'); one.answerSwitch('save'); } else { one.saveGroup(); choose(one, 'b'); assert.equal(one.switchAsk ?? null, null, 'not asked'); }
      await tick();
      one.waiting[0](end ?? Promise.reject(new TypeError('Failed to fetch')));
      await tick();
      assert.deepEqual([entered(one), intents(one), one.viewProfile], [{name: 'A'}, [WRITE[mode]], 'a']);
      assert.ok(one.conflict || one.confirmation, 'and said');
    }
  });

  test(`${mode}: over a save on its way the last view chosen opens once it applies`, async () => {
    const one = viewing(mode);
    type(one, 'name', 'A');
    one.saveGroup();
    for (const id of ['b', 'b', 'c']) choose(one, id);
    assert.deepEqual([one.switchAsk ?? null, intents(one)], [null, [WRITE[mode]]]);
    one.waiting[0](made);
    await tick();
    assert.deepEqual([intents(one).slice(1), one.changed.size], [['view c'], 0]);
  });

  test(`${mode}: nothing entered, another view at once; what is entered before it comes stays`, async () => {
    for (const answer of [viewed('b'), {answer: 'refused', message: 'No'}]) {
      const one = viewing(mode);
      choose(one, 'a');
      choose(one, 'none');
      assert.deepEqual(intents(one), [], 'the same view, a view that is not there');
      choose(one, 'b');
      assert.deepEqual([one.switchAsk ?? null, intents(one)], [null, ['view b']]);
      type(one, 'name', 'later');
      one.waiting[0](answer);
      await tick();
      assert.deepEqual([one.viewProfile, entered(one), Boolean(one.editing || one.openAll)], [answer.answer === 'applied' ? 'b' : 'a', {name: 'later'}, true]);
    }
  });

  test(`${mode}: a view chosen while the card is arranged asks nothing, a file that came meanwhile stays`, async () => {
    const one = viewing(mode);
    one.hostPort.capabilities = ['view-settings'];
    one.view.editable = ['personal'];
    assert.equal(one.startConfiguringView(), true);
    if (one.openAll) type(one, 'name', 'late');
    choose(one, 'b');
    one.waiting[0](viewed('b'));
    await tick();
    assert.deepEqual([one.switchAsk ?? null, one.viewProfile, entered(one)], [null, 'b', one.openAll ? {name: 'late'} : {}]);
  });
}

test('the view changed by the page asks nothing and ends the edit, as it did', async () => {
  const one = viewing('auto');
  type(one, 'name', 'A');
  one.selectViewProfile('b');
  one.waiting[0](viewed('b'));
  await tick();
  assert.deepEqual([one.switchAsk ?? null, one.viewProfile, one.changed.size, one.editing], [null, 'b', 0, null]);
});

// A reason typed with no field changed (1.42.8): nothing to save and nothing asked; it stands in the next edit.
const WHY = 'Asked by the client';
const reasoned = () => {
  const one = viewing('auto');
  one.hostPort.capabilities = ['view-settings', 'change-reason'];
  one.view.editable = ['personal'];
  one.openReason();
  one.setReason(WHY);
  return one;
};
const LEAVES = {
  'the arranging': async (one) => { assert.equal(one.startConfiguringView(), true); await one.stopConfiguringView(); },
  'another view': async (one) => { choose(one, 'b'); one.waiting.shift()(viewed('b')); one.sent.length = 0; await tick(); },
};
for (const [name, leave] of Object.entries(LEAVES)) for (const group of ['g', 'h']) {
  test(`a reason typed alone stands in the edit of ${group} after ${name}, and goes with its save`, async () => {
    const one = reasoned();
    await leave(one);
    assert.deepEqual([one.switchAsk ?? null, one.editing], [null, null]);
    one.editGroup('s', group);
    assert.deepEqual([one.reasonOpen, one.reasonText], [true, WHY]);
    type(one, group === 'g' ? 'name' : 'city', 'A');
    one.saveGroup();
    assert.equal(one.sent[0].reason, WHY);
    one.waiting[0](applied({name: 'A'}));
    await tick();
    one.editGroup('s', group);
    assert.equal(one.reasonText, '');
  });
}

test('a reason typed alone goes on to another group', () => {
  const one = reasoned();
  one.editGroup('s', 'h');
  assert.deepEqual([one.switchAsk ?? null, one.editing.group, one.reasonOpen, one.reasonText], [null, 'h', true, WHY]);
});

test('a reason typed alone is gone after Cancel, «Отмена» of the question, another record, a closed card and the view changed by the page', async () => {
  const over = LEAVES['the arranging'];
  for (const [name, leave] of Object.entries({
    cancel: async (one) => { await over(one); one.editGroup('s', 'g'); one.cancelEdit(); },
    question: async (one) => { type(one, 'name', 'A'); one.startConfiguringView(); await one.answerSwitch('discard'); await one.stopConfiguringView(); },
    record: async (one) => { await over(one); one.setAttribute('record-id', 'r2'); },
    closed: async (one) => { await over(one); Object.defineProperties(one, {panel: {get: () => true}, panelOpen: {get: () => false}}); one.syncPanelOpen(); },
    page: async (one) => { one.selectViewProfile('b'); one.waiting[0](viewed('b')); await tick(); },
  })) {
    const one = reasoned();
    await leave(one);
    one.editGroup('s', 'g');
    assert.deepEqual([one.reasonOpen, one.reasonText], [false, ''], name);
  }
});

test('the question has the two answers, and the bar at the foot leaves its Save out', () => {
  const template = 'src/smart/view-properties/js/templates/default.js';
  const asked = [];
  const context = {switchAsk: {}, switchQuestion: 'Сохранить изменения?', saveText: 'Сохранить', cancelText: 'Отмена', editing: true,
    changed: new Map(), errors: new Map([['name', 'x']]), conflict: 'words', recordActions: ['record.delete'], hasHostSlot: () => false, mode: 'auto',
    component: {answerSwitch: (answer) => asked.push(answer)}};
  const ask = fromSource(template, 'renderSwitchAsk')(context);
  assert.match(drawn(ask), /Сохранить изменения\?.*Сохранить.*Отмена/su);
  for (const press of handlers(ask, 'click', '')) press();
  assert.deepEqual(asked, ['save', 'discard']);
  const bar = drawn(fromSource(template, 'renderActions')(context));
  assert.match(bar, /data-action="delete"/u);
  assert.doesNotMatch(bar, /data-action="save"|data-action="cancel"|words/u);
});

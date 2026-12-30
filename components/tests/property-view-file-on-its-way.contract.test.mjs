import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {SaveKeys} from '../src/smart/view-properties/js/client-key.js';
import {cardClass, fromSource} from './fixtures/class-harness.mjs';

// A file still on its way (sf-view-properties 1.42.9): it was no unsaved entry, and
// its answer was written into whatever the card was by then -- another record, too.
// 1 to 5 are the desk's scenarios (ui-control 53f0fc54, 4af8c5b6).
const Card = cardClass({SaveKeys, CSS: {escape: String}, document: {querySelectorAll: () => []}, versionAtLeast: () => true, fieldConditions: () => ({visible: true, enabled: true}),
  viewLayers: () => ({}), CustomEvent: class { constructor(type, init) { Object.assign(this, {type}, init); } }});
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise((next) => { setTimeout(next, 0); }); };
const VIEWS = ['a', 'b'].map((id) => ({id, label: id}));
const record = (id = 'r1', view = 'a') => ({record_id: id, revision: '1', actions: ['record.edit'], view: {profiles: VIEWS, profile: view, editable: ['personal'], layers: {}}, sections: [{key: 's', groups: [
  {key: 'g', fields: [{key: 'name', value: ''}, {key: 'note', value: ''}, {key: 'doc', propertyType: 'file', value: null}, {key: 'scan', propertyType: 'file', value: null}, {key: 'logo', propertyType: 'file', variant: 'image', value: null}]},
  {key: 'h', fields: [{key: 'city', value: ''}]}]}]});
const field = (one, key) => one.sections.flatMap(({groups}) => groups).flatMap(({fields}) => fields).find((at) => at.key === key);
const type = (one, key, value) => one.changeField(field(one, key), value);
function card(mode) {
  const one = new Card();
  Object.assign(one, {waiting: [], sent: [], children: []});
  for (const quiet of ['_focusAfterRender', '_readShownGroups', '_bindSectionDropTarget', '_focusSwitch']) one[quiet] = () => {};
  one._layerRevision = () => '1';
  one._layerCopy = () => ({});
  one.setAttribute('mode', mode);
  if (mode !== 'create') one.setAttribute('record-id', 'r1');
  one.record = record();
  one.sections = record().sections;
  one.view = record().view;
  one.selectedSection = 's';
  one.hostPort = {version: '1.25.0', capabilities: ['field-upload', 'view-settings'], raise(intent, payload) {
    if (intent === 'record.load') return new Promise(() => {});
    one.sent.push({intent, ...payload});
    return new Promise((next) => { one.waiting.push(next); });
  }};
  // The card reads its record as the attribute changes, as on a page.
  one.setAttribute = (name, value) => { const before = one.getAttribute(name); one.attributes.set(name, String(value)); one.attributeChangedCallback(name, before, String(value)); };
  if (mode === 'auto') one.editGroup('s', 'g');
  return one;
}
const turnTo = (one, id) => { one.setAttribute('record-id', id); one.record = record(id); one.sections = record(id).sections; one.view = record(id).view; one._openEntries(); one._setState('ready'); };
const done = () => ({answer: 'applied', record_id: 'r1', revision: '2', record: {...record(), revision: '2'}});
const viewed = () => ({answer: 'applied', record: record('r1', 'b')});
const closing = (one) => one.events.filter(([name]) => name === 'close').at(-1)?.[1];
const busy = (one) => Boolean(one._filesWait);
const asked = (one) => one.switchAsk;
const reply = (one, said) => one.answerSwitch(said === 'stay' ? 'cancel' : said);
// Closing is asked about by the page here, from the number in the event.
const asksToClose = () => false;
const WAYS = [
  ['configure', (one) => one.startConfiguringView(), (one) => one.configuring === true],
  ['view', (one) => one._chooseView('b'), (one) => one.viewProfile === 'b'],
  ['close', (one) => one.closePanel(), (one) => Boolean(closing(one))],
];

const MODES = ['auto', 'edit', 'create'];
const DOC = {key: 'doc', propertyType: 'file', value: null};
const FILE = {value: 'f1', label: 'a.pdf'};
const landed = (file = FILE) => ({answer: 'applied', file});
const pick = (one, name = 'a.pdf', key = 'doc') => one.startFieldUpload(field(one, key), [{name, state: 'process', progress: 0, file: {name}}]);
const entered = (one) => Object.fromEntries(one.changed);
const intents = (one) => one.sent.map(({intent}) => intent);
// The answer to the nth request, or to the last of an intent.
const answer = async (one, at, value) => { one.waiting[typeof at === 'number' ? at : intents(one).lastIndexOf(at)](value); await settle(); };
const WRITE = {auto: 'group.save', edit: 'record.save', create: 'record.create'};

for (const mode of MODES) {
  test(`${mode}: 1, a file chosen in one record is written into no other`, async () => {
    const one = card(mode);
    pick(one);
    one.setAttribute('mode', 'auto');
    turnTo(one, 'r2');
    if (mode === 'edit') one.setAttribute('mode', 'edit'); else one.editGroup('s', 'g');
    await answer(one, 'field.upload', landed());
    assert.deepEqual([entered(one), one.getFieldUploads(DOC)], [{}, []]);
    type(one, 'name', 'B');
    one.saveGroup();
    await settle();
    assert.deepEqual([one.sent.at(-1).record_id, one.sent.at(-1).values], ['r2', {name: 'B'}]);
  });

  test(`${mode}: 3 and 5, a save waits for the file, busy, and sends everything together, once`, async () => {
    for (const typed of [true, false]) {
      const one = card(mode);
      if (typed) type(one, 'name', 'A');
      pick(one);
      const saved = one.saveGroup();
      one.saveGroup();
      await settle();
      assert.deepEqual([intents(one), busy(one)], [['field.upload'], true], 'nothing is sent before the file');
      type(one, 'note', 'typed meanwhile');
      await answer(one, 0, landed());
      assert.deepEqual(intents(one), ['field.upload', WRITE[mode]]);
      assert.deepEqual(one.sent[1].values, {...(typed ? {name: 'A'} : {}), doc: [FILE], note: 'typed meanwhile'});
      await answer(one, 1, done(one));
      assert.equal((await saved).answer, 'applied');
      assert.deepEqual([entered(one), one.unsavedFields, busy(one), one.editing], [{}, 0, false, null]);
    }
  });

  test(`${mode}: a file that does not arrive stops the save, said, and what was entered stays`, async () => {
    for (const refusal of [{answer: 'refused', reason: 'too_big', message: 'Too big'}, {answer: 'unavailable'}, null]) {
      const one = card(mode);
      type(one, 'name', 'A');
      pick(one);
      one.saveGroup();
      await answer(one, 0, refusal ?? Promise.reject(new TypeError('Failed to fetch')));
      assert.deepEqual([intents(one), entered(one), busy(one), one.conflict], [['field.upload'], {name: 'A'}, false, 'Не удалось сохранить']);
      assert.deepEqual(one.getFieldUploads(DOC).map(({state}) => state), ['error'], 'the file\'s own line says it');
      assert.equal(one.errors.get('doc') ?? null, refusal?.message ?? null);
      // Sent again by «Повторить», it goes with the next save.
      one.retryFieldUpload(DOC, 0);
      assert.deepEqual(one.getFieldUploads(DOC).map(({state}) => state), ['process']);
      one.saveGroup();
      await answer(one, 1, landed());
      assert.deepEqual(one.sent.at(-1).values, {name: 'A', doc: [FILE]});
    }
  });

  test(`${mode}: two files at once, both are waited for, in one field and in two`, async () => {
    for (const second of ['doc', 'scan']) {
      const one = card(mode);
      pick(one);
      pick(one, 'b.pdf', second);
      one.saveGroup();
      await answer(one, 1, landed({value: 'f2'}));
      assert.deepEqual([intents(one), busy(one)], [['field.upload', 'field.upload'], true]);
      await answer(one, 0, landed());
      assert.deepEqual(one.sent.at(-1).values, second === 'doc' ? {doc: [{value: 'f2'}, FILE]} : {doc: [FILE], scan: [{value: 'f2'}]});
    }
    // Chosen together they go one by one, as before; one of them not in stops the save.
    const one = card(mode);
    one.startFieldUpload(DOC, [{name: 'a.pdf', state: 'process'}, {name: 'b.pdf', state: 'process'}]);
    one.saveGroup();
    await answer(one, 0, landed());
    assert.deepEqual([intents(one), busy(one)], [['field.upload', 'field.upload'], true]);
    await answer(one, 1, {answer: 'unavailable'});
    assert.deepEqual([intents(one).length, entered(one), busy(one)], [2, {doc: [FILE]}, false]);
  });

  test(`${mode}: a file that arrives after «Отменить» goes nowhere, and Cancel ends the wait`, async () => {
    for (const waits of [false, true]) {
      const one = card(mode);
      type(one, 'name', 'A');
      pick(one);
      if (waits) one.saveGroup();
      one.cancelEdit();
      assert.deepEqual([entered(one), one.unsavedFields, busy(one)], [{}, 0, false]);
      if (mode === 'auto') one.editGroup('s', 'g');
      await answer(one, 0, landed());
      assert.deepEqual([intents(one), entered(one), one.getFieldUploads(DOC)], [['field.upload'], {}, []]);
    }
  });

  test(`${mode}: a file on its way is unsaved: arranging, another view and closing ask, and the answers hold`, async () => {
    for (const [way, press, there] of WAYS) for (const said of ['save', 'discard', 'stay']) {
      const one = card(mode);
      pick(one);
      press(one);
      if (way === 'close' && !asksToClose(mode)) { assert.equal(closing(one).unsaved_fields, 1, 'the page asks'); break; }
      assert.ok(asked(one), `${way} asks`);
      assert.equal(there(one), false);
      reply(one, said);
      await settle();
      if (said === 'save') {
        assert.deepEqual([intents(one), there(one)], [['field.upload'], false], `${way}: the file is waited for`);
        await answer(one, 0, landed());
        assert.deepEqual([one.sent[1].intent, one.sent[1].values], [WRITE[mode], {doc: [FILE]}]);
        await answer(one, 1, done(one));
      }
      if (way === 'view' && said !== 'stay') await answer(one, 'view.profile', viewed(one));
      assert.equal(there(one), said !== 'stay', `${way} ${said}`);
      if (said === 'discard') {
        await answer(one, 0, landed());
        assert.deepEqual(entered(one), {});
      }
      if (said === 'stay') assert.deepEqual([one.unsavedFields, one.getFieldUploads(DOC).length], [1, 1]);
    }
  });

  test(`${mode}: «Сохранить» of the question over a file that does not arrive goes nowhere`, async () => {
    for (const [way, press, there] of WAYS) {
      if (way === 'close' && !asksToClose(mode)) continue;
      const one = card(mode);
      pick(one);
      press(one);
      reply(one, 'save');
      await answer(one, 0, {answer: 'unavailable'});
      assert.deepEqual([there(one), intents(one), one.conflict], [false, ['field.upload'], 'Не удалось сохранить'], way);
      assert.deepEqual(one.getFieldUploads(DOC).map(({state}) => state), ['error']);
    }
  });

  test(`${mode}: a file chosen while the save is on its way stays with the edit after it`, async () => {
    const one = card(mode);
    type(one, 'name', 'A');
    one.saveGroup();
    pick(one);
    await answer(one, 0, done(one));
    assert.equal(one.unsavedFields, 1);
    assert.ok(one.editing || one.openAll, 'open');
    await answer(one, 1, landed());
    assert.deepEqual(entered(one), {doc: [FILE]});
    one.saveGroup();
    assert.deepEqual([one.sent.at(-1).record_id, one.sent.at(-1).values], ['r1', {doc: [FILE]}]);
  });

  test(`${mode}: an image is stored once, in the shape of the field; taken out or replaced on its way it does not come back`, async () => {
    const local = (name) => ({value: '', label: name, href: `blob:${name}`, file: {name}});
    // What renderImageEdit does with a chosen image.
    const choose = (one, image, list = false) => { one.changeField(field(one, 'logo'), list ? [image] : image); one.startFieldUpload(field(one, 'logo'), [{name: image.label, state: 'process', progress: 0, file: image.file}]); };
    for (const list of [false, true]) {
      const one = card(mode);
      choose(one, local('a.png'), list);
      one.saveGroup();
      await answer(one, 0, landed());
      assert.deepEqual(one.sent.at(-1).values, {logo: list ? [FILE] : FILE});
    }
    const out = card(mode);
    choose(out, local('a.png'));
    out.changeField(field(out, 'logo'), '');
    assert.deepEqual([out.unsavedFields, out.getFieldUploads({key: 'logo'})], [1, []]);
    await answer(out, 0, landed());
    assert.deepEqual(entered(out), {logo: ''});
    const other = card(mode);
    choose(other, local('a.png'));
    choose(other, local('b.png'));
    await answer(other, 0, landed());
    await answer(other, 1, landed({value: 'f2'}));
    assert.deepEqual(entered(other), {logo: {value: 'f2'}});
    // Not in, it is sent again by the next save: the field has no «Повторить».
    const again = card(mode);
    choose(again, local('a.png'));
    again.saveGroup();
    await answer(again, 0, {answer: 'unavailable'});
    assert.equal(intents(again).length, 1);
    again.saveGroup();
    assert.deepEqual(intents(again), ['field.upload', 'field.upload']);
    await answer(again, 1, landed());
    assert.deepEqual(again.sent.at(-1).values, {logo: FILE});
  });
}

test('2, a file on its way when the page ends the edit is in no later one', async () => {
  const one = card('auto');
  pick(one);
  one.selectViewProfile('b');
  await answer(one, 'view.profile', viewed(one));
  assert.equal(one.editing, null);
  await answer(one, 0, landed());
  assert.deepEqual(entered(one), {});
});

test('4, another group asks over a file on its way, and the file goes with its own group alone', async () => {
  for (const said of ['save', 'discard']) {
    const one = card('auto');
    pick(one);
    one.editGroup('s', 'h');
    assert.deepEqual([one.editing.group, Boolean(one.switchAsk)], ['g', true]);
    one.answerSwitch(said);
    await settle();
    if (said === 'save') {
      assert.equal(one.editing.group, 'g', 'the file is waited for');
      await answer(one, 0, landed());
      assert.deepEqual([one.sent[1].group, one.sent[1].values], ['g', {doc: [FILE]}]);
      await answer(one, 1, done(one));
    }
    assert.equal(one.editing.group, 'h', said);
    if (said === 'discard') await answer(one, 0, landed());
    type(one, 'city', 'C');
    one.saveGroup();
    assert.deepEqual([one.sent.at(-1).group, one.sent.at(-1).values], ['h', {city: 'C'}]);
  }
});

for (const mode of ['edit', 'create']) {
  test(`${mode}: «Отменить» in a panel gives up the save that waits for a file, also when the page keeps the card open`, async () => {
    for (const stays of [true, false]) {
      const one = card(mode);
      Object.defineProperties(one, {panel: {get: () => true}, panelOpen: {get: () => true}});
      const emit = one.sfEmit;
      one.sfEmit = function sfEmit(...args) { emit.apply(this, args); return !(args[0] === 'close' && stays); };
      type(one, 'name', 'A');
      pick(one);
      one.saveGroup();
      one.cancelEdit();
      assert.deepEqual([closing(one).reason, closing(one).unsaved_fields, busy(one)], ['cancelled', 2, false]);
      await answer(one, 0, landed());
      assert.deepEqual(intents(one), ['field.upload'], 'nothing is saved');
      if (stays) assert.deepEqual(entered(one), {name: 'A', doc: [FILE]}, 'and nothing is lost');
    }
  });
}

test('a file that arrives after another one was saved joins it', async () => {
  const one = card('auto');
  pick(one);
  await answer(one, 0, landed());
  one.saveGroup();
  pick(one, 'b.pdf');
  const saved = done(one);
  saved.record.sections[0].groups[0].fields[2].value = [FILE];
  await answer(one, 1, saved);
  await answer(one, 2, landed({value: 'f2'}));
  assert.deepEqual(entered(one), {doc: [FILE, {value: 'f2'}]});
});

test('a card taken off the page while the file comes does not wait for it for ever', async () => {
  const one = card('auto');
  pick(one);
  one.isConnected = false;
  await answer(one, 0, landed());
  one.isConnected = true;
  assert.deepEqual([one.unsavedFields, one.getFieldUploads(DOC).map(({state}) => state)], [0, ['error']]);
});

test('«Сохранить» and «Создать» can be pressed over a file alone, and are busy while it is waited for', () => {
  const bar = fromSource('src/smart/view-properties/js/templates/default.js', 'renderActions');
  const bound = (one, name) => {
    if (Array.isArray(one)) return one.map((part) => bound(part, name)).find((value) => value !== undefined);
    const at = one?.strings?.findIndex((text) => text.endsWith(`?${name}=`)) ?? -1;
    return at >= 0 ? one.values[at] : one?.strings ? bound(one.values, name) : undefined;
  };
  for (const mode of MODES) for (const [filesComing, awaitsFiles] of [[false, false], [true, false], [true, true]]) {
    const drawnBar = bar({mode, openAll: mode !== 'auto', editing: mode === 'auto', filesComing, awaitsFiles, saveText: 'Сохранить', createText: 'Создать', cancelText: 'Отмена',
      changed: new Map(), errors: new Map(), recordActions: [], hasHostSlot: () => false, inputsInvalid: false, component: {}});
    assert.deepEqual([bound(drawnBar, 'disabled'), bound(drawnBar, 'loading')], [mode !== 'create' && !filesComing, awaitsFiles], mode);
  }
  const made = bar({mode: 'create', openAll: true, createOnItsWay: true, awaitsFiles: false, changed: new Map(), errors: new Map(), recordActions: [], hasHostSlot: () => false, component: {}});
  assert.equal(bound(made, 'loading'), true, 'a create on its way is waited for too');
  const card = readFileSync(new URL('../src/smart/view-properties/index.js', import.meta.url), 'utf8');
  assert.match(card, /filesComing: this\._filesComing\.length > 0,\n\s+awaitsFiles: Boolean\(this\._filesWait\),/u);
});

// The ways out pressed DURING the wait (the desk's return on ui-view 83213b6a).
const PRESSED = [...WAYS, ['group', (one) => one.editGroup('s', 'h'), (one) => one.editing?.group === 'h'], ['escape', (one) => one.closePanel('escape'), (one) => Boolean(closing(one))]];
const during = (mode, way, press) => {
  const one = card(mode);
  type(one, 'name', 'A');
  pick(one);
  one.saveGroup();
  press(one);
  return one;
};
for (const mode of MODES) for (const [way, press, there] of PRESSED) {
  if (way === 'group' && mode !== 'auto') continue;
  const closes = ['close', 'escape'].includes(way);
  test(`${mode}: ${way} pressed while the save waits for a file: ${closes ? 'the page is asked at once, and closing gives the wait up' : 'taken once the save applies'}`, async () => {
    const one = during(mode, way, press);
    await settle();
    if (closes) {
      assert.deepEqual([closing(one).unsaved_fields, busy(one)], [2, false]);
      await answer(one, 0, landed());
      assert.deepEqual(intents(one), ['field.upload'], 'nothing is sent from a closed card');
      return;
    }
    assert.deepEqual([there(one), asked(one) ?? null, intents(one)], [false, null, ['field.upload']]);
    await answer(one, 0, landed());
    assert.deepEqual([there(one), intents(one)], [false, ['field.upload', WRITE[mode]]]);
    await answer(one, 1, done(one));
    if (way === 'view') await answer(one, 'view.profile', viewed(one));
    assert.deepEqual([there(one), one.unsavedFields], [true, 0]);
  });
  if (closes) {
    test(`${mode}: ${way} the page refuses while the save waits for a file: the wait goes on`, async () => {
      const one = card(mode);
      const emit = one.sfEmit;
      one.sfEmit = function sfEmit(...args) { emit.apply(this, args); return args[0] !== 'close'; };
      type(one, 'name', 'A');
      pick(one);
      one.saveGroup();
      press(one);
      await settle();
      assert.equal(busy(one), true);
      await answer(one, 0, landed());
      assert.deepEqual(one.sent[1].values, {name: 'A', doc: [FILE]});
    });
    continue;
  }

  test(`${mode}: ${way} pressed while the save waits for a file that does not load, or for a save refused after it: the card stays`, async () => {
    for (const refused of [false, true]) {
      const one = during(mode, way, press);
      await answer(one, 0, refused ? landed() : {answer: 'unavailable'});
      if (refused) await answer(one, 1, {answer: 'refused', message: 'No'});
      assert.deepEqual([there(one), one.conflict], [false, refused ? 'No' : 'Не удалось сохранить']);
      assert.deepEqual([entered(one), busy(one)], [{name: 'A', ...(refused ? {doc: [FILE]} : {})}, false]);
    }
  });

  test(`${mode}: ${way} pressed while the save waits for a file that never comes: «Отменить» is the way out`, async () => {
    const one = during(mode, way, press);
    press(one);
    await settle();
    assert.deepEqual([there(one), busy(one)], [false, true]);
    one.cancelEdit();
    assert.equal(busy(one), false);
    await answer(one, 0, landed());
    assert.deepEqual([there(one), intents(one)], [false, ['field.upload']]);
  });
}

test('a create the page turns to another mode while it waits goes out as the create it was pressed as', async () => {
  for (const turned of ['auto', 'edit']) {
    const one = card('create');
    type(one, 'name', 'A');
    pick(one);
    one.saveGroup();
    one.setAttribute('mode', turned);
    await answer(one, 0, landed());
    assert.deepEqual([intents(one), one.sent[1].values, 'record_id' in one.sent[1]], [['field.upload', 'record.create'], {name: 'A', doc: [FILE]}, false]);
    await answer(one, 1, done(one));
    assert.deepEqual([one.recordId, one.unsavedFields, busy(one)], ['r1', 0, false]);
  }
  // The next save is of the mode it is pressed in.
  const next = card('edit');
  pick(next);
  next.saveGroup();
  await answer(next, 0, landed());
  assert.equal(next.sent.at(-1).intent, 'record.save');
});

test('a save the page turns to another mode while it waits goes out as what was pressed, for the same record', async () => {
  for (const [mode, turned] of [['auto', 'create'], ['auto', 'edit'], ['edit', 'create'], ['edit', 'auto']]) {
    const one = card(mode);
    one.hostPort.capabilities.push('change-reason');
    type(one, 'name', 'A');
    pick(one);
    one.reasonText = 'why';
    one.saveGroup();
    one.setAttribute('mode', turned);
    const all = one.openAll;
    // The other group is open in a form open all at once; it is not in what was pressed.
    if (mode === 'auto') type(one, 'city', 'B');
    await answer(one, 0, landed());
    const [, {intent, record_id, group, values, reason}] = one.sent;
    assert.deepEqual([one.sent.length, intent, record_id, group, values, reason],
      [2, WRITE[mode], 'r1', mode === 'auto' ? 'g' : undefined, {name: 'A', doc: [FILE]}, 'why'], `${mode} to ${turned}`);
    await answer(one, 1, done());
    assert.deepEqual([entered(one), one.recordId, busy(one)], [mode === 'auto' && all ? {city: 'B'} : {}, 'r1', false], `${mode} to ${turned}`);
  }
});

test('a group of a card turned to a create, with the file taken out: nothing of another group is sent', async () => {
  const one = card('auto');
  pick(one);
  one.saveGroup();
  one.setAttribute('mode', 'create');
  type(one, 'city', 'B');
  await answer(one, 0, {answer: 'unavailable'});
  assert.deepEqual([intents(one), entered(one), busy(one)], [['field.upload'], {city: 'B'}, false]);
});

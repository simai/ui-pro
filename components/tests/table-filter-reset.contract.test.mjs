import assert from 'node:assert/strict';
import test from 'node:test';
import {handlers, tableClass} from './fixtures/class-harness.mjs';

// «Сбросить» of the filter windows resets the filter, as the list with
// head="list" does (sf-view, js/head.js: fields-reset, value-reset), and never
// the person's columns. By real presses, with a reload: the browser probe
// table-filter-reset.
const FIELDS = ['city', 'state', 'sum'].map((key) => ({key, label: key.toUpperCase(), filter: {control: 'text'}}));
const TAG = {active: true, label: 'CITY', control: 'text'};
const plain = (value) => JSON.parse(JSON.stringify(value));

function table({templates} = {}) {
  const kept = new Map();
  const one = new (tableClass({BundledPreferences: {
    read: (key) => kept.get(key) ?? null, write: (key, value) => kept.set(key, value), subscribe: () => () => {},
  }}))();
  one.closed = 0;
  one.closeContextMenu = () => { one.closed += 1; };
  one.setAttribute('preferences-key', 'orders');
  one.setFilterFields(FIELDS);
  if (templates) one.setTemplates(templates);
  one._filterTab = 'fields';
  const press = (template, text) => handlers(template, 'click', text).at(-1)();
  const fields = (text) => press(one.renderFilterSettingsContextMenu({}), text);
  const field = (key, text) => press(one.renderTagsSettingsContextMenu({fieldKey: key}), text);
  const ticked = () => one.getFilterFields().map(({key}) => key).filter((key) =>
    one.tempSettings?.filter?.tags?.[key]?.active ?? one.getCurrentFilterTags()[key]?.active);
  return {
    one, kept, fields, field, ticked,
    tick: (key, active = true) => one.patchTempFilterTagSettings(key, {active, label: key.toUpperCase(), control: 'text'}),
    ask: (key, value) => { one.patchTempFilterValue(key, {operator: 'contains', value}); field(key, 'Применить'); },
    events: () => plain(one.events.splice(0)),
    values: () => Object.fromEntries(Object.entries(plain(one.getCurrentFilterValues())).map(([key, value]) => [key, value.value])),
  };
}

test('«Сбросить» in either filter window leaves the person\'s columns alone', () => {
  const {one, kept, fields, field, tick, ask, events} = table();
  one.setColumnSettings({sum: {visible: false, width: 120}});
  one.emitColumnSettingsChange();
  const before = plain([...kept.values()]);
  assert.equal(before[0].columnSettings.sum.visible, false);
  tick('city'); fields('Применить'); ask('city', 'Каз');
  events();
  for (const tab of ['fields', 'templates']) { one._filterTab = tab; fields('Сбросить'); }
  field('city', 'Сбросить');
  assert.deepEqual(events().map(([name]) => name).filter((name) => name.startsWith('column-')), []);
  assert.deepEqual(plain([...kept.values()]), before);
  assert.equal(one.getColumnSettings().sum.visible, false);
});

test('the fields window: «Сбросить» unticks in the window, «Применить» takes the conditions off', () => {
  const {one, fields, tick, ask, ticked, events, values} = table();
  tick('city'); tick('state'); fields('Применить'); ask('city', 'Каз'); ask('state', 'new');
  one.closed = 0; events();
  tick('sum');
  fields('Сбросить');
  assert.deepEqual([ticked(), one.closed, events(), values()], [[], 0, [], {city: 'Каз', state: 'new'}]);
  assert.equal(one.countPendingFilterConditionChanges(), 2);
  fields('Применить');
  const said = events();
  assert.deepEqual(said.map(([name]) => name), ['filter-change']);
  assert.deepEqual([said[0][1].values, values(), one.closed], [{}, {}, 1]);
});

test('with a saved view open «Сбросить» ticks the fields it was saved with', () => {
  for (const [way, mine] of [['its tags', {data: {tags: {city: TAG}}}], ['its settings', {settings: {filter_fields: ['city']}, data: {}}]]) {
    const {one, fields, tick, ask, ticked, events, values} = table({templates: {mine: {key: 'mine', label: 'Мои', selected: true, ...mine}}});
    one.setActiveFilterFields(['city']);
    ask('city', 'Каз');
    tick('state'); fields('Применить'); ask('state', 'new'); events();
    fields('Сбросить');
    assert.deepEqual(ticked(), ['city'], way);
    fields('Применить');
    assert.deepEqual(values(), {city: 'Каз'}, way);
    assert.deepEqual(events().map(([name]) => name), ['filter-change'], way);
  }
});

test('a saved view keeps its new fields as the ones «Сбросить» comes back to', () => {
  const {one, fields, tick, ticked} = table({templates: {mine: {key: 'mine', label: 'Мои', selected: true, data: {tags: {city: TAG}}}}});
  tick('state'); fields('Применить');
  one.saveCurrentFilterTemplateData();
  fields('Сбросить');
  assert.deepEqual(ticked(), ['city', 'state']);
});

test('a field unticked and applied takes its condition along; ticking one asks nothing', () => {
  const {fields, tick, ask, events, values} = table();
  tick('city'); tick('state'); fields('Применить');
  assert.deepEqual(events(), []);
  ask('city', 'Каз'); ask('state', 'new'); events();
  tick('city', false); fields('Применить');
  assert.deepEqual(values(), {state: 'new'});
  assert.deepEqual(events().map(([name, detail]) => [name, Object.keys(detail.values)]), [['filter-change', ['state']]]);
});

test('one field\'s window: «Сбросить» takes the condition off and closes, the field stays', () => {
  const {one, fields, field, tick, ask, events, values} = table();
  tick('city'); tick('state'); fields('Применить'); ask('city', 'Каз'); ask('state', 'new');
  one.closed = 0; events();
  one.patchTempFilterValue('city', {value: 'Мос'});
  field('city', 'Сбросить');
  assert.deepEqual([values(), one.closed, one.tempSettings], [{state: 'new'}, 1, null]);
  assert.deepEqual(plain(one.getActiveFilterFieldKeys()), ['city', 'state']);
  assert.deepEqual(events().map(([name, detail]) => [name, Object.keys(detail.values)]), [['filter-change', ['state']]]);
  // Nothing set: the window closes, and the host is not asked again.
  field('city', 'Сбросить');
  assert.deepEqual([one.closed, events()], [2, []]);
});

test('after the whole filter is cleared a new one from the window is kept', () => {
  const saved = {mine: {key: 'mine', label: 'Мои', selected: true, data: {tags: {city: TAG}, values: {city: {operator: 'contains', value: 'Каз'}}}}, late: {key: 'late', label: 'Поздние'}};
  for (const templates of [undefined, saved]) for (const clear of ['resetQuery', 'removeFilterTag']) {
    const name = `${clear}, ${templates ? 'saved views' : 'no saved views'}`;
    const {one, fields, tick, ask, events, values} = table({templates});
    tick('city'); fields('Применить'); ask('city', 'Рим');
    const mine = plain(one.getFilterTemplates());
    if (clear === 'resetQuery') one.resetQuery('filters'); else one.removeFilterTag();
    assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{}, []], name);
    events();
    tick('state'); fields('Применить');
    assert.deepEqual(plain(one.getActiveFilterFieldKeys()), ['state'], name);
    ask('state', 'new');
    assert.deepEqual(values(), {state: 'new'}, name);
    const [[event, detail]] = events();
    assert.deepEqual([event, Object.keys(detail.values), detail.templateKey], ['filter-change', ['state'], ''], name);
    // No saved view is taken for the open one, and none is written into.
    assert.equal(one.getSelectedFilterTemplate(), null, name);
    assert.deepEqual(plain(one.getFilterTemplates()).map(({data}) => data), mine.map(({data}) => data), name);
    assert.equal(one.hasUnsavedFilterDataChanges(), false, name);
    // It can be saved under a name, and cleared once more.
    one.renderFilterFavoritesContextMenu({});
    one.removeFilterTag('state');
    assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{}, []], name);
    tick('city'); fields('Применить'); ask('city', 'Мос');
    one.resetQuery('filters');
    assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{}, []], name);
  }
});

test('after the clear the page may name the fields, and a saved view opens with its own', () => {
  const {one, values, ask, tick, fields} = table({templates: {mine: {key: 'mine', label: 'Мои', selected: true, data: {tags: {city: TAG}, values: {city: {operator: 'contains', value: 'Каз'}}}}}});
  one.resetQuery('filters');
  one.setActiveFilterFields(['sum']);
  assert.deepEqual(plain(one.getActiveFilterFieldKeys()), ['sum']);
  tick('state'); fields('Применить'); ask('state', 'new');
  one.selectFilterTemplate('mine');
  assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{city: 'Каз'}, ['city']]);
});

const holds = (value) => ({operator: 'contains', value});
const TWO = () => ({
  mine: {key: 'mine', label: 'Мои', selected: true, data: {tags: {sum: TAG}, values: {sum: holds('5')}}},
  late: {key: 'late', label: 'Поздние', data: {tags: {city: TAG, state: TAG}, values: {city: holds('Рим'), state: holds('new')}}},
});

test('another saved view chosen after «Сбросить», or after a field unticked, opens whole', () => {
  for (const way of ['Сбросить', 'a field unticked', 'a condition typed']) {
    const {one, fields, tick, events, values} = table({templates: TWO()});
    if (way === 'Сбросить') fields('Сбросить');
    else if (way === 'a field unticked') tick('city', false);
    else one.patchTempFilterValue('city', holds('Каз'));
    one._filterTab = 'templates';
    one.selectTempFilterTemplate('late');
    assert.equal(one.countPendingFilterConditionChanges(), 0, way);
    fields('Применить');
    assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{city: 'Рим', state: 'new'}, ['city', 'state']], way);
    assert.equal(one.hasUnsavedFilterDataChanges(), false, way);
    const said = events();
    assert.deepEqual(said.map(([name]) => name), ['template-save', 'template-select'], way);
    const sent = said[0][1].templates.find(({key}) => key === 'late');
    assert.deepEqual([Object.keys(sent.data.values), sent.settings.filter_fields], [['city', 'state'], ['city', 'state']], way);
    // The view left is as it was too.
    one.selectFilterTemplate('mine');
    assert.deepEqual([values(), plain(one.getActiveFilterFieldKeys())], [{sum: '5'}, ['sum']], way);
  }
});

test('the open view pressed again, or pinned, keeps what is ticked in the window', () => {
  const {one, fields, ticked, values} = table({templates: TWO()});
  fields('Сбросить'); one.patchTempFilterTagSettings('sum', {active: false});
  one.selectTempFilterTemplate('mine');
  one.patchTempFilterTemplateSettings('late', {pinned: true});
  assert.deepEqual(ticked(), []);
  fields('Применить');
  assert.deepEqual(values(), {});
});

// Taken off by itself after the view is chosen (acceptance 6d808ce13, N1); inside
// sf-view once the host has opened it whole (view-filter-reset).
test('a field unticked in the view just chosen: the view is chosen first, then its condition goes', () => {
  const {one, fields, tick, events, values} = table({templates: TWO()});
  one.selectTempFilterTemplate('late');
  tick('city', false);
  fields('Применить');
  assert.deepEqual(values(), {state: 'new'});
  assert.deepEqual(events().map(([name]) => name).slice(-2), ['template-select', 'filter-change']);
  // Open now: unticked here, the field takes it along.
  tick('state', false); fields('Применить');
  assert.deepEqual(values(), {});
});

test('«Сбросить» leaves alone the condition of a field the window does not list', () => {
  for (const [way, tags] of [['with a tag', {org: TAG, city: TAG}], ['without one', {city: TAG}]]) {
    const {one, fields, tick, events, values} = table({templates: {mine: {key: 'mine', label: 'Мои', selected: true,
      data: {tags, values: {org: holds('7'), city: holds('Каз'), unknown: holds('1')}}, settings: {filter_fields: ['city']}}}});
    one.setFilterFields([...FIELDS, {key: 'org', label: 'ORG', filter: {enabled: false}}]);
    const before = plain(one.getCurrentFilterTags().org ?? null);
    tick('state'); fields('Применить');
    fields('Сбросить'); fields('Применить');
    assert.deepEqual(values(), {org: '7', city: 'Каз', unknown: '1'}, way);
    assert.deepEqual(plain(one.getCurrentFilterTags().org ?? null), before, way);
    assert.deepEqual(events(), [], way);
  }
});

test('a view with conditions and no list of fields keeps them at «Сбросить»', () => {
  for (const data of [{values: {city: holds('Каз')}}, {tags: {state: TAG}, values: {city: holds('Каз')}}]) {
    const {fields, tick, ask, events, values} = table({templates: {mine: {key: 'mine', label: 'Мои', selected: true, data}}});
    tick('sum'); fields('Применить'); ask('sum', '5'); events();
    fields('Сбросить'); fields('Применить');
    assert.deepEqual(values(), {city: 'Каз'});
    assert.deepEqual(events().map(([name]) => name), ['filter-change']);
  }
});

test('a deleted view is not taken for a changed condition', () => {
  const {one, fields, events} = table({templates: TWO()});
  one.patchTempFilterTemplateSettings('mine', {deleted: true});
  fields('Применить');
  assert.deepEqual(events().map(([name]) => name).filter((name) => name === 'filter-change'), []);
});

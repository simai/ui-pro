import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {loadPagination} from './fixtures/pagination-harness.mjs';
import {DataView, connect, tick} from './fixtures/view-harness.mjs';

// All of a filter chosen, the filter cleared: the choice stayed and became all of the
// list, and the action went to it (desk, 2026-12-30: 150 chosen, 450 deleted). The view,
// the table and the Framework's page row are the real ones here; the host has 450
// records, 150 of a kind, 50 found by a word.
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await tick(); };
const plain = (value) => JSON.parse(JSON.stringify(value));
const ALL = Array.from({length: 450}, (_, at) => ({id: `r${at + 1}`, revision: '1', actions: ['view'], title: `${at % 9 === 4 ? 'billing' : 'other'} ${at}`, kind: ['module', 'service', 'report'][at % 3]}));

async function list({perPage = 25} = {}) {
  const {SfPagination} = await loadPagination();
  const view = new DataView();
  const Table = tableClass();
  const table = new Table();
  table._isMounted = true;
  table.ACTIONS_SETTINGS_ROW = [];
  table.getPropsContext = () => ({selectable: true});
  Object.assign(table, {matches: (name) => name === 'sf-view-table', setDataState() {}, setTemplates() {}});
  const pagination = new SfPagination({actions: 'delete:Delete'});
  Object.assign(pagination, {isConnected: true, matches: (name) => name === 'sf-pagination'});
  // As in a page: a written attribute is told to the element.
  pagination.setAttribute = (name, value) => { const was = pagination.getAttribute(name); pagination.attributes.set(name, String(value)); pagination.attributeChangedCallback(name, was, String(value)); };
  pagination.removeAttribute = (name) => { const was = pagination.getAttribute(name); pagination.attributes.delete(name); if (was !== null) pagination.attributeChangedCallback(name, was, null); };
  pagination.setState = (state) => { for (const [key, value] of Object.entries(state)) {
    const name = key.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
    if (value === false || value == null) { if (['count-known', 'total-exact'].includes(name)) pagination.setAttribute(name, 'false'); else pagination.removeAttribute(name); } else pagination.setAttribute(name, value === true ? 'true' : value);
  } };
  const heard = (type, detail, from) => view._onEvent({type, detail, target: {closest: () => view, matches: () => false}, currentTarget: from});
  table.onEmit = (verb, detail) => heard(`sf-view-table-${verb}`, detail, table);
  pagination.sfEmit = (verb, detail) => heard(`sf-pagination-${verb}`, detail, pagination);
  Object.assign(view.shadowRoot, {table, pagination});
  view._renderBulkBand = () => view;
  connect(view);
  const one = {view, table, pagination, sent: [], hold: null, refuse: false};
  view.setHostPort({version: '1.20.0', capabilities: ['bulk-under-filter', 'row-actions', 'saved-views', 'count-on-request'], raise: async (intent, payload) => {
    if (intent === 'query.change' || intent === 'view.open') {
      if (one.hold) await one.hold;
      if (one.refuse) return {answer: 'unavailable', reason: 'busy'};
      const query = intent === 'view.open' ? {search: '', filters: payload.key === 'services' ? {kind: 'service'} : {}, sort: [], page: 1, per_page: perPage} : payload.query;
      const found = ALL.filter((row) => (!query.filters?.kind || row.kind === query.filters.kind) && row.title.includes(query.search ?? ''));
      const from = ((query.page ?? 1) - 1) * perPage;
      return {answer: 'applied', ...(payload.sequence == null ? {} : {sequence: payload.sequence}), data: {records: plain(query.sort?.length ? [...found].reverse() : found).slice(from, from + perPage), total: found.length, columns: [{name: 'title'}],
        echo: {filters_chosen: query.filters ?? {}, search: query.search ?? '', sort: query.sort ?? [], page: query.page ?? 1, per_page: perPage}}};
    }
    one.sent.push([intent, plain(payload)]);
    return {answer: 'applied', data: {}};
  }});
  await settle();
  view.query.per_page = perPage;
  one.go = async (patch, reason) => { view.changeQuery(patch, reason); await settle(); };
  one.page = () => { table.state = {...table.state, settingsChecked: true}; table.updateRows((row) => ({...row, select: table.getDefaultRowCell(table.TABLE_SELECT_COLUMN, {...row, checked: true})})); };
  one.all = () => { one.page(); pagination.setActionForAll(true); };
  one.apply = async () => { pagination.setAction('delete'); await view.applyBulkAction(); await settle(); return one.sent.splice(0); };
  one.marked = () => table.getSelectedRecordIds().length;
  return one;
}
const NOTHING = {marked: 0, all: false};
const stands = (one) => ({marked: one.marked(), all: one.pagination.actionForAll});

const WAYS = {
  'the filter cleared': [{filters: {kind: 'module'}}, (one) => one.go({filters: {}}, 'filter')],
  'the filter changed for another of the same number': [{filters: {kind: 'module'}}, (one) => one.go({filters: {kind: 'service'}}, 'filter')],
  'the search cleared': [{search: 'billing'}, (one) => one.go({search: ''}, 'search')],
  'a search begun': [{filters: {kind: 'module'}}, (one) => one.go({search: 'billing'}, 'search')],
  'another view opened': [{filters: {kind: 'module'}}, async (one) => { one.view.openView('services'); await settle(); }],
  'a view of the same filter opened': [{filters: {}}, async (one) => { one.view.openView('every'); await settle(); }],
};
for (const [what, [query, turn]] of Object.entries(WAYS)) {
  test(`${what}: all chosen before is chosen no more, and nothing goes to the new list`, async () => {
    const one = await list();
    await one.go(query, 'filter');
    one.all();
    assert.deepEqual(stands(one), {marked: 25, all: true}, 'the scene: all are chosen');
    await turn(one);
    assert.deepEqual(stands(one), NOTHING);
    assert.deepEqual((await one.apply()).filter(([intent]) => intent === 'bulk.apply_under_filter'), []);
  });
}

test('all chosen, the filter being cleared: gone at once, not with the answer', async () => {
  const one = await list();
  await one.go({filters: {kind: 'module'}}, 'filter');
  one.all();
  let land;
  one.hold = new Promise((next) => { land = next; });
  one.view.changeQuery({filters: {}}, 'filter');
  assert.deepEqual(stands(one), NOTHING);
  // Chosen again over the rows still on screen: of the list left, so not of the one to come.
  one.all();
  assert.deepEqual(await one.apply(), [], 'nothing goes while the list on screen is not the one asked for');
  one.all();
  land();
  await settle();
  assert.deepEqual(stands(one), NOTHING);
});

test('another page, another order and more rows keep all chosen: the rows come marked, the action goes to the query chosen', async () => {
  for (const [what, patch, reason, marked] of [['the last page of 25', {page: 6}, 'page-change', 25], ['an order', {sort: [{key: 'title', direction: 'desc'}]}, 'sort', 25], ['more rows', {page: 2}, 'show-more', 50]]) {
    const one = await list();
    await one.go({filters: {kind: 'module'}}, 'filter');
    one.all();
    await one.go(patch, reason);
    assert.deepEqual(stands(one), {marked, all: true}, what);
    assert.deepEqual(await one.apply(), [['bulk.apply_under_filter', {action_id: 'delete', filters: {kind: 'module'}, confirmed_total: 150, search: ''}]], what);
  }
});

test('a last page of fewer rows, and all chosen from a few marks, keep it too', async () => {
  const short = await list({perPage: 40});
  await short.go({filters: {kind: 'module'}}, 'filter');
  short.all();
  await short.go({page: 4}, 'page-change');
  assert.deepEqual(stands(short), {marked: 30, all: true});
  const few = await list();
  await few.go({filters: {kind: 'module'}}, 'filter');
  few.table.applyRowSelection('r1', true);
  few.pagination.setActionForAll(true);
  await few.go({page: 2}, 'page-change');
  assert.deepEqual(stands(few), {marked: 25, all: true});
});

test('a row unmarked ends the choice of all', async () => {
  const one = await list();
  one.all();
  one.table.applyRowSelection('r1', false);
  assert.deepEqual(stands(one), {marked: 24, all: false});
  assert.equal((await one.apply())[0][1].record_ids.length, 24);
});

test('a page marked whole is that page alone: rows that come after a filter, a page or an order are not marked', async () => {
  for (const [patch, reason] of [[{filters: {kind: 'service'}}, 'filter'], [{page: 2}, 'page-change'], [{sort: [{key: 'title', direction: 'desc'}]}, 'sort']]) {
    const one = await list();
    one.page();
    assert.equal(one.marked(), 25);
    await one.go(patch, reason);
    assert.deepEqual(stands(one), NOTHING, reason);
    assert.deepEqual(await one.apply(), [], reason);
  }
  const more = await list();
  more.page();
  await more.go({page: 2}, 'show-more');
  assert.deepEqual([more.view.records.length, more.marked()], [50, 25], 'more rows: the ones marked stay, the ones added are not');
});

test('the same list read again keeps the page marked', async () => {
  const one = await list();
  one.page();
  one.view.refresh('retry');
  await settle();
  assert.equal(one.marked(), 25);
});

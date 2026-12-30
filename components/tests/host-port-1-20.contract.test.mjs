import assert from 'node:assert/strict';
import test from 'node:test';
import {createReferenceHost, createReferenceHost120} from './fixtures/dataview-reference-host.mjs';
import {DataView, connect, tick} from './fixtures/view-harness.mjs';

// simai.dataview-port 1.20.0 (ui-source 9a2558d5c): the server of the edition, by
// the cases its kit adds or changes, and the list over that server.
const GIVEN = {filters_supported: ['status'], total_under_filter: 22, total_under_filter_and_search: 3};
const act = (more) => ['bulk.apply_under_filter', {action_id: 'archive', filters: {status: ['draft']}, ...more}];
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await tick(); };
const plain = (value) => JSON.parse(JSON.stringify(value));

test('the kit\'s cases of 1.20.0', () => {
  const raise = (given, [intent, payload]) => createReferenceHost120(given).raise(intent, payload);
  const refused = raise({filters_supported: ['status']}, ['query.change', {sequence: 2, query: {filters: {status: ['active'], secret_flag: [true]}, page: 1, per_page: 25}}]);
  assert.deepEqual(refused, {answer: 'refused', reason: 'filters_invalid', message: 'The list cannot be filtered by: secret_flag.', sequence: 2});
  assert.equal(raise(GIVEN, act({confirmed_total: 3, search: 'coffee'})).answer, 'applied', 'bulk-under-filter-search');
  assert.deepEqual(raise(GIVEN, act({confirmed_total: 22, search: 'coffee'})), {answer: 'conflict', reason: 'total-changed', current_total: 3});
  assert.equal(raise(GIVEN, act({confirmed_total: 22, search: ''})).answer, 'applied', 'bulk-under-filter-without-search');
  assert.equal(raise(GIVEN, act({confirmed_total: 22})).answer, 'applied', 'without the key the same');
  assert.equal(raise(GIVEN, ['bulk.apply_under_filter', {action_id: 'archive', filters: {secret: [1]}, confirmed_total: 22, search: ''}]).reason, 'filters_invalid');
});

test('the former server is as it was: it leaves the filter out and does not read the search', () => {
  const host = createReferenceHost(GIVEN);
  const answer = host.raise('query.change', {sequence: 1, query: {filters: {secret_flag: [true]}}});
  assert.deepEqual([answer.answer, answer.data.echo.filters_rejected], ['applied', ['secret_flag']]);
  assert.equal(host.raise(...act({confirmed_total: 3, search: 'coffee'})).current_total, 22);
});

const RECORDS = [...Array.from({length: 6}, (_one, at) => ({id: String(at + 1), revision: 'r1', status: at < 4 ? 'draft' : 'live', name: at % 2 ? 'coffee' : 'tea', actions: []}))];
async function list({confirm = false} = {}) {
  const host = createReferenceHost120({records: RECORDS, filters_supported: ['status'], capabilities: ['bulk-under-filter', 'count-on-request']});
  const sent = [];
  const view = new DataView();
  view.setHostPort({version: host.version, capabilities: host.capabilities, raise: async (intent, payload) => {
    if (intent === 'bulk.apply_under_filter') sent.push(plain(payload));
    if (confirm && intent === 'bulk.apply_under_filter' && !payload.confirm) return {answer: 'refused', reason: 'confirm_required', data: {confirm: {digest: 'd1', summary: 'Two records'}}};
    return host.raise(intent, plain(payload));
  }});
  const {pagination} = view;
  pagination.closest = () => view;
  pagination.setState = (state) => { Object.assign(pagination, state); };
  connect(view);
  await settle();
  const ask = async (patch, reason) => { await view.changeQuery(patch, reason); await settle(); };
  const all = () => { pagination.actionForAll = true; view._onEvent({type: 'sf-pagination-action-for-all-change', target: pagination, currentTarget: view.shadowRoot, detail: {'action-for-all': true}}); };
  return {view, host, sent, ask, all};
}

test('«for all» goes with the filters and the search all were chosen under, to what both find', async () => {
  const {view, host, sent, ask} = await list();
  await ask({filters: {status: ['draft']}}, 'filter');
  await ask({search: 'coffee'}, 'search');
  assert.equal(view.total, 2);
  assert.equal((await view.applyUnderFilter('archive', 2)).answer, 'applied');
  assert.deepEqual(sent, [{action_id: 'archive', filters: {status: ['draft']}, confirmed_total: 2, search: 'coffee'}]);
  assert.deepEqual(host.applied.at(-1).ids, ['2', '4']);
  await ask({search: ''}, 'search');
  await view.applyUnderFilter('archive', 4);
  assert.equal(sent.at(-1).search, '', 'the key is there without a search');
});

test('typed as it is, and the host\'s own question sends the same filters and search with its digest', async () => {
  const {view, sent, ask} = await list({confirm: true});
  view._ensureElements = async () => {};
  view._dialog = async () => true;
  await ask({filters: {status: ['draft']}, search: 'cof'}, 'search');
  assert.equal((await view.applyUnderFilter('archive', 2)).answer, 'applied');
  assert.deepEqual(sent, [
    {action_id: 'archive', filters: {status: ['draft']}, confirmed_total: 2, search: 'cof'},
    {action_id: 'archive', filters: {status: ['draft']}, confirmed_total: 2, search: 'cof', confirm: 'd1'},
  ]);
  await ask({search: ' cof '}, 'search');
  await view.applyUnderFilter('archive', 0);
  assert.equal(sent.at(-1).search, ' cof ');
});

test('all chosen under one search are not all of the next: nothing is sent', async () => {
  const {view, sent, ask, all} = await list();
  await ask({search: 'coffee'}, 'search');
  all();
  view.query = {...view.query, search: 'tea'};
  const answer = await view._applyToAll('archive', 3);
  assert.equal(answer.answer, 'unavailable');
  assert.deepEqual(sent, []);
});

test('a filter the server does not understand: its sentence in place of the rows, the query left to correct', async () => {
  const {view, ask} = await list();
  await ask({filters: {status: ['draft'], secret: ['x']}}, 'filter');
  assert.equal(view.getAttribute('data-state'), 'error');
  assert.equal(view.shadowRoot.status.textContent, 'The list cannot be filtered by: secret.');
  assert.deepEqual(plain(view.query.filters), {status: ['draft'], secret: ['x']});
  assert.equal(view._queryRefused, false, 'not «no access»');
  await ask({filters: {status: ['draft']}}, 'filter');
  assert.equal(view.total, 4);
});

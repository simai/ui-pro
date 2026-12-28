import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {DataView, connect, tick} from './fixtures/view-harness.mjs';

// «Для всех (N)» under a search (sf-view 1.49.0, 2026-12-28): the payload had the
// filters alone, the host answered with the number of the whole list, and the next
// press acted on all of it. simai.dataview-port 1.20.0 (a draft) adds the search.
const VERSIONS = JSON.parse(readFileSync(new URL('../src/smart/view/index.js', import.meta.url), 'utf8').match(/const SUPPORTED_PORT_VERSIONS = (\[[^\]]+\]);/u)[1]);
const EARLIER = VERSIONS.filter((one) => one !== '1.20.0');
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await tick(); };
const plain = (value) => JSON.parse(JSON.stringify(value));

// A list of 22 records, three of them found by «coffee».
async function list(version, {own = false, total = (search) => (search ? 3 : 22)} = {}) {
  const view = new DataView();
  connect(view);
  const {pagination} = view;
  pagination.setState = (state) => { Object.assign(pagination, state); };
  if (own) pagination.setAttribute('show-action-for-all', 'true');
  const one = {view, pagination, sent: [], counts: [], said: [], held: null, act: null};
  view.notify = (text) => { if (text) one.said.push(text); };
  view.setHostPort({version, capabilities: ['bulk-under-filter', 'count-on-request'], raise: async (intent, payload) => {
    if (intent === 'query.change') {
      if (one.held) await one.held;
      const {query} = payload;
      return {answer: 'applied', data: {rows: [{id: '1', name: 'one'}], columns: [{name: 'name'}], total: total(query.search),
        echo: {filters_chosen: query.filters, search: query.search, sort: query.sort, page: query.page, per_page: query.per_page}}};
    }
    if (intent === 'query.count') {
      one.counts.push(plain(payload.query));
      return {answer: 'applied', data: {total: total(payload.query.search), total_exact: true}};
    }
    one.sent.push([intent, plain(payload)]);
    if (one.act) return one.act(payload);
    const now = total(payload.search);
    return payload.confirmed_total === now ? {answer: 'applied'} : {answer: 'conflict', reason: 'total-changed', current_total: now};
  }});
  await settle();
  one.search = async (text) => { view.changeQuery({search: text, page: 1}, 'search'); await settle(); };
  one.offered = () => pagination.getAttribute('show-action-for-all');
  return one;
}

test('1.20.0: offered under a search, and the search goes with the number of what it finds', async () => {
  const one = await list('1.20.0');
  await one.search('coffee');
  assert.equal(one.offered(), 'true');
  assert.equal((await one.view.applyUnderFilter('archive', 3)).answer, 'applied');
  await one.search('');
  assert.equal((await one.view.applyUnderFilter('archive', 22)).answer, 'applied');
  assert.deepEqual(one.sent, [
    ['bulk.apply_under_filter', {action_id: 'archive', filters: {}, confirmed_total: 3, search: 'coffee'}],
    ['bulk.apply_under_filter', {action_id: 'archive', filters: {}, confirmed_total: 22, search: ''}],
  ]);
});

for (const own of [false, true]) {
  test(`every earlier edition${own ? ', the attribute written by the page' : ''}: not offered and not sent under a search, whoever asks`, async () => {
    for (const version of EARLIER) {
      const one = await list(version, {own});
      if (own || one.view.hostOffers('bulk-under-filter')) assert.equal(one.offered(), 'true', version);
      one.pagination.actionForAll = true;
      await one.search('coffee');
      assert.equal(one.offered(), own ? 'true' : null, version);
      assert.equal(one.pagination.actionForAll, false, `${version}: a box ticked before the search is not kept`);
      const answer = await one.view.applyUnderFilter('archive', 3);
      assert.deepEqual([answer.answer, answer.reason], ['unavailable', 'search-not-read'], version);
      assert.deepEqual(one.sent, [], `${version}: nothing is sent`);
      assert.equal(one.said.length, 1, `${version}: said in words`);
      await one.search('');
      await one.view.applyUnderFilter('archive', 22);
      assert.deepEqual(one.sent, [['bulk.apply_under_filter', {action_id: 'archive', filters: {}, confirmed_total: 22}]], `${version}: without a search as before, no new key`);
    }
  });
}

test('the number of another query is counted again before it is confirmed', async () => {
  const one = await list('1.20.0');
  let land;
  one.held = new Promise((next) => { land = next; });
  one.view.changeQuery({search: 'coffee', page: 1}, 'search');
  await settle();
  assert.equal(one.view.total, 22, 'the number on screen is still that of the whole list');
  const answer = await one.view.applyUnderFilter('archive', 22);
  assert.deepEqual([answer.answer, answer.reason, answer.current_total], ['conflict', 'total-counted', 3]);
  assert.deepEqual(one.counts, [{search: 'coffee', filters: {}}]);
  assert.deepEqual(one.sent, []);
  land();
  await settle();
  await one.view.applyUnderFilter('archive', 3);
  assert.equal(one.sent.length, 1);
});

test('a conflict of a query left does not put its number here', async () => {
  const one = await list('1.20.0');
  let refuse;
  one.act = () => new Promise((next) => { refuse = next; });
  one.view.applyUnderFilter('archive', 22);
  await settle();
  await one.search('coffee');
  refuse({answer: 'conflict', reason: 'total-changed', current_total: 25});
  await settle();
  assert.equal(one.view.total, 3);
});

test('a conflict of the query on screen does', async () => {
  const one = await list('1.20.0');
  one.act = () => ({answer: 'conflict', reason: 'total-changed', current_total: 25});
  await one.view.applyUnderFilter('archive', 22);
  assert.equal(one.view.total, 25);
});

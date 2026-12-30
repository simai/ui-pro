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

async function list({perPage = 25, counts = true} = {}) {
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
  // What the band says, as _renderBulkBand reads it.
  view._renderBulkBand = () => { const marked = view._bulkIds().length; one.band = marked && {marked, total: pagination.countKnown === false ? null : pagination.total, all: pagination.actionForAll}; return view; };
  const one = {view, table, pagination, sent: [], hold: null, gone: new Set(), extra: 0};
  connect(view);
  view.setHostPort({version: '1.20.0', capabilities: ['bulk-under-filter', 'row-actions', 'saved-views', 'count-on-request'], raise: async (intent, payload) => {
    if (intent === 'query.change' || intent === 'view.open') {
      if (one.hold) await one.hold;
      const query = intent === 'view.open' ? {search: '', filters: payload.key === 'services' ? {kind: 'service'} : {}, sort: [], page: 1, per_page: perPage} : payload.query;
      const found = ALL.filter((row) => !one.gone.has(row.id) && (!query.filters?.kind || row.kind === query.filters.kind) && row.title.includes(query.search ?? ''));
      const from = ((query.page ?? 1) - 1) * perPage;
      return {answer: 'applied', ...(payload.sequence == null ? {} : {sequence: payload.sequence}), data: {records: plain(query.sort?.length ? [...found].reverse() : found).slice(from, from + perPage), ...(counts ? {total: found.length + one.extra} : {has_next: from + perPage < found.length}), columns: [{name: 'title'}],
        echo: {filters_chosen: query.filters ?? {}, search: query.search ?? '', sort: query.sort ?? [], page: query.page ?? 1, per_page: perPage}}};
    }
    if (intent === 'query.count') return {answer: 'applied', data: {total: ALL.length - one.gone.size}};
    one.sent.push([intent, plain(payload)]);
    if (one.takes) { for (const id of one.takes) one.gone.add(id); setTimeout(() => view.refresh('after-write')); }
    return {answer: 'applied'};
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

const box = (one, checked) => { const t = one.table; const find = (node, seen = new Set()) => { if (!node || typeof node !== 'object' || seen.has(node)) return null; seen.add(node); if (typeof node['@change'] === 'function' && 'indeterminate' in node) return node; for (const v of Object.values(node)) { const f = find(v, seen); if (f) return f; } return null; };
  const props = find(t.TABLE_SELECT_COLUMN) ?? find(t.getDefaultSelectColumn?.()); assert.ok(props, 'the page box'); props['@change']({target: {checked}}); };
const state = (one) => ({onPage: one.marked(), marks: one.view._bulkIds().length, count: one.pagination.selectedCount, all: one.pagination.actionForAll});
const sent = (list) => list.map(([intent, p]) => [intent, p.record_ids?.length ?? p.confirmed_total]);
async function scene(name, {first, turn, filter = {}, few = false, counts = true, perPage = 25}) {
  test(name, async () => {
    const one = await list({counts, perPage}); await one.go({filters: filter}, 'filter');
    if (few) one.table.applyRowSelection('r1', true); else box(one, true);
    one.pagination.setActionForAll(true); await settle(); const was = state(one);
    await turn(one); const there = state(one); first(one); await settle();
    const now = state(one); const go = sent(await one.apply());
    console.log(name, JSON.stringify({was, there, now, go}));
    assert.equal(now.all, false); assert.equal(now.onPage < there.onPage, true); assert.deepEqual(go.filter(([i]) => i === 'bulk.apply_under_filter'), []);
  });
}
const p2 = (one) => one.go({page: 2}, 'page-change');
const off = (one) => box(one, false);
scene('V1 page 2 box off', {turn: p2, first: off});
scene('V1b no total', {turn: p2, first: off, counts: false});
scene('V1c from one mark', {turn: p2, first: off, few: true});
scene('V1d an order, box off', {turn: (one) => one.go({sort: [{key: 'title', direction: 'desc'}]}, 'sort'), first: off});
scene('V1e page 2, back to 1, box off', {turn: async (one) => { await p2(one); await one.go({page: 1}, 'page-change'); }, first: off});
scene('V1f page 3 after 2', {turn: async (one) => { await p2(one); await one.go({page: 3}, 'page-change'); }, first: off});
scene('V1g page 2 read again', {turn: async (one) => { await p2(one); one.view.refresh('after-write'); await settle(); }, first: off});
// 150 of a kind by 149: the last page has one row
scene('V2 the only row of the last page', {perPage: 149, filter: {kind: 'module'}, turn: p2, first: (one) => one.table.applyRowSelection(one.table.getTableData().rows[0].id, false)});
scene('V2b the same by its box', {perPage: 149, filter: {kind: 'module'}, turn: p2, first: off});

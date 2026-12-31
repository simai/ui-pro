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
  const one = {view, table, pagination, sent: [], hold: null, gone: new Set(), extra: 0, came: []};
  connect(view);
  view.setHostPort({version: '1.20.0', capabilities: ['bulk-under-filter', 'row-actions', 'saved-views', 'count-on-request'], raise: async (intent, payload) => {
    if (intent === 'query.change' || intent === 'view.open') {
      if (one.hold) await one.hold;
      const query = intent === 'view.open' ? {search: '', filters: payload.key === 'services' ? {kind: 'service'} : {}, sort: [], page: 1, per_page: perPage} : payload.query;
      const found = [...ALL, ...one.came].filter((row) => !one.gone.has(row.id) && (!query.filters?.kind || row.kind === query.filters.kind) && row.title.includes(query.search ?? ''));
      const from = ((query.page ?? 1) - 1) * perPage;
      return {answer: 'applied', ...(payload.sequence == null ? {} : {sequence: payload.sequence}), data: {records: plain(query.sort?.length ? [...found].reverse() : found).slice(from, from + perPage), ...(counts ? {total: found.length + one.extra} : {has_next: from + perPage < found.length}), columns: [{name: 'title'}],
        echo: {filters_chosen: query.filters ?? {}, ...(query.filters?.due ? {filters_rejected: ['due']} : {}), search: query.search ?? '', sort: query.sort ?? [], page: query.page ?? 1, per_page: perPage}}};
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

// The host leaves `due` out and says so (echo.filters_rejected): its list is the 150
// of the kind, and the condition was sent with the action and stood in the filter.
test('a condition the host left out: all are of the filter applied, by its number, whenever they were chosen', async () => {
  const one = await list();
  const due = {operator: 'period', value: 'last-7-days'};
  await one.go({filters: {kind: 'module'}}, 'filter');
  one.all();
  let land;
  one.hold = new Promise((next) => { land = next; });
  one.view.changeQuery({filters: {kind: 'module', due}}, 'filter');
  assert.deepEqual(stands(one), NOTHING, 'at once');
  one.all();
  assert.deepEqual(await one.apply(), [], 'nothing goes under a condition nobody has answered for');
  one.all();
  land();
  one.hold = null;
  await settle();
  assert.deepEqual(plain(one.view.query.filters), {kind: 'module'});
  // Chosen over the same 150 rows, before their number was sure: it is shown first.
  assert.deepEqual(await one.apply(), [], 'the first press shows the number');
  assert.deepEqual([one.band.total, one.band.all], [150, true]);
  assert.deepEqual(await one.apply(), [['bulk.apply_under_filter', {action_id: 'delete', filters: {kind: 'module'}, confirmed_total: 150, search: ''}]]);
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

const marks = (one) => plain(one.table.getSelectedRecordIds());
const CHOICES = {'a page marked whole': (one) => one.page(), 'rows marked one by one': (one) => { for (const id of ['r1', 'r7']) one.table.applyRowSelection(id, true); }};
for (const [what, choose] of Object.entries(CHOICES)) {
  test(`${what}: a filter, a search or a view ends it at once, and with the answer too`, async () => {
    for (const [how, [query, turn]] of Object.entries(WAYS)) {
      const one = await list();
      await one.go({filters: query.filters ?? {}, search: query.search ?? ''}, 'filter');
      const first = marks(one).length;
      one.table.applyRowSelection(one.table.getTableData().rows[0].id, true);
      if (what.startsWith('a page')) choose(one);
      assert.ok(marks(one).length > first, 'the scene: rows are marked');
      let land;
      one.hold = new Promise((next) => { land = next; });
      const turned = turn(one);
      assert.deepEqual([stands(one), one.pagination.selectedCount], [NOTHING, 0], `${how}: at once`);
      // Marked again over the rows on their way out.
      one.table.applyRowSelection(one.table.getTableData().rows[0].id, true);
      land();
      await turned;
      await settle();
      assert.deepEqual(stands(one), NOTHING, how);
      assert.deepEqual(await one.apply(), [], how);
    }
  });

  test(`${what}: another page, order or more rows keep each mark with its record, and mark no other`, async () => {
    const one = await list();
    choose(one);
    const chosen = marks(one);
    await one.go({page: 2}, 'page-change');
    assert.deepEqual([marks(one), one.pagination.selectedCount], [[], chosen.length], 'another page: none of its rows, the number stays');
    one.table.applyRowSelection('r30', true);
    assert.equal(one.pagination.selectedCount, chosen.length + 1);
    const [[intent, payload]] = await one.apply();
    assert.deepEqual([intent, payload.record_ids, Object.values(payload.revisions)], ['bulk.apply_selected', [...chosen, 'r30'], [...chosen, 'r30'].map(() => '1')], 'the action goes to the marked ones of both pages');

    const two = await list();
    choose(two);
    await two.go({page: 2}, 'page-change');
    await two.go({page: 1}, 'page-change');
    assert.deepEqual(marks(two), chosen, 'back: marked as they were');
    await two.go({sort: [{key: 'title', direction: 'desc'}]}, 'sort');
    assert.deepEqual([marks(two), two.pagination.selectedCount], [[], chosen.length], 'the last records first');
    await two.go({sort: []}, 'sort');
    assert.deepEqual(marks(two), chosen);
    await two.go({page: 2}, 'show-more');
    assert.deepEqual([two.view.records.length, marks(two)], [50, chosen], 'more rows');
    two.table.applyRowSelection('r1', false);
    assert.equal(two.pagination.selectedCount, chosen.length - 1);
    two.view.clearSelection();
    assert.deepEqual([marks(two), two.pagination.selectedCount, await two.apply()], [[], 0, []]);
  });
}

test('a record gone from the list takes its mark, and the one that comes into its place has none', async () => {
  const one = await list();
  one.page();
  one.gone.add('r3');
  one.view.refresh('after-write');
  await settle();
  assert.deepEqual([one.marked(), marks(one).includes('r26'), one.pagination.selectedCount], [24, false, 24]);
  // Acted on from another page: all are there still, and stay marked.
  await one.go({page: 2}, 'page-change');
  one.table.applyRowSelection('r30', true);
  assert.equal((await one.apply())[0][1].record_ids.length, 25);
  assert.deepEqual([marks(one), one.pagination.selectedCount], [['r30'], 25]);
  // An action that took some away: which ones of the first page nothing says.
  one.takes = ['r1', 'r2'];
  await one.apply();
  await settle();
  assert.deepEqual([marks(one), one.pagination.selectedCount], [['r30'], 1]);
});

test('a table alone, its rows given by the page: the box marks no row that comes after', async () => {
  const {table} = await list();
  table.setRows([{id: 'a'}, {id: 'b'}]);
  table.state = {...table.state, settingsChecked: true};
  table.updateRows((row) => ({...row, select: table.getDefaultRowCell(table.TABLE_SELECT_COLUMN, {...row, checked: true})}));
  table.setRows([{id: 'b'}, {id: 'c'}]);
  assert.deepEqual(table.getSelectedRecordIds(), ['b']);
});

test('the same list read again keeps the page marked', async () => {
  const one = await list();
  one.page();
  one.view.refresh('retry');
  await settle();
  assert.equal(one.marked(), 25);
});

// The desk's return of 25e1f287, B1 to B3 (2026-12-30).
test('a host that gives no total: the marks stay over a page, an order and more rows', async () => {
  const one = await list({counts: false});
  for (const id of ['r1', 'r7']) one.table.applyRowSelection(id, true);
  await one.go({page: 2}, 'page-change');
  assert.deepEqual([marks(one), one.band], [[], {marked: 2, total: null, all: false}]);
  await one.go({page: 1}, 'page-change');
  assert.deepEqual(marks(one), ['r1', 'r7']);
  await one.go({page: 2}, 'show-more');
  assert.deepEqual([one.view.records.length, marks(one)], [50, ['r1', 'r7']]);
  await one.go({sort: [{key: 'title', direction: 'desc'}], page: 1}, 'sort');
  assert.deepEqual([marks(one), one.band.marked], [[], 2]);
});

test('no total, or one asked for before: after an action done the marks of the pages not shown go', async () => {
  for (const asked of [false, true]) {
    const one = await list({counts: false});
    if (asked) { await one.view.count(); assert.equal(one.view.countKnown, true); }
    one.table.applyRowSelection('r1', true);
    await one.go({page: 2}, 'page-change');
    one.table.applyRowSelection('r30', true);
    one.table.applyRowSelection('r31', true);
    one.takes = ['r1', 'r30'];
    assert.equal((await one.apply())[0][1].record_ids.length, 3);
    await settle();
    assert.deepEqual([marks(one), one.view._bulkIds().length, one.band.marked], [['r31'], 1, 1], asked ? 'asked for before' : 'no total');
  }
});

test('the marked ones deleted from a page without a mark: the band goes with them', async () => {
  const one = await list();
  for (const id of ['r1', 'r7']) one.table.applyRowSelection(id, true);
  await one.go({page: 2}, 'page-change');
  assert.deepEqual(one.band, {marked: 2, total: 450, all: false});
  one.takes = ['r1', 'r7'];
  assert.equal((await one.apply()).length, 1);
  await settle();
  assert.deepEqual([one.band, one.pagination.selectedCount, one.view._bulkIds().length], [0, 0, 0]);
});

test('all chosen by one number and the list has another: nothing goes, the new one is shown, the next press is for it', async () => {
  for (const [what, turn] of Object.entries({
    'a page turned': (one) => one.go({page: 2}, 'page-change'),
    'read again': async (one) => { one.view.refresh('after-write'); await settle(); },
  })) {
    const one = await list();
    const said = [];
    one.view._showAnswer = (intent, answer) => said.push([intent, answer.answer, answer.current_total]);
    one.all();
    assert.equal(one.band.total, 450);
    one.extra = 10;
    await turn(one);
    assert.deepEqual([one.band.total, one.band.all], [460, true], `${what}: the band says the number of now`);
    said.length = 0;
    assert.deepEqual(await one.apply(), [], what);
    assert.deepEqual([said, one.band.total], [[['bulk.apply_under_filter', 'conflict', 460]], 460], what);
    assert.deepEqual((await one.apply()).map(([intent, payload]) => [intent, payload.confirmed_total]), [['bulk.apply_under_filter', 460]], what);
  }
});

test('all chosen where no number is known: it is asked for, and the action goes by it', async () => {
  const one = await list({counts: false});
  one.all();
  await settle();
  assert.equal(one.band.total, 450);
  await one.go({page: 2}, 'page-change');
  assert.deepEqual((await one.apply()).map(([intent, payload]) => [intent, payload.confirmed_total]), [['bulk.apply_under_filter', 450]]);
});

// A marked record of another page deleted by somebody else: the host refused the whole
// batch each time, and reading every page again did not help. As many may have come as
// went, so the number tells nothing; the pages do.
for (const came of [0, 1]) test(`marked and gone, ${came ? 'as many came as went' : 'the list is shorter'}: its mark goes once every page was read again without it`, async () => {
  const one = await list({perPage: 150});
  for (const id of ['r1', 'r7']) one.table.applyRowSelection(id, true);
  await one.go({page: 2}, 'page-change');
  one.table.applyRowSelection('r160', true);
  one.gone.add('r7');
  if (came) one.came.push({...ALL[0], id: 'new'});
  await one.go({page: 1}, 'page-change');
  assert.equal(one.view._bulkIds().length, 3, 'it may stand on another page now');
  await one.go({page: 2}, 'page-change');
  await one.go({page: 3}, 'page-change');
  assert.deepEqual([[...one.view._bulkIds()], one.pagination.selectedCount], [['r1', 'r160'], 2]);
});

test('«Показать ещё», then the list read again: a mark of the rows above is not taken for gone', async () => {
  const one = await list();
  one.table.applyRowSelection('r1', true);
  await one.go({page: 2}, 'show-more');
  assert.deepEqual([one.view.records.length, [...one.view._bulkIds()]], [50, ['r1']]);
  one.view.refresh('after-write');
  await settle();
  assert.deepEqual([[...one.view._bulkIds()], one.pagination.selectedCount], [['r1'], 1]);
});

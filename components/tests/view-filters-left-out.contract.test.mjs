import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';
import {DataView, connect, page, tick} from './fixtures/view-harness.mjs';

// A condition the host names in echo.filters_rejected (sf-view 1.50.0, after the
// View set's 1.57.22): it leaves the query and is named to the person, and the
// message goes by the person alone. Before it the list showed every record with
// the condition standing in the filter.
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await tick(); };
const plain = (value) => JSON.parse(JSON.stringify(value));
const COLUMNS = [{key: 'due', label: 'Due'}, {key: 'note', label: 'Note'}, {key: 'state', label: 'State'}];
const DUE = {operator: 'period', value: 'last-7-days'};
const STATE = {operator: 'in', values: ['new']};
const ONE = 'The filter «Due» was not applied. The records are shown without it.';

// The host applies `state` and leaves every other condition out, as Larena's does.
const answerTo = (query, more = {}) => {
  const filters = query.filters ?? {};
  const rejected = Object.keys(filters).filter((key) => key !== 'state');
  const total = filters.state ? 2 : 5;
  return {columns: COLUMNS, records: Array.from({length: total}, (_one, at) => ({id: String(at), revision: 'r1'})), total,
    echo: {filters_chosen: filters, filters: filters.state ? {state: filters.state} : {}, filters_rejected: rejected,
      search: query.search ?? '', sort: query.sort ?? [], page: query.page ?? 1, per_page: query.per_page ?? 25}, ...more};
};

async function list({version = '1.19.0', message = '', printed = null, views = [], open = {}} = {}) {
  const shown = [];
  page.SF = {notify: ({title, status, duration}) => {
    const same = shown.find((one) => one.title === title && one.open);
    const one = same ?? {title, status, duration, open: true, times: 0};
    if (!same) shown.push(one);
    one.times += 1;
    return {close() { one.open = false; }};
  }};
  const view = new DataView();
  view.setAttribute('collection', 'orders');
  const table = view.shadowRoot.table;
  Object.assign(table, {dropped: [], _dropFilterValues(keys) { this.dropped.push(...keys); }});
  if (printed) view._firstAnswer = {...plain(answerTo(printed)), query: printed};
  const asked = [];
  const host = {version, capabilities: ['saved-views', 'bulk-under-filter', 'row-actions'], raise: async (intent, payload) => {
    asked.push([intent, plain(payload)]);
    if (intent === 'query.change') return host.next?.(payload) ?? {answer: 'applied', ...(message ? {message} : {}), sequence: payload.sequence, data: answerTo(payload.query, {saved_views: views})};
    if (intent === 'view.open') return {answer: 'applied', data: {echo: answerTo({filters: open}).echo}};
    return {answer: 'applied'};
  }};
  view.setHostPort(host);
  connect(view);
  await settle();
  const choose = async (patch, reason) => { await view.changeQuery(patch, reason); await settle(); };
  const standing = () => shown.filter((one) => one.open).map((one) => one.title);
  return {view, table, host, asked, shown, standing, choose, status: () => view.shadowRoot.status.textContent,
    last: (intent) => asked.findLast(([one]) => one === intent)?.[1]};
}

test('a condition the host left out leaves the query and is named', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE, state: STATE}}, 'filter');
  assert.deepEqual(plain(one.view.query.filters), {state: STATE});
  assert.deepEqual(one.table.dropped, ['due']);
  assert.deepEqual(one.standing(), [ONE]);
  assert.equal(one.shown[0].status, 'warning');
  assert.equal(one.status(), ONE, 'said to a screen reader too');
  await one.view.applyUnderFilter('archive', 2);
  assert.deepEqual(one.last('bulk.apply_under_filter').filters, {state: STATE}, 'an action for all does not name it');
});

test('several are one sentence, with the values where they have words; an empty one is not named', async () => {
  const one = await list();
  one.table.getFilterField = (key) => ({key, label: key === 'due' ? 'Срок' : 'Вид'});
  one.table.getFilterOptions = () => [{value: 'a', label: 'Акт'}];
  await one.choose({filters: {due: DUE, note: {operator: 'in', values: ['a', 'b']}, kind: {operator: 'contains', value: ''}}}, 'filter');
  assert.deepEqual(one.standing(), ['Filters not applied: «Срок», «Вид: Акт, b». The records are shown without them.']);
  await one.choose({filters: {kind: {operator: 'contains', value: ''}}}, 'filter');
  assert.deepEqual(one.standing(), []);
});

test('the Framework\'s words of a condition, and the host\'s own sentence', async () => {
  const one = await list();
  page.SF.fieldRenderers = {filterWindow: {summary: (field, entry) => ({words: entry.value === 'last-7-days' ? 'in the last 7 days' : ''})}};
  await one.choose({filters: {due: DUE}}, 'filter');
  assert.deepEqual(one.standing(), ['The filter «Due: in the last 7 days» was not applied. The records are shown without it.']);
  const own = await list({message: ' This period is not known here. '});
  assert.deepEqual(own.standing(), [], 'nothing is said where every condition was applied');
  await own.choose({filters: {due: DUE}}, 'filter');
  assert.deepEqual(own.standing(), ['This period is not known here.']);
});

test('no read the person did not ask for closes the message', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  for (const reason of ['after-write', 'settings-late', 'settings-conflict', 'record-unknown', 'host-connected', 'retry']) {
    await one.view.refresh(reason);
    await settle();
    assert.deepEqual(one.standing(), [ONE], reason);
  }
  // A write, and the read that follows it.
  const reads = one.asked.length;
  await one.view._raise('record.mutate', {action_id: 'archive', record_ids: ['1'], revisions: {1: 'r1'}});
  await settle();
  assert.deepEqual(one.asked.slice(reads).map(([intent]) => intent), ['record.mutate', 'query.change']);
  assert.deepEqual(one.standing(), [ONE]);
  // The page opens a kept view: view.open, then view-switch.
  await one.view.openView('mine');
  await settle();
  assert.equal(one.last('query.change').query.filters.due, undefined);
  assert.deepEqual(one.standing(), [ONE]);
  assert.equal(one.shown[0].times, 1, 'said once');
  // A new object of the same list's port.
  one.view.setHostPort({...one.host});
  await settle();
  assert.deepEqual(one.standing(), [ONE]);
});

test('the opening of a kept view brings it: the read after it leaves it standing', async () => {
  for (const byPerson of [false, true]) {
    const one = await list({open: {due: DUE}});
    if (byPerson) await one.view._openTemplate({key: 'mine'});
    else await one.view.openView('mine');
    await settle();
    assert.equal(one.last('query.change').reason, 'view-switch');
    assert.deepEqual(one.last('query.change').query.filters, {}, 'not asked again');
    assert.deepEqual(one.standing(), [ONE]);
  }
});

test('the person\'s own change closes it, with its answer', async () => {
  for (const [patch, reason] of [[{search: 'a'}, 'search'], [{filters: {state: STATE}}, 'filter'], [{sort: []}, 'sort'], [{page: 2}, 'page-change']]) {
    const one = await list();
    await one.choose({filters: {due: DUE}}, 'filter');
    let land;
    one.host.next = (payload) => new Promise((next) => { land = () => next({answer: 'applied', sequence: payload.sequence, data: answerTo(payload.query)}); });
    const asked = one.view.changeQuery(patch, reason);
    await settle();
    assert.deepEqual(one.standing(), [ONE], `${reason}: until the answer`);
    land();
    await asked;
    assert.deepEqual(one.standing(), [], reason);
    assert.equal(one.status(), '');
  }
  // The next part of the same question is not another question.
  const more = await list();
  await more.choose({filters: {due: DUE}}, 'filter');
  await more.choose({page: 2}, 'show-more');
  assert.deepEqual(more.standing(), [ONE]);
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  await one.view._openTemplate({key: 'mine'});
  await settle();
  assert.deepEqual(one.standing(), [], 'a view the person chose');
});

test('the message does not go by time, and any other of the list does', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  one.view.notify('Another');
  assert.deepEqual(one.shown.map(({title, duration}) => [title, duration]), [[ONE, 0], ['Another', 7000]]);
  // The Framework without SF.notify: the view's own toasts.
  page.SF = undefined;
  const own = await list();
  page.SF = undefined;
  await own.choose({filters: {due: DUE}}, 'filter');
  own.view.notify('Another');
  assert.deepEqual(own.view._notice.children.map((each) => [each.getAttribute('heading'), each.getAttribute('duration')]), [[ONE, '0'], ['Another', '7000']]);
});

test('the person\'s change the host refused whole closes it; a refused read of the list\'s own does not', async () => {
  const refuse = (payload) => ({answer: 'refused', reason: 'too_many_rows', message: 'Too many records.', sequence: payload.sequence});
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  one.host.next = refuse;
  await one.view.refresh('after-write');
  await settle();
  assert.ok(one.standing().includes(ONE), 'the list\'s own read');
  await one.choose({search: 'a'}, 'search');
  assert.ok(!one.standing().includes(ONE), 'the person\'s');
  one.host.next = null;
  await one.view.refresh('retry');
  await settle();
  assert.deepEqual(one.standing(), [], 'it does not come back');
});

test('a change overtaken by a read of the list\'s own is the person\'s still; one that did not come leaves the message', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  one.host.next = () => ({answer: 'unavailable', reason: 'down'});
  await one.choose({search: 'a'}, 'search');
  assert.ok(one.standing().includes(ONE));
  one.host.next = null;
  await one.view.refresh('retry');
  await settle();
  assert.ok(!one.standing().includes(ONE));
});

test('the printed answer says it, the port\'s answer over it leaves it standing, the same or another', async () => {
  for (const other of [false, true]) {
    const query = {page: 1, search: '', sort: [], filters: {due: DUE}};
    const one = await list({printed: query, views: other ? [{key: 'v', label: 'V'}] : []});
    assert.deepEqual(one.last('query.change').query.filters, {}, 'not asked again');
    assert.deepEqual(one.standing(), [ONE]);
    assert.equal(one.shown[0].times, 1);
  }
});

test('one more left out by a read of the list\'s own is named with the first', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE, state: STATE}}, 'filter');
  one.host.next = (payload) => ({answer: 'applied', sequence: payload.sequence, data: {...answerTo(payload.query), echo: {...answerTo(payload.query).echo, filters: {}, filters_rejected: ['state']}}});
  await one.view.refresh('after-write');
  await settle();
  assert.deepEqual(one.standing(), ['Filters not applied: «Due», «State: new». The records are shown without them.']);
});

test('every reason the list is read for is named as the person\'s or its own', () => {
  const source = readFileSync(new URL('../src/smart/view/index.js', import.meta.url), 'utf8');
  const named = new Set([...source.match(/const READS = [\s\S]*?\n\}\);/u)[0].matchAll(/"([a-z-]+)"/gu)].map(([, reason]) => reason));
  const used = [...source.matchAll(/(?:\.refresh\(|\.changeQuery\(.*?, )"([a-z-]+)"\)/gu)].map(([, reason]) => reason);
  assert.ok(used.length > 14, String(used));
  assert.deepEqual(used.filter((reason) => !named.has(reason)), []);
});

test('another list under the view takes the message with the old one', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  one.view.setAttribute('collection', 'people');
  one.view.setHostPort({...one.host});
  await settle();
  assert.deepEqual(one.standing(), []);
});

test('a saved view that holds the condition does not bring it back to the table; set again, it is tried again', async () => {
  const one = await list({views: [{key: 'mine', label: 'Mine', data: {values: {due: DUE}}}]});
  await one.choose({filters: {due: DUE}}, 'filter');
  one.table.dropped = [];
  one.view._renderProjection();
  assert.deepEqual(one.table.dropped, ['due']);
  await one.choose({filters: {due: DUE}}, 'filter');
  assert.deepEqual(one.last('query.change').query.filters, {due: DUE});
  assert.deepEqual(one.standing(), [ONE]);
  // Another view the page opens names the field in a way the host applies.
  one.host.next = (payload) => ({answer: 'applied', sequence: payload.sequence, data: {...answerTo(payload.query), echo: {...answerTo(payload.query).echo, filters_chosen: {due: STATE}, filters: {due: STATE}, filters_rejected: []}}});
  one.table.dropped = [];
  await one.view.openView('other');
  await settle();
  one.view._renderProjection();
  assert.deepEqual(plain(one.view.query.filters), {due: STATE});
  assert.deepEqual(one.table.dropped.slice(1), [], 'it stays in the table');
});

// A list opened by a reload is answered before the Framework's words of a condition and the
// page's language are here (the View set's 1.57.22): the name in the query stood for good.
const PERIOD = 'The filter «Due: in the last 7 days» was not applied. The records are shown without it.';
const WORDS = {summary: () => ({words: 'in the last 7 days'})};

test('the words of the condition come after the answer: the message says them, once', async () => {
  const one = await list();
  let come;
  let asked = 0;
  page.SF.whenFieldRenderers = () => { asked += 1; return new Promise((done) => { come = done; }); };
  await one.choose({filters: {due: DUE}}, 'filter');
  assert.deepEqual([one.standing(), one.status()], [[ONE], ONE]);
  page.SF.fieldRenderers = {filterWindow: WORDS};
  come();
  await settle();
  assert.deepEqual([one.standing(), one.status()], [[PERIOD], PERIOD]);
  assert.deepEqual([asked, one.shown.length], [1, 2]);
  await one.view.refresh('after-write');
  await settle();
  assert.deepEqual([one.standing(), one.shown.length], [[PERIOD], 2], 'the list\'s own read leaves it');
  await one.choose({search: 'a'}, 'search');
  assert.deepEqual([one.standing(), one.status()], [[], '']);
  one.view._sayRefusedAgain();
  assert.deepEqual(one.standing(), [], 'gone, it is not said again');
});

test('the page\'s language comes after the answer: the message is said in it; off the page nobody listens', async () => {
  const one = await list();
  const heard = new Set();
  page.SF.language = {onChange: (listener) => { heard.add(listener); return () => heard.delete(listener); }};
  one.view.disconnectedCallback();
  connect(one.view);
  await settle();
  assert.equal(heard.size, 1);
  one.table.getFilterField = (key) => ({key, label: 'Due'});
  await one.choose({filters: {due: DUE}}, 'filter');
  const say = () => { for (const listener of [...heard]) listener(); };
  say();
  assert.equal(one.shown.length, 1, 'the same words are not said twice');
  one.table.getFilterField = (key) => ({key, label: 'Срок'});
  say();
  const said = ONE.replace('Due', 'Срок');
  assert.deepEqual([one.standing(), one.status()], [[said], said]);
  one.view.disconnectedCallback();
  assert.equal(heard.size, 0);
});

test('closed by the person, or the host\'s own sentence: words that come later show nothing', async () => {
  const one = await list();
  await one.choose({filters: {due: DUE}}, 'filter');
  one.view._refusedNotice.close = () => false;
  one.shown[0].open = false;
  page.SF.fieldRenderers = {filterWindow: WORDS};
  one.view._sayRefusedAgain();
  assert.deepEqual([one.standing(), one.shown.length, one.status()], [[], 1, PERIOD]);
  const own = await list({message: 'This period is not known here.'});
  let asked = 0;
  page.SF.whenFieldRenderers = async () => { asked += 1; };
  await own.choose({filters: {due: DUE}}, 'filter');
  page.SF.fieldRenderers = {filterWindow: WORDS};
  own.view._sayRefusedAgain();
  assert.deepEqual([own.standing(), own.shown.length, asked], [['This period is not known here.'], 1, 0]);
});

test('without the page\'s notices the words that come later take the place of the first', async () => {
  const one = await list();
  page.SF = undefined;
  await one.choose({filters: {due: DUE}}, 'filter');
  const said = () => (one.view._notice?.children ?? []).map((each) => each.getAttribute('heading'));
  assert.deepEqual(said(), [ONE]);
  page.SF = {fieldRenderers: {filterWindow: WORDS}};
  one.view._sayRefusedAgain();
  assert.deepEqual(said(), [PERIOD]);
  one.view._notice.children[0].dispatchEvent({type: 'sf-toast-closed'});
  page.SF = undefined;
  one.view._sayRefusedAgain();
  assert.deepEqual(said(), []);
});

test('without the page\'s notices: beside the view\'s own message, and by its cross', async () => {
  const one = await list();
  page.SF = undefined;
  await one.choose({filters: {due: DUE}}, 'filter');
  const toasts = () => (one.view._notice?.children ?? []);
  const [toast] = toasts();
  assert.equal(toast.getAttribute('heading'), ONE);
  one.view.notify('Another');
  assert.deepEqual(toasts().map((each) => each.getAttribute('heading')), [ONE, 'Another']);
  await one.view.refresh('after-write');
  await settle();
  assert.deepEqual(toasts().map((each) => each.getAttribute('heading')), [ONE]);
  toast.dispatchEvent({type: 'sf-toast-closed'});
  assert.deepEqual(toasts(), []);
  await one.view.refresh('after-write');
  await settle();
  assert.deepEqual(toasts(), []);
});

test('the table takes the condition off without an event and keeps the field', () => {
  const Table = tableClass();
  const table = new Table();
  table.setFilterFields(['due', 'state'].map((key) => ({key, label: key, filter: {control: 'text'}})));
  table.setTemplates({mine: {key: 'mine', label: 'Mine', selected: true, data: {values: {due: DUE, state: STATE},
    tags: {due: {active: true, label: 'due', control: 'text', count: 1}, state: {active: true, label: 'state', control: 'text'}}}}});
  table.events.splice(0);
  table._dropFilterValues(['due', 'gone']);
  assert.deepEqual(plain(table.getCurrentFilterValues()), {state: STATE});
  assert.deepEqual(plain(table.getCurrentFilterTags().due), {active: true, label: 'due', control: 'text'});
  assert.deepEqual(table.events, []);
});

test('the words are the View set\'s, in both languages', () => {
  const words = (name) => JSON.parse(readFileSync(new URL(`../src/smart/view/lang/${name}.json`, import.meta.url), 'utf8')).words
    ?? JSON.parse(readFileSync(new URL(`../src/smart/view/lang/${name}.json`, import.meta.url), 'utf8'));
  const text = JSON.stringify([words('en'), words('ru')]);
  for (const sentence of ['The filter {filters} was not applied. The records are shown without it.', 'Filters not applied: {filters}. The records are shown without them.',
    'Фильтр {filters} не применён. Показаны записи без него.', 'Не применены фильтры: {filters}. Показаны записи без них.']) assert.ok(text.includes(sentence), sentence);
});

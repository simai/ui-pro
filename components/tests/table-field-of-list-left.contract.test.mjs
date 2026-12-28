import assert from 'node:assert/strict';
import test from 'node:test';
import {tableClass} from './fixtures/class-harness.mjs';

// A field typed in says its last change while the render takes it off the page (Chrome),
// so a handler runs after the list it was drawn for is left (sf-view-table 1.45.22).
// By real typing: tests/browser/view-another-list.browser.mjs, the scenes «typed».
const FIELDS = [{key: 'title', label: 'Название', filter: {control: 'text'}}];
function table() {
  let focused = null;
  const Table = tableClass({render: (content) => { if (content === null) { const say = focused; focused = null; say?.(); } }});
  const one = new Table();
  for (const quiet of ['stopContextMenuPositions', 'hidePortal', 'unbindContextEvent', 'unbindContextViewport', 'clearSelection']) one[quiet] = () => {};
  one.getPortalContainer = () => ({});
  one.setFilterFields(FIELDS);
  one.type = (value) => { focused = () => one.patchTempFilterValue('title', {value, operator: 'contains'}); };
  one.state.contextMenu = {open: true, menu: 'tag-settings'};
  one.getCurrentFilterValues();
  return one;
}
const draft = (one) => one.getPendingFilterState().values ?? {};

test('a condition typed for the list left does not stand in the filter of the next one', () => {
  const one = table();
  one.type('typed for the first list');
  one._leaveList({left: () => true});
  assert.deepEqual([one.tempSettings, draft(one), one.state.contextMenu.open], [null, {}, false]);
});

test('a window closed by Esc or a press outside takes its last change with it', () => {
  const one = table();
  one.isContextMenuEvent = () => false;
  one.type('not applied');
  one.contextEvent({});
  assert.equal(one.tempSettings, null);
});

test('a table taken off the page with its window open brings no condition back with it', () => {
  const one = table();
  Object.getPrototypeOf(Object.getPrototypeOf(one)).disconnectedCallback ??= () => {};
  for (const quiet of ['unBindHoverEvent', 'unbindColumnResizeEvent', 'unbindColumnDragEvent', 'clearSearchDebounce']) one[quiet] = () => {};
  one._portalContainer = {remove() {}};
  one.type('not applied');
  one.disconnectedCallback();
  assert.deepEqual([one.tempSettings, draft(one)], [null, {}]);
});

test('a window that gives way to another one of the same filter keeps what was set in it', () => {
  const one = table();
  one.patchTempFilterValue('title', {value: 'set', operator: 'contains'});
  one.closeContextMenu(false);
  assert.equal(draft(one).title.value, 'set');
});

test('a search typed and not sent yet stays with the list left; typed while the next one loads, it is sent', (t) => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const one = table();
  const box = {value: 'typed'};
  one.querySelector = (selector) => (selector.includes('sf_table_search') ? box : null);
  const sent = () => one.events.filter(([name]) => name === 'search-change').map(([, detail]) => detail.search);
  one.scheduleSearchChange({value: 'typed'});
  one._leaveList({left: () => true});
  t.mock.timers.tick(600);
  assert.deepEqual([sent(), box.value], [[], '']);
  box.value = 'for the new';
  one.scheduleSearchChange({value: 'for the new'});
  one._leaveList({left: () => false});
  t.mock.timers.tick(600);
  assert.deepEqual([sent(), box.value], [['for the new'], 'for the new']);
});

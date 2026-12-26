import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {drawn, fromSource, handlers, tableClass} from './fixtures/class-harness.mjs';

// Repairs of the View set's sf-view-table 1.45.9, 1.46.3 and 1.46.4.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = 'src/smart/view-table/js/templates/default.js';
const Table = tableClass();

test('a row that offers no action draws no «≡»', () => {
  const one = new Table();
  const kind = (row) => {
    const cell = {settings: {component: {type: 'button-icon', props: {icon: 'menu', '@click': () => {}}}}};
    return one.rowMarkupCell({...cell, ...row}, {key: 'settings'})?.kind;
  };
  one.ACTIONS_SETTINGS_ROW = [{id: 'publish', name: 'Опубликовать'}, {id: 'group:x', members: [{id: 'copy'}]}];
  assert.deepEqual([kind({actions: ['publish']}), kind({actions: ['copy']}), kind({}), kind({actions: []})], ['menu', 'menu', 'menu', 'empty']);
  one.ACTIONS_SETTINGS_ROW = [];
  assert.equal(kind({}), 'empty');
  one.getPropsContext = () => ({rowReorder: true});
  assert.equal(kind({}), 'menu');
});

test('the phone list has the host\'s toolbar actions', () => {
  const opened = [];
  const toolbar = (items) => fromSource(TEMPLATE, 'renderListToolbar')({settings: true, filterText: '', component: {
    state: {search: {value: ''}, sort: {}, toolbarActions: items}, getCurrentFilterTags: () => ({}), getCurrentFilterValues: () => ({}),
    offersFilter: () => false, getColumns: () => [], text: (key) => key, openContextMenu: (_event, options) => opened.push(options.menu)}});
  assert.doesNotMatch(drawn(toolbar([])), /more_horiz/u);
  const one = toolbar([{id: 'all', label: 'Опубликовать всё'}]);
  assert.match(drawn(one), /more_horiz.*contextViewActionsLabel/su);
  for (const press of handlers(one, 'click', '')) press({});
  assert.deepEqual(opened, ['toolbar-actions']);
});

test('values wrap in a row of the phone list', () => {
  const css = readFileSync(resolve(root, 'src/smart/view-table/js/templates/default.css'), 'utf8');
  assert.match(css, /\.sf-table-list-value > \.sf-table-cell-values \{\s*flex-wrap: wrap;/u);
  assert.match(css, /:not\(\.sf-table-list-value\) > \.sf-table-cell-values > \* > \* \{\s*flex: none;/u);
});

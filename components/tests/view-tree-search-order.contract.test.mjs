import assert from 'node:assert/strict';
import test from 'node:test';
import {connect, DataView, tick} from './fixtures/view-harness.mjs';

// A search or a filter over a tree is answered with a flat list of nodes, each with its
// path (tree.mode "flattened"). Its rows could be dragged, and record.reorder went to the
// host for nodes of different parents (sf-view 1.49.10; the View set's 1.56.3).
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await tick(); };

async function offered(mode, capabilities = ['tree', 'tree-move', 'row-reorder']) {
  const view = new DataView();
  view.notify = () => {};
  connect(view);
  view.setHostPort({version: '1.18.0', capabilities, raise: async (intent, payload) => ({answer: 'applied', sequence: payload.sequence,
    data: {total: 1, columns: [{key: 'title'}], records: [{id: 'team', revision: 'r1', title: 'Team', path: ['Site'], parent: 'site'}], ...(mode ? {tree: {mode}} : {})}})});
  await settle();
  return view.table.getAttribute('row-reorder');
}

for (const mode of ['tree', 'flattened']) test(`${mode}: the rows are not dragged into another order`, async () => {
  assert.equal(await offered(mode), 'false');
});

for (const mode of ['flat', null]) test(`${mode ?? 'no tree'}: the rows are dragged where the host offers it, and only there`, async () => {
  assert.equal(await offered(mode), 'true');
  assert.equal(await offered(mode, ['tree']), 'false');
});

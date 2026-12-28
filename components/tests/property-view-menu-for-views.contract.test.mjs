import assert from 'node:assert/strict';
import test from 'node:test';
import {drawn, fromSource} from './fixtures/class-harness.mjs';

// The views of a card are chosen in its «⋯». Beside the page (not in a panel) the row of
// the menu was drawn for the page's own actions, its menu or an entry of the card's, and
// not for the views: a card with several views and nothing else had no way to choose one
// (sf-view-properties 1.42.13).
const template = 'src/smart/view-properties/js/templates/default.js';
const body = fromSource(template, 'renderBody');
const views = (count) => Array.from({length: count}, (_, at) => ({id: `v${at}`, label: `V${at}`}));
const menus = ({profiles = [], items = [], slots = [], panel = false}) => {
  const html = drawn(body({panel, viewProfiles: profiles, panelMenuItems: items, hasHostSlot: (name) => slots.includes(name), hostSlot: () => 'hosted',
    sections: [], visible: (list) => list ?? [], changed: new Map(), errors: new Map(), recordActions: [], mode: 'view', component: {}}));
  return [html.match(/data-action="menu"/gu)?.length ?? 0, html.match(/class="sf-property-view-host-actions/gu)?.length ?? 0];
};

test('several views are reason enough for «⋯», one or none is not', () => {
  assert.deepEqual(menus({profiles: views(2)}), [1, 1]);
  assert.deepEqual(menus({profiles: views(1)}), [0, 0]);
  assert.deepEqual(menus({}), [0, 0]);
});

test('its other reasons stay, and the page\'s own actions alone bring no menu', () => {
  assert.deepEqual(menus({items: [{id: 'configure'}]}), [1, 1]);
  assert.deepEqual(menus({slots: ['menu']}), [1, 1]);
  assert.deepEqual(menus({slots: ['actions']}), [0, 1]);
  assert.deepEqual(menus({slots: ['actions'], profiles: views(1)}), [0, 1]);
  assert.deepEqual(menus({slots: ['actions'], profiles: views(3)}), [1, 1]);
});

test('arranged, the foot carries the choice of the view; in a panel the head has the menu', () => {
  const menu = fromSource(template, 'renderMenuControl');
  const context = {viewProfiles: views(2), panelMenuItems: [], hasHostSlot: () => false, component: {}};
  assert.match(drawn(menu(context)), /data-action="menu"/u);
  assert.equal(drawn(menu({...context, configuring: true})), '');
  assert.deepEqual(menus({profiles: views(2), panel: true}), [0, 0]);
});

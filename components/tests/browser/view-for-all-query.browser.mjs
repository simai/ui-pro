#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// All of a filter chosen and the filter cleared: the choice became all of the list,
// and an action went to 450 records where 150 were chosen (desk, 2026-12-30;
// sf-view 1.49.7). The host has 450 records, 150 of a kind, 50 found by a word.
// The page is marked by its box and «Для всех» by its own, as a person does:
// - a filter cleared, a search cleared or begun, another view: the marks and the band
//   are gone, and a row marked then is that row alone;
// - another page or order: the rows are marked, «Для всех» holds, and Apply sends the
//   filters chosen with 150.
// The same with two rows marked one by one (sf-view 1.49.8): they go at once with the
// filter, the search and the view; another page keeps them out of sight, counted by the
// band, and Apply sends the two; back on the page they are marked.
// And three of the desk's (sf-view 1.49.9), the words of the band read: a host without a
// total; the two marked deleted from the page that shows none of them; ten records come
// between the choice of all and the press: nothing goes, the band says the new number, the
// next press is for it.
// All chosen and the rows of another page unmarked, page 2 whole or the only row of the
// last page: «Для всех» ends, and the action goes to the ten marked before (the desk's
// return of View 1.30.1; right here by the units, asked by real presses).
// The band is redrawn with every answer (sf-view 1.49.9), so an answer that comes under a
// person's hand is asked too, the list read again and another page: the list of actions
// stays open in every frame, the focus stays on the very node, an action is chosen from
// that list, and Enter on Apply sends it.
import {probe} from '../fixtures/probe-stand.mjs';

const BODY = `<sf-view id="v" aria-label="Решения"><sf-view-table id="t" slot="content" layout="table" aria-label="Решения"></sf-view-table>
<sf-pagination id="p" slot="pagination" actions="archive:В архив"></sf-pagination></sf-view>
<script>
window.sent = [];
window.host = {counts: true, extra: 0, gone: [], takes: false};
// The word is found among the modules too: a search begun under a filter finds both.
var ALL = [];
for (var i = 0; i < 450; i += 1) ALL.push({id: 'r' + (i + 1), revision: '1', actions: ['view'], title: (i % 9 === 3 ? 'Биллинг ' : 'Решение ') + (1001 + i), kind: ['module', 'service', 'report'][i % 3]});
var port = {version: '1.20.0', capabilities: ['row-actions', 'bulk-under-filter', 'saved-views'], raise: function (intent, p) {
  if (intent !== 'query.change' && intent !== 'view.open') { window.sent.push({intent: intent, payload: JSON.parse(JSON.stringify(p))}); if (window.host.takes) window.host.gone = p.record_ids; return Promise.resolve({answer: 'applied'}); }
  var q = intent === 'view.open' ? {filters: {kind: 'service'}} : p.query;
  var found = ALL.filter(function (row) { return window.host.gone.indexOf(row.id) < 0 && (!(q.filters || {}).kind || row.kind === q.filters.kind) && row.title.indexOf(q.search || '') >= 0; });
  if ((q.sort || []).length) found.reverse();
  var page = q.page || 1;
  var number = window.host.counts ? {total: found.length + window.host.extra} : {has_next: page * 10 < found.length};
  return Promise.resolve({answer: 'applied', sequence: p.sequence, data: Object.assign(number, {records: found.slice((page - 1) * 10, page * 10), columns: [{key: 'title', label: 'Название', sortable: true}, {key: 'kind', label: 'Тип'}],
    saved_views: [{key: 'services', label: 'Сервисы'}], echo: {filters_chosen: q.filters || {}, search: q.search || '', sort: q.sort || [], page: page, per_page: 10}})});
}};
customElements.whenDefined('sf-view').then(function () { var view = document.getElementById('v'); view.setHostPort(port); view.changeQuery({per_page: 10}, 'page-size-change'); });
</script>`;
const TURNS = [
  ['a filter cleared', {filters: {kind: 'module'}}, {filters: {}}, 'filter', false],
  ['a search cleared', {search: 'Биллинг'}, {search: ''}, 'search', false],
  ['a search begun', {filters: {kind: 'module'}}, {search: 'Биллинг'}, 'search', false],
  ['another view', {filters: {kind: 'module'}}, 'services', '', false],
  ['another page', {filters: {kind: 'module'}}, {page: 2}, 'page-change', true],
  ['another order', {filters: {kind: 'module'}}, {sort: [{key: 'title', direction: 'desc'}]}, 'sort', true],
];
const scenes = [];
for (const width of [1440, 390]) for (const [name, last] of [['page 2 unmarked', 0], ['the only row of the last page unmarked', 15]]) scenes.push({name, width, theme: 'light', loads: 1, from: {filters: {kind: 'module'}}, off: last || 2, single: last > 0});
const DESK = ['no total', 'deleted from another page', 'ten records come', 'an answer under the hand'];
for (const width of [1440, 390]) for (const name of DESK) scenes.push({name, width, theme: 'light', loads: 1, desk: name});
for (const width of [1440, 390]) for (const [name, from, to, reason, kept] of TURNS) for (const rows of [false, true]) scenes.push({name: rows ? `${name}, two rows` : name, width, theme: 'light', loads: 1, from, to, reason, kept, rows});

await probe({ok: 'VIEW_FOR_ALL_QUERY_OK', body: BODY, scenes, steps: async ({page, scene, want, press}) => {
  const settle = () => page.waitForTimeout(700);
  const boxes = page.locator('#t input[type="checkbox"]');
  await page.locator('#t').getByText('Решение 1001').first().waitFor({state: 'visible', timeout: 20000});
  const go = async (to, reason) => { await page.evaluate(([where, why]) => { const view = document.getElementById('v'); return void (typeof where === 'string' ? view.openView(where) : view.changeQuery(where, why)); }, [to, reason]); await settle(); };
  const look = () => page.evaluate(() => {
    const all = document.querySelector('#v [data-sf-bulk="for-all"]');
    return {marked: document.getElementById('t').selection.length, band: Boolean(document.querySelector('#v [slot="bulk"]')), all: Boolean(all?.querySelector('input')?.checked), total: document.getElementById('v').total, words: [...document.querySelectorAll('#v [data-sf-bulk="count"], #v [data-sf-bulk="for-all"]')].map((node) => node.textContent.trim() || node.getAttribute('label')), sent: window.sent.splice(0)};
  });
  const apply = async () => { await page.evaluate(() => document.getElementById('p').setAction('archive')); await settle(); await press(page.locator('#v [data-sf-bulk="apply"] button, button[data-sf-bulk="apply"]')); await settle(); };
  if (scene.desk) {
    const turn = (page) => go({page}, 'page-change');
    const says = (seen, number) => (seen.words ?? []).join(' ').split(/\D+/u).includes(String(number));
    if (scene.desk === 'no total') { await page.evaluate(() => { window.host.counts = false; }); await go({search: 'Решение'}, 'search'); }
    for (const at of [0, 1]) await press(page.locator('#t tbody').getByRole('checkbox').nth(at));
    await settle();
    if (scene.desk === 'an answer under the hand') {
      // The action is seen in the list, wherever the list is laid.
      await page.evaluate(() => {
        window.open_ = () => [...document.querySelectorAll('[data-value="archive"]')].some((node) => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
        window.hold = () => { window.held = document.activeElement; window.shut = 0; window.watching = true; const frame = () => { if (!window.watching) return; if (!window.open_()) window.shut += 1; requestAnimationFrame(frame); }; frame(); };
        window.kept = () => { window.watching = false; const at = document.activeElement; return {open: window.open_(), shut: window.shut, same: at === window.held && at !== document.body, was: window.held?.outerHTML.slice(0, 120), now: at?.outerHTML.slice(0, 120)}; };
      });
      const answers = [['read again', async () => { await page.evaluate(() => { window.host.extra += 10; document.getElementById('v').refresh('after-write'); }); await settle(); }], ['another page', () => turn(2)]];
      const field = page.locator('#v [data-sf-bulk="actions"] .sf-dropdown-field');
      want(!await page.evaluate(() => window.open_()), 'the scene: the list of actions is open before the press');
      await press(field);
      await settle();
      want(await page.evaluate(() => window.open_()), 'the scene: the list of actions has not opened');
      for (const [what, answer] of answers) {
        await page.evaluate(() => window.hold());
        await answer();
        const list = await page.evaluate(() => window.kept());
        want(list.open && list.shut === 0, `${what}: the open list of actions shuts with the answer`, list);
        want(list.same, `${what}: the open list of actions loses the focus with the answer`, list);
      }
      if (!await page.evaluate(() => window.open_())) return;
      await press(page.locator('[data-value="archive"]:visible'));
      await settle();
      want(await page.evaluate(() => document.getElementById('p').action) === 'archive', 'the action pressed in the list is not chosen');
      await turn(1);
      await page.locator('#v [data-sf-bulk="apply"] button, button[data-sf-bulk="apply"]').first().focus();
      for (const [what, answer] of answers) {
        await page.evaluate(() => window.hold());
        await answer();
        const button = await page.evaluate(() => window.kept());
        want(button.same, `${what}: Apply loses the focus with the answer`, button);
      }
      await page.keyboard.press('Enter');
      await settle();
      const {sent} = await look();
      want(sent.length === 1 && sent[0].payload.record_ids?.length === 2, 'Enter on Apply does not send the two marked', sent);
      return;
    }
    if (scene.desk === 'ten records come') {
      await press(page.locator('#v [data-sf-bulk="for-all"]').getByRole('checkbox'));
      await settle();
      const chosen = await look();
      want(chosen.all && says(chosen, 450), 'the scene: the band does not say all 450', chosen);
      await page.evaluate(() => { window.host.extra = 10; });
      await turn(2);
      await apply();
      const first = await look();
      want(first.sent.length === 0, 'an action went for a number nobody chose', first);
      want(first.all && says(first, 460), 'the band does not say the new number', first);
      // Known, the Framework's: on a phone the message lies over Apply and, a warning, stays
      // until it is closed. Said on a line of its own; nowhere else may it cover the button.
      const covered = await page.evaluate(() => { const box = document.querySelector('#v [data-sf-bulk="apply"]').getBoundingClientRect(); return Boolean(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('.sf-notifications')); });
      if (covered && scene.width === 390) console.log(`KNOWN the notice covers «Применить» at ${scene.width}`);
      want(!covered || scene.width === 390, 'the notice covers Apply');
      await press(page.locator('.sf-notifications [data-close], .sf-notifications [data-toast-close]'));
      await settle();
      await press(page.locator('#v [data-sf-bulk="apply"] button, button[data-sf-bulk="apply"]'));
      await settle();
      const next = await look();
      want(next.sent.length === 1 && next.sent[0].payload.confirmed_total === 460, 'the next press is not for the new number', next);
      return;
    }
    await turn(2);
    const away = await look();
    want(away.marked === 0 && away.band && says(away, 2), 'the marks of the page before are lost with it', away);
    if (scene.desk === 'no total') {
      await turn(1);
      const back = await look();
      want(back.marked === 2 && says(back, 2), 'back, the rows are not marked', back);
      return;
    }
    await page.evaluate(() => { window.host.takes = true; });
    await apply();
    const after = await look();
    want(after.sent.length === 1 && after.sent[0].payload.record_ids.length === 2, 'the action does not go to the two marked', after);
    want(!after.band, 'the band stays over marks that are gone', after);
    return;
  }
  // 141 of the 150: fifteen pages, one row on the last.
  if (scene.single) await page.evaluate(() => { for (let k = 141; k < 150; k += 1) window.host.gone.push(`r${3 * k + 1}`); });
  await go(scene.from, 'filter');
  if (scene.rows) {
    for (const at of [0, 1]) await press(page.locator('#t tbody').getByRole('checkbox').nth(at));
    await settle();
    const ids = await page.evaluate(() => [...document.getElementById('t').selection]);
    want(ids.length === 2 && (await look()).band, 'the scene: two rows are not marked', ids);
    await go(scene.to, scene.reason);
    const then = await look();
    if (!scene.kept) return void want(then.marked === 0 && !then.band, 'rows marked have gone over to another list', then);
    want(then.marked === 0 && then.band && !then.all, 'the marks have not stayed with their records', then);
    await apply();
    const {sent} = await look();
    want(sent.length === 1 && sent[0].intent === 'bulk.apply_selected' && sent[0].payload.record_ids.join() === ids.join(), 'the action does not go to the two marked', sent);
    await go(scene.reason === 'sort' ? {sort: []} : {page: 1}, scene.reason);
    const back = await page.evaluate(() => [...document.getElementById('t').selection]);
    want(back.join() === ids.join(), 'back, the rows are not marked', back);
    return;
  }
  // The boxes of the rows, each by its own: a list on a phone has no box over them.
  const count = () => page.evaluate(() => document.getElementById('t').getTableData().rows.length);
  const whole = async () => {
    const all = await count();
    // By its label: a marked box has the icon over its input, both in the one label.
    if (await boxes.count() > all) await press(page.locator('#t thead label').first());
    else for (let at = 0; at < all; at += 1) await press(page.locator('#t').getByRole('checkbox').nth(at));
    await settle();
  };
  const rows = await count();
  await whole();
  await press(page.locator('#v [data-sf-bulk="for-all"]').getByRole('checkbox'));
  await settle();
  const chosen = await look();
  want(chosen.marked === rows && chosen.all, 'the scene: not all are chosen', chosen);
  if (scene.off) {
    await go({page: scene.off}, 'page-change');
    const there = await look();
    want(there.all && there.marked === (scene.single ? 1 : 10), 'the scene: the rows of the page opened are not marked with all', there);
    if (scene.single) { await press(page.locator('#t tbody').getByRole('checkbox')); await settle(); } else await whole();
    const left = await look();
    want(left.marked === 0 && !left.all && left.band, 'the rows are unmarked and all are chosen still', left);
    await apply();
    const {sent} = await look();
    want(sent.length === 1 && sent[0].intent === 'bulk.apply_selected' && sent[0].payload.record_ids.length === rows, 'the action does not go to the ten marked before', sent);
    return;
  }
  await go(scene.to, scene.reason);
  const now = await look();
  if (scene.kept) {
    want(now.marked === rows && now.all, 'the choice of all has not stayed', now);
    await apply();
    const {sent} = await look();
    want(sent.length === 1 && sent[0].intent === 'bulk.apply_under_filter' && sent[0].payload.confirmed_total === 150 && sent[0].payload.filters.kind === 'module', 'the action does not go to the 150 chosen', sent);
    return;
  }
  want(now.marked === 0 && !now.band, 'the choice of all has gone over to another list', now);
  if (now.marked) return;
  await press(page.locator('#t tbody').getByRole('checkbox'));
  await settle();
  const one = await look();
  want(one.marked === 1 && !one.all, 'a row marked then is not that row alone', one);
  await apply();
  const {sent} = await look();
  want(sent.length === 1 && sent[0].intent === 'bulk.apply_selected' && sent[0].payload.record_ids.length === 1, 'the action does not go to the one row', sent);
}});

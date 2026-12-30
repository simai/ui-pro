// The view folders of this package against the View set's newest release.
//
// sf-view, sf-view-table and sf-view-properties are released by simai/ui-view
// (the View set). ui-pro still ships its own copies of the three folders until
// the pro bundle takes them from a View release (ui-control
// control/SETS-SPLIT-PLAN-2026-11-05.md, sections 5 and 6), and
// tests/view-folders-frozen.contract.test.mjs pins each copy's tree. That guard
// stops a change made here; it says nothing when the View set moves on. So a
// fix released in View did not reach the copies: View 1.27.0 (2026-12-14)
// fixed the record card tabs (one sf-view reused for every related group,
// Larena), and pro e8a7368 still shipped the defect (ui-control desk note R4
// of 0f5e1babc).
//
// TAKEN names the newest View release whose changes to the three folders this
// package has taken, ported, or decided not to port. The check reads the View
// set's release tags (view-<12>) in a ui-view checkout and fails when the
// newest release by version holds any of the three folders at another tree
// than TAKEN's: View released a change to a component ui-pro ships, and pro
// has not looked at it. To go green: take the release (the bundle, or the
// released folders with tests/view-folders-frozen updated), or port its
// changes to the copies (as for 1.27.0, 1.27.1, 1.28.0 and 1.28.2 here), or record why a change does not
// apply; then move TAKEN to that release.
//
// The ui-view checkout is UI_VIEW_ROOT, else ui-view beside the main ui-pro
// checkout (found through git's common directory, so any worktree of ui-pro
// finds it). No checkout is a failure, not a skip: this guard is the only one
// that sees View move. Fetch ui-view's tags first; a release the checkout has
// not fetched is not seen.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import test from 'node:test';

// view-e75569bc3251: `git -C ui-view rev-parse view-e75569bc3251:package/src/smart/<folder>`.
// View 1.30.1 (sf-view 1.57.17, sf-view-table 1.46.31, sf-view-properties 1.47.32; 1.30.0 was
// not taken by itself), looked at 2026-12-30 by its repaired faults, against its CHANGELOG.
// Data, or an act on the wrong records:
// - ported before the release: another list under the view, the search in an action under the
//   filter, the columns of each view, marks and «for all» by their query (sf-view 1.48.3 to
//   1.49.9, sf-view-table 1.45.13 to 1.45.31); a record turned, a file or a save on its way, a
//   control by its key, a mistake kept, what is typed under a save (sf-view-properties 1.42.5
//   to 1.42.31);
// - ported on this look: a page that turns the card inside the created event (1.47.22, 1.47.26),
//   sf-view-properties 1.42.32; no order by hand in a search over a tree (1.56.3), sf-view 1.49.10;
//   a view saved under the name of one there keeps its roles and layout (1.56.3), sf-view 1.49.11 and 1.49.12.
// Nothing to port, this copy has no such part: the list head, saved filters, the history entry,
// board, cards and calendar, the flow, the editor of a text in a cell, sf-bulk-actions and what
// it says after an action (1.56.4, 1.56.6), menus through SF.menu.open.
// On data, missed on this look and at 1.29.0, found 2026-12-30 (the list below said that nothing
// left was on data):
// - the move window chose the first place for the person (1.54.3, d4c0f315), sf-view 1.49.15;
// - a create answered later than ten seconds could be sent twice (sf-view-properties 1.42.0 of
//   the View set, 554cae15; «the busy save buttons» under Later below), sf-view-properties
//   1.42.38. A create alone is held without a clock and shows the loading here; a save of a
//   record there already keeps its ten seconds, for its revision stops the second one.
// Left for a later round, read again 2026-12-30, not on data:
// - move and create by their names in a search over a tree (1.56.3); words of their own for
//   columns not saved (43067f94); an order or a page size as a change of the view (1.56.3);
// - every width kept and one edge dragged: the last column takes the room, the others stand
//   (1.46.9, 1.46.12);
// - the values just sent, shown until the record made is read (1.47.17); the saves of the
//   arranging bar drawn off while the record is on its way (1.47.15; pressed, they do nothing);
//   the question at the foot where its group is not drawn (1.47.14);
// - the host's code shown, or nothing, where it refused without a message (1.47.3, 1.47.4); a
//   cross in the question over unsaved entries (1.47.2).
// Before: View 1.29.1 (view-24e6695ce876; sf-view 1.56.2, sf-view-table 1.46.8; sf-view-properties did not
// move), looked at 2026-12-27; the commits named are ui-view's. Ported before
// the release: the key of a new view, 969c36c8 in 97b56d8a and 0617c02a in
// 1659c84f (sf-view-table 1.45.11 and 1.45.12). Ported after it: the columns of
// a saved view are its own (470296ae to 117298ad), sf-view 1.48.3 and
// sf-view-table 1.45.13; no counterpart here for the list head's columns
// (js/head.js _showPendingColumns).
// AHEAD of View, not in 1.29.1, taken in the same change: 6428f825 and 124048ab
// (the list is read before the save after a bare «applied»), 9138b63d (another
// port, the browser's columns again), 3985a253 (Reset keeps the change after
// it), 08f1459c (the list loads while a view waits). Not ported of that round:
// 43067f94, words of their own for columns not saved, and the rest of it, which
// waits for its release.
// Before: View 1.29.0 (view-d0581b49e665; sf-view 1.56.1, sf-view-table 1.46.5, sf-view-properties
// 1.47.1), taken 2026-12-27; the commits named are ui-view's. Ported in
// d71d2740: c3dfd0ed, ec6a450e, e5c7cfd7, 7bce5a8d, 2208b1d0, and the question
// of 228598ab and e3a7a541. Ported in part: 0fd3c2fd (without the public cause
// field), 7f9cbd92 (the card), cfa6bc4a (the row's button), 1eef59ff (the
// button). Ported in b85d3df9 and b5bb4c7c: the question before arranging, and
// arranging that waits for a save on its way (e2889b31). Nothing to port:
// 0c4d210a, this copy always waited; aa35dbc1 changes probes only.
// Later: the toolbar row wrap (sf-view-table
// 1.45.33), the busy save buttons (sf-view-properties 1.42.38).
// Before: View 1.28.2 (view-56b41129e943, 2026-12-21; sf-view 1.53.0, sf-view-table 1.45.4,
// sf-view-properties 1.40.1), taken 2026-12-21 (Pro round for
// simai.dataview-port 1.18.0): the edition is accepted (sf-view 1.47.5, accept
// only). View 1.28.1's sf-view 1.52.0 (Z-032, saved filters offered only where
// the host keeps them) and 1.28.2's sf-view 1.53.0 (the COMPAT reading of a
// sent saved_filters list, the filter.update conflict's revision, N4) are about
// the list head and its saved filters, which this copy does not have; 1.28.1's
// sf-view-properties 1.40.1 (Z-031, the quick editor's inner padding) is about
// the quick editor of one value, which this copy does not have either.
// view-table did not move. Before: View 1.28.0 (view-bd27b4d12d83,
// 2026-12-18; sf-view 1.51.3, sf-view-table 1.45.4,
// sf-view-properties 1.40.0), taken 2026-12-18 (Pro round for port 1.24.0):
// sf-view's focused search box after a new port-group is ported (sf-view
// 1.47.4); sf-view-properties' client_key of port 1.24.0, the save guard and
// the create's mode before record-id are ported (sf-view-properties 1.41.0),
// its feed landing follow-ups have no counterpart here (no feed);
// sf-view-table's forced-colours ring on a selected row's pinned cells came
// with sf-view-table 1.45.3 (fix/sf-view-table-focus-ring). Before: View
// 1.27.1 (view-63bb9e2a06d7), taken 2026-12-16.
const TAKEN = {
  release: 'view-e75569bc3251',
  version: '1.30.1',
  trees: {
    'view': '86dfd2c6c2ab5dda7d18b6e68689dc6dd3b2acc9',
    'view-table': '0dd2040a1da3c2811d20eb5bc066da868b506749',
    'view-properties': '50f0cca071a731c71a6dfccd622f7f74c90c1ea2',
  },
};
const FOLDERS = Object.keys(TAKEN.trees);

const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();

const packageRoot = process.env.SF_PACKAGE_ROOT ?? resolve(import.meta.dirname, '..');

const findView = () => {
  const tried = [];
  if (process.env.UI_VIEW_ROOT) tried.push(resolve(process.env.UI_VIEW_ROOT));
  try {
    const common = git(packageRoot, 'rev-parse', '--git-common-dir');
    const commonDir = isAbsolute(common) ? common : resolve(packageRoot, common);
    tried.push(join(dirname(dirname(commonDir)), 'ui-view'));
  } catch {
    // not in a git checkout of ui-pro: only UI_VIEW_ROOT can name it
  }
  const found = tried.find((root) => existsSync(join(root, '.git')) || existsSync(join(root, 'HEAD')));
  return {root: found ?? null, tried};
};

const semver = (value) => String(value).split('.').map((part) => Number.parseInt(part, 10) || 0);
const newer = (a, b) => {
  const [x, y] = [semver(a), semver(b)];
  for (let index = 0; index < 3; index += 1) if (x[index] !== y[index]) return x[index] > y[index];
  return false;
};

const {root: view, tried} = findView();

test('a ui-view checkout is found for the View release check', () => {
  assert.ok(view, `no ui-view checkout: tried ${tried.join(', ') || 'nothing'}; set UI_VIEW_ROOT`);
});

test(`TAKEN's trees are the View release ${TAKEN.release}'s own`, {skip: view ? false : 'no ui-view checkout'}, () => {
  for (const folder of FOLDERS) {
    assert.equal(git(view, 'rev-parse', `${TAKEN.release}:package/src/smart/${folder}`), TAKEN.trees[folder],
      `${TAKEN.release}:package/src/smart/${folder} is not the tree TAKEN names`);
  }
  const version = JSON.parse(git(view, 'show', `${TAKEN.release}:package/package.json`)).version;
  assert.equal(version, TAKEN.version, `${TAKEN.release} is View ${version}, not ${TAKEN.version}`);
});

test('no View release newer than TAKEN changed a view folder ui-pro ships', {skip: view ? false : 'no ui-view checkout'}, () => {
  const tags = git(view, 'tag', '--list', 'view-*').split('\n').filter((tag) => /^view-[0-9a-f]{12}$/u.test(tag));
  assert.ok(tags.includes(TAKEN.release), `the ui-view checkout has no tag ${TAKEN.release} (fetch its tags)`);
  let newest = {tag: TAKEN.release, version: TAKEN.version};
  for (const tag of tags) {
    let version;
    try {
      version = JSON.parse(git(view, 'show', `${tag}:package/package.json`)).version;
    } catch {
      continue;
    }
    if (newer(version, newest.version)) newest = {tag, version};
  }
  const moved = FOLDERS.filter((folder) => git(view, 'rev-parse', `${newest.tag}:package/src/smart/${folder}`) !== TAKEN.trees[folder]);
  assert.deepEqual(moved, [],
    `View ${newest.version} (${newest.tag}) changed ${moved.map((folder) => `src/smart/${folder}`).join(', ')} since `
    + `${TAKEN.release} (View ${TAKEN.version}), which ui-pro has taken. ui-pro ships its own copies of these folders: `
    + `take the release, or port its changes (git -C ${view} log --oneline ${TAKEN.release}..${newest.tag} -- `
    + `${moved.map((folder) => `package/src/smart/${folder}`).join(' ')}), then move TAKEN in this file to ${newest.tag}.`);
});

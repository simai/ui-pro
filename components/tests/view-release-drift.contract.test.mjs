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

// view-56b41129e943: `git -C ui-view rev-parse view-56b41129e943:package/src/smart/<folder>`.
// View 1.28.2 (2026-12-21; sf-view 1.53.0, sf-view-table 1.45.4,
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
  release: 'view-56b41129e943',
  version: '1.28.2',
  trees: {
    'view': '7d7b0e438e8e4ad2403918d427cd5b547e6231b3',
    'view-table': '3e659039314b6ce37a5959e8c2982e74760dab38',
    'view-properties': 'db0fea4c1a8a6577123ecc9e9e2d817c4822709f',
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

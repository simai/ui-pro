// The view folders are frozen in ui-pro (sets split plan 2026-11-05, section 6,
// the duplicate-shipping window).
//
// sf-view, sf-view-table and sf-view-properties moved to the view set: their
// source is simai/ui-view, released as view-23ed2acf30d7 (@simai-studio/view
// 1.6.0, ui-view tag view-23ed2acf30d7, package/src/smart/<folder>; earlier
// releases view-aea031ba718b, view-99763f547560, view-99c8dd1585fd, view-4d7070623fe1, view-9c963d217188, view-f529c2354b0d and
// view-cd0d82aeb756; view-a79198bb298c was prepared, never published). Until the next pro bundle takes them from that
// release, ui-pro still ships its own copies of the three folders, and they
// must stay the release's tree exactly: a change made here would ship in pro
// and not in view, and the next bundle would silently drop it.
//
// The guard computes the git tree id of each folder as it is on disk (the
// working tree, so an uncommitted edit fails too) and compares it with the
// tree id of the same folder in the view release. Git computes the same id
// for the same files, names and modes, so equal ids mean equal folders.
//
// To change one of these components: change it in simai/ui-view, release the
// view set, and take the release into pro (the bundle, or a copy of the
// released folders with the new tree ids below, in one commit).
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync, readdirSync, readFileSync, readlinkSync} from 'node:fs';
import {join, resolve} from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');

// view-23ed2acf30d7: `git -C ui-view rev-parse view-23ed2acf30d7:package/src/smart/<folder>`.
const RELEASE = 'view-23ed2acf30d7';
const FROZEN = {
  'view': '559ece8cef89443ee9e7d8c2124bef71b2ddb038',
  'view-table': '24bc7fb6eff2ecfeca56b3efc41946176e22a39c',
  'view-properties': '59c2eaf203e1c5067ba81c7694934536d072805c',
};

// A change made here ahead of the view set: one folder, one named patch. The
// folder must be the release's tree with exactly that patch, and simai/ui-view
// releases the same change before the next take (the take then drops the entry
// here). sf-view-properties: decision C22 -- the panel writes a size on the
// controls it draws only when the host has one, as sf-view and sf-view-table do
// since view 1.6.0; with size 1 written on them they stayed 40 under compact
// density beside the page's 32. Dispatcher order 2026-11-10 (pro over
// ui-a0370c0c99fb); the patch for simai/ui-view (index.js, the template, component.json) is
// ui-control control/evidence/2026-11-10-pro-next-1110/view-properties-c22.patch.
const PATCHED = {
  // Over group build 9 (ui-source 3d55e44d7, 2026-11-17), sf-view 1.12.6 and
  // sf-view-properties 1.16.8 (above ui-view fix/view-set-j1's 1.12.5 and
  // 1.16.7): the first-paint snapshots retaken over the group build, and
  // sf-view's declared first-paint size 20 KiB -> 24 KiB (its reference and
  // open-record markup is 21.3 KiB with the group build's checkbox and input
  // parts). The patches for simai/ui-view are ui-control
  // control/evidence/2026-11-17-pro-over-gb9/view-gb9.patch and view-properties-gb9.patch.
  // sf-view 1.29.2 (2026-11-21, above ui-view main's 1.29.1): it accepts
  // simai.dataview-port 1.16.0 (group build 15, additive: personal-preferences
  // this copy never asks, and the saved-view level system it never writes).
  // sf-view 1.30.1, sf-view-table 1.29.4 and sf-view-properties 1.24.0
  // (2026-11-21, above ui-view round/view-r11's 1.30.0, 1.29.3 and 1.23.x): over
  // ui-9ceecc24c988 the first-paint snapshots are retaken; sf-view-properties
  // also puts the panel on the ladder step plus a sections column (sf-drawer
  // aside-width), turns the sections into tabs past 60% of the window and draws
  // the favourites star as a toggle (DEV msg-6aead3f3, C393, VR11-1); simai/ui-view
  // needs the same.
  // sf-view 1.47.1 and sf-view-properties 1.37.1 (2026-12-08, above ui-view
  // main's 1.47.0 and round/view-r32-larena's 1.37.0): they accept
  // simai.dataview-port 1.17.0 and simai.property-view-port 1.23.0 (group build
  // 27, the change reason of C460; additive, accept only: these copies draw no
  // reason field and send no reason, the View set's components do).
  // sf-view 1.47.2 and sf-view-properties 1.37.2 (2026-12-14): the record card
  // tabs fix of View 1.27.0 (view-5440809a1c9b; sf-view 1.51.1 and
  // sf-view-properties 1.39.0 there, Larena), ported: a related group is one
  // sf-view per record and group (lit keyed), a connected sf-view whose
  // port-owner, port-record or port-group is written again asks for its port
  // again, and the card sends sf-view-properties-section and reads the
  // attribute section. ui-control desk R4 of 0f5e1babc. The View release
  // these folders are held against since is tests/view-release-drift.contract.test.mjs.
  // sf-view 1.47.3 and sf-view-properties 1.38.0 (2026-12-16): View 1.27.1
  // (view-63bb9e2a06d7) taken (sf-view's search box after a new port-group;
  // the history key and the feed landing have no counterpart here), and the
  // copy shows the simai.property-view-port 1.23.0 answers it only accepted
  // since 1.37.1 (C460: the change reason, reason_required / reason_invalid,
  // the delete question), ported from the View set's sf-view-properties 1.39.
  // sf-view 1.47.4 and sf-view-properties 1.41.0 (2026-12-18): View 1.28.0
  // (view-bd27b4d12d83) taken: sf-view's focused search box follows a written
  // port-group (1.51.3 there), and the copy accepts simai.property-view-port
  // 1.24.0 and sends its client_key with the save guard (1.40.0 there); the
  // feed landing follow-ups have no counterpart here (no feed). The
  // view-table forced-colours ring of 1.45.4 there came with sf-view-table
  // 1.45.3 (fix/sf-view-table-focus-ring).
  // sf-view 1.47.5 (2026-12-21): View 1.28.2 (view-56b41129e943) taken: the
  // copy accepts simai.dataview-port 1.18.0 (accept only; the saved filters it
  // adds belong to the list head, which this copy does not have, as View
  // 1.28.1's Z-032 and 1.28.2's N4 do).
  // sf-view 1.48.2, sf-view-table 1.45.10 and sf-view-properties 1.42.2
  // (2026-12-26): repairs of the View set taken here one by one, since this copy
  // has no list head, no sf-form and no view-common (view-set-fixes,
  // property-view-one-error, property-view-save-in-flight,
  // property-view-switch-dirty, property-view-save-refusals,
  // table-row-menu-and-phone-list), and one of this
  // copy's own: the conditions of one saved view are not written over
  // another's (view-overwrite).
  // sf-view 1.48.3 and sf-view-table 1.45.13 (2026-12-27): the columns of a
  // saved view are its own (view-columns-per-view), from View 1.29.1 and the
  // round after it; what is ahead of View is named in
  // tests/view-release-drift.contract.test.mjs.
  // sf-view-table 1.45.14 (2026-12-28): words only, what applyQueryResult answers; View's
  // reference says so in its 1.46.13.
  // sf-view-table 1.45.15 (2026-12-28): the filter of a list on a phone is the bottom sheet, a long first value
  // ends in an ellipsis, the folding reads every width at once; View does so in its 1.46.14.
  // sf-view 1.48.4 (2026-12-28): a host that keeps no columns of a person is not asked to save them and nothing is
  // said; View does so since its round 18 (V1). In sf-view-table 1.45.15 also the names of the two buttons of a rename.
  // sf-view-table 1.45.16 (2026-12-28): «Сбросить» in the filter leaves the person's columns alone, and a filter set
  // after «Сбросить фильтры» is kept; View does so in its 1.46.15.
  // sf-view 1.49.0 (2026-12-28): an action under the filter never leaves the search behind; View does so in its 1.57.0.
  // sf-view 1.49.1 and sf-view-table 1.45.17 (2026-12-28): what was marked or asked in one list does not reach another; View does so in its 1.57.1 to 1.57.3.
  // sf-view 1.49.2 (2026-12-28): a change of the columns stays with the list it was made for; View does so in its 1.57.4.
  // sf-view 1.49.3 and sf-view-table 1.45.18 (2026-12-28): what was opened over the rows of a list left goes with the first answer of the new one; View does so in its 1.57.5.
  // sf-view 1.49.4 and sf-view-table 1.45.19 (2026-12-28): the table asks the view whether its rows are of a list left; View does so in its 1.57.6.
  // sf-view-table 1.45.20 (2026-12-29): the focus on the cross of a filter field or on «Очистить» is handed to «Фильтр» before they go; View does so in its sf-view 1.57.7.
  // sf-view-table 1.45.21 (2026-12-29): the least width counts a column at the width it is drawn at; View does so in its 1.46.20. Its fitting of the columns is not here.
  // sf-view-table 1.45.22 (2026-12-29): a condition or a search typed for one list does not reach the next one; to be ported to the View set.
  // sf-view-table 1.45.23 (2026-12-29): the filter sheet of a phone list opens though sf-drawer never says it is drawn; the View set repairs the same.
  // sf-view-table 1.45.24 (2026-12-29): a table taken off the page drops the condition its filter window was left with.
  // sf-view-table 1.45.25 (2026-12-29): a box is named by the table and its key, not by its place, so a field of the filter sheet does not press a row; the View set repairs the same.
  // sf-view-table 1.45.26 (2026-12-29): the list of options of a condition is given what is chosen, as in the View set; the yes/no box in a cell is named by its row and column.
  // sf-view-table 1.45.27 (2026-12-29): the present names of the Framework parts; to be compared with the View set.
  // sf-view-table 1.45.28 (2026-12-29): a column is counted at the width it is drawn at, the floor of the last one and the folded values with it; to be compared with the View set.
  // sf-view-table 1.45.29 (2026-12-29): the first drawing counts the columns as the next one does, no floor over a least width of its own; to be compared with the View set.
  // sf-view-table 1.45.30 (2026-12-29): all chosen of one query is not all of the next, a marked page does not mark the rows after it; to be compared with the View set.
  // sf-view-table 1.45.31 (2026-12-29): marks stay with their records over pages and end with the query; to be compared with the View set.
  // sf-view 1.49.5 (2026-12-29): "for all" of the bulk bar is named by its view, not by its place.
  // sf-view 1.49.6 (2026-12-29): the present names of the Framework parts; to be compared with the View set.
  // sf-view 1.49.7 (2026-12-29): all chosen of one query is not all of the next, a marked page does not mark the rows after it; to be compared with the View set.
  // sf-view 1.49.8 (2026-12-29): marks stay with their records over pages and end with the query; to be compared with the View set.
  // sf-view 1.49.9 (2026-12-29): marks without a total, the band after every answer, all chosen by its number; to be compared with the View set.
  // sf-view-properties 1.42.32 (2026-12-30): a page that turns the card inside the created event is not turned back, as 1.47.22 and 1.47.26 of the View set.
  // sf-view-properties 1.42.37 (2026-12-30): what is typed while a group is read after a conflict, and the second refused cell of rows, stay; a closed field sends nothing, as 1.47.37 to 1.47.39 of the View set. 1.42.33 to 1.42.36 were never released.
  // sf-view-properties 1.42.38 (2026-12-30): a create is held until the host answers, as 1.42.0 of the View set.
  // sf-view-properties 1.42.39 (2026-12-30): a field its condition hides keeps no empty value of its own, as one turned off.
  // sf-view-properties 1.42.40 (2026-12-30): the answer that comes after Cancel leaves what is typed since then as it is.
  // sf-view-table 1.45.35 (2026-12-30): a column held as the list changes is not saved in the new one.
  // sf-view-table 1.45.36 (2026-12-31): the reset of the empty state hands the focus on it to «Фильтр», or to the search.
  // sf-view 1.49.10 (2026-12-30): what a search over a tree finds is not reordered by hand, as 1.56.3 of the View set.
  // sf-view 1.49.11 (2026-12-30): a view saved under an existing name keeps its roles, layout and query fields, as 1.56.3 of the View set; the revision goes too.
  // sf-view 1.49.12 (2026-12-30): the form sends no revision again, as the View set; roles, layout and query fields stay kept.
  // sf-view 1.49.13, sf-view-table 1.45.32 (2026-12-30): a condition the host left out is named and leaves the query, as sf-view 1.57.22 of the View set.
  // sf-view 1.49.14, sf-view-table 1.45.33 (2026-12-30): one list in two windows, the other window's columns stay, as sf-view 1.57.14 and 1.57.15 and sf-view-table 1.46.27 and 1.46.28 of the View set.
  // sf-view-table 1.45.34 (2026-12-31): a marked row draws its tick, as ui-view fbcb5473; the icon in the printed first paint.
  // sf-view 1.49.15 (2026-12-30): the move window chooses no place for the person, as sf-view 1.54.3 of the View set.
  // sf-view-properties 1.42.3 (2026-12-27): the desk's N1 and N2 on 64180f6d
  // (property-view-switch-dirty). View waits before another group already; it has N2.
  // sf-view-properties 1.42.4 (2026-12-27): the desk's B1 on 79f7a59b; View lets go of
  // the save at Cancel already (_releaseSave). 1.42.5: the desk's N3 on b72dd8c2.
  // 1.42.6 (2026-12-28): one question on a card open all at once; View asks it at the foot already.
  // 1.42.7 (2026-12-28): another view of the card chosen in «⋯» asks first; View does so in its 1.47.7.
  // 1.42.8 (2026-12-28): a reason typed with no field changed stands in the next edit of the record; View has it in its 1.47.8.
  // 1.42.9 (2026-12-28): a file on its way is written into no other record, is asked about, and a save waits for it; View does so in its 1.47.9.
  // 1.42.10 (2026-12-28): a create whose mode the page turns while it waits for a file goes out as record.create; View does so in its 1.47.10.
  // 1.42.11 (2026-12-28): a group whose card the page turns to a create while it waits for a file goes out as group.save; View does so in its 1.47.11.
  // 1.42.12 (2026-12-28): a field writes for the record and the edit it was drawn for, and a question is never undrawn; to be ported to the View set.
  // 1.42.13 (2026-12-28): «⋯» is drawn beside the page for several views alone; to be ported to the View set.
  // 1.42.14 (2026-12-28): one record's data is not saved into another, off the page, in another collection, or before its answer; View does so in its 1.47.12 and 1.47.13.
  // 1.42.15 (2026-12-28): a view the page chose while a record was on its way, refused, does not lose the record; View does so in its 1.47.15.
  // 1.42.16 (2026-12-29): a name typed in the arranging is written for the record and the field it was typed over; to be ported to the View set.
  // 1.42.17 (2026-12-29): a field and a row of an items field keep their control by key, not by place; the View set repairs the same.
  // 1.42.18 (2026-12-29): the mistake of a half-typed entry goes with its control; to be compared with the View set.
  // 1.42.19 (2026-12-29): the rows of an items field that stay in their place keep their controls; to be compared with the View set.
  // 1.42.20 (2026-12-29): a wrong cell of an items field holds the save wherever its row goes; to be compared with the View set.
  // 1.42.21 (2026-12-29): a field drawn anew says the mistake its control reported; to be compared with the View set.
  // 1.42.22 (2026-12-29): the phone asks the fields before its list of the sections, and a mistake out of sight is named beside Save; to be compared with the View set.
  // 1.42.23 (2026-12-29): a field hidden by its condition holds no save; to be compared with the View set.
  // 1.42.24 (2026-12-29): the boxes of a field are named by the card and the field, not by their place; to be compared with the View set.
  // 1.42.25 (2026-12-29): a mistake stays said when its field is drawn anew; to be compared with the View set.
  // 1.42.26 (2026-12-29): a held mistake goes when its value is put right; to be compared with the View set.
  // 1.42.27 (2026-12-29): what a date said stays under it; to be compared with the View set.
  // 1.42.28 (2026-12-29): the words of a gone date said by the field; to be compared with the View set.
  // 1.42.29 (2026-12-29): what a field refused under a save is no change; to be compared with the View set.
  // 1.42.30 (2026-12-29): an answer leaves the field being typed in alone; to be compared with the View set.
  // sf-view-properties 1.42.31 (2026-12-29): the present names of the Framework parts; to be compared with the View set.
  // sf-view 1.48.1 and sf-view-properties 1.42.1 (2026-12-26, group build 41):
  // the copies accept simai.dataview-port 1.19.0 and simai.property-view-port
  // 1.25.0 and show an applied answer with message_status "warning" as a warning
  // that stays (js/answer-warning.js), as the View set does on ui-view
  // fix/view-move-no-default e6b229600 (sf-view 1.56.0, sf-view-properties
  // 1.47.0, not released yet). filter.default's `default` has no counterpart
  // here (no saved filters).
  'view': {tree: '06ddf10fe68dbbef66d60200200074d5b928cc5d', patch: 'over group build 9 (ui-source 3d55e44d7), first-paint snapshots retaken and the declared size 24 KiB, sf-view 1.12.6 (2026-11-17); accepts simai.dataview-port 1.16.0 (group build 15), sf-view 1.29.2 (2026-11-21); over ui-9ceecc24c988 (ui-source e7ea89e07), first-paint snapshots retaken (the compatible footer prints no page-number row), sf-view 1.30.1 (2026-11-21); over ui-3963bfe39302 (ui-source 96234dd71), the manifest names its release by the release pair marker, sf-view 1.39.1 (2026-11-25); accepts simai.dataview-port 1.17.0 (group build 27), sf-view 1.47.1 (2026-12-08); the record card tabs fix of View 1.27.0 (sf-view 1.51.1 there): a written port-owner, port-record or port-group asks for the port again, sf-view 1.47.2 (2026-12-14); View 1.27.1 (sf-view 1.51.2 there): the search box shows the new group\'s search after a written port-group, sf-view 1.47.3 (2026-12-16); View 1.28.0 (sf-view 1.51.3 there): a focused search box follows a written port-group too, sf-view 1.47.4 (2026-12-18); accepts simai.dataview-port 1.18.0 (View 1.28.2, sf-view 1.53.0 there), sf-view 1.47.5 (2026-12-21); accepts simai.dataview-port 1.19.0 and says an applied answer\'s message_status warning, sf-view 1.48.1 (2026-12-26); no saved view written over by another and four repairs of View 1.53.3 to 1.54.2, sf-view 1.48.2 (2026-12-26); the columns of a saved view are its own, and two changes in a row are saved (View\'s 1.56.2 and the round after it, ui-view 124048ab), sf-view 1.48.3 (2026-12-27); a host that keeps no columns of a person is not asked to save them, sf-view 1.48.4 (2026-12-28); sf-view 1.49.0: an action under the filter carries the search or is not offered (2026-12-28); sf-view 1.49.1: another list is asked nothing about the records before (2026-12-28); sf-view 1.49.2: a change of the columns stays with its list (2026-12-28); sf-view 1.49.3: nothing opened over the rows of a list left reaches the new one (2026-12-28); sf-view 1.49.4: one answer to whether the list was left (2026-12-28); "for all" of the bulk bar is named by its view, sf-view 1.49.5 (2026-12-29); the present names of the Framework parts, sf-view 1.49.6 (2026-12-29); all chosen of one query is not all of the next, a marked page does not mark the rows after it, sf-view 1.49.7 (2026-12-29); marks stay with their records over pages and end with the query, sf-view 1.49.8 (2026-12-29); marks without a total, the band after every answer, all chosen by its number, sf-view 1.49.9 (2026-12-29); what a search over a tree finds is not reordered by hand (1.56.3 of the View set), sf-view 1.49.10 (2026-12-30); a view saved under an existing name keeps its roles, layout and query fields (1.56.3 of the View set), sf-view 1.49.11 (2026-12-30); the form that saves under an existing name sends no revision, sf-view 1.49.12 (2026-12-30); a condition the host left out is named and leaves the query (sf-view 1.57.22 of the View set), sf-view 1.49.13 (2026-12-30); one list in two windows, the other window\'s columns stay (sf-view 1.57.14 and 1.57.15 of the View set), sf-view 1.49.14 (2026-12-30); the move window chooses no place for the person (sf-view 1.54.3 of the View set), sf-view 1.49.15 (2026-12-30); 1.49.16 (31.12.2026): a record without id, an unticked field with a view chosen, a deleted marked record'},
  // Over ui-994f9db407fa (2026-11-15), sf-view-properties 1.16.1: the panel takes
  // back the drawer's own block padding (--sf-drawer--inset) and the skeleton's
  // tab strip stands over the tabs' hairline, as ui-pro 4059d01. Over
  // ui-078a4b4c6f6e (2026-11-16), sf-view-properties 1.16.4: record, relation
  // and user fields edit in sf-input-lookup (the cl-input-lookup relation,
  // field-renderers 1.9.0, C139 (1)), as ui-pro d032639; the 1.16.2 dropdown
  // interim is gone; a panel that fills the screen keeps its title clear of
  // the edge controls sf-drawer 1.16 draws in its head. simai/ui-view takes the
  // same when it moves to that pair.
  // sf-view-properties 1.19.1 (2026-11-18, above ui-view round/view-returns'
  // 1.19.0): it accepts simai.property-view-port 1.19.0 (owner decision C294,
  // additive: two optional money keys and no default percent bounds), so pair
  // group build 12, which carries 1.19.0, does not refuse Larena's record forms.
  // simai/ui-view releases the same in view 1.8.2. sf-view-properties 1.20.1
  // (2026-11-18, above ui-view round/view-r4's 1.20.0): it accepts
  // simai.property-view-port 1.20.0..1.22.0 (group build 13, additive), as
  // view 1.8.3 does with 1.20.2. sf-view-properties 1.23.4 (2026-11-20, over
  // ui-b654460cad2a, above ui-view round/view-site-docs' 1.23.3): the loading
  // skeleton prints no empty tabs panel row, as sf-tabs no longer draws one
  // (pair ui-97a0ebb762eb); simai/ui-view needs the same. sf-view-properties
  // 1.23.8 (2026-11-21, above ui-view main's 1.23.7): it accepts
  // simai.property-view-port 1.22.1 (group build 15) and reads a save over a
  // moved revision, refused or conflict, as a conflict that reads the record
  // again on a whole-record save too; simai/ui-view needs the reread there.
  'view-properties': {tree: '9178595a9f2355a02c24934bd6f06c3bea9c4b39', patch: 'C22 control size, sf-view-properties 1.13.3 (2026-11-10); drawer inset and skeleton tab strip, sf-view-properties 1.16.1 (2026-11-15); C139 lookup relation and the filled panel head clear of the sf-drawer 1.16 edge in the head, sf-view-properties 1.16.4 (2026-11-16); over group build 9 (ui-source 3d55e44d7), first-paint snapshot retaken, sf-view-properties 1.16.8 (2026-11-17); accepts simai.property-view-port 1.19.0 (C294), sf-view-properties 1.19.1 (2026-11-18); accepts simai.property-view-port 1.20.0..1.22.0 (group build 13), sf-view-properties 1.20.1 (2026-11-18); over ui-b654460cad2a (ui-source 049a2ba3d), the skeleton without the empty tabs panel row, sf-view-properties 1.23.4 (2026-11-20); accepts simai.property-view-port 1.22.1 (group build 15) and a moved revision is a conflict that reads again, sf-view-properties 1.23.8 (2026-11-21); over ui-9ceecc24c988 (ui-source e7ea89e07), the record panel on the ladder step plus the sections column through sf-drawer aside-width, tabs on top past 60% of the window, the favourites star as a toggle, first-paint snapshots retaken, sf-view-properties 1.24.0 (2026-11-21); over ui-3963bfe39302 (ui-source 96234dd71), the manifest names its release by the release pair marker, sf-view-properties 1.31.3 (2026-11-25); accepts simai.property-view-port 1.23.0 (group build 27), sf-view-properties 1.37.1 (2026-12-08); the record card tabs fix of View 1.27.0 (sf-view-properties 1.39.0 there): one sf-view per record and related group, sf-view-properties-section and the attribute section, sf-view-properties 1.37.2 (2026-12-14); the port 1.23.0 answers shown (C460): the change reason field and «Add a reason», reason_required and reason_invalid under the field, the confirmation\'s reason, the delete question window with the digest and the reason, their words in every registry language, sf-view-properties 1.38.0 (2026-12-16); accepts simai.property-view-port 1.24.0 and sends client_key on record.create, record.save and group.save, a press of a save on its way sends nothing, after a create the mode goes before record-id (View 1.28.0, sf-view-properties 1.40.0 there), sf-view-properties 1.41.0 (2026-12-18); accepts simai.property-view-port 1.25.0 and says an applied answer\'s message_status warning, sf-view-properties 1.42.1 (2026-12-26); entries kept through a save and out of another record, an error said once, the question before another group or the arranging opens, a save not made said beside Save, sf-view-properties 1.42.2 (2026-12-26); another group waits for the save on its way, and a wish does not outlive a confirmation not given, sf-view-properties 1.42.3 (2026-12-27); after Cancel the save on its way belongs to no edit, sf-view-properties 1.42.4 (2026-12-27); the id of a created record is not a leave, sf-view-properties 1.42.5 (2026-12-27); a card open all at once asks once and is left from the arranging, sf-view-properties 1.42.6 (2026-12-28); another view chosen in the menu asks about unsaved entries, sf-view-properties 1.42.7 (2026-12-28); a reason typed alone stands in the next edit, sf-view-properties 1.42.8 (2026-12-28); a file on its way is unsaved, and a save waits for it, sf-view-properties 1.42.9 (2026-12-28); a create that waits for a file stays a create, sf-view-properties 1.42.10 (2026-12-28); a group that waits for a file stays that group, sf-view-properties 1.42.11 (2026-12-28); a field writes for the record and the edit it was drawn for, and a question is never undrawn, sf-view-properties 1.42.12 (2026-12-28); several views alone bring the menu beside the page, sf-view-properties 1.42.13 (2026-12-28); the data of one record is not saved into another, sf-view-properties 1.42.14 (2026-12-28); sf-view-properties 1.42.15: a refused choice of the page does not lose the record on its way (2026-12-28); a name typed in the arranging stays with its record, sf-view-properties 1.42.16 (2026-12-29); a field keeps its control by key and not by place, sf-view-properties 1.42.17 (2026-12-29); the mistake of a half-typed entry goes with its control, sf-view-properties 1.42.18 (2026-12-29); the rows that stay in their place keep their controls, sf-view-properties 1.42.19 (2026-12-29); a wrong cell of an items field holds the save wherever its row goes, sf-view-properties 1.42.20 (2026-12-29); a field drawn anew says the mistake its control reported, sf-view-properties 1.42.21 (2026-12-29); the phone asks the fields before its list of the sections, and a mistake out of sight is named beside Save, sf-view-properties 1.42.22 (2026-12-29); a field hidden by its condition holds no save, sf-view-properties 1.42.23 (2026-12-29); the boxes of a field are named by the card and the field, not by their place, sf-view-properties 1.42.24 (2026-12-29); a mistake stays said when its field is drawn anew, sf-view-properties 1.42.25 (2026-12-29); a held mistake goes when its value is put right, sf-view-properties 1.42.26 (2026-12-29); what a date said stays under it, sf-view-properties 1.42.27 (2026-12-29); the words of a gone date said by the field, sf-view-properties 1.42.28 (2026-12-29); what a field refused under a save is no change, sf-view-properties 1.42.29 (2026-12-29); an answer leaves the field being typed in alone, sf-view-properties 1.42.30 (2026-12-29); the present names of the Framework parts, sf-view-properties 1.42.31 (2026-12-29); a page that turns the card inside the created event is not turned back (1.47.22 and 1.47.26 of the View set), sf-view-properties 1.42.32 (2026-12-30); typed while a group is read, the second refused cell, a closed field, sf-view-properties 1.42.37 (2026-12-30); a create is held until the host answers (1.42.0 of the View set), sf-view-properties 1.42.38 (2026-12-30); a hidden field keeps no empty value of its own, sf-view-properties 1.42.39 (2026-12-30); the answer that comes after Cancel leaves what is typed since, sf-view-properties 1.42.40 (2026-12-30); 1.42.41 the answer to the host\'s question sends the save it was asked over (as the View set); 1.42.42 fields drawn anew with nothing pressed say what is typed first; 1.42.43 what a closed field holds stays unsent and holds no save; 1.42.44 unsavedFields counts a text not taken or not left yet; 1.42.45 a save asked for by the page says what is typed first (1.47.42 of the View set); 1.42.46 a hidden entry alone holds nobody at the question; 1.42.47 a collection named before there is a record reads it there (1.47.33 of the View set); 1.42.48 gives a refused date back to the field drawn anew'},
  // sf-view-table: the pinned-column edge shadow reads --sf-surface-state-select,
  // not --sf-alpha-8; over ui-7fb26d395af2 the Framework's alpha-scale contract
  // refuses a component that reads --sf-alpha-* (DEV acceptance 2026-11-10 Q3).
  // Pro over ui-7fb26d395af2, 2026-11-12; the patch for simai/ui-view is
  // ui-control control/evidence/2026-11-12-pro-over-7fb26d395af2/view-table-alpha.patch.
  // Over ui-994f9db407fa (2026-11-15), sf-view-table 1.19.7: smart.manifest.json's
  // provenance of the Framework files it builds in (option-badge, pagination),
  // the row-text inset on --sf-space-1 (utility.table 1.3.0, as ui-pro d766e41)
  // and the windows on the menu's own inline inset (C105 H4, C106, as ui-pro
  // 4059d01). Over ui-078a4b4c6f6e (2026-11-16), sf-view-table 1.19.8: the
  // provenance of src/smart/pagination/index.js (sf-pagination 1.7, C167), and
  // the version; with it the admin set K-1 change (ui-pro f08641b, accepted
  // 2026-11-16): ⋯ (more_horiz) for the view's and a template's actions (C155
  // (2), TL-1) and a row's menu on a right click, the context-menu key and
  // Shift+F10 (C164 (1)(2), TL-2); its patch for simai/ui-view is ui-control
  // control/evidence/2026-11-15-admin-set-k1/view-table-k1.patch. simai/ui-view
  // takes the same when it moves to that pair. Over group build 9 (ui-source
  // 3d55e44d7, 2026-11-17), sf-view-table 1.20.4 (above ui-view's 1.20.3): the
  // pagination provenance, the two resize observers hand their work to the next
  // frame (PRO-ADM-12: «ResizeObserver loop completed» at 390 on every load),
  // and the icon buttons ghost, not the dated link look (C15); its patch for
  // simai/ui-view is ui-control control/evidence/2026-11-17-pro-over-gb9/view-table-gb9.patch.
  // Over ui-1ed6b6c9a040 (ui-source acc113415, 2026-11-18), sf-view-table 1.23.2
  // (above ui-view round/view-r2-page's 1.23.1): the provenance of
  // src/smart/pagination/index.js (sf-pagination English only, C282) and the
  // version; nothing else. simai/ui-view takes the same when it moves to that pair.
  // Over ui-97a0ebb762eb (group build 13, ui-source c570a557b, 2026-11-19),
  // sf-view-table 1.25.3 (above ui-view round/view-r5-shadow-menu's 1.25.2): the
  // provenance of src/smart/pagination/index.js (the bulk band is sf-bulk-actions,
  // C295) and src/smart/helpers/option-badge.js (FO4), and the version; nothing else.
  // Over ui-b654460cad2a (group build 14, ui-source 049a2ba3d, 2026-11-20),
  // sf-view-table 1.29.1 (above ui-view round/view-r8's 1.29.0): the context
  // menu's stylesheet cap is read only in pixels (the menu's box says
  // max-inline-size: 100% since F-2, which parseFloat read as 100px); simai/ui-view
  // needs the same.
  // Over ui-56abd2750024 (group build 34, ui-source a8449c5d8, 2026-12-14),
  // sf-view-table 1.45.2 (above ui-view release/view-1.26.1's 1.45.1): the
  // manifest's provenance of the Framework's src/smart/pagination/index.js
  // follows the pair (sf-pagination 1.11.0 reads an sf.data source); code,
  // settings and markup unchanged.
  // sf-view-table 1.45.3 (2026-12-16, above 1.45.2): the row's keyboard focus
  // ring is drawn by its cells, each its share on a ::before inside the cell,
  // as View's sf-view-table has drawn it since 2026-11-14 (ui-view 28e81eb5);
  // the row's own absolutely positioned ::after was laid out as one more cell
  // of a fixed-layout table, so the spare-room column halved and the rows
  // grew on focus, and in WebKit a press on another row's title opened
  // nothing (ui-admin N1, ui-control 2026-12-16-sf-view-table-focus-ring).
  // simai/ui-view already draws the ring this way. Round 2 (desk R1): in forced
  // colours a selected row's pinned cells take Highlight/HighlightText, so the
  // ring (HighlightText) shows on them; ported to simai/ui-view first
  // (sf-view-table 1.45.4, fix/sf-view-table-forced-selected-pinned), same rule.
  'view-table': {tree: 'faaae333b40a0ded96dd0851db0e42316844570a', patch: 'surface role for the pin shadow, sf-view-table 1.17.1 (2026-11-12); over ui-994f9db407fa, row-text inset and menu inset, sf-view-table 1.19.7 (2026-11-15); over ui-078a4b4c6f6e, pagination provenance, the head row on the table row floor, and the K-1 ⋯ and row context menu, sf-view-table 1.19.8 (2026-11-16); over group build 9 (ui-source 3d55e44d7), pagination provenance, resize observers that wait for the next frame (PRO-ADM-12) and ghost icon buttons (C15), first-paint snapshots retaken, over the K-1 1.19.8 (the released pro-589ced99cfbd has a 1.19.8 without it), sf-view-table 1.20.4 (2026-11-17); over ui-1ed6b6c9a040 (ui-source acc113415), pagination provenance, sf-view-table 1.23.2 (2026-11-18); over ui-97a0ebb762eb (ui-source c570a557b), pagination and option-badge provenance, sf-view-table 1.25.3 (2026-11-19); over ui-b654460cad2a (ui-source 049a2ba3d), the context menu cap read in pixels only, sf-view-table 1.29.1 (2026-11-20); over ui-9ceecc24c988 (ui-source e7ea89e07), first-paint snapshots retaken (pointer-events-none on glyphs), sf-view-table 1.29.4 (2026-11-21); over ui-b4f79e1c58b7 (ui-source e59dbad1c), option-badge provenance, sf-view-table 1.36.1 (2026-11-23); over ui-3963bfe39302 (ui-source 96234dd71), the manifest names its release by the release pair marker, sf-view-table 1.38.1 (2026-11-25); over ui-56abd2750024 (ui-source a8449c5d8), pagination provenance (sf-pagination 1.11.0, sf.data D3), sf-view-table 1.45.2 (2026-12-14); the row focus ring drawn by the row\'s cells, as the View set draws it, so a fixed-layout table keeps its columns and rows when a row takes the keyboard focus (ui-admin N1), and in forced colours a selected row\'s pinned cells in the selection colours so the ring shows on them, sf-view-table 1.45.3 (2026-12-16); the table part of the saved-view repair and seven repairs of View 1.45.6 to 1.46.4, sf-view-table 1.45.10 (2026-12-26); a new view is written over no other (View\'s 1.46.6), sf-view-table 1.45.11 (2026-12-26); its key is forgotten once listed (View\'s 1.46.7), sf-view-table 1.45.12 (2026-12-26); the columns of a saved view are its own (View\'s 1.46.8 and the round after it), sf-view-table 1.45.13 (2026-12-27); the reference says what applyQueryResult answers, words only, sf-view-table 1.45.14 (2026-12-28); the filter of a list as the bottom sheet, the ellipsis of a long first value and the folding in two layouts, sf-view-table 1.45.15 (2026-12-28); the names of the two buttons of a rename (2026-12-28); «Сбросить» in the filter leaves the columns alone, a filter set after the clear is kept, sf-view-table 1.45.16 (2026-12-28); sf-view-table 1.45.17: its menus and windows close with the list (2026-12-28); sf-view-table 1.45.18: the rows of a list left take no press (2026-12-28); sf-view-table 1.45.19: it asks the view for that (2026-12-28); the focus on the cross of a filter field or on «Очистить» is handed to «Фильтр», sf-view-table 1.45.20 (2026-12-29); the least width of the table counts a column at the width it is drawn at, sf-view-table 1.45.21 (2026-12-29); what is typed for one list does not reach the next, sf-view-table 1.45.22 (2026-12-29); the filter sheet of a phone list opens, sf-view-table 1.45.23 (2026-12-29); a condition not applied goes with the window of a table taken off the page, sf-view-table 1.45.24 (2026-12-29); a box is named by the table and its key, not by its place, sf-view-table 1.45.25 (2026-12-29); a condition with several options keeps the chosen ones, sf-view-table 1.45.26 (2026-12-29); the present names of the Framework parts, sf-view-table 1.45.27 (2026-12-29); a column is counted at the width it is drawn at, the floor of the last one and the folded values with it, sf-view-table 1.45.28 (2026-12-29); the first drawing counts the columns as the next one does, no floor over a least width of its own, sf-view-table 1.45.29 (2026-12-29); all chosen of one query is not all of the next, a marked page does not mark the rows after it, sf-view-table 1.45.30 (2026-12-29); marks stay with their records over pages and end with the query, sf-view-table 1.45.31 (2026-12-29); the conditions the host left out leave the filter, sf-view-table 1.45.32 (2026-12-30); the other window\'s columns under the person\'s own (sf-view-table 1.46.27 and 1.46.28 of the View set), sf-view-table 1.45.33 (2026-12-30); the tick of a marked row, printed too, sf-view-table 1.45.34 (2026-12-31); a column held as the list changes is not saved in the new one, sf-view-table 1.45.35 (2026-12-30); the height kept while measuring, the focus of a row\'s button, Enter in the search (the View set\'s 1.40.1 and after), sf-view-table 1.45.37 (2026-12-31); 1.45.38 (31.12.2026): an option ticked by its text, an unticked field with a view chosen; 1.45.39 (31.12.2026): a tick keeps none of; over group build 42 (ui-source d44501aed), pagination provenance (31.12.2026)'},
};

// What git ignores here (.gitignore of this repository) is not part of a tree.
const IGNORED = new Set(['.DS_Store', 'node_modules']);

const object = (type, body) => {
  const hash = createHash('sha1');
  hash.update(`${type} ${body.length}\0`);
  hash.update(body);
  return hash.digest();
};

// The git tree id of a directory on disk: blobs and subtrees, sorted the way
// git sorts tree entries (a directory's name compares as if it ended in "/").
const treeOf = (directory) => {
  const entries = readdirSync(directory, {withFileTypes: true})
    .filter((entry) => !IGNORED.has(entry.name))
    .map((entry) => {
      const path = join(directory, entry.name);
      const stat = lstatSync(path);
      if (stat.isDirectory()) return {name: entry.name, key: `${entry.name}/`, mode: '40000', id: treeOf(path)};
      if (stat.isSymbolicLink()) return {name: entry.name, key: entry.name, mode: '120000', id: object('blob', Buffer.from(readlinkSync(path)))};
      return {name: entry.name, key: entry.name, mode: stat.mode & 0o111 ? '100755' : '100644', id: object('blob', readFileSync(path))};
    })
    .sort((a, b) => Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)));
  const body = Buffer.concat(entries.flatMap((entry) => [Buffer.from(`${entry.mode} ${entry.name}\0`), entry.id]));
  return object('tree', body);
};

for (const [folder, released] of Object.entries(FROZEN)) {
  const patched = PATCHED[folder];
  const expected = patched?.tree ?? released;
  test(`src/smart/${folder} is the view release ${RELEASE}${patched ? ` with the patch ${patched.patch}` : ', unchanged'}`, () => {
    const actual = treeOf(join(root, 'src', 'smart', folder)).toString('hex');
    assert.equal(actual, expected,
      `src/smart/${folder} differs from the view set release ${RELEASE} (tree ${expected}${patched ? `, the release ${released} with the patch ${patched.patch}` : ''}). `
      + 'The view folders are frozen in ui-pro: changes to sf-view, sf-view-table and sf-view-properties go to '
      + 'simai/ui-view (package/src/smart), are released there, and come into pro with the next view release. '
      + 'Revert the change here and make it in simai/ui-view.');
  });
}

test('the tree id is git\'s own (a known tree computes to its id)', () => {
  // Guards the hashing itself: an empty tree is git's well-known id.
  assert.equal(object('tree', Buffer.alloc(0)).toString('hex'), '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
});

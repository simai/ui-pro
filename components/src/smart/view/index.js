// A composition shell. The host owns access, storage and query semantics;
// this element owns the browser lifecycle and projects answers into its slots.
// sf-view-table, sf-pagination and sf-toast are not imported: a package carries no
// element layer of its own, and an element that needs another asks for it by
// tag (ui-source docs/developer/shared-runtime.md). The rule's relations bring
// them (cl-view-table, cl-pagination, cl-toast lazy), and the view asks the Loader
// for any that is not defined yet (_askForParts). Imported, each was a second
// copy of the element in data-view.min.js (431 KB min; stand 25).
// The view's own first-paint styles, its skeleton, are its sheet.
import "./js/first-paint.css";
import {pageText} from "../../core/js/page-language";
import {elementFromManifest} from "../../core/js/element-manifest";
// The renamed tags (sf-view-table for sf-table, sf-view for sf-data-view until
// 2027-01-01): a lookup by name takes both through these, and the view defines
// its former tag beside its own (it is not a Smart base element).
import {defineTagAliases, isTag, tagSelector} from "../../core/js/smart-base";
import {installAliases} from "../../core/js/aliases.js";
import {noteDeprecated} from "../../core/js/deprecations.js";
import {answerActions, settingSetters} from "../view-table/js/manifest-actions.js";
import {warnOfAnswer} from "./js/answer-warning.js";
import manifest from "./component.json";
import aliases from "./aliases.json";
import en from "./lang/en.json";
import ru from "./lang/ru.json";
import BundledPreferences from "../../core/js/preferences.js";
import {acceptLevel, collapse, createTree, expandKnown, hasLevel, knownRecords, markLoading, visibleRows} from "./js/tree.js";
const LISTENED = Object.freeze([
    "sf-view-table-search-change", "sf-view-table-filter-change", "sf-view-table-sort-change", "sf-view-table-save",
    "sf-view-table-apply", "sf-view-table-refresh", "sf-view-table-select", "sf-view-table-column-settings-reset",
    "sf-view-table-expand", "sf-view-table-load-more", "sf-view-table-reference-open", "sf-view-table-cell-set", "sf-view-table-move",
    "sf-pagination-change", "sf-pagination-size-change", "sf-pagination-apply", "sf-pagination-load-more",
    "sf-pagination-selection-clear", "sf-pagination-count", "sf-pagination-action-change",
    "sf-pagination-action-for-all-change", "sf-view-saved-view-intent",
]);
// The table's and the page row's events by their names since standard 1.3.8
// (vocabulary 1.1.5): the old names they still send until 2026-12-01 are not
// listened to, so each act is taken once.
const EVENTS = Object.freeze({
    "sf-view-table-query": "query.change",
    "sf-view-table-template-select": "view.open",
    "sf-view-table-template-save": "view.save",
    "sf-view-table-template-delete": "view.delete",
    "sf-view-table-create": "view.create_record",
});

let instanceNumber = 0;
// Every port version this composite accepts, in one place. The list used to be
// written inline in the guard, and two versions were published — 1.3.0 for a
// host that does not count, 1.4.0 for personal pinning — while the guard still
// named 1.2.0 as the newest it would take. A host moving to either would have
// been refused outright by the component that asked it to move. The contract
// test beside this file now compares the list with the manifest.
// The port speaks snake_case and the table reads camelCase, and the translation
// is this view's job: a column that named its property_type reached the table
// under a name nothing read, so the cell drew the stored value. Both names are
// kept -- the port's, because that is what the host sent and what a consumer
// reading the DOM expects, and the component's, because that is what the shared
// renderer set asks for.
const COLUMN_PRESENTATION = {
    property_type: "propertyType",
    min_width: "minWidth",
};

// The sentence a host answer carries for a person (port answer `message`):
// a non-empty string, trimmed; anything else is no message.
// A chrome part the host turned off on its own table (selectable="false",
// settings="false") stays off. The view writes these attributes on every
// projection, so what the table carried before the view first touched it is
// kept aside, as data-sf-host-row-actions is, and read from there.
function hostWroteOff(table, name) {
    if (!table) return false;
    const marker = `data-sf-host-${name}`;
    if (!table.hasAttribute?.(marker)) table.setAttribute?.(marker, table.getAttribute?.(name) ?? "");
    return table.getAttribute?.(marker) === "false";
}

function hostMessage(answer) {
    return typeof answer?.message === "string" ? answer.message.trim() : "";
}

// Whether a refused list was refused for access rather than for the query
// (Larena acceptance, 2026-10-22: a search longer than the host's limit,
// refused as query_invalid, drew «Нет доступа» and took the toolbar away, so
// the search could not be shortened without reloading). The port's reason is
// free text a host may extend (simai.dataview-port 1.12.0 answer.reason) and the
// contract names one access reason, `forbidden`; it has no class for the rest.
// Access is read from the code: `forbidden`, `access_denied`, `scope_denied`,
// and a host's own prefixed form of the last two (`storage_page_scope_denied`,
// `registered_list_access_denied`). A refusal without a reason stays a refusal
// of access, as every refused list was before. Any other reason is about the
// query: the person keeps the toolbar and the query to correct it.
const ACCESS_REFUSALS = new Set(["forbidden", "access_denied", "scope_denied"]);
function isAccessRefusal(reason) {
    if (reason == null || reason === "") return true;
    // Larena writes the codes with underscores; ui-admin's reference host with
    // hyphens (access-denied, stand 24 U2): both are the same refusal.
    const code = String(reason).replace(/-/gu, "_");
    return ACCESS_REFUSALS.has(code) || code.endsWith("_access_denied") || code.endsWith("_scope_denied");
}

function projectColumn(column) {
    const projected = copy(column);
    for (const [sent, read] of Object.entries(COLUMN_PRESENTATION)) {
        if (projected[sent] !== undefined && projected[read] === undefined) {
            projected[read] = projected[sent];
        }
    }
    return projected;
}

// What names a record, a view or the columns of the list on screen: never sent for a
// list left (view.open: only where it names a view of that list).
const OF_THE_LIST = new Set(["record.mutate", "record.set", "record.reorder", "tree.expand", "node.targets", "node.move", "bulk.apply_selected", "bulk.apply_under_filter",
    "view.save", "view.save_shared", "view.delete", "settings.save_personal", "settings.save_shared"]);

const SUPPORTED_PORT_VERSIONS = ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "1.6.0", "1.7.0", "1.8.0", "1.9.0", "1.10.0", "1.11.0", "1.12.0", "1.13.0", "1.14.0", "1.15.0", "1.16.0", "1.17.0", "1.18.0", "1.19.0", "1.20.0"];

// Creating a record and saving personal column settings became capabilities in
// port 1.10.0. A host that declares an earlier version was offered both without
// announcing them and keeps that; a host on 1.10.0 is offered them only when it
// announces them, so a page is never given a control nobody would answer.
const BASELINE_UNTIL_1_10 = new Set(["create-record", "personal-column-settings"]);
const portAtLeast = (version, minimum) => {
    const parts = (value) => String(value ?? "").split(".").map((part) => Number.parseInt(part, 10) || 0);
    const [a, b] = [parts(version), parts(minimum)];
    for (let index = 0; index < 3; index += 1) {
        if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
    }
    return true;
};
// The words are the language files' (lang/<locale>.json, standard 1.3.8 §11),
// read under the camelCase keys a product registers more languages by.
const camelWords = (words = {}) => Object.fromEntries(Object.entries(words)
    .map(([key, word]) => [key.replace(/-([a-z0-9])/gu, (_, letter) => letter.toUpperCase()), word]));
const DATA_VIEW_TEXT = {
    en: camelWords(en.runtime),
    ru: camelWords(ru.runtime),
};

// The parts this element draws itself and a consumer can leave out. `status` is
// absent on purpose and cannot be switched off: a list that could not say a load
// failed would be a list that looks empty when it is broken, and an embedded one
// with a row cap and no chrome is exactly where someone would be tempted to
// remove it. `bulk` and `notice` are host slots that render nothing when empty,
// so switching them would be theatre.
// `select` and `settings` are the table's two chrome columns rather than parts of
// this element, and they are named here because they are furniture of the same
// kind: a checkbox column exists to feed a bulk band and a gear column exists to
// reach column settings, and an embedded list has neither. Named explicitly
// instead of inferred from the toolbar, so a consumer who does want a selection
// in an embedded list can ask for it -- `chrome="select"` -- rather than having to
// turn the whole toolbar back on to get a checkbox.
// Words the view passes on to the table and the pagination it draws.
const TABLE_LABELS = ["column-search-placeholder", "column-search-empty-text", "column-move-label", "filter-apply-text"];
const PAGINATION_LABELS = ["show-more-text", "selected-label", "total-label", "pages-label", "first-label",
    "previous-label", "page-label", "next-label", "last-label", "page-field-label", "action-choose-label",
    "actions-label", "actions-region-label", "clear-selection-label", "page-size-label"];
const LABEL_ATTRIBUTES = [...TABLE_LABELS, ...PAGINATION_LABELS, "pagination-aria-label"];

const CHROME_PARTS = ["toolbar", "pagination", "select", "settings"];

// Writes that cannot have changed a row, so the view does not re-query after
// them. Opening a record changes nothing either; the rest of the settings layer
// is the person's own view of the same rows.
const ANSWER_ONLY = new Set(["node.targets"]);
const TREE_INTENTS = new Set(["tree.expand", "node.targets", "node.move"]);

const NO_REFRESH_AFTER = new Set([
    "record.open",
    "tree.expand",
    "node.targets",
    "settings.save_personal",
    "settings.save_shared",
]);
const copy = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

// Whether a filter value holds anything: an empty string, list or object is
// no filter.
// SF.Preferences: the view's sort and page size are the person's (owner,
// 2026-10-14), kept under the same key as the table's arrangement.
const preferences = () => globalThis.SF?.Preferences || BundledPreferences;
// The stored key keeps the former tag's spelling: it names what a person has
// already saved (SF.Preferences, a host's store), not the element.
const viewPreferenceKey = (key) => `sf-table/${String(key).replace(/[^\w.:-]+/gu, "-")}`;
// The list of resources (owner decision C31): what the view passes to its
// table, and the columns' places in a list row.
// What the host-port request names besides the element (owner, record, group).
const PORT_CONTEXT = ["port-owner", "port-record", "port-group"];
const LIST_ATTRIBUTES = ["layout", "layout-switch", "list-below", "quick-actions", "row-open", "list-roles"];

function hasValue(value) {
    if (value === null || value === undefined || value === "" || value === false) return false;
    if (Array.isArray(value)) return value.some(hasValue);
    if (typeof value === "object") return Object.values(value).some(hasValue);
    return true;
}

// Every reason the list is read for: a change the person made to what is asked,
// and a read of the list's own. Only the first, once answered, takes away the
// message on a condition the host left out; a reason in neither leaves it. The
// same rule as the View set's sf-view.
const READS = Object.freeze({
    person: Object.freeze(["search", "filter", "sort", "page-change", "page-size-change", "query-change", "view-switch"]),
    // The same question again, or the next part of it.
    list: Object.freeze(["connected", "host-connected", "refresh", "retry", "after-write", "record-unknown", "show-more",
        "table-context", "settings-late", "settings-conflict", "settings-reset"]),
});

// Whether a condition of the filter narrows anything: «yes», «no», «not set» and a
// condition that takes no value do.
function conditionActive(entry) {
    if (entry === null || entry === undefined) return false;
    if (typeof entry !== "object") return entry !== "";
    if (Array.isArray(entry)) return entry.length > 0;
    if (Array.isArray(entry.values)) return entry.values.length > 0;
    if (Array.isArray(entry.value)) return entry.value.some((one) => one !== "" && one != null);
    if (entry.value === undefined || entry.value === null) return Boolean(entry.operator) && !VALUED.has(entry.operator);
    return String(entry.value).trim() !== "";
}
const VALUED = new Set(["eq", "neq", "in", "any", "contains", "not_contains", "starts_with", "ends_with", "gt", "gte", "lt", "lte", "between", "period"]);

// sf-view from its component.json (standard simai.smart-component 1.3.8
// §3, §4, §8, §11): a leaf over plain HTMLElement (it draws into its own
// shadow root), its settings and values made by core/js/element-manifest.js,
// its actions answering outcomes (../table/js/manifest-actions.js), its events by the
// vocabulary's verbs with the old names as dated aliases (aliases.json).
class PlainElement extends HTMLElement {
    connectedCallback() {}
}
const DataViewElement = elementFromManifest(manifest, {base: PlainElement, lang: {en, ru}, source: "ru", aliases});

// The first paint's rows when nothing says how many the page asks for (sf-view-table's
// page, its pagination-page-size default), how many fields a record of the
// compact list shows under its title (sf-view-table list-fields).
const FIRST_PAINT_ROWS = 10;
const FIRST_PAINT_LIST_FIELDS = 3;

// The vocabulary's data state (§3) for the view's own words for it.
const DATA_STATES = {loading: "loading", populated: "ready", empty: "empty", error: "error", "no-access": "refused", unavailable: "unavailable"};

// A value as text with its keys in order, so two answers that say the same
// thing compare equal whatever order a server wrote the keys in.
const canonical = (value) => JSON.stringify(value, (key, item) => (item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]]))
    : item));

// Whether an answer is not said: every one (true), a conflict alone, or those a function names.
const quietAbout = (quiet, answer) => (typeof quiet === "function" ? quiet(answer) : quiet === "conflict" ? answer.answer === "conflict" : quiet);

// Where a save of the columns goes: the port's {kind, key}, or the word alone.
const columnTarget = (target) => canonical([target?.kind ?? target?.target ?? target ?? null, target?.key ?? null]);
// The columns of a layer, to compare; an empty layer may come as an empty list (PHP).
const layerText = (columns) => canonical(Array.isArray(columns) ? {} : columns);

// What a port offers, as the projection drew it.
const capabilitiesKey = (port) => canonical([...(port?.capabilities ?? [])].map(String).sort());

// Whether the port's answer is the one the page printed: the same revision
// when both name one, else the same rows, count and columns.
function sameAnswer(printed, data) {
    if (printed.revision !== undefined && printed.revision !== null && data.revision !== undefined && data.revision !== null) {
        return String(printed.revision) === String(data.revision);
    }
    const shape = (answer) => canonical({
        records: answer.records ?? null, total: answer.total ?? null, has_next: answer.has_next ?? null,
        columns: answer.columns ?? null, tree: answer.tree ?? null,
    });
    return shape(printed) === shape(data);
}

class SfDataView extends DataViewElement {
    constructor() {
        super();
        this.instanceId = `sf-view-${++instanceNumber}`;
        this.query = {filters: {}, search: "", sort: [], page: 1, per_page: 25};
        this.records = [];
        // The tree, when the host answers in levels (port 1.8.0): mode is
        // tree, flat or flattened as the last answer said, null before one.
        this.treeMode = null;
        this.tree = createTree();
        this._treeAppend = new Set();
        this.treeSequence = 0;
        // The host's labels and groups for its own action ids (row_actions).
        this.rowActionCatalog = [];
        this.continuing = false;
        this.appended = null;
        this.columns = [];
        this.total = 0;
        // Whether the host counts. It is answered by the answers themselves: a
        // total means there is a number, no total means there is a link. There
        // is no mode attribute, because a view whose host stops counting should
        // not need a host to be reconfigured as well.
        this.countKnown = true;
        // A host may answer an estimate (`total_exact: false`): the number is
        // shown, but as «~N», and nothing is applied under the filter on it.
        this.totalExact = true;
        this.hasNext = false;
        this.countedQuery = null;
        this.savedViews = [];
        this.columnSettings = null;
        // The host's personal column layer (_takeColumnSettings), null until
        // it sends one, and the saves of the view that is open.
        this._columnLayer = null;
        this._columnScope = {writes: 0, sending: false, next: null, idle: null};
        this.sequence = 0;
        this.epoch = 0;
        this.pending = null;
        this.hostPort = null;
        // Whether a projection has arrived. Until one has, the counts the host
        // wrote in the markup are left alone.
        this._answered = false;
        this._bound = (event) => this._onEvent(event);
        this._seenEvents = new WeakSet();
        this.attachShadow({mode: "open"});
        this.shadowRoot.innerHTML = `
          <style>
            :host { display: block; }
            [part="layout"] { display: grid; gap: var(--sf-data-view-gap, var(--sf-space-3)); }
            [part="toolbar"] { display: flex; flex-wrap: wrap; gap: var(--sf-data-view-toolbar-gap, var(--sf-space-2)); }
            /* Hidden means hidden: the toolbar's own display beat the hidden
               attribute, and a related list in a record panel (chrome="")
               showed the bare fallback search above its rows (Larena,
               2026-10-14). */
            [hidden] { display: none !important; }
            /* Files from the computer over a view that takes them (accept-files):
               a dashed zone over the list says where they go. */
            [part="drop"] {
              position: absolute; inset: 0; z-index: 20;
              display: grid; place-items: center;
              border: var(--sf-focus--width, 2px) dashed var(--sf-data-view-drop-border-color, var(--sf-primary));
              border-radius: var(--sf-radius--surface);
              background: var(--sf-data-view-drop-background-color, color-mix(in srgb, var(--sf-primary-container) 80%, transparent));
              color: var(--sf-data-view-drop-color, var(--sf-on-primary-container));
              font: var(--sf-font-weight-medium) var(--sf-text-size-1) / var(--sf-text-height-1) var(--sf-text--family);
              pointer-events: none;
            }
            /* What the view is doing is announced, not laid out. It used to be
               a line above the table, which said "Нет данных" over a table
               whose own body says the same, and pushed everything down by its
               height every time a search found nothing. */
            [part="status"] {
              position: absolute;
              inline-size: var(--sf-px);
              block-size: var(--sf-px);
              margin: calc(var(--sf-px) * -1);
              padding: 0;
              overflow: hidden;
              clip-path: inset(50%);
              white-space: nowrap;
              border: 0;
            }
            /* A notice is a message about an action. It used to float over the
               top of the card, which moved nothing but covered the search, the
               create button and the filters -- the consumer was right that this
               is worse than a shifted table. It stands in the corner of the
               window now, over the page and over none of the controls, and it
               goes away by itself. Slotted from the light DOM because the
               Framework's styles -- sf-toast's among them -- do not cross a
               shadow boundary. */
            slot[name="notice"]::slotted(*) {
              position: fixed;
              inset-block-end: var(--sf-space-3);
              inset-inline-end: var(--sf-space-3);
              max-inline-size: var(--sf-g0);
              /* One above the menus: they share the top step, and a refusal
                 answering a menu choice opened under the menu that asked. */
              z-index: calc(var(--sf-z-index-9, 90) + 1);
            }
            /* The band of bulk controls is the last strip of the card and holds
               the bottom of the window while the card runs past it. It is
               slotted rather than built in here: the Framework's own styles do
               not cross a shadow boundary, so the band lives in the light DOM
               where they reach it, and this layout is what contains it. */
            slot[name="bulk"]::slotted(*) {
              position: sticky;
              inset-block-end: 0;
              z-index: var(--sf-z-index-3, 30);
            }
            /* The first paint (standard 1.3.8 §5.4): until the host's first
               answer the view is its skeleton, slotted from the light DOM
               where a server printed it (static/<template>/<example>.html)
               or where the view drew it, and the layout stands back. */
            :host([data-sf-awaiting]) [part="layout"] { display: none; }
            :host(:not([data-sf-awaiting])) slot[name="first-paint"] { display: none; }
          </style>
          <slot name="first-paint"></slot>
          <section part="layout" style="position: relative">
            <div part="toolbar"><slot name="toolbar">
              <label>Поиск <input type="search" data-search></label>
              <!-- Saved views are offered only when the host says it keeps them.
                   They were offered always, and a host that claims neither
                   saved-views nor shared-saved-views answers every one of these
                   with capability-not-provided -- so «Сохранить вид» could do
                   nothing but refuse, which is not a control, it is a trap. The
                   owner met them on a page whose host claims only row-actions
                   (owner, 2026-10-09). -->
              <span data-saved-views hidden>
                <label>Вид <select data-view><option value="">Текущий</option></select></label>
                <label>Название вида <input type="text" data-view-name></label>
                <button type="button" data-save>Сохранить вид</button>
                <button type="button" data-delete>Удалить вид</button>
              </span>
            </slot></div>
            <div part="status" role="status" aria-live="polite" hidden></div>
            <div part="drop" hidden></div>
            <slot name="content"><sf-view-table toolbar="false"></sf-view-table></slot>
            <slot name="show-all"></slot>
            <slot name="pagination"><sf-pagination top="false" bottom="false"></sf-pagination></slot>
            <slot name="bulk"></slot>
            <slot name="notice"></slot>
            <slot name="dialog"></slot>
          </section>`;
    }

    // ---------- the manifest's values and settings (§4) ----------

    get total() { return this._total ?? 0; }

    set total(value) { this._total = value; }

    // The vocabulary's data state of the list (§3): ready for populated,
    // refused for no access.
    get state() {
        if (this._queryRefused) return "refused";
        return DATA_STATES[this._dataState] ?? "idle";
    }

    // The row the page has open, marked in the table (aria-current).
    get current() { return this._current ?? ""; }

    set current(id) {
        this._current = id === null || id === undefined ? "" : String(id);
        if (this.table) this.table.current = this._current;
    }

    get selected() { return this._current || undefined; }

    // The actions offered for the marked rows, [{id, label}] (component.json
    // settings.bulk-actions). A page writes them on its page row's markup
    // (actions="publish:Опубликовать|…"); an assembly that places the bare view
    // gives them here, their words from its language file (§11.3), and the view
    // hands them to its page row.
    get bulkActions() { return this._bulkActions ?? []; }

    set bulkActions(list) {
        this._bulkActions = Array.isArray(list) ? list.filter((item) => item && (item.id ?? item.value)) : [];
        this._applyBulkActions();
    }

    _applyBulkActions() {
        const pagination = this.pagination;
        if (!pagination || !this._bulkActions?.length) return;
        const clean = (text) => String(text ?? "").replace(/[|:]/gu, " ").trim();
        const markup = this._bulkActions.map((item) => `${clean(item.id ?? item.value)}:${clean(item.label ?? item.text ?? item.id ?? item.value)}`).join("|");
        if (pagination.getAttribute("actions") !== markup) pagination.setAttribute("actions", markup);
    }

    get selection() { return this.table?.selection ?? []; }

    get table() {
        const slot = this.shadowRoot.querySelector('slot[name="content"]');
        return slot.assignedElements().find((element) => isTag(element, "sf-view-table"))
            ?? slot.querySelector(tagSelector("sf-view-table"));
    }

    // The band of bulk controls, kept in the light DOM so the Framework styles
    // reach it, and assigned to the layout's own slot so the card contains it.
    get bulkBand() {
        if (this._bulkBand?.isConnected) return this._bulkBand;
        const existing = this.querySelector(':scope > [slot="bulk"]');
        this._bulkBand = existing ?? document.createElement("div");
        this._bulkBand.setAttribute("slot", "bulk");
        this._bulkBand.classList.add("sf-pagination-actions", "flex", "items-cross-center");
        this._bulkBand.setAttribute("role", "region");
        if (!this._bulkBand.isConnected) this.append(this._bulkBand);
        return this._bulkBand;
    }

    // The show-all row, in the light DOM for the same reason the bulk band and the
    // notice are: the Framework's stylesheets do not cross a shadow boundary, so a
    // control drawn inside the shadow comes out as a native grey button. A consumer
    // reported exactly that beside «5 of 61», and it is the same trap that had an
    // embedded table showing its icon ligatures as text.
    get showAllBand() {
        if (this._showAll?.isConnected) return this._showAll;
        const existing = this.querySelector(':scope > [slot="show-all"]');
        this._showAll = existing ?? document.createElement("div");
        this._showAll.setAttribute("slot", "show-all");
        this._showAll.classList.add("flex", "items-cross-center", "gap-1/3");
        // The click is listened for on the band rather than on this element. A
        // listener on the element would see every click inside it, and the handler
        // below branches on [data-save] and [data-delete] as well -- a row that
        // happened to carry one of those would have reached the wrong branch.
        if (this._showAll.getAttribute("data-sf-bound") !== "1") {
            this._showAll.setAttribute("data-sf-bound", "1");
            this._showAll.addEventListener("click", this._bound);
        }
        if (!this._showAll.isConnected) this.append(this._showAll);
        return this._showAll;
    }

    // The notice: one alert at a time, in the light DOM so the Framework's own
    // styles reach it, assigned to the layout's slot so the card holds it.
    get noticeBand() {
        if (this._notice?.isConnected) return this._notice;
        const existing = this.querySelector(':scope > [slot="notice"]');
        this._notice = existing ?? document.createElement("div");
        this._notice.setAttribute("slot", "notice");
        if (!this._notice.isConnected) this.append(this._notice);
        return this._notice;
    }

    // What a reason code says to a person. A host that sends its own `message`
    // is believed; a reason this component knows is translated; anything else
    // is a plain sentence, with the code kept in the title for the people who
    // read codes. A code is never the message: the consumer saw
    // `minimal_cms_action_rejected` where a sentence belonged.
    _noticeText(answer = {}) {
        const message = hostMessage(answer);
        if (message) return message;
        // The host's own sentence wins; these are what to say when it sent
        // none. They follow the page's language like every other word.
        const keys = {
            "action-not-allowed": "noticeActionNotAllowed",
            "capability-not-provided": "noticeCapabilityNotProvided",
            "port-not-connected": "noticePortNotConnected",
            "saved-view-levels-require-port-1.1.0": "noticeSavedViewLevels",
            // The rest of the reasons simai.dataview-port 1.12.0 lists: each
            // has its own words rather than the answer's general one.
            "confirm_required": "noticeConfirmRequired",
            "not-confirmed": "noticeNotConfirmed",
            "no-base-revision": "noticeNoBaseRevision",
            "record_invalid": "noticeRecordInvalid",
            "forbidden": "noticeForbidden",
            "stale-revision": "noticeStaleRevision",
        };
        if (keys[answer.reason]) return pageText(DATA_VIEW_TEXT, keys[answer.reason], this);
        const byAnswer = {
            conflict: "noticeConflict",
            refused: "noticeRefused",
            unavailable: "noticeUnavailable",
        }[answer.answer];
        return pageText(DATA_VIEW_TEXT, byAnswer ?? "noticeFailed", this);
    }

    // Shown over the card, not in it. `role` follows what happened: an error is
    // an alert, a refusal is a message.
    // stays: a condition the host left out (_tellRefused), beside the last message.
    notify(text, {kind = "error", code = "", stays = false} = {}) {
        // The page's one notification area (SF.notify, Framework
        // ui-82fc0ba882ba): the view's messages go where every other message
        // goes, and a notification centre records them from sf-notification
        // (owner, 2026-10-13). A clear closes the view's last message there.
        // A Framework without SF.notify keeps the band over the card.
        if (typeof globalThis.SF?.notify === "function") {
            if (!text) {
                this._notifyHandle?.close?.();
                this._notifyHandle = null;
                return this;
            }
            const shown = globalThis.SF.notify({
                status: kind === "error" ? "error" : "warning",
                title: text,
                // Long enough to read a sentence, as the band's was.
                duration: stays ? 0 : 7000,
                source: code ? `sf-view:${code}` : "sf-view",
                key: code ? `sf-view:${code}` : undefined,
            });
            // One the person alone closes is not the view's last message.
            if (stays) this._refusedNotice = shown;
            else this._notifyHandle = shown;
            return this;
        }
        const band = this.noticeBand;
        const kept = stays ? null : this._refusedNotice?.toast;
        band.replaceChildren(...(kept ? [kept] : []));
        if (!text) {
            if (kept) return this;
            band.remove();
            this._notice = null;
            return this;
        }
        this._askForParts(["sf-toast"]);
        const toast = document.createElement("sf-toast");
        toast.setAttribute("status", kind === "error" ? "error" : "warning");
        toast.setAttribute("closable", "true");
        toast.setAttribute("close-label", pageText(DATA_VIEW_TEXT, "closeNoticeLabel", this));
        toast.setAttribute("role", kind === "error" ? "alert" : "status");
        toast.setAttribute("heading", text);
        // Long enough to read a sentence, and it can be closed at once. A
        // message that stays until it is dismissed ends up covering something,
        // which is how the overlay before it went wrong.
        toast.setAttribute("duration", stays ? "0" : "7000");
        // The code is for the people who read codes, and they read it in the
        // inspector: shown as a second line it was a raw identifier under a
        // sentence, which the owner read as noise (2026-10-12).
        if (code) toast.setAttribute("data-sf-code", code);
        // Closed, not asked to close: sf-toast-close is the cancelable request now.
        const close = () => {
            if (this._refusedNotice?.toast === toast) this._refusedNotice = null;
            this.notify("");
        };
        toast.addEventListener("sf-toast-closed", stays ? close : () => this.notify(""));
        if (stays) this._refusedNotice = {toast, close};
        band.append(toast);
        return this;
    }

    get pagination() {
        const slot = this.shadowRoot.querySelector('slot[name="pagination"]');
        return slot.assignedElements().find((element) => element.matches("sf-pagination"))
            ?? slot.querySelector("sf-pagination");
    }

    // Files from the computer dropped on the view (accept-files, owner
    // 2026-10-15, the file manager) are the host's to upload: the view says
    // so with sf-data-view-files-drop {files}. They do not go through the
    // port, whose payloads are JSON.
    _bindFileDrop() {
        if (this._fileDropBound) return;
        this._fileDropBound = true;
        const zone = () => this.shadowRoot.querySelector('[part="drop"]');
        const carriesFiles = (event) => this.hasAttribute("accept-files") && [...(event.dataTransfer?.types ?? [])].includes("Files");
        const show = (on) => {
            const node = zone();
            if (!node) return;
            node.textContent = pageText(DATA_VIEW_TEXT, "dropFiles", this);
            node.hidden = !on;
        };
        this.addEventListener("dragover", (event) => {
            if (!carriesFiles(event)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            show(true);
        });
        this.addEventListener("dragleave", (event) => {
            if (!this.contains(event.relatedTarget) && !this.shadowRoot.contains(event.relatedTarget)) show(false);
        });
        this.addEventListener("drop", (event) => {
            if (!carriesFiles(event)) return;
            event.preventDefault();
            show(false);
            const files = [...event.dataTransfer.files];
            if (files.length) this.dispatchEvent(new CustomEvent("sf-view-files-drop", {bubbles: true, composed: true, detail: {files}}));
        });
    }

    // A view placed with no table and no page row of the page's own (an
    // assembly places the bare tag) makes them as its light children, slotted,
    // where the page's stylesheets reach them: the fallbacks inside the shadow
    // root are drawn without the table's sheet. The documented markup gives
    // them, and then nothing is made.
    _ownParts() {
        if (!this.querySelector(`:scope > ${tagSelector("sf-view-table")}[slot="content"], :scope > [slot="content"]`)) {
            const table = document.createElement("sf-view-table");
            table.slot = "content";
            table.setAttribute("aria-label", pageText(DATA_VIEW_TEXT, "recordsLabel", this));
            table.toggleAttribute("data-sf-view-made", true);
            this.append(table);
        }
        if (!this.querySelector(':scope > [slot="pagination"]')) {
            const pagination = document.createElement("sf-pagination");
            pagination.slot = "pagination";
            pagination.setAttribute("top", "false");
            pagination.setAttribute("bottom", "false");
            pagination.toggleAttribute("data-sf-view-made", true);
            this.append(pagination);
        }
        this._applyBulkActions();
        this._applyForAll();
    }

    connectedCallback() {
        this._readPrintedPageSize();
        super.connectedCallback();
        // The page's words come in files of their own, after the first draw.
        this._languageOff ??= globalThis.SF?.language?.onChange?.(() => this._sayRefusedAgain());
        if (this.getAttribute("data-sf-instance")) this._ownParts();
        this._askForParts(["sf-view-table", "sf-pagination"]);
        // Dated aliases (§16.20), installed once per element as the Smart base does.
        if (!this.__sfAliases) this.__sfAliases = installAliases(this, aliases, {tag: this.localName, adapters: {}});
        this._bindFileDrop();
        this.epoch += 1;
        // The key reaches the table before its first paint.
        this._applyPreferences();
        this._controller = new AbortController();
        const events = [
            ...Object.keys(EVENTS), ...LISTENED,
        ];
        for (const name of events) this.shadowRoot.addEventListener(name, this._bound);
        for (const name of events) this.addEventListener(name, this._bound);
        this.shadowRoot.querySelector("[data-search]").addEventListener("change", this._bound);
        this.shadowRoot.querySelector("[data-view]").addEventListener("change", this._bound);
        this.shadowRoot.querySelector("[data-save]").addEventListener("click", this._bound);
        this.shadowRoot.querySelector("[data-delete]").addEventListener("click", this._bound);
        this._readDeclaredPort();
        this._seedPageSize();
        this._seedPrintedQuery();
        this._renderProjection();
        this._firstPaintReady = true;
        this._drawFirstAnswer();
        this._startFirstPaint();
        if (this.hostPort) this.refresh("connected");
        else this._requestHostPort();
    }

    // ---------- the first paint (standard 1.3.8 §5.4) ----------

    // The rows the skeleton holds: the page the query asks for (a kept page
    // size, else the page size the page printed on its page row), no more than
    // the cap of an embedded list; else the cap; else a page of the table's
    // (sf-view-table pagination-page-size, 10). A skeleton of 10 rows over a page
    // of 20 grows the list when the rows come (stand 25 D1).
    get firstPaintRows() {
        const asked = this._declaredPageSize();
        const cap = this.rowCap;
        if (asked && cap) return Math.min(asked, cap);
        return asked || cap || FIRST_PAINT_ROWS;
    }

    // The page size somebody declared: the person's kept one, a first answer's
    // echo, or the page row's page-size as the page printed it. Zero when
    // nobody did -- the query's own 25 is the view's default, not a request.
    _declaredPageSize() {
        if (this._pageSizeDeclared) return Number(this.query.per_page) || 0;
        return this._printedPageSize || 0;
    }

    // The page size the page printed on its page row, read once, before
    // anything of the view's writes its own page size there (the page row's
    // state, from the first projection on).
    _readPrintedPageSize() {
        if (this._printedPageSize !== undefined) return;
        const row = this.querySelector?.(':scope > sf-pagination[slot="pagination"]');
        if (!row) return;
        const printed = Number.parseInt(row.getAttribute("page-size") ?? "", 10);
        this._printedPageSize = Number.isInteger(printed) && printed > 0 ? printed : 0;
    }

    // The first query asks for the page the page printed (its page row's
    // page-size), unless the person kept another: the skeleton, the request
    // and the page row then agree on one number before the host answers.
    _seedPageSize() {
        if (this._pageSizeDeclared || this._answered) return;
        const size = this._declaredPageSize();
        if (!size) return;
        this.query.per_page = size;
        this._pageSizeDeclared = true;
    }

    // The host's first answer printed with the page (settings.first-answer,
    // a data-sf-settings island): the shape of query.change's applied data --
    // records (each with its revision), total or has_next, echo, columns. The
    // view draws it at once, as if the host had answered, so rows the server
    // already has are usable before the port; the port then answers the same
    // query in the background (refresh "connected", no loading state) and its
    // answer replaces this one. Taken once: a later answer is the port's.
    get firstAnswer() { return this._firstAnswer ?? null; }

    set firstAnswer(data) {
        this._firstAnswer = data && typeof data === "object" && !Array.isArray(data) && Array.isArray(data.records) ? copy(data) : null;
        // Set after the view connected (not from its island, which is read
        // before the view is ready to draw): drawn now.
        if (this._firstPaintReady && this.isConnected && this._firstAnswer && !this._answered) {
            this._drawFirstAnswer();
            if (this.hostPort) this.refresh("connected");
        }
    }

    _drawFirstAnswer() {
        const data = this._firstAnswer;
        if (!data || this._answered) return false;
        this._firstAnswer = null;
        // A printed answer to another query than the person's saved state is
        // not drawn: the skeleton stays and the view asks its own query.
        if (!this._printedAnswerFits(data)) return false;
        if (data.echo && Number.isInteger(data.echo.per_page) && data.echo.per_page > 0) this._pageSizeDeclared = true;
        this._revalidate = true;
        // Kept to compare the port's answer to the same query with.
        this._printedAnswer = copy(data);
        // The capabilities the page printed with its answer, when it did not
        // declare its port: known before the first draw (§18.4).
        if (!this._declaredPort && Array.isArray(data.capabilities)) {
            this._declaredPort = {version: data.version ?? null, capabilities: data.capabilities.map(String)};
        }
        const asked = copy(this.query);
        this.applyProjection(data);
        // The revalidation asks the query the page printed, not the answer's
        // echo: a host whose default (a sort) is echoed differently would
        // otherwise be asked another question (stand 27 D2). Without a printed
        // query it asks what the view would have asked.
        if (!this._seedPrintedQuery({answer: data})) this.query = asked;
        // What it says was not applied is not asked again.
        this._dropRefused(data.echo);
        // A printed skeleton the server sent as well goes with the first
        // answer, in the same frame.
        this.removeAttribute("data-sf-awaiting");
        for (const node of this._firstPaintNodes()) node.remove?.();
        return true;
    }

    // The port the page declared in the element (standard §4.9, stand 27 c):
    // <script type="application/json" data-sf-port> with port, version, url,
    // capabilities and first {intent, payload}. Core may take it out and
    // connect the port itself; read here, it is what the view knows of its
    // port before the port: its capabilities, so the first draw is final
    // (the toolbar and the row actions drawn once), and its first query.
    _readDeclaredPort() {
        if (this._declaredPort !== undefined) return;
        const island = Array.from(this.children ?? []).find((child) => child.localName === "script"
            && child.hasAttribute?.("data-sf-port") && /^application\/json$/iu.test(child.type));
        this._declaredPort = null;
        if (!island) return;
        try {
            const declared = JSON.parse(island.textContent || "{}");
            if (!declared || typeof declared !== "object") return;
            this._declaredPort = {
                version: declared.version ?? null,
                capabilities: Array.isArray(declared.capabilities) ? declared.capabilities.map(String) : [],
                first: declared.first && typeof declared.first === "object" ? copy(declared.first) : null,
            };
        } catch (error) {
            console.warn("[sf-view] the data-sf-port island is not JSON", error);
        }
    }

    // The port as the view knows it: the connected one, else the one the page
    // declared (or printed beside its first answer).
    get knownPort() {
        return this.hostPort ?? this._declaredPort ?? null;
    }

    knownCapability(capability) {
        return Boolean(this.knownPort?.capabilities?.includes?.(capability));
    }

    // The query the page printed: the first answer's own (first-answer.query),
    // else the declared port's first query.change. The view asks exactly that,
    // so an early call the page started is the view's own (one request) and
    // the revalidation of a printed answer asks what was printed.
    _seedPrintedQuery({answer = null} = {}) {
        const declared = this._declaredPort?.first;
        const printed = answer?.query && typeof answer.query === "object" ? answer.query
            : declared?.intent === "query.change" && declared.payload?.query && typeof declared.payload.query === "object" ? declared.payload.query
                : null;
        if (!printed) return false;
        // The printed query is the defaults; what the person saved in this
        // browser goes over it. The view asks its real state: an early call
        // started with the printed query is then taken only when it matches
        // (the adapter compares), otherwise the view's own query is asked.
        this.query = {...this.query, ...copy(printed), ...copy(this._keptState ?? {})};
        if (Number.isInteger(this.query.per_page) && this.query.per_page > 0) this._pageSizeDeclared = true;
        return true;
    }

    // Whether a printed answer answers the view's real query: not when the
    // person saved a page size or a sort in this browser that the printed
    // query (or the answer's echo) does not have. Drawn anyway, its rows
    // would show and then be replaced by the real query's (25 rows, then 50).
    _printedAnswerFits(data) {
        const kept = this._keptState ?? {};
        if (!Object.keys(kept).length) return true;
        const printed = data?.query && typeof data.query === "object" ? data.query : data?.echo ?? {};
        if (kept.per_page !== undefined && Number(printed.per_page) !== kept.per_page) return false;
        if (kept.sort !== undefined && canonical(printed.sort ?? []) !== canonical(kept.sort)) return false;
        return true;
    }

    // How many columns the skeleton stands for (expected-columns): the shape
    // of the first paint, never a limit -- the host's answer brings its own
    // columns. The page or server that renders a collection knows them.
    get expectedColumns() {
        const declared = Number.parseInt(this.getAttribute("expected-columns") ?? "", 10);
        return Number.isFinite(declared) && declared > 0 ? declared : 4;
    }

    // Until the host's first answer the view shows its skeleton: the shape the
    // list will have once the answer comes, so nothing moves when it does
    // (standard 1.3.8 §5.4, gate 24). The toolbar and the page row as the data
    // draws them; the table's head and a row per row it will draw (row-cap,
    // else a page of 10), a cell per expected column, with the chrome columns
    // (select, settings) the table will have; and the compact list the table
    // turns into below its list-below width. The table chooses that in code,
    // by measuring its container; a printed skeleton cannot measure, so the
    // choice is the sheet's: a container query at the same width (sf-view-table's
    // sheet, .sf-data-view-skeleton). It is light DOM, so a server prints it
    // as the view's static markup and the page draws it before any code; the
    // view adopts what was printed (its data-sf-static mark goes) rather than
    // drawing a second one beside it.
    _startFirstPaint() {
        if (this._answered) return;
        this.setAttribute("data-sf-awaiting", "");
        if (this.getAttribute("aria-busy") === null) this.setAttribute("aria-busy", "true");
        const printed = this._firstPaintNodes();
        if (printed.length) {
            for (const node of printed) node.removeAttribute?.("data-sf-static");
            return;
        }
        if (typeof document === "undefined") return;
        const skeleton = document.createElement("div");
        skeleton.setAttribute("slot", "first-paint");
        skeleton.setAttribute("aria-hidden", "true");
        skeleton.className = "sf-data-view-skeleton sf-skeleton sf-skeleton--animation-pulse";
        skeleton.setAttribute("data-size", this.size);
        skeleton.innerHTML = this._firstPaintMarkup(skeleton);
        this.append(skeleton);
    }

    // The layout the data will draw (C31): the host's on its table, else the
    // view's, else auto for a page's list; with the switch, the person's
    // choice -- a list is a list, a table is a table only where there is room
    // (auto), as the table resolves it.
    _firstPaintLayout(table) {
        const written = table?.getAttribute?.("data-sf-host-layout") || table?.getAttribute?.("layout") || this.getAttribute?.("layout");
        const own = ["auto", "table", "list"].includes(written) ? written : (this.renders("toolbar") ? "auto" : "table");
        const value = this.getAttribute?.("layout-switch");
        const switched = value !== null && value !== undefined && value !== "false" && this.renders("toolbar");
        if (!switched) return own;
        const key = this.preferencesKey;
        const chosen = key ? preferences()?.read(key)?.layout : null;
        if (chosen === "list") return "list";
        if (chosen === "table") return "auto";
        return own === "table" ? "auto" : own;
    }

    // The skeleton's markup, kept small (it is printed in every page that
    // shows the view): a bar is an <i class="sf-skeleton-text">, a control
    // block one marked data-control; the lengths and the bars' widths are the
    // sheet's (sf-view-table's sheet, .sf-data-view-skeleton).
    _firstPaintMarkup(skeleton) {
        const table = this.querySelector(`:scope > ${tagSelector("sf-view-table")}[slot="content"]`);
        const bar = '<i class="sf-skeleton-text"></i>';
        const control = (kind = "") => `<i class="sf-skeleton-text" data-control${kind ? `="${kind}"` : ""}></i>`;
        // What the data will draw: the table's toolbar unless the page turned
        // it off (without a table of the page's, the view's own as its chrome
        // asks), the chrome columns, and a table or the compact list.
        const toolbar = table ? table.getAttribute("toolbar") !== "false" : this.renders("toolbar");
        const ownToolbar = Boolean(table) && this.renders("toolbar") && Boolean(this.querySelector(':scope > [slot="toolbar"]'));
        const select = this.renders("select") && !hostWroteOff(table, "selectable");
        const settings = this.renders("settings") && !hostWroteOff(table, "settings");
        const layout = this._firstPaintLayout(table);
        skeleton.setAttribute("data-layout", ["auto", "table", "list"].includes(layout) ? layout : "table");
        const columns = this.expectedColumns;
        const rows = this.firstPaintRows;
        const listFields = Number.parseInt(table?.getAttribute("list-fields") ?? "", 10);
        const fields = Math.min(columns - 1, Number.isFinite(listFields) && listFields >= 0 ? listFields : FIRST_PAINT_LIST_FIELDS);
        const row = (head) => `<div>${select ? `<span data-chrome>${bar}</span>` : ""}${settings ? `<span data-chrome>${head ? bar : control()}</span>` : ""}${`<span>${bar}</span>`.repeat(columns)}</div>`;
        const record = `<div>${select ? bar : "<span></span>"}<div>${bar.repeat(fields + 1)}</div>${settings ? control() : "<span></span>"}</div>`;
        const pageRow = `<nav class="sf-pagination sf-pagination--size-${this.size} flex flex-col"><div class="sf-pagination-main flex items-cross-center content-main-between">`
            + `<div class="sf-pagination-left flex items-cross-center">${bar}</div>`
            + `<div class="sf-pagination-container flex items-cross-center"><span class="sf-pagination-pages-label">${bar}</span>${control()}</div>`
            + `<div class="sf-pagination-count flex items-cross-center">${bar}${control("field")}</div>`
            + "</div></nav>";
        return [
            // An own toolbar slot is a row of the view's layout, even empty.
            ownToolbar ? '<div class="sf-data-view-skeleton-own-toolbar"></div>' : "",
            '<div class="sf-data-view-skeleton-records">',
            toolbar ? `<div class="sf-data-view-skeleton-toolbar">${control("button")}${control("field")}</div>` : "",
            `<div class="sf-data-view-skeleton-table">${row(true)}${Array.from({length: rows}, () => row(false)).join("")}</div>`,
            `<div class="sf-data-view-skeleton-list">${record.repeat(rows)}</div>`,
            "</div>",
            this.renders("pagination") ? pageRow : "",
        ].join("");
    }

    // The host answered (a list, an empty one, a refusal or a failure): the
    // skeleton goes and the layout comes, in one frame.
    _endFirstPaint() {
        if (this.getAttribute("data-sf-awaiting") === null) return;
        this.removeAttribute?.("data-sf-awaiting");
        for (const node of this._firstPaintNodes()) node.remove?.();
    }

    _firstPaintNodes() {
        return Array.from(this.children ?? []).filter((child) => child.getAttribute?.("slot") === "first-paint");
    }

    // A component that takes a host port can also ask for one, so a consumer who
    // composes it inside something else does not have to find the element and call
    // a method on it. Raised once per connection and only while there is no port;
    // `setHostPort` is what answers it, synchronously or later. The name is the
    // shared convention rather than one of this element's own: the next composite
    // that takes a host port raises the same event, and a host answers them all
    // the same way.
    _requestHostPort() {
        if (this.hostPort || this._portRequested) return false;
        this._portRequested = true;
        this.dispatchEvent(new CustomEvent("sf-host-port-request", {
            bubbles: true,
            composed: true,
            detail: {component: this, context: {owner: this.portOwner, record: this.portRecord, group: this.portGroup}},
        }));
        return true;
    }

    // The port this list was given answers for the owner, record and group it
    // was asked with. A composite that keeps the element and writes another
    // record or group on it (lit reuses an element in the same template spot)
    // would go on listing the old group through the old port, and «Показать
    // все» would open the old group. So the port goes, every answer still on
    // the way is stale, and the list asks for its port again with the new
    // context, as a list connected with it would. The old group's page,
    // search, sort and filters are not the new one's: the query starts from
    // the empty one. View 1.27.0, sf-view 1.51.1 (this copy keeps no history
    // entry, so there is none to read over it).
    _askPortAgain() {
        this._leaveList();
        this.epoch += 1;
        this.hostPort = null;
        this._leaveColumns();
        this._portRequested = false;
        const query = {...this.query, filters: {}, search: "", sort: [], page: 1};
        delete query.filters_chosen;
        delete query.saved_filter;
        this.query = query;
        // The search box shows the new group's search, not the old one's (View
        // 1.27.1, sf-view 1.51.2 there): the query starts without a search, and
        // a box the person had typed into kept the old group's words. Also
        // while the person's focus is still in it (View 1.28.0, sf-view 1.51.3
        // there, desk R2-a): the text there was typed for the old group.
        this._syncSearchBoxes(this.query.search ?? "", {focused: true});
        this._setState("loading", pageText(DATA_VIEW_TEXT, "stateLoading", this));
        this._requestHostPort();
    }

    // What a host needs to know to answer: which composite is asking and about
    // what. Set by whatever embedded this element; absent on a page list, which is
    // asking about nothing but itself.
    get portOwner() {
        return this.getAttribute("port-owner") || null;
    }

    get portRecord() {
        return this.getAttribute("port-record") || null;
    }

    get portGroup() {
        return this.getAttribute("port-group") || null;
    }

    disconnectedCallback() {
        this._languageOff?.();
        this._languageOff = null;
        this.epoch += 1;
        // Once per connection, so an element moved in the DOM asks again. Without
        // this reset a list re-attached into a different host would sit portless
        // and silent, which looks exactly like a host that chose not to answer.
        this._portRequested = false;
        this._controller?.abort();
        this._controller = null;
        const events = [
            ...Object.keys(EVENTS), ...LISTENED,
        ];
        for (const name of events) this.shadowRoot.removeEventListener(name, this._bound);
        for (const name of events) this.removeEventListener(name, this._bound);
        this.shadowRoot.querySelector("[data-search]").removeEventListener("change", this._bound);
        this.shadowRoot.querySelector("[data-view]").removeEventListener("change", this._bound);
        this.shadowRoot.querySelector("[data-save]").removeEventListener("click", this._bound);
        this.shadowRoot.querySelector("[data-delete]").removeEventListener("click", this._bound);
        this.pending = null;
    }

    // A host adapter exposes raise(intent, payload, {signal}). No transport is implied.
    // Which of this element's own parts render. A list and not a boolean, because
    // a boolean would have to mean «all of it or none», and an embedded list wants
    // its rows without a search box while a page list wants both. The names are
    // the ones this element already publishes as parts and slots, so nothing here
    // gives an existing thing a second name -- `sf-view-table` keeps its own `toolbar`
    // and `sf-pagination` keeps `top`/`bottom`.
    get chrome() {
        const declared = this.getAttribute("chrome");
        if (declared === null) return [...CHROME_PARTS];
        return declared.split(/\s+/u).filter((part) => CHROME_PARTS.includes(part));
    }

    renders(part) {
        return this.chrome.includes(part);
    }

    // How many rows an embedded list draws at most. Zero is no cap, which is what
    // a page list is. Not `limit`, which reads like a query limit the host owns,
    // and not `page-size`, which the pagination and the table already use for the
    // host's paging -- a cap is what this element shows of a page it already has.
    get rowCap() {
        const declared = Number.parseInt(this.getAttribute("row-cap") ?? "", 10);
        return Number.isFinite(declared) && declared > 0 ? declared : 0;
    }

    get cappedRecords() {
        // A tree is drawn whole, as far as it is open: the cap is a list's.
        if (this.treeMode === "tree") return visibleRows(this.tree);
        const cap = this.rowCap;
        return cap ? this.records.slice(0, cap) : this.records;
    }

    get capHidesRows() {
        const cap = this.rowCap;
        return Boolean(cap) && (this.records.length > cap || this.hasNext === true);
    }

    // The whole list is the host's to open. The component has no address to build
    // one from, and a route it guessed would send a person to a page the product
    // may not have. The query travels so the full view opens on the records the
    // person was looking at rather than on an unfiltered collection.
    openList(reason = "row-cap") {
        if (!this.hostPort) return Promise.resolve({answer: "unavailable", reason: "port-not-connected"});
        return this._raise("list.open", {
            reason,
            query: {search: this.query.search ?? "", filters: {...(this.query.filters ?? {})}},
        });
    }

    // The presentation attributes are observed, because they are read when the
    // projection runs and nothing re-ran it. A consumer rendering this element
    // through a template sets its attributes after it is in the document, so the
    // first projection saw no `chrome` at all and drew the full page chrome -- a
    // consumer reported the fallback «Поиск / Сохранить вид» form standing inside a
    // group that had asked for no chrome, until data arrived and projected again.
    // The step of the size ladder the view's controls take, handed to the table,
    // the page row and the selection band: 1, or the admin's dense 1/2, where the
    // view stands beside the admin menu's 32px rows (owner, 2026-10-13).
    get size() {
        return this.getAttribute("size") === "1/2" ? "1/2" : "1";
    }

    // The size written on the controls the view makes and on its table: the
    // view's own when it has one, none when it has not, so page density moves
    // them with the page (C22). A table given size 1 by a view without one
    // stayed 40 under compact density, beside the page's 32 (Larena,
    // 2026-11-10).
    get controlSize() {
        const size = this.getAttribute("size");
        return size === "1/2" || size === "1" ? size : null;
    }

    static get observedAttributes() {
        return ["chrome", "row-cap", "aria-label", "size", "preferences-key", ...PORT_CONTEXT, ...LIST_ATTRIBUTES, ...LABEL_ATTRIBUTES];
    }

    // The words of the table and the pagination the view draws itself, written
    // on the view and passed on: a host that let the view draw its own table
    // had no way to word it, so a list inside the CMS settings spoke the
    // fallback words (Larena, 2026-10-13). A word the view is not given is left
    // to the part's own default; one that is removed is removed there too.
    _forwardLabels() {
        this._forwarded ??= new Set();
        const pass = (target, from, to = from) => {
            if (!target?.setAttribute) return;
            const value = this.getAttribute(from);
            const key = `${target.localName}:${to}`;
            if (value === null) {
                if (this._forwarded.delete(key)) target.removeAttribute(to);
                return;
            }
            target.setAttribute(to, value);
            this._forwarded.add(key);
        };
        for (const name of TABLE_LABELS) pass(this.table, name);
        for (const name of PAGINATION_LABELS) pass(this.pagination, name);
        pass(this.pagination, "pagination-aria-label", "aria-label");
    }

    attributeChangedCallback(name, previous, next) {
        if (previous === next || !this.isConnected) return;
        // Another record or group of the composite this list stands in: the
        // port answered for the last one is not this one's (Larena, record
        // card tabs: «Сайты» kept the licences and «Показать все» opened them).
        // Not while the element upgrades: its attributes are read before
        // connectedCallback, which asks once for all of them.
        if (PORT_CONTEXT.includes(name) && this._controller) this._askPortAgain();
        if (name === "preferences-key") this._applyPreferences();
        this._renderProjection();
    }

    // The columns, their revision and a save still waiting are the old list's:
    // none of it goes to another port, nor holds its answer back. The person
    // whose change was waiting is told (_columnsLeft).
    _leaveColumns() {
        this._columnScope.gone = true;
        this._columnScope = {writes: 0, sending: false, next: null, idle: null};
        this.columnSettings = null;
        this._columnLayer = null;
        this._columnLayerGiven = null;
    }

    // What names the list: the host's collection, and the owner, record and group
    // a list inside a card was asked for. Empty where the page names none.
    _listName() {
        const parts = [this.getAttribute("collection"), this.portOwner, this.portRecord, this.portGroup].map((one) => one || "");
        return parts[0] || parts[3] ? JSON.stringify(parts) : "";
    }

    // Whether the views on screen, of the list left, have this one.
    _viewOfList(key) {
        return (this.savedViews ?? []).some((view) => String(view?.key ?? "") === String(key ?? ""));
    }

    // The list under the view becomes another one: its records may have the same
    // numbers. What was marked and what stands open was meant for the records
    // before, so it goes, and nothing of it is sent. _rowsLeft is the one answer
    // to whether the list on screen is still the one before: set here, taken
    // back by the first applied answer (_takeList) and by nothing else. The
    // sending is forbidden by it (OF_THE_LIST in _raise), and the table asks for
    // it (left) where it draws its rows, also one put back into the view later.
    _leaveList() {
        // What was said of the old list goes with the first answer of the new one.
        this._byPerson = true;
        this._takenOff = null;
        if (!this.hostPort) return;
        this._rowsLeft = true;
        this._letGo();
    }

    // The first answer of the new list. What was opened over the old rows while
    // it was on its way goes as well: from here on its record would be found in
    // the new list by its number, with the new revision.
    _takeList() {
        this._rowsLeft = false;
        this._letGo();
    }

    _letGo() {
        for (const close of [...this._listWindows ?? []]) close();
        this.table?._leaveList?.({left: () => this._rowsLeft === true});
        this._allOf = null;
        this.clearSelection();
        if (this.pagination?.actionForAll) this.pagination.setState?.({actionForAll: false});
    }

    // What is chosen -- «Для всех (N)», a page, a row -- is chosen of what one
    // query finds: its search, its filters, its saved view. Another page, order or
    // page size and more rows find the same records and keep it, each mark with its
    // record (_marks); anything else ends all of it, and at once. «Для всех»
    // stayed, became all of the next list, and an action went to 450 records where
    // 150 were chosen (desk, 2026-12-30).
    _choiceKey() {
        return canonical({search: String(this.query.search ?? ""), filters: this.query.filters ?? {}, view: this.query.saved_filter ?? null});
    }

    _dropChoice() {
        this._allOf = null;
        if (this.pagination?.actionForAll) this.pagination.setState?.({actionForAll: false});
        if (this._bulkIds().length) this.clearSelection();
    }

    // The marked records by their id, with the revision last seen of each: an
    // action names it, also of a record on a page not shown any more.
    _noteMarks(on, shown) {
        const marks = this._marks ??= new Map();
        const marked = new Set(on.map(String));
        for (const id of shown) if (!marked.has(String(id))) marks.delete(String(id));
        for (const id of on) marks.set(String(id), {revision: marks.get(String(id))?.revision, id});
        this._seeMarks();
    }

    _seeMarks() {
        if (!this._marks?.size) return;
        for (const record of this.records) {
            const mark = this._marks.get(String(record?.id));
            if (mark) mark.revision = record.revision;
        }
    }

    // The records an action over the selection is for: the marked ones of every
    // page, else the table's own (a page that drives the table itself).
    _bulkIds() {
        return this._marks?.size ? [...this._marks.values()].map((mark) => mark.id) : this.table?.getSelectedRecordIds?.() ?? [];
    }

    // The same query read again: a record that stood on the page and stands there
    // no more has gone or moved, and its mark goes with it. Where an action over
    // several records made the list shorter, or no number tells that it did not,
    // so do the marks of the pages not shown: nothing says which of their records
    // are there. `counted`: the number came with this very answer.
    _dropGoneMarks(again, counted, records) {
        const fell = this._actedOf !== undefined && !(counted && this.total >= this._actedOf);
        const none = counted && this.total === 0;
        this._actedOf = undefined;
        const unfound = new Set(this.treeMode === "tree" ? [] : this._unfound(records, counted ? this.total : null));
        if (!this._marks?.size) return;
        const here = new Set(this.records.map((record) => String(record?.id)));
        for (const id of [...this._marks.keys()]) {
            if (!here.has(id) && (fell || none || unfound.has(id) || again && this._pageIds?.has(id))) this._marks.delete(id);
        }
    }

    // The marked records no page of the list holds any more, whoever took them out.
    // Only the pages tell it: one missed where it stood last may have moved, so it
    // is gone when every page was read since and none brought it. `total` is the
    // number that came with this answer, null without one.
    _unfound(records, total) {
        const key = JSON.stringify([this._choiceKey(), this.query.sort ?? [], this.query.per_page]);
        if (this._walk?.key !== key) this._walk = {key, at: 0, pages: new Map(), seen: new Map()};
        const {pages, seen} = this._walk;
        const at = this._walk.at += 1;
        const page = Number(this.query.page) || 1;
        pages.set(page, {at, rows: records.length});
        for (const record of records) seen.set(String(record?.id), {page});
        const marked = [...this._marks?.keys() ?? []];
        for (const id of marked) {
            const last = seen.get(id);
            if (last?.page === page && !records.some((record) => String(record?.id) === id)) last.missed ??= at;
        }
        if (total === null) return [];
        let since = Infinity;
        let rows = 0;
        for (let next = 1; rows < total; next += 1) {
            const read = pages.get(next);
            if (!read?.rows) return [];
            rows += read.rows;
            since = Math.min(since, read.at);
        }
        return marked.filter((id) => (seen.has(id) ? seen.get(id).missed : 0) <= since);
    }

    // The table draws the rows given to it with the marks of their records. The
    // box of the page marks nothing drawn after it: those rows nobody has seen.
    _giveRows(table, give, all = false) {
        if (table?._drawMarked) table._drawMarked({ids: new Set(this._marks?.keys() ?? []), all}, give);
        else give();
        this._drawnIds = new Set(this.records.map((record) => String(record?.id)));
    }

    setHostPort(host) {
        if (!host || typeof host.raise !== "function" || !SUPPORTED_PORT_VERSIONS.includes(host.version)) {
            throw new TypeError(
                `sf-view requires a declared dataview host port: ${SUPPORTED_PORT_VERSIONS.join(", ")}`,
            );
        }
        // Another list is told by its name, not by the host object: a host may give
        // a new one for the same list. A list without a name is known by nothing
        // else, so there another object is another list: a mark lost can be set
        // again, a record of another list deleted cannot be brought back.
        // The same object after the list is given its first name is the same list.
        const name = this._listName();
        const another = name && this._namedList ? name !== this._namedList : this.hostPort !== host;
        if (this.hostPort && another) {
            this._leaveList();
            this._leaveColumns();
            this.epoch += 1;
        }
        this._namedList = name;
        this.hostPort = host;
        this._applyForAll();
        if (this.isConnected) this.refresh("host-connected");
        return this;
    }

    // An action under the filter carries the search since port 1.20.0. A host of an
    // earlier edition would act on the filters alone, on records the search hides.
    get searchHidesForAll() {
        return String(this.query?.search ?? "") !== "" && !portAtLeast(this.hostPort?.version, "1.20.0");
    }

    // «Для всех (N)»: the page row offers the filter-wide action when the host
    // can act on all (bulk-under-filter), on the view's own page row and on a
    // page's that does not say otherwise (stand 24 P2: the box never showed,
    // since nothing set show-action-for-all). A page that writes the
    // attribute decides; what the view wrote it takes back when the host
    // stops offering it.
    // Under a search only a host that reads the search is asked (searchHidesForAll).
    _applyForAll() {
        const pagination = this.pagination;
        if (!pagination?.setAttribute) return;
        const hidden = this.searchHidesForAll;
        if (hidden && pagination.actionForAll) pagination.setState?.({actionForAll: false});
        const mine = pagination.getAttribute("data-sf-view-for-all") !== null;
        if (!mine && pagination.getAttribute("show-action-for-all") !== null) return;
        if (!hidden && this.hostOffers("bulk-under-filter")) {
            if (!mine) {
                pagination.setAttribute("show-action-for-all", "true");
                pagination.setAttribute("data-sf-view-for-all", "");
            }
        } else if (mine) {
            pagination.removeAttribute?.("show-action-for-all");
            pagination.removeAttribute?.("data-sf-view-for-all");
        }
    }

    // `message` is for the live region only: it is announced, never laid out.
    _setState(state, message = "") {
        // A view asked for waits for a save of the columns (_raise): another
        // answer in between -- that save refused, a list read -- does not end
        // the loading. What it says is said all the same.
        if (this._columnScope?.opens && ["populated", "empty"].includes(state)) {
            state = "loading";
            message ||= pageText(DATA_VIEW_TEXT, "stateLoading", this);
        }
        this._dataState = state;
        if (state !== "loading") this._endFirstPaint();
        this.setAttribute("data-state", state);
        this.setAttribute("aria-busy", state === "loading" ? "true" : "false");
        if (this.table && state === "empty") this.table.emptyContext = this._emptyContext();
        // A load the person caused -- a search or a filter they set -- that
        // fails is an alert; any other failed load is said politely.
        if (this.table && state === "error") {
            this.table.emptyContext = {caused: ["search", "filter"].includes(this._queryReason), ...this._errorContext()};
        }
        this.table?.setDataState?.(state);
        // A failed or refused list has nothing to count: the page row goes with
        // it until a list comes back (docs trial 4: «Всего: 10» over an error).
        const pageRow = this.shadowRoot.querySelector('slot[name="pagination"]');
        if (pageRow && ["error", "no-access"].includes(state)) pageRow.hidden = true;
        const status = this.shadowRoot.querySelector('[part="status"]');
        status.hidden = !message;
        status.textContent = message;
        this.dispatchEvent(new CustomEvent("sf-view-state", {
            bubbles: true, composed: true, detail: {state, message, instance_id: this.instanceId},
        }));
    }

    // What a list that could not come says: the host's sentence, and for a
    // refused query what can help instead of a retry -- the same question
    // brings the same refusal (Larena, 2026-12-23). A real failure
    // (unavailable, a broken call) carries no hint and keeps «Повторить».
    _errorContext() {
        const message = this._queryMessage ? {message: this._queryMessage} : {};
        if (!this._queryDeclined) return message;
        const narrowed = String(this.query.search ?? "").trim() !== "" || hasValue(this.query.filters) || Boolean(this.query.saved_filter);
        return {...message, refused: true, hint: pageText(DATA_VIEW_TEXT, narrowed ? "stateRefusedChange" : "stateRefusedAsk", this)};
    }

    // Why the list is empty, from what the view already knows (owner,
    // 2026-10-14): the host refused the query -- no access; a search or a
    // filter is on -- nothing found, and what a reset would clear; otherwise
    // no data. The table draws it.
    _emptyContext() {
        if (this._queryRefused) return this._queryMessage ? {kind: "no-access", message: this._queryMessage} : {kind: "no-access"};
        const search = String(this.query.search ?? "").trim() !== "";
        const filters = hasValue(this.query.filters);
        if (search || filters) return {kind: "nothing-found", reset: search && filters ? "both" : search ? "search" : "filters"};
        return {kind: "no-data"};
    }

    // Whether the host offers a capability: announced, or -- for the two that
    // were baseline before port 1.10.0 -- implied by an earlier version.
    hostOffers(capability) {
        // The connected port, else the one the page declared (knownPort).
        const port = this.hostPort ?? this._declaredPort ?? null;
        if (!port) return false;
        if (port.capabilities?.includes?.(capability)) return true;
        return BASELINE_UNTIL_1_10.has(capability) && !portAtLeast(port.version, "1.10.0");
    }

    async _raise(intent, payload, {query = false, quiet = false} = {}) {
        // A column change still waiting for the save before it belongs to the
        // view being left: it goes first, while that view is the open one.
        // The list is loading meanwhile: the picker names the view asked for,
        // the rows and columns are still those of the view left. No limit: it
        // ends when the host answers or the connection breaks.
        while (intent === "view.open" && (this._columnScope.next || this._columnScope.reading)) {
            const left = this._columnScope;
            left.opens = (left.opens ?? 0) + 1;
            this._setState("loading", pageText(DATA_VIEW_TEXT, "stateLoading", this));
            await left.idle;
            left.opens -= 1;
            // The list itself changed meanwhile (_askPortAgain): the view asked for was the old one's.
            if (left.gone) return null;
        }
        const columnScope = this._columnScope;
        const columnWrites = columnScope.writes;
        if (!this.hostPort) {
            if (query) this._queryMessage = "";
            if (query) this._queryDeclined = false;
            this._setState("error", pageText(DATA_VIEW_TEXT, "statePortNotConnected", this));
            this.notify(pageText(DATA_VIEW_TEXT, "noticePortNotConnected", this));
            return {answer: "unavailable", reason: "port-not-connected"};
        }
        const capability = {
            "view.open": "saved-views", "view.save": "saved-views", "view.delete": "saved-views",
            "view.save_shared": "shared-saved-views",
            "settings.save_shared": "shared-column-settings", "bulk.apply_under_filter": "bulk-under-filter",
            "record.open": "row-actions", "record.mutate": "row-actions",
            "tree.expand": "tree", "node.targets": "tree-move", "node.move": "tree-move",
            "view.create_record": "create-record", "settings.save_personal": "personal-column-settings",
            "record.reorder": "row-reorder", "record.set": "inline-edit",
        }[intent];
        if (capability && !this.hostOffers(capability)) {
            const answer = {answer: "unavailable", reason: "capability-not-provided"};
            this._showAnswer(intent, answer);
            return answer;
        }
        // Asked of the list before, while the new one is on its way.
        if (this._rowsLeft && (OF_THE_LIST.has(intent) || (intent === "view.open" && this._viewOfList(payload.key)))) {
            const answer = {answer: "unavailable", reason: "list-loading"};
            this._showAnswer(intent, answer);
            return answer;
        }
        // The tree's intents are announced as the one event the port names
        // for them, so a page can watch them without standing in the way.
        if (TREE_INTENTS.has(intent)) {
            // sf-data-view-tree; the old sf-table-tree-intent follows once (aliases.json).
            this.sfEmit("tree", {intent, payload: copy(payload)});
        }
        if (intent === "view.open") this._dropChoice();
        const {epoch} = this;
        // The number an action finds; none known, no later one says that nothing went.
        const total = this.countKnown && this.totalExact ? this.total : Infinity;
        // «Показать ещё»: what is on screen answers the query still, so only a
        // refusal of access takes it.
        const more = query && this.continuing;
        const sequence = query ? payload.sequence : null;
        try {
            const answer = await this.hostPort.raise(intent, copy(payload), {signal: this._controller?.signal});
            // Before the checks under it: a write already done is told of even
            // when the person has left this list. The view's own messages are
            // cleared by the next answer; this one is not among them.
            warnOfAnswer(intent, answer, "sf-view");
            if (!this.isConnected || epoch !== this.epoch || (query && sequence !== this.sequence)) return null;
            if (!answer || !["applied", "conflict", "refused", "unavailable"].includes(answer.answer)) {
                throw new TypeError("Host answer is not a declared port answer");
            }
            if (query && answer.sequence != null && answer.sequence !== sequence) return null;
            if (query) this.pending = null;
            // A view the person pressed for; one the page opens is not (READS).
            if (intent === "view.open") {
                if (this._openPressed && answer.answer === "applied") this._byPerson = true;
                this._openPressed = false;
            }
            // Refused whole: an answer to the person's change all the same.
            if (query && this._byPerson && answer.answer === "refused" && !this.continuing) {
                this._byPerson = false;
                this._closeRefused();
            }
            // Opened or marked over the old rows while the new list was on its way.
            if (this._rowsLeft && answer.answer === "applied" && (query || (intent === "view.open" && Array.isArray(answer.data?.records)))) this._takeList();
            // Refused for access: «no access», without the toolbar. Refused for
            // the query: the query stays on screen to be corrected (isAccessRefusal).
            if (query) this._queryRefused = answer.answer === "refused" && isAccessRefusal(answer.reason);
            if (query) this._queryDeclined = answer.answer === "refused" && !this._queryRefused && !more;
            if (more && answer.answer !== "applied") this.query.page = this._pageBefore;
            // The host's own sentence for a list it cannot give or will not
            // give (Larena, 2026-10-21: «Список готовится…» while a large
            // storage's read model is built). It is shown as the state's own
            // words, as text: it is the host's, and never markup.
            if (query) this._queryMessage = ["refused", "unavailable"].includes(answer.answer) && (this._queryRefused || !more) ? hostMessage(answer) : "";
            // A write the host confirms first (port 1.8.0): it answered with what
            // it is about to do and a digest of it. The person reads it; if they
            // confirm, the same intent goes again with the digest, which the
            // host checks against the write it described.
            if (!query && answer.answer === "refused" && answer.reason === "confirm_required"
                && answer.data?.confirm?.digest && !payload?.confirm) {
                await this._ensureElements(["sf-button"]);
                if (epoch !== this.epoch) return null;
                const confirmed = await this._dialog({
                    title: pageText(DATA_VIEW_TEXT, "confirmTitle", this),
                    text: String(answer.data.confirm.summary ?? ""),
                    apply: pageText(DATA_VIEW_TEXT, "confirmApply", this),
                });
                if (!confirmed) return {answer: "refused", reason: "not-confirmed"};
                return this._raise(intent, {...payload, confirm: String(answer.data.confirm.digest)});
            }
            if (answer.answer === "applied") {
                if (["bulk.apply_selected", "bulk.apply_under_filter"].includes(intent)) this._actedOf = total;
                const given = this._ownColumns(intent, answer.data, columnScope, columnWrites);
                // Chosen over the old rows while the view was on its way.
                if (intent === "view.open") this._dropChoice();
                // Where a node may go is an answer to a question, not a view of
                // the list: it is read by the move dialog and changes no rows.
                if (ANSWER_ONLY.has(intent)) {
                    // nothing to project
                } else if (!query && this._isRecordPatch(answer.data)) this._applyRecordPatch(answer.data.records);
                else if (answer.data) {
                    this._queryApplied = query ? hostMessage(answer) : "";
                    try {
                        this.applyProjection(given);
                    } finally {
                        this._queryApplied = "";
                    }
                }
                if (query && !answer.data) throw new TypeError("Applied query has no data");
                if (intent === "view.open") this._byItself(() => this.refresh("view-switch"));
                // A write that changed no record cannot have changed the rows.
                // Column settings — order, width, visibility, pinning — used to
                // fall into this branch and re-query the whole page, so moving a
                // column reloaded the view and flashed a loader at the person.
                if (!query && !answer.data && !NO_REFRESH_AFTER.has(intent)) this.refresh("after-write");
                // What the write changed for the rest of the page goes out on
                // the page host's outputs (simai.interface-fragment, effects);
                // the page's routes take it to whoever listens.
                if (Array.isArray(answer.effects) && answer.effects.length) globalThis.SF?.Composition?.publishEffects?.(answer.effects, {origin: this});
            } else if (more && !this._queryRefused) {
                this._moreFailed(answer, "noticeFetchFailed");
            } else if (query && answer.answer === "refused" && !this._queryRefused) {
                // A query the host would not answer as asked -- a search
                // longer than it takes, a filter it does not allow. The rows of
                // the last answer do not answer this query, so they go; the
                // toolbar, the search the person typed and the filters stay,
                // and the state says what went wrong: the host's sentence as
                // text, or the view's own words. No notice over it: the state
                // and the live region already say it.
                this.records = [];
                this._marks = null;
                this.appended = null;
                this.total = 0;
                this.countKnown = false;
                this._renderProjection();
                // The brick's title as well as the live region: the table's own
                // «could not load» would say the wrong thing about a query.
                if (!this._queryMessage) this._queryMessage = pageText(DATA_VIEW_TEXT, "stateQueryFailed", this);
                this._setState("error", this._queryMessage);
                this._showAnswer(intent, answer, {stated: true});
                return answer;
            } else if (query && answer.answer === "refused") {
                // A refused list shows nothing it had: the rows of the last
                // allowed answer stayed under «no access» (docs trial 4).
                this.records = [];
                this._marks = null;
                this.appended = null;
                this.total = 0;
                this.countKnown = false;
                this._renderProjection();
            } else if (query && answer.answer === "unavailable") {
                // A host that says why the list is not there is believed, and
                // its sentence is the state: the error brick and the live
                // region say it, and no error notice says something else over
                // it. Without one, the general words and the notice as before.
                this._setState("error", this._queryMessage || pageText(DATA_VIEW_TEXT, "stateUnavailable", this));
                if (!this._queryMessage) this.notify(pageText(DATA_VIEW_TEXT, "noticeFetchFailed", this), {code: answer.reason || ""});
            }
            this._showAnswer(intent, answer, {quiet: quietAbout(quiet, answer)});
            return answer;
        } catch (error) {
            if (!this.isConnected || epoch !== this.epoch || (more && sequence !== this.sequence)) return null;
            const answer = {answer: "unavailable", reason: error?.message || "port-error"};
            if (more) {
                this.pending = null;
                this.query.page = this._pageBefore;
                this._moreFailed(answer, "noticeLoadFailed");
            } else if (query) {
                this._queryMessage = "";
                this._queryDeclined = false;
                this._setState("error", pageText(DATA_VIEW_TEXT, "stateLoadFailed", this));
                this.notify(pageText(DATA_VIEW_TEXT, "noticeLoadFailed", this), {code: answer.reason || ""});
            }
            this._showAnswer(intent, answer);
            return answer;
        }
    }

    // The next part did not come: the button is given back and asks for the
    // same part again. A refusal is said by _showAnswer, as any is. Ported from
    // the View set's sf-view 1.54.1.
    _moreFailed(answer, word) {
        this.pagination?.setState?.({showMoreBusy: false});
        if (answer.answer !== "unavailable") return;
        const text = hostMessage(answer) || pageText(DATA_VIEW_TEXT, word, this);
        this._setState(this.records.length ? "populated" : "empty", text);
        this.notify(text, {code: answer.reason || ""});
    }

    // quiet: nothing is said to the person; the page still gets sf-view-answer.
    _showAnswer(intent, answer, {stated = false, quiet = false} = {}) {
        if (quiet) stated = true;
        if (!stated && ["conflict", "refused"].includes(answer.answer)
            || (!quiet && answer.answer === "unavailable" && intent !== "query.change")) {
            const text = this._noticeText(answer);
            this._setState(this.records.length ? "populated" : "empty", text);
            this.notify(text, {kind: answer.answer === "conflict" ? "warning" : "error", code: answer.reason || ""});
        }
        this.dispatchEvent(new CustomEvent("sf-view-answer", {
            bubbles: true, composed: true, detail: {intent, ...copy(answer), instance_id: this.instanceId},
        }));
    }

    // The key the person's view of this list is kept under: the host names
    // it (preferences-key, e.g. the collection). The table takes the same.
    get preferencesKey() {
        const key = this.getAttribute("preferences-key") || "";
        return key ? viewPreferenceKey(key) : "";
    }

    // Before the first query: the person's sort and page size, so the rows
    // come in their order the first time rather than after a click.
    // A list page scrolls as a page (owner, 2026-10-15): the view's table is in
    // page mode unless the host chose its mode itself.
    _tableScrollMode(table) {
        if (typeof table?.hasAttribute !== "function" || typeof table.setAttribute !== "function") return;
        if (!table.hasAttribute("data-sf-host-vertical-scroll")) {
            table.setAttribute("data-sf-host-vertical-scroll", table.getAttribute("vertical-scroll") ?? "");
        }
        if (!table.getAttribute("data-sf-host-vertical-scroll")) table.setAttribute("vertical-scroll", "page");
    }

    _applyPreferences() {
        this._tableScrollMode(this.table);
        const key = this.preferencesKey;
        if (key === this._preferencesApplied) return;
        this._preferencesApplied = key;
        const table = this.table;
        if (table && key && !table.getAttribute("preferences-key")) table.setAttribute("preferences-key", this.getAttribute("preferences-key"));
        const kept = key ? preferences()?.read(key) : null;
        // What the person saved in this browser: it wins over anything the
        // page printed (a declared port's first query, a printed answer's
        // query), which the page wrote without knowing it (standard §4.9:
        // the page must not guess).
        this._keptState = {
            ...(Array.isArray(kept?.sort) && kept.sort.length ? {sort: copy(kept.sort)} : {}),
            ...(Number.isInteger(kept?.pageSize) && kept.pageSize > 0 ? {per_page: kept.pageSize} : {}),
        };
        if (!kept) return;
        if (Array.isArray(kept.sort) && !this.query.sort?.length) this.query.sort = copy(kept.sort);
        if (Number.isInteger(kept.pageSize) && kept.pageSize > 0) {
            this.query.per_page = kept.pageSize;
            this._pageSizeDeclared = true;
        }
    }

    _keepPreference(patch) {
        const key = this.preferencesKey;
        if (!key) return;
        preferences()?.write(key, {...(preferences()?.read(key) ?? {}), v: 1, ...patch});
    }

    refresh(reason = "refresh") {
        if (!this.isConnected) return Promise.resolve(null);
        this._applyPreferences();
        const sequence = ++this.sequence;
        this.pending = sequence;
        this._queryReason = reason;
        if (!this._ownAct && READS.person.includes(reason)) this._byPerson = true;
        // Show more continues the list; every other reason replaces it. The
        // answer carries no reason of its own, so it is remembered here.
        this.continuing = reason === "show-more";
        // The port's first answer over a first answer the page printed is a
        // revalidation: the rows stay as they are, usable, until it comes.
        const revalidating = this._revalidate === true && ["connected", "host-connected"].includes(reason);
        this._revalidate = false;
        this._revalidating = revalidating;
        // Continuing the list is answered inside the button that asked for it.
        // The table is not loading — the rows on screen stay exactly as they
        // are — so it neither dims them nor replaces them with a loader.
        if (this.continuing) {
            this.pagination?.setState?.({showMoreBusy: true});
        } else if (!revalidating) {
            this._setState("loading", pageText(DATA_VIEW_TEXT, "stateLoading", this));
        }
        return this._raise("query.change", {sequence, query: copy(this.query), reason}, {query: true});
    }

    // A box the person is typing in is left alone (the text is theirs), unless
    // focused is asked: the group changed under it.
    _syncSearchBoxes(value, {focused = false} = {}) {
        const text = String(value ?? "");
        const own = this.shadowRoot?.querySelector("input[data-search]");
        if (own && own.value !== text && (focused || this.shadowRoot.activeElement !== own)) own.value = text;
        const table = this.table;
        if (table?.updateSearchState && (table.state?.search?.value ?? "") !== text && (focused || !table.contains(document.activeElement))) {
            table.updateSearchState({value: text}, false);
        }
    }

    changeQuery(patch, reason = "query-change") {
        if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("Query patch must be an object");
        // The page the list goes back to if the next one does not come.
        if (reason === "show-more" && !(this.continuing && this.pending !== null)) this._pageBefore = this.query.page;
        this._seeMarks();
        const choice = this._choiceKey();
        this.query = {...this.query, ...copy(patch)};
        // A condition set again is the person's to try again.
        for (const key of Object.keys(patch.filters ?? {})) this._takenOff?.delete(key);
        if (choice !== this._choiceKey()) this._dropChoice();
        if (!["page-change", "page-size-change", "show-more"].includes(reason)) this.query.page = 1;
        return this.refresh(reason);
    }

    applyProjection(data) {
        if (!data || typeof data !== "object") throw new TypeError("Port data must be an object");
        // The port's answer to the query a printed first answer already
        // answered (stand 25, Larena's storage page: the printed list was drawn
        // and then drawn again, CLS 0.13 -> 0.32). The same answer -- the same
        // revision, or the same rows, count and columns -- changes nothing on
        // the page; a different one is taken in place: the rows keyed by id,
        // only the changed ones redrawn, in one render, no skeleton between.
        let inPlace = false;
        if (this._revalidating) {
            this._revalidating = false;
            const printed = this._printedAnswer;
            this._printedAnswer = null;
            if (printed && sameAnswer(printed, data)) {
                // The person's columns are read whatever the rows say.
                this._takeColumnSettings(data.column_settings);
                this._giveColumnLayer(this.table);
                // Only what the port itself brings is drawn: its capabilities
                // (row actions, settings), when they differ from the ones the
                // printed answer was drawn without.
                const refused = this._dropRefused(data.echo);
                if (refused || this._capabilitiesKey !== capabilitiesKey(this.knownPort)) this._renderProjection();
                this._tellRefused(refused, true);
                return;
            }
            inPlace = Boolean(printed);
        }
        if (Array.isArray(data.row_actions)) this.rowActionCatalog = copy(data.row_actions);
        // One node's children: they go under it, and nothing else about the
        // view changes -- not the query, not the count, not the columns.
        const tree = data.tree && typeof data.tree === "object" ? data.tree : null;
        if (tree?.mode === "tree" && tree.parent !== null && tree.parent !== undefined && Array.isArray(data.records)) {
            const parent = String(tree.parent);
            acceptLevel(this.tree, {
                parent, records: copy(data.records), hasNext: tree.has_next === true,
                cursor: tree.cursor ?? null, append: this._treeAppend.delete(parent),
            });
            this.records = knownRecords(this.tree);
            for (const id of [...this._marks?.keys() ?? []]) if (this._drawnIds?.has(id) && !this.tree.nodes.has(id)) this._marks.delete(id);
            this._renderProjection();
            return;
        }
        // An answer without records is no new shape of the list (a settings
        // write, a saved view): the mode stays what the last list said.
        if (tree) this.treeMode = tree.mode ?? null;
        else if (Array.isArray(data.records)) this.treeMode = null;
        if (this.treeMode === "tree" && Array.isArray(data.records)) {
            const reopen = [...this.tree.expanded];
            acceptLevel(this.tree, {
                records: copy(data.records), hasNext: tree.has_next === true,
                cursor: tree.cursor ?? null, append: this.continuing && this.records.length > 0,
            });
            this.records = knownRecords(this.tree);
            this.appended = null;
            // Branches a person had open stay open: their children are asked
            // for again, since a re-read may have changed them.
            for (const id of reopen) {
                if (this.tree.nodes.get(id)?.has_children === true && !hasLevel(this.tree, id)) this.expandNode(id);
            }
        } else if (Array.isArray(data.records)) {
            const next = copy(data.records);
            // A continuation keeps what is already shown and adds to it, and
            // keeps it by identity: a record the port repeats is not duplicated.
            if (this.continuing && this.records.length) {
                const known = new Set(this.records.map((record) => record.id));
                this.appended = next.filter((record) => !known.has(record.id));
                this.records = [...this.records, ...this.appended];
            } else {
                this.appended = null;
                this.records = next;
                // A new result set: the table draws it as new rows where a
                // kept one would move (sf-view-table setRows "result"). A
                // revalidation of the printed answer is the same result.
                this._newResult = !inPlace;
            }
        }
        // The same columns are not given again: the table would take them as
        // new and measure its widths again.
        if (Array.isArray(data.columns) && !(inPlace && canonical(data.columns) === this._columnsKey)) {
            this.columns = data.columns.map(projectColumn);
            this._columnsKey = canonical(data.columns);
        }
        if (Number.isSafeInteger(data.total) && data.total >= 0) {
            this.total = data.total;
            this.countKnown = true;
        } else if (typeof data.has_next === "boolean") {
            this.hasNext = data.has_next;
            // A number already answered for this very query stays on screen.
            // Paging and Show more do not take it away — only a query that
            // changes what is being counted does.
            this.countKnown = this.countedQuery !== null && this.countedQuery === this._countKey();
        }
        if (Number.isSafeInteger(data.total)) this.totalExact = data.total_exact !== false;
        this._answered = true;
        if (Array.isArray(data.saved_views)) this.savedViews = copy(data.saved_views);
        this._takeColumnSettings(data.column_settings);
        // A list given another port (_askPortAgain) whose host names no
        // columns: they are the browser's again.
        if (this._columnLayer === null) this.table?._releaseHostColumns?.();
        let refused = "";
        if (data.echo) {
            const echo = data.echo;
            const asked = this.query.filters;
            this.query = {
                ...this.query, filters: copy(echo.filters_chosen ?? echo.filters ?? {}),
                search: echo.search ?? "", sort: copy(echo.sort ?? []),
                page: echo.page ?? 1, per_page: echo.per_page ?? 25,
            };
            refused = this._dropRefused(echo, asked);
            // One the host applies now, another view's say, is the table's again.
            for (const key of [...this._takenOff ?? []]) if (conditionActive(this.query.filters[key])) this._takenOff.delete(key);
        }
        if (Number.isSafeInteger(data.total)) this._totalOf = this._countKey();
        // The list on screen is this query's from here on. What was chosen of
        // another one before it came, or under a filter the host took off, goes.
        if (Array.isArray(data.records)) {
            const listOf = this._choiceKey();
            if (this._listOf !== undefined && this._listOf !== listOf) this._dropChoice();
            this._listOf = listOf;
            this._dropGoneMarks(this._drawnQuery === canonical(this.query), Number.isSafeInteger(data.total) && this.totalExact, data.records);
            // The rows of this page alone: a list grown by «Показать ещё» is read again by its last page.
            this._pageIds = new Set(data.records.map((record) => String(record?.id)));
        }
        // The search box says what the list is searched for, whoever set it: a
        // changeQuery({search}) from page code filtered the rows and left the
        // box empty (docs trial 5). Written silently -- it is not a new search.
        this._syncSearchBoxes(this.query.search ?? "");
        this._renderProjection();
        this._restoreOpenedView();
        // The empty result is shown by the table, in its own body. The view only
        // announces it, so a search that finds nothing moves nothing.
        const stood = this.shadowRoot.querySelector('[part="status"]')?.textContent === this._refusedSaid;
        this._setState(this.records.length ? "populated" : "empty", this.records.length ? "" : pageText(DATA_VIEW_TEXT, "emptyText", this));
        this.notify("");
        this._tellRefused(refused, stood);
    }

    // The conditions a host says it did not apply (echo.filters_rejected): the list
    // is shown without them, so they leave the query and the table's filter, and
    // nothing asks for them again nor acts under them. The rule and the words are
    // those of the View set's sf-view 1.57.22. Returns the sentence that names
    // them: the host's own where the answer has one.
    _dropRefused(echo, asked = this.query.filters) {
        const chosen = {...(asked ?? {}), ...(this.query.filters ?? {})};
        const keys = [...new Set((Array.isArray(echo?.filters_rejected) ? echo.filters_rejected : []).map(String))]
            .filter((key) => conditionActive(chosen[key]));
        if (!keys.length) return "";
        // Over a read of the list's own, what was left out before stays named.
        const left = this._refusedLeft = {...(this._refusedSaid && !this._byPerson ? this._refusedLeft : {}),
            ...Object.fromEntries(keys.map((key) => [key, chosen[key]]))};
        const own = this._queryApplied;
        // Said again when the renderers or the language come (_sayRefusedAgain).
        this._refusedWords = () => {
            const named = Object.keys(left).map((key) => {
                const label = this.table?.getFilterField?.(key)?.label
                    ?? (this.columns ?? []).find((one) => one?.key === key)?.label ?? key;
                const words = this._conditionWords(key, left[key]);
                return `«${words ? `${label}: ${words}` : label}»`;
            });
            return own
                || pageText(DATA_VIEW_TEXT, named.length > 1 ? "noticeFiltersLeftOut" : "noticeFilterLeftOut", this).replace("{filters}", () => named.join(", "));
        };
        const filters = {...this.query.filters};
        for (const key of keys) delete filters[key];
        this.query = {...this.query, filters};
        // Taken off the table where it is drawn (_renderProjection): a saved view
        // brings its conditions there with every drawing.
        this._takenOff ??= new Set();
        for (const key of keys) this._takenOff.add(key);
        // The Framework's words of a condition come with its field renderers.
        const {SF} = globalThis;
        if (!own && !SF?.fieldRenderers?.filterWindow && !this._renderersAsked && typeof SF?.whenFieldRenderers === "function") {
            this._renderersAsked = true;
            Promise.resolve(SF.whenFieldRenderers()).then(() => this._sayRefusedAgain()).catch(() => { this._renderersAsked = false; });
        }
        return this._refusedWords();
    }

    // A condition in words: the Framework's where its filter window is on the page,
    // else the values as their options are called. One nobody has words for is not
    // said by its name in the query.
    _conditionWords(key, entry) {
        const field = this.table?.getFilterField?.(key) ?? {key};
        try {
            const words = globalThis.SF?.fieldRenderers?.filterWindow?.summary?.(field, entry, this)?.words;
            if (words) return String(words);
        } catch {
            // the values follow
        }
        const plain = entry && typeof entry === "object" && !Array.isArray(entry);
        if (plain && ![undefined, "in", "any", "eq", "contains"].includes(entry.operator)) return "";
        const values = [plain ? entry.values ?? entry.value : entry].flat();
        if (!values.length || values.some((one) => !["string", "number"].includes(typeof one))) return "";
        const options = this.table?.getFilterOptions?.(field) ?? [];
        return values.map((one) => options.find((option) => String(option?.value) === String(one))?.label ?? one).join(", ");
    }

    // Said until the person changes what is asked or closes it: the condition is
    // out of the query, so no later read would name it again (desk, 2026-12-30).
    // stood: the status says it still. It is announced once.
    _tellRefused(text, stood = false) {
        const stands = this._refusedSaid && !this._byPerson && (!text || text === this._refusedSaid);
        this._byPerson = false;
        if (stands) {
            if (stood) this._setState(this._dataState, this._refusedSaid);
            return;
        }
        this._closeRefused();
        this._refusedSaid = text;
        if (!text) return;
        this._setState(this._dataState, text);
        this.notify(text, {kind: "warning", stays: true});
    }

    // Whether there was one to close: the person may have closed it.
    _closeRefused() {
        this._refusedSaid = "";
        const notice = this._refusedNotice;
        this._refusedNotice = null;
        return Boolean(notice) && notice.close?.() !== false;
    }

    // The same sentence once its words are here: a list opened by a reload is
    // answered before the renderers and the page's language have come.
    _sayRefusedAgain() {
        const was = this._refusedSaid;
        if (!was || !this.isConnected) return;
        const text = this._refusedWords();
        if (text === was) return;
        const status = this.shadowRoot?.querySelector('[part="status"]');
        if (status?.textContent === was) status.textContent = text;
        if (this._closeRefused()) this.notify(text, {kind: "warning", stays: true});
        this._refusedSaid = text;
    }

    // What the list does with no press of the person's (READS).
    _byItself(act) {
        const held = this._ownAct;
        this._ownAct = true;
        try {
            return act();
        } finally {
            this._ownAct = held;
        }
    }

    // What a count belongs to. Search, filters and page size change what the
    // number would be; a page does not.
    _countKey() {
        return JSON.stringify([this.query.search ?? "", this.query.filters ?? {}, this.query.per_page ?? 25]);
    }

    // What the band shows and what it does. The words and the action list stay
    // the host's, set on the pagination as they always were; the band only reads
    // them, so a host configures one element and sees the band in the card.
    _renderBulkBand() {
        const pagination = this.pagination;
        const table = this.table;
        const selected = this._bulkIds();
        const actions = pagination?.actions ?? [];
        if (!pagination || !selected.length || !actions.length) {
            if (this._bulkBand?.isConnected) this._bulkBand.remove();
            this._bulkBand = null;
            return this;
        }
        const band = this.bulkBand;
        band.setAttribute("aria-label", pagination.actionsRegionLabel ?? "");
        const action = pagination.action ?? "";
        const total = pagination.countKnown === false ? null : pagination.total;
        const forAllLabel = total == null
            ? pagination.actionForAllLabel
            : `${pagination.actionForAllLabel} (${this._shownTotal(total)})`;
        const chosen = (node, name, value) => {
            if (value == null || value === false) node.removeAttribute(name);
            else node.setAttribute(name, value === true ? "" : String(value));
        };
        const parts = {};
        if (!band.childElementCount) {
            band.innerHTML = `
                <span class="sf-pagination-actions-count" data-sf-bulk="count"></span>
                <span class="sf-pagination-actions-separator" aria-hidden="true"></span>
                <sf-dropdown data-sf-bulk="actions" appearance="bordered" search="false" mode="select"></sf-dropdown>
                <sf-button data-sf-bulk="apply" appearance="default" scheme="primary"></sf-button>
                <span class="sf-pagination-actions-separator" aria-hidden="true" data-sf-bulk="for-all-separator"></span>
                <sf-checkbox id="${this.instanceId}--bulk-for-all" data-sf-bulk="for-all"></sf-checkbox>
                <sf-button-icon data-sf-bulk="clear" class="sf-pagination-actions-clear" appearance="ghost" scheme="on-surface" icon="close"></sf-button-icon>`;
            band.querySelector('[data-sf-bulk="apply"]')
                .addEventListener("click", () => this.applyBulkAction());
            band.querySelector('[data-sf-bulk="actions"]')
                .addEventListener("change", (event) => pagination.setAction?.(event.detail?.value ?? ""));
            band.querySelector('[data-sf-bulk="for-all"]')
                .addEventListener("change", (event) => pagination.setActionForAll?.(Boolean(event.target?.checked)));
            band.querySelector('[data-sf-bulk="clear"]')
                .addEventListener("click", () => this.clearSelection());
        }
        for (const node of band.querySelectorAll("[data-sf-bulk]")) {
            parts[node.dataset.sfBulk] = node;
            if (node.localName.startsWith("sf-")) chosen(node, "size", this.controlSize);
        }
        parts.count.textContent = `${pagination.selectedLabel} ${selected.length}`;
        chosen(parts.actions, "value", action);
        chosen(parts.actions, "placeholder", pagination.actionChooseLabel);
        chosen(parts.actions, "aria-label", pagination.actionsLabel);
        parts.actions.options = [
            {type: "text", size: this.controlSize ?? undefined, label: pagination.actionChooseLabel, value: "", selected: !action},
            ...actions.map((item) => ({
                type: "text", size: this.controlSize ?? undefined, label: item.text, value: item.value,
                selected: item.value === action, disabled: Boolean(item.disabled),
            })),
        ];
        chosen(parts.apply, "text", pagination.actionApplyText);
        chosen(parts.apply, "disabled", !action);
        chosen(parts["for-all"], "label", forAllLabel);
        chosen(parts["for-all"], "checked", Boolean(pagination.actionForAll));
        const offered = pagination.showActionForAll && !this.searchHidesForAll;
        parts["for-all"].hidden = !offered;
        // Its separator goes with it, or the band ends on a rule before the
        // close button.
        parts["for-all-separator"].hidden = !offered;
        chosen(parts.clear, "title", pagination.clearSelectionLabel);
        chosen(parts.clear, "aria-label", pagination.clearSelectionLabel);

        return this;
    }

    // Apply is the band's only write, and it goes the same way it went from the
    // page row: under the filter when For-all is ticked, over the marked rows
    // otherwise.
    applyBulkAction() {
        const pagination = this.pagination;
        const action = pagination?.action;
        if (!action) return undefined;
        if (pagination.actionForAll) return this._applyToAll(action, this.total);
        return this._action(
            {action_id: action, record_ids: this._bulkIds()},
            {selectedBulk: true},
        );
    }

    // The number of all that the query on screen finds, where it is known.
    _exactTotal() {
        const asked = this._countKey();
        return this.countKnown && this.totalExact && (this._totalOf ?? asked) === asked ? this.total : null;
    }

    // All were chosen in one list and another one is asked for: nothing is sent.
    // Nor where the list has another number than the one all were chosen by: the
    // band says the new one, and the next press is for that.
    _applyToAll(action, total) {
        const all = this._allOf;
        const now = this._exactTotal();
        let answer = null;
        if (all && all.key !== this._choiceKey()) {
            this._dropChoice();
            answer = {answer: "unavailable", reason: "list-loading"};
        } else if (all && now !== null && now !== all.total && !this.searchHidesForAll) {
            all.total = now;
            this._renderBulkBand();
            answer = {answer: "conflict", reason: "total-counted", current_total: now};
        }
        if (!answer) return this.applyUnderFilter(action, total);
        this._showAnswer("bulk.apply_under_filter", answer);
        return Promise.resolve(answer);
    }

    clearSelection() {
        this.table?.clearSelection?.();
        // Those of the pages not shown as well.
        this._marks = null;
        this.pagination?.setState?.({selectedCount: 0});
        return this._renderBulkBand();
    }

    // One record, changed in place. A write that touches a row does not need
    // the page re-queried and the body rebuilt: the host answers with the
    // record it changed, or the page calls this itself, and only that row is
    // written. A full projection is still a full projection.
    updateRecord(id, patch = {}) {
        const key = String(id);
        if (this.treeMode === "tree") {
            const known = this.tree.nodes.get(key);
            if (!known || !patch || typeof patch !== "object") return false;
            this.tree.nodes.set(key, {...known, ...copy(patch), id: known.id});
            this.records = knownRecords(this.tree);
            this._giveRows(this.table, () => this.table?.setRows?.(visibleRows(this.tree)));
            this._renderBulkBand();
            return true;
        }
        const index = this.records.findIndex((record) => String(record?.id) === key);
        if (index < 0 || !patch || typeof patch !== "object") return false;
        const next = {...this.records[index], ...copy(patch), id: this.records[index].id};
        this.records = [...this.records.slice(0, index), next, ...this.records.slice(index + 1)];
        this.table?.updateRowByKey?.("id", this.records[index].id, {...next}, "record-update");
        this._renderBulkBand();
        return true;
    }

    // ─── the tree (port 1.8.0) ───────────────────────────────────────────────
    // Opening a node shows the children the view already has, or asks the host
    // for them; closing it is the view's own business. A node is opened only
    // when the host said it has children.
    expandNode(id) {
        const key = String(id);
        const node = this.tree.nodes.get(key);
        if (!node || node.has_children !== true) return null;
        if (hasLevel(this.tree, key)) {
            expandKnown(this.tree, key);
            this._renderTreeRows();
            return null;
        }
        markLoading(this.tree, key);
        this._renderTreeRows();
        return this._raise("tree.expand", {id: node.id, cursor: null, sequence: ++this.treeSequence});
    }

    collapseNode(id) {
        collapse(this.tree, id);
        this._renderTreeRows();
    }

    // The next page of one level: of the roots through the query, as a list
    // pages, and of a node's children through tree.expand with its cursor.
    loadMoreNodes(parent, cursor) {
        if (parent === null || parent === undefined || parent === "") {
            return this.changeQuery({page: this.query.page + 1}, "show-more");
        }
        const key = String(parent);
        this._treeAppend.add(key);
        const node = this.tree.nodes.get(key);
        return this._raise("tree.expand", {id: node?.id ?? parent, cursor: cursor ?? null, sequence: ++this.treeSequence}).then((answer) => {
            if (answer?.answer !== "applied") this._treeAppend.delete(key);
            return answer;
        });
    }

    // Where a node may go is the host's: it is asked first, and only the places
    // it names are offered -- the top level when it allows that, and the first
    // or last place among the new siblings when it allows reordering.
    async openMoveDialog(record) {
        const answer = await this._raise("node.targets", {id: record.id});
        if (answer?.answer !== "applied") return answer;
        const targets = answer.data?.move_targets ?? {};
        const parents = Array.isArray(targets.parents) ? targets.parents : [];
        const options = [
            ...(targets.root ? [{id: null, label: pageText(DATA_VIEW_TEXT, "moveRoot", this), path: []}] : []),
            ...parents.filter((parent) => String(parent.id) !== String(record.id)),
        ];
        if (!options.length) {
            this.notify(pageText(DATA_VIEW_TEXT, "moveNoTargets", this), {kind: "warning"});
            return {answer: "refused", reason: "no-targets"};
        }
        const label = String(record.title ?? record.label ?? record.name ?? record.id);
        // The choices are sf-radio, which nothing else on the page may have
        // asked for: a Loader that scans the light DOM never meets the
        // dialog's (Larena: an empty choice list, 2026-10-12). _dialog asks
        // for it with the window, and waits briefly.
        const chosen = await this._dialog({
            title: pageText(DATA_VIEW_TEXT, "moveTitle", this).replace("{label}", label),
            apply: pageText(DATA_VIEW_TEXT, "moveApply", this),
            options,
            reorder: targets.reorder === true,
        });
        if (!chosen) return null;
        return this._raise("node.move", {
            id: record.id, parent: chosen.parent, index: chosen.index,
            ...(record.revision !== undefined ? {revision: record.revision} : {}),
        });
    }

    // The elements the view composes, asked for by tag: the Loader defines each
    // from its own bundle (the rule's relations usually have already), and the
    // view projects again once they are, so an answer that came before them is
    // not lost on an element that could not take it yet.
    _askForParts(tags) {
        const registry = globalThis.customElements;
        if (typeof registry?.get !== "function" || typeof registry.whenDefined !== "function") return;
        const missing = tags.filter((tag) => !registry.get(tag));
        if (!missing.length) return;
        const key = missing.join(",");
        this._partsAsked ??= new Set();
        if (this._partsAsked.has(key)) return;
        this._partsAsked.add(key);
        globalThis.SF?.Loader?.ensure?.(missing, {timeout: Infinity}).then(() => {
            this._partsAsked.delete(key);
            if (this.isConnected && missing.some((tag) => tag !== "sf-toast")) this._renderProjection();
        });
    }

    async _ensureElements(tags) {
        return globalThis.SF?.Loader?.ensure?.(tags);
    }

    // One small window for both the move and the confirmation: the
    // Framework's sf-modal, a modal layer of the one document stack (core
    // layer-stack.js) with the shared scrim, Escape, a press on the scrim and
    // the focus kept inside and given back. It was a native <dialog> shown with
    // showModal(), outside the stack and over the browser's own backdrop, so a
    // drawer or a modal opened from it, or under it, did not know it was there
    // (reuse audit 2026-11-02, findings 1 and 2). The window stands in this
    // element (slot dialog) and draws in its portal at the end of the body, in
    // this element's language and theme. Resolves with what was chosen, true
    // for a plain confirmation, or null.
    async _dialog({title, text = "", apply, options = null, reorder = false}) {
        const epoch = this.epoch;
        await this._ensureElements(["sf-modal", "sf-button", ...(options ? ["sf-radio"] : [])]);
        if (!globalThis.customElements?.get("sf-modal")) {
            this.notify(pageText(DATA_VIEW_TEXT, "noticeUnavailable", this));
            return null;
        }
        if (epoch !== this.epoch) return null;
        const modal = document.createElement("sf-modal");
        modal.slot = "dialog";
        modal.className = "sf-data-view-dialog";
        modal.setAttribute("heading", title);
        modal.setAttribute("aria-label", title);
        modal.setAttribute("width", "min(var(--sf-g4), calc(100vw - 2 * var(--sf-space-3)))");
        // The places can be many; the list scrolls and the title and the
        // buttons stay where they are.
        const content = document.createElement("div");
        content.slot = "content";
        content.className = "flex flex-col gap-3";
        if (text) {
            const body = document.createElement("p");
            body.className = "sf-text-1 m-0";
            body.textContent = text;
            content.append(body);
        }
        const name = `${this.instanceId}-move`;
        let places = null;
        if (options) {
            // No place is chosen for the person, not even the only one: a
            // chance press would move the record (Larena, 2026-12-26).
            const list = places = document.createElement("div");
            list.setAttribute("role", "radiogroup");
            list.setAttribute("aria-label", title);
            list.className = "flex flex-col gap-1";
            list.style.cssText = "overflow-y: auto; min-block-size: 0; flex: 1 1 auto;";
            options.forEach((option) => {
                const radio = document.createElement("sf-radio");
                radio.setAttribute("name", name);
                radio.setAttribute("value", option.id === null ? "" : String(option.id));
                radio.setAttribute("label", String(option.label));
                if (Array.isArray(option.path) && option.path.length) radio.setAttribute("description", option.path.join(" / "));
                list.append(radio);
            });
            content.append(list);
            if (reorder) {
                const placeList = document.createElement("div");
                placeList.setAttribute("role", "radiogroup");
                placeList.setAttribute("aria-label", pageText(DATA_VIEW_TEXT, "movePlace", this));
                placeList.className = "flex gap-2";
                for (const [value, key] of [["last", "moveLast"], ["first", "moveFirst"]]) {
                    const radio = document.createElement("sf-radio");
                    radio.setAttribute("name", `${name}-place`);
                    radio.setAttribute("value", value);
                    radio.setAttribute("label", pageText(DATA_VIEW_TEXT, key, this));
                    if (value === "last") radio.setAttribute("checked", "");
                    placeList.append(radio);
                }
                content.append(placeList);
            }
        }
        const footer = document.createElement("div");
        footer.slot = "footer";
        footer.className = "flex justify-end gap-2";
        const cancel = document.createElement("sf-button");
        cancel.setAttribute("appearance", "outline");
        cancel.setAttribute("text", pageText(DATA_VIEW_TEXT, "cancel", this));
        const confirm = document.createElement("sf-button");
        confirm.setAttribute("text", apply);
        confirm.dataset.apply = "";
        footer.append(cancel, confirm);
        modal.append(content, footer);
        this.append(modal);
        // The nodes are the page's own, drawn in the window's portal: they are
        // read where they are.
        const checked = (radioName) => [...content.querySelectorAll(`sf-radio[name="${radioName}"]`)]
            .find((radio) => radio.checked === true || radio.hasAttribute("checked") && radio.checked !== false);
        // The place the person chose, or null: by its row in the list, as two
        // places may carry one value.
        const chosenPlace = () => options[[...places.querySelectorAll(`sf-radio[name="${name}"]`)].indexOf(checked(name))] ?? null;
        // The main button is off until a place is chosen; Enter in the window
        // presses this same button, so it is off with it.
        if (options) {
            const follow = () => confirm.toggleAttribute("disabled", chosenPlace() === null);
            follow();
            places.addEventListener("change", follow);
        }
        let chosen = null;
        cancel.addEventListener("click", () => modal.close({reason: "cancelled"}));
        confirm.addEventListener("click", () => {
            if (!options) {
                chosen = true;
            } else {
                const option = chosenPlace();
                if (!option) return;
                const place = reorder ? checked(`${name}-place`)?.getAttribute("value") : "last";
                chosen = {parent: option.id, index: place === "first" ? 0 : null};
            }
            modal.confirm();
        });
        // Asked with a signal, open() answers when the window closes (§19.4):
        // accepted through confirm(), else closed by Escape, the scrim, the
        // close button or «Отмена».
        const scope = new AbortController();
        const leave = () => modal.close({reason: "cancelled"});
        (this._listWindows ??= new Set()).add(leave);
        const answer = await modal.open({}, {signal: scope.signal});
        this._listWindows.delete(leave);
        modal.remove();
        return epoch === this.epoch && answer?.outcome === "applied" && answer.value?.accepted === true ? chosen : null;
    }

    _renderTreeRows() {
        this.records = knownRecords(this.tree);
        this._giveRows(this.table, () => this.table?.setRows?.(visibleRows(this.tree)));
    }

    // An answer that carries records and nothing else is a patch of those
    // records, not a new page: it has no echo of the query, no total and no
    // columns, so there is nothing to lay out again.
    _isRecordPatch(data) {
        return Boolean(data)
            && Array.isArray(data.records)
            && !data.echo && data.total == null && !data.columns
            && !data.saved_views && !data.column_settings && !data.tree;
    }

    // A checkable cell (record.set, capability inline-edit): the host answers
    // with the record as it now is, asks to confirm first (a change that
    // rewrites records), or refuses; the row is then drawn from what it said.
    async setCell({id, key, value, revision} = {}) {
        if (id == null || !key) return null;
        const byKey = (entry) => String(entry.id ?? entry.value) === String(id);
        const record = this.records.find(byKey);
        const answer = await this._raise("record.set", {
            record_id: id, key, value,
            revision: revision ?? record?._revision ?? record?.revision ?? null,
        });
        this.table?.clearCellPending?.(String(id), key);
        // Anything but applied leaves the record as it was, and the box shows
        // the value the host still holds.
        if (answer?.answer !== "applied") {
            const held = this.records.find(byKey);
            this.table?.resetCellControl?.(String(id), key, held?.[key]);
        }
        return answer;
    }

    // Rows dragged into another order (record.reorder, capability
    // row-reorder). Shown in the new order at once; a refusal or a conflict
    // puts the old order back.
    async reorderRows({ids = [], before = null, order = null} = {}) {
        if (!ids.length) return null;
        const previous = this.records;
        if (Array.isArray(order)) {
            const byId = new Map(this.records.map((record) => [String(record.id), record]));
            const placed = order.map((key) => byId.get(String(key))).filter(Boolean);
            if (placed.length === this.records.length) {
                this.records = placed;
                this._renderProjection();
            }
        }
        const first = previous.find((record) => ids.map(String).includes(String(record.id)));
        const epoch = this.epoch;
        const answer = await this._raise("record.reorder", {
            record_ids: [...ids], before, revision: first?._revision ?? first?.revision ?? null,
        });
        if (answer?.answer !== "applied" && epoch === this.epoch) {
            this.records = previous;
            this._renderProjection();
        }
        return answer;
    }

    _applyRecordPatch(records = []) {
        let applied = 0;
        for (const record of records) {
            if (record && record.id != null && this.updateRecord(record.id, record)) applied += 1;
        }
        // A record the page does not hold cannot be patched into it; that is a
        // new row, and only a query knows where it belongs.
        if (applied !== records.length) this.refresh("record-unknown");
        else this.notify("");
        return applied;
    }

    // The catalogue of row actions the table names in its own constructor --
    // the eye for «view», the pencil for «edit». It is captured once and kept,
    // because the projection writes its own narrowed list onto the very same
    // property: reading that list back would make the narrowed list the
    // catalogue, which is what the single read guarded against.
    //
    // The capture used to be one `??=` read of the table's own property with an
    // empty list behind it, which is where the defect was.
    // A list the view draws itself stands in the shadow template, so it is in
    // the tree before sf-view-table is defined, and an element that has not upgraded
    // carries no ACTIONS_SETTINGS_ROW at all: `[]` was cached, and `??=` never
    // looked again, because `[]` is not nullish. From then on every id was
    // unknown -- the warning below fired and «view» came out as a generic word
    // instead of the eye, on every list (Larena storage QA, 2026-10-22). So the
    // capture looks again while it holds nothing, and the list this view wrote
    // is remembered so it is never taken for the table's own.
    _captureRowActions(table) {
        if (this._knownRowActions?.length) return this._knownRowActions;
        const own = table?.ACTIONS_SETTINGS_ROW;
        const named = Array.isArray(own) && own.length > 0 && own !== this._projectedRowActions;
        this._knownRowActions = named ? own : [];
        if (!named) this._awaitRowActions();
        return this._knownRowActions;
    }

    // Waited for once, and the projection drawn again when the definition
    // lands: on a page whose list has settled nothing else would make the view
    // draw, and the catalogue can only be read from an upgraded element. The
    // Loader is told which tag is wanted, as it is for the move dialog's own
    // elements.
    _awaitRowActions() {
        if (this._awaitingRowActions) return;
        this._awaitingRowActions = true;
        globalThis.SF?.Loader?.ensure?.(["sf-view-table"]);
        // Read off globalThis and asked for softly: a stand that renders this
        // view over a document of its own need not keep a registry, and a view
        // that cannot wait simply keeps the fallback words.
        const defined = globalThis.customElements?.whenDefined?.("sf-view-table");
        defined?.then?.(() => {
            if (this.isConnected) this._renderProjection();
        });
    }

    _renderProjection() {
        this._capabilitiesKey = capabilitiesKey(this.knownPort);
        this._readPrintedPageSize();
        this._applyForAll();
        if (this._current !== undefined && this.table && this.table.current !== this._current) this.table.current = this._current;
        // The saved-view controls appear when the host keeps saved views and
        // not before: this is the only place that runs both when a host is set
        // and when data arrives, which is when the answer can have changed.
        const savedViews = this.shadowRoot?.querySelector?.("[data-saved-views]");
        if (savedViews) {
            savedViews.hidden = !this.knownCapability("saved-views");
        }
        this.pagination?.setState?.({showMoreBusy: false});
        // The page row no longer carries the band: the card does, so the strip
        // can hold the bottom of the window without the row coming along. The
        // attribute is written rather than put through setState, which clears a
        // false value by removing the attribute — and a removed `bottom` means
        // the default, which is to draw the band.
        this.pagination?.setAttribute?.("bottom", "false");
        if (this.controlSize) this.pagination?.setAttribute?.("size", this.controlSize);
        else this.pagination?.removeAttribute?.("size");
        this._forwardLabels();
        const table = this.table;
        if (table) {
            // The two chrome columns. Written as attributes rather than left to the
            // table's own defaults, which are both on: an embedded list rendered a
            // checkbox column with «select all rows» and a gear column, and both
            // read as leftovers from a page table -- there is no bulk band and no
            // toolbar in an embedded list for either of them to lead to.
            // A refused list offers nothing to do with it: no selection, no
            // «Создать», no search or filter over rows the person may not see
            // (docs trial 5: they stayed active under «no access»). The
            // author's own toolbar setting comes back with the access.
            const refused = this._queryRefused === true;
            if (!table.hasAttribute?.("data-sf-host-toolbar")) table.setAttribute("data-sf-host-toolbar", table.getAttribute?.("toolbar") ?? "");
            const authorToolbar = table.getAttribute?.("data-sf-host-toolbar");
            if (refused) table.setAttribute("toolbar", "false");
            else if (authorToolbar) table.setAttribute("toolbar", authorToolbar);
            else table.removeAttribute?.("toolbar");
            // The row boxes and the gear column are the view's chrome, unless the
            // host wrote them off on its table: what the table carried before the
            // view first touched it is the host's word, as for row-actions below.
            // A table written selectable="false" came back selectable="true" and
            // drew a box in every row of a list that has no bulk actions (Larena,
            // the sites list, 2026-11-05).
            table.setAttribute("selectable", this.renders("select") && !refused && !hostWroteOff(table, "selectable") ? "true" : "false");
            // A page's list becomes the compact list on a narrow container; an
            // embedded one (no toolbar) stays a table, and a layout the host
            // wrote on its table is the host's.
            if (!table.hasAttribute?.("data-sf-host-layout")) {
                table.setAttribute("data-sf-host-layout", table.getAttribute?.("layout") ?? "");
            }
            // The view's own layout is passed on (owner decision C31): a page's
            // list is auto unless the view says list or table; an embedded one
            // stays a table unless the view says otherwise.
            if (!table.getAttribute?.("data-sf-host-layout")) {
                const own = this.getAttribute("layout");
                table.setAttribute("layout", ["auto", "table", "list"].includes(own) ? own : (this.renders("toolbar") ? "auto" : "table"));
            }
            // The list of resources (C31): the switch (where there is a
            // toolbar to hold it), the threshold, the quick actions and what a
            // press on a row opens go to the table as the view has them.
            this._forwardListSettings(table, refused);
            if (this.controlSize) table.setAttribute("size", this.controlSize);
            else table.removeAttribute?.("size");
            this._tableScrollMode(table);
            table.setAttribute("settings", this.renders("settings") && !hostWroteOff(table, "settings") ? "true" : "false");
            // The column settings, without the column: it also carries each
            // row's menu, which is the host's row-actions, not this.
            table.setAttribute("settings-menu", this.hostOffers("personal-column-settings") ? "true" : "false");
            table.setAttribute("creatable", this.hostOffers("create-record") && !refused ? "true" : "false");
            // What a search over a tree finds ("flattened") are nodes of different parents.
            table.setAttribute("row-reorder", this.hostOffers("row-reorder") && !["tree", "flattened"].includes(this.treeMode) ? "true" : "false");
            table.setAttribute("inline-edit", this.hostOffers("inline-edit") ? "true" : "false");
            // A filter template is a saved view the table keeps by itself; in a
            // view it went nowhere, so it is offered where the host keeps views.
            table.setAttribute("filter-templates", this.hostOffers("saved-views") ? "true" : "false");
            // Row actions are the host's to claim. The intent was already
            // refused without the capability -- answered «unavailable» without
            // the host being called -- but the column and its buttons were drawn
            // all the same, so a person could press an action nothing would ever
            // apply. A view does not show a control the host has not claimed,
            // which is the same rule the saved-view controls already follow
            // (admin polygon, 2026-10-10).
            // A table the host wrote row-actions="false" on keeps it: the host has
            // put every action in its own row menu and still claims the
            // capability, because its menu raises record.open and record.mutate
            // through the port (Larena, 2026-10-12). What the table carried
            // before the view first touched it is the host's word.
            if (!table.hasAttribute?.("data-sf-host-row-actions")) {
                table.setAttribute("data-sf-host-row-actions", table.getAttribute?.("row-actions") ?? "");
            }
            const hostSaysNo = table.getAttribute?.("data-sf-host-row-actions") === "false";
            table.setAttribute(
                "row-actions",
                !hostSaysNo && this.knownCapability("row-actions") ? "true" : "false",
            );
            // The accessible name of a list the host did not slot in. The fallback
            // table carries a name of its own, which is right for a page list and
            // wrong inside a group called «Счета»: it would announce «Записи».
            // Only the fallback is renamed -- a table a host slotted in keeps the
            // name the host gave it.
            const slot = this.shadowRoot.querySelector('slot[name="content"]');
            const own = this.getAttribute("aria-label");
            if (own && slot && !slot.assignedElements().length) table.setAttribute("aria-label", own);
            const allowed = new Set(this.records.flatMap((record) => Array.isArray(record.actions) ? record.actions : []));
            // The catalogue is read once and kept, from an element that has
            // upgraded: narrowing the table's own list in place is destructive,
            // and so is capturing from an element that has nothing to read yet.
            // Both left the catalogue empty, and from then on every id the host
            // named was unknown -- «view» came out as a link labelled "view"
            // instead of the eye, and in a narrow column the label broke
            // mid-word and set the row height. _captureRowActions above.
            const known = this._captureRowActions(table);
            // The host's own actions are named by its catalogue (row_actions,
            // port 1.8.0); an action the catalogue groups is offered once, as
            // the group, with a submenu of the members a record allows. Which
            // members a row shows is still that record's actions alone.
            const catalog = new Map(this.rowActionCatalog.map((entry) => [entry.id, entry]));
            // In a tree, move and create are the view's own actions and named
            // by it, unless the host's catalogue names them.
            const treeActions = this.treeMode === "tree"
                ? {
                    move: pageText(DATA_VIEW_TEXT, "moveAction", this),
                    ...(this.hostOffers("create-record") ? {create: pageText(DATA_VIEW_TEXT, "createChildAction", this)} : {}),
                }
                : {};
            const single = (id) => {
                const entry = catalog.get(id) ?? (treeActions[id] ? {id, label: treeActions[id]} : null);
                if (entry) {
                    return {
                        id, name: entry.label, danger: entry.danger === true, inline: false,
                        component: {type: "button", props: {text: entry.label, appearance: "link", ...(entry.icon ? {icon: entry.icon} : {})}},
                    };
                }
                // An id the host's catalogue does not name gets a word, not its
                // raw id clipped in the column, and the host is told (docs trial 4).
                const found = known.find((action) => action.id === id);
                if (found) return found;
                console.warn(`[sf-view] row action «${id}» has no row_actions entry; name it in the host's catalogue.`);
                const label = pageText(DATA_VIEW_TEXT, "unnamedAction", this);
                return {id, name: label, inline: false, component: {type: "button", props: {text: label, appearance: "link", title: id}}};
            };
            const groups = new Map();
            const listed = [];
            for (const id of allowed) {
                const group = catalog.get(id)?.group;
                if (!group) {
                    listed.push(single(id));
                    continue;
                }
                if (!groups.has(group)) {
                    const label = catalog.get(id).group_label ?? group;
                    const entry = {id: `group:${group}`, name: label, members: [], inline: false,
                        component: {type: "button", props: {text: label, appearance: "link"}}};
                    groups.set(group, entry);
                    listed.push(entry);
                }
                groups.get(group).members.push(single(id));
            }
            table.ACTIONS_SETTINGS_ROW = listed;
            // Remembered by identity, so the capture never reads this narrowed
            // list back as the table's own catalogue.
            this._projectedRowActions = listed;
            // A list whose every action lives in the row menu has no actions
            // column to draw.
            if (listed.length && listed.every((action) => action.inline === false)) {
                table.setAttribute("row-actions", "false");
            }
            // The port the list is holding, handed to the table for one thing:
            // the renderer set asks a host how to format a value, and a cell had
            // no host to ask. Only the formatting is read from it -- the table
            // raises its intents as it always has and the view re-raises them.
            table.cellHost = this.hostPort ?? null;
            // Before the columns: the table reads no width of the browser's then.
            this._giveColumnLayer(table);
            table.setColumns?.(this._listColumns(this.columns));
            // Where all are chosen the rows of another page or order come marked.
            const all = Boolean(this.pagination?.actionForAll);
            const chosen = this._allOf;
            const drawn = canonical(this.query);
            const turned = this._drawnQuery !== undefined && this._drawnQuery !== drawn;
            this._drawnQuery = drawn;
            if (Array.isArray(this.appended)) {
                // Appending leaves the rows already on screen untouched, so a
                // row that was checked stays checked: the checkbox state lives
                // on the row itself.
                this._giveRows(table, () => table.addRows?.(this.appended), all && turned);
            } else {
                this._giveRows(table, () => table.setRows?.(this.cappedRecords, this._newResult ? "result" : "rows"), all && turned);
                this._newResult = false;
            }
            // The number says the marks of every page, also where this one has none.
            if (this._marks) this.pagination?.setState?.({selectedCount: this._marks.size});
            // The page row takes «for all» off when the number of marks changes, and a
            // last page has fewer rows. A person's own mark is not drawn here.
            if (turned && all && this.records.length && !this.pagination.actionForAll) this.pagination.setActionForAll?.(true);
            if (turned && all && this.pagination?.actionForAll) this._allOf = chosen;
            const first = this.query.sort[0];
            table.setSort?.(first?.key ?? null, first?.direction ?? null);
            table.setTemplates?.(Object.fromEntries(this.savedViews.map((view) => [view.key, view])));
            if (this._takenOff?.size) table._dropFilterValues?.([...this._takenOff]);
        }
        const pagination = this.pagination;
        // Before the first answer there is no count to write. Writing one anyway
        // put «Всего: 0» under a heading that already said 450: the host's own
        // total in the markup was overwritten with this element's initial zero.
        const counted = this._answered
            ? {total: this.total, countKnown: this.countKnown, totalExact: this.totalExact, hasNext: this.hasNext}
            : {};
        // The page size in force is one of the sizes offered: 25 by default
        // against the pager's 10/20/30/40 showed a size the select could not
        // name (docs trial 4). An author's own page-sizes is kept, the size added.
        const sizes = String(pagination?.getAttribute?.("page-sizes") ?? "10,20,30,40").split(/[\s,]+/u).map(Number).filter((size) => Number.isInteger(size) && size > 0);
        const perPage = Number(this.query.per_page);
        if (pagination && Number.isInteger(perPage) && perPage > 0 && !sizes.includes(perPage)) {
            pagination.setAttribute("page-sizes", [...sizes, perPage].sort((a, b) => a - b).join(","));
        }
        pagination?.setState?.({
            current: this.query.page,
            pageSize: this.query.per_page,
            ...counted,
            canCount: this.knownCapability("count-on-request"),
            counting: false,
        });
        // The parts a consumer left out. Hidden rather than removed, so turning one
        // back on does not rebuild the shadow tree and lose what a host slotted
        // into it.
        // The shadow template is written once and cannot carry a language: it
        // is built before the element is anywhere. These two are named here,
        // where the page is readable.
        const layout = this.shadowRoot.querySelector('[part="layout"]');
        // The author's name for the view, when it has one: the generic «Представление
        // данных» replaced it (docs trial 4).
        if (layout) layout.setAttribute("aria-label", this.getAttribute("aria-label") || pageText(DATA_VIEW_TEXT, "layoutLabel", this));
        const fallbackTable = this.shadowRoot.querySelector(`slot[name="content"] > ${tagSelector("sf-view-table")}`);
        if (fallbackTable && !fallbackTable.getAttribute("aria-label")) {
            fallbackTable.setAttribute("aria-label", pageText(DATA_VIEW_TEXT, "recordsLabel", this));
        }
        const toolbar = this.shadowRoot.querySelector('[part="toolbar"]');
        // A slotted table that draws its own toolbar (search, filter) needs no
        // second one: the view's fallback search stood beside the table's, two
        // searches in the documented minimal markup (docs trial 4).
        const slottedTable = this.querySelector(`:scope > ${tagSelector("sf-view-table")}[slot="content"]`);
        const authorToolbar = slottedTable?.getAttribute("data-sf-host-toolbar") ?? slottedTable?.getAttribute("toolbar");
        const tableHasToolbar = Boolean(slottedTable) && authorToolbar !== "false";
        const ownToolbar = this.querySelector(':scope > [slot="toolbar"]');
        if (toolbar) toolbar.hidden = !this.renders("toolbar") || (tableHasToolbar && !ownToolbar) || this._queryRefused === true;
        const pageRow = this.shadowRoot.querySelector('slot[name="pagination"]');
        // A tree has no pages: a level that is long ends in Show more, and the
        // host gives no total for the page row to count. Nor is there a page
        // row before the first answer or when there is no list to page: it
        // said «Всего: 10» over a loading, failed or refused list (docs trial 4).
        const nothingToCount = !this._answered || this._queryRefused || ["error", "no-access"].includes(this.getAttribute("data-state"));
        if (pageRow) pageRow.hidden = !this.renders("pagination") || this.treeMode === "tree" || nothingToCount;
        if (!this.capHidesRows) {
            if (this._showAll?.isConnected) this._showAll.remove();
            this._showAll = null;
        } else {
            const band = this.showAllBand;
            let button = band.querySelector("[data-show-all]");
            if (!button) {
                button = document.createElement("sf-button");
                button.setAttribute("data-show-all", "");
                button.setAttribute("appearance", "link");
                if (this.controlSize) button.setAttribute("size", this.controlSize);
                band.append(button);
            }
            button.setAttribute("text", pageText(DATA_VIEW_TEXT, "showAll", this));
            let count = band.querySelector("[data-show-count]");
            if (!count) {
                count = document.createElement("span");
                count.setAttribute("data-show-count", "");
                band.append(count);
            }
            // «N of M» only when the host has already said M. A count fetched to
            // decide what a link says would spend the host's query on this
            // element's own layout.
            count.textContent = this.countKnown
                ? pageText(DATA_VIEW_TEXT, "ofTotal", this)
                    .replace("{shown}", String(this.cappedRecords.length))
                    .replace("{total}", this._shownTotal(this.total))
                : "";
        }
        const search = this.shadowRoot.querySelector("[data-search]");
        if (search && search.value !== this.query.search) search.value = this.query.search;
        const select = this.shadowRoot.querySelector("[data-view]");
        if (select) {
            const previous = select.value;
            select.replaceChildren(new Option(pageText(DATA_VIEW_TEXT, "currentViewText", this), ""), ...this.savedViews.map((view) => new Option(view.label, view.key)));
            select.value = this.savedViews.some((view) => view.key === previous) ? previous : "";
        }
        // The table tells of its own marks alone; those of the pages not shown and
        // the number of the list may be others now.
        this._renderBulkBand();
    }

    // What the host holds of the view and the screen does not show goes back as it
    // is: the other fields of its query here, its roles and the rest of its layout
    // below. Left out, they were written over with nothing. The conditions, the search
    // and the page are the screen's alone, also where it has none.
    saveView(view = {}) {
        const {filters, filters_chosen, saved_filter, search, page, ...how} = this._listedView(view.key)?.query ?? {};
        return this._saveView(view, {...how, ...this.query});
    }

    _listedView(key) { return this.savedViews.find((view) => String(view?.key) === String(key)); }

    _saveView({key, label, level = "personal", revision, roles, layout, settings} = {}, query) {
        if (!key || !label) throw new TypeError("Saved view needs key and label");
        if (!["personal", "shared"].includes(level)) throw new TypeError("Only personal and shared views can be written");
        // Shared views came with port 1.1.0 and stay in every later edition: the
        // test was for 1.1.0 exactly, so 1.2.0 onwards refused them.
        const [major, minor] = String(this.hostPort?.version ?? "0.0.0").split(".").map(Number);
        if (level === "shared" && !(major > 1 || (major === 1 && minor >= 1))) {
            return Promise.resolve({answer: "unavailable", reason: "saved-view-levels-require-port-1.1.0"});
        }
        const held = this._listedView(key);
        return this._raise(level === "shared" ? "view.save_shared" : "view.save", {
            key, label, revision, query: copy(query ?? {}),
            roles: copy(roles ?? held?.roles ?? {}),
            layout: copy(layout ?? {...(held?.layout && typeof held.layout === "object" ? held.layout : {}), columns: this.columns}),
            // With the layout switch the view's list or table rides with it (C31).
            settings: copy(settings ?? {...(this.columnSettings ?? {}),
                ...(this.table?.hasLayoutSwitch && this.table.chosenLayout ? {layout: this.table.chosenLayout} : {})}),
            ...(level === "shared" ? {target: "shared"} : {}),
        });
    }

    deleteView(key) { return this._raise("view.delete", {key}); }

    // What the table's «template-save» asks for. A press on «Сохранить» writes
    // the conditions on screen. The other saves do not (`changed`): Apply on
    // the templates tab changes the choice, the order, the pin and the default
    // mark, which view.save carries no field for, so nothing is written; a new
    // name goes with the stored view's own query, columns and settings.
    // Choosing view B wrote the conditions on screen over both A and B.
    _saveTemplates(templates, changed) {
        if (changed === "marks") return Promise.resolve([]);
        return Promise.all(templates.map((view) => {
            const label = view.label ?? view.name ?? view.key;
            const level = view.level ?? "personal";
            const stored = this._listedView(view.key);
            if (changed === "name" && stored) {
                return this._saveView({key: view.key, label, level, revision: stored.revision ?? view.revision,
                    roles: stored.roles, layout: stored.layout ?? {}, settings: stored.settings ?? {}}, stored.query);
            }
            // Its opening is not answered yet: the screen is another view's.
            if (stored && this._awaitedView === String(view.key)) {
                this._unsavedPress = true;
                return null;
            }
            const {roles, layout, settings} = view;
            // Saved in the form under the name of a view there: the form knows its key
            // and the conditions alone. No revision is sent, as the View set: refused by
            // the one held, every next press was refused by it too.
            if (stored && view.query === undefined) {
                return this.saveView({key: view.key, label, revision: view.revision, level, roles, layout, settings});
            }
            return this._saveView({key: view.key, label, revision: view.revision, level, roles, layout, settings}, this.query);
        }));
    }

    // The view chosen in the table. Until the host opens it, the rows and the
    // conditions are those of the view left; not opened, the table goes back to it.
    async _openTemplate(detail) {
        const table = this.table;
        const key = String(detail.key ?? "");
        if (this._awaitedView == null) this._leftView = table?._leftTemplateKey ?? null;
        this._awaitedView = key;
        this._openByPerson();
        const answer = await this._raise("view.open", detail);
        const opened = answer?.answer === "applied";
        if (this._awaitedView !== key) {
            if (opened) this._leftView = key;
            return answer;
        }
        this._awaitedView = null;
        if (answer && !opened && this._leftView) table?._returnToTemplate?.(this._leftView, {dirty: this._unsavedPress === true});
        this._unsavedPress = false;
        if (opened) table?._takeOffFields?.();
        return answer;
    }

    // Which view was opened, so its own settings can be put back when the
    // answer arrives: the fields the filter was showing are saved with it.
    openView(key) {
        // A view of the list left: nothing of it is opened or kept (_raise says so).
        if (this._rowsLeft && this._viewOfList(key)) return this._raise("view.open", {key});
        this._openedView = key;
        return this._raise("view.open", {key});
    }

    // Chosen by the person, and not opened by the page (openView): the message on
    // a condition left out goes with the answer, and its conditions are tried again.
    _openByPerson() {
        this._openPressed = true;
        this._takenOff = null;
    }

    // The part of a saved view that belongs to the table rather than to the
    // query: which filter fields it was showing.
    _restoreOpenedView() {
        const key = this._openedView;
        if (!key) return this;
        const view = this.savedViews.find((candidate) => candidate?.key === key);
        if (!view) return this;
        this._openedView = null;
        const fields = view.settings?.filter_fields;
        if (Array.isArray(fields)) {
            this.table?.setActiveFilterFields?.(fields.filter((item) => typeof item === "string"));
        }
        // The list or the table it was saved as (C31), for this person now.
        const layout = view.settings?.layout;
        if ((layout === "list" || layout === "table") && this.table?.hasLayoutSwitch) {
            this.table.setLayoutChoice?.(layout, {emit: false});
        }
        return this;
    }

    // The settings of the list of resources the view passes to its table
    // (C31). layout-switch only where the table draws its toolbar; a refused
    // list offers no switch either.
    _forwardListSettings(table, refused = false) {
        if (!table?.setAttribute) return;
        this._listForwarded ??= new Set();
        for (const name of LIST_ATTRIBUTES) {
            if (name === "layout" || name === "list-roles") continue;
            let value = this.getAttribute(name);
            if (name === "layout-switch" && value !== null && (value === "false" || refused || !this.renders("toolbar"))) value = null;
            if (value === null) {
                if (this._listForwarded.delete(name)) table.removeAttribute(name);
                continue;
            }
            table.setAttribute(name, value);
            this._listForwarded.add(name);
        }
    }

    // The columns with their places in a list row (columns[].list, C31):
    // the host's own -- simai.dataview-port 1.15.0 carries columns[].list,
    // passed on as the port sent it -- else what list-roles on the view names
    // ("state:status, name:title, domain:supporting, ssl:fact"). list-roles
    // is a dated alias of the port field until 2027-01-01 (aliases.json),
    // noted in SF.deprecations once per view.
    _listColumns(columns = []) {
        const written = String(this.getAttribute("list-roles") ?? "").trim();
        if (!written) return columns;
        if (!this._listRolesNoted) {
            this._listRolesNoted = true;
            noteDeprecated({component: "sf-view", tag: "sf-view", kind: "attribute", attribute: "list-roles",
                from: "list-roles", to: "columns[].list", since: "2026-11-10", remove_after: "2027-01-01"});
        }
        const roles = new Map(written.split(/[\s,]+/u).filter(Boolean).map((pair) => pair.split(":").map((part) => part.trim())));
        if (this._listRolesKey !== written || this._listRolesFrom !== columns) {
            this._listRolesKey = written;
            this._listRolesFrom = columns;
            this._listRolesColumns = columns.map((column) => (column?.list || !roles.has(column?.key)
                ? column
                : {...column, list: roles.get(column.key)}));
        }
        return this._listRolesColumns;
    }
    // Whether the host keeps this person's columns: it offers to
    // (personal-column-settings) and has sent column_settings.
    get _hostKeepsColumns() {
        return this._columnLayer !== null && this.hostOffers("personal-column-settings");
    }

    // The columns of an answer, or the answer without them where they are not
    // of the view that is open: a save answered after another view opened, or
    // a list read before a change of the columns that has been sent since.
    _ownColumns(intent, data, scope, writes) {
        if (intent === "view.open") {
            // Another view, so other columns and another revision. The port
            // lists column_settings in the answer to view.open: without them
            // the view has no layer the host names, and the one of the view
            // left is not its own.
            this._columnScope = {writes: 0, sending: false, next: null, idle: null};
            if (this._hostKeepsColumns && !data?.column_settings) this._takeColumnSettings({});
            return data;
        }
        if (!data || !this._hostKeepsColumns || (!data.column_settings && !data.columns)) return data;
        const left = scope !== this._columnScope;
        const save = intent === "settings.save_personal" || intent === "settings.save_shared";
        if (!left && (intent === "settings.save_personal" || (!scope.sending && scope.writes === writes))) return data;
        const {column_settings: settings, columns, ...rest} = data;
        // The view was left and opened again meanwhile, and read before this
        // save: the list is read once more.
        const [saved, open] = [settings?.target, this.columnSettings?.target];
        if (left && save && saved && open && columnTarget(saved) === columnTarget(open)
            && String(saved.revision) !== String(open.revision)) this.refresh("settings-late");
        // The columns a list came with are drawn under the person's change.
        return columns && !(left && save) ? {...rest, columns} : rest;
    }

    // An answer's column_settings. The personal layer in it is the whole of
    // what the person set in the view that is open; an empty object (PHP sends
    // an empty list) says there is none. Not sent: nothing is said, the layer
    // stays -- the port names them in no answer to query.change or to a save.
    _takeColumnSettings(settings) {
        if (!settings) return;
        const before = this.columnSettings?.target;
        this.columnSettings = copy(settings);
        // The revision is told: a conflict from here on is somebody else's change.
        this._columnScope.bare = null;
        const layers = settings.layers;
        // Of another shape than the port's: taken as before, no layer read.
        if (typeof settings !== "object" || (!layers && Object.keys(settings).length)) return;
        const target = settings.target;
        if (before && target && columnTarget(before) !== columnTarget(target)) {
            this._columnScope = {writes: 0, sending: false, next: null, idle: null};
        }
        // A newer change of the person's waits to be saved: it stays on screen.
        if (this._columnScope.next) return;
        // A layer named without its columns (the port requires them) says nothing of them.
        if (layers?.personal && !layers.personal.columns) return;
        const columns = layers?.personal?.columns;
        this._columnLayer = columns && typeof columns === "object" && !Array.isArray(columns) ? copy(columns) : {};
        this._columnLayerGiven = null;
    }

    // The layer goes to the table once per answer: what the person changes
    // after it is the table's.
    _giveColumnLayer(table) {
        if (!this._hostKeepsColumns || this._columnLayerGiven === table || typeof table?._takeHostColumns !== "function") return;
        this._columnLayerGiven = table;
        table._takeHostColumns(this._columnLayer);
    }

    // One save of the person's columns at a time, each against the revision
    // the one before was answered with. A change made meanwhile waits; only
    // the newest does, each being the whole layer.
    _saveOwnColumns(columnSettings, options) {
        const scope = this._columnScope;
        if (scope.sending) {
            const waiting = scope.next ?? {};
            if (!scope.next) {
                waiting.answered = new Promise((resolve) => { waiting.answer = resolve; });
                scope.next = waiting;
                scope.idle = waiting.answered.catch(() => {});
            }
            Object.assign(waiting, {columnSettings: copy(columnSettings), options});
            return waiting.answered;
        }
        scope.sending = true;
        scope.writes += 1;
        const send = async () => {
            // The save before was answered «applied» alone, as the port
            // allows: the revision it made is not known here. The list is
            // read for it (_readColumnsHeld). Where that does not tell, the
            // next conflict is this view's own doing only when it names the
            // very columns that save sent: whoever wrote them, nothing of
            // anybody's is lost, and the change goes once more. The revision
            // alone tells nothing: the port lets it be any string, so it is
            // compared for being another one, never counted. Any other
            // conflict is said, not written over.
            if (scope.bare && !scope.unsaid) {
                scope.reading = true;
                const stop = await this._readColumnsHeld(scope, options).finally(() => { scope.reading = false; });
                if (stop) return stop;
            }
            const {bare} = scope;
            const ours = (answer) => {
                if (!bare || answer?.answer !== "conflict") return false;
                const current = answer.current_revision ?? answer.data?.current_revision;
                const held = answer.columns ?? answer.data?.columns ?? answer.data?.column_settings?.layers?.personal?.columns;
                return current != null && String(current) !== String(bare.revision) && held != null && layerText(held) === layerText(bare.columns);
            };
            let answer = await this._sendColumnSettings(columnSettings, {...options, quiet: options.quiet || ours});
            if (ours(answer)) {
                if (scope === this._columnScope) answer = await this._sendColumnSettings(columnSettings, options);
                else if (!options.quiet) this._showAnswer("settings.save_personal", answer);
            }
            if (answer?.answer === "conflict") scope.bare = null;
            if (answer?.answer === "applied") {
                scope.bare = answer.data?.column_settings ? null
                    : {revision: this.columnSettings?.layers?.personal?.revision ?? this.columnSettings?.target?.revision, columns: copy(columnSettings)};
            }
            return answer;
        };
        const sent = send();
        // Another view asked for during that read waits for this change (_raise).
        if (scope.reading) scope.idle = sent.catch(() => {});
        return sent.finally(() => {
            scope.sending = false;
            scope.writes += 1;
            const waiting = scope.next;
            scope.next = null;
            if (!waiting) return;
            if (scope === this._columnScope) return void waiting.answer(this._saveOwnColumns(waiting.columnSettings, waiting.options));
            waiting.answer(this._columnsLeft(scope));
        });
    }

    // Changed after the other view was already asked for: that view's columns
    // are not written with this one's, and the person is told.
    _columnsLeft(scope) {
        const answer = {answer: "unavailable", reason: "view-changed"};
        // Of a list that is gone: said without a word on the state of the new one.
        if (scope.gone) this.notify(this._noticeText(answer), {kind: "error", code: answer.reason});
        else this._showAnswer("settings.save_personal", answer);
        return answer;
    }

    // What the host holds of the person's columns now, after a save answered
    // «applied» alone: the ordinary read of the list as it is on screen, of
    // which nothing but column_settings is taken -- no rows drawn, no loading
    // state, no window or focus touched. The columns that save sent: the next
    // one goes against the revision named here (null). Any others are somebody
    // else's change: a conflict, said as one, and drawn as one that names its
    // columns, the person's change over them (_overConflict). A read that is refused or fails says nothing and stops nothing:
    // the save goes as before it, by the rule above (_saveOwnColumns), and the
    // next change reads anew. A list that does not name the layer is not asked twice.
    async _readColumnsHeld(scope, {quiet = false} = {}) {
        const {bare} = scope;
        const asked = this.columnSettings?.target;
        let answer = null;
        try {
            answer = await this.hostPort.raise("query.change", {sequence: this.sequence, query: copy(this.query), reason: "settings-late"}, {signal: this._controller?.signal});
        } catch {
            // As a refused one.
        }
        // The view or the list was left: a newer change waiting says it for both.
        if (scope !== this._columnScope) return scope.next ? {answer: "unavailable", reason: "view-changed"} : this._columnsLeft(scope);
        if (answer?.answer !== "applied") return null;
        const settings = answer.data?.column_settings;
        const layer = settings?.layers?.personal;
        const target = settings?.target;
        const revision = layer?.revision ?? target?.revision;
        if (!layer?.columns || revision == null) {
            scope.unsaid = true;
            return null;
        }
        if (asked && target && columnTarget(asked) !== columnTarget(target)) return this._columnsLeft(scope);
        this.columnSettings = copy(settings);
        scope.bare = null;
        if (layerText(layer.columns) === layerText(bare.columns)) return null;
        this._overConflict(settings);
        const conflict = {answer: "conflict", current_revision: revision, columns: copy(layer.columns)};
        this._showAnswer("settings.save_personal", conflict, {quiet: quietAbout(quiet, conflict)});
        return conflict;
    }

    saveColumnSettings(columnSettings, options = {}) {
        return !options.shared && options.base_revision == null && this._hostKeepsColumns
            ? this._saveOwnColumns(columnSettings, options) : this._sendColumnSettings(columnSettings, options);
    }

    _sendColumnSettings(columnSettings, {shared = false, base_revision, quiet = false} = {}) {
        const scope = this._columnScope;
        const layer = shared ? "shared" : "personal";
        // The port's target.revision is the base when the host sent no layer of
        // that kind yet: the first personal save had none, and a column drag
        // threw an uncaught TypeError that never reached the host (docs trial 4).
        const target = this.columnSettings?.target;
        const targetRevision = target && (target.kind ?? target.target ?? target) === layer ? target.revision : (target?.revision ?? null);
        const revision = base_revision ?? this.columnSettings?.layers?.[layer]?.revision ?? targetRevision;
        // A host that does not keep a person's columns (no
        // personal-column-settings): the change holds on screen, and nothing
        // is said: an error would name columns nobody had touched. As the
        // View set does.
        if (!shared && !this.hostOffers("personal-column-settings")) {
            return Promise.resolve({answer: "unavailable", reason: "capability-not-provided", session: true});
        }
        if (revision == null) {
            this._showAnswer(shared ? "settings.save_shared" : "settings.save_personal", {answer: "unavailable", reason: "no-base-revision"});
            return Promise.resolve({answer: "unavailable", reason: "no-base-revision"});
        }
        return this._raise(shared ? "settings.save_shared" : "settings.save_personal", {
            columnSettings: copy(columnSettings), base_revision: revision, ...(shared ? {target: "shared"} : {}),
        }, {quiet}).then((answer) => {
            // What the host holds now: a later change is what differs from it.
            if (answer?.answer === "applied" && !shared && scope === this._columnScope) {
                this.table?._columnsSaved?.(answer.data?.column_settings?.layers?.personal?.columns ?? columnSettings);
            }
            // A conflict means the layer moved on: the revision this view holds
            // is stale, and every later change conflicted with it until a reload
            // (docs trial 5). The view takes the layer's current revision when
            // the host names it, and otherwise reads the list again, whose
            // answer carries the column settings as they are now.
            // The conflict carries current_revision (and the layer's columns)
            // beside answer, as port 1.12.0 states and every host gives it;
            // data.* is read too, for a host that followed 1.10.0's words.
            // Of a view already left: its revision is not the open one's.
            if (answer?.answer === "conflict" && !(this._hostKeepsColumns && scope !== this._columnScope)) {
                const current = answer.current_revision ?? answer.data?.current_revision;
                const columns = answer.columns ?? answer.data?.columns;
                if (answer.data?.column_settings) {
                    if (!shared) this._overConflict(answer.data.column_settings);
                    this.columnSettings = copy(answer.data.column_settings);
                } else if (current != null) {
                    const layers = {...(this.columnSettings?.layers ?? {})};
                    layers[layer] = {...(layers[layer] ?? {}), revision: current, ...(columns ? {columns: copy(columns)} : {})};
                    this.columnSettings = {...(this.columnSettings ?? {}), layers};
                } else this.refresh("settings-conflict");
            }
            return answer;
        });
    }

    // The layer a conflict names, of the view that is open: the table shows it
    // with the person's own change over it, and so goes the change that waits.
    _overConflict({layers, target}) {
        const asked = this.columnSettings?.target;
        if (!this._hostKeepsColumns || !layers || (layers.personal && !layers.personal.columns)
            || (asked && target && (asked.kind !== target.kind || (asked.key ?? null) !== (target.key ?? null)))) return;
        const {next} = this._columnScope;
        this._columnLayer = copy(layers.personal?.columns ?? {});
        const own = this.table?._overHostColumns?.(this._columnLayer, next?.columnSettings);
        if (own) next.columnSettings = own;
    }

    // Resetting the person's layer is a write of nothing against its revision,
    // which is exactly what the port calls a reset: "a write against its
    // revision, never a deletion". The empty object matters — the host owns the
    // defaults, and writing this component's idea of them (everything visible,
    // no widths, nothing pinned) would overwrite them.
    // The table forgets what the person did to its columns first, here and in
    // SF.Preferences: kept there, they came back over the host's on a reload.
    // The host's answer brings the columns without the person's layer; a host
    // that answers without them is asked for the list. Ported from View 1.53.3.
    async resetColumnSettings() {
        this.table?.forgetColumnSettings?.();
        // The layer may have moved on since the list was read (each change of
        // a column does it): empty is empty whatever it held, so the current
        // revision the conflict named is used once, without a word. Sent the
        // second time is what the table holds by then: nothing, or the change
        // made since the press, which an empty layer wrote over in silence.
        // Another view opened meanwhile is not reset: it is said.
        const scope = this._columnScope;
        let answer = await this.saveColumnSettings({}, {quiet: "conflict"});
        if (answer?.answer === "conflict") {
            if (scope === this._columnScope) answer = await this.saveColumnSettings(this._hostKeepsColumns ? this.table?.getColumnSettings?.() ?? {} : {}, {});
            else this._showAnswer("settings.save_personal", answer);
        }
        if (answer?.answer === "applied" && !Array.isArray(answer.data?.columns)) this.refresh("settings-reset");
        return answer;
    }

    // An estimate reads «~N» wherever this element writes the number itself.
    _shownTotal(total) {
        return this.totalExact ? String(total) : `~${total}`;
    }

    applyUnderFilter(actionId, confirmedTotal) {
        // An estimate is not a number anyone can confirm: count first, show the
        // exact number and stop. The person confirmed «~N», not this number,
        // so nothing is written until they confirm it (standard 1.3.8 §19.4;
        // stand 24 S15: the counted number went to the host at once, more
        // records than the person agreed to when the estimate was low). The
        // answer is the conflict a moved count gives: current_total is the
        // number to confirm.
        // So is a number of another query: the list of the one on screen is not here yet.
        if (this.searchHidesForAll) {
            const answer = {answer: "unavailable", reason: "search-not-read"};
            this._showAnswer("bulk.apply_under_filter", answer);
            return Promise.resolve(answer);
        }
        const asked = this._countKey();
        if (!this.totalExact || (this._totalOf ?? asked) !== asked) {
            return this.count("action-for-all").then((answer) => {
                if (!(this.totalExact && answer?.answer === "applied")) return answer;
                if (this._allOf) this._allOf.total = this.total;
                this._renderBulkBand();
                return {answer: "conflict", reason: "total-counted", current_total: this.total};
            });
        }
        if (!Number.isSafeInteger(confirmedTotal) || confirmedTotal !== this.total) {
            throw new TypeError("Confirm the current total before a filter-wide action");
        }
        // A count that moved meanwhile is a conflict carrying the current total
        // (vocabulary §3.1): the page row shows that number at once, so the
        // person confirms what is there now, not what was.
        return this._raise("bulk.apply_under_filter", {
            action_id: actionId, filters: copy(this.query.filters), confirmed_total: confirmedTotal,
            ...(portAtLeast(this.hostPort?.version, "1.20.0") ? {search: this.query.search ?? ""} : {}),
        }).then((answer) => {
            const current = answer?.current_total ?? answer?.data?.total;
            if (answer?.answer === "conflict" && asked === this._countKey() && Number.isSafeInteger(current) && current >= 0) {
                this.total = current;
                this.totalExact = true;
                if (this._allOf) this._allOf.total = current;
                this.pagination?.setState?.({total: current, countKnown: true, totalExact: true});
                this._renderBulkBand();
            }
            return answer;
        });
    }

    // The number, asked for on its own. The view resumes whatever wanted it:
    // showing it, jumping to the last page, or an action under the filter that
    // has to name a confirmed total. A refusal puts the view back where it was
    // and says so — a for-all box left ticked over a number nobody has would be
    // a promise the view cannot keep.
    async count(reason = "total") {
        const requested = this._countKey();
        const answer = await this._raise("query.count", {
            query: {search: this.query.search ?? "", filters: copy(this.query.filters ?? {})},
            reason,
        });
        const total = answer?.data?.total;
        if (answer?.answer !== "applied" || !Number.isSafeInteger(total) || total < 0) {
            this.pagination?.setState?.({counting: false});
            if (reason === "action-for-all") this.pagination?.setState?.({actionForAll: false});
            return answer;
        }
        // The query may have moved on while the host was counting; a number
        // belonging to a query nobody is looking at any more is not shown.
        if (requested !== this._countKey()) {
            this.pagination?.setState?.({counting: false});
            return answer;
        }
        this.total = total;
        this.countKnown = true;
        this.totalExact = answer.data.total_exact !== false;
        this.countedQuery = requested;
        this._totalOf = requested;
        if (this._allOf) this._allOf.total ??= this._exactTotal();
        this.pagination?.setState?.({counting: false, countKnown: true, totalExact: this.totalExact, total});
        if (reason === "last-page") this.pagination?.lastPage?.();
        return answer;
    }

    _action(detail, {selectedBulk = false} = {}) {
        const ids = detail?.record_ids;
        if (!Array.isArray(ids) || !ids.length || typeof detail.action_id !== "string") return;
        const chosen = ids.map((id) => this.records.find((record) => record.id === id) ?? (selectedBulk ? this._marks?.get(String(id)) : undefined));
        // In a tree two of a record's actions are the view's own: move opens
        // the choice of the places the host offers, create makes a node under
        // it. Each is offered only when the record lists it.
        if (this.treeMode === "tree" && !selectedBulk && ids.length === 1 && chosen[0]?.actions?.includes(detail.action_id)) {
            if (detail.action_id === "move") return this.openMoveDialog(chosen[0]);
            if (detail.action_id === "create") return this._raise("view.create_record", {item: null, parent: chosen[0].id});
        }
        // A selected-bulk action has its own ID and permission in the host, even
        // when just one row is selected. The host checks the whole batch.
        if (chosen.some((record) => !record)
            || (!selectedBulk && ids.length === 1 && !chosen[0].actions?.includes(detail.action_id))) {
            this._showAnswer("record.mutate", {answer: "refused", reason: "action-not-allowed"});
            return;
        }
        // Opening a record is a request a page or an assembly takes
        // (vocabulary §5 open {id}): sf-data-view-open, then the host's
        // record.open unless a listener refused it (preventDefault).
        if (!selectedBulk && ids.length === 1 && detail.action_id === "view") {
            const allowed = this.sfEmit("open", {id: ids[0]}, {cancelable: true});
            return allowed ? this._raise("record.open", detail) : null;
        }
        const revisions = Object.fromEntries(chosen.map((record) => [String(record.id), record.revision]));
        const written = this._raise(selectedBulk || ids.length > 1 ? "bulk.apply_selected" : "record.mutate", {...detail, revisions});
        // The fact a screen closes a deleted record on (vocabulary §4: a
        // fact after applied): sf-data-view-deleted {ids}.
        if (detail.action_id === "delete") {
            return Promise.resolve(written).then((answer) => {
                if (answer?.answer === "applied") this.sfEmit("deleted", {ids: [...ids]});
                return answer;
            });
        }
        return written;
    }

    // A value pointing at another record opens it in the host's panel without
    // loading a page (owner, 2026-10-14). Taken only when the host opens
    // records. A refusal is its answer: _raise says its words, as for the title,
    // and the list stays. When it could not be asked (unavailable, no answer, a
    // broken call) the address is followed, so the click still goes somewhere.
    _openReference(event) {
        if (!this.hostPort || !this.hostOffers("row-actions")) return;
        event.preventDefault();
        // The table's detail is camelCase on the element (standard 1.3.8 §3.2);
        // the port's payload is snake_case.
        const {href, recordId, record_id: recordIdBefore, ...detail} = event.detail ?? {};
        return this._raise("record.open", {...detail, record_id: recordId ?? recordIdBefore ?? null, href}).then((answer) => {
            if (!["applied", "accepted", "opened", "refused"].includes(answer?.answer) && href) globalThis.location?.assign?.(href);
        });
    }

    _onEvent(event) {
        if (this._seenEvents.has(event)) return;
        this._seenEvents.add(event);
        // The port's event for a shared saved view (view.save_shared): a page
        // raises it on the view itself, so it is taken before the rule that
        // ignores the view's own events. It was declared and never listened to.
        if (event.type === "sf-view-saved-view-intent") {
            if (event.currentTarget !== this) return;
            const view = event.detail ?? {};
            return this.saveView({key: view.key, label: view.label ?? view.key, revision: view.revision, level: "shared", roles: view.roles});
        }
        if (event.target === this || event.target?.closest?.(tagSelector("sf-view")) !== this && !this.shadowRoot.contains(event.target)) return;
        // An event crossing the shadow boundary is observed once, at the shadow root.
        if (event.currentTarget === this && this.shadowRoot.contains(event.target)) return;
        if (event.type === "change" && event.target.matches?.("[data-search]")) return this.changeQuery({search: event.target.value}, "search");
        if (event.type === "change" && event.target.matches?.("[data-view]")) {
            if (event.target.value) this._openByPerson();
            return event.target.value && this.openView(event.target.value);
        }
        if (event.type === "click" && event.target.matches?.("[data-show-all]")) return this.openList("row-cap");
        if (event.type === "click" && event.target.matches?.("[data-save]")) {
            const label = this.shadowRoot.querySelector("[data-view-name]")?.value?.trim();
            if (label) return this.saveView({key: label, label});
        }
        if (event.type === "click" && event.target.matches?.("[data-delete]")) {
            const key = this.shadowRoot.querySelector("[data-view]").value;
            if (key) return this.deleteView(key);
        }
        if (event.type === "sf-view-table-cell-set") return this.setCell(event.detail ?? {});
        if (event.type === "sf-view-table-move") return this.reorderRows(event.detail ?? {});
        if (event.type === "sf-view-table-search-change") {
            const search = typeof event.detail === "object" && event.detail !== null ? event.detail.search : event.detail;
            return this.changeQuery({search: String(search ?? "")}, "search");
        }
        if (event.type === "sf-view-table-filter-change") return this.changeQuery({filters: copy(event.detail?.filters ?? event.detail?.values ?? event.detail ?? {})}, "filter");
        if (event.type === "sf-view-table-sort-change") {
            const sort = event.detail?.direction ? [copy(event.detail)] : [];
            this._keepPreference({sort});
            return this.changeQuery({sort}, "sort");
        }
        if (event.type === "sf-pagination-change") return this.changeQuery({page: event.detail?.current}, "page-change");
        if (event.type === "sf-pagination-size-change") {
            const size = event.detail?.["page-size"];
            if (Number.isInteger(size)) this._keepPreference({pageSize: size});
            // Another page size reads the list from its first page.
            return this.changeQuery({per_page: size, page: 1}, "page-size-change");
        }
        if (event.type === "sf-pagination-load-more") return this.changeQuery({page: this.query.page + 1}, "show-more");
        if (event.type === "sf-pagination-count") return this.count(event.detail?.reason ?? "total");
        if (event.type === "sf-view-table-column-settings-reset") {
            // Without a reason it is a page that called the table's
            // requestColumnSettingsReset(): the person's layer alone.
            return event.detail?.reason === "columns" ? this.resetColumnSettings() : this.saveColumnSettings({}, {});
        }
        // The panel's cross says the selection is over. The rows hold it, so
        // the view passes the word on rather than tracking a copy of its own.
        if (event.type === "sf-pagination-selection-clear") return this.clearSelection();
        if (event.type === "sf-pagination-action-change" || event.type === "sf-pagination-action-for-all-change") {
            // The chooser and For-all live in the band now; the pagination still
            // holds their state, so the band is redrawn when it changes.
            if (event.type === "sf-pagination-action-for-all-change") {
                this._allOf = event.detail?.["action-for-all"] ? {key: this._listOf ?? this._choiceKey(), total: this._exactTotal()} : null;
            }
            this._renderBulkBand();
            return undefined;
        }
        if (event.type === "sf-view-table-refresh") return this.refresh("retry");
        if (event.type === "sf-view-table-reference-open") return this._openReference(event);
        if (event.type === "sf-view-table-expand") {
            const id = event.detail?.id;
            return event.detail?.expanded ? this.collapseNode(id) : this.expandNode(id);
        }
        if (event.type === "sf-view-table-load-more") return this.loadMoreNodes(event.detail?.parent, event.detail?.cursor);
        if (event.type === "sf-view-table-apply") return this._action({action_id: event.detail?.action, record_ids: event.detail?.scope === "selection" ? this._bulkIds() : event.detail?.ids}, {selectedBulk: event.detail?.scope === "selection"});
        if (event.type === "sf-view-table-save") {
            return this.saveColumnSettings(event.detail?.columnSettings ?? event.detail, {
                shared: event.detail?.target === "shared", base_revision: event.detail?.base_revision,
            });
        }
        if (event.type === "sf-pagination-apply") {
            if (event.detail?.scope === "filter") return this._applyToAll(event.detail.action, event.detail.total);
            return this._action({action_id: event.detail?.action, record_ids: this._bulkIds()}, {selectedBulk: true});
        }
        if (event.type === "sf-view-table-select") {
            // Rows out of sight behind a shut node are of this table still, and unmarked by it.
            const shown = this.treeMode === "tree" ? this.records : this.table?.getTableData?.().rows ?? this.records;
            this._noteMarks(event.detail?.ids ?? [], shown.map((record) => record?.id));
            this.pagination?.setState?.({selectedCount: this._marks.size});
            this._renderBulkBand();
            return;
        }
        const intent = EVENTS[event.type];
        if (intent === "query.change") return this.refresh("table-context");
        if (intent === "view.save") {
            // Reordering or pinning on the templates tab sends every changed
            // template at once, as an array: each one is its own save (it threw
            // «Saved view needs key and label» on the array itself).
            // sf-view-table 1.16.0 carries {templates}; a bare template or an
            // array of them, from a table before it, is read until 2027-01-01.
            const detail = event.detail ?? {};
            const templates = Array.isArray(detail.templates) ? detail.templates : detail;
            return this._saveTemplates((Array.isArray(templates) ? templates : [templates]).filter((view) => view?.key),
                event.target?._templateChange);
        }
        if (intent === "view.open") return this._openTemplate(copy(event.detail ?? {}));
        if (intent) return this._raise(intent, copy(event.detail ?? {}));
    }
}

// Not a Smart base element, so it carries the same brand by hand: quiet when
// the component arrives twice, loud when something else holds the tag.
SfDataView.sfElementBrand = "simai.smart-base.v1";
answerActions(SfDataView, manifest);
settingSetters(SfDataView, manifest);
const definedDataView = customElements.get("sf-view");
if (!definedDataView) {
    customElements.define("sf-view", SfDataView);
    // sf-data-view, the former tag, is a subclass defined beside it until
    // 2027-01-01 (aliases.json, ui-source change journal tag-sf-data-view-to-sf-view).
    defineTagAliases(SfDataView, "sf-view");
} else if (definedDataView.sfElementBrand !== SfDataView.sfElementBrand) {
    console.warn("SfDataView.define(): sf-view is already defined", definedDataView);
}
export default SfDataView;

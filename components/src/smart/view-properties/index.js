// One object's fields, shown and edited. The pair to sf-view: that one is a
// set of records in any layout, this one is a single object -- a storage record,
// a related record, site settings, a profile. Named for the property rather than
// for the record because nothing in it knows what kind of object is behind a
// field; the renderer set it draws through is addressed by a property type, and a
// name saying `record` would narrow the component below its own contents.
//
// The host owns values, revisions, rights and addresses. This element owns the
// arrangement on screen and nothing else: it stores no value and no revision of
// its own, and every change leaves through the port.
//
// It renders into its own light DOM, like every other Smart component. The first
// version used a shadow root, and the field controls inside it came out with
// their markup and none of their CSS: a document stylesheet does not cross a
// shadow boundary. sf-view avoids this by slotting its children and says so
// beside the slot. A consumer found it on their stand.
import SfBaseElement from "../../core/js/smart-base";
import {elementFromManifest} from "../../core/js/element-manifest";
import {answerActions, settingSetters} from "../view-table/js/manifest-actions.js";
import {warnOfAnswer} from "../view/js/answer-warning.js";
import manifest from "./component.json";
import aliases from "./aliases.json";
import ar from "./lang/ar.json";
import de from "./lang/de.json";
import en from "./lang/en.json";
import es from "./lang/es.json";
import fr from "./lang/fr.json";
import it from "./lang/it.json";
import ja from "./lang/ja.json";
import ko from "./lang/ko.json";
import ptbr from "./lang/pt-br.json";
import ru from "./lang/ru.json";
import zhhans from "./lang/zh-hans.json";
// The glyphs are the Framework's choice list (core/js/icon-choices.js, core.runtime
// 1.25.0; duplication audit 2026-11-03 A-1), shared with sf-admin-menu.
import {ICON_CHOICES} from "../../core/js/icon-choices.js";
import {pageText} from "../../core/js/page-language";
import {FOCUSABLE, hasLayer, hasLayerAbove, openLayers} from "../../core/js/layer-stack";
import {renderPropertyViewTemplate} from "./js/templates/default";
// The day-and-time reading is the field renderers' (A-14): this view kept a
// copy from before it was lifted into the Framework.
import {fieldConditions} from "./js/conditions.js";
import {formatDateValue} from "../view-table/js/format-value.js";
import {SaveKeys} from "./js/client-key.js";
import {FieldAsking} from "./js/field-validity.js";

// Every port version this composite accepts, in one place, the way sf-view
// keeps its list -- a guard naming a narrower set than the published versions is
// a component refusing a host it asked to move. The contract test beside this
// file compares the list with the manifest.
const SUPPORTED_PORT_VERSIONS = ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "1.6.0", "1.7.0", "1.8.0", "1.9.0", "1.10.0", "1.11.0", "1.12.0", "1.13.0", "1.14.0", "1.15.0", "1.16.0", "1.17.0", "1.18.0", "1.19.0", "1.20.0", "1.21.0", "1.22.0", "1.22.1", "1.23.0", "1.24.0", "1.25.0"];

// The surface's mode (owner, 2026-10-14). view: show the object, never offer
// a change. auto: show it and offer what this person may do. edit: every group
// open at once, one save. create: an empty object of the collection, every
// field open, one create.
const MODES = ["view", "auto", "edit", "create"];
// What a card asks of its host while another record is on its way.
const READS = new Set(["record.load", "group.load", "view.profile", "field.options"]);

// The most candidates a picker asks for at once, from a host on port 1.14.0 or
// later (an earlier port's field.options payload is closed and would refuse
// it). Twenty is the page the record picker was built and measured against
// with the consumer's 448 targets; the host may answer fewer, and says which
// page is the last by its cursor, not by a short page.
const OPTIONS_PAGE_LIMIT = 20;

// The property types picked from a list the host pages: the records and people,
// and since 1.14.0 a lookup whose list is not inline.
const PAGED_TYPES = ["record", "relation", "user", "lookup"];
// A group the host has not read yet (port 1.15.0, group.load): its fields are
// empty and its field_count says how many it holds. An empty group is a group
// with field_count 0 or none, never one waiting for its read.
const groupNotRead = (group) => Number.isInteger(group?.field_count) && group.field_count > 0
    && (!Array.isArray(group.fields) || group.fields.length === 0);

const versionAtLeast = (version, minimum) => {
    const parts = (value) => String(value ?? "").split(".").map((part) => Number.parseInt(part, 10) || 0);
    const [a, b] = [parts(version), parts(minimum)];
    for (let index = 0; index < 3; index += 1) {
        if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0);
    }
    return true;
};

// Every panel open on the page is a layer of the Framework's one document layer
// stack (core layer-stack.js, standard 1.3.8 §19), through the sf-drawer that
// carries it -- the stack sf-modal, the drawers and the menus share. A stack of
// panels is not one state held for several records: each window is its own
// element with its own record, its own open group and its own unsaved changes --
// which is what «такое же представление поверх» means, and what leaves a
// half-edited window intact underneath the one above it. What lies between the
// windows is the stack's: which one is on top and takes Escape, how high each is
// drawn, the dim each modal layer lays over what is below it, and where focus
// goes when one closes. This component kept a list of its own for that, an
// Escape listener of its own and a dim of its own until 1.13.0; its list did not
// know about a modal, so Escape under an sf-modal opened from a panel closed the
// panel instead of the modal.
// The same query sf-drawer docks on, written the same way so a reader grepping
// 48rem finds both. The Framework's own breakpoint array has no 48rem step -- its
// nearest is md at 720px -- but the panel *is* a drawer, and flipping the panel's
// arrangement 48px away from where the drawer changes its own behaviour would be
// visible in that gap. The split between the breakpoint array and the pixel values
// components use is reported rather than settled here.
const WIDE_MEDIA_QUERY = "(min-width: 48rem)";

// What the drawer's close reasons (standard 1.3.8 §19.3) are as this panel's:
// the drawer draws no close control of its own here, so its `close` is a script
// asking; `outside` is a press on the dimmed page.
const DRAWER_CLOSE_REASONS = {escape: "escape", outside: "outside", close: "api", api: "api"};

// The column the list of sections takes. It is here rather than in the
// stylesheet because the panel's own width is computed from it, and the drawer
// that carries the panel is placed outside this component's subtree: a custom
// property declared on the element never reaches it. The stylesheet reads this
// through `--sf-property-view--sections-width`, which the component passes to
// the panel and sets on the layout it draws in place.
//
// A step of the measure ladder (C396): 28 characters of the body text, the
// 14rem it was at text 16, so the column follows the text size as the panel's
// own step does. Beside the fields it takes the drawer's gutter as its gap.
const SECTIONS_WIDTH = "var(--sf-measure-28)";
const SECTIONS_ASIDE = `calc(${SECTIONS_WIDTH} + var(--sf-drawer-gutter, var(--sf-space-1)))`;

// The record panel's width (DEV decision msg-6aead3f3, A9): the drawer's
// ladder step measures the fields, and the column of sections is added on
// top of it through the drawer's aside-width (sf-drawer 1.20.0), never taken
// from it. The step's width is the drawer's own (--sf-drawer-width of size
// 1/2, 1 and 2: 44, 52 and 64 characters). When the step and the column would
// take more than about 60 percent of the window (1024 px and below at size
// 1), the sections are tabs on top and the panel is the plain step.
const COLUMN_WINDOW_SHARE = 0.6;
const PANEL_STEP = {"1/2": "var(--sf-measure-44)", "1": "var(--sf-measure-52)", "2": "var(--sf-measure-64)"};

// How long the copy control shows its tick. The Framework's own clipboard holds
// its tick for this long, and two controls that say «copied» for two different
// lengths are two conventions where there is one act.
const COPY_FEEDBACK_MS = 5000;

// A payload is copied so that a host cannot mutate what the component still
// holds. Copying it through JSON destroys anything that is not plain data, and
// the upload intent carries a File: it arrived at the host as an empty object,
// so its name was undefined, the host's own size check never matched, and a file
// it would have refused was accepted instead. Found by a probe asserting that
// what arrives is a File, which is the only reason it was not shipped.
//
// So the plain parts are copied and anything that is not plain is passed by
// reference. The protection was always about data; a File is not data the
// component can own a second copy of.
const isPlain = (value) => value === null
    || ["string", "number", "boolean", "undefined"].includes(typeof value)
    || (typeof value === "object" && (Array.isArray(value) || value.constructor === Object));

const copy = (value) => {
    if (value == null) return value;
    if (typeof value !== "object" || !isPlain(value)) return value;
    if (Array.isArray(value)) return value.map((item) => copy(item));
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copy(item)]));
};

// The Framework speaks English by default and Russian on a Russian page, as
// src/core/js/page-language states for every component. This composite
// carried Russian defaults instead, so an English page drew a panel entirely
// in Russian -- beside an sf-input-color inside it that followed the rule and said
// «inherited». A product still overrides any of these by attribute.
// The words are the language files' (lang/<locale>.json, standard 1.3.8 §11),
// read under the camelCase keys a product registers more languages by.
const camelWords = (words = {}) => Object.fromEntries(Object.entries(words)
    .map(([key, word]) => [key.replace(/-([a-z0-9])/gu, (_, letter) => letter.toUpperCase()), word]));
const PROPERTY_VIEW_TEXT = {
    en: camelWords(en.runtime),
    ru: camelWords(ru.runtime),
    // The words of the change reason and the delete question (1.38.0, port
    // 1.23.0) in the other languages of the localization registry (C278); the
    // rest of this copy's words are en and ru only, as before.
    "zh-hans": camelWords(zhhans.runtime),
    es: camelWords(es.runtime),
    "pt-br": camelWords(ptbr.runtime),
    de: camelWords(de.runtime),
    fr: camelWords(fr.runtime),
    it: camelWords(it.runtime),
    ja: camelWords(ja.runtime),
    ko: camelWords(ko.runtime),
    ar: camelWords(ar.runtime),
};

// The reason of a change (owner decision C460, variant R-B; port 1.23.0,
// capability change-reason), as the View set's sf-view-properties 1.39 draws
// it: the longest reason a host keeps, and no control characters but a line
// feed (the port's pattern for `reason`).
const REASON_LIMIT = 500;
const REASON_CONTROLS = /[\u0000-\u0009\u000B-\u001F\u007F]/gu;


const SECTION_ICONS = ICON_CHOICES;

// sf-view-properties from its component.json (standard simai.smart-component
// 1.3.8 §3, §4, §8, §11): its own props below keep their parsers; what they
// do not name is the manifest's. The actions answer outcomes
// (../table/js/manifest-actions.js), the events take the vocabulary's
// verbs, and the old names follow once through the dated aliases.
const PropertyViewElement = elementFromManifest(manifest, {base: SfBaseElement, lang: {en, ru}, source: "ru", aliases});

class SfPropertyView extends PropertyViewElement {
    static get props() {
        return {
            templateName: {attribute: "template", default: "default"},
            recordId: {attribute: "record-id", default: ""},
            collection: {default: ""},
            showRare: {attribute: "show-rare", type: Boolean, default: false},
            // 1, or 1/2 beside a table at 1/2: the record read a step larger
            // than the list it was opened from (owner, 2026-10-14).
            size: {default: "1"},
            // view | auto | edit | create: what the surface is placed to do
            // (owner, 2026-10-14). The person's rights narrow it.
            mode: {default: "auto"},
            emptyText: {attribute: "empty-text", default: "not filled in"},
            emptyRecordText: {attribute: "empty-record-text", default: "This record has nothing to show"},
            editText: {attribute: "edit-text", default: "edit"},
            saveText: {attribute: "save-text", default: "Save"},
            cancelText: {attribute: "cancel-text", default: "Cancel"},
            deleteText: {attribute: "delete-text", default: "Delete"},
            changedText: {attribute: "changed-text", default: "Fields changed"},
            errorsText: {attribute: "errors-text", default: "Errors"},
            conflictText: {attribute: "conflict-text", default: "The record changed; read it again"},
            sectionsLabel: {attribute: "sections-label", default: "Sections"},
            // How the sections are laid out. A list beside the groups is right
            // for a settings screen with many of them; a row of tabs is right
            // for a record with a few, and is what the mockup drew first.
            sectionsAs: {attribute: "sections-as", default: "list", values: ["list", "tabs"]},
            panel: {type: Boolean, default: false},
            panelSize: {attribute: "panel-size", default: "1", values: ["1/2", "1", "2", "full"]},
            panelLabel: {attribute: "panel-label", default: ""},
            panelWidth: {attribute: "panel-width", default: ""},
            closeLabel: {attribute: "close-label", default: "Close"},
            copyLinkLabel: {attribute: "copy-link-label", default: "Copy link"},
            linkCopiedLabel: {attribute: "link-copied-label", default: "Link copied"},
            openFullLabel: {attribute: "open-full-label", default: "Open as a page"},
            configureText: {attribute: "configure-text", default: "Arrange the view"},
            doneConfiguringText: {attribute: "done-configuring-text", default: "Done"},
            resetViewText: {attribute: "reset-view-text", default: "Reset"},
            resetViewAskText: {attribute: "reset-view-ask-text", default: "Reset the whole view?"},
            cancelConfiguringText: {attribute: "cancel-configuring-text", default: "Cancel"},
            personalLayerText: {attribute: "personal-layer-text", default: "Personal"},
            viewProfileLabel: {attribute: "view-profile-label", default: "View"},
            addViewText: {attribute: "add-view-text", default: "Add a view"},
            newViewText: {attribute: "new-view-text", default: "New view"},
            deleteViewText: {attribute: "delete-view-text", default: "Remove the view"},
            lastSharedViewText: {attribute: "last-shared-view-text", default: "The only view everyone has"},
            sharedLayerText: {attribute: "shared-layer-text", default: "Everyone's"},
            widthText: {attribute: "width-text", default: "Full width"},
            fieldLabelText: {attribute: "field-label-text", default: "Name"},
            sectionIconText: {attribute: "section-icon-text", default: "Section glyph"},
            sectionIcons: {attribute: "section-icons", default: ""},
            variantText: {attribute: "variant-text", default: "Template"},
            hintText: {attribute: "hint-text", default: "Hint"},
            hiddenText: {attribute: "hidden-text", default: "Hide"},
            configureHintText: {
                attribute: "configure-hint-text",
                default: "Drag fields between groups and onto a section on the left. Applied at once.",
            },
            configureHintNarrowText: {
                attribute: "configure-hint-narrow-text",
                default: "Drag fields between groups. Applied at once.",
            },
            fieldSettingsText: {attribute: "field-settings-text", default: "Field settings"},
            shownText: {attribute: "shown-text", default: "Shown"},
            showRareText: {attribute: "show-rare-text", default: "Show rare fields"},
            hideRareText: {attribute: "hide-rare-text", default: "Hide rare fields"},
            rareText: {attribute: "rare-text", default: "rare"},
            unplacedTitle: {attribute: "unplaced-title", default: "Not placed"},
            moveUpText: {attribute: "move-up-text", default: "Move up"},
            moveDownText: {attribute: "move-down-text", default: "Move down"},
            addFieldText: {attribute: "add-field-text", default: "Add a field"},
            inThisGroupText: {attribute: "in-this-group-text", default: "In this area"},
            renameText: {attribute: "rename-text", default: "Rename"},
            saveNameText: {attribute: "save-name-text", default: "Save the name"},
            cancelNameText: {attribute: "cancel-name-text", default: "Leave the name"},
            removeFieldText: {attribute: "remove-field-text", default: "Remove from this area"},
            removeGroupText: {attribute: "remove-group-text", default: "Remove this area"},
            removeSectionText: {attribute: "remove-section-text", default: "Remove this section"},
            addGroupText: {attribute: "add-group-text", default: "Add an area"},
            addSectionText: {attribute: "add-section-text", default: "Add a section"},
            newGroupTitle: {attribute: "new-group-title", default: "New area"},
            newSectionTitle: {attribute: "new-section-title", default: "New section"},
            noMatchText: {attribute: "no-match-text", default: "Nothing matches"},
            unplacedHintText: {
                attribute: "unplaced-hint-text",
                default: "Fields this view does not show. Drag one into a group to place it, or drag a field here to take it out.",
            },
            viewConflictText: {attribute: "view-conflict-text", default: "The view changed and was read again"},
            viewDeniedText: {attribute: "view-denied-text", default: "You may not change this layer"},
            backLabel: {attribute: "back-label", default: "Back"},
            collectionLabel: {attribute: "collection-label", default: ""},
            collectionIcon: {attribute: "collection-icon", default: ""},
            favourite: {type: Boolean, default: false},
            favouriteLabel: {attribute: "favourite-label", default: "Favourite"},
            menuLabel: {attribute: "menu-label", default: "More"},
            inheritedText: {attribute: "inherited-text", default: "by default"},
        };
    }

    constructor() {
        super();
        this.hostPort = null;
        // What the host last answered with, held for rendering only. Never written
        // to and never the source of a save: a save sends the fields the person
        // changed against the revision the host gave, and the host answers with
        // the object as it now is.
        this.record = null;
        this.sections = [];
        this.selectedSection = null;
        // Which name is being typed, while it is being typed. A rename is not
        // written until it is confirmed, so an area keeps its name while a
        // person is still deciding on another.
        this.renaming = null;
        // Whether a new view's name is being typed. A view is a host record, so
        // it is made only once it has a name, never as a placeholder to rename.
        this.namingView = false;
        // What the arrangement was when the mode was entered, and whether a
        // reset has been asked for and is waiting to be confirmed.
        this.arrangementEntered = null;
        this.resetAsked = false;
        this.epoch = 0;
        // The client key of the save being made (port 1.24.0, js/client-key.js):
        // the same values pressed again after a lost answer go with the same key,
        // and a press while the same save is on its way sends nothing.
        this.saveKeys = new SaveKeys();
        // Reading by group (port 1.15.0, capability group-load): the revision of
        // the record each group's fields were read at. A group read at another
        // revision than the record's now is read again the next time it is shown;
        // the record has one revision, never one per group.
        this.groupReads = new Map();
        this.groupsReading = new Set();
        // A group refused as unknown-group, by the revision it was refused at:
        // the arrangement is read again once for it, and an arrangement that
        // still names it does not make the panel ask again at that revision.
        this.groupsRefused = new Map();
        // The record record.create answered whole, until its own read answers.
        this._madeRecord = null;
        this.groupEpoch = 0;
        this.message = "";
        // Which group is open, and what has been changed in it. Only changed
        // fields are held: a save carries what was touched and nothing else, so it
        // cannot overwrite a field somebody else saved meanwhile.
        this.editing = null;
        this.changed = new Map();
        // What the entries belong to: one record, one edit of it. A field is
        // drawn for it (drawnFor) and writes into no other; closed between
        // another record-id and the record it names.
        this._entries = {};
        this._entriesOpen = true;
        // How many times another record was asked for: what was begun for one
        // (a delete, its question) is not finished over the next.
        this._recordTurn = 0;
        this.errors = new Map();
        // What is wrong with an entry a field control reports it cannot write
        // yet (inputErrors). The view's own, so a host's refusal does not
        // replace them; a save waits until they are put right.
        this.inputErrors = new Map();
        // What a field said of a text that is gone with its control and could not be given
        // back to it (a date is, FieldAsking): its words stay under the value shown and hold nothing (_forgetWords).
        this.goneWords = new Map();
        // The keys of inputErrors a field control reported itself (port 1.16.0:
        // a masked string that does not fill its mask, through the renderer
        // set's setFieldError). The control draws that message under itself, so
        // the panel holds the save for it and does not draw it a second time.
        this.controlErrors = new Set();
        // The keys of inputErrors a drawn field was asked for (_askFields),
        // with the control that said it.
        this.askedErrors = this._fieldAsking();
        // The path of the text box typed in and not left yet, and the field an answer
        // found it in, {entries, key, control, path} (_leaveTyped).
        this._typedIn = this._halfTyped = null;
        this._onTyped = (event) => this._heardTyped(event);
        // Another group's «Изменить» pressed over unsaved entries (switchAsk):
        // the group asked for, while the edited one asks to save; and, once
        // Save was answered, the group to open when that save applies.
        this.switchAsk = null;
        this._switchAfterSave = null;
        // The group save on its way: its promise and the entries it carries.
        this._saving = null;
        this._sentEntries = null;
        this._releases = 0;
        this.conflict = null;
        // A save the host will make only once confirmed (port 1.14.0): what it
        // said the save will do and the digest it issued for it, held until the
        // person confirms or goes back to editing. Nothing is written meanwhile,
        // and what was entered stays.
        this.confirmation = null;
        // The reason of the change being edited (C460, R-B; port 1.23.0): how
        // the record takes one (change_reason of the last answer that carried
        // the record), whether the person opened the field, what it holds and
        // what is wrong with it. Kept across a confirmation and a conflict, as
        // the entries are; cleared when a save applies or the edit is left.
        this.changeReason = null;
        this.reasonOpen = false;
        this.reasonText = "";
        this._reasonHeld = "";
        this.reasonError = "";
        // Candidate records for a reference field, per field: the page the host
        // last answered with and the search it was answered for. Held for
        // rendering only, and dropped when the search changes -- a page is not the
        // whole set, so keeping pages across searches would show stale matches.
        this.optionPages = new Map();
        this.optionSearches = new Map();
        // One counter per field, because every reference field in a group is read
        // at the same moment and a single counter kept only the last answer.
        this.optionEpochs = new Map();
        // Files in flight, per field, in the shape sf-file-upload reads. The host
        // stores them and reports what it reports; the component times nothing,
        // because a progress bar over a transfer it does not perform would be a
        // bar that lies.
        this.uploads = new Map();
        this._filesFailed = 0;
        // The save that waits for them, and who is told when one is settled.
        this._filesWait = null;
        this._filesTurns = [];
        this._pressedAs = null;
        // How the arrangement resolved and what this person may change about it,
        // as the host stated it. Absent means the view cannot be configured, and
        // no control that would lead there is drawn.
        this.view = null;
        this.configuring = false;
        // True while this component opened the not-placed bin for a drag, so it
        // can close it again and leave a bin the person opened alone.
        this._openedForDrag = false;
        this.viewTarget = "personal";
        // The layer being edited, as a working copy of what the host sent for it.
        // A layer carries only the entries it decides; the component edits that
        // and writes it back, rather than writing the whole resolved arrangement
        // into it -- a personal layer restating every entry would pin the view and
        // stop any later change to the shared layer from showing through.
        this.layerDraft = null;
        this.entryErrors = new Map();
        // One counter for the view writes, for the same reason the field options
        // have one each: an answer that arrives after the next write began is not
        // about the arrangement on screen.
        this.viewEpoch = 0;
        // Wide until something says otherwise: a first render that assumed a phone
        // would draw the narrow arrangement on a desktop for one frame.
        this.wide = true;
        this.wideMedia = null;
        // On a phone the sections are a list and a section is the next screen.
        // Null is the list; a key is that section's screen.
        this.phoneSection = null;
    }

    // Declaring a prop does not create an accessor for it: `static get props()`
    // tells the template context and the manifest what the component takes, and
    // every component writes the getters it reads itself. Without these,
    // `this.recordId` and `this.collection` were undefined and both intents went
    // to the host with a null record, `this.showRare` was undefined so a rare
    // group never appeared, and `this.conflictText` was undefined so a conflict
    // with no message of its own said nothing at all. Found by the probe; the
    // same family as the raw-props work in the other Framework session, from the
    // other side of the same assumption.
    get recordId() {
        return this.getAttribute("record-id") || "";
    }

    get collection() {
        return this.getAttribute("collection") || "";
    }

    // Another record is asked for and the one before is still drawn: it is read,
    // and nothing of it is written, for the card names the other already.
    get recordOnItsWay() {
        return !this._entriesOpen && Boolean(this.record);
    }

    get showRare() {
        return this._rareDrawn || this.getBooleanAttr("show-rare", false);
    }

    // A record the host answered with and that holds nothing visible is a state
    // of its own: without a word for it the panel is an empty box that reads as
    // something still loading.
    get emptyRecordText() {
        return this.getAttribute("empty-record-text") || pageText(PROPERTY_VIEW_TEXT, "emptyRecordText", this);
    }

    get isEmptyRecord() {
        if (!this.record) return false;
        const sections = this.sections ?? [];
        if (!sections.length) return true;
        return !sections.some((section) => (section.groups ?? []).some(
            (group) => group.kind === "related" || (group.fields ?? []).length > 0));
    }

    get emptyText() {
        return this.getAttribute("empty-text") || pageText(PROPERTY_VIEW_TEXT, "emptyText", this);
    }

    get editText() {
        return this.getAttribute("edit-text") || pageText(PROPERTY_VIEW_TEXT, "editText", this);
    }

    get saveText() {
        return this.getAttribute("save-text") || pageText(PROPERTY_VIEW_TEXT, "saveText", this);
    }

    get cancelText() {
        return this.getAttribute("cancel-text") || pageText(PROPERTY_VIEW_TEXT, "cancelText", this);
    }

    get deleteText() {
        return this.getAttribute("delete-text") || pageText(PROPERTY_VIEW_TEXT, "deleteText", this);
    }

    // What the host allows on the record itself, as it allows it per row in a
    // data view. The component offers nothing the host did not name: a delete
    // the host would refuse is a control that exists to fail.
    // Fields the collection has that this view places in no group. They are not
    // hidden: hiding keeps a field where it is and dims it, while these are out
    // of the arrangement altogether, and only the arranging mode draws them.
    get unplaced() {
        const fields = this.record?.unplaced;
        return Array.isArray(fields) ? fields : [];
    }

    // Taking a field out of every group, and putting one back. A field out of
    // the arrangement is the layer saying its group is nothing, which is what
    // the port means by a null group.
    moveFieldToUnplaced(fieldKey, index) {
        if (!this.configuring || !this.layerDraft) return false;
        let moved = null;
        let fromGroup = null;
        for (const section of this.sections) {
            for (const group of section.groups ?? []) {
                const at = (group.fields ?? []).findIndex((field) => String(field.key) === String(fieldKey));
                if (at >= 0) {
                    fromGroup = group;
                    [moved] = group.fields.splice(at, 1);
                    break;
                }
            }
            if (moved) break;
        }
        if (!moved) return false;
        const into = this.record.unplaced ?? (this.record.unplaced = []);
        const at = Math.max(0, Math.min(Number.isInteger(index) ? index : into.length, into.length));
        into.splice(at, 0, moved);
        this._writeOrder(this.layerDraft.fields, into, {group: null});
        if (fromGroup) this._writeOrder(this.layerDraft.fields, fromGroup.fields ?? [], {group: String(fromGroup.key)});
        this.requestComponentUpdate("view-move");
        return this.saveView();
    }

    get recordActions() {
        const actions = this.record?.actions;
        return Array.isArray(actions) ? actions.map((action) => String(action)) : [];
    }

    // Deleting is the host's, including whether to ask first. The component says
    // it was asked for and closes when the host says it is done; a host that
    // refuses sends its reason and the panel stays open with it on screen.
    //
    // Since port 1.23.0 the host may ask first (refused confirm_required with
    // `confirm`): the card asks in the C39 question window, the reason field
    // in it (owner decision C460), and raises the delete again with the
    // digest and the reason. A record that requires a reason asks in the
    // same window before anything is sent.
    async deleteRecord() {
        if (this.recordOnItsWay || this.mode === "view" || this.mode === "create" || !this.recordActions.includes("record.delete")) return false;
        if (this.reasonRequired) return this._askDelete({summary: "", digest: null, reason: null});
        const answer = await this._raiseDelete({});
        if (!answer) return false;
        const confirm = answer.answer === "refused" && answer.reason === "confirm_required" ? answer.confirm : null;
        if (confirm && typeof confirm.digest === "string" && confirm.digest) {
            return this._askDelete({summary: String(confirm.summary || answer.message || ""), digest: confirm.digest, reason: confirm.reason ?? null});
        }
        return this._deleteAnswered(answer);
    }

    async _raiseDelete({reason = "", confirm = null}) {
        if (this.recordOnItsWay) return null;
        const turn = this._recordTurn;
        const asked = {record_id: this.recordId || null, collection: this.collection || null, revision: this.record?.revision ?? null};
        const answer = await this._raise("record.delete", {
            ...asked,
            ...(reason ? {reason} : {}),
            ...(confirm ? {confirm} : {}),
        });
        // Vocabulary §5 delete; sf-property-view-delete-record follows once (aliases.json).
        this.sfEmit("delete", {...asked, answer: answer?.answer ?? null});
        // Another record stands in the card by now: the answer is not its own,
        // and a delete done closed the card on it.
        return turn === this._recordTurn ? answer : null;
    }

    _deleteAnswered(answer) {
        if (!answer) return false;
        if (answer.answer === "applied") {
            this.closePanel("deleted");
            return true;
        }
        // The person said no to the host's question: nothing to report.
        if (answer.reason === "cancelled") {
            this._setState("ready");
            return false;
        }
        // Given with the state: _setState writes the line, and the words set
        // before it were wiped at once, so no delete ever said why.
        this._setState("ready", String(answer.message || (answer.answer === "unavailable"
            ? pageText(PROPERTY_VIEW_TEXT, "deleteFailedText", this) : answer.reason || this.viewDeniedText)));
        this.requestComponentUpdate("delete-refused");
        return false;
    }

    // The C39 question window of a delete (owner decision C460, study
    // 2026-12-04 §8; ported from the View set's sf-view-properties 1.39): sf-modal size="question" with sf-confirm
    // appearance="window", «Удалить запись «…»?» its heading, the host's
    // words on the plate, the reason field in the options, the red
    // «Удалить» first and the focus on «Отмена». A press holds the window
    // (pending, the field read-only) until the host answers: applied closes
    // it and the card; a refusal for the reason keeps it with the host's
    // words under the field; a new confirmation is asked in the same window.
    async _askDelete({summary = "", digest = null, reason = null}) {
        const turn = this._recordTurn;
        const registry = globalThis.customElements;
        await this._ensureTags(["sf-modal", "sf-confirm", "sf-input-textarea"]);
        // Asked about the record before: with another one in the card there is
        // no question, and one on screen closes (_dropEntries).
        if (turn !== this._recordTurn) return false;
        if (!registry?.get?.("sf-modal") || !registry?.get?.("sf-confirm")) {
            this.message = this.viewDeniedText;
            this.requestComponentUpdate("delete-refused");
            return false;
        }
        const word = (key) => pageText(PROPERTY_VIEW_TEXT, key, this);
        const record = String(this.panelLabel || this.record?.label || this.recordId || "");
        let rule = reason && reason.offered === true ? {...reason} : (this.reasonOffered ? (this.changeReason ?? {required: false}) : null);
        let current = digest;
        const question = word("deleteQuestionText").replace("{record}", record);
        const modal = document.createElement("sf-modal");
        modal.setAttribute("heading", question);
        modal.setAttribute("size", "question");
        modal.className = "sf-property-view-delete-window";
        const lang = this.closest("[lang]")?.getAttribute("lang");
        if (lang) modal.setAttribute("lang", lang);
        const dir = this.closest("[dir]")?.getAttribute("dir");
        if (dir) modal.setAttribute("dir", dir);
        const ask = document.createElement("sf-confirm");
        ask.slot = "content";
        ask.setAttribute("appearance", "window");
        ask.setAttribute("status", "danger");
        ask.setAttribute("question", question);
        ask.setAttribute("confirm-id", `delete-${this.recordId ?? ""}`);
        ask.setAttribute("accept-text", word("deleteText"));
        const description = document.createElement("p");
        description.slot = "description";
        const describe = (text) => {
            description.textContent = text;
            if (text && !description.isConnected) ask.prepend(description);
            if (!text) description.remove();
        };
        describe(summary);
        let input = null;
        let inputLimit = REASON_LIMIT;
        const drawField = () => {
            if (!rule) {
                input?.parentElement?.remove();
                input = null;
                return;
            }
            if (!input) {
                const options = document.createElement("div");
                options.slot = "options";
                input = document.createElement("sf-input-textarea");
                input.dataset.reason = "delete";
                input.setAttribute("name", "reason");
                input.addEventListener("input", () => {
                    input.removeAttribute("invalid");
                    input.removeAttribute("error-message");
                });
                options.append(input);
                ask.append(options);
            }
            input.setAttribute("label", word("reasonText"));
            input.setAttribute("hint", typeof rule.hint === "string" && rule.hint.trim() ? rule.hint : word("reasonHintText"));
            const limit = Number.isInteger(Number(rule.max_length)) && rule.max_length >= 1 && rule.max_length <= REASON_LIMIT ? Number(rule.max_length) : REASON_LIMIT;
            input.setAttribute("maxlength", String(limit));
            input.toggleAttribute("required", rule.required === true);
            inputLimit = limit;
        };
        drawField();
        modal.append(ask);
        document.body.append(modal);
        this._deleteWindow = modal;
        const fieldError = (message) => {
            if (!input) return;
            input.setAttribute("error-message", message);
            input.setAttribute("invalid", "");
            requestAnimationFrame(() => (input.querySelector("textarea") ?? input).focus?.());
        };
        const reasonOf = () => String(input?.value ?? "").replace(/\r\n?/gu, "\n").replace(REASON_CONTROLS, "").trim();
        return new Promise((resolve) => {
            let settled = false;
            const finish = (deleted) => {
                if (settled) return;
                settled = true;
                setTimeout(() => modal.remove(), 400);
                resolve(deleted);
                if (deleted) this.closePanel("deleted");
            };
            modal.addEventListener("sf-modal-closed", () => finish(false));
            ask.addEventListener("sf-confirm-answer", async (event) => {
                if (event.target !== ask) return;
                if (!event.detail?.accepted) return;
                if (turn !== this._recordTurn) {
                    event.preventDefault();
                    modal.close?.();
                    finish(false);
                    return;
                }
                const text = reasonOf();
                if (input && text.length > inputLimit) {
                    event.preventDefault();
                    fieldError(word("reasonTooLongText").replace("{n}", String(inputLimit)));
                    return;
                }
                if (input && rule?.required === true && !text) {
                    event.preventDefault();
                    fieldError(word("reasonDeleteRequiredText"));
                    return;
                }
                input?.setAttribute("readonly", "");
                const answer = await this._raiseDelete({reason: input ? text : "", confirm: current});
                input?.removeAttribute("readonly");
                if (!answer) {
                    ask.state = "open";
                    return;
                }
                if (answer.answer === "applied") {
                    ask.state = "accepted";
                    modal.close?.();
                    finish(true);
                    return;
                }
                const again = answer.answer === "refused" && answer.reason === "confirm_required" ? answer.confirm : null;
                if (again && typeof again.digest === "string" && again.digest) {
                    // Something moved: the person confirms what will happen now.
                    current = again.digest;
                    describe(String(again.summary || answer.message || ""));
                    if (again.reason?.offered === true) rule = {...again.reason};
                    drawField();
                    ask.state = "open";
                    return;
                }
                if (answer.answer === "refused" && ["reason_required", "reason_invalid"].includes(answer.reason)) {
                    if (!input) {
                        rule = {required: answer.reason === "reason_required"};
                        drawField();
                    }
                    ask.state = "open";
                    fieldError(answer.message || word(answer.reason === "reason_required" ? "reasonDeleteRequiredText" : "reasonInvalidText"));
                    return;
                }
                ask.state = "declined";
                modal.close?.();
                finish(false);
                this._deleteAnswered(answer);
            });
            // Closed before it was ever open says nothing: it is not opened then.
            requestAnimationFrame(() => (turn === this._recordTurn ? modal.open?.() : finish(false)));
        });
    }

    get changedText() {
        return this.getAttribute("changed-text") || pageText(PROPERTY_VIEW_TEXT, "changedText", this);
    }

    get errorsText() {
        return this.getAttribute("errors-text") || pageText(PROPERTY_VIEW_TEXT, "errorsText", this);
    }

    get conflictText() {
        return this.getAttribute("conflict-text") || pageText(PROPERTY_VIEW_TEXT, "conflictText", this);
    }

    get sectionsAs() {
        return this.getEnumAttr("sections-as", ["list", "tabs"], "list");
    }

    get sectionsLabel() {
        return this.getAttribute("sections-label") || pageText(PROPERTY_VIEW_TEXT, "sectionsLabel", this);
    }

    // A panel is a drawer over the page; `full` (the record as the page,
    // stand 24's record panel) draws it in place instead.
    get panel() {
        return this.getBooleanAttr("panel", false) && !this.full;
    }

    get full() {
        return this.getBooleanAttr("full", false);
    }

    set full(value) {
        this.toggleAttribute("full", Boolean(value));
    }

    // A panel shows while its element is not hidden and not closed by `open`
    // (simai/ui-pro#4; standard 1.3.8 §7.2.2, §19): a page or an assembly
    // closes it by `hidden` or open=false and brings it back by the same.
    get panelOpen() {
        return this.panel && !this.hidden && this.getAttribute("open") !== "false";
    }

    // The drawer opens and closes with it and takes the panel on and off the
    // layer stack; there is nothing to register here.
    syncPanelOpen() {
        if (this.panel && !this.panelOpen) this._reasonHeld = "";
        this.requestComponentUpdate("panel-open");
    }

    // ---------- the manifest's values (§4) ----------

    get revision() {
        return this.record?.revision === undefined || this.record?.revision === null ? "" : String(this.record.revision);
    }

    get section() {
        return this.selectedSection ?? "";
    }

    get panelSize() {
        return this.getAttribute("panel-size") || "1";
    }

    get panelLabel() {
        return this.getAttribute("panel-label") || "";
    }

    get panelWidth() {
        return this.getAttribute("panel-width") || "";
    }

    get size() {
        return this.getAttribute("size") === "1/2" ? "1/2" : "1";
    }

    // The size written on the controls the panel draws: the host's own when it
    // has one, none when it has not, so page density moves them with the page
    // (C22), as sf-view and sf-view-table do since view 1.6.0. With size 1
    // written on them they stayed 40 under compact density beside the page's
    // 32. `size` still chooses the panel's own type steps (1/2 or 1).
    get controlSize() {
        const size = this.getAttribute("size");
        return size === "1/2" || size === "1" ? size : null;
    }

    get mode() {
        const value = this.getAttribute("mode");
        return MODES.includes(value) ? value : "auto";
    }

    // Whether this person may change the fields. A view surface never offers
    // it; since port 1.12.0 the host says so with record.edit among the
    // record's actions, and a reader is sent none. A host on an earlier port
    // never sent it, and for it a group is editable unless it says otherwise.
    get mayEdit() {
        if (this.mode === "view") return false;
        if (this.mode === "create") return true;
        if (!versionAtLeast(this.hostPort?.version, "1.12.0")) return true;
        return this.recordActions.includes("record.edit");
    }

    // Every group open at once: a full edit page, or a create.
    get openAll() {
        // The save of a group after a wait is that group's, whatever the mode is by then (_saveAs).
        if (this._pressedAs === "group") return false;
        return this.mode === "create" || (this.mode === "edit" && this.mayEdit);
    }

    // Which save a press makes now: the create, the whole record or one group, and of
    // which record.
    _saveKind() {
        const create = this._pressedAs ? this._pressedAs === "create" : this.mode === "create";
        const at = this.openAll ? null : this.editing;
        return JSON.stringify([create ? "create" : at ? [at.section, at.group] : "save", this.recordId || null]);
    }

    // The host's question is about the save it was asked over. Where the page turned the
    // card to something else, it is not asked and confirms nothing; back there it stands.
    get confirmation() {
        const asked = this._confirmation;
        return asked && asked.of === this._saveKind() ? asked : null;
    }

    set confirmation(asked) {
        this._confirmation = asked;
    }

    // What the drawer is told to be. `size` is a ladder and its widest step short
    // of full measured 391px on a consumer's screen, which is too narrow for two
    // columns -- labels wrapped and a record title broke over three lines. `width`
    // is a declared input on sf-drawer, so a consumer can ask for 40rem and get
    // it. A deeper window in the stack is a step narrower than whatever the base
    // is, so the one below shows along its leading edge.
    // The width a consumer asked for, and nothing else. A stacked panel used to be
    // narrowed from it here, by a step this component counted itself -- interim
    // work while sf-drawer had no way to express a stack. It does now: the drawer
    // insets each window by depth times `stack-offset` and keeps its width, so a
    // stack four deep no longer ends in a sliver. The two interim mechanisms this
    // replaced had drifted apart from each other as well -- the width subtracted a
    // space-5 step while the panel margin drew a space-4 one, so the window moved
    // one distance and shrank by another.
    //
    // A section list is added to the panel rather than taken out of it (owner,
    // 2026-10-07): the fields keep the width the consumer asked for and the
    // window grows by the column beside them. Taken out, a 40rem panel showing
    // sections gave its fields 26rem and the two-column arrangement collapsed --
    // the same record looked narrower for having more in it.
    //
    // Never wider than the window less the strip of controls beside it: the
    // close, copy-link and open-full controls stand on the drawer's edge,
    // outside the panel's inline start, and the drawer places them a step
    // beyond the panel's width without looking at the window. The cap used to
    // be the window less space-4 (32px at the default root size) while the
    // strip takes a control and a step on each side (64px), so in a frame
    // under ~1024px the controls stood half off the screen (docs review,
    // round 4, 2026-10-20). The cap holds for every width, not only for one
    // grown by the rail: a consumer's own panel-width meets the same edge.
    //
    // Since sf-drawer 1.20.0 the column of sections is not in this width: it
    // is the drawer's aside-width (drawerAside), added on top of the step or
    // of the width a consumer asked for (DEV decision msg-6aead3f3). A width
    // of the consumer's own is off the drawer's ladder, and the drawer says so
    // once in the console; without one the panel is the ladder step.
    get drawerWidth() {
        const width = this.panelWidth;
        if (!width) return null;
        if (!this.wide) return width;
        // Never wider than the window: a 40rem panel ran past the left edge
        // (owner, 2026-10-14).
        return `min(${width}, calc(100vw - ${this.edgeRoom}))`;
    }

    // The rail is drawn while the view is arranged even with one section,
    // because that is where a second one is made.
    get railWanted() {
        return this.sectionsAs === "list" && ((this.sections ?? []).length >= 2 || this.configuring);
    }

    // The column of sections the drawer adds on top of the step (aside-width).
    // A panel on the whole screen and a phone's panel add nothing.
    get drawerAside() {
        if (!this.wide || this.panelSize === "full") return null;
        return this.railWanted && this.sectionsLayout === "column" ? SECTIONS_ASIDE : null;
    }

    // Where the sections stand: a column beside the fields, or tabs on top. A
    // panel below the whole screen keeps the column while the step and the
    // column stay within 60 percent of the window; past that the sections are
    // tabs and the panel is the plain step (DEV decision msg-6aead3f3). While
    // the view is arranged the column stays: it is where sections are dragged
    // and made. A column of sections is a tree, never a folded row of tabs
    // (VR11-1: the view set's column was sf-tabs and folded inside the panel).
    get sectionsLayout() {
        if (this.sectionsAs !== "list") return "tabs";
        if (!this.panel || !this.wide || this.panelSize === "full" || this.configuring) return "column";
        return this.sectionColumnFits ? "column" : "tabs";
    }

    get sectionColumnFits() {
        const width = this._widenedPanelWidth();
        const room = globalThis.innerWidth || 0;
        return !(width > 0 && room > 0 && width > room * COLUMN_WINDOW_SHARE);
    }

    // The step (or the consumer's width) and the column in px, measured once
    // per window width, step and density: both are text measures, so they move
    // with the body text size.
    _widenedPanelWidth() {
        const doc = this.ownerDocument;
        if (!doc?.body) return 0;
        const step = this.panelWidth || PANEL_STEP[this.panelSize] || PANEL_STEP["1"];
        const key = `${globalThis.innerWidth}|${step}|${doc.documentElement.getAttribute("data-sf-density") ?? ""}`;
        if (this._widenedWidth?.key === key) return this._widenedWidth.value;
        const probe = doc.createElement("div");
        probe.setAttribute("aria-hidden", "true");
        probe.style.cssText = `position: absolute; visibility: hidden; pointer-events: none; inset-block-start: 0; inset-inline-start: 0; inline-size: calc(${step} + ${SECTIONS_ASIDE});`;
        doc.body.append(probe);
        const value = probe.getBoundingClientRect().width;
        probe.remove();
        this._widenedWidth = {key, value};
        return value;
    }

    // One edge control: an sf-button-icon of the panel's size is its text
    // height and the ladder's padding on each side, the same sum the button
    // draws itself with (40px at size 1 on a desktop, 36px on a phone).
    get edgeControlWidth() {
        const step = this.size === "1/2" ? "1\\/2" : "1";
        return `calc(var(--sf-text-height-${step}) + 2 * var(--sf-ui-${step}--space-y-tightness-default))`;
    }

    // What the strip beside a wide panel takes from the window: the drawer's
    // step between the panel and the strip (space-1/2), one control, and the
    // same step again to the window's edge.
    get edgeRoom() {
        return `calc(${this.edgeControlWidth} + 2 * var(--sf-space-1\\/2))`;
    }

    // How many controls the strip carries: close always, copy-link with an
    // address, open-full when the host can open the record as a page.
    get edgeControlCount() {
        return 1 + (this.address ? 1 : 0) + (this.canOpenFullPage ? 1 : 0);
    }

    get closeLabel() {
        return this.getAttribute("close-label") || pageText(PROPERTY_VIEW_TEXT, "closeLabel", this);
    }

    get linkCopiedLabel() {
        return this.getAttribute("link-copied-label") || pageText(PROPERTY_VIEW_TEXT, "linkCopiedLabel", this);
    }

    get copyLinkLabel() {
        return this.getAttribute("copy-link-label") || pageText(PROPERTY_VIEW_TEXT, "copyLinkLabel", this);
    }

    get configureText() {
        return this.getAttribute("configure-text") || pageText(PROPERTY_VIEW_TEXT, "configureText", this);
    }

    get resetViewAskText() {
        return this.getAttribute("reset-view-ask-text") || pageText(PROPERTY_VIEW_TEXT, "resetViewAskText", this);
    }

    get cancelConfiguringText() {
        return this.getAttribute("cancel-configuring-text") || pageText(PROPERTY_VIEW_TEXT, "cancelConfiguringText", this);
    }

    get doneConfiguringText() {
        return this.getAttribute("done-configuring-text") || pageText(PROPERTY_VIEW_TEXT, "doneConfiguringText", this);
    }

    get resetViewText() {
        return this.getAttribute("reset-view-text") || pageText(PROPERTY_VIEW_TEXT, "resetViewText", this);
    }

    get addViewText() {
        return this.getAttribute("add-view-text") || pageText(PROPERTY_VIEW_TEXT, "addViewText", this);
    }

    get newViewText() {
        return this.getAttribute("new-view-text") || pageText(PROPERTY_VIEW_TEXT, "newViewText", this);
    }

    get deleteViewText() {
        return this.getAttribute("delete-view-text") || pageText(PROPERTY_VIEW_TEXT, "deleteViewText", this);
    }

    get lastSharedViewText() {
        return this.getAttribute("last-shared-view-text") || pageText(PROPERTY_VIEW_TEXT, "lastSharedViewText", this);
    }

    get viewProfileLabel() {
        return this.getAttribute("view-profile-label") || pageText(PROPERTY_VIEW_TEXT, "viewProfileLabel", this);
    }

    get personalLayerText() {
        return this.getAttribute("personal-layer-text") || pageText(PROPERTY_VIEW_TEXT, "personalLayerText", this);
    }

    get sharedLayerText() {
        return this.getAttribute("shared-layer-text") || pageText(PROPERTY_VIEW_TEXT, "sharedLayerText", this);
    }

    get widthText() {
        return this.getAttribute("width-text") || pageText(PROPERTY_VIEW_TEXT, "widthText", this);
    }

    get variantText() {
        return this.getAttribute("variant-text") || pageText(PROPERTY_VIEW_TEXT, "variantText", this);
    }

    get hintText() {
        return this.getAttribute("hint-text") || pageText(PROPERTY_VIEW_TEXT, "hintText", this);
    }

    get hiddenText() {
        return this.getAttribute("hidden-text") || pageText(PROPERTY_VIEW_TEXT, "hiddenText", this);
    }

    get configureHintText() {
        return this.getAttribute("configure-hint-text")
            || pageText(PROPERTY_VIEW_TEXT, "configureHintText", this);
    }

    // On a narrow panel the section list is a screen of its own, so a field has
    // nowhere beside the fields to be dropped. The wide sentence names the list
    // on the left, and saying that where there is no list promises something a
    // person cannot do.
    get configureHintNarrowText() {
        return this.getAttribute("configure-hint-narrow-text")
            || pageText(PROPERTY_VIEW_TEXT, "configureHintNarrowText", this);
    }

    get fieldSettingsText() {
        return this.getAttribute("field-settings-text") || pageText(PROPERTY_VIEW_TEXT, "fieldSettingsText", this);
    }

    get shownText() {
        return this.getAttribute("shown-text") || pageText(PROPERTY_VIEW_TEXT, "shownText", this);
    }

    get showRareText() {
        return this.getAttribute("show-rare-text") || pageText(PROPERTY_VIEW_TEXT, "showRareText", this);
    }

    get hideRareText() {
        return this.getAttribute("hide-rare-text") || pageText(PROPERTY_VIEW_TEXT, "hideRareText", this);
    }

    get rareText() {
        return this.getAttribute("rare-text") || pageText(PROPERTY_VIEW_TEXT, "rareText", this);
    }

    get unplacedTitle() {
        return this.getAttribute("unplaced-title") || pageText(PROPERTY_VIEW_TEXT, "unplacedTitle", this);
    }

    get moveUpText() {
        return this.getAttribute("move-up-text") || pageText(PROPERTY_VIEW_TEXT, "moveUpText", this);
    }

    get moveDownText() {
        return this.getAttribute("move-down-text") || pageText(PROPERTY_VIEW_TEXT, "moveDownText", this);
    }

    get addFieldText() {
        return this.getAttribute("add-field-text") || pageText(PROPERTY_VIEW_TEXT, "addFieldText", this);
    }

    get renameText() {
        return this.getAttribute("rename-text") || pageText(PROPERTY_VIEW_TEXT, "renameText", this);
    }

    get saveNameText() {
        return this.getAttribute("save-name-text") || pageText(PROPERTY_VIEW_TEXT, "saveNameText", this);
    }

    get cancelNameText() {
        return this.getAttribute("cancel-name-text") || pageText(PROPERTY_VIEW_TEXT, "cancelNameText", this);
    }

    get removeFieldText() {
        return this.getAttribute("remove-field-text") || pageText(PROPERTY_VIEW_TEXT, "removeFieldText", this);
    }

    get removeGroupText() {
        return this.getAttribute("remove-group-text") || pageText(PROPERTY_VIEW_TEXT, "removeGroupText", this);
    }

    get removeSectionText() {
        return this.getAttribute("remove-section-text") || pageText(PROPERTY_VIEW_TEXT, "removeSectionText", this);
    }

    get addGroupText() {
        return this.getAttribute("add-group-text") || pageText(PROPERTY_VIEW_TEXT, "addGroupText", this);
    }

    get addSectionText() {
        return this.getAttribute("add-section-text") || pageText(PROPERTY_VIEW_TEXT, "addSectionText", this);
    }

    get newGroupTitle() {
        return this.getAttribute("new-group-title") || pageText(PROPERTY_VIEW_TEXT, "newGroupTitle", this);
    }

    get newSectionTitle() {
        return this.getAttribute("new-section-title") || pageText(PROPERTY_VIEW_TEXT, "newSectionTitle", this);
    }

    get sectionIconText() {
        return this.getAttribute("section-icon-text") || pageText(PROPERTY_VIEW_TEXT, "sectionIconText", this);
    }

    get fieldLabelText() {
        return this.getAttribute("field-label-text") || pageText(PROPERTY_VIEW_TEXT, "fieldLabelText", this);
    }

    get inThisGroupText() {
        return this.getAttribute("in-this-group-text") || pageText(PROPERTY_VIEW_TEXT, "inThisGroupText", this);
    }

    get noMatchText() {
        return this.getAttribute("no-match-text") || pageText(PROPERTY_VIEW_TEXT, "noMatchText", this);
    }

    // Where a group stands among the groups a person can see, and how many there
    // are, so the control that moves it knows when it has nowhere to go.
    get currentGroups() {
        const section = (this.sections ?? []).find((part) => String(part.key) === this.selectedSection)
            ?? (this.sections ?? [])[0] ?? null;
        return section?.groups ?? [];
    }

    groupAt(groupKey) {
        return this.currentGroups.findIndex((group) => String(group.key) === String(groupKey));
    }

    get groupCount() {
        return this.currentGroups.length;
    }

    // Moving a group one step, for a person who would rather press than drag --
    // and for anyone who cannot drag at all.
    moveGroupBy(groupKey, step) {
        const at = this.groupAt(groupKey);
        if (at < 0) return false;
        const to = at + step;
        if (to < 0 || to >= this.groupCount) return false;
        const section = (this.sections ?? []).find((part) => String(part.key) === this.selectedSection)
            ?? (this.sections ?? [])[0] ?? null;
        if (!section) return false;
        return this.moveGroup(groupKey, String(section.key), to);
    }

    // Every field this group could hold, with the ones it holds already marked.
    // A collection can have hundreds, so what a person needs is to find one and
    // tick it -- and the ticked set is exactly what this area shows, which makes
    // unticking the way a field leaves it.
    //
    // Where a field lives now is said once, as a heading over the stretch of
    // list that comes from there, rather than after every name in it: written
    // into the row, the area's name was repeated on every line and pushed the
    // name it mattered for off the end.
    //
    // The order and the headings are a snapshot taken when the list opens.
    // Ticking a field moves it into this area, so a live grouping would move the
    // row out from under the pointer at the moment it was pressed -- and a list
    // that rearranges itself as you tick is a list nobody can tick twice.
    fieldChoices(groupKey) {
        const key = String(groupKey);
        const session = this._addSession?.group === key
            ? this._addSession
            : this._buildAddSession(key);
        const here = new Set();
        for (const field of this._locateGroup(key)?.group?.fields ?? []) here.add(String(field.key));

        const search = this.addSearch.trim().toLowerCase();
        const options = [];
        for (const entry of session.order) {
            if (search && !entry.label.toLowerCase().includes(search)
                && !entry.key.toLowerCase().includes(search)) continue;
            options.push({...entry, selected: here.has(entry.key)});
        }
        return options;
    }

    _buildAddSession(groupKey) {
        const key = String(groupKey);
        const order = [];
        const seen = new Set();
        const take = (field, from) => {
            const fieldKey = String(field.key);
            if (seen.has(fieldKey)) return;
            seen.add(fieldKey);
            order.push({key: fieldKey, label: String(field.label ?? field.key), group: from});
        };

        for (const field of this._locateGroup(key)?.group?.fields ?? []) take(field, this.inThisGroupText);
        for (const field of this.unplaced ?? []) take(field, this.unplacedTitle);
        for (const section of this.sections ?? []) {
            for (const group of section.groups ?? []) {
                if (String(group.key) === key || group.kind === "related") continue;
                const from = String(group.label ?? group.key);
                for (const field of group.fields ?? []) take(field, from);
            }
        }
        return {group: key, order};
    }

    // The list opens on a snapshot of where every field is, and forgets it when
    // it closes, so the next opening is read against what the arrangement became.
    startAddSession(groupKey) {
        this._addSearch = "";
        this._addSession = this._buildAddSession(groupKey);
        this.requestComponentUpdate("add-session");
        return this._addSession;
    }

    endAddSession() {
        this._addSession = null;
        this._addSearch = "";
        this.requestComponentUpdate("add-session");
    }

    get addSearch() {
        return this._addSearch ?? "";
    }

    setAddSearch(value) {
        this._addSearch = String(value ?? "");
        this.requestComponentUpdate("add-search");
        return this._addSearch;
    }

    // Ticking places the field here; unticking takes it out of every area, which
    // is where a field goes when it belongs to none.
    toggleFieldInGroup(fieldKey, groupKey, wanted) {
        return wanted
            ? this.moveField(fieldKey, groupKey, Number.MAX_SAFE_INTEGER)
            : this.moveFieldToUnplaced(fieldKey);
    }

    get unplacedHintText() {
        return this.getAttribute("unplaced-hint-text") || pageText(PROPERTY_VIEW_TEXT, "unplacedHintText", this);
    }

    get viewConflictText() {
        return this.getAttribute("view-conflict-text") || pageText(PROPERTY_VIEW_TEXT, "viewConflictText", this);
    }

    // The head's own words. The port carries a collection *key* and no record
    // title, icon or favourite state, and the port is fixed at 1.7.0 for this
    // work -- so these are the component's inputs, set by the host the way
    // `panel-label` and `panel-width` already are, rather than a port change.
    get collectionLabel() {
        return this.getAttribute("collection-label") || "";
    }

    get collectionIcon() {
        return this.getAttribute("collection-icon") || "";
    }

    get favourite() {
        return this.hasAttribute("favourite");
    }

    // The favourite star's look (C393, DEV msg-975e95fe): the Framework's
    // toggle where sf-button-icon declares it (1.14.0), read from its own
    // interface as sf-header-page does; until it is defined, the former ghost
    // star filled when on, drawn again once it is.
    starLook() {
        const Button = globalThis.customElements?.get?.("sf-button-icon");
        if (!Button) {
            if (!this._starLookWait && globalThis.customElements?.whenDefined) {
                this._starLookWait = globalThis.customElements.whenDefined("sf-button-icon").then(() => this.requestComponentUpdate("star-look"));
            }
            return null;
        }
        const values = Button.sfInterface?.settings?.appearance?.values;
        return Array.isArray(values) && values.includes("toggle") ? "toggle" : null;
    }

    get favouriteLabel() {
        return this.getAttribute("favourite-label") || pageText(PROPERTY_VIEW_TEXT, "favouriteLabel", this);
    }

    get menuLabel() {
        return this.getAttribute("menu-label") || pageText(PROPERTY_VIEW_TEXT, "menuLabel", this);
    }

    // What a value inherited from somewhere else is marked with. The prototype
    // writes «по умолчанию» beside it, so a person can see that the record has not
    // decided this and that changing the source will change it here.
    get inheritedText() {
        return this.getAttribute("inherited-text") || pageText(PROPERTY_VIEW_TEXT, "inheritedText", this);
    }

    // The star answers the press at once and reports it. Storing a favourite is
    // the host's, and a host that refuses sets the attribute back -- but a star
    // that does nothing until an answer arrives reads as a control that is
    // broken, which is what it read as on the stand.
    toggleFavourite() {
        if (this.recordOnItsWay) return false;
        const next = !this.favourite;
        this.toggleAttribute("favourite", next);
        this.requestComponentUpdate("favourite");
        this.dispatchEvent(new CustomEvent("sf-view-properties-favourite", {
            bubbles: true,
            composed: true,
            detail: {record_id: this.recordId || null, collection: this.collection || null, favourite: next},
        }));
        return true;
    }

    // The «⋯» menu: what belongs to the view rather than to the record. Configure
    // and reset live here, as the mockup has them, so the panel head carries one
    // control instead of a row of words.
    get panelMenuItems() {
        const items = [];
        if (this.canConfigureView && !this.configuring) {
            items.push({id: "configure", name: this.configureText, icon: "tune"});
        }
        // Resetting is not offered here while the view is being arranged: the
        // bar at the foot carries «Сбросить» with a confirmation beside the
        // other two answers, and the same act behind a «⋯» as well is the same
        // destruction reachable two ways, one of them quietly (owner,
        // 2026-10-08).
        if (this.hasRare) {
            items.push({
                id: "show-rare",
                name: this.showRare ? this.hideRareText : this.showRareText,
                icon: this.showRare ? "unfold_less" : "unfold_more",
            });
        }
        return items;
    }

    // ─── the standard menu (owner, 2026-10-12) ──────────────────────────────
    // The «⋯» and the view chooser open the Framework's standard menu: one
    // sf-menu-context beside the page, filled for whichever control asked.
    async openStandardMenu(anchor, {label, entries, select, align = "end"}) {
        if (!(anchor instanceof Element)) return null;
        // The panel did not draw a menu before, so its rule does not fetch one;
        // the Loader is asked for it the first time it is wanted.
        await globalThis.SF?.Loader?.ensure?.(["sf-menu-context"]);
        let menu = this._standardMenu;
        if (!menu?.isConnected) {
            menu = document.createElement("sf-menu-context");
            menu.setAttribute("popup", "");
            menu.dataset.sfPropertyViewMenu = "";
            menu.addEventListener("sf-menu-context-select", (event) => this._standardMenuSelect?.(event.detail?.id));
            (this.closest("dialog[open]") || document.body).append(menu);
            this._standardMenu = menu;
        }
        if (menu.isOpen && this._standardMenuAnchor === anchor) {
            menu.close();
            return null;
        }
        menu.setAttribute("aria-label", label ?? "");
        menu.entries = entries;
        this._standardMenuSelect = select;
        this._standardMenuAnchor = anchor;
        return menu.openFor(anchor, {align});
    }

    // The views as radio rows: which one is in use, and whose it is.
    viewProfileEntries() {
        const current = this.viewProfile;
        return this.viewProfiles.map((profile) => ({
            id: `view-profile:${profile.id}`, text: profile.label, kind: "radio", checked: profile.id === current,
            icon: profile.shared ? "group" : "person",
            caption: profile.shared ? this.sharedLayerText : this.personalLayerText,
        }));
    }

    openPanelMenu(anchor) {
        if (this.recordOnItsWay) return null;
        const entries = [];
        const profiles = this.viewProfiles;
        // The view is chosen from the menu as the admin menu's profile is: a
        // submenu of the views, beside what can be done to the view (owner,
        // 2026-10-12). While arranging, the bar at the foot carries the choice.
        if (profiles.length > 1 && !this.configuring) {
            const current = profiles.find((profile) => profile.id === this.viewProfile);
            entries.push({
                id: "view-profile", text: this.viewProfileLabel, icon: "view_sidebar",
                value: current?.label ?? "", submenu: this.viewProfileEntries(),
            });
        }
        const items = this.panelMenuItems;
        if (entries.length && items.length) entries.push({type: "separator"});
        entries.push(...items.map((item) => ({id: item.id, text: item.name, icon: item.icon})));
        const hosted = this.hostMenuEntries();
        if (entries.length && hosted.length) entries.push({type: "separator"});
        entries.push(...hosted);
        if (!entries.length) return null;
        return this.openStandardMenu(anchor, {
            label: this.menuLabel, entries,
            select: (id) => this._chooseStandardEntry(id),
        });
    }

    openViewProfileMenu(anchor) {
        return this.openStandardMenu(anchor, {
            label: this.viewProfileLabel, entries: this.viewProfileEntries(), align: "start",
            select: (id) => this._chooseStandardEntry(id),
        });
    }

    // The host's own menu items, as rows of the standard menu: its text, its
    // icon (icon, icon-start or data-icon), a link row for an address.
    hostMenuElements() {
        // In a panel the holder is in the drawer, which is moved to the page's end.
        const holder = this.querySelector("[data-host-menu]")
            ?? this.panelContent?.()?.querySelector?.("[data-host-menu]");
        return holder ? [...holder.children] : [];
    }

    hostMenuEntries() {
        return this.hostMenuElements().map((element, at) => {
            const control = element.matches("a[href], button") ? element : element.querySelector("a[href], button") ?? element;
            const text = (element.getAttribute("text") ?? element.getAttribute("aria-label") ?? control.textContent ?? "").trim();
            const href = control.matches?.("a[href]") ? control.getAttribute("href") : null;
            return {
                id: `host:${at}`, text,
                icon: element.getAttribute("icon") ?? element.getAttribute("icon-start") ?? element.dataset.icon ?? undefined,
                href: href || undefined,
                danger: element.getAttribute("scheme") === "error" || element.dataset.danger === "true",
                disabled: element.hasAttribute("disabled") || control.disabled === true,
            };
        }).filter((entry) => entry.text);
    }

    _chooseStandardEntry(id) {
        const value = String(id ?? "");
        if (value.startsWith("host:")) {
            const element = this.hostMenuElements()[Number(value.slice("host:".length))];
            const control = element?.matches("a[href], button") ? element : element?.querySelector("a[href], button") ?? element;
            if (!control?.matches?.("a[href]")) control?.click?.();
            return true;
        }
        if (value.startsWith("view-profile:")) return this._chooseView(value.slice("view-profile:".length));
        return this.chooseMenuItem(value);
    }

    chooseMenuItem(id) {
        if (this.recordOnItsWay) return false;
        if (id === "configure") return this.startConfiguringView();
        if (id === "reset") return this.resetView();
        if (id === "show-rare") return this.toggleShowRare();
        return false;
    }

    get backLabel() {
        return this.getAttribute("back-label") || pageText(PROPERTY_VIEW_TEXT, "backLabel", this);
    }

    get viewDeniedText() {
        return this.getAttribute("view-denied-text") || pageText(PROPERTY_VIEW_TEXT, "viewDeniedText", this);
    }

    get openFullLabel() {
        return this.getAttribute("open-full-label") || pageText(PROPERTY_VIEW_TEXT, "openFullLabel", this);
    }

    // Where this object lives, as the host named it when it answered. Never
    // constructed here: a composite that built a URL would be guessing at the
    // consumer's routing.
    get address() {
        return this.record?.address ?? null;
    }

    // Opening the record as a page is the host's, and so is whether there is a
    // page at all: an address worth copying does not promise one. Drawn on the
    // address alone, the control stood in every panel and did nothing in the
    // hosts that route no further.
    get canOpenFullPage() {
        return Boolean(this.address) && Boolean(this.hostPort?.capabilities?.includes?.("record-open"));
    }

    static get observedAttributes() {
        return [...(super.observedAttributes ?? []), "record-id", "collection", "hidden", "open", "full", "section"];
    }

    attributeChangedCallback(name, previous, next) {
        super.attributeChangedCallback?.(name, previous, next);
        if (previous === next) return;
        // The same number in another collection is another record. Named for the
        // first time, a collection the record did not say is the one it was read in;
        // while there is no record yet, the read without it was of no record.
        const recordSays = String(this.record?.collection ?? "");
        const was = previous || recordSays;
        const turned = name === "record-id" || (name === "collection" && was !== (next || recordSays)
            && (was !== "" || !this.record || this.recordOnItsWay)
            && Boolean(this.recordId || this.mode === "create"));
        // Off the page nothing is read: the entries go when the card is put back.
        if (!this.isConnected) {
            if (turned && this.record) this._recordMoved = true;
            return;
        }
        // Without a port there is nothing to read: the view stays loading and
        // the port, when it comes, reads the record (setHostPort). Read here,
        // a record-id the page printed failed at once with «port not
        // connected» while the element upgraded, before it asked for a port.
        if (turned && this.hostPort) {
            this._dropEntries();
            this.load("record-id-changed");
        }
        if (name === "show-rare" || this._layoutTurns()) this._leaveDrawn();
        if (name === "hidden" || name === "open" || name === "full") this.syncPanelOpen();
        // The section a host opens the card on, written after it drew: the
        // card turns to it when the record has it (and says nothing back:
        // the host chose it).
        if (name === "section" && next && next !== this.selectedSection && this.sections?.some?.((part) => String(part.key) === next)) {
            // On the phone the sections are a list, each its own screen: the
            // card opens the section's screen, not the list above it.
            if (this.wide) this.selectSection(next, {quiet: true});
            else this.openPhoneSection(next, {quiet: true});
        }
    }

    // Another edit, or the edit of another record: a field drawn before writes
    // nothing into it. Its control gives its value once more as it leaves the
    // page, and that value stood in the next record as unsaved.
    _nextEntries() {
        this._entries = {};
    }

    // The record that was asked for is here: what is drawn from now on is its own.
    _openEntries() {
        if (this._entriesOpen) return;
        this._nextEntries();
        this._entriesOpen = true;
    }

    // What a field holds while it is typed in is kept by (js/set-fields.js), and
    // its control drawn by: the next record gets controls of its own.
    get entriesKey() {
        return this._entries;
    }

    // Asked by a field where it is drawn; the answer says, whenever it writes,
    // whether its record and its edit are still the card's (js/field-value.js).
    drawnFor() {
        const entries = this._entries;
        return () => this._entriesOpen && this._entries === entries;
    }

    // Another record: nothing entered for the one before stays (docs.md,
    // record-id). It stayed, and the next Save wrote it into the new record.
    _dropEntries() {
        this._entriesOpen = false;
        this._recordTurn += 1;
        // What stands over the card is about the record before, and so are the
        // candidates its fields were offered and an arrangement being written.
        this._standardMenu?.close?.({restoreFocus: false});
        this._deleteWindow?.close?.();
        this._deleteWindow = null;
        this.optionPages = new Map();
        this.optionSearches = new Map();
        this.viewEpoch += 1;
        this._releaseSave();
        this.switchAsk = null;
        this._switchAfterSave = null;
        this.editing = null;
        this.changed.clear();
        this._clearInputs();
        this.errors.clear();
        this.conflict = null;
        this.confirmation = null;
        this._resetReason();
        this._reasonHeld = "";
    }

    // The section the host asks the card to open on (attribute section):
    // the one the person was on when they left the record, so Back and a
    // return from «Показать все» land on the same tab (Larena, record card
    // tabs; the host keeps it from sf-view-properties-section). View 1.27.0,
    // sf-view-properties 1.39.0.
    get requestedSection() {
        const key = this.getAttribute("section");
        return key && this.sections.some((section) => String(section.key) === key) ? key : null;
    }

    // The person turned to another section (a tab, the section column, the
    // phone's list): the host may keep it, to open the card on it again
    // (attribute section). Not said for the section the card opens on, nor
    // for one the host chose.
    _sectionChanged(previous) {
        if (this.selectedSection === previous || this.selectedSection === null) return;
        this.sfEmit("section", {section: this.selectedSection, record_id: this.recordId || null});
    }

    onConnected() {
        for (const type of ["input", "change", "focusout"]) document.addEventListener(type, this._onTyped, true);
        super.onConnected?.();
        // Born loading. The first render comes before the host is asked, and
        // drawn with no state it was the empty body -- one frame of «nothing
        // here» before the skeleton, the flash the table had (rules of the
        // road, rule 2: loading is drawn as the skeleton, from the first frame).
        if (!this.hasAttribute("data-state") && !this.record) {
            this.setAttribute("data-state", "loading");
            this.setAttribute("aria-busy", "true");
        }
        // Escape is the layer stack's: it hands the press to the top layer only,
        // after it has passed through the page, so a list, a menu or a modal
        // opened over this panel takes it first, and a control inside that
        // handled it (preventDefault) keeps it. The drawer closes on it -- and a
        // panel never closes itself, so every close the drawer starts (Escape,
        // a press on the dimmed page, a script calling close()) is refused here
        // and asked of the host as this component's own cancelable close, with
        // the count of what is unsaved. Only this panel's own drawer: a drawer
        // opened inside the panel is portalled with it and never bubbles here.
        this._onDrawerClose = (event) => {
            if (event.target !== this._ownDrawer()) return;
            event.preventDefault();
            this.closePanel(DRAWER_CLOSE_REASONS[event.detail?.reason] ?? "api");
        };
        this.addEventListener("sf-drawer-close", this._onDrawerClose);
        // The drop is sf-sortable's to report and the component's to apply or
        // refuse -- that is the seam the mechanism already publishes, so no drag
        // is implemented here. The lists name themselves `field:<group>` and
        // `group:<section>`, which is what `to` carries.
        this._onSortableIntent = (event) => {
            if (!this.configuring) return;
            const detail = event.detail ?? {};
            const [kind, container] = String(detail.to ?? "").split(":");
            if (!container) return;
            if (kind === "section") this.moveSection(detail.item, detail.index);
            else if (kind === "field") this.moveField(detail.item, container, detail.index);
            else if (kind === "group") this.moveGroup(detail.item, container, detail.index);
            else if (kind === "unplaced") this.moveFieldToUnplaced(detail.item, detail.index);
        };
        this.addEventListener("sf-sortable-move", this._onSortableIntent);
        // A panel is portalled out of this element, so an intent raised inside one
        // never bubbles to it. The document listener catches those, and checks the
        // list belongs to this record before acting -- two stacked panels are two
        // components, and the wrong one applying the move would rearrange a view
        // nobody was looking at.
        this._onDocumentSortableIntent = (event) => {
            if (!this.panel || !this.configuring) return;
            const panel = event.target?.closest?.(".sf-property-view-panel");
            if (!panel || panel.getAttribute("data-record-id") !== String(this.recordId)) return;
            this._onSortableIntent(event);
        };
        document.addEventListener("sf-sortable-move", this._onDocumentSortableIntent);
        // The not-placed bin is an accordion, closed by default, and a drop
        // target nobody can see is a drop target nobody uses. So a drag opens
        // it -- by pressing its trigger, the way a person would, because the
        // accordion owns whether it is open and a second controller would
        // fight it. It is pressed back when the drag ends, and only if this is
        // what opened it: a person who opened it themselves keeps it open
        // (owner, 2026-10-09).
        this._onSortableState = (event) => {
            if (!this.configuring) return;
            const state = event.detail?.state;
            // The panel is portalled out of this element, so it is reached the
            // way the sortable intents are reached: by the record it carries.
            // `this.panel` is not an element and querying it found nothing,
            // which is why the bin stayed shut through a whole drag.
            const panel = globalThis.document?.querySelector?.(
                `.sf-property-view-panel[data-record-id="${this.recordId}"]`,
            );
            const trigger = panel?.querySelector?.('[data-action="toggle-unplaced"]');
            if (!trigger) return;
            const open = trigger.getAttribute("aria-expanded") === "true";
            if (state === "picked") {
                this._openedForDrag = !open;
                if (!open) trigger.click();
                return;
            }
            if (state !== "dropped" && state !== "cancelled") return;
            if (this._openedForDrag && trigger.getAttribute("aria-expanded") === "true") trigger.click();
            this._openedForDrag = false;
        };
        document.addEventListener("sf-sortable-state", this._onSortableState);
        this.wideMedia = typeof globalThis.matchMedia === "function"
            ? globalThis.matchMedia(WIDE_MEDIA_QUERY)
            : null;
        this.wide = this.wideMedia ? this.wideMedia.matches : true;
        this._onWideChange = (event) => this._widthChanged(event.matches);
        this.wideMedia?.addEventListener?.("change", this._onWideChange);
        // The window's width decides whether the sections are a column or tabs
        // (sectionsLayout): drawn again only when that changes.
        this._onLayoutResize = () => {
            if (!this.panel || this._layoutFrame) return;
            this._layoutFrame = requestAnimationFrame(() => {
                this._layoutFrame = 0;
                if (!this._layoutTurns()) return;
                this._leaveDrawn();
                this.requestComponentUpdate("section-layout");
            });
        };
        globalThis.addEventListener?.("resize", this._onLayoutResize, {passive: true});
        // A view placed before it is told its record (an assembly binds
        // record-id after it places the part) asks the host nothing yet: the
        // record-id it is given reads it (attributeChangedCallback).
        const moved = this._recordMoved;
        this._recordMoved = false;
        if (moved) this._dropEntries();
        if (this.hostPort && (this.recordId || this.mode === "create")) this.load(moved ? "record-id-changed" : "connected");
        else if (!this.hostPort) this._requestHostPort();
    }

    // The shared convention for a component that takes a host port: ask for one
    // rather than wait to be given it, so a consumer composing this inside
    // something else does not have to find the element and call a method on it.
    // Once per connection and only while there is no port; `setHostPort` answers,
    // at once or later. The same event every such component raises, so a host
    // answers them all the same way.
    _requestHostPort() {
        if (this.hostPort || this._portRequested) return false;
        this._portRequested = true;
        this.dispatchEvent(new CustomEvent("sf-host-port-request", {
            bubbles: true,
            composed: true,
            detail: {
                component: this,
                context: {owner: "property-view", record: this.recordId || null, group: null},
            },
        }));
        return true;
    }

    onDisconnected() {
        for (const type of ["input", "change", "focusout"]) document.removeEventListener(type, this._onTyped, true);
        this._standardMenu?.close?.({restoreFocus: false});
        this._standardMenu?.remove();
        this._standardMenu = null;
        // Once per connection, so an element moved in the DOM asks again.
        this._portRequested = false;
        if (this._onDrawerClose) this.removeEventListener("sf-drawer-close", this._onDrawerClose);
        this._onDrawerClose = null;
        // The settings surface listens on the document, so a panel that goes away
        // while it is open takes that listener with it.
        this.configuring = false;
        this._bindSectionDropTarget();
        if (this._onSortableIntent) this.removeEventListener("sf-sortable-move", this._onSortableIntent);
        this._onSortableIntent = null;
        // A document listener outliving its component would go on applying drops
        // and writing a layer for a record nobody has open.
        if (this._onDocumentSortableIntent) {
            document.removeEventListener("sf-sortable-move", this._onDocumentSortableIntent);
        }
        if (this._onSortableState) {
            document.removeEventListener("sf-sortable-state", this._onSortableState);
        }
        this._onDocumentSortableIntent = null;
        if (this._onWideChange) this.wideMedia?.removeEventListener?.("change", this._onWideChange);
        if (this._onLayoutResize) globalThis.removeEventListener?.("resize", this._onLayoutResize);
        if (this._layoutFrame) cancelAnimationFrame(this._layoutFrame);
        this._onLayoutResize = null;
        this._layoutFrame = 0;
        this._onWideChange = null;
        this.wideMedia = null;
        super.onDisconnected?.();
    }

    // Where this panel's content actually lives. The drawer moves it out of the
    // element, so anything looking for the panel -- a key handler, a probe, a
    // stack deciding which window is on top -- has to ask rather than assume.
    panelContent() {
        const drawer = this.querySelector("sf-drawer") ?? this._panelDrawer ?? null;
        const inside = drawer?.querySelector?.(".sf-property-view-panel");
        if (inside) return inside;
        const instance = this.getAttribute("record-id") || "";
        const candidates = [...document.querySelectorAll(".sf-property-view-panel")];
        return candidates.find((node) => node.dataset.recordId === instance) ?? null;
    }

    // A host adapter exposes raise(intent, payload, {signal}); no transport is
    // implied, exactly as for sf-view.
    setHostPort(host) {
        if (!host || typeof host.raise !== "function" || !SUPPORTED_PORT_VERSIONS.includes(host.version)) {
            throw new TypeError(
                `sf-view-properties requires a declared property-view host port: ${SUPPORTED_PORT_VERSIONS.join(", ")}`,
            );
        }
        if (host !== this.hostPort) this._letCreateGo();
        this.hostPort = host;
        if (this.isConnected && (this.recordId || this.mode === "create")) this.load("host-connected");
        return this;
    }

    visible(entries, {conditions = true} = {}) {
        const values = conditions ? this.fieldValues() : null;
        return (Array.isArray(entries) ? entries : [])
            .filter((entry) => entry && entry.hidden !== true)
            .filter((entry) => this.showRare || entry.rare !== true)
            // A field its condition hides is not drawn (port 1.14.0). Not while
            // the view is arranged -- the template lists every entry then -- and
            // not by the view: `hidden` is the arrangement's, `when` the values'.
            .filter((entry) => !values || !entry.when || fieldConditions(entry, values).visible);
    }

    // Every field's value as it stands on screen: what the record holds, or what
    // the person changed it to and has not saved. The conditions read these, so
    // a field appears the moment the value it waits for is chosen, before any
    // save -- and a condition over a field in another group, closed, reads what
    // that field holds.
    fieldValues() {
        const values = new Map();
        const take = (field) => {
            if (!field || field.key === undefined || field.key === null) return;
            const key = String(field.key);
            values.set(key, this.changed.has(key) ? this.changed.get(key) : field.value);
        };
        for (const section of this.sections ?? []) {
            for (const group of section?.groups ?? []) (group?.fields ?? []).forEach(take);
        }
        this.unplaced.forEach(take);
        return values;
    }

    // The value a field stays drawn with while its control holds a text that is no entry,
    // {control, value} by key: drawn with another, the control drops the text. The record's
    // value is all the same what an entry is compared with. For one edit (_nextEntries).
    // From the View set's sf-view-properties 1.47.32.
    get standing() {
        if (this._standing?.entries !== this._entries) this._standing = {entries: this._entries, fields: new Map()};
        return this._standing.fields;
    }

    standingValue(field) {
        const one = this.standing.get(String(field.key ?? ""));
        return one?.control.isConnected && !this._closed(field) ? one.value : field.value;
    }

    // Read only, or off or hidden by its condition: nothing is typed there any more.
    _closed(field) {
        return this.conditionedField(field).readonly === true
            || Boolean(field?.when) && !fieldConditions(field, this.fieldValues()).visible;
    }

    // Another value of the record may come: before it does.
    _keepStanding() {
        if (!this.askedErrors.held.size) return;
        const values = this.fieldValues();
        for (const [key, control] of this.askedErrors.held) if (control.isConnected && values.has(key)) this._stand(key, control);
    }

    // Another cell of the same rows is drawn in the rows that stand already.
    _stand(key, control) {
        const held = this.standing.get(key);
        this.standing.set(key, {control, value: held?.control.isConnected ? held.value : this.fieldValues().get(key)});
    }

    // The text put right to the value the field stood with: its control says no change, and
    // it is one where the record holds another by now.
    _settleStanding() {
        for (const [key, {control, value}] of [...this.standing]) {
            if (this.askedErrors.has(key) || this._halfTyped?.control === control || !control.isConnected || String(control.sfFormValue?.() ?? "") !== String(control.value ?? "")) continue;
            const field = this._fieldAt(key);
            if (field && !this._closed(field)) this.changeField(field, value ?? null);
        }
    }

    // A field as its conditions make it: required as `when.required` says, and
    // drawn disabled -- as `readonly` is -- while `when.enabled` does not hold.
    // The field itself is the host's and is not written to.
    conditionedField(field, values = this.fieldValues()) {
        if (!field?.when) return field;
        const decided = fieldConditions(field, values);
        return {
            ...field,
            required: decided.required,
            readonly: field.readonly === true || !decided.enabled,
        };
    }

    // The keys of the fields their conditions hide now.
    _hiddenByCondition() {
        const values = this.fieldValues();
        const hidden = new Set();
        const check = (field) => {
            if (field?.when && !fieldConditions(field, values).visible) hidden.add(String(field.key));
        };
        for (const section of this.sections ?? []) {
            for (const group of section?.groups ?? []) (group?.fields ?? []).forEach(check);
        }
        this.unplaced.forEach(check);
        return hidden;
    }

    // What a save carries: the changed fields, less every field its condition
    // hides (port 1.14.0). Such a field is left out, not emptied: it keeps what
    // it holds -- its own value or an inherited one -- because hidden by a
    // condition is not the same as cleared, and a contract type switched back
    // and forth must not lose the date it had. What the person typed into it
    // stays among the changes, unsent, and is sent if the field shows again.
    _savedValues() {
        return Object.fromEntries(this._sentNow);
    }

    // Nor is a text that is no value yet in a field that is off or read only by now.
    get _sentNow() {
        const hidden = this._hiddenByCondition();
        return new Map([...this.changed].filter(([key]) => !hidden.has(key) && !(this.inputErrors.has(key) && this._closedAt(key))));
    }

    // The entries that are not values yet and hold a save: not those of a field that is
    // hidden, off or read only by now, where nobody can put them right. What was typed there
    // stays, unsent, and holds the save again when the field is open again.
    get _heldEntries() {
        if (!this.inputErrors.size) return this.inputErrors;
        return new Map([...this.inputErrors].filter(([key]) => !this._closedAt(key)));
    }

    _closedAt(key) {
        const field = this._fieldAt(key) ?? this.unplaced.find((one) => String(one?.key) === key);
        return Boolean(field) && this._closed(field);
    }

    // What this save did not carry stays while the edit goes on, and is no reason for it to.
    _keepUnsent(left, values) {
        for (const [key, value] of this.changed) if (!left.has(key) && !Object.hasOwn(values, key)) left.set(key, value);
    }

    // The host as the renderer set reads a field shown: its formatFieldValue
    // first, and for a date it did not format, the date in the page's language
    // (format-date), as sf-view-table's cells read it. A date stood in the card
    // as stored -- «2026-11-02» -- unless the host formatted it (2026-11-05).
    get viewHost() {
        const host = this.hostPort ?? null;
        if (this._viewHost?.host === host) return this._viewHost.view;
        // Everything else the host offers the renderer set (its words, say) is
        // reached through it unchanged.
        const view = Object.create(host && typeof host === "object" ? host : null);
        Object.assign(view, {
            formatFieldValue: (field, value) => {
                const own = host?.formatFieldValue?.(field, value);
                if (typeof own === "string") return own;
                const type = field?.propertyType ?? field?.property_type ?? field?.type ?? field?.dataType;
                return formatDateValue(type, value, this) || undefined;
            },
        });
        this._viewHost = {host, view};
        return view;
    }

    templateContext() {
        const props = this.getPropsContext();
        const held = this._heldEntries;

        return this.createTemplateContext({
            ...props,
            component: this,
            recordOnItsWay: this.recordOnItsWay,
            hostPort: this.hostPort,
            viewHost: this.viewHost,
            size: this.size,
            controlSize: this.controlSize,
            mode: this.mode,
            mayEdit: this.mayEdit,
            openAll: this.openAll,
            createText: pageText(PROPERTY_VIEW_TEXT, "createText", this),
            emptyText: this.emptyText,
            emptyRecordText: this.emptyRecordText,
            isEmptyRecord: this.isEmptyRecord,
            // The first load draws the fields it waits for; a failed one says
            // why in sf-empty-state.
            loading: this.getAttribute("data-state") === "loading" && !this.record,
            panel: this.panel,
            panelOpen: this.panelOpen,
            // The record's own name heads a panel the page gave no label: the
            // host answers it with the record (port 1.14.0 record.label).
            recordLabel: this.record?.label ? String(this.record.label) : "",
            loadFailure: this.record ? null : this.loadFailure ?? null,
            editText: this.editText,
            saveText: this.saveText,
            cancelText: this.cancelText,
            deleteText: this.deleteText,
            recordActions: this.recordActions,
            changedText: this.changedText,
            errorsText: this.errorsText,
            sectionsLabel: this.sectionsLabel,
            sectionsAs: this.sectionsAs,
            sectionsLayout: (this._drawnSectionsLayout = this.sectionsLayout),
            sections: this.sections,
            selectedSection: this.selectedSection,
            editing: this.editing,
            // Less what a save would not carry: only that left, there is nothing to save.
            changed: this.configuring ? this.changed : this._sentNow,
            entriesKey: this.entriesKey,
            errors: held.size ? new Map([...this.errors, ...held]) : this.errors,
            // An entry that is not a value yet holds both saves (port 1.16.0):
            // Save is drawn disabled while there is one, with the count of what
            // is wrong beside it and each message under its field.
            inputsInvalid: held.size > 0,
            controlErrors: this.controlErrors,
            goneWords: this.goneWords,
            canPickRecords: this.canPickRecords,
            canUploadFiles: this.canUploadFiles,
            // The base captures the host's slot content in connectedCallback,
            // before the first render, and returns live nodes by reference -- so a
            // consumer's listeners and open state survive every render. A second
            // mechanism was written here and deleted: it collected in onConnected,
            // which runs after lit has rendered into the element and cleared the
            // host's children, so it collected nothing at all.
            hostSlot: (name) => this.getSlotContent(name),
            hasHostSlot: (name) => this.hasSlotContent(name),
            address: this.address,
            drawerWidth: this.drawerWidth,
            drawerAside: this.drawerAside,
            // C393: the star is the Framework's toggle where sf-button-icon has the look.
            starLook: this.starLook(),
            sectionsWidth: SECTIONS_WIDTH,
            conflict: this.conflict || this._heldElsewhere(),
            confirmation: this.confirmation,
            switchAsk: this.switchAsk,
            switchQuestion: this.switchQuestion,
            switchAtFoot: this.switchAtFoot,
            confirmSaveText: pageText(PROPERTY_VIEW_TEXT, "confirmSaveText", this),
            keepEditingText: pageText(PROPERTY_VIEW_TEXT, "keepEditingText", this),
            // C460, R-B: the reason of the change in the edit (port 1.23.0).
            filesComing: this._filesComing.length > 0,
            awaitsFiles: Boolean(this._filesWait),
            createOnItsWay: this._createOnItsWay,
            reasonOffered: this.reasonOffered,
            reasonRequired: this.reasonRequired,
            reasonShown: this.reasonShown,
            reasonText: this.reasonText,
            reasonError: this.reasonError,
            reasonLimit: this.reasonLimit,
            reasonHint: this.reasonHint,
            reasonLabel: pageText(PROPERTY_VIEW_TEXT, "reasonText", this),
            reasonAddText: pageText(PROPERTY_VIEW_TEXT, "reasonAddText", this),
            message: this.message,
            visible: (entries) => this.visible(entries),
            conditionedField: (field) => this.conditionedField(field),
            fieldDisabled: (field) => this.fieldDisabled(field),
            canConfigureView: this.canConfigureView,
            configuring: this.configuring,
            unplaced: this.unplaced,
            viewTarget: this.viewTarget,
            editableLayers: this.editableLayers,
            viewProfiles: this.viewProfiles,
            viewProfile: this.viewProfile,
            canDeleteViewProfile: (id) => this.canDeleteViewProfile(id),
            layerDenied: (kind) => this.layerDenied(kind),
            canChangeVisibility: (entry) => this.canChangeVisibility(entry),
            entryError: (kind, key) => this.entryError(kind, key),
            configureText: this.configureText,
            doneConfiguringText: this.doneConfiguringText,
            resetViewText: this.resetViewText,
            resetViewAskText: this.resetViewAskText,
            cancelConfiguringText: this.cancelConfiguringText,
            resetAsked: this.resetAsked,
            personalLayerText: this.personalLayerText,
            viewProfileLabel: this.viewProfileLabel,
            addViewText: this.addViewText,
            newViewText: this.newViewText,
            deleteViewText: this.deleteViewText,
            lastSharedViewText: this.lastSharedViewText,
            sharedLayerText: this.sharedLayerText,
            widthText: this.widthText,
            fieldLabelText: this.fieldLabelText,
            sectionIcons: this.sectionIcons,
            sectionIconChoices: this.sectionIconChoices,
            sectionIconText: this.sectionIconText,
            variantText: this.variantText,
            hintText: this.hintText,
            hiddenText: this.hiddenText,
            configureHintText: this.wide ? this.configureHintText : this.configureHintNarrowText,
            fieldSettingsText: this.fieldSettingsText,
            shownText: this.shownText,
            showRareText: this.showRareText,
            hideRareText: this.hideRareText,
            rareText: this.rareText,
            unplacedTitle: this.unplacedTitle,
            moveUpText: this.moveUpText,
            moveDownText: this.moveDownText,
            addFieldText: this.addFieldText,
            canOpenFullPage: this.canOpenFullPage,
            groupAt: (groupKey) => this.groupAt(groupKey),
            groupCount: this.groupCount,
            fieldChoices: (groupKey) => this.fieldChoices(groupKey),
            addSearch: this.addSearch,
            inThisGroupText: this.inThisGroupText,
            renameText: this.renameText,
            saveNameText: this.saveNameText,
            cancelNameText: this.cancelNameText,
            removeFieldText: this.removeFieldText,
            removeGroupText: this.removeGroupText,
            removeSectionText: this.removeSectionText,
            addGroupText: this.addGroupText,
            addSectionText: this.addSectionText,
            newGroupTitle: this.newGroupTitle,
            newSectionTitle: this.newSectionTitle,
            renaming: this.renaming,
            namingView: this.namingView,
            noMatchText: this.noMatchText,
            unplacedHintText: this.unplacedHintText,
            panelMenuItems: this.panelMenuItems,
            collectionLabel: this.collectionLabel,
            collectionIcon: this.collectionIcon,
            favourite: this.favourite,
            favouriteLabel: this.favouriteLabel,
            menuLabel: this.menuLabel,
            addressUrl: this.addressUrl ?? this.address,
            copyFeedbackMs: COPY_FEEDBACK_MS,
            linkCopiedLabel: this.linkCopiedLabel,
            // The three the head draws beside those, which were not here. Every
            // label the panel shows is resolved by a getter that reads the
            // page's language; a label left out of this context falls through
            // to the declared default instead, which is English. So on a
            // Russian page the panel's head read «В избранное», «Ещё» and
            // «Ссылка скопирована» beside «Close», «Copy link» and «Open as a
            // page» -- one header in two languages. `linkCopiedLabel` being
            // here while `copyLinkLabel` was not is the shape of a line added
            // one at a time (owner, 2026-10-10, on the admin polygon).
            closeLabel: this.closeLabel,
            copyLinkLabel: this.copyLinkLabel,
            openFullLabel: this.openFullLabel,
            inheritedText: this.inheritedText,
            wide: this.wide,
            edgeControlWidth: this.edgeControlWidth,
            edgeControlCount: this.edgeControlCount,
            phoneSection: this.phoneSection,
            phoneSectionLabel: this.phoneSectionLabel,
            backLabel: this.backLabel,
        });
    }

    template() {
        return renderPropertyViewTemplate(this.templateContext());
    }

    // A printed skeleton (data-sf-first-paint="skeleton", skeleton.html) stays
    // until the record comes through the port (standard 1.3.8 §5.4): the first
    // render then draws the record over it in one frame. A panel draws in its
    // drawer, so it renders at once.
    sfAwaitingData() {
        if (this.getAttribute("data-sf-first-paint") !== "skeleton" || this.panel) return false;
        return !this.record && !this.loadFailure && this.getAttribute("data-state") !== "error";
    }

    _setState(state, message = "") {
        // Loading again while loading draws nothing new: the skeleton is already
        // on screen (one action, one render).
        const unchanged = state === "loading" && this.getAttribute("data-state") === "loading" && !this.record;
        this.setAttribute("data-state", state);
        this.setAttribute("aria-busy", state === "loading" ? "true" : "false");
        this.message = message;
        if (!unchanged) this.requestComponentUpdate("state");
        this.dispatchEvent(new CustomEvent("sf-view-properties-state", {
            bubbles: true, composed: true, detail: {state, message},
        }));
    }

    // Whether an answer still describes something on screen is the caller's
    // question, not this method's. One counter for every intent was wrong the
    // moment two reads could be in flight at once: opening a group asks for the
    // candidates of every reference field in it in the same tick, each ask bumped
    // the one counter, and only the last answer was kept -- the others were
    // dropped and their fields sat at «Загрузка записей» for ever. A consumer
    // found it with four reference fields in one group; the probe had one, and one
    // is a number at which concurrency does not exist.
    async _raise(intent, payload, {stale = () => false} = {}) {
        // The last word on what an act missed: until the record asked for is here
        // the host is only read from.
        if (this.recordOnItsWay && !READS.has(intent)) return null;
        if (!this.hostPort) {
            this._setState("error", pageText(PROPERTY_VIEW_TEXT, "statePortNotConnected", this));
            return {answer: "unavailable", reason: "port-not-connected"};
        }
        try {
            const answer = await this.hostPort.raise(intent, copy(payload), {});
            // Before the check under it: a write already done is told of even
            // when the person has left this record.
            warnOfAnswer(intent, answer, "sf-view-properties");
            // A late answer is dropped rather than rendered: what it describes is
            // not what is on screen any more.
            if (!this.isConnected || stale()) return null;
            if (!answer || !["applied", "conflict", "refused", "unavailable"].includes(answer.answer)) {
                throw new TypeError("Host answer is not a declared port answer");
            }
            // A saved record tells the rest of the page what changed, on the
            // page host's outputs (simai.interface-fragment, effects).
            if (answer.answer === "applied" && Array.isArray(answer.effects) && answer.effects.length) {
                globalThis.SF?.Composition?.publishEffects?.(answer.effects, {origin: this});
            }
            // A save over a revision that moved (Larena: refused revision_moved,
            // with the current revision, nothing written; port 1.22.1 lets the host
            // answer conflict as well) is a conflict: the card says so, keeps what
            // was typed and reads the record again.
            if (answer.answer === "refused" && answer.reason === "revision_moved") return {...answer, answer: "conflict"};
            return answer;
        } catch (error) {
            if (!this.isConnected || stale()) return null;
            this._setState("error", pageText(PROPERTY_VIEW_TEXT, "stateLoadFailed", this));
            // What a broken call throws («Failed to fetch») is no sentence for a
            // person: the caller says its own words, and the page reads the
            // text in the failed event.
            return {answer: "unavailable", reason: "host-threw", cause: String(error?.message || error)};
        }
    }

    // Whether the host reads one group at a time (port 1.15.0 §4.9). Without
    // the capability record.load is asked once per revision and every group is
    // served from that one answer, as before 1.15.0. A create has no record to
    // read a group of.
    get readsByGroup() {
        return Boolean(this.hostPort?.capabilities?.includes("group-load")) && this.mode !== "create";
    }

    async load(reason = "requested") {
        this._setState("loading", pageText(PROPERTY_VIEW_TEXT, "stateLoading", this));
        this.loadFailure = null;
        const epoch = ++this.epoch;
        this.groupEpoch += 1;
        this.groupReads = new Map();
        this.groupsReading = new Set();
        // The page may write mode, collection and record-id one after another:
        // one read, of what they are together.
        if (reason === "record-id-changed") {
            await null;
            if (epoch !== this.epoch || !this.isConnected) return null;
        }
        const byGroup = this.readsByGroup;
        const creating = this.mode === "create";
        // With group-load the first read is a group: group null answers the
        // group the panel opens on, with the whole arrangement and every other
        // group's field count, and names the group it carries.
        const answer = byGroup ? await this._raise("group.load", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            group: null,
            reason,
        }, {stale: () => epoch !== this.epoch}) : await this._raise("record.load", {
            record_id: creating ? null : this.recordId || null,
            collection: this.collection || null,
            reason,
            // An empty object of the collection, laid out by its arrangement
            // (port 1.12.0).
            ...(creating ? {mode: "create"} : {}),
        }, {stale: () => epoch !== this.epoch});
        if (!answer) return null;
        // A panel is placed before the host names its record: asked with no
        // record, the host answered «unavailable», and «Запись недоступна» stood
        // in the panel until the record's own answer came (owner, 2026-10-14).
        // Not having been told which record is not a failure: the panel waits,
        // loading, for its record.
        if (answer.answer !== "applied" && !creating && !this.recordId) return answer;
        if (answer.answer !== "applied") {
            // Said by the empty state, only once there is an answer: refused is
            // no access; anything else could not load, with «Повторить».
            this.loadFailure = {kind: answer.answer === "refused" ? "no-access" : "error", text: answer.message || ""};
            this._setState("error", answer.message || pageText(PROPERTY_VIEW_TEXT, answer.reason === "host-threw" ? "stateLoadFailed" : "stateUnavailable", this));
            // The fact a screen reads a missing record from (vocabulary §4):
            // sf-property-view-failed {reason, message}.
            this.sfEmit("failed", {reason: String(answer.reason ?? ""), message: String(answer.message ?? answer.cause ?? "")});
            return answer;
        }
        this.record = byGroup ? {...(answer.record ?? {}), revision: answer.revision ?? answer.record?.revision ?? null} : answer.record ?? null;
        this._openEntries();
        this._takeChangeReason(answer);
        // Copied, not held by reference. Configuring moves a field between groups
        // in this array before the host answers -- «applied immediately» is what
        // the request asks for -- and a component that did that to the object the
        // host handed it would be rearranging the host's own data. A host that
        // caches its answer would find its record silently rewritten by a drag it
        // had not accepted yet.
        // Dropped with the note of what was read of them: a group marked as read
        // whose fields are gone is never asked again and stays grey. A record
        // just made keeps the groups its record.create answered with; those it
        // did not carry are read below.
        const made = byGroup && this._madeRecord === String(this.recordId ?? "");
        this._madeRecord = null;
        if (!made) {
            this.sections = [];
            if (byGroup) this.groupReads = new Map();
        }
        this._takeSections(this.record);
        this.view = answer.record?.view ?? null;
        // A target the person may no longer write cannot stay selected: the rights
        // travel with the answer, so they can change between two loads.
        const editable = this.editableLayers;
        if (!editable.includes(this.viewTarget)) this.viewTarget = editable[0] ?? "personal";
        if (!editable.length) this.configuring = false;
        this.layerDraft = this.configuring ? this._layerCopy(this.viewTarget) : null;
        this.entryErrors = new Map();
        const known = this.sections.some((section) => String(section.key) === this.selectedSection);
        // The section the answered group is in, when the panel had none
        // chosen: the answer's section (port group.load answer_data.section),
        // else the one holding the group it carries.
        const answered = !byGroup ? null
            : (answer.section !== undefined && answer.section !== null
                ? this.sections.find((section) => String(section.key) === String(answer.section)) : null)
            ?? (answer.group !== undefined && answer.group !== null
                ? this.sections.find((section) => (section.groups ?? []).some((group) => String(group.key) === String(answer.group)))
                : null);
        // The section the host asks to open on (attribute section) wins over
        // the answered one: the first group.load asks group null, so the host
        // answers its default group and not the tab the person left.
        const requested = known ? null : this.requestedSection;
        if (!known) {
            this.selectedSection = requested ?? (answered ? String(answered.key)
                : this.sections.length ? String(this.sections[0].key) : null);
            // On the phone (the sections as a list, each its own screen, as
            // the View set's levels) the card opens the requested section's
            // screen itself, not the list of sections above it.
            if (requested && !this.wide) this.phoneSection = requested;
        }
        this._setState("ready");
        if (byGroup) this._readShownGroups("started");
        return answer;
    }

    // What an answer carries is the record from now on. Reading by group, a
    // group the answer did not read (fields empty, a field_count) keeps the
    // fields it was read with, and the revision it was read at says whether it
    // is read again when it is next shown.
    _takeSections(record) {
        if (!Array.isArray(record?.sections)) return;
        this._keepStanding();
        const incoming = copy(record.sections);
        if (!this.readsByGroup) {
            this.sections = incoming;
            return;
        }
        const revision = record.revision === undefined || record.revision === null ? "" : String(record.revision);
        const held = new Map(this.sections.flatMap((section) => (section.groups ?? []).map((group) => [String(group.key), group])));
        for (const section of incoming) {
            const groups = Array.isArray(section.groups) ? section.groups : [];
            groups.forEach((group, index) => {
                const key = String(group.key);
                if (!groupNotRead(group)) {
                    this.groupReads.set(key, revision);
                    return;
                }
                const mine = held.get(key);
                if (mine && this.groupReads.has(key)) groups[index] = {...group, fields: mine.fields};
            });
        }
        this.sections = incoming;
    }

    // The groups on screen: every group of an open-all surface or of the view
    // being arranged, otherwise the groups of the section being read.
    _shownGroups() {
        const shown = this.openAll || this.configuring
            ? this.sections
            : this.sections.filter((section) => String(section.key) === this.selectedSection);
        return shown.flatMap((section) => (section.groups ?? []).map((group) => ({section: String(section.key), group: String(group.key)})));
    }

    // A section that starts asks group.load for each of its groups not read at
    // the record's revision (§7.2.1, reason started). Each answer is merged into
    // the arrangement; a newer revision leaves the other groups to be read
    // again when next shown, and a group the record no longer holds
    // (unknown-group) reads the arrangement again.
    _readShownGroups(reason = "started", {force = false} = {}) {
        if (!this.readsByGroup || !this.record || this.recordOnItsWay) return [];
        const current = this.revision;
        const reads = [];
        for (const {section, group} of this._shownGroups()) {
            if (this.groupsReading.has(group)) continue;
            if (this.groupsRefused.get(group) === current) continue;
            if (!force && this.groupReads.get(group) === current) continue;
            reads.push(this._readGroup(section, group, reason));
        }
        return reads;
    }

    async _readGroup(section, group, reason) {
        const epoch = this.groupEpoch;
        this.groupsReading.add(group);
        this.requestComponentUpdate("group-reading");
        const answer = await this._raise("group.load", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            section,
            group,
            reason,
        }, {stale: () => epoch !== this.groupEpoch});
        if (epoch !== this.groupEpoch) return null;
        this.groupsReading.delete(group);
        if (!answer) return null;
        if (answer.answer === "refused" && answer.reason === "unknown-group") {
            const refusedAt = this.revision;
            if (this.groupsRefused.get(group) === refusedAt) return answer;
            this.groupsRefused.set(group, refusedAt);
            await this.load("requested");
            return answer;
        }
        if (answer.answer !== "applied") {
            this.requestComponentUpdate("group-reading");
            return answer;
        }
        // What was typed since this group was asked for is left to the person.
        this._leaveTyped();
        const revision = answer.revision ?? answer.record?.revision ?? this.record?.revision ?? null;
        this.record = {...this.record, ...(answer.record ?? {}), revision};
        this._takeChangeReason(answer);
        this._takeSections(this.record);
        this.requestComponentUpdate("group-read");
        return answer;
    }

    // Is this group's read still on its way (port 1.15.0)? The template draws
    // the group as loading meanwhile.
    isGroupReading(key) {
        return this.groupsReading.has(String(key));
    }

    // A conflict carries the record's current revision: what the person typed
    // is kept, and what is shown is read again at that revision -- the groups
    // on screen by group.load, or the whole record once by record.load.
    async _rereadAfterConflict(answer) {
        if (this.readsByGroup) {
            this._leaveTyped();
            if (answer?.revision !== undefined && answer.revision !== null && this.record) {
                this.record = {...this.record, revision: answer.revision};
            }
            return Promise.all(this._readShownGroups("requested", {force: true}));
        }
        const epoch = this.epoch;
        const read = await this._raise("record.load", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            reason: "requested",
        }, {stale: () => epoch !== this.epoch});
        if (!read || read.answer !== "applied" || !read.record) return read;
        this._leaveTyped();
        this.record = read.record;
        this._takeSections(read.record);
        this.requestComponentUpdate("conflict-reread");
        return read;
    }

    // The two the file editor asks of a host, and the capability that decides
    // whether the editor exists at all. Without it a file field shows what it
    // already holds, read-only -- the same arrangement as the record picker.
    get canUploadFiles() {
        return Boolean(this.hostPort?.capabilities?.includes("field-upload"));
    }

    getFieldUploads(field) {
        return this.uploads.get(String(field.key ?? "")) ?? [];
    }

    async startFieldUpload(field, items) {
        const key = String(field.key ?? "");
        const chosen = Array.isArray(items) ? items : [];
        if (!chosen.length || this.recordOnItsWay) return null;
        // Recorded before anything is sent, because the component is the only
        // thing that knows what the person chose: sf-file-upload fills its own
        // list and every render writes this one over it.
        // An image is drawn from the chosen file at once (renderImageEdit): the
        // stored one takes its place.
        const uploads = this.uploads;
        const queue = chosen.map((item) => (this._chosenHere(key, item) ? {...item, replaces: true} : item));
        uploads.set(key, [...this.getFieldUploads(field), ...queue]);
        this.requestComponentUpdate("uploads");

        for (const item of queue) {
            const answer = await this._raise("field.upload", {
                record_id: this.recordId || null,
                collection: this.collection || null,
                field: key,
                file: item.file ?? item,
            }, {stale: () => this.uploads !== uploads});
            // Another record or edit by now: the file was chosen in the one that is gone.
            if (this.uploads !== uploads) return null;
            const current = this.getFieldUploads(field);
            if (!answer) {
                // The card was off the page when it came: the rest was not sent.
                uploads.set(key, current.map((entry) => (queue.includes(entry) ? {...entry, state: "error", errorMessage: ""} : entry)));
                this._filesFailed += 1;
                this._fileSettled();
                return null;
            }
            // Removed or replaced by another image meanwhile.
            if (!current.includes(item)) continue;
            if (answer.answer === "applied" && answer.file) {
                // A stored file is a value change like any other: it joins what
                // the person has changed and waits for the save button. Nothing
                // about the record is written here. The field as it is now: a
                // save may have written another file meanwhile.
                const held = this.changed.has(key) ? this.changed.get(key) : (this._fieldAt(key) ?? field).value;
                const list = Array.isArray(held) ? held : held ? [held] : [];
                const own = this._chosenHere(key, item);
                if (!own) this.changed.set(key, [...list, answer.file]);
                else this.changed.set(key, Array.isArray(held) ? list.map((file) => (file === own ? answer.file : file)) : answer.file);
                this.uploads.set(key, current.filter((entry) => entry !== item));
                this.errors.delete(key);
            } else {
                this._filesFailed += 1;
                this.uploads.set(key, current.map((entry) => (entry === item
                    ? {...entry, state: "error", errorMessage: answer.message || (answer.reason === "host-threw" ? "" : answer.reason) || ""}
                    : entry)));
                if (answer.answer === "refused" && answer.reason) {
                    this.errors.set(key, String(answer.message || answer.reason));
                }
            }
            this._fileSettled();
        }
        return this;
    }

    // The value drawn from the file itself while it is on its way.
    _chosenHere(key, item) {
        return [this.changed.get(key)].flat().find((held) => held?.file && held.file === item?.file) ?? null;
    }

    // The fields whose file is still on its way: unsaved, as what is typed (since 1.42.9).
    get _filesComing() {
        return [...this.uploads].filter(([, items]) => items.some((item) => !["error", "done"].includes(item.state))).map(([key]) => key);
    }

    _fileSettled() {
        for (const turn of this._filesTurns.splice(0)) turn();
        this.requestComponentUpdate("uploads");
    }

    // A save over a file on its way waits for it and sends everything together;
    // a file that does not arrive stops it, and what was entered stays.
    async _saveAfterFiles(save) {
        const {uploads, _filesFailed: failed} = this;
        const wait = this._filesWait = {};
        // Known as a save on its way (_tracked), by what it was pressed over.
        this._sentEntries = new Map(this.changed);
        this.requestComponentUpdate("saving");
        while (this._filesWait === wait && this.uploads === uploads && this._filesFailed === failed && this._filesComing.length) {
            await new Promise((turn) => { this._filesTurns.push(turn); });
        }
        // Let go of: «Отменить», closing, another record.
        if (this._filesWait !== wait) return null;
        this._filesWait = null;
        this.requestComponentUpdate("saving");
        if (this.uploads !== uploads) return null;
        if (this._filesFailed === failed) return save();
        this.conflict ||= pageText(PROPERTY_VIEW_TEXT, "saveFailedText", this);
        // What was asked for after it does not open over the file that is not in.
        this._switchAfterSave = null;
        this._focusSwitch(".sf-property-view-actions [data-action='save']", {lost: true});
        return null;
    }

    // The save after the wait, as what was pressed ("group", "create" or
    // "save"): the page may have turned the mode meanwhile. A group goes alone,
    // though its card is a form open all at once by then: what was entered
    // elsewhere in it is no part of that save and stays.
    _saveAs(pressed, options) {
        const {changed, openAll} = this;
        this._pressedAs = pressed;
        const own = openAll && pressed === "group" ? new Set(this._editedFields().map(({key}) => String(key ?? ""))) : null;
        const rest = [...changed].filter(([key]) => own && !own.has(key));
        for (const [key] of rest) changed.delete(key);
        try {
            return pressed === "group" ? this.saveGroup(options) : this.saveAll(options);
        } finally {
            for (const [key, value] of rest) changed.set(key, value);
            this._pressedAs = null;
        }
    }

    // An image that did not arrive has no «Повторить» of its own, and what is
    // drawn is not a stored file: the next save sends it again.
    _sendImagesAgain() {
        for (const [key, items] of [...this.uploads]) {
            const at = items.findIndex((item) => item.replaces && item.state === "error");
            const field = at < 0 ? null : this._fieldAt(key);
            if (field) this.retryFieldUpload(field, at);
        }
    }

    retryFieldUpload(field, index) {
        const key = String(field.key ?? "");
        const current = this.getFieldUploads(field);
        const item = current[Number(index)];
        if (!item) return null;
        this.uploads.set(key, current.filter((entry) => entry !== item));
        return this.startFieldUpload(field, [{...item, state: "process", progress: 0, errorMessage: ""}]);
    }

    // A reference value was activated. The component asks and decides nothing:
    // following the href would be routing for the consumer, and opening a window
    // itself would be deciding whether a half-edited window may be covered.
    async openReference(field, value) {
        if (this.recordOnItsWay) return null;
        if (!value || typeof value !== "object") return null;
        const answer = await this._raise("record.open", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            field: String(field.key ?? ""),
            value,
        }, {stale: () => !this.isConnected});
        // Vocabulary §5 open; sf-property-view-open-record follows once (aliases.json).
        this.sfEmit("open", {field: String(field.key ?? ""), value, answer: answer?.answer ?? null});
        return answer;
    }

    // The drawer that carries this panel: a child of the element (the drawer
    // portals its content, not itself).
    _ownDrawer() {
        return [...this.children].find((child) => child.localName === "sf-drawer") ?? null;
    }

    // Read from the layer stack, not kept: how many panels of this component
    // stand below this one, and whether no window (a modal or another panel)
    // stands above it. A list or a menu opened inside the panel leaves it on top.
    get stackDepth() {
        const drawer = this._ownDrawer();
        if (!drawer || !hasLayer(drawer)) return 0;
        const panels = openLayers("panel").filter((owner) => owner?.parentElement?.localName === this.localName);
        return Math.max(0, panels.indexOf(drawer));
    }

    get isTopPanel() {
        const drawer = this._ownDrawer();
        return Boolean(drawer && hasLayer(drawer) && !hasLayerAbove(drawer, ["modal", "panel"]));
    }

    // What a panel's three controls do, and all three are the host's decisions
    // announced rather than carried out here. The component closes itself, says
    // what was copied, and says what should be opened; where a window goes, and
    // whether it may close over unsaved edits, belongs to whoever placed it.
    closePanel(reason = "close") {
        this._commitFocusedEntry();
        const unsaved = this._unsaved.size;
        // A cancelable request (vocabulary §5 close, standard 1.3.8 §19.3): the
        // page decides whether it closes; a listener may refuse it.
        const allowed = this.sfEmit("close", {reason, record_id: this.recordId || null, unsaved_fields: unsaved}, {cancelable: true});
        if (allowed && this._filesWait) this._releaseSave();
        if (allowed) this._letCreateGo();
        return allowed ? {outcome: "applied"} : {outcome: "refused", reason: "prevented"};
    }

    // What would be lost by closing: every changed field, and every entry that
    // is not a value yet -- a masked text not filled in is work the person did,
    // though there is nothing to save (Larena acceptance, 2026-10-22: Esc after
    // an entry closed without asking).
    // Read by a page that leaves by itself (the browser's Back, open-full), it counts a text
    // its field did not take or has not said yet too, and leaves the focus where it is.
    get unsavedFields() {
        const keys = this._unsaved;
        const typed = this._typedNow();
        for (const field of this._askedFields()) {
            const key = String(field.key ?? "");
            const root = keys.has(key) ? null : this._fieldRoot(key);
            if (root && ((typed && !typed.said && typed.includes(root)) || this.askedErrors.refuses(field, root))) keys.add(key);
        }
        return keys.size;
    }

    // What the card knows of by itself.
    get _unsaved() {
        return new Set([...this.changed.keys(), ...this.inputErrors.keys(), ...this._filesComing].map(String));
    }

    // A field reports its value when it loses focus, so a time typed and left
    // focused is not counted until then. Closing takes the focus first, and the
    // field reports before the count is read.
    _commitFocusedEntry() {
        let active = document.activeElement;
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
        const panel = this.panel ? this.panelContent() : null;
        if (active && (this.contains(active) || panel?.contains(active))) active.blur?.();
        // An entry its field refuses is no change, and still work the person did.
        this._askFields();
    }

    // The same where the focus stays: the field reports, and the person goes on in it.
    _commitTyping() {
        let active = globalThis.document?.activeElement;
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
        if (!active?.matches?.("input, textarea, [contenteditable]")) return;
        this._commitFocusedEntry();
        if (active.isConnected && !active.disabled) active.focus({preventScroll: true});
    }

    // An answer finds a text being typed: it is left to the person. Said for them it would
    // be marked as wrong half typed, and a number with steppers selects all it holds when it
    // is entered again: the next digit took the place of the one before, and 2 was sent for
    // 12. From the View set's sf-view-properties 1.47.34 and 1.47.36.
    _leaveTyped() {
        this._halfTyped = null;
        const path = this._typedNow() ?? [];
        for (const field of path.length ? this._askedFields() : []) {
            const key = String(field.key ?? "");
            const at = path.indexOf(this._fieldRoot(key));
            const control = path.slice(0, at + 1).findLast((node) => node.localName?.startsWith("sf-") && node.validity);
            if (!control) continue;
            this._halfTyped = {entries: this._entries, key, control, path};
            this._stand(key, control);
            break;
        }
        // A box no control answers for says its text now, or it is drawn over. Where nothing
        // was typed there is nothing to say.
        if (path.length && !this._halfTyped) this._commitTyping();
        // One marked before stays asked.
        const key = this._halfTyped?.key;
        this._askFields(this.askedErrors.has(key) ? null : key);
    }

    // A save the page asks for finds the box not left, as a press of Save never does: its
    // text is said first, sent with the rest or refused by its field. Not by a save that
    // waited for a file: what is typed since then is the person's. From the View set's
    // sf-view-properties 1.47.42.
    _sayTyped() {
        const typed = this._typedNow();
        if (this._pressedAs || !typed || typed.said) return;
        if (!this._askedFields().some((field) => typed.includes(this._fieldRoot(String(field.key ?? ""))))) return;
        this._commitTyping();
        typed.said = true;
        this._typedIn = typed;
    }

    // What is typed in and not left: its path from the box out. A control may say a letter
    // from its own node (a number with steppers), the box within it.
    _typedNow() {
        let active = globalThis.document?.activeElement;
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
        const box = this._typedIn?.[0];
        return active && (box === active || box?.contains?.(active)) ? this._typedIn : null;
    }

    // The text is said once its box is left, or says its change itself: from then on its
    // field is as any other, and asked as an answer would have asked it.
    _heardTyped(event) {
        const path = event.composedPath();
        if (event.type === "input") {
            this._typedIn = path;
            return;
        }
        const {_typedIn: typed, _halfTyped: at} = this;
        if (typed?.[0] !== path[0] && !typed?.[0]?.contains?.(path[0])) return;
        this._typedIn = null;
        if (at) setTimeout(() => {
            if (this._halfTyped !== at) return;
            this._halfTyped = null;
            if (at.entries !== this._entries) return;
            // Said by the letter, and not a letter since the answer: the record's value stands.
            if (at.path === typed && typed.said) this.standing.delete(at.key);
            this.askedErrors.ask(this._fieldAt(at.key));
            this._settleStanding();
            this.requestComponentUpdate("changed");
        });
    }

    // What a person pastes is a page they can open, so the host's address is
    // resolved against the page it is read on (owner, 2026-10-08). The event
    // still carries the host's own address, because that is what the host knows
    // the record by.
    get addressUrl() {
        const address = this.address;
        if (!address) return null;
        try {
            return new URL(String(address), globalThis.location?.href).href;
        } catch {
            return String(address);
        }
    }

    // Copying is sf-button-copy's (owner, 2026-10-14): one implementation of
    // the act, its tick and its spoken result, with the Framework's fallback
    // for a browser that refuses the clipboard. The view keeps only what it
    // says about it.
    // The control stands on the drawer's outer edge, which may be outside this
    // element, so it carries the view it belongs to.
    copyControl() {
        return [...document.querySelectorAll('sf-button-copy[data-action="copy-link"]')]
            .find((control) => control.propertyView === this) ?? null;
    }

    get addressCopied() {
        return this.copyControl()?.state?.phase === "success";
    }

    announceAddressCopy(copied) {
        const address = this.address;
        this.dispatchEvent(new CustomEvent("sf-view-properties-address-copy", {
            bubbles: true, composed: true,
            detail: {address, url: this.addressUrl ?? address, copied, record_id: this.recordId || null},
        }));
        return copied;
    }

    async copyAddress() {
        if (!this.address) return null;
        const control = this.copyControl();
        if (!control?.copy) return null;
        return Boolean(await control.copy());
    }

    openFullPage() {
        const address = this.address;
        if (!address) return null;
        // An intent, not a navigation: the component does not know whether the
        // consumer routes by href, by a client router or by replacing a region.
        // Vocabulary §5 open-full {id}; the address and record_id stay for the
        // listeners that read them.
        this.sfEmit("open-full", {id: this.recordId || null, address, record_id: this.recordId || null});
        return this;
    }

    // The phone's two screens. Opening a section also selects it, so leaving the
    // phone arrangement lands on the section the person was last reading rather
    // than on the first one.
    openPhoneSection(key, {quiet = false} = {}) {
        const name = String(key);
        if (!this.sections.some((section) => String(section.key) === name)) return false;
        this.phoneSection = name;
        this.selectSection(name, {quiet});
        this.requestComponentUpdate("phone-section");
        return true;
    }

    _widthChanged(wide) {
        // The phone's list of the sections may take the place of the fields.
        this._leaveFields();
        this.wide = wide;
        // Leaving the phone arrangement leaves its navigation behind: a section
        // screen is a phone idea, and keeping the state would show a desktop a
        // single section with a back arrow and no way to see the others.
        if (this.wide) this.phoneSection = null;
        this.requestComponentUpdate("viewport");
    }

    closePhoneSection() {
        if (this.phoneSection === null) return false;
        this._leaveFields();
        this.phoneSection = null;
        if (!this.openAll) this.switchAsk = null;
        this.requestComponentUpdate("phone-section");
        return true;
    }

    get phoneSectionLabel() {
        const current = this.sections.find((section) => String(section.key) === this.phoneSection);
        return current ? String(current.label ?? current.key) : "";
    }

    selectSection(key, {quiet = false} = {}) {
        this._askFields();
        const previous = this.selectedSection;
        this.selectedSection = String(key);
        // Another section pressed while the group asks (switchAsk) is no answer:
        // the edit stays, and the foot has its Save again.
        // A surface open all at once asks at the foot, whatever the section.
        if (this.switchAsk && !this.openAll && this.editing?.section !== this.selectedSection) this.switchAsk = null;
        this._forgetGoneEntries();
        this.requestComponentUpdate("section");
        // A section that starts reads the groups it has not read at this
        // revision (port 1.15.0, group-load).
        this._readShownGroups("started");
        if (!quiet) this._sectionChanged(previous);
        return this;
    }

    // The four the edit template asks for when it builds a record picker. The
    // picker renders only when a host can serve candidates; without them the
    // template returns nothing and the field falls back to its value read-only,
    // which is what a 1.0.0 host gets.
    get canPickRecords() {
        return Boolean(this.hostPort?.capabilities?.includes("field-options"));
    }

    getFieldOptionsPage(field) {
        return this.optionPages.get(String(field.key ?? "")) ?? null;
    }

    getFieldOptionSearch(field) {
        return this.optionSearches.get(String(field.key ?? "")) ?? "";
    }

    setFieldOptionSearch(field, text) {
        this.optionSearches.set(String(field.key ?? ""), String(text ?? ""));
        return this;
    }

    async loadFieldOptions(field, {cursor = null, search = "", quiet = false} = {}) {
        const key = String(field.key ?? "");
        const previous = this.optionPages.get(key);
        // A new search starts a new list; a cursor continues the one on screen.
        const items = cursor && Array.isArray(previous?.items) ? previous.items : [];
        // `quiet` is the page the group asks for as it opens. It is not announced,
        // because a consumer saw «Загрузка записей» standing under four closed
        // fields at once; an error always is.
        this.optionPages.set(key, {items, status: "loading", quiet,
            nextCursor: previous?.nextCursor ?? null});
        this.requestComponentUpdate("options");
        // Dropped when the record changes, or when a newer search or page for this
        // same field is in flight -- and not when another field is read.
        const recordEpoch = this.epoch;
        const fieldEpoch = (this.optionEpochs.get(key) ?? 0) + 1;
        this.optionEpochs.set(key, fieldEpoch);
        const answer = await this._raise("field.options", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            field: key,
            cursor,
            search: String(search ?? ""),
            // The reference list a lookup chooses from, and how many to answer
            // with (port 1.14.0). Sent only to a host that reads them: the
            // payload of an earlier port is closed.
            ...(versionAtLeast(this.hostPort?.version, "1.14.0")
                ? {...(field.source ? {source: String(field.source)} : {}), limit: OPTIONS_PAGE_LIMIT}
                : {}),
        }, {stale: () => recordEpoch !== this.epoch || fieldEpoch !== this.optionEpochs.get(key)});
        if (!answer) return null;
        if (answer.answer !== "applied") {
            // A refusal and an unavailability are different answers and a person
            // can act on only one of them. «Refused» means this field has no
            // candidates to offer -- a relation whose owner package is absent --
            // so a retry would fail for ever and an empty picker over an existing
            // value reads as the value being gone. The field falls back to its
            // value, read-only. «Unavailable» means not now, so the retry stays.
            const refused = answer.answer === "refused";
            this.optionPages.set(key, {
                items,
                status: refused ? "unsupported" : "error",
                quiet: false,
                nextCursor: null,
            });
            this.requestComponentUpdate("options");
            return answer;
        }
        const page = answer.options_page ?? {};
        const arrived = Array.isArray(page.items) ? page.items : [];
        this.optionPages.set(key, {
            items: cursor ? [...items, ...arrived] : arrived,
            status: "ready",
            quiet: false,
            // Opaque: sent back exactly as it arrived, never constructed here.
            nextCursor: page.next_cursor ?? null,
            total: page.total ?? null,
        });
        this.requestComponentUpdate("options");
        return answer;
    }

    // `undefined` takes a change back: the person erased what they typed into a
    // write-only field (a password), and a save must carry nothing for it --
    // not an empty value that would clear what the host keeps.
    changeField(field, value) {
        if (this.recordOnItsWay) return this;
        const key = String(field.key ?? "");
        this.standing?.delete(key);
        // Back to what the record holds is no change. A control is drawn with
        // the change it made, so it compares a later entry with that and not
        // with the record: a time put back to the stored one was written.
        const stored = Object.hasOwn(field ?? {}, "value") && value !== undefined
            && JSON.stringify(value) === JSON.stringify(field.value ?? null);
        const held = this.changed.has(key) ? JSON.stringify(this.changed.get(key)) : undefined;
        if (value === undefined || stored) this.changed.delete(key);
        else this.changed.set(key, value);
        // Any change of a value is a new client key, even one put back later.
        const entered = (this.changed.has(key) ? JSON.stringify(this.changed.get(key)) : undefined) !== held;
        if (entered) this.saveKeys.forget();
        this.errors.delete(key);
        this.goneWords.delete(key);
        // An image taken out or replaced: its file on the way is of no use.
        const uploads = this.uploads.get(key);
        if (uploads?.some((item) => item.replaces && !this._chosenHere(key, item))) {
            this.uploads.set(key, uploads.filter((item) => !item.replaces || this._chosenHere(key, item)));
            this._fileSettled();
        }
        // Another value given by the page to a field that is not on screen: the mistake was
        // of the value before it, and there is no control to ask. What a control sends as it
        // goes is typed, and its mistake stays.
        if (entered && !this._typing && this.inputErrors.has(key) && !this._fieldRoot(key)) this._forgetEntry(key);
        else if (this.askedErrors.has(key)) this.askedErrors.ask(field, {changed: entered ? (this._typing ? "typed" : "given") : null});
        // A confirmation described the save as it stood; an entry changed after
        // it is a different save, and the question goes until save is pressed again.
        // What was to open once it was given goes with it: it opened after some
        // later save the person confirmed.
        if (this.confirmation) this._switchAfterSave = null;
        this.confirmation = null;
        this._forgetGoneEntries();
        this.requestComponentUpdate("changed");
        return this;
    }

    // The value a control sends, unlike one the page gives (changeField).
    _typeField(field, value) {
        this._typing = true;
        // A control that says its text by the letter has said it: nothing is left in it alone.
        if (this._typedIn) this._typedIn.said = true;
        try {
            return this.changeField(field, value);
        } finally {
            this._typing = false;
        }
    }

    // The person changed the field: what it said of the text before is over.
    _forgetWords(key) {
        if (this.goneWords.delete(key)) this.requestComponentUpdate("errors");
    }

    _forgetEntry(key) {
        this.inputErrors.delete(key);
        this.controlErrors.delete(key);
        this.askedErrors.delete(key);
    }

    _clearInputs() {
        // The files chosen in this edit go with it: one that arrives later is
        // written nowhere.
        if (this.uploads?.size) {
            this.uploads = new Map();
            this._fileSettled();
        }
        this.goneWords = new Map();
        this.inputErrors.clear();
        this.controlErrors.clear();
        this.askedErrors.clear();
    }

    // A field control that knows its entry is not a value yet (port 1.16.0,
    // consumer simai.main): a masked string that does not fill its mask. The
    // renderer set tells the host through setFieldError(field, message) on
    // every keystroke, and null once the text is complete or cleared. Such an
    // entry is held in inputErrors, so the same rule stops both saves -- group.save and
    // record.save («Изменить всё») -- and Save is drawn disabled while any field
    // of the surface is incomplete. Each field is its own key, so one masked
    // field completed does not release another still incomplete. What was typed
    // is the change itself (the set writes the text as shown) and is kept.
    reportFieldError(field, message) {
        const key = String(field?.key ?? "");
        if (!key || this.recordOnItsWay) return this;
        const before = this.inputErrors.get(key);
        if (message) {
            this.inputErrors.set(key, String(message));
            this.controlErrors.add(key);
        } else if (this.controlErrors.has(key)) {
            this.inputErrors.delete(key);
            this.controlErrors.delete(key);
        }
        if (this.inputErrors.get(key) !== before) this.requestComponentUpdate("errors");
        return this;
    }

    // A field that knows its entry is wrong and reports nothing (a number past
    // its bounds, a date it does not take) is asked before the card acts on
    // what is typed: a save, closing, another section or group. What it says is
    // held as an entry that is not a value, by the same rule and in the same
    // place. A field not drawn now keeps what it said while it was. Ported from
    // the View set's sf-view-properties 1.43.0.
    _askFields(but = null) {
        this.askedErrors.askAll(this._askedFields().filter((field) => String(field.key ?? "") !== but));
    }

    // The fields edited, and one a mistake is held for that is only out of sight (a
    // rare one hidden again): not one its condition hides, which is not sent.
    _askedFields() {
        const hidden = this.askedErrors.held.size ? this._hiddenByCondition() : null;
        const held = hidden ? [...this.askedErrors.keys()].filter((key) => !hidden.has(key)).map((key) => this._fieldAt(key)).filter(Boolean) : [];
        return [...this._editedFields(), ...held];
    }

    // Fields go off the page: what one refuses is in its control alone, so it is asked
    // while it is there, and its mistake holds the save.
    _leaveFields() {
        // A text not left yet is in its box alone: it is said while there is one.
        if (this._typedNow()) this._commitTyping();
        else this._askFields();
        this._forgetGoneEntries();
    }

    // The same where the page or the window does it, and nothing was pressed: rare fields
    // hidden by the attribute are drawn still, and asked as they were.
    _leaveDrawn() {
        this._rareDrawn = true;
        try {
            this._leaveFields();
        } finally {
            this._rareDrawn = false;
        }
    }

    // The sections were drawn as a column and are tabs now, or back: every field is drawn anew.
    _layoutTurns() {
        return this._drawnSectionsLayout !== undefined && this.sectionsLayout !== this._drawnSectionsLayout;
    }

    // What a field refused is held in its control. The control gone and the field
    // drawn anew (its section left and opened again, its condition met again), or
    // hidden by its condition, the entry is no more: its mistake stood under a right
    // value and shut Save. In a section not open it holds the save, as before.
    _forgetGoneEntries() {
        if (![...this.askedErrors.keys()].length) return;
        this.whenRendered(() => {
            const edited = new Set(this._askedFields().map((field) => String(field.key ?? "")));
            for (const [key, control] of [...this.askedErrors.held]) {
                if (control.isConnected) continue;
                // A field of several controls may refuse in another of them.
                if (!edited.has(key)) this.askedErrors.drop(key);
                else if (this._fieldRoot(key)) this.askedErrors.ask(this._fieldAt(key));
            }
        }, {next: true});
    }

    _fieldAsking() {
        return new FieldAsking({
            errors: this.inputErrors, reported: this.controlErrors,
            rootOf: (key) => this._fieldRoot(key), fieldOf: (key) => this._fieldAt(key),
            isOff: (field) => this.fieldDisabled(field), isChanged: (key) => this.changed.has(key),
            update: () => {
                this._settleStanding();
                this.requestComponentUpdate("errors");
            },
            gone: (key, words) => {
                this.goneWords.set(key, {words});
                // Beside Save it said what held the save.
                if (this.conflict === `${this._fieldAt(key)?.label ?? key}: ${words}`) this.conflict = null;
                this.requestComponentUpdate("errors");
            },
            back: (key) => {
                // Beside Save it was named while its field was out of sight.
                if (this.conflict === `${this._fieldAt(key)?.label ?? key}: ${this.inputErrors.get(key)}`) this.conflict = null;
                // Drawn anew at once, it still has the value the text stood over: another one
                // from the record takes the text's place at the next render.
                const held = this.standing.get(key);
                const control = this.askedErrors.held.get(key);
                if (held && control && !held.control.isConnected && String(control.value ?? "") === String(held.value ?? "")) this.standing.set(key, {control, value: held.value});
                this.requestComponentUpdate("errors");
            },
        });
    }

    _editedFields() {
        const out = [];
        if (!this.openAll && !this.editing) return out;
        for (const section of this.sections ?? []) {
            for (const group of this.visible(section?.groups)) {
                if (group.kind === "related" || group.editable === false) continue;
                const edited = this.openAll || (String(section.key) === this.editing.section && String(group.key) === this.editing.group);
                if (edited) out.push(...this.visible(group.fields).map((field) => this.conditionedField(field)));
            }
        }
        return out;
    }

    // Where a field's control is drawn; null when it is not.
    _fieldRoot(key) {
        const scope = (this.panel ? this.panelContent?.() : null) ?? this;
        const field = scope.querySelector?.(`[data-field="${CSS.escape(String(key))}"]`);
        return field?.querySelector?.(".sf-property-view-field-value") ?? field ?? null;
    }

    // Whether a field's condition turns it off now (port 1.14.0 when.enabled).
    // The renderer set draws such a field disabled where it draws disabled and
    // read-only apart -- a choice as buttons (port 1.16.0) -- and as read-only
    // everywhere else, as before.
    fieldDisabled(field, values = this.fieldValues()) {
        return Boolean(field?.when) && !fieldConditions(field, values).enabled;
    }

    // An entry that is not a value yet stops a save, and says so where it is.
    _inputsInvalid() {
        const held = this._heldEntries;
        if (!held.size) return null;
        // The one error of a field that is not drawn stands beside Save.
        const [only] = held.size === 1 ? held : [];
        this.conflict = only ? this._saidElsewhere(only) : null;
        this.requestComponentUpdate("errors");
        return {answer: "refused", reason: "input_invalid", errors: Object.fromEntries(held)};
    }

    // Save is dim over a mistake, so no press says whose it is: the one mistake of a
    // field in a section not open is named beside it for as long as it holds the save.
    _heldElsewhere() {
        const held = this._heldEntries;
        const [only] = held.size === 1 ? held : [];
        return only ? this._saidElsewhere(only) : null;
    }

    // «Field: error» of a field in a section not open now, null for one drawn.
    _saidElsewhere([key, message]) {
        return this._fieldsOnScreen().here.some((field) => String(field.key ?? "") === key)
            ? null : `${this._fieldAt(key)?.label ?? key}: ${message}`;
    }

    // The fields drawn now and those a press on their section draws: not
    // hidden by the arrangement, by `rare`, or by their own condition.
    _fieldsOnScreen() {
        const here = [];
        const elsewhere = [];
        const sections = this.visible(this.sections);
        // The phone's list of the sections draws no field of any.
        const list = !this.wide && sections.length > 1 && this.phoneSection === null;
        for (const section of sections) {
            const open = !list && String(section.key) === String(this.selectedSection);
            for (const group of this.visible(section.groups)) (open ? here : elsewhere).push(...this.visible(group.fields));
        }
        return {here, elsewhere};
    }

    // The host refused a save: the error of a field on screen stands at the
    // field. What no field on screen can say is the line beside Save, so no
    // refusal is silent: the save as a whole; a field the record does not hold,
    // or holds and does not draw (its condition or the arrangement hides it),
    // after the host's own sentence. The one error of a field in a section not
    // open is said there too, by the field's name, and stands at the field when
    // the section opens. Ported from the View set's sf-view-properties 1.40.4.
    _takeRefusal(answer) {
        const {here, elsewhere} = this._fieldsOnScreen();
        const drawn = new Set([...here, ...elsewhere].map((field) => String(field.key ?? "")));
        const all = Object.entries(answer.errors ?? {}).map(([key, value]) => [key, String(value)]);
        this.errors = new Map(all.filter(([key]) => drawn.has(key)));
        const rest = all.filter(([key]) => !drawn.has(key)).map(([, message]) => message);
        const [only] = this.errors.size === 1 ? this.errors : [];
        const beside = only ? this._saidElsewhere(only) : null;
        if (beside) rest.push(beside);
        const said = rest.length || !this.errors.size ? [answer.message, ...rest].filter(Boolean).map(String) : [];
        this.conflict = [...new Set(said)].join(" ") || null;
    }

    // Nothing was saved and nobody said why: the host did not answer, or it
    // said it cannot. The words stand where a conflict's do, beside Save, and
    // not in the line over the record: under a long form that line is out of
    // sight, and the save looked as if nothing had been pressed. The state
    // event carries them as before.
    _saveUnanswered(answer) {
        const words = answer.message || pageText(PROPERTY_VIEW_TEXT, "saveFailedText", this);
        this._setState("error", words);
        this.message = "";
        this.conflict = words;
        return answer;
    }

    // A save whose entries Cancel dropped was not made: nothing to say over what is
    // typed now. As the View set's.
    _saveLetGo(answer) {
        if (this.getAttribute("data-state") === "error" && this.record) this._setState("ready");
        return answer;
    }

    // Which fields in a group are picked from a list the host pages rather than
    // typed. A lookup that brought its list inline is chosen from in place and
    // asks for nothing. A field its condition hides now still has its first page
    // asked for: the condition can change at any keystroke, and a picker that
    // appears empty is the broken-looking case this read exists to avoid.
    _referenceFields(section, group) {
        const current = this.sections.find((entry) => String(entry.key) === String(section));
        const found = this.visible(current?.groups).find((entry) => String(entry.key) === String(group));

        return this.visible(found?.fields, {conditions: false})
            .filter((field) => PAGED_TYPES.includes(field.propertyType || field.type))
            .filter((field) => !((field.propertyType || field.type) === "lookup"
                && Array.isArray(field.options) && field.options.length > 0));
    }

    editGroup(section, group) {
        if (!this.mayEdit || this.recordOnItsWay) return this;
        // Another group's «Изменить» over unsaved entries: they were dropped
        // without a word. The edited group asks first, and the other one opens
        // on the answer (the View set's question, owner decisions C462, C464).
        const target = {section: String(section), group: String(group)};
        if (this.editing && !this.openAll && (this.editing.section !== target.section || this.editing.group !== target.group)) {
            if (this._askOver(target)) return this;
            // All of it is on its way: waited for, as before arranging. Opened
            // at once, the group lost its entry when that save was not made.
            if (this._saving && this._unsaved.size) {
                this._openOnAnswer(target);
                return this;
            }
        }
        this.switchAsk = null;
        this._switchAfterSave = null;
        this.editing = target;
        this._nextEntries();
        this.changed.clear();
        this._clearInputs();
        this.errors.clear();
        this.conflict = null;
        this.confirmation = null;
        this._takeReason();
        this.requestComponentUpdate("editing");
        // The first page is asked for as the group opens, not when the person
        // first types: a picker that is empty until you search looks broken, and
        // the common case is choosing from the first page without searching at
        // all.
        if (this.canPickRecords) {
            for (const field of this._referenceFields(section, group)) {
                if (!this.optionPages.has(String(field.key ?? ""))) {
                    this.loadFieldOptions(field, {cursor: null, search: "", quiet: true});
                }
            }
        }
        return this;
    }

    cancelEdit() {
        // A save that waits for a file has sent nothing yet: it is given up.
        if (this._filesWait) this._releaseSave();
        // Cancel drops what was typed and writes nothing. Data is saved by the
        // button alone, so there is nothing to undo. On a surface open all at
        // once the host decides where cancelling leads (a panel closes).
        if (this.openAll) {
            this.dispatchEvent(new CustomEvent("sf-view-properties-cancel", {bubbles: true, composed: true, detail: {mode: this.mode}}));
            // A panel asks to close with what is unsaved, as the cross and Esc
            // do, so the host asks the same question on every way out; the
            // entries stay until the host closes it, and survive a «no»
            // (Larena acceptance, 2026-10-22: «Отменить» discarded first and
            // then reported nothing unsaved).
            if (this.panel) {
                this.closePanel("cancelled");
                return this;
            }
            this._dropAll();
            return this;
        }
        // A group's cancel is a fact too (simai.main, 2026-10-27): a host that
        // tracks unsaved work -- a page's beforeunload, a dirty mark -- learns
        // from the event that the group's entries were dropped, rather than
        // from the button's text or the panel's internals. The same event as
        // the whole-object cancel, with the group it was for.
        const group = this.editing;
        this._releaseSave();
        this.switchAsk = null;
        this._switchAfterSave = null;
        this.editing = null;
        this._nextEntries();
        this._resetReason();
        this.changed.clear();
        this._clearInputs();
        this.errors.clear();
        this.conflict = null;
        this.confirmation = null;
        this.requestComponentUpdate("editing");
        if (group) {
            this.dispatchEvent(new CustomEvent("sf-view-properties-cancel", {bubbles: true, composed: true, detail: {mode: this.mode, scope: "group", section: group.section, group: group.group}}));
        }
        return this;
    }

    // The entries of a surface open all at once, dropped in place.
    _dropAll() {
        this._nextEntries();
        this._releaseSave();
        this.switchAsk = null;
        this._switchAfterSave = null;
        this.changed.clear();
        this._clearInputs();
        this.errors.clear();
        this.conflict = null;
        this.confirmation = null;
        this._resetReason();
        this.requestComponentUpdate("editing");
    }

    // Goes on to `target` when the save on its way applies; a save not made
    // keeps the entries where they are.
    async _openOnAnswer(target) {
        this._switchAfterSave = target;
        try {
            await this._saving;
        } finally {
            this._openSwitchTarget(target);
        }
    }

    // Asks before `target` ({section, group}, {configure: true} for the
    // arranging of the card, {view} for another view of it) opens over unsaved entries; false when there are
    // none, and it opens at once.
    _askOver(target) {
        this._commitFocusedEntry();
        // With no edit there is nowhere to ask, and nothing to ask about.
        if (!this.editing && !this.openAll) return false;
        if (!this._laterFields()) return false;
        if (this.editing) this._showSection(this.editing.section);
        this.switchAsk = target;
        // The newer wish: the one before it is not gone back to.
        this._switchAfterSave = null;
        this.confirmation = null;
        this.requestComponentUpdate("switch");
        this._focusSwitch("[data-switching] [data-action='switch-save']");
        this._withdrawAsk();
        return true;
    }

    // Whether what was asked about is still there: the group's edit, or the
    // entries of a surface open all at once.
    get _stillEdited() {
        return this.openAll ? this._unsaved.size > 0 || this._refusedSince : Boolean(this.editing);
    }

    // «Сохранить изменения?» -- no block's name (owner decision C462).
    get switchQuestion() {
        return this.switchAsk && (this.editing || this.openAll) ? pageText(PROPERTY_VIEW_TEXT, "switchUnsavedPlainText", this) : "";
    }

    // The edited group is the one that asks. A view without that group, a rare
    // one hidden again or the phone's list of sections draws no such group, and
    // the question was nowhere: the foot asks then, as on a surface open all at once.
    get switchAtFoot() {
        if (!this.switchAsk || !this.editing || this.openAll || this.configuring) return false;
        const sections = this.visible(this.sections);
        if (!this.wide && sections.length > 1 && this.phoneSection === null) return true;
        const drawn = sections.find((section) => String(section.key) === this.selectedSection) ?? sections[0];
        return String(drawn?.key) !== this.editing.section
            || !this.visible(drawn?.groups).some((group) => String(group.key) === this.editing.group);
    }

    // The answer to «Сохранить изменения?» (owner decision C462, detail in
    // C464): "save" («Сохранить») saves the edited group and opens the asked
    // one once the save applies (a refusal, a conflict or a host's
    // confirmation keeps the edit where it is); "discard" («Отмена») drops
    // the entries as Cancel does -- the same sf-view-properties-cancel event
    // -- and opens it; "cancel" (Esc only, no button) keeps editing.
    async answerSwitch(answer) {
        const ask = this.switchAsk;
        this.switchAsk = null;
        if (!ask) return null;
        if (answer === "save") {
            this._switchAfterSave = ask;
            const result = await this._saveOrWait();
            this._openSwitchTarget(ask);
            return result;
        }
        if (answer === "discard") {
            // What is already sent cannot be taken back: only the later entries
            // go, and what was asked for waits for that save.
            if (this._saving) {
                if (!this._filesWait) this.changed = new Map(this._sentEntries);
                const {uploads} = this;
                this._clearInputs();
                if (this._filesWait) this.uploads = uploads;
                this.errors.clear();
                this.requestComponentUpdate("editing");
                this._openOnAnswer(ask);
                return null;
            }
            // A whole form is left without its Cancel: that asks the page to
            // close, and the person stays here.
            if (this.openAll) this._dropAll();
            else this.cancelEdit();
            this._openAsked(ask);
            return null;
        }
        this.requestComponentUpdate("switch");
        if (ask.configure || ask.view) this._focusAfterRender('[data-action="menu"]');
        else this._focusSwitch(`[data-group="${CSS.escape(ask.group)}"] [data-action='edit']`);
        return null;
    }

    // «Сохранить» of a question asked while a save is on its way waits for
    // that save, then saves what was entered after it: the question was about it.
    async _saveOrWait() {
        if (!this._saving) return this.saveGroup();
        const releases = this._releases;
        const answer = await this._saving;
        // Cancelled meanwhile: what is entered now is another edit's, not asked about.
        if (this._releases !== releases) return answer;
        return answer?.answer === "applied" && this._stillEdited && this._unsaved.size ? this.saveGroup() : answer;
    }

    // Only what was asked for over that very save: the answer to one the person
    // has left does not take the wish of the edit after it.
    _openSwitchTarget(target) {
        // A host's confirmation stands between: the group opens when it applies.
        if (!target || this._switchAfterSave !== target || (this._stillEdited && this.confirmation)) return;
        this._switchAfterSave = null;
        // Only what no save carries is left, in a field closed by now: it holds nobody.
        if (this._unsaved.size && !this._sentNow.size && !this._heldEntries.size && !this._filesComing.length && !this._refusedSince) {
            if (this.openAll) this._dropAll();
            else if (this.editing) this.cancelEdit();
        }
        if (this._stillEdited) this._focusSwitch(".sf-property-view-actions [data-action='save']", {lost: true});
        else this._openAsked(target);
    }

    _openAsked({section, group, configure, view}) {
        if (configure) return void this.startConfiguringView();
        if (view) {
            this._focusAfterRender('[data-action="menu"]');
            return void this._readView(view, {asked: true});
        }
        this._showSection(section);
        this.editGroup(section, group);
    }

    // The question and the group asked for are on screen: their section may not
    // be the one open.
    _showSection(section) {
        // The section chosen may stand behind the phone's list of them.
        if (String(this.selectedSection) === section && (this.wide || this.phoneSection === section || this.sections.length < 2)) return;
        if (this.wide) this.selectSection(section);
        else this.openPhoneSection(section);
    }

    // A question about the later entries goes when the save it was asked over
    // does not apply: it stands over the refusal's words.
    async _withdrawAsk() {
        const ask = this.switchAsk;
        if (!this._saving) return;
        const answer = await this._saving;
        if (answer?.answer === "applied" || this.switchAsk !== ask) return;
        this.switchAsk = null;
        this.requestComponentUpdate("switch");
    }

    // What the save on its way, if there is one, does not carry.
    _laterFields() {
        if (!this._saving) return this._unsaved.size;
        // Waiting for a file, it carries all that is entered by then.
        if (this._filesWait) return this._heldEntries.size;
        return new Set([...this._entriesSince(this._sentEntries).keys(), ...this._heldEntries.keys(), ...this._filesComing]).size;
    }

    // The focus goes with the question: to its Save, back to the pressed
    // «Изменить», or -- only where nothing else took it (`lost`) -- to the Save
    // of the group that stays edited.
    _focusSwitch(selector, {lost = false} = {}) {
        let frames = 0;
        const give = () => {
            const root = (this.panel ? this.panelContent?.() : null) ?? this;
            const host = root.querySelector?.(selector);
            const button = host?.localName === "button" ? host : host?.querySelector?.("button");
            if ((!button || button.disabled) && frames++ < 30) return requestAnimationFrame(give);
            const active = document.activeElement;
            if (lost && active && active !== document.body && active !== document.documentElement && active.isConnected) return;
            button?.focus?.({preventScroll: false});
            host?.closest?.("[data-switching]")?.scrollIntoView?.({block: "nearest"});
        };
        requestAnimationFrame(give);
    }

    // One press, one intent, one revision. Nothing is sent on blur and nothing
    // per field: a save carries the fields the person changed, against the
    // revision the read carried, and the host compares and sets.
    //
    // `confirm` is the digest of a confirmation the host asked for (port
    // 1.14.0): the same save raised again once the person has read what it does.
    // The fact after an applied save (simai/ui-pro#4; vocabulary §4, §5 save):
    // sf-property-view-saved {id, revision}. A page that refreshes its list on
    // a save listens here instead of wrapping the host port.
    announceSaved(answer) {
        const id = this.recordId || answer?.record_id || answer?.record?.record_id || null;
        const revision = answer?.revision ?? answer?.record?.revision ?? this.record?.revision ?? null;
        this.sfEmit("saved", {id, revision: revision === null ? "" : String(revision)});
    }

    // The client key of a save (port 1.24.0; Larena T-039; data standard
    // D15): record.create, record.save and group.save carry `client_key`, 32
    // lowercase hex digits, so a host can answer a press again after a lost
    // answer with what the first press did. The same values sent again while
    // the outcome is unknown go with the same key; an answer that says what
    // happened, or any change of what is sent, makes the next one new
    // (js/client-key.js). A host on an earlier edition gets no key: its
    // payloads are closed. Ported from the View set's sf-view-properties 1.40.0.
    _withClientKey(intent, payload) {
        if (!versionAtLeast(this.hostPort?.version, "1.24.0")) return {payload, clientKey: null};
        const clientKey = this.saveKeys.take(intent, payload);
        return {payload: {...payload, client_key: clientKey}, clientKey};
    }

    // A save raised and marked as on its way until its answer (or none) is
    // back: a press of the same save meanwhile sends nothing (the busy guard,
    // js/client-key.js).
    async _raiseSave(intent, payload, options) {
        const done = this.saveKeys.begin(intent, payload);
        if (this._createOnItsWay) this.requestComponentUpdate("saving");
        try {
            return await this._raise(intent, payload, options);
        } finally {
            done();
            if (intent === "record.create") this.requestComponentUpdate("saving");
        }
    }

    // «Создать» shows the Framework's loading until the host answers: a second
    // press would make a second record.
    get _createOnItsWay() {
        return this.saveKeys.creating;
    }

    // What the surface holds that this save did not carry: an entry changed
    // while the save was on its way, and one put back to what the record held
    // before it. Read before the record is replaced. This and _keepEntries come
    // from the View set's sf-view-properties 1.42.0: the answer wiped them.
    // Of a save whose entries were `dropped` nothing is left: all there is came after it.
    _entriesSince(sent, answered = false, dropped = false) {
        if (answered) this._leaveTyped();
        else {
            this._halfTyped = null;
            this._commitTyping();
        }
        this._keepStanding();
        if (dropped) return new Map(this.changed);
        const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
        const left = new Map([...this.changed].filter(([key, value]) => !sent.has(key) || !same(value, sent.get(key))));
        for (const key of sent.keys()) {
            const field = this.changed.has(key) ? null : this._fieldAt(key);
            if (field && Object.hasOwn(field, "value")) left.set(key, field.value ?? null);
        }
        return left;
    }

    // What fields refused since the save was sent, as mistakes held and as words of a text
    // that is gone: it keeps the edit open and is no change. With the value read before the
    // answer it became one, and the next save wrote that value over what the host had stored.
    get _refusedSince() {
        return [this._unsaidKey, ...this.askedErrors.keys(), ...this.goneWords.keys()].some((key) => key !== null && this._fieldAt(key));
    }

    // The field an answer found a text in that its control has not said yet.
    get _unsaidKey() {
        return this._halfTyped && !this._halfTyped.path.said ? this._halfTyped.key : null;
    }

    // The save applied: only the later entries stay, with what is wrong in them, and what
    // fields refused meanwhile, with no value (_refusedSince).
    _keepEntries(left) {
        this.changed = new Map(left);
        for (const key of [...this.inputErrors.keys()]) {
            if (left.has(key) || this.askedErrors.has(key)) continue;
            this._forgetEntry(key);
        }
        for (const [key, words] of [...this.goneWords]) if (this._sentWords?.has(words)) this.goneWords.delete(key);
        this.errors.clear();
        this.conflict = null;
    }

    _fieldAt(key) {
        for (const section of this.sections ?? []) {
            for (const group of section?.groups ?? []) {
                const field = (group?.fields ?? []).find((one) => String(one?.key) === String(key));
                if (field) return field;
            }
        }
        return null;
    }

    // Left, closed, or given another host: a create that was never answered does not
    // hold the button of the next one.
    _letCreateGo() {
        if (!this._createOnItsWay) return;
        this.saveKeys.release();
        this.requestComponentUpdate("saving");
    }

    // The save on its way is known by its promise: a question asked meanwhile
    // waits for it.
    saveGroup(options = {}) {
        return this.openAll ? this.saveAll(options) : this._tracked(() => this._saveGroup(options));
    }

    saveAll(options = {}) {
        return this._tracked(() => this._saveAll(options));
    }

    // The person left the edit a save was sent from (Cancel, another record):
    // the save goes on, but no question, wait or entry of the next edit is about
    // it. What it carried was put into the group edited next.
    _releaseSave() {
        this._saving = this._sentEntries = this._filesWait = null;
        this._releases += 1;
        this._letCreateGo();
    }

    _tracked(run) {
        // A press while the save waits for a file sends nothing more, nor one over a
        // record that is not the card's any more.
        if (this._filesWait || this.recordOnItsWay) return Promise.resolve(null);
        const before = this._sentEntries;
        const saving = run();
        if (this._sentEntries !== before) {
            const sent = this._sentEntries;
            const over = () => {
                if (this._sentEntries === sent) this._saving = this._sentEntries = null;
            };
            this._saving = saving;
            saving.then(over, over);
        }
        return saving;
    }

    async _saveGroup({confirm = null} = {}) {
        this._sayTyped();
        this._askFields();
        if (this.editing && this._heldEntries.size) return this._inputsInvalid();
        if (this.editing) this._sendImagesAgain();
        if (this.editing && this._filesComing.length) return this._checkReason() ? this._saveAfterFiles(() => this._saveAs("group", {confirm})) : null;
        if (!this.editing || this.changed.size === 0) return null;
        const values = this._savedValues();
        if (!Object.keys(values).length) return null;
        if (!this._checkReason()) return null;
        const reasonPayload = this._reasonPayload();
        const request = {
            record_id: this.recordId || null,
            collection: this.collection || null,
            section: this.editing.section,
            group: this.editing.group,
            values,
            revision: this.record?.revision ?? null,
            ...reasonPayload,
            ...(confirm ? {confirm} : {}),
        };
        // A press while this same save is on its way sends nothing: a double
        // click or Enter twice is one request, and the first answer is kept.
        if (this.saveKeys.pending("group.save", request)) return null;
        this.confirmation = null;
        const epoch = ++this.epoch;
        const {payload, clientKey} = this._withClientKey("group.save", request);
        this._savedAs = this._saveKind();
        const target = this.editing;
        const sent = this._sentEntries = new Map(this.changed);
        this._sentWords = new Set(this.goneWords.values());
        const answer = await this._raiseSave("group.save", payload, {stale: () => epoch !== this.epoch});
        if (clientKey) this.saveKeys.settle(clientKey, answer);
        if (!answer) return null;
        // Another group is edited by now, or none: the answer is the record's,
        // what is typed there is not its own.
        if (this.editing !== target) return this._savedElsewhere(answer);
        if (this._askedToConfirm(answer)) return answer;
        if (this._refusedForReason(answer)) return answer;
        if (answer.answer === "applied") {
            this._resetReason();
            this.record = answer.record ? {...answer.record, revision: answer.revision ?? answer.record.revision}
                : {...this.record, revision: answer.revision ?? this.record?.revision ?? null};
            const left = this._entriesSince(sent, true);
            // Something was entered meanwhile: the edit stays open with it.
            // A question over what was entered and taken back meanwhile is over
            // too: what was asked for opens.
            const goes = left.size > 0;
            if (goes) this._keepUnsent(left, values);
            this._takeSections(this.record);
            this._keepEntries(left);
            const over = !goes && !this._filesComing.length && !this._refusedSince;
            const ask = over ? this.switchAsk : null;
            if (over) {
                this.editing = null;
                this.switchAsk = null;
                this._nextEntries();
            }
            this._forgetGoneEntries();
            this._setState("ready");
            this.announceSaved(answer);
            if (ask) this._openAsked(ask);
            return answer;
        }
        if (answer.answer === "conflict") {
            // What the person typed is kept. The object moved underneath them and
            // saying so is the whole point of a conflict; discarding their work to
            // show the newer object would be the component deciding for them.
            this.conflict = answer.message || this.conflictText;
            this.requestComponentUpdate("conflict");
            await this._rereadAfterConflict(answer);
            return answer;
        }
        if (answer.answer === "refused" && answer.reason === "unknown-group") {
            // The arrangement moved under the panel (a view changed elsewhere).
            await this.load("requested");
            return answer;
        }
        if (answer.answer === "refused") {
            this._takeRefusal(answer);
            this.requestComponentUpdate("errors");
            return answer;
        }
        return this._saveUnanswered(answer);
    }

    // The answer to a group's save after the person left that group. Applied,
    // the record is taken and what is edited now stays; anything else was not
    // written, and is said beside Save rather than at another group's fields.
    _savedElsewhere(answer) {
        if (answer.answer === "applied") {
            this.record = answer.record ? {...answer.record, revision: answer.revision ?? answer.record.revision}
                : {...this.record, revision: answer.revision ?? this.record?.revision ?? null};
            this._takeSections(this.record);
            this._setState("ready");
            this.announceSaved(answer);
            return answer;
        }
        if (this.getAttribute("data-state") === "error" && this.record) this._setState("ready");
        // Left by Cancel: a save that was not made is what was asked for.
        if (!this.editing) return answer;
        const words = [...new Set(Object.values(answer.errors ?? {}).map(String))].join(" ");
        this.conflict = answer.message || words || (answer.answer === "conflict" ? this.conflictText
            : pageText(PROPERTY_VIEW_TEXT, "saveFailedText", this));
        this.requestComponentUpdate("conflict");
        return answer;
    }

    // A surface open all at once saves the whole object: a create makes it
    // (record.create), an edit saves every changed field as one revision
    // (record.save), port 1.12.0.
    async _saveAll({confirm = null} = {}) {
        this._sayTyped();
        this._askFields();
        if (this._heldEntries.size) return this._inputsInvalid();
        const creating = this._pressedAs ? this._pressedAs === "create" : this.mode === "create";
        this._sendImagesAgain();
        if (this._filesComing.length) return creating || this._checkReason() ? this._saveAfterFiles(() => this._saveAs(creating ? "create" : "save", {confirm})) : null;
        if (!creating && this.changed.size === 0) return null;
        const values = this._savedValues();
        if (!creating && !Object.keys(values).length) return null;
        if (!creating && !this._checkReason()) return null;
        const reasonPayload = creating ? {} : this._reasonPayload();
        const intent = creating ? "record.create" : "record.save";
        const request = creating
            ? {
                collection: this.collection || null,
                values,
            }
            : {
                record_id: this.recordId || null,
                collection: this.collection || null,
                values,
                revision: this.record?.revision ?? null,
                ...reasonPayload,
                ...(confirm ? {confirm} : {}),
            };
        // A press while this same save is on its way sends nothing (as above). A
        // create holds also when a field was edited meanwhile: it made a second
        // record.
        if (this.saveKeys.pending(intent, creating ? this._createSent ?? request : request)) return null;
        if (creating) this._createSent = request;
        this.confirmation = null;
        const epoch = ++this.epoch;
        const {payload, clientKey} = this._withClientKey(intent, request);
        this._savedAs = this._saveKind();
        const {_entries: entries} = this;
        const sent = this._sentEntries = new Map(this.changed);
        this._sentWords = new Set(this.goneWords.values());
        const answer = await this._raiseSave(intent, payload, {stale: () => epoch !== this.epoch});
        if (clientKey) this.saveKeys.settle(clientKey, answer);
        if (!answer) return null;
        // Cancel dropped what was sent, and what is typed by now is another edit's.
        const dropped = this._entries !== entries;
        if (dropped && answer.answer !== "applied") return this._saveLetGo(answer);
        // The button that waited was off, and lost the focus.
        if (creating && answer.answer !== "applied") this._focusSwitch(".sf-property-view-actions [data-action='create']", {lost: true});
        // A create is not confirmed: record.create carries no digest.
        if (!creating && this._askedToConfirm(answer)) return answer;
        if (!creating && this._refusedForReason(answer)) return answer;
        if (answer.answer === "applied") {
            const left = this._entriesSince(sent, true, dropped);
            if (!dropped) {
                this._resetReason();
                // The whole record goes on being edited, unless something else opens now.
                if (left.size || (!creating && !this._switchAfterSave)) this._keepUnsent(left, values);
                this._keepEntries(left);
            }
            if (creating) {
                const id = answer.record_id ?? answer.record?.record_id ?? null;
                const [collection, recordId] = [this.collection, this.recordId];
                this.dispatchEvent(new CustomEvent("sf-view-properties-created", {
                    bubbles: true, composed: true, detail: {record_id: id, collection: collection || null},
                }));
                // The page turned the card elsewhere on hearing it: it stays there. It was
                // turned back by the number alone, and what was typed meanwhile was saved
                // under that number into the page's new collection. Turned to the record just
                // made it goes on; so it does where the collection is named for the first time.
                if ((collection && this.collection !== collection) || (this.recordId !== recordId && this.recordId !== String(id))) return answer;
                // The page is told of the record; another one typed here since Cancel stays.
                if (dropped && (this._unsaved.size || this._refusedSince)) return answer;
                // The new object is shown as any object is: read, with what
                // this person may do with it.
                if (id !== null) {
                    // The mode first: record-id reads the record at once
                    // (attributeChangedCallback), and read while the mode was
                    // still create it asked for the empty object again, whose
                    // late answer replaced the created record (no edit, no id).
                    // What was entered while the create was on its way is an
                    // unsaved edit of the new record, with every field open.
                    const asked = this._switchAfterSave;
                    const {_saving, _sentEntries, _releases, uploads, goneWords, optionPages, optionSearches, _recordMoved, standing, _halfTyped} = this;
                    const {inputErrors, controlErrors, askedErrors: {held}} = this;
                    const [errors, own, controls] = [new Map(inputErrors), new Set(controlErrors), new Map(held)];
                    this.setAttribute("mode", left.size || this._filesComing.length || this._refusedSince ? "edit" : "auto");
                    this.setAttribute("record-id", String(id));
                    this._keepEntries(left);
                    // The mistakes in them went with the number of the record as well.
                    errors.forEach((message, key) => inputErrors.set(key, message));
                    own.forEach((key) => controlErrors.add(key));
                    controls.forEach((control, key) => held.set(key, control));
                    // What was asked for over the new record's entries still opens.
                    this._switchAfterSave = asked;
                    // The id is the card's own doing: nobody left this save, and
                    // the question that waits for it is still about it.
                    Object.assign(this, {_saving, _sentEntries, _releases, uploads, goneWords, optionPages, optionSearches, _recordMoved});
                    if (this.getAttribute("mode") === "edit") {
                        this._entriesOpen = true;
                        this._standing = {entries: this._entries, fields: standing};
                        this._halfTyped = _halfTyped && {..._halfTyped, entries: this._entries};
                    } else this._openEntries();
                    if (answer.record) {
                        this.record = answer.record;
                        this._takeSections(answer.record);
                        // The read record-id began is still on its way.
                        if (Array.isArray(answer.record.sections)) this._madeRecord = String(id);
                        this.view = answer.record.view ?? this.view;
                        this._setState("ready");
                    } else {
                        await this.load("created");
                    }
                    this._forgetGoneEntries();
                }
                return answer;
            }
            this.record = answer.record ?? this.record;
            this._takeSections(answer.record);
            this._setState("ready");
            this.announceSaved(answer);
            return answer;
        }
        if (answer.answer === "conflict") {
            // As a group save: what was typed is kept, the record is read again
            // at its current revision (port 1.21.0, 1.22.1 revision_moved).
            this.conflict = answer.message || this.conflictText;
            this.requestComponentUpdate("conflict");
            if (!creating) await this._rereadAfterConflict(answer);
            return answer;
        }
        if (answer.answer === "refused") {
            this._takeRefusal(answer);
            this.requestComponentUpdate("errors");
            return answer;
        }
        return this._saveUnanswered(answer);
    }

    // A save the host makes only once confirmed (port 1.14.0, the data view
    // port's shape since 1.8.0): refused with reason confirm_required, with what
    // the save will do and a digest of it. The person reads it in the bar where
    // they pressed save -- the component's own place for a question, as the
    // view's reset asks there -- and either confirms, which raises the same save
    // again with the digest, or goes back to editing, which sends nothing and
    // keeps every entry. A confirmation asked again -- the digest no longer
    // matched what the save would do -- is shown again with the host's new
    // words: a person confirms what will actually happen, never what was
    // described before something moved.
    _askedToConfirm(answer) {
        const confirm = answer?.confirm;
        if (answer?.answer !== "refused" || answer.reason !== "confirm_required"
            || !confirm || typeof confirm.digest !== "string" || !confirm.digest) return false;
        this.conflict = null;
        this.confirmation = {
            of: this._savedAs,
            text: String(confirm.summary || answer.message || ""),
            digest: confirm.digest,
            // A host that asks the reason only at confirmation (port 1.23.0
            // confirm.reason): the field opens above the question.
            reason: confirm.reason && typeof confirm.reason === "object" && confirm.reason.offered === true ? {...confirm.reason} : null,
        };
        if (this.confirmation?.reason) this.reasonOpen = true;
        this.requestComponentUpdate("confirmation");
        return true;
    }

    // ─── C460: the reason of a change (variant R-B, port 1.23.0) ───────────
    //
    // Ported from the View set's sf-view-properties 1.39 (simai/ui-view): the
    // field under the edited fields, «Add a reason» in the bar, the record's
    // change_reason (required, max_length, hint), the confirmation's own
    // reason, and the host's refusals reason_required and reason_invalid
    // shown under the field with nothing written and every entry kept.

    // The host records a reason with a write (capability change-reason); a
    // card that only shows, or creates, has no write to give a reason for.
    get reasonOffered() {
        if (this._pressedAs ? this._pressedAs === "create" : ["view", "create"].includes(this.mode)) return false;
        return Boolean(this.hostPort?.capabilities?.includes?.("change-reason")) || Boolean(this.confirmation?.reason);
    }

    // How a reason is taken now: the confirmation's own (confirm.reason)
    // while the host asks, else the record's (change_reason).
    get _reasonRule() {
        return this.confirmation?.reason ?? this.changeReason ?? null;
    }

    // The record says a write is not made without a reason: the field is
    // open from the start, marked required, and «Add a reason» is not drawn.
    get reasonRequired() {
        return this.reasonOffered && this._reasonRule?.required === true;
    }

    get reasonLimit() {
        const limit = Number(this._reasonRule?.max_length);
        return Number.isInteger(limit) && limit >= 1 && limit <= REASON_LIMIT ? limit : REASON_LIMIT;
    }

    get reasonHint() {
        const own = this._reasonRule?.hint;
        return typeof own === "string" && own.trim() ? own : pageText(PROPERTY_VIEW_TEXT, "reasonHintText", this);
    }

    // Is the field on screen in the edit: required, or opened by the person.
    get reasonShown() {
        return this.reasonOffered && (this.reasonRequired || this.reasonOpen);
    }

    _takeChangeReason(answer) {
        const own = answer?.change_reason ?? answer?.record?.change_reason ?? null;
        if (own && typeof own === "object") this.changeReason = {...own};
        else if (answer && ("change_reason" in answer || answer.record)) this.changeReason = null;
        if (this.reasonOffered) this._ensureTags(["sf-input-textarea"]);
    }

    // The Framework elements the reason and the delete question draw, asked
    // for when they are needed (the textarea is a lazy relation already;
    // sf-modal and sf-confirm are not relations of this copy).
    _ensureTags(tags) {
        const registry = globalThis.customElements;
        const missing = tags.filter((tag) => !registry?.get?.(tag));
        if (!missing.length || typeof globalThis.SF?.Loader?.ensure !== "function") return Promise.resolve();
        return Promise.resolve(globalThis.SF.Loader.ensure(missing, {timeout: 10000})).catch(() => null);
    }

    // «Add a reason»: the field opens above the bar, with the focus in it.
    openReason() {
        if (!this.reasonOffered || this.reasonOpen) return false;
        this.reasonOpen = true;
        this.requestComponentUpdate("reason");
        this._focusReasonSoon();
        return true;
    }

    setReason(value) {
        if (this.recordOnItsWay) return this;
        this.reasonText = typeof value === "string" ? value : String(value ?? "");
        if (this.reasonError) {
            this.reasonError = "";
            this.requestComponentUpdate("reason");
        }
        return this;
    }

    // A reason typed with no field changed is of no edit: it is held over the
    // edit's end and stands in the next edit of this record (since 1.42.8).
    _holdReason() {
        if (this._reasonValue()) this._reasonHeld = this.reasonText;
        this._resetReason();
        return this._reasonHeld;
    }

    _takeReason() {
        this.reasonText = this._holdReason();
        this.reasonOpen = Boolean(this.reasonText);
        this._reasonHeld = "";
    }

    _resetReason() {
        this.reasonOpen = false;
        this.reasonText = "";
        this.reasonError = "";
    }

    // What travels: trimmed, without control characters but a line feed,
    // and only when something is left; never without the capability.
    _reasonValue() {
        return String(this.reasonText ?? "").replace(/\r\n?/gu, "\n").replace(REASON_CONTROLS, "").trim();
    }

    _reasonPayload() {
        if (!this.reasonOffered) return {};
        const reason = this._reasonValue();
        return reason ? {reason} : {};
    }

    // Held before anything is sent: too long, or required and empty.
    _checkReason() {
        if (!this.reasonOffered) return true;
        const reason = this._reasonValue();
        let error = "";
        if (reason.length > this.reasonLimit) {
            error = pageText(PROPERTY_VIEW_TEXT, "reasonTooLongText", this).replace("{n}", String(this.reasonLimit));
        } else if (this.reasonRequired && !reason) {
            error = pageText(PROPERTY_VIEW_TEXT, "reasonRequiredText", this);
        }
        if (!error) return true;
        this._showReasonError(error);
        return false;
    }

    // The host refused for the reason (reason_required, reason_invalid):
    // nothing was written, the entries and the reason stay, its words stand
    // under the field. A host that does not announce change-reason has no such
    // field on screen: its words stand beside Save, as any refusal's.
    _refusedForReason(answer) {
        if (answer?.answer !== "refused" || !["reason_required", "reason_invalid"].includes(answer.reason)) return false;
        const words = String(answer.message || pageText(PROPERTY_VIEW_TEXT,
            answer.reason === "reason_required" ? "reasonRequiredText" : "reasonInvalidText", this));
        this.conflict = this.reasonOffered ? null : words;
        if (this.reasonOffered) this._showReasonError(words);
        else this.requestComponentUpdate("conflict");
        return true;
    }

    _showReasonError(message) {
        this.reasonOpen = true;
        this.reasonError = String(message);
        this.requestComponentUpdate("reason");
        this._focusReasonSoon();
    }

    _reasonControl() {
        const root = this.panel ? (this.panelContent?.() ?? this) : this;
        return root?.querySelector?.("sf-input-textarea[data-reason]") ?? this.querySelector?.("sf-input-textarea[data-reason]") ?? null;
    }

    _focusReason() {
        const control = this._reasonControl();
        const area = control?.querySelector?.("textarea");
        if (!area) return false;
        area.focus({preventScroll: false});
        control.scrollIntoView?.({block: "nearest"});
        return true;
    }

    // The field's element may arrive after the press (sf-input-textarea is a
    // lazy relation, asked for here): the focus waits for its textarea, three
    // seconds at most (a busy page draws a fetched element some frames
    // late), and never takes the focus from somewhere the person moved it
    // meanwhile.
    async _focusReasonSoon() {
        const before = globalThis.document?.activeElement ?? null;
        await this._ensureTags(["sf-input-textarea"]);
        await this.whenRendered?.(null, {next: false});
        const until = Date.now() + 3000;
        while (Date.now() < until) {
            await new Promise((done) => requestAnimationFrame(done));
            if (!this.reasonShown) return false;
            const now = globalThis.document?.activeElement ?? null;
            if (now !== before && now !== globalThis.document?.body && !this.contains(now) && !this.panelContent?.()?.contains?.(now)) return false;
            // A focus the textarea lost again at once (its element drawing
            // itself once more, Firefox under load) is given back: the field
            // holds the focus one frame before the wait ends.
            if (this._focusReason()) {
                await new Promise((done) => requestAnimationFrame(done));
                if (this._reasonControl()?.contains?.(globalThis.document?.activeElement)) return true;
            }
        }
        return false;
    }

    confirmSave() {
        const digest = this.confirmation?.digest;
        if (!digest) return Promise.resolve(null);
        // What was asked for over unsaved entries opens once this save applies.
        const asked = this._switchAfterSave;
        return this.saveGroup({confirm: digest}).then((answer) => {
            this._openSwitchTarget(asked);
            return answer;
        });
    }

    cancelConfirmation() {
        const switching = Boolean(this._switchAfterSave);
        this._switchAfterSave = null;
        this.confirmation = null;
        this.requestComponentUpdate("confirmation");
        if (switching) this._focusSwitch(".sf-property-view-actions [data-action='save']", {lost: true});
        return this;
    }

    // Configuring the view. The host decides three separate things and the
    // component decides none of them: whether a view can be configured at all
    // (the capability), which layers this person may write (`editable`, per
    // person rather than per host, which is why it travels in the answer), and
    // which layer hid a given entry (`hiddenBy`, so the rule that hiding for
    // everyone cannot be undone in a personal view stays in one place).
    get canConfigureView() {
        // Arranging is offered where it can be saved, and not on a surface
        // placed only to show the object. A new record is laid out by the same
        // arrangement as an existing one, so the form is arranged where it is
        // filled in too (owner, 2026-10-16: «нет настройки формы» on create).
        if (this.mode === "view") return false;
        return Boolean(this.hostPort?.capabilities?.includes?.("view-settings"))
            && Boolean(this.view)
            && this.editableLayers.length > 0;
    }

    // The named views this person may choose between. A view is a whole
    // arrangement with a permanent id -- which is what makes renaming possible
    // -- and the layers still resolve inside whichever one is chosen. Larena
    // had already settled this shape for its lists before the panel needed it,
    // and one idea met twice is worth more than two ideas (owner, 2026-10-09).
    //
    // One view is not a choice, so the component draws no chooser for it.
    get viewProfiles() {
        const profiles = this.view?.profiles;
        if (!Array.isArray(profiles)) return [];
        return profiles.filter((profile) => profile && typeof profile.id === "string" && profile.id);
    }

    get viewProfile() {
        const current = this.view?.profile;
        if (typeof current === "string" && current) return current;
        return this.viewProfiles[0]?.id ?? null;
    }

    // Whether a view may be removed. The last shared one may not: a scope with
    // no shared view has nothing for a person who has made none of their own.
    // The host refuses it too -- it owns the list -- but a control that can
    // only be refused is not offered, which is the same rule the saved-view
    // controls answer to (owner, 2026-10-09).
    canDeleteViewProfile(id) {
        const profiles = this.viewProfiles;
        const profile = profiles.find((item) => item.id === String(id ?? ""));
        if (!profile) return false;
        if (!profile.shared) return true;
        return profiles.filter((item) => item.shared).length > 1;
    }

    // Making a view, from what is on screen. The host gives it an id and
    // answers with the record through it, because a person who has just made a
    // view is looking at it.
    createViewProfile(label, {shared = false} = {}) {
        const name = String(label ?? "").trim();
        if (!name) return null;
        if (this.namingView) {
            this.namingView = false;
            this.requestComponentUpdate("view-naming");
        }
        return this._viewProfileIntent("view.create", {
            label: name,
            shared: Boolean(shared),
            view: this.layerDraft ?? this._layerCopy(this.viewTarget),
        });
    }

    // «Add a view» asks for the name first. Making «New view» at once wrote a
    // view nobody had named, switched to it, and left a placeholder behind
    // when the person did not rename it (simai.main QA, 2026-10-27).
    startNamingView() {
        this.namingView = true;
        this.requestComponentUpdate("view-naming");
        return true;
    }

    cancelNamingView() {
        this.namingView = false;
        this.requestComponentUpdate("view-naming");
    }

    // A rename changes the label. The id is permanent, so anything pointing at
    // the view keeps pointing at it.
    renameViewProfile(id, label) {
        const name = String(label ?? "").trim();
        const profile = String(id ?? "");
        if (!name || !profile) return null;
        if (!this.viewProfiles.some((item) => item.id === profile)) return null;
        return this._viewProfileIntent("view.rename", {profile, label: name});
    }

    deleteViewProfile(id) {
        const profile = String(id ?? "");
        if (!this.canDeleteViewProfile(profile)) return null;
        return this._viewProfileIntent("view.delete", {profile});
    }

    // The three acts answer the way a read answers, so they are taken the same
    // way: whatever the host sends back is the arrangement from now on.
    async _viewProfileIntent(intent, payload) {
        // Before the count: it would drop the answer of the record on its way.
        if (this.recordOnItsWay) return null;
        const epoch = ++this.epoch;
        const answer = await this._raise(intent, {
            record_id: this.recordId || null,
            collection: this.collection || null,
            ...payload,
        }, {stale: () => epoch !== this.epoch});
        if (!answer) return null;
        if (answer.answer !== "applied") {
            this._setState("error", answer.message || (answer.answer === "unavailable"
                ? pageText(PROPERTY_VIEW_TEXT, "viewSaveFailedText", this) : this.viewDeniedText));
            return answer;
        }
        this.record = answer.record ?? this.record;
        this._openEntries();
        this._takeSections(answer.record);
        this.view = answer.record?.view ?? this.view;
        this.layerDraft = this.configuring ? this._layerCopy(this.viewTarget) : null;
        this._setState("ready");
        this.requestComponentUpdate("profiles");
        return answer;
    }

    // Asking for a different view. The host answers as it answers a read,
    // because reading a record through another arrangement is reading the
    // record. What a person chose is the host's to remember: a choice kept
    // here would live in one browser and vanish in the next, which looks
    // broken rather than absent.
    selectViewProfile(id) {
        return this._readView(id);
    }

    // Another view chosen by the person: what is unsaved is asked about first,
    // as before arranging, and a save on its way is waited for (since 1.42.7).
    // Arranged, the card has nothing unsaved but a file that came meanwhile.
    _chooseView(id) {
        if (this.recordOnItsWay) return null;
        const view = String(id ?? "");
        if (view === this.viewProfile || !this.viewProfiles.some((profile) => profile.id === view)) return null;
        if (!this.configuring) {
            if (this._askOver({view})) return null;
            if (this._saving) {
                this._openOnAnswer({view});
                return null;
            }
        }
        this.switchAsk = null;
        this._switchAfterSave = null;
        return this._readView(view, {asked: true});
    }

    async _readView(id, {asked = false} = {}) {
        const wanted = String(id ?? "");
        if (!wanted || wanted === this.viewProfile) return null;
        if (!this.viewProfiles.some((profile) => profile.id === wanted)) return null;
        const epoch = ++this.epoch;
        const answer = await this._raise("view.profile", {
            record_id: this.recordId || null,
            collection: this.collection || null,
            profile: wanted,
        }, {stale: () => epoch !== this.epoch});
        if (!answer) return null;
        if (answer.answer !== "applied") {
            this._setState("error", answer.message || (answer.answer === "unavailable"
                ? pageText(PROPERTY_VIEW_TEXT, "stateLoadFailed", this) : this.viewDeniedText));
            // Chosen by the page while a record was on its way: its answer was
            // dropped for this one, so the record is read again.
            if (this.recordOnItsWay) await this.load("requested");
            return answer;
        }
        // The view alone came, and the record is still on its way: it is read now.
        if (this.recordOnItsWay && !answer.record) return this.load("requested");
        // What was entered since the person was asked stays, with its edit.
        if (asked) this._leaveTyped();
        this.record = answer.record ?? this.record;
        this._openEntries();
        this._takeSections(answer.record);
        this.view = answer.record?.view ?? this.view;
        if (!(asked && this._stillEdited && (this._unsaved.size || this._unsaidKey !== null))) {
            this._halfTyped = null;
            this._releaseSave();
            if (this.editing) this[asked ? "_holdReason" : "_resetReason"]();
            this.editing = null;
            this._nextEntries();
            this.changed.clear();
            this._clearInputs();
        }
        this._setState("ready");
        if (this.configuring) this.setViewTarget(this._layerOfProfile());
        this.requestComponentUpdate("profile");
        return answer;
    }

    get editableLayers() {
        const editable = this.view?.editable;
        return Array.isArray(editable) ? editable.filter((kind) => kind === "personal" || kind === "shared") : [];
    }

    layerDenied(kind) {
        if (this.editableLayers.includes(kind)) return null;
        return this.view?.denied?.[kind] || this.viewDeniedText;
    }

    _emptyLayer() {
        return {schema_version: 1, sections: {}, groups: {}, fields: {}};
    }

    _layerCopy(kind) {
        const stored = this.view?.layers?.[kind]?.view;
        return stored ? copy(stored) : this._emptyLayer();
    }

    _layerRevision(kind) {
        const layer = this.view?.layers?.[kind];
        return layer ? layer.revision ?? null : null;
    }

    // Reading choice, not arrangement: a rare entry is declared rare by whoever
    // owns the collection, and showing it changes no value and writes no layer.
    // It was an attribute only, so nobody short of the host could ever see one.
    toggleShowRare() {
        this._leaveFields();
        this.toggleAttribute("show-rare", !this.showRare);
        this.requestComponentUpdate("show-rare");
        return this.showRare;
    }

    // Whether anything in this record is declared rare. Without one the menu does
    // not offer to show rare entries, because an item that changes nothing reads
    // as a feature that is broken.
    get hasRare() {
        const anyRare = (entries) => (entries ?? []).some((entry) => entry?.rare === true);
        return (this.sections ?? []).some((section) => section?.rare === true
            || anyRare(section?.groups)
            || (section?.groups ?? []).some((group) => anyRare(group?.fields)));
    }

    // The layer a view is written to is the view's own: a shared view is the
    // shared layer, a personal one the personal layer, when this person may
    // write it.
    _layerOfProfile() {
        const profile = this.viewProfiles.find((item) => item.id === this.viewProfile);
        const wanted = profile?.shared ? "shared" : "personal";
        return this.editableLayers.includes(wanted) ? wanted : this.viewTarget;
    }

    startConfiguringView() {
        if (!this.canConfigureView || this.recordOnItsWay) return false;
        // Arranging draws no fields to type into, so what was typed was dropped
        // without a word: the card asks first, as for another group.
        if (!this.configuring && this._askOver({configure: true})) return false;
        // All of it is on its way: not asked about, and waited for, since a
        // refusal after the fields were gone lost them.
        if (!this.configuring && this._saving && this._unsaved.size) {
            this._openOnAnswer({configure: true});
            return false;
        }
        this.switchAsk = null;
        this._switchAfterSave = null;
        this.configuring = true;
        if (this.viewProfiles.length) this.viewTarget = this._layerOfProfile();
        // What the arrangement was when the mode was entered. Every change in
        // this mode is written at once, so «cancel» can only mean putting back
        // what a person started from -- which is what a person means by it.
        this.arrangementEntered = {
            kind: this.viewTarget,
            revision: this._layerRevision(this.viewTarget),
            view: this._layerCopy(this.viewTarget),
        };
        this.resetAsked = false;
        this.layerDraft = this._layerCopy(this.viewTarget);
        this._bindSectionDropTarget();
        this.entryErrors = new Map();
        // Nothing is unsaved here. A surface open all at once has nothing to
        // cancel then; a panel's Cancel would ask the host to close it.
        if (!this.openAll) {
            const reason = this._holdReason();
            this.cancelEdit();
            this._reasonHeld = reason;
        }
        this.requestComponentUpdate("configuring");
        // Arranging shows every group; those not read yet are read now.
        this._readShownGroups("started");
        this._focusAfterRender(['.sf-property-view-configure-bar [data-action="view-profile"]', ".sf-property-view-configure-bar"]);
        return true;
    }

    stopConfiguringView() {
        const wasConfiguring = this.configuring;
        this.configuring = false;
        this._bindSectionDropTarget();
        this.layerDraft = null;
        this.arrangementEntered = null;
        this.resetAsked = false;
        this.entryErrors = new Map();
        this.requestComponentUpdate("configuring");
        if (wasConfiguring) this._focusAfterRender('[data-action="menu"]');
    }

    // Where the keyboard goes when the mode changes. The menu that started
    // arranging closes and the bar that ends it goes away, and each left the
    // focus on the page's body, so a keyboard user started again from the top
    // (simai.main keyboard QA, 2026-10-28). Entering, the focus goes to the
    // arranging bar's view chooser (its first control otherwise: the first was
    // Reset, the act that takes most away); leaving, to the panel's menu,
    // where the mode was entered from. The first selector that finds a
    // control wins.
    _focusAfterRender(selectors) {
        // What can take focus is the layer stack's one list (core.runtime 1.19.0).
        const inside = (area) => (area?.matches?.(FOCUSABLE) ? area : area?.querySelector?.(FOCUSABLE)) ?? null;
        this.whenRendered(() => requestAnimationFrame(async () => {
            const root = this.panelContent?.() ?? this;
            let target = null;
            for (const selector of [selectors].flat()) {
                const area = [...(root?.querySelectorAll?.(selector) ?? [])].pop() ?? null;
                if (!area) continue;
                target = inside(area);
                // A child defined lazily (the view chooser on a cold page) has
                // no control yet on the first frame, and the next selector's
                // first control -- Reset -- took the focus in its place
                // (simai.main, 2026-10-28). Its definition and first render are
                // waited for before falling through.
                if (!target && area.localName.includes("-")) {
                    await customElements.whenDefined(area.localName);
                    await area.whenRendered?.();
                    await new Promise((done) => requestAnimationFrame(done));
                    target = inside(area);
                }
                if (target) break;
            }
            if (!target || !target.isConnected) return;
            const active = document.activeElement;
            // Only where the focus was lost: a person who has already moved on
            // keeps where they went.
            if (active && active !== document.body && root?.contains?.(active)) return;
            target.focus({preventScroll: true});
        }), {next: true});
    }

    // Leaving the mode with the arrangement a person started from. Not the same
    // as resetting: a reset takes the layer away and lets what lies beneath show
    // through, while this writes back the arrangement that was there when the
    // mode was entered, including one a person had made earlier.
    //
    // Nothing written since then means nothing to write back: the host's layer
    // is still the one entered with, and an identical view.save still cost a
    // shared revision and a history entry (simai.main QA, 2026-10-28).
    async cancelConfiguringView() {
        if (!this.configuring) return false;
        const entered = this.arrangementEntered;
        if (!entered || entered.kind !== this.viewTarget) {
            this.stopConfiguringView();
            return true;
        }
        const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
        const stored = this._layerCopy(entered.kind);
        const untouched = entered.revision != null && this._layerRevision(entered.kind) === entered.revision;
        if (untouched || same(stored, entered.view)) {
            // A write the host refused leaves the draft ahead of the layer, so
            // what is drawn is read again; an untouched draft needs nothing.
            if (!same(this.layerDraft, entered.view)) await this.load("view-cancel");
            this.stopConfiguringView();
            return true;
        }
        this.layerDraft = copy(entered.view);
        const answer = await this.saveView();
        await this.load("view-cancel");
        this.stopConfiguringView();
        return answer;
    }

    // A reset asks first. It takes away everything a person arranged in this
    // layer, and a single press of a button next to «done» is too little for
    // that; the button says what it will do and the next press does it.
    askReset() {
        if (!this.configuring) return false;
        this.resetAsked = true;
        this.requestComponentUpdate("reset-ask");
        return true;
    }

    cancelReset() {
        this.resetAsked = false;
        this.requestComponentUpdate("reset-ask");
        return true;
    }

    setViewTarget(kind) {
        if (!this.editableLayers.includes(kind) || kind === this.viewTarget) return false;
        this.viewTarget = kind;
        this.layerDraft = this._layerCopy(kind);
        this.entryErrors = new Map();
        this.requestComponentUpdate("view-target");
        return true;
    }

    // A hidden entry can be shown again only from the layer that hid it or above
    // it. `package` is above both, `shared` above `personal`, so a personal view
    // cannot reveal what was hidden for everyone -- and the component is told
    // which layer decided rather than working it out.
    canChangeVisibility(entry) {
        const hiddenBy = entry?.hiddenBy ?? null;
        if (!hiddenBy) return true;
        if (hiddenBy === "package") return false;
        if (hiddenBy === "shared") return this.viewTarget === "shared";
        return true;
    }

    entryError(kind, key) {
        return this.entryErrors.get(`${kind}:${key}`) ?? null;
    }

    // The resolved siblings of a container, in the order they are drawn. The move
    // is computed against what a person sees, not against what the layer stores:
    // a layer is sparse, so the entry being dragged may have no order in it yet.
    _groupsOf(sectionKey) {
        const section = this.sections.find((item) => String(item.key) === String(sectionKey));
        return Array.isArray(section?.groups) ? section.groups : [];
    }

    _fieldsOf(groupKey) {
        for (const section of this.sections) {
            for (const group of section.groups ?? []) {
                if (String(group.key) === String(groupKey)) return Array.isArray(group.fields) ? group.fields : [];
            }
        }
        return [];
    }

    _locateGroup(groupKey) {
        for (const section of this.sections) {
            for (const group of section.groups ?? []) {
                if (String(group.key) === String(groupKey)) return {section, group};
            }
        }
        return null;
    }

    // Dense order for the containers a move touched, and only those. A single
    // sparse order cannot say «between B and C» -- two neighbours may share a
    // number, or have none -- so the layer takes over the order of the one or two
    // containers that changed and leaves every other container resolving as it did.
    _writeOrder(bucket, items, extra = {}) {
        items.forEach((item, index) => {
            const key = String(item.key);
            bucket[key] = {...(bucket[key] ?? {}), ...extra, order: index + 1};
        });
    }

    // A field dropped on a section in the list lands in that section's first
    // group that takes fields. A section is not itself a container of fields --
    // a group is -- so something has to choose, and the first group is the one a
    // person sees at the top of the section they aimed at. A section whose only
    // groups are related lists takes nothing, and the drop is refused rather
    // than landing somewhere invisible.
    moveFieldToSection(fieldKey, sectionKey) {
        if (!this.configuring || !this.layerDraft) return false;
        const section = (this.sections ?? []).find((candidate) => String(candidate.key) === String(sectionKey));
        if (!section) return false;
        const group = (section.groups ?? []).find((candidate) => candidate.kind !== "related");
        if (!group) return false;
        return this.moveField(fieldKey, String(group.key), (group.fields ?? []).length);
    }

    // The section list is a drop target of its own rather than a sortable list:
    // a list would name the whole column, and a field has to land on one section
    // in it. sf-sortable publishes exactly this seam for a target that is not a
    // list, and it resolves by pointer, so moving a field to another section with
    // the keyboard is still missing.
    _bindSectionDropTarget() {
        if (!this.configuring) {
            this._releaseSectionTarget?.();
            this._releaseSectionTarget = null;
            return;
        }
        if (this._releaseSectionTarget) return;
        const register = globalThis.SF?.Sortable?.registerSortableDropTarget;
        if (typeof register !== "function") return;
        const sectionAt = (x, y) => {
            const under = globalThis.document?.elementFromPoint?.(x, y);
            // While the view is arranged the sections are rows of their own, so a
            // field may be dropped on a tab the same way it is dropped on a group.
            // sf-tree 2.0 draws its entries as rows of class markup, each named
            // by data-value (the section key).
            const item = under?.closest?.("[data-section-tab], .sf-tree-item[data-value]");
            // Another panel's list is not this panel's drop target. The drawer
            // moves the content out of the element, so asking `closest` for an
            // sf-view-properties finds nothing at all -- which is why the first
            // version of this resolved on no section and a field dropped on the
            // list simply stayed where it was.
            const content = this.panelContent();
            if (!item || !content || !content.contains(item)) return null;
            return item;
        };
        this._releaseSectionTarget = register({
            resolve: (x, y, session) => {
                // A field lands in the section's first group; a whole area moves
                // to the section itself. Anything else is not ours.
                if (session?.group && !["field", "group"].includes(session.group)) return null;
                const item = sectionAt(x, y);
                if (!item) return null;
                const key = item.getAttribute("data-section-tab") ?? item.getAttribute("data-value");
                if (key === this.selectedSection) return null;
                // A tree row's own box holds its children too; the line the
                // indicator marks is the row's container.
                const shown = item.matches("[data-section-tab]")
                    ? item
                    : item.querySelector(":scope > .sf-tree-item-container") || item;
                return {
                    descriptor: {section: key},
                    rect: shown.getBoundingClientRect(),
                    label: item.querySelector(":scope > .sf-tree-item-container > .sf-tree-item-name")?.textContent?.trim()
                        || item.textContent?.trim() || key,
                };
            },
            drop: (session, descriptor) => {
                if (!descriptor?.section) return false;
                if (session?.group === "group") {
                    return this.moveGroup(session?.item, descriptor.section, Number.MAX_SAFE_INTEGER);
                }
                return this.moveFieldToSection(session?.item, descriptor.section);
            },
        });
    }

    moveField(fieldKey, toGroupKey, index) {
        if (!this.configuring || !this.layerDraft) return false;
        const target = this._locateGroup(toGroupKey);
        if (!target) return false;
        let moved = null;
        let fromGroup = null;
        for (const section of this.sections) {
            for (const group of section.groups ?? []) {
                const at = (group.fields ?? []).findIndex((field) => String(field.key) === String(fieldKey));
                if (at >= 0) {
                    fromGroup = group;
                    [moved] = group.fields.splice(at, 1);
                    break;
                }
            }
            if (moved) break;
        }
        // A field being placed may be coming back from outside the arrangement
        // rather than from another group.
        let fromUnplaced = false;
        if (!moved) {
            const waiting = this.record?.unplaced ?? [];
            const at = waiting.findIndex((field) => String(field.key) === String(fieldKey));
            if (at >= 0) {
                [moved] = waiting.splice(at, 1);
                fromUnplaced = true;
            }
        }
        if (!moved) return false;
        const into = target.group.fields ?? (target.group.fields = []);
        const at = Math.max(0, Math.min(Number.isInteger(index) ? index : into.length, into.length));
        into.splice(at, 0, moved);
        this._writeOrder(this.layerDraft.fields, into, {group: String(toGroupKey)});
        if (fromUnplaced) {
            this._writeOrder(this.layerDraft.fields, this.record?.unplaced ?? [], {group: null});
        }
        if (fromGroup && fromGroup !== target.group) {
            this._writeOrder(this.layerDraft.fields, fromGroup.fields ?? [], {group: String(fromGroup.key)});
        }
        this.requestComponentUpdate("view-move");
        return this.saveView();
    }

    moveGroup(groupKey, toSectionKey, index) {
        if (!this.configuring || !this.layerDraft) return false;
        const target = this.sections.find((item) => String(item.key) === String(toSectionKey));
        if (!target) return false;
        let moved = null;
        let fromSection = null;
        for (const section of this.sections) {
            const at = (section.groups ?? []).findIndex((group) => String(group.key) === String(groupKey));
            if (at >= 0) {
                fromSection = section;
                [moved] = section.groups.splice(at, 1);
                break;
            }
        }
        if (!moved) return false;
        const into = target.groups ?? (target.groups = []);
        const at = Math.max(0, Math.min(Number.isInteger(index) ? index : into.length, into.length));
        into.splice(at, 0, moved);
        this._writeOrder(this.layerDraft.groups, into, {section: String(toSectionKey)});
        if (fromSection && fromSection !== target) {
            this._writeOrder(this.layerDraft.groups, fromSection.groups ?? [], {section: String(fromSection.key)});
        }
        this.requestComponentUpdate("view-move");
        return this.saveView();
    }

    // Width, template variant and hint, one field at a time. The value is written
    // into the layer and onto the drawn entry together, so the view moves under
    // the person's hand and the layer is what gets stored.
    setFieldView(fieldKey, patch = {}) {
        if (!this.configuring || !this.layerDraft) return false;
        // `label` is this view's name for the field, the same way a section and
        // an area carry one: the collection keeps its own, and resetting the
        // layer gives it back.
        const allowed = ["width", "variant", "hint", "label"];
        const change = Object.fromEntries(Object.entries(patch).filter(([key]) => allowed.includes(key)));
        if (!Object.keys(change).length) return false;
        const key = String(fieldKey);
        this.layerDraft.fields[key] = {...(this.layerDraft.fields[key] ?? {}), ...change};
        for (const section of this.sections) {
            for (const group of section.groups ?? []) {
                for (const field of group.fields ?? []) {
                    if (String(field.key) === key) Object.assign(field, change);
                }
            }
        }
        this.requestComponentUpdate("view-field");
        return this.saveView();
    }

    // The glyphs a section may be marked with. A hundred and twenty names from
    // the Framework's own icon set, the ones products actually reach for, read
    // in rows of what a record's sections are usually about -- what a thing is,
    // who it belongs to, when it happens, what it costs, what it is made of. A
    // host with its own vocabulary passes `section-icons` and this is replaced
    // wholesale rather than added to, because a list nobody chose is a list that
    // grows until it is useless.
    // The input as it was given: a list of glyph names, or nothing for the
    // component's own. A declared input answers with what it was told, so the
    // resolved list is a second question rather than this one's answer.
    get sectionIcons() {
        return this.getAttribute("section-icons") || "";
    }

    get sectionIconChoices() {
        const given = this.sectionIcons;
        if (given) return given.split(/[\s,]+/u).filter(Boolean);
        return SECTION_ICONS;
    }

    // A section's glyph is this view's, like its name: the layer carries it and
    // resetting the layer gives the host's back.
    setSectionIcon(sectionKey, icon) {
        if (!this.configuring || !this.layerDraft) return false;
        const name = String(sectionKey);
        const section = this.sections.find((part) => String(part.key) === name);
        if (!section) return false;
        const next = String(icon ?? "").trim() || null;
        this.layerDraft.sections[name] = {...(this.layerDraft.sections[name] ?? {}), icon: next};
        section.icon = next;
        this.requestComponentUpdate("view-section-icon");
        return this.saveView();
    }

    // Naming what is on screen. A label is the layer's to set -- the port has
    // carried `label` for a section and a group since 1.6.0 -- so renaming is an
    // arrangement, not a change to the collection: what it renames is this
    // view's name for it, and resetting the layer gives the host's name back.
    renameEntry(kind, key, label) {
        if (!this.configuring || !this.layerDraft) return false;
        const buckets = {section: "sections", group: "groups"};
        const bucket = buckets[kind];
        if (!bucket) return false;
        const next = String(label ?? "").trim();
        if (!next) return false;
        const entry = this._findEntry(kind, key);
        if (!entry) return false;
        const name = String(key);
        this.layerDraft[bucket][name] = {...(this.layerDraft[bucket][name] ?? {}), label: next};
        entry.label = next;
        this.renaming = null;
        this.requestComponentUpdate("view-rename");
        return this.saveView();
    }

    startRenaming(kind, key) {
        if (!this.configuring) return false;
        this.renaming = {kind, key: String(key)};
        this.requestComponentUpdate("view-rename");
        return true;
    }

    cancelRenaming() {
        this.renaming = null;
        this.requestComponentUpdate("view-rename");
    }

    // Taking an area out of the view. Its fields are not destroyed with it: they
    // join the unplaced, which is where a field goes when it belongs to no area,
    // so nothing a person put in it is lost by removing the box around it.
    //
    // In the layer an area that is gone is an area that is hidden, because that
    // is what the port has a word for -- the collection still has it, this view
    // does not show it, and resetting the layer brings it back.
    removeGroup(groupKey) {
        if (!this.configuring || !this.layerDraft) return false;
        const target = this._locateGroup(groupKey);
        if (!target || !this.canChangeVisibility(target.group)) return false;
        for (const field of [...(target.group.fields ?? [])]) {
            this.moveFieldToUnplaced(String(field.key));
        }
        const name = String(groupKey);
        this.layerDraft.groups[name] = {...(this.layerDraft.groups[name] ?? {}), hidden: true};
        target.group.hidden = true;
        const section = this.sections.find((part) => (part.groups ?? []).includes(target.group));
        if (section) section.groups = (section.groups ?? []).filter((group) => group !== target.group);
        this.requestComponentUpdate("view-remove-group");
        return this.saveView();
    }

    // A section is removed the same way, and every area it held goes with it:
    // the areas are kept, moved to the section that remains, so an arrangement
    // is not thrown away by removing the tab it sat behind.
    removeSection(sectionKey) {
        if (!this.configuring || !this.layerDraft) return false;
        const name = String(sectionKey);
        const section = this.sections.find((part) => String(part.key) === name);
        if (!section || !this.canChangeVisibility(section)) return false;
        if (this.sections.length < 2) return false;
        const into = this.sections.find((part) => part !== section);
        for (const group of [...(section.groups ?? [])]) {
            this.moveGroup(String(group.key), String(into.key), Number.MAX_SAFE_INTEGER);
        }
        this.layerDraft.sections[name] = {...(this.layerDraft.sections[name] ?? {}), hidden: true};
        section.hidden = true;
        this.sections = this.sections.filter((part) => part !== section);
        if (this.selectedSection === name) this.selectedSection = String(into.key);
        this.requestComponentUpdate("view-remove-section");
        return this.saveView();
    }

    // The order of the sections, as a drag leaves them. A section is a tab in
    // this arrangement, and a tab nobody can move is an order the host chose
    // once and nobody since.
    moveSection(sectionKey, index) {
        if (!this.configuring || !this.layerDraft) return false;
        const name = String(sectionKey);
        const at = this.sections.findIndex((part) => String(part.key) === name);
        if (at < 0) return false;
        const next = [...this.sections];
        const [moved] = next.splice(at, 1);
        const to = Math.max(0, Math.min(Number.isInteger(index) ? index : next.length, next.length));
        next.splice(to, 0, moved);
        if (next.every((part, position) => part === this.sections[position])) return false;
        this.sections = next;
        this._writeOrder(this.layerDraft.sections, this.sections, {});
        this.requestComponentUpdate("view-move-section");
        return this.saveView();
    }

    // Making a new area, and a new section to hold areas. This is the one act in
    // arranging that does not rearrange what the host sent: it names something
    // the record does not carry yet, and the host decides whether to keep it --
    // the layer write says so, and the area survives the next read only if the
    // host returns it. Until then it is drawn from the layer, so a person sees
    // what they made straight away.
    addGroup(sectionKey) {
        if (!this.configuring || !this.layerDraft) return false;
        const section = this.sections.find((part) => String(part.key) === String(sectionKey))
            ?? this.sections[0];
        if (!section) return false;
        const key = this._newEntryKey("group");
        const group = {
            key,
            label: this.newGroupTitle,
            columns: 1,
            fields: [],
            hidden: false,
            rare: false,
            editable: true,
        };
        section.groups = [...(section.groups ?? []), group];
        this._writeOrder(this.layerDraft.groups, section.groups, {section: String(section.key)});
        this.layerDraft.groups[key] = {
            ...(this.layerDraft.groups[key] ?? {}),
            label: group.label,
            section: String(section.key),
            columns: 1,
            hidden: false,
        };
        this.renaming = {kind: "group", key};
        this.requestComponentUpdate("view-add-group");
        return this.saveView();
    }

    addSection() {
        if (!this.configuring || !this.layerDraft) return false;
        const key = this._newEntryKey("section");
        const section = {key, label: this.newSectionTitle, groups: [], hidden: false, rare: false};
        this.sections = [...this.sections, section];
        this._writeOrder(this.layerDraft.sections, this.sections, {});
        this.layerDraft.sections[key] = {
            ...(this.layerDraft.sections[key] ?? {}),
            label: section.label,
            hidden: false,
        };
        this.selectedSection = key;
        this.renaming = {kind: "section", key};
        this.requestComponentUpdate("view-add-section");
        return this.saveView();
    }

    // A key nobody else holds, said in the open so a host reading the layer can
    // tell a key this component made from one of its own.
    _newEntryKey(kind) {
        const stamp = Date.now().toString(36);
        const noise = Math.floor(Math.random() * 46655).toString(36).padStart(3, "0");
        return `view-${kind}-${stamp}${noise}`;
    }

    toggleEntryHidden(kind, key) {
        if (!this.configuring || !this.layerDraft) return false;
        const buckets = {section: "sections", group: "groups", field: "fields"};
        const bucket = buckets[kind];
        if (!bucket) return false;
        const entry = this._findEntry(kind, key);
        if (!entry || !this.canChangeVisibility(entry)) return false;
        const next = !entry.hidden;
        const name = String(key);
        this.layerDraft[bucket][name] = {...(this.layerDraft[bucket][name] ?? {}), hidden: next};
        entry.hidden = next;
        this.requestComponentUpdate("view-hidden");
        return this.saveView();
    }

    _findEntry(kind, key) {
        const name = String(key);
        for (const section of this.sections) {
            if (kind === "section" && String(section.key) === name) return section;
            for (const group of section.groups ?? []) {
                if (kind === "group" && String(group.key) === name) return group;
                for (const field of group.fields ?? []) {
                    if (kind === "field" && String(field.key) === name) return field;
                }
            }
        }
        return null;
    }

    // Applied immediately, the way column settings are, and against the layer
    // revision. A refusal or a conflict is not something to paper over: the
    // arrangement on screen is the component optimistic copy, so when the host
    // does not accept it the record is read again and the host resolution wins.
    async saveView() {
        if (!this.canConfigureView || !this.layerDraft) return null;
        // Serialized, one write at a time. Two drags in quick succession would
        // otherwise both be sent against the revision the layer had before either
        // of them, so the second would be answered with a conflict the person
        // caused by being quick -- correct by the contract and useless to them.
        // Waiting means the second write carries the revision the first earned.
        const queued = this._viewWriting ?? Promise.resolve();
        let release;
        this._viewWriting = new Promise((done) => {
            release = done;
        });
        try {
            await queued;
            return await this._saveViewNow();
        } finally {
            release();
        }
    }

    async _saveViewNow() {
        if (!this.canConfigureView || !this.layerDraft) return null;
        const kind = this.viewTarget;
        const epoch = ++this.viewEpoch;
        const answer = await this._raise("view.save", {
            record_id: null,
            collection: this.collection || null,
            target: {kind, revision: this._layerRevision(kind)},
            view: copy(this.layerDraft),
        }, {stale: () => epoch !== this.viewEpoch});
        if (!answer) return null;
        if (answer.answer === "applied") {
            this.entryErrors = new Map();
            this._storeLayer(kind, answer.revision ?? null, answer.view ?? this.layerDraft);
            // A host that normalised the layer is telling the component its copy
            // is not what was stored, so the arrangement is read again rather
            // than left as the component imagined it.
            // The port says a view write announces sf-property-view-state, so it
            // has to announce it when the write succeeds and not only when it
            // fails -- otherwise the declared event is a half-truth and a host
            // listening for it would hear only bad news.
            if (answer.view) await this.load("view-normalised");
            else {
                this._setState("ready");
                this.requestComponentUpdate("view-saved");
            }
            return answer;
        }
        if (answer.answer === "conflict") {
            this._storeLayer(kind, answer.revision ?? null, answer.view ?? null);
            this.message = answer.message || this.viewConflictText;
            await this.load("view-conflict");
            return answer;
        }
        if (answer.answer === "refused") {
            this.entryErrors = new Map(Object.entries(answer.entry_errors ?? {}).map(([key, value]) => [key, String(value)]));
            await this.load("view-refused");
            return answer;
        }
        this._setState("error", answer.message || pageText(PROPERTY_VIEW_TEXT, "viewSaveFailedText", this));
        return answer;
    }

    _storeLayer(kind, revision, view) {
        if (!this.view) return;
        this.view.layers = {...(this.view.layers ?? {})};
        this.view.layers[kind] = {revision, view: view ? copy(view) : null};
        this.layerDraft = this._layerCopy(kind);
    }

    // A reset writes nothing against the revision -- it never sends the component
    // idea of the defaults, because the host owns those and writing them would
    // overwrite them with a guess.
    async resetView() {
        if (!this.canConfigureView) return null;
        this.resetAsked = false;
        // Behind the same queue as a save: a reset racing a save in flight would
        // clear a layer and then store the save's revision over the cleared one.
        await (this._viewWriting ?? Promise.resolve());
        const kind = this.viewTarget;
        const epoch = ++this.viewEpoch;
        const answer = await this._raise("view.reset", {
            record_id: null,
            collection: this.collection || null,
            target: {kind, revision: this._layerRevision(kind)},
        }, {stale: () => epoch !== this.viewEpoch});
        if (!answer) return null;
        if (answer.answer === "applied" || answer.answer === "conflict") {
            if (answer.answer === "conflict") this.message = answer.message || this.viewConflictText;
            this._storeLayer(kind, answer.revision ?? null, null);
            this.entryErrors = new Map();
            await this.load("view-reset");
            return answer;
        }
        this._setState("error", answer.message || pageText(PROPERTY_VIEW_TEXT, "viewResetFailedText", this));
        return answer;
    }
}

answerActions(SfPropertyView, manifest);
settingSetters(SfPropertyView, manifest);
SfPropertyView.define("sf-view-properties");

export {SfPropertyView, SUPPORTED_PORT_VERSIONS};

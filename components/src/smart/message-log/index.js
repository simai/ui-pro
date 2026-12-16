// sf-message-log 2.0.0: a dated alias of SIMAI Framework's sf-list-feed
// (duplication audit 2026-11-03 A-6; sets split plan 2026-11-05, section 3,
// S2). The feed's behaviour -- the reading position, runs, streams, redraw in
// place, announcing, the keyboard -- moved to the Framework as sf-list-feed
// (taken over from this component's 1.2.5 whole), and this element is now its
// heir under the former tag, until 2027-01-01:
//
//   - the element is a subclass of the class that defines sf-list-feed, so it
//     draws the feed's markup (.sf-list-feed, .sf-list-feed__item, ...) and its
//     stylesheet, with the feed's public variables (--sf-list-feed-*);
//     the five former public variables (--sf-message-log-*) still feed them
//     (js/templates/default.css);
//   - the former names keep working: messages, setMessages and
//     prependMessages, renderMessage and announceMessage, setHasMore and
//     isNearBottom, the server's island {"messages": [...]}, the entry fields
//     pending and author_name (1.0 spellings, until 2026-12-01), remove(id);
//     every event the feed sends (sf-list-feed-load-more, -begun, -chunk,
//     -completed, -failed, -cancelled) also goes out under its former name
//     sf-message-log-* with the same detail and one shared cancel
//     (aliases.json, installed by the Smart base);
//   - its words stay the conversation's (lang/), under the feed's keys;
//   - the first <sf-message-log> a page connects is noted in SF.deprecations
//     and named once on the console, as every dated tag alias is.
//
// The Framework's sf-list-feed is the one source: this bundle carries none of
// its code. The rule relates cl-list-feed, so the Loader fetches the feed with
// this element; the subclass is defined once the feed is.
import {noteTagAlias, registerTagAliasRows} from "../../core/js/tag-aliases.js";
import {noteDeprecated} from "../../core/js/deprecations";
import {language, pageLocale, pageWord} from "../../core/js/page-language.js";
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
import "./js/templates/default.css";

const TAG = "sf-message-log";
const TO = "sf-list-feed";
const SINCE = "2026-11-05";
const REMOVE_AFTER = "2027-01-01";
const ROW = Object.freeze({from: TAG, to: TO, since: SINCE, remove_after: REMOVE_AFTER});
// The 1.0 spellings this component still took (aliases of 2026-10-27).
const LEGACY_SINCE = "2026-10-27";
const LEGACY_REMOVE_AFTER = "2026-12-01";

const legacy = (kind, from, to) => noteDeprecated({
    component: TAG,
    tag: TAG,
    kind,
    from,
    to,
    since: LEGACY_SINCE,
    remove_after: LEGACY_REMOVE_AFTER,
});

const former = (kind, from, to) => noteDeprecated({
    component: TAG,
    tag: TAG,
    kind,
    from,
    to,
    since: SINCE,
    remove_after: REMOVE_AFTER,
});

// An entry in the feed's spelling: `growing` for 1.0's `pending`,
// `author-name` for 1.0's `author_name`. Anything else is the host's and
// passes through.
function entryOf(message) {
    if (!message || typeof message !== "object") return message;
    let entry = message;
    if (typeof message.growing !== "boolean" && message.pending === true) {
        legacy("entry-field", "pending", "growing");
        entry = {...entry, growing: true};
    }
    if (message["author-name"] === undefined && message.author_name !== undefined) {
        legacy("entry-field", "author_name", "author-name");
        entry = {...entry, "author-name": message.author_name};
    }
    return entry;
}

const entriesOf = (list) => (Array.isArray(list) ? list.map(entryOf) : list);

// The object form of an action (standard §4.4): one plain object that names
// declared parameters only, at least one, is the parameters in order --
// setMessages({messages}) is setMessages(messages), upsert({message}) is
// upsert(message). Anything else (a list, an entry, the fields in order) goes
// through as it came. The feed's runtime does this for the feed's own methods;
// these three are this element's.
const objectForm = (args, names) => {
    const [first] = args;
    if (args.length !== 1 || !first || typeof first !== "object" || Array.isArray(first)
        || Object.getPrototypeOf(first) !== Object.prototype) return args;
    const given = Object.keys(first);
    if (!given.length || !given.every((key) => names.includes(key))) return args;
    return names.map((name) => first[name]);
};

// The conversation's own words («Переписка», «Сообщения»), not the feed's
// («Лента», «Записи»). The keys are the feed's, and the two tags share one
// word entry (canonicalTag), so a word a page registered for either tag
// speaks for both. Since SIMAI Framework ui-1ed6b6c9a040 (C282) Russian is a
// language file that core fetches, and it registers the feed's words under
// that shared entry: on a Russian page they overrode these («Лента» for
// «Переписка»). So the element registers its own words when it is defined,
// under an entry of its own (OWN, not a tag, so the feed is untouched), and
// in a language it ships it reads that entry first; a page changes one of
// them with SF.language.register("sf-message-log:own", code, words). In any
// other language the shared entry and its packs speak, as before.
//
// Since 2.1.1 it ships every language of the localization registry (C278:
// en, ru, zh-Hans, es, pt-BR, de, fr, it, ja, ko, ar), so the conversation's
// loading and failure words (2.1.0) and its older ones are its own in each:
// before, a German page said the feed's «Einträge werden geladen» under a
// conversation (ui-control desk note N3 of the Pro acceptance over GB34). The
// keys are the registry's codes as the page language reads them (lowercase):
// zh-hans, pt-br.
const WORDS = {en: {...en.runtime}, ru: {...ru.runtime}};
Object.assign(WORDS, {
    "zh-hans": {...zhhans.runtime}, es: {...es.runtime}, "pt-br": {...ptbr.runtime}, de: {...de.runtime},
    fr: {...fr.runtime}, it: {...it.runtime}, ja: {...ja.runtime}, ko: {...ko.runtime}, ar: {...ar.runtime},
});
const OWN = "sf-message-log:own";
// The shipped language a page locale reads: the locale itself (pt-br), else
// its language (de-CH -> de), else the registry language of that language
// (zh-CN, zh -> zh-hans; pt-PT, pt -> pt-br), as the Framework's chain does.
const shippedOf = (node) => {
    const locale = String(pageLocale(node) || "").toLowerCase().replace("_", "-");
    const base = locale.split("-")[0];
    if (WORDS[locale]) return locale;
    if (WORDS[base]) return base;
    return Object.keys(WORDS).find((code) => code.split("-")[0] === base) ?? null;
};
const shipsLanguage = (node, key) => {
    const code = shippedOf(node);
    return Boolean(code && Object.prototype.hasOwnProperty.call(WORDS[code], key));
};

function defineMessageLog(Feed) {
    const registry = globalThis.customElements;
    if (!Feed || !registry || registry.get(TAG)) return;

    class SfMessageLog extends Feed {
        static get aliases() {
            return aliases;
        }

        constructor() {
            super();
            // A value set as a property before the element was defined is an
            // own property that would hide the accessor; it is taken through it.
            for (const name of ["messages", "renderMessage", "announceMessage"]) {
                if (!Object.prototype.hasOwnProperty.call(this, name)) continue;
                const early = this[name];
                delete this[name];
                this[name] = early;
            }
        }

        sfWord(key, {count, vars} = {}) {
            if (shipsLanguage(this, key)) return pageWord(WORDS, key, this, {component: OWN, source: "en", count, vars});
            return pageWord(WORDS, key, this, {component: TAG, source: "en", count, vars});
        }

        // A server printed 1.x's island, {"messages": [...]}: the feed reads
        // {"items": [...]}. The island is read once, before the first render.
        sfReadIsland() {
            const island = Array.from(this.children ?? []).find((child) => child.localName === "script"
                && child.hasAttribute("data-sf-settings") && /^application\/json$/iu.test(child.type));
            if (island) {
                try {
                    const data = JSON.parse(island.textContent || "{}");
                    if (data && typeof data === "object" && !Array.isArray(data) && "messages" in data) {
                        former("setting", "messages", "items");
                        const {messages, ...rest} = data;
                        island.textContent = JSON.stringify("items" in rest ? rest : {...rest, items: entriesOf(messages)});
                    }
                } catch {
                    // Not JSON: the feed says so.
                }
            }
            return super.sfReadIsland?.();
        }

        connectedCallback() {
            noteTagAlias(ROW);
            super.connectedCallback?.();
        }

        get messages() {
            return this.items;
        }

        set messages(value) {
            former("setting", "messages", "items");
            this.items = entriesOf(value);
        }

        get renderMessage() {
            return this.renderItem;
        }

        set renderMessage(value) {
            former("property", "renderMessage", "renderItem");
            this.renderItem = value;
        }

        get announceMessage() {
            return this.announceItem;
        }

        set announceMessage(value) {
            former("property", "announceMessage", "announceItem");
            this.announceItem = value;
        }

        setMessages(...args) {
            const [messages = [], options = {}] = objectForm(args, ["messages", "options"]);
            former("action", "setMessages", "setItems");
            return this.setItems(entriesOf(messages), options);
        }

        prependMessages(...args) {
            const [messages = [], options = {}] = objectForm(args, ["messages", "options"]);
            former("action", "prependMessages", "prependItems");
            return this.prependItems(entriesOf(messages), options);
        }

        // 1.x's own methods the feed does not keep: the has-more setting, and
        // isAtLatest under its internal name.
        setHasMore(value) {
            former("action", "setHasMore", "has-more");
            this.hasMore = Boolean(value);
            return {outcome: "applied"};
        }

        isNearBottom() {
            former("action", "isNearBottom", "isAtLatest");
            return this.isAtLatest();
        }

        upsert(...args) {
            const [message, ...rest] = objectForm(args, ["message", "view", "options"]);
            return super.upsert(entryOf(message), ...rest);
        }

        // remove(id) was 1.0's detach. Without an argument it is the browser's
        // own Element.remove(): the element leaves the page.
        remove(...args) {
            if (!args.length) return super.remove();
            legacy("action", "remove", "detach");
            return this.detach({id: args[0]});
        }
    }

    Object.defineProperty(SfMessageLog, "sfTagAliasOf", {value: TO});
    // Its own words, registered once, beneath a page's that came first.
    for (const [code, words] of Object.entries(WORDS)) {
        const known = language.known(OWN).includes(code);
        if (!known) language.register(OWN, code, words);
    }
    registry.define(TAG, SfMessageLog);
    // The name line only after this class holds the name. Registered before
    // sf-list-feed was defined, the Smart base defined sf-message-log as the
    // feed's plain former name when the feed came, and this class never did:
    // the element said the feed's words (bundle order message-log, then feed).
    registerTagAliasRows([ROW]);
}

const registry = globalThis.customElements;
if (registry) {
    const defined = registry.get(TO);
    if (defined) defineMessageLog(defined);
    else {
        registry.whenDefined(TO).then(defineMessageLog);
        // The rule relates cl-list-feed; a page whose Loader has not fetched
        // it yet (the element came before its rule) asks for it here.
        globalThis.SF?.Loader?.ensure?.([TO], {timeout: Infinity});
    }
}

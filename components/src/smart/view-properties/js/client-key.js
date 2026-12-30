// The client key of a save (simai.property-view-port 1.24.0; Larena T-039;
// backend data standard D15): one press of «Сохранить» or «Создать» is named by
// 32 lowercase hex digits from the browser's random source and sent as
// `client_key` in the payload of record.create, record.save and group.save. The
// host may use it to answer a repeated request with what the first one did (an
// idempotency key, sf.data SPEC 8.3), so a press again after a lost answer
// neither creates a second record nor is refused by the revision the first save
// already moved.
//
// The rule is about what the person sent, not about time:
//
//   - the same values sent again to the same place while the outcome is not
//     known (the host threw, answered unavailable, or the answer never came)
//     reuse the client key;
//   - an answer that says what happened (applied, conflict, refused) ends the
//     client key: the next press is a new one, even with the same values;
//   - any change of what is sent (a value, the place, the reason) is a new
//     client key.
//
// The revision and a confirmation digest are not part of what identifies the
// client key: a press again after a lost answer may come back through the
// host's confirmation, and the owner of the data still checks the revision.
//
// A press while the same save is still on its way sends nothing (the busy
// guard): a double click or Enter twice is one request. A save of a record there
// already is held no longer than SAVE_PENDING_HOLD: a press then goes again, with
// the same client key and against the same revision. A create has no revision to
// stop the second one, and in a slow host it made a second record: it is held
// until the promise raise() gave is settled, or the person lets go of it
// (release): Cancel, closing, another record.
//
// Plain functions and one small class, no rendering, so the unit test runs them
// without a DOM.

export const CLIENT_KEY_PATTERN = /^[0-9a-f]{32}$/u;

// The intents that carry a client key.
export const CLIENT_KEY_INTENTS = Object.freeze(["record.create", "record.save", "group.save"]);

// How long a save on its way holds a press of the same save back, in ms; a create has no clock.
export const SAVE_PENDING_HOLD = 10000;

// The answers that say what happened. `unavailable`, a thrown host and an
// answer that never came leave the outcome unknown.
const SETTLED = new Set(["applied", "conflict", "refused"]);

export function newClientKey(random = globalThis.crypto) {
    if (!random || typeof random.getRandomValues !== "function") {
        throw new TypeError("A save's client key needs crypto.getRandomValues");
    }
    const bytes = random.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Keys in a stable order, so {a, b} and {b, a} are the same values.
const stable = (value) => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
    }
    return value;
};

// What identifies a save: the intent and its payload without the revision, the
// confirmation and the client key itself.
export function clientKeyFingerprint(intent, payload = {}) {
    const {revision: _revision, confirm: _confirm, client_key: _clientKey, ...rest} = payload ?? {};
    return JSON.stringify([String(intent), stable(rest)]);
}

export class SaveKeys {
    constructor({random = globalThis.crypto, now = () => Date.now()} = {}) {
        this.random = random;
        this.now = now;
        this.current = null;
        this.sending = null;
    }

    // The client key for this save: the open one when the same save is sent
    // again, else a new one.
    take(intent, payload) {
        const fingerprint = clientKeyFingerprint(intent, payload);
        if (this.current?.fingerprint === fingerprint) return this.current.id;
        this.current = {fingerprint, id: newClientKey(this.random)};
        return this.current.id;
    }

    // The host's answer to the client key `id`. Null (a late answer dropped)
    // and an answer that does not say what happened keep it open.
    settle(id, answer) {
        if (!this.current || this.current.id !== id) return;
        if (answer && SETTLED.has(answer.answer)) this.current = null;
    }

    forget() {
        this.current = null;
    }

    get open() {
        return this.current ? this.current.id : null;
    }

    // The busy guard, for every host edition (a 1.23.0 host gets no key, and
    // a double click wrote twice there too). `begin` marks a save as on its
    // way and returns the function that ends it; `pending` says whether this
    // same save is on its way: a create for as long as it is, any other while
    // it is younger than SAVE_PENDING_HOLD. `release` lets go of it.
    begin(intent, payload) {
        const mark = {intent, fingerprint: clientKeyFingerprint(intent, payload), since: this.now()};
        this.sending = mark;
        return () => {
            if (this.sending === mark) this.sending = null;
        };
    }

    pending(intent, payload) {
        if (!this.sending) return false;
        if (!this.creating && this.now() - this.sending.since >= SAVE_PENDING_HOLD) return false;
        return this.sending.fingerprint === clientKeyFingerprint(intent, payload);
    }

    get creating() {
        return this.sending?.intent === "record.create";
    }

    release() {
        this.sending = null;
    }
}

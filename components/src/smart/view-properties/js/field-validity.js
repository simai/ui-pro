import {validityWords} from "../../helpers/form-field.js";

// Ported from the View set (view-common/field-validity.js, ui-view e6b229600); the wait for
// a control that has not drawn itself yet is added here (sf-view-properties 1.42.25).
//
// What a drawn field says is wrong with what a person entered into it: a number
// outside its bounds, a date the field does not take. Asked before a save, for
// such a field reports nothing by itself (an entry the renderer set knows is
// not a value comes through setFieldError instead).
//
// Read from the control's own ValidityState, so a control that has none, or is
// not loaded yet, never holds a save. Not taken as a refusal:
// - an empty required field (value-missing): the caller has its own rule;
// - a custom error, which is the page's or an upload's, not the entry's;
// - a stored value that breaks the rules and was not touched (`changed` false):
//   it is not sent. A refused text is no change either, but the control has no
//   form value for it, and that tells the two apart.

/** The Framework controls under `root` (itself included), the outer ones only. */
function controls(root) {
    const found = [];
    for (const node of [root, ...(root?.querySelectorAll?.("*") ?? [])]) {
        if (!node?.localName?.startsWith("sf-") || !node.validity) continue;
        if (!found.some((outer) => outer.contains(node))) found.push(node);
    }
    return found;
}

/** {control, message} of the first control that refuses its entry, or null. */
export function fieldRefusal(root, {changed = true} = {}) {
    for (const control of controls(root)) {
        const {validity} = control;
        if (validity.valid !== false || control.willValidate === false || validity.valueMissing || validity.customError) continue;
        if (!changed && String(control.sfFormValue?.() ?? "") !== "") continue;
        // The words of the control where it judged the entry itself, else its
        // words for what its native box found, never the browser's.
        const native = control.sfValidityAnchor?.()?.validity?.valid === false;
        const own = String(control.validationMessage ?? "").trim();
        const message = (native ? validityWords(control) || own : own || validityWords(control)).trim();
        if (message) return {control, message};
    }
    return null;
}

/**
 * The asking of a surface of fields (the record card, a block in a flow): what
 * the drawn fields refuse is held in the surface's own map of entries that are
 * not values, beside what the renderer set reports, so one rule stops them all.
 *   errors      that map, by key;  reported  the keys the renderer set reported
 *   rootOf(key)      where the field is drawn, null while it is not: it keeps
 *                    what it said while it was
 *   fieldOf(key)     the field as it stands now; isOff(field)  not to be asked
 *   isChanged(key)   whether the person changed its value;  update()  redraw
 *   gone(key, words) a text the field refused went with its control: what it said
 */
export class FieldAsking {
    constructor(surface) {
        this.surface = surface;
        this.held = new Map();
        this.heard = new WeakSet();
        // The controls that refused a text: it is in no value, and goes with the control.
        this.texts = new WeakSet();
    }

    has(key) { return this.held.has(key); }

    keys() { return this.held.keys(); }

    clear() { this.held.clear(); }

    delete(key) { return this.held.delete(key); }

    askAll(fields) {
        const keys = new Set(fields.map((field) => String(field.key ?? "")));
        for (const key of [...this.held.keys()]) if (!keys.has(key)) this.drop(key);
        for (const field of fields) this.ask(field);
    }

    // Whether the field drawn at `root` refuses its text now; nothing is held for it.
    refuses(field, root) {
        const key = String(field?.key ?? "");
        return !(field.readonly === true || this.surface.isOff(field)) && fieldRefusal(root, {changed: this.surface.isChanged(key)}) !== null;
    }

    // `changed`: the value was changed just now, "typed" in the control or "given" by the page.
    ask(field, {changed = null} = {}) {
        const {reported, rootOf, fieldOf, isOff, isChanged} = this.surface;
        const key = String(field?.key ?? "");
        if (!key || reported.has(key)) return;
        const root = rootOf(key);
        if (!root) return;
        const before = this.held.get(key);
        if (before) {
            // A control judges its value as it draws itself. Until then it refuses nothing,
            // and that is no answer: what was refused before stands, and it is asked again.
            // One that never gets there, or has no component, keeps it. Typed into all the
            // same, it judges what is typed at once.
            const fresh = [...(root.querySelectorAll?.("*") ?? []), root].find((node) => node.localName === before.localName && (node.isRendered === false || !node.validity));
            const again = () => { if (this.held.get(key) === before) this.ask(fieldOf(key)); };
            if (fresh) fresh.whenRendered?.(again);
            // Given by the page, the value reaches the control as it draws itself again.
            else if (changed === "given") before.whenRendered?.(again, {next: true});
            if (fresh && !(changed === "typed" && fresh.validity)) return;
        }
        const refusal = field.readonly === true || isOff(field) ? null : fieldRefusal(root, {changed: isChanged(key)});
        if (!refusal && !changed && before?.isConnected === false) this.drop(key);
        else this.hold(key, refusal);
    }

    // The mistake goes with the control it was made in. Of a value it is over; of a text
    // the field refused its words are left, or what was typed is lost in silence.
    drop(key) {
        const words = this.texts.has(this.held.get(key)) ? this.surface.errors.get(key) : null;
        this.hold(key, null);
        if (words) this.surface.gone?.(key, words);
    }

    hold(key, refusal) {
        const {errors, fieldOf, update} = this.surface;
        const before = errors.get(key);
        if (refusal) {
            const {control, message} = refusal;
            errors.set(key, message);
            this.held.set(key, control);
            if (String(control.sfFormValue?.() ?? "") === "") this.texts.add(control);
            else this.texts.delete(control);
            if (!this.heard.has(control)) {
                this.heard.add(control);
                // Corrected to the value it held, a field sends no change.
                const again = () => setTimeout(() => {
                    if (this.held.get(key) === control && control.isConnected) this.ask(fieldOf(key));
                });
                for (const type of ["input", "change", "focusout"]) control.addEventListener(type, again, true);
            }
        } else if (this.held.delete(key)) errors.delete(key);
        if (errors.get(key) !== before) update();
    }
}

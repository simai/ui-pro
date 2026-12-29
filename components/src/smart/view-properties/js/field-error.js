import {html, nothing} from 'lit';
import {Directive, directive, PartType} from 'lit/directive.js';
import {OWN_ERROR_CONTROLS} from '../../field-renderers/index.js';

// A field's error is said once (C153 (3), C55, C182 (6)): by the control, in
// the field family's own message line, where the control has one, and by the
// card's line under the field only where it has none. The card drew its line
// under every wrong field, so a cleared required field said «Заполните поле»
// twice: its control's 12 px line and the card's 14 px one (Larena).
//
// The rule is sf-form's (its speaksError and syncControls): the form is a
// bundle of its own, and importing it for a list of tags would bring the form
// into the card's, so the list stands here; tests/property-view-one-error
// holds it equal to the pinned sf-form's. Ported from the View set's
// sf-view-properties 1.40.2; the card's own line keeps the look it had here.
export const SPEAKING_TAGS = Object.freeze([
    'sf-input', 'sf-input-choice', 'sf-input-code', 'sf-input-color', 'sf-input-country', 'sf-input-date',
    'sf-input-image', 'sf-input-lookup', 'sf-input-quantity', 'sf-input-rich', 'sf-input-textarea', 'sf-dropdown',
]);

const SPEAKING = [...new Set([...SPEAKING_TAGS, ...OWN_ERROR_CONTROLS])].join(', ');
// The fields made of several controls (js/set-fields.js): a sentence about the
// field as a whole belongs to none of them.
const COMPOSITE = '.sf-view-fields-compound, .sf-view-items';
// The mark sf-form leaves on a control whose error the host gave: the field
// renderers read it and leave such an error for the host to take away.
const HOST_MARK = 'data-sf-form-invalid';

const asksForValue = (control) => control.hasAttribute('required') && control.getAttribute('required') !== 'false';

/**
 * The control under `root` that says the field's error itself, or null when the
 * card has to: a checklist, a list of rows, a file's list, a field shown as text.
 * `missing`: the error is «fill it in», which is about the control that asks
 * for a value (the address of a link, the ИНН of the requisites).
 */
export function speakingControl(root, {missing = false} = {}) {
    const controls = [...(root?.querySelectorAll?.(SPEAKING) ?? [])]
        .filter((node) => !(node.localName === 'sf-checkbox' && node.closest('.sf-field-checklist')));
    const asked = missing ? controls.find(asksForValue) : null;
    if (asked) return asked;
    return root?.querySelector?.(COMPOSITE) ? null : controls[0] ?? null;
}

// What a screen reader reads the card's line with, as sf-form links its own: a
// group of choices as a whole, else the first control.
function described(root) {
    return root?.querySelector?.('[role="radiogroup"], [role="group"]')
        ?? root?.querySelector?.('input:not([type="hidden"]), textarea, select, button, [tabindex]:not([tabindex="-1"])')
        ?? null;
}

function describe(target, id, on) {
    if (!target) return;
    const before = String(target.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(Boolean);
    const next = before.filter((one) => one !== id);
    if (on) next.push(id);
    if (next.join(' ') === before.join(' ')) return;
    if (next.length) target.setAttribute('aria-describedby', next.join(' '));
    else target.removeAttribute('aria-describedby');
}

let count = 0;

// Stands after the field's value in its template: lit commits the parts of a
// template in their order, so the control is already in the document when this
// part is drawn, and the one place decides both whose line it is and what the
// control carries.
class FieldErrorDirective extends Directive {
    constructor(part) {
        super(part);
        if (part.type !== PartType.CHILD) throw new Error('fieldError stands in the content of a field');
        this.id = `sf-property-view-error-${count += 1}`;
        this.control = null;
        this.message = '';
        this.target = null;
        this.anew = null;
    }

    render() {
        return nothing;
    }

    // `own`: the control reported the mistake itself (setFieldError) and says it, but
    // only the one it was made in. Drawn anew with it (another section and back), the
    // field says it from here, unless its control does already or its cells do.
    update(part, [message, {missing = false, own = false} = {}]) {
        const parent = part.parentNode;
        const root = parent?.querySelector?.(':scope > .sf-property-view-field-value') ?? parent;
        if (!message || !own) this.anew = false;
        else this.anew ??= !root?.querySelector?.(COMPOSITE) && !speakingControl(root)?.hasAttribute('invalid');
        const words = message && (!own || this.anew) ? String(message) : '';
        const control = words ? speakingControl(root, {missing}) : null;
        if (this.control && this.control !== control) this.release();
        if (control) {
            if (control.getAttribute('error-message') !== words) control.setAttribute('error-message', words);
            if (!control.hasAttribute('invalid')) control.setAttribute('invalid', '');
            // Its own mistake the control takes off itself, the moment it is right.
            if (!own) control.setAttribute(HOST_MARK, '');
            this.control = control;
            this.message = words;
        }
        const line = Boolean(words) && !control;
        const target = line ? described(root) : null;
        if (this.target && this.target !== target) describe(this.target, this.id, false);
        describe(target, this.id, true);
        this.target = target;
        return line
            ? html`<div class="sf-property-view-field-error color-error" id=${this.id} role="alert">${words}</div>`
            : nothing;
    }

    // An error the control put in the place of the card's (an entry that is not
    // a value) is its own: only the card's goes.
    release() {
        const {control, message} = this;
        this.control = null;
        this.message = '';
        control.removeAttribute(HOST_MARK);
        if (control.getAttribute('error-message') !== message) return;
        control.removeAttribute('invalid');
        control.removeAttribute('error-message');
    }
}

export const fieldError = directive(FieldErrorDirective);

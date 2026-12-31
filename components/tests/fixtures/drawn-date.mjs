// sf-input-date as a card draws it: the date, and in it an sf-input that draws itself after
// it. A text not taken is in that box alone, and the field judges it on the box's `change`,
// which it stops there. That the real field does so is held in ui-source,
// tests/input-date-typed-back.contract.test.mjs.
export const DATES = {
  date: {held: '2026-10-14', shown: '14.10.2026', refused: {'31.12': ['badInput', 'As DD.MM.YYYY'], '31.02.2027': ['badInput', 'No such date'], '01.01.2030': ['rangeOverflow', 'Not after 31.12.2027'], '23.12.2020': ['rangeUnderflow', 'Not before 01.01.2021']}, right: ['15.10.2026', '2026-10-15']},
  datetime: {held: '2026-10-14T10:00', shown: '14.10.2026 10:00', refused: {'05.11.2026': ['badInput', 'As DD.MM.YYYY HH:MM']}, right: ['15.10.2026 11:00', '2026-10-15T11:00']},
  time: {held: '10:00', shown: '10:00', refused: {'10:20': ['stepMismatch', 'In steps of 15']}, right: ['10:15', '10:15']},
};

export function drawnDate(kind, value, {changed = () => {}, rules = DATES[kind]} = {}) {
  const attributes = new Map();
  const hearing = () => ({waiting: [], heard: new Map()});
  const node = (localName, own) => {
    const {waiting, heard} = hearing();
    return Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(own)), {localName, isRendered: false,
      addEventListener: (type, done) => heard.set(type, (heard.get(type) ?? new Set()).add(done)), removeEventListener: (type, done) => heard.get(type)?.delete(done),
      say: (type) => [...heard.get(type) ?? []].forEach((done) => done({type, currentTarget: date, target: date})),
      whenRendered(then = null) { return (this.isRendered ? Promise.resolve() : new Promise((done) => { waiting.push(done); })).then(() => then?.()); },
      drawn() { this.isRendered = true; waiting.splice(0).forEach((done) => done()); }});
  };
  let refused = null;
  let date = null;
  const box = node('sf-input', {value: '', isConnected: true, dispatchEvent(event) {
    if (event.type !== 'change' || !event.bubbles) return;
    const wrong = rules.refused[box.value];
    refused = wrong ? box.value : null;
    if (wrong) return;
    if (box.value === rules.right[0]) { date.value = rules.right[1]; date.say('change'); changed(date.value); } else box.value = rules.shown;
  }});
  date = node('sf-input-date', {value, isConnected: true, willValidate: true, attributes,
    get validity() { const wrong = rules.refused[refused]; return wrong ? {valid: false, [wrong[0]]: true} : {valid: true}; },
    get validationMessage() { return rules.refused[refused]?.[1] ?? ''; }, sfFormValue: () => (refused ? null : String(date.value ?? '')),
    querySelector: (name) => (name === 'sf-input' && date.isRendered ? box : null), querySelectorAll: () => (date.isRendered ? [box] : []), contains: (one) => one === date || one === box,
    hasAttribute: (name) => attributes.has(name), getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (name, next) => attributes.set(name, String(next)), removeAttribute: (name) => attributes.delete(name)});
  date.box = box;
  // The card draws the field; its box follows.
  date.judge = () => {
    box.value = date.value ? rules.shown : '';
    date.drawn();
    setTimeout(() => box.drawn(), 0);
  };
  // The page gives it a value: another one takes the text's place.
  date.give = (next) => {
    if ((next ?? '') === (date.value ?? '')) return;
    Object.assign(date, {value: next});
    refused = null;
    box.value = next ? rules.shown : '';
  };
  // A person types and leaves the field.
  date.type = (text) => {
    box.value = text;
    ['focusout'].forEach((type) => date.say(type));
    box.dispatchEvent({type: 'change', bubbles: true});
  };
  return date;
}

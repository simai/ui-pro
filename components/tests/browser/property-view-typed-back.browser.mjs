#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// What a field did not take is there again when the person comes back to it
// (sf-view-properties 1.42.48), by real typing and presses in Chromium,
// Firefox and WebKit. A date («31.12», «31.02.2027», one past the limit), a date with a time
// («05.11.2026») and a time off the step («10:20») are typed and left, then the person goes
// and comes back twice:
// - section: another section and back; width: the window made narrow and wide again;
//   column: the page turns the tabs into a column and back;
// - mask: the date has the field's mask, and «31.__.____» is left in it;
// - group: the group is edited in its place. A number over its maximum beside the dates is
//   marked again as well;
// - late: the dates draw themselves 1.5 s late;
// - fits: the limit moves while the person is away, and the date is right by then.
// What has to hold: the typed text is in the field, its own words under it, once, the same as
// before the leaving; the required field left empty and never touched is not marked. In every
// frame of the way back no field takes the focus, no calendar is open, and the former date is
// not seen. «Сохранить» sends nothing; put right, all of it is sent, once.
//
// Red on a build of 7a295651 in every scene: «the typed text is not in the field», and in
// «fits» the date is not taken. The two «column» scenes are green there too: the card keeps
// its fields, and they hold that it stays so.
// In WebKit the «mask» scenes are red with sf-input-date 1.19.0: it hears no change of a masked
// date there, a right one neither, so nothing is refused and there is nothing to give back.
// The texts are kept by sf-input-date 1.19.0 and newer.
// TYPED_BACK_ENGINES=chromium and TYPED_BACK_SCENES=mask narrow a run. Loads: Chromium twice,
// the others once.
import {probe} from '../fixtures/probe-stand.mjs';

const FORM = false; // The card draws a group by sf-form.
const HISTORY = false; // It has the history: the View set's card alone.
const LATE = 1500;
const BODY = '<main><sf-view-properties id="c" aria-label="Заказ" collection="orders" sections-as="tabs" record-id="r1"></sf-view-properties></main>';
const RIGHT = {day: ['15.11.2026', '2026-11-15'], at: ['15.11.2026 11:00', '2026-11-15T11:00'], hour: ['10:15', '10:15'], amount: ['50', '50']};

const wide = [];
const day = (name, way, text, more = {}) => ({name, way, texts: {day: text, at: '05.11.2026', hour: '10:20'}, ...more});
for (const text of ['31.12', '31.02.2027', '01.01.2030']) wide.push(day(`section ${text}`, 'section', text));
wide.push(day('width', 'width', '31.12'), day('column', 'column', '31.12'), day('late', 'section', '31.12', {late: true}));
wide.push(day('mask section', 'section', '31.__.____', {mask: true}), day('mask column', 'column', '31.__.____', {mask: true}));
wide.push({name: 'fits', way: 'section', fits: true, texts: {day: '15.01.2027'}});
const group = (name, way, text = '31.12', more = {}) => day(name, way, text, {group: true, ...more});
wide.push(group('group section', 'section'));
const narrow = [day('section 31.12', 'section', '31.12'), day('mask section', 'section', '31.__.____', {mask: true}), group('group section', 'section')];
if (HISTORY) {
  wide.push(day('history', 'history', '31.12'), day('mask history', 'history', '31.__.____', {mask: true}), group('form history', 'history'));
  narrow.push(day('history', 'history', '31.12'), group('form history', 'history'));
}
if (FORM) wide.push(group('form column', 'column'), group('form mask section', 'section', '31.__.____', {mask: true}));
for (const scene of [...wide, ...narrow]) if (scene.group) scene.texts.amount = '500';

const engines = (process.env.TYPED_BACK_ENGINES ?? 'chromium,firefox,webkit').split(',');
const only = process.env.TYPED_BACK_SCENES;
const scenes = [...wide.map((scene) => ({...scene, width: 1440})), ...narrow.map((scene) => ({...scene, width: 390}))]
  .filter(({name}) => !only || name.includes(only))
  .flatMap((scene) => [{...scene, theme: 'light', loads: 2, engines: ['chromium']}, {...scene, theme: 'light', loads: 1, engines: ['firefox', 'webkit']}]);
if (!scenes.length) throw new Error(`no scene is named ${only}`);

await probe({ok: 'PROPERTY_VIEW_TYPED_BACK_OK', body: BODY, scenes, engines, steps: async ({page, scene, phone, want, press}) => {
  const {way, texts, mask = false, late = false, fits = false} = scene;
  const keys = Object.keys(texts);
  const settle = (ms = 500) => page.waitForTimeout(ms);
  await page.waitForFunction(() => window.SF?.Loader?.ensure);
  await page.evaluate(async ({edit, mask, fits}) => {
    await window.SF.Loader.ensure(['sf-view-properties', 'sf-form', 'sf-input', 'sf-input-date', 'sf-input-quantity', 'sf-tabs']);
    await Promise.all(['sf-view-properties', 'sf-form', 'sf-input-date'].map((name) => customElements.whenDefined(name)));
    // No type of field asks for the mask, so the date is told it has one.
    if (mask) Object.defineProperty(customElements.get('sf-input-date').prototype, 'mask', {configurable: true, get() { return !this.getAttribute('mode') || this.getAttribute('mode') === 'date'; }});
    window.sent = [];
    const values = {day: '2026-10-14', at: '2026-10-14T10:00', hour: '10:00', amount: 5, name: 'Заказ', need: ''};
    const field = (key, label, propertyType, more = {}) => ({key, label, propertyType, value: values[key], ...more});
    const record = () => ({record_id: 'r1', revision: '1', title: 'Заказ', actions: ['record.edit'], sections: [
      {key: 'main', label: 'Заказ', groups: [{key: 'what', label: 'Что', columns: 1, fields: [
        field('name', 'Название', 'string'), field('need', 'Адрес', 'string', {required: true}),
        field('amount', 'Количество', 'number', {template: 'stepper', step: 1, max: 100}),
        field('day', 'Срок', 'date', {max: fits ? '2026-12-31' : '2027-12-31'}), field('at', 'Встреча', 'datetime'), field('hour', 'Время', 'time', {step: 15})]}]},
      {key: 'more', label: 'Прочее', groups: [{key: 'other', label: 'Прочее', columns: 1, fields: [{key: 'note', label: 'Заметка', propertyType: 'string', value: 'о заказе'}]}]}]});
    const card = document.getElementById('c');
    if (!edit) card.setAttribute('mode', 'edit');
    card.setHostPort({version: '1.24.0', capabilities: ['record-history'], raise(intent, payload) {
      if (intent === 'record.load') return Promise.resolve({answer: 'applied', record: record()});
      if (!/save/u.test(intent)) return Promise.resolve({answer: 'applied', items: [], entries: []});
      window.sent.push(JSON.parse(JSON.stringify(payload.values ?? {})));
      return Promise.resolve({answer: 'refused', message: 'Проба не сохраняет'});
    }});
  }, {edit: Boolean(scene.group), mask, fits});
  await page.waitForFunction(() => document.getElementById('c').record, null, {timeout: 20000});
  await page.evaluate(() => document.fonts.ready);
  await settle(1000);

  const seen = (selector) => page.locator(selector).filter({visible: true});
  const input = (key) => seen(`#c [data-field="${key}"] input:not([type="hidden"]), #c .sf-form-field[data-key="${key}"] input:not([type="hidden"])`).first();
  const open = async (name) => {
    const list = seen('#c [data-phone-section]').filter({hasText: name});
    await press(await list.count() ? list : page.getByRole('tab', {name, exact: true}).filter({visible: true}));
  };
  // Where the narrow card has a list of the sections, the way to another one is through it.
  const list = async () => { const back = seen('#c [data-action="phone-back"]'); if (await back.count()) { await press(back); await settle(); } };
  const there = async () => { if (!await input('name').count()) { await list(); await open('Заказ'); await settle(); } };
  await there();
  if (scene.group) {
    await press(seen('#c [data-group="what"] [data-action="edit"]'));
    await input('name').waitFor();
    await settle();
    if (FORM) want(await seen('#c sf-form').count() === 1, 'the group is not drawn by sf-form (else the scene says nothing)', null);
  }
  if (mask) want(await page.evaluate(() => [...document.querySelectorAll('#c sf-input-date')].some((one) => one.querySelector('sf-input')?.hasAttribute('mask'))), 'the date has no mask (else the scene says nothing)');

  // What a person reads at each field: its text, its mark, the lines of its mistake.
  const at = () => page.evaluate((keys) => Object.fromEntries(keys.map((key) => {
    const eye = {visibilityProperty: true, opacityProperty: true};
    const field = [...document.querySelectorAll(`#c [data-field="${key}"], #c .sf-form-field[data-key="${key}"]`)].find((node) => node.checkVisibility());
    const box = field?.querySelector('input:not([type="hidden"])');
    const lines = [...(field?.querySelectorAll('[data-field-message="error"], .sf-form-error, .sf-property-view-field-error') ?? [])];
    return [key, {text: box?.value ?? null, marked: box?.getAttribute('aria-invalid') === 'true',
      words: lines.filter((node) => node.checkVisibility(eye) && node.textContent.trim() && !lines.some((other) => other !== node && node.contains(other))).map((node) => node.textContent.trim())}];
  })), [...keys, 'need']);
  const type = async (key, text) => {
    await press(input(key));
    await page.keyboard.press('Escape');
    await input(key).focus();
    await page.keyboard.press('ControlOrMeta+A');
    // The mask puts the rest of the date itself.
    await page.keyboard.type(mask && key === 'day' ? text.replace(/[._]+$/u, '') : text, {delay: 40});
    await input('name').focus();
    await settle(400);
  };
  const sent = () => page.evaluate(() => window.sent);
  const save = async () => {
    // By the point: a press through the locator waits until the button is on.
    const spot = await seen('#c [data-action="save"], #c .sf-form-submit').first().evaluate(async (node) => {
      const button = node.querySelector('button') ?? node;
      button.scrollIntoView({block: 'center', behavior: 'instant'});
      await new Promise((done) => { setTimeout(done, 400); });
      const {x, y, width, height} = button.getBoundingClientRect();
      const point = {x: x + width / 2, y: y + height / 2};
      return {...point, hit: node.contains(document.elementFromPoint(point.x, point.y))};
    });
    want(spot.hit, 'Save is not under the press (else the scene says nothing)', spot);
    if (phone) await page.touchscreen.tap(spot.x, spot.y); else await page.mouse.click(spot.x, spot.y);
    await settle(700);
  };

  const former = Object.fromEntries(Object.entries(await at()).map(([key, {text}]) => [key, text]));
  for (const key of keys) await type(key, texts[key]);
  const typed = await at();
  for (const key of keys) {
    const text = key === 'amount' ? typed[key].text.replace(/\D.*$/u, '') : typed[key].text;
    want(text === texts[key] && typed[key].marked && typed[key].words.length === 1, `${key}: left with a wrong text the field does not say so (else the scene says nothing)`, typed[key]);
  }
  want(!typed.need.marked, 'the empty required field is marked before anything (else the scene says nothing)', typed.need);

  // After every frame is painted: a former date in sight, the focus in a field, a calendar open.
  const watch = () => page.evaluate((former) => {
    const log = window.watched = {on: true, frames: 0, fields: 0, former: [], focus: 0, calendar: 0};
    const {port1, port2} = new MessageChannel();
    port1.onmessage = () => {
      if (!log.on) return;
      log.frames += 1;
      for (const date of document.querySelectorAll('#c sf-input-date')) {
        const key = date.closest('[data-field], .sf-form-field')?.getAttribute('data-field') ?? date.closest('.sf-form-field')?.getAttribute('data-key');
        const box = date.querySelector('input:not([type="hidden"])');
        if (date.open || box?.getAttribute('aria-expanded') === 'true') log.calendar += 1;
        if (!box?.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
        log.fields += 1;
        if (former[key] && box.value === former[key]) log.former.push([log.frames, key]);
      }
      const active = document.activeElement;
      if (active?.closest('#c [data-field], #c .sf-form-field') && active.matches('input, textarea')) log.focus += 1;
      requestAnimationFrame(() => port2.postMessage(0));
    };
    requestAnimationFrame(() => port2.postMessage(0));
  }, Object.fromEntries(keys.filter((key) => key !== 'amount').map((key) => [key, former[key]])));
  const watched = () => page.evaluate(() => { const {on, ...log} = window.watched; window.watched.on = false; return {...log, former: log.former.slice(0, 6), formerFrames: log.former.length}; });
  const sections = (value) => page.evaluate((next) => document.getElementById('c').setAttribute('sections-as', next), value);
  // The way goes over what the person sees last: the focus is on what was pressed, or nowhere.
  const leave = () => page.evaluate(() => document.activeElement?.blur?.());
  const [away, back] = {
    section: [async () => { await list(); await open('Прочее'); }, async () => { await list(); await watch(); await open('Заказ'); }],
    history: [() => page.evaluate(() => { document.getElementById('c').openHistory(); }), async () => { await watch(); await press(seen('#c [data-action="history-back"]')); }],
    width: [async () => { await leave(); await page.setViewportSize({width: 700, height: 900}); }, async () => { await watch(); await page.setViewportSize({width: 1440, height: 900}); }],
    column: [async () => { await leave(); await sections('list'); }, async () => { await watch(); await sections('tabs'); }],
  }[way];

  if (late) await page.evaluate((ms) => {
    const proto = customElements.get('sf-input-date').prototype;
    const ready = proto.whenRenderedStylesReady;
    // Before the gate is opened, as sheets that come late: until then the date is held out of sight.
    proto.whenRenderedStylesReady = async function (...given) { await new Promise((done) => { setTimeout(done, ms); }); await ready.apply(this, given); };
  }, LATE);

  for (const turn of [1, 2]) {
    await page.evaluate(() => { window.before = [...document.querySelectorAll('#c sf-input-date')]; });
    await away();
    await settle(700);
    if (way === 'section' || way === 'history') want(await input('day').count() === 0, 'the field is still in sight (else the scene says nothing)');
    if (way === 'column') {
      const now = await at();
      for (const key of keys) want(fits || now[key].text === typed[key].text, `${key}, turn ${turn}, in the column: the typed text is not in the field`, now[key]);
    }
    if (fits) await page.evaluate(() => { for (const one of document.getElementById('c').sections[0].groups[0].fields) if (one.key === 'day') one.max = '2027-12-31'; });
    await back();
    await settle((late ? LATE : 0) + 900);
    const log = await watched();
    if (way === 'width') await there();
    if (way === 'section' || way === 'history') want(await page.evaluate(() => window.before.every((one) => !one.isConnected)), 'the fields were not drawn anew (else the scene says nothing)');
    want(log.frames > 10 && log.fields > 0, `turn ${turn}: the way back was not watched (else the scene says nothing)`, log);
    want(log.formerFrames === 0, `turn ${turn}: the former date was seen on the way back`, log);
    want(log.focus === 0, `turn ${turn}: a field took the focus`, log);
    want(log.calendar === 0, `turn ${turn}: a calendar was open`, log);
    const now = await at();
    want(!now.need.marked && !now.need.words.length, `turn ${turn}: the empty required field nobody touched is marked`, now.need);
    if (fits) {
      const changed = await page.evaluate(() => [...document.getElementById('c').changed]);
      want(now.day.text === texts.day && !now.day.marked && !now.day.words.length, `turn ${turn}: the date that fits by now is not taken`, now.day);
      want(JSON.stringify(changed) === '[["day","2027-01-15"]]', `turn ${turn}: it is not one change`, changed);
      continue;
    }
    for (const key of keys) {
      want(now[key].text === typed[key].text, `${key}, turn ${turn}: the typed text is not in the field`, now[key]);
      want(now[key].marked && JSON.stringify(now[key].words) === JSON.stringify(typed[key].words), `${key}, turn ${turn}: the field does not say its mistake, or says another`, [typed[key], now[key]]);
    }
  }

  await type('need', 'Казань');
  if (!fits) {
    await save();
    want((await sent()).length === 0, 'something was sent over a wrong text', await sent());
    for (const key of keys) await type(key, RIGHT[key][0]);
    want(Object.values(await at()).every(({marked}) => !marked), 'put right, a field is marked still', await at());
  }
  await save();
  const [one, ...more] = await sent();
  want(one && !more.length && keys.every((key) => String(one[key]).startsWith(fits ? '2027-01-15' : RIGHT[key][1])) && one.need === 'Казань',
    'what is right does not go, once (else the presses before say nothing)', await sent());
}});

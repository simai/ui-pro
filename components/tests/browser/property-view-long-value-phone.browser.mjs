#!/usr/bin/env node
// Usage: node this-file /absolute/path/to/output
// Build output root is required: the free output with the set laid into
// smart/smart (scripts/run-browser-probes.mjs makes it).
//
// NOT RUN YET. A long value in a record's card on a phone (390) is read whole:
// the option's badge, tags, badges of a list, a person, a record and a reference
// list wrap inside their own box, no letter outside a box that cuts, no tooltip
// for the rest of it. The short fields between them stay where the list of
// fields puts them: one left edge, one width, none under another, no sideways
// scroll of the page. The field renderers come with group build 42 (overflow="wrap",
// owner decision 2026-12-26, option B) and are built into sf-view-properties:
// expected red on pro-ad8878d7 and on pro-night8 over group build 41, where the
// value is one line with an ellipsis.
import {probe} from '../fixtures/probe-stand.mjs';

const LONG = 'Согласование закупочной документации с региональным представительством и бухгалтерией';
const OPTIONS = [{value: 'a', label: LONG}, {value: 'b', label: 'Новый'}];
const VALUES = [
  {key: 'choice', label: 'Состояние', propertyType: 'choice', options: OPTIONS, value: 'a'},
  {key: 'choices', label: 'Виды работ', propertyType: 'choices', options: OPTIONS, value: ['a', 'b']},
  {key: 'badges', label: 'Метки', propertyType: 'choices', template: 'badges', options: OPTIONS, value: ['a', 'b']},
  {key: 'user', label: 'Ответственный', propertyType: 'user', value: {label: LONG, avatarText: 'АБ', href: '#u'}},
  {key: 'record', label: 'Договор', propertyType: 'record', value: {label: LONG, href: '#r'}},
  {key: 'lookup', label: 'Отделы', propertyType: 'lookup', multiple: true, options: OPTIONS, value: ['a', 'b']},
];
// A short field before the first, between every two and after the last.
const FIELDS = [...VALUES.flatMap((field, index) => [{key: `n${index}`, label: `Поле ${index}`, propertyType: 'string', value: `Кратко ${index}`}, field]),
  {key: `n${VALUES.length}`, label: 'Последнее', propertyType: 'string', value: 'Кратко'}];
const RECORD = {record_id: 'r1', collection: 'orders', revision: '1', actions: ['record.edit'],
  sections: [{key: 's', label: 'Основное', groups: [{key: 'g', label: 'Группа', columns: 1, fields: FIELDS}]}]};
const BODY = `<main><sf-view-properties id="c" aria-label="Запись" collection="orders" record-id="r1" mode="view"></sf-view-properties></main>
<script>
customElements.whenDefined('sf-view-properties').then(function(){document.getElementById('c').setHostPort({version:'1.18.0',capabilities:[],raise:function(intent){
  return Promise.resolve(intent==='record.load'?{answer:'applied',record:${JSON.stringify(RECORD)}}:{answer:'applied',items:[]})}})});
</script>`;
const WORDS = '.sf-badge-text, .sf-tag-container, .sf-reference-link__label';

await probe({ok: 'PROPERTY_VIEW_LONG_VALUE_PHONE_OK', body: BODY, scenes: [{width: 390, theme: 'light', loads: 3}, {width: 390, theme: 'dark', loads: 1}], steps: async ({page, want}) => {
  await page.locator('[data-field="n6"]').filter({visible: true}).first().waitFor({timeout: 20000});
  await page.locator(`[data-field="lookup"] :is(${WORDS})`).filter({visible: true}).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const seen = await page.evaluate(([words, long]) => {
    const fieldOf = (key) => [...document.querySelectorAll(`[data-field="${key}"]`)].filter((node) => node.getClientRects().length).at(-1);
    const box = (node) => { const {left, top, right, bottom} = node.getBoundingClientRect(); return {left, top, right, bottom}; };
    const value = (key) => {
      const field = fieldOf(key);
      const label = [...field.querySelectorAll(words)].find((node) => node.textContent.trim() === long);
      if (!label) return {key, text: field.textContent.trim().slice(0, 200)};
      const text = document.createRange();
      text.selectNodeContents(label);
      const rects = [...text.getClientRects()].filter((rect) => rect.width > 0);
      const outside = [];
      for (let node = label; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        const cuts = style.overflowX !== 'visible' || style.overflowY !== 'visible';
        if (style.display !== 'contents' && (cuts || node === field)) {
          const own = box(node);
          if (rects.some((rect) => rect.left < own.left - 1 || rect.right > own.right + 1 || rect.top < own.top - 2 || rect.bottom > own.bottom + 2)) outside.push(String(node.className || node.tagName));
        }
        if (node === field) break;
      }
      const host = label.closest('sf-badge, sf-tag, sf-reference-link');
      return {key, lines: new Set(rects.map((rect) => Math.round(rect.top))).size, outside, tooltip: Boolean(host?.querySelector('.sf-tag-tooltip, .sf-reference-link__name-tooltip'))};
    };
    const keys = [...new Set([...document.querySelectorAll('[data-field]')].filter((node) => node.getClientRects().length).map((node) => node.dataset.field))];
    return {values: ['choice', 'choices', 'badges', 'user', 'record', 'lookup'].map(value),
      fields: keys.map((key) => ({key, ...box(fieldOf(key))})), scroll: document.documentElement.scrollWidth - innerWidth};
  }, [WORDS, LONG]);
  for (const value of seen.values) {
    want(value.lines !== undefined, `${value.key}: the whole value is not in the field`, value);
    if (value.lines === undefined) continue;
    want(value.lines > 1, `${value.key}: the value does not wrap`, value);
    want(value.outside.length === 0, `${value.key}: a part of the value is cut`, value);
    want(!value.tooltip, `${value.key}: a wrapped value has the tooltip of a cut one`, value);
  }
  want(seen.fields.length === 13, 'the scene tries nothing: thirteen fields are not drawn', seen.fields.map(({key}) => key));
  const [first] = seen.fields;
  seen.fields.forEach((field, index) => {
    want(Math.abs(field.left - first.left) <= 1 && Math.abs(field.right - first.right) <= 1, `${field.key}: the field left its column`, {field, first});
    if (index) want(field.top >= seen.fields[index - 1].bottom - 1, `${field.key}: the field stands over the one before`, {field, before: seen.fields[index - 1]});
  });
  want(seen.scroll <= 0, 'the page scrolls sideways', seen.scroll);
}});

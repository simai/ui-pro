# sf-view-properties

One object's fields, shown and edited. The pair to `sf-view`: that one is a
set of records in any layout, this one is a single object — a storage record, a
related record, site settings, a profile.

The name is the property and not the record on purpose. Nothing in the component
knows what kind of object is behind a field; the renderer set it draws through is
addressed by a property **type** and a template. A name saying `record` would
narrow the component below its own contents, and the first consumer showing site
settings through it would be using a misnamed thing.

## What it owns, and what it does not

It owns the browser lifecycle and the arrangement on screen: sections, groups,
fields, which of them are hidden, which section is open.

It owns no data. Values, revisions, rights and addresses are the host's, reached
through `simai.property-view-port`. The component holds the host's last answer for
rendering and never writes to it — so a save, when the port can write, sends the
fields a person changed against the revision the read carried, and the host
answers with the object as it now is.

It chooses no component for a value. Every field is drawn by the published field
renderer set, addressed by the field's `propertyType`. A host that sends a
component name has moved a decision across the seam, and the next consumer will
have a different name for the same field.

## Connecting a host

```js
const view = document.querySelector('sf-view-properties');
view.setHostPort({
  version: '1.0.0',
  capabilities: [],
  async raise(intent, payload) {
    if (intent === 'record.load') {
      return {answer: 'applied', record: await readObject(payload)};
    }
    return {answer: 'unavailable', reason: 'unknown-intent'};
  },
});
```

An answer is one of `applied`, `conflict`, `refused`, `unavailable`. Anything else
is a programming error and is thrown rather than drawn.

## The answer's shape

```json
{
  "answer": "applied",
  "record": {
    "record_id": "record-1",
    "collection": "pages",
    "revision": "7",
    "sections": [
      {"key": "main", "label": "Основное", "groups": [
        {"key": "about", "label": "О странице", "fields": [
          {"key": "title", "label": "Заголовок", "propertyType": "string", "value": "Первая запись"},
          {"key": "author", "label": "Автор", "propertyType": "user",
           "value": {"label": "Super User", "avatarText": "SU"}}
        ]}
      ]}
    ]
  }
}
```

`sections` is required even when there is one section: the arrangement belongs to
the host, and a flat list of values would make the component invent one. One
section renders as its groups alone, with no section list — a list of one is a
control that cannot be used.

## Password fields

A `string` field with `variant: "password"` is write-only. The host never sends
the password: its `value` is `{"set": true}` or `{"set": false}` (`null` reads as
not set), and the field reads «задан» or «не задан». In edit the control starts
empty; a save carries the field only when the person typed a new password, and
erasing what they typed takes the change back. An untouched password field is
never in `values`, so a save neither clears nor echoes one.

## Rare fields

A host marks a section, group or field `rare: true` and **sends it every time**.
The component hides it until `show-rare` is set. Filtering rare fields out of the
answer instead would make showing them a second read, and a person toggling the
view twice would see two different objects.

Showing them changes no value. It is a view decision, not a write.

## Field hints

A field's `hint` is drawn beside its label as `sf-help-mark`: a «?» that opens
the words on a press — by pointer, by finger and by Enter or space — and
announces them politely. It was a glyph carrying the words in a native `title`,
which needs a hover, so a touch device had no way to read a hint at all. The
button's accessible name is the hint itself, so what a screen reader says on
focus is what the mark opens.

## Date and time fields

A `date`, `datetime` or `time` field is edited with the renderer set's
`sf-input-date` in its mode: a datetime is one control, the calendar with the
time row under it, typed as «15.11.2026 10:30»; a time is the time row alone.
The value is the host's text, read as ISO 8601 and written back as ISO 8601
with a time: a changed day keeps the record's clock and zone, a changed time
keeps the zone, and a new value has no zone. An untouched field is not written,
and a field brought back to what it held writes nothing either. The control
writes only whole values. A `readonly` datetime is shown, not edited.

Shown, a date the host does not format (`formatFieldValue`) reads in the page's
language through SIMAI Framework's `format-date`, as `sf-view-table`'s cells
read it: «2 нояб. 2026 г.», «15 нояб. 2026 г., 10:30», «09:30». The host's own
text still wins.

## Lookup fields

A field with `propertyType: "lookup"` holds a value chosen from a reference list
the host keeps — a country, a status, a contract type (port 1.14.0). Its value
is `{"value": "RU", "label": "Россия"}`, or a list of such objects when the field
is `multiple`, and a save writes the same shape back. The label travels with the
value, so the field reads «Россия» without a second read; several values read as
a row of tags. Nothing opens from a lookup: it is not a reference to a record.

A short list arrives inline as the field's `options` and is chosen from in
place, searched in the dropdown itself, because the list in hand is the whole
list. A longer one is the host's: the field names it by `source`, and the
picker pages it through `field.options`, whose payload carries that `source` and
a `limit` of 20. The search is the host's too, over the whole list — the
component never filters a page it holds. Without the `field-options` capability
a lookup that is not inline is shown read-only, as a record is.

The host's list is chosen in `sf-input-lookup` (field-renderers 1.9.0, owner
decision C139): a record, a relation, a user and a paged lookup alike. Focus
shows the first page (the one asked quietly as the group opened, when it is
held), typing searches through the host, «Показать ещё» follows the cursor. A
row may carry `caption`, `avatar` (`{src}` or `{initials}`, or `avatarText`) and
`icon` beside `value` and `label`; they reach the lookup as the host sends them.

```json
{"key": "country", "label": "Страна", "propertyType": "lookup", "source": "countries",
 "value": {"value": "RU", "label": "Россия"}}
```

## Masked strings and choices as buttons

Port 1.16.0 (consumer simai.main) adds two ways of entering a value; a host on
an earlier port sends neither and nothing changes for it.

A `string` field with `mask` is typed through the stock sf-input mask, in the
Framework grammar: `0` a digit, `a` a letter, `*` any character, `\` escapes
the next one, every other character a fixed part shown in the field. The value
saved is the text as shown, fixed parts included (`"+7 (912) 345-67-89"`). A
cleared field saves `null`, or `""` when it declares `"nullable": false`.
`required` stays a mark: the host validates.

While any masked field of the surface does not fill its mask, Save is disabled
— for one group (`group.save`) and for the whole record (`record.save`) alike
— and the count of what is wrong stands beside it. The field itself says
«Заполните поле полностью» once the person leaves it, and what was typed is
kept. Each masked field is complete or not on its own.

```json
{"key": "phone", "label": "Телефон", "propertyType": "string", "mask": "+7 (000) 000-00-00",
 "value": "+7 (912) 345-67-89"}
```

A `choice` with `"variant": "buttons"` is one segmented button group, a button
per option, wrapping when it does not fit; `size` (`"1/2"`, `"1"`, `"2"`) sets
its step, else the panel's. Pressing the chosen button again clears a field
that is not required; a required one stays chosen. A read-only one shows the
choice and lets nothing be pressed; one its condition turns off
(`when.enabled`) is drawn disabled.

```json
{"key": "kind", "label": "Вид", "propertyType": "choice", "variant": "buttons", "size": "1/2",
 "options": [{"value": "person", "label": "Физлицо"}, {"value": "company", "label": "Юрлицо"}],
 "value": "person"}
```

## Money, percent, rows and requisites

Since 1.11.0 the set draws five property types itself, from SIMAI Framework
controls (Larena property types standard, notes of 2026-11-03). Every number
is a decimal string, never a float, read and written as such; arithmetic is on
digits. An entry that is not a value yet -- not a number, more digits after
the point than the currency has, a ИНН whose control digits do not match --
holds both saves as an incomplete masked string does, and the control says
what is wrong under itself once the person leaves it. The settings below are
declared by simai.property-view-port 1.18.0 (since sf-view-properties 1.12.0);
a 1.17.0 host sends none of them.

- `money`: `{"amount": "1500.50", "currency": "RUB"}`. A field with
  `currency` fixes it: the sign stands in the input and a bare amount is read
  too. Without it the person chooses a currency beside the amount. Digits
  after the point follow ISO 4217 (RUB 2, JPY 0, KWD 3); more is refused,
  never rounded. Read as «1 500,50 ₽». `min` and `max` bound the amount.
- `percent`: `"12.5"` is 12.5 %, never the share. A % in the input; `min`
  and `max` default to 0 and 100. Read as «12,5 %».
- `items`: rows over `columns`, each `{key, label, type, settings, required,
  compute, total}` (`propertyType` is read as well as `type`; settings may
  stand beside the keys). A cell is drawn by its type: string, text, integer,
  number, percent, money, choice, date, boolean. `compute: {op: "multiply",
  of: [keys]}` makes a read-only cell worked out live (a percent counts as its
  share; rounded half away from zero to the currency's minor units or the
  column's `scale`, 2 by default) and written last in its row; the server is
  the authority. `total: "sum"` puts the sum under the column. Rows are added,
  moved and removed within `minRows` and `maxRows`. Where the field is narrow
  (a phone, a half-width field) each row is a card. The value is the list of
  rows; an empty cell is no key.
- `compound`: `parts`, a list of field descriptors with one value object; each
  part is drawn by its own type and an empty part is no key.
- `ru.requisites`: `{inn, kpp, ogrn, bik, account, corr_account}`, the parts
  the field names in `parts` (all six when none). Each is checked and the ones
  that go together together: the ИНН's control digits, a КПП only with an
  organisation's ИНН, ОГРН 13 digits for an organisation and ОГРНИП 15 for a
  person, a БИК from 04, the accounts by the Bank of Russia key with the БИК.
  Read as «ИНН 7707083893, КПП 773601001».

```json
{"key": "items", "label": "Позиции", "propertyType": "items", "width": "full", "minRows": 1, "maxRows": 50,
 "columns": [
   {"key": "name", "label": "Наименование", "type": "string", "required": true},
   {"key": "qty", "label": "Кол-во", "type": "number"},
   {"key": "price", "label": "Цена", "type": "money", "settings": {"currency": "RUB"}},
   {"key": "sum", "label": "Сумма", "type": "money", "compute": {"op": "multiply", "of": ["qty", "price"]}, "total": "sum"}],
 "value": [{"name": "Ручка", "qty": "3", "price": {"amount": "33.33", "currency": "RUB"}, "sum": {"amount": "99.99", "currency": "RUB"}}]}
```

## Reading one group at a time

A host on port 1.15.0 that announces the capability `group-load` is read a
group at a time. The first read is `group.load` with `group: null`: the host
answers the record's head, the whole arrangement — every section and group,
each group not read yet with `fields: []` and its `field_count` — and the
fields of the group the panel opens on, naming it in `group`. When a section
starts (it is selected, the view is arranged, or every group is open), each of
its groups not read at the record's revision is asked for with `group.load`
and `reason: "started"`. A group still on its way is drawn as `field_count`
skeleton lines, never as an empty group.

The record has one revision, never one per group. Every group read answers it,
and `group.save` sends it. A read that answers a newer revision leaves the
groups read earlier to be read again the next time they are shown. A
`conflict` keeps what the person typed and reads what is shown again at the
revision the answer carries; `refused` with `reason: "unknown-group"` reads
the arrangement again.

A host without `group-load` is never asked for a group: `record.load` is asked
once per revision and every section is served from that one answer, as before.

## A save the host confirms first

A save that reaches past the object — one that moves every record of a type —
may be confirmed first (port 1.14.0, the same shape as the data view port's).
The host answers the save `refused` with `reason: "confirm_required"` and
`confirm: {summary, digest}`. The panel shows the summary in the bar where save
was pressed, with «Подтвердить и сохранить» and «Вернуться к правке». Confirming
raises the same `group.save` or `record.save` again with `confirm` set to the
digest; going back sends nothing and keeps every entry. A host whose digest no
longer matches what the save would do asks again, and the new summary is shown:
a person confirms what will actually happen. A create is never confirmed.
The question is about the save it was asked over. Where the page turns the card to
something else meanwhile (`mode="create"`, the edit of the whole record), it is not
asked and nothing is sent; what was typed stays, and back in that edit the question
stands again.

## The reason of a change and the delete question (since 1.38.0)

A host that keeps the reason of a change announces the capability
`change-reason` (port 1.23.0, owner decision C460). An edit then has «Указать
причину» («Add a reason») at the end of its bar; pressed, the field «Причина
изменения» opens above the bar with the host's hint. A record whose answer
carries `change_reason: {required: true, max_length, hint}` opens the field
from the start, marked required, and nothing is sent while it is empty or over
`max_length` (500 at most). The save carries `reason` beside the values,
trimmed, and only when something is written. A host that refuses
`reason_required` or `reason_invalid` has its `message` shown under the field;
nothing is written and every entry stays. A confirmation may ask the reason
itself (`confirm.reason: {offered: true, required, hint}`): the field opens
above the question and the reason travels with the confirmed save.

A delete the host confirms first is refused `confirm_required` with
`confirm: {summary, digest}`; a record that requires a reason asks before
anything is sent. The card asks in a question window: «Удалить запись «…»?»,
the host's summary, the reason field when the host takes one, the red
«Удалить» and «Отмена». The delete is raised again with `confirm` and
`reason`; a new confirmation is asked in the same window, and a refusal for
the reason keeps the window with the host's words under the field.

A host without `change-reason` and without `confirm_required` sees nothing
new. The words of the reason and of the delete question are in every language
of the registry; the card's other words are English and Russian. This copy
draws no history of the record, so a reason the host keeps is not shown in a
history here.

## A save pressed again (since 1.41.0, port 1.24.0)

A press of «Сохранить» or «Создать» is named by one client key. With a host
that declares `simai.property-view-port` 1.24.0 (accepted here before a pair
carries the edition, as in the View set's sf-view-properties 1.40.0; the
declared contract stays 1.18.0), record.create, record.save and group.save
carry `client_key`: 32 lowercase hex digits from `crypto.getRandomValues`,
made by the component (`js/client-key.js`). The name is the one every SIMAI
port gives the client's idempotency key (backend data standard D15). It
answers Larena T-039: a create retried after a lost answer made a second
record, and a save retried after a lost answer was refused by the revision the
first save had already moved.

- The same values sent again to the same place while the outcome is not
  known -- the host threw, answered `unavailable`, or the answer never reached
  the card -- go with the same client key.
- An answer that says what happened (`applied`, `conflict`, `refused`,
  `confirm_required` included) ends the client key; the next press is a new
  one, even with the same values.
- Any change of a value, of the place (record, collection, section, group) or
  of the reason is a new client key, even a value put back to what it was.
- The revision and the confirmation digest are not part of what identifies a
  client key, and the revision check does not change.
- A press while the same save is still on its way sends nothing: a double
  click or Enter twice is one request, on every host edition. A «Сохранить» the
  host has not answered within 10 seconds is no longer held: a press then goes
  again, with the same client key and the same revision.
- «Создать» has no clock (since 1.42.38): no revision stops a second create, and
  in a slow host it made a second record. Until the host answers, the button
  shows the Framework's loading and a press sends nothing, whatever was edited
  meanwhile. So **the promise `raise()` gives must settle**: a request that is cut
  off rejects, and a host that wants a limit sets it on its request and answers
  `unavailable`. A refusal, a conflict, `unavailable` and a raise that throws give
  the button back, with the focus if nothing else took it. A host that never
  answers is let go of by «Отмена», closing the card or another record, and by the
  page with another port (`setHostPort`).
- An answer that comes after «Отмена» says `sf-view-properties-created` as any
  does. The card turns to that record unless another one is being typed in it by
  then: that one stays as it is, still to be created (since 1.42.40).

`client_key` is optional. A host that ignores it behaves as before; a host on
an earlier edition gets no `client_key` at all (its payloads are closed). A
host that answers a repeated client key with what the first request did
declares the capability `client-key-replay`, keys the replay by the person,
the intent and the client key, keeps a key at least 24 hours, refuses a
malformed key (`record_invalid`) and a key seen with other values
(`client_key_reused`).

After a create the card shows the created record with its edit: it takes mode
`auto` before the new `record-id`, so the read that follows is not a create's.
A page that writes another `record-id` or another `collection` while it hears
`sf-view-properties-created` turns the card there, and what was typed meanwhile is
dropped as with any other record; one that writes the new number itself, or names the
collection for the first time, changes nothing (since 1.42.32).

## What is typed while a save is on its way (since 1.42.2)

The answer takes only what the save carried. An entry changed or made after the
press stays, unsaved, and the edit stays open with it; after a create it is an
edit of the record just made, and the card is then `mode="edit"`. When the edit
was cancelled and another group opened meanwhile, its entries stay too, and a save
that was refused is said beside «Сохранить». Another `record-id` drops what was entered for the
record before.

## Another group opened over unsaved entries (since 1.42.2)

«Изменить» of another group while the edited one holds unsaved entries opens
nothing yet: the edited group asks «Сохранить изменения?». «Сохранить» saves it
and opens the other group once the save applies; a refusal, a conflict or a
confirmation the host asks for keeps the edit where it is. «Отмена» drops the
entries, with the same `sf-view-properties-cancel` as Cancel, and opens the
other group. Esc stays. With nothing unsaved the other group opens at once.
Pressed while the save of the edited group is on its way, it opens once that save
applies (since 1.42.3); a save not made keeps the edit, and Cancel does not wait.
Typing on, instead of confirming what the host asked, forgets the other group.
After Cancel that save goes on, but the next edit has nothing to do with it: its
questions and entries are its own (since 1.42.4).
`answerSwitch("save" | "discard" | "cancel")` answers from code.

Arranging the card over unsaved entries («⋯», or `startConfiguringView()`, which
then returns `false`) asks the same question, and the arranging starts on the
answer. With every group open (`mode="edit"`, `mode="create"`) the question stands
once, in the place of «Сохранить» (since 1.42.6), and «Отмена» here drops the entries without
`sf-view-properties-cancel`, which asks the page to close. A save on its way is waited
for: the arranging opens once it applies, and a save not made keeps the entries.
Arranged, such a card has the same «Готово» and «Отмена» of the arranging at its foot
as any other and shows its fields without controls; after either every group is open
again (since 1.42.6).

Another view chosen by the person, in the submenu of «⋯», asks the same question over
unsaved entries and waits for a save on its way (since 1.42.7); they were dropped without a
word. `selectViewProfile(id)` called by a page asks nothing, as before: it ends the edit and
drops what was entered.

A reason of the change typed with no field changed is not asked about: there is nothing to
save. It stands in the next edit of the same record, after arranging, another group or
another view, until it is saved or cancelled; closing the card drops it (since 1.42.8).

A file still on its way (`field.upload` not answered) is an unsaved entry of the edit it
was chosen in (since 1.42.9): the same question is asked over it, and `unsaved_fields` of
`sf-view-properties-close` counts it. «Сохранить» and «Создать» wait for it, busy, and
send everything together; a file that does not arrive stops the save, nothing is sent and
what was entered stays. The wait is given up by «Отменить» and by closing the card: the
close event comes at once, with the entries and the file in `unsaved_fields`, and once the
page lets it close nothing is sent; refused by the page, the wait goes on. Another group,
another view and the arranging pressed during the wait are taken once the save applies.
The answer for another record, or for an edit that is over, is written nowhere. An image
is sent once, as the host stored it.
What goes out after the wait is what was pressed, for the record it was pressed for, though
the page turned `mode` meanwhile; a group goes alone, and what was entered elsewhere in the
form stays (since 1.42.11).
A field writes for the record, and for the edit, it was drawn for. The value it gives once
more as it leaves the page, or a file chosen in it, goes nowhere when the card shows another
record by then, the same record opened again, or a later edit (since 1.42.12).

## The next record while it is on its way (since 1.42.14)

A new `record-id`, or another `collection` with the same `record-id`, is another
record: what was entered is dropped and the host is asked once, however many of
`mode`, `collection` and `record-id` the page writes in one go. A `collection`
named for the first time over a record that is here reads nothing; while there is no
record yet, on its way or not come, it is read in that collection (since 1.42.47).
Until the answer comes the record before
stays drawn and is only read: its fields, «Сохранить», «Удалить», the star, «⋯»
and the choice of a view do nothing, for the card names the other record already.
A read that failed leaves it so until one succeeds. A view the page itself
chooses meanwhile with `selectViewProfile`, and the host refuses, has the record read again (since 1.42.15). The question of «Удалить»
closes with the record it was asked about. Closing the card and opening it in full work throughout.
Off the page nothing is read; the change is taken when the card is put back.

## A save that was not made (since 1.42.2)

It is said beside «Сохранить»: the host's `message`, or the card's own words when
it did not answer. An error of a field on screen stands at the field; one of a
field that is not drawn is said beside «Сохранить» too, and the only error of a
field in another section is named there («Индекс: Шесть цифр»). A value the
field itself refuses, such as a number past its bounds, is not sent: the field
says why, and «Сохранить» waits for it to be corrected.

Known: the page is not given the technical text of a failed save («Failed to
fetch»): the state event carries the words the person reads. The `failed` event of
a record that could not be read carries it, as before.

## Done, with something left to do (since 1.42.1, port 1.25.0)

A host that did the write and leaves the person a step answers `applied` with
`message` and `message_status: "warning"`. The card shows the message as a
warning in the page's one notification area (`SF.notify`), where it stays until
it is closed: after a save, a create, a delete, an upload and the settings of
the card. Without the field, or with another word in it, the card says nothing,
as before; a read never says it.

## Conditional fields

A field's `when` says when it is shown, required and enabled (port 1.14.0):

```json
{"key": "valid_until", "propertyType": "date",
 "when": {"visible": {"field": "type", "op": "eq", "value": "framework"},
          "required": {"all": [{"field": "type", "op": "eq", "value": "framework"},
                               {"field": "status", "op": "ne", "value": "draft"}]},
          "enabled": {"not": {"field": "status", "op": "in", "value": ["signed", "closed"]}}}}
```

A leaf is `{field, op, value}` with `op` one of `eq`, `ne`, `in`, `not_in`
(`value` a list), `empty`, `not_empty`; `all`, `any` and `not` combine them. The
conditions read the values on screen — what the record holds, or what the
person changed it to and has not saved — so a field appears the moment the value
it waits for is chosen. An object carrying `value` (a lookup) is compared by it,
a list matches `eq` and `in` when any item does, and values compare as text. A
condition the component cannot read leaves the field as declared.

A field its condition hides is not drawn and not sent in a save, and it is **not
cleared**: it keeps what it holds, its own value or an inherited one. Hidden by a
condition is not the same as emptied — switching a contract's type back and
forth must not lose the date it had. What the person typed there before it was
hidden is not sent either; while the edit goes on after a save (the whole record open
for editing) it stays, and is sent once the field shows again. A text that is no value
yet holds no save while its field is hidden, off or read only, and is not sent.
`required` decides the required mark and
the control's own required state; the host validates as it always has.
`enabled` that does not hold draws the control disabled, as `readonly` does.
While the view is arranged every field is listed, whatever its condition.

## Closing a panel over unsaved work

A panel never closes itself: the cross, Esc, a press on the dimmed page and
«Отменить» each raise `sf-view-properties-close` (`reason` `close`, `escape`,
`outside` or `cancelled`) with `unsaved_fields`, and whether to ask «Закрыть?
Введённое не будет сохранено.» is the host's decision. Esc reaches the panel
through SIMAI Framework's layer stack, which hands it to the top layer only: a
menu, a list or an sf-modal opened over the panel takes it first, and of two
stacked panels only the upper one asks to close. The count is the same on every way out: the changed
fields, plus every entry a control reports as not a value yet (a masked text
not filled in). A field still holding the focus reports first, so an entry
typed and not yet left is counted. «Отменить» keeps what was entered
until the host removes the panel, so a «no» to the host's question loses
nothing.

## Coming back to the same section (since 1.37.2)

The card says which section the person is on, and opens on the one the host
names, so Back and a return from «Показать все» land on the tab the person
left (Larena, the update-server cabinet). Ported from the View set (View
1.27.0, sf-view-properties 1.39.0 there).

- `sf-view-properties-section {section, record_id}` is raised when the person
  turns to another section: a tab, the section column, or the phone's list of
  sections. It is not raised for the section the card opens on, nor for one
  the host wrote.
- `section="<key>"` opens the card on that section when the record has it. It
  wins over the section the first `group.load` answers (the first read asks
  `group: null`, so a host answers its default group); a key the record does
  not have is ignored. Written after the card drew, the card turns to it
  without raising the event. On the phone, where the sections are a list and
  each opens its own screen, the card opens that section's screen.
- A host keeps the key in its own address (for example `?record_section=`)
  from the event and writes it back on the card it draws on return.
- The section a first `group.load` answers (`answer_data.section`) is honoured
  too, before the section of the group it carries.

A related group a section draws is one `sf-view` per record and group: each
asks for its own port (`sf-host-port-request` with `{owner: "property-view",
record, group}`). Until 1.37.2 the card kept one `sf-view` for every section
and wrote only `port-group` on it, so a second tab listed the first tab's
group and «Показать все» opened it.

## Inputs

| input | what it does |
|:---|:---|
| `record-id` | which object to read; changing it re-reads and keeps nothing from the previous one, also when it is changed while the card is off the page |
| `section` | the section to open on, by key (since 1.37.2) |
| `collection` | what kind of object, in the host's vocabulary; passed back, never interpreted; the same `record-id` in another collection is another object, read anew |
| `show-rare` | show what the host marked rare |
| `empty-text` | what an empty value reads as; the host translates it |

## What is not here yet

This is the reading half. Editing a group, the modeless panel and its stack, the
field's own affordances, the related-records group and configuring the view each
arrive as their own published pair, in that order. The port version rises with
them, and the accepted versions live in one list in `index.js` that a contract
test compares with the manifest.

## С версии 1.5.0 (стандарт simai.smart-component 1.3.8)

- Интерфейс описан в `component.json`, слова — в `lang/ru.json` и `lang/en.json`.
- После применённого сохранения приходит `sf-property-view-saved {id, revision}`; запись, которую хост не смог отдать
  (например, по устаревшей ссылке), — `sf-property-view-failed {reason, message}`.
- Панель (`panel`) открыта, пока элемент не скрыт: `hidden` или `open="false"` закрывают её, снятие — открывает тот же
  элемент снова. `full` показывает запись на месте, без выезжающей панели.
- `sf-view-properties-close` — отменяемый запрос: страница решает, закрывать ли.
- `sf-view-properties-open` и `sf-view-properties-delete` заменили `-open-record` и `-delete-record`; старые имена приходят
  следом до 2026-12-01.
- Пока запись загружается, скелетон рисует и полосу вкладок разделов (`sections-as="tabs"`).

## С версии 1.24.0

- Ширина панели — ступень лестницы ящика (`panel-size`: 52 знака у `1`, 64 у `2`), а колонка разделов добавляется к ней
  сверху через `aside-width` ящика (sf-drawer 1.20.0) и никогда не отнимается от полей: при `panel-size="1"` и четырёх
  разделах на 1440 панель 656 px, поля 384 px.
- Когда ступень и колонка заняли бы больше 60 % окна (1024 px и меньше), разделы становятся вкладками сверху, а панель —
  простой ступенью. Пока вид настраивается, колонка остаётся. Как разложены разделы, говорит `data-sections-layout`
  (`column`, `tabs` или `none`).
- Звезда избранного — переключатель Framework (`sf-button-icon appearance="toggle"`, решение C393): включённая — мягкая
  подложка с тонкой рамкой, значок остаётся контурным; одно имя (`favourite-label`), состояние — в `aria-pressed`.

## Former tag

Until 2027-01-01 the former tag `sf-property-view` is a dated alias of `sf-view-properties`
(rename plan R2, 2026-11-03): markup with the old tag upgrades as this element,
the Loader forwards the former rule name `cl-property-view` to `cl-view-properties`, and each
use is noted once in `SF.deprecations`. Write the new tag in new markup.

Every event keeps its former name beside the new one, with the same detail:
`sf-property-view-close`, `sf-property-view-open-full`, `sf-property-view-saved`, `sf-property-view-failed`, `sf-property-view-open`, `sf-property-view-delete`, `sf-property-view-created`, `sf-property-view-cancel`, `sf-property-view-state`, `sf-property-view-address-copy`, `sf-property-view-favourite`.

The public CSS variables (`--sf-property-view-*`) and the class names keep the former name.

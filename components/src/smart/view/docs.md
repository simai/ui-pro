# Представление данных `sf-view`

`sf-view` собирает панель, содержимое и пагинацию в один Smart-композит.
Данные записей и разрешения приходят от приложения через
`simai.dataview-port`. В описании композиции остаются только структура, слоты и
настройки. Несколько представлений на странице не делят запросы и состояние.

## Подключение

```html
<sf-view aria-label="Документы">
  <sf-view-table slot="content" aria-label="Документы" toolbar="false"></sf-view-table>
  <sf-pagination slot="pagination" top="false" bottom="false"></sf-pagination>
</sf-view>
```

Слоты `toolbar`, `content`, `pagination` необязательны: у каждого есть
встроенный вариант. В `content` передайте `sf-view-table`; в `pagination` —
`sf-pagination`. Внешняя панель может вызвать `changeQuery({search, filters,
sort, page, per_page})` или отправить события таблицы. У таблицы параметр
`toolbar="false"` скрывает её собственную панель, когда панель уже находится
в отдельном слоте.

После определения элемента приложение привязывает адаптер:

```js
const view = document.querySelector('sf-view');
view.setHostPort({
  version: '1.1.0',
  capabilities: ['saved-views', 'shared-saved-views', 'row-actions'],
  raise(intent, payload, {signal}) {
    return appDataViewPort.raise(intent, payload, {signal});
  },
});
```

`raise` может вернуть ответ сразу или через Promise. Он обязан возвращать один
из `applied`, `conflict`, `refused`, `unavailable`. Приложение проверяет права,
допустимые поля, действие и ревизии до записи. Оно не должно доверять
видимости кнопки или присланному браузером количеству записей.

При `query.change` компонент передаёт `sequence` и текущий запрос. Ответ
`applied` должен содержать `records`, `columns`, `total`, `echo`; записи несут
`id`, `revision`, `actions`. Только ответ с последним `sequence` меняет экран.
Если хост посчитал записи приблизительно, он добавляет `total_exact: false`:
вид показывает число как «~N», а перед действием под фильтром сначала
запрашивает точное число (`query.count`).
Состояния `loading`, `populated`, `empty`, `error` доступны через `data-state`
и событие `sf-view-state`. При ошибке старые строки сохраняются, а
`sf-view-answer` объясняет отказ или конфликт. После удаления экземпляра
ожидающий ответ не применяется; повторное подключение запрашивает данные заново.

## Части и лист

С 1.6.0 `sf-view` не несёт в своём бандле `sf-view-table`, `sf-pagination` и
`sf-toast`: их определяет Loader из их собственных бандлов по связям правила
(`cl-view-table`, `cl-pagination`, `cl-toast` лениво), а представление просит Loader о
том, что ещё не определено, и рисует ответ заново, когда часть определена. Свой
лист представления — `data-view.css` — это его первая отрисовка (заготовка);
стили таблицы и строки страниц приходят с их листами. Страница, подключающая
`data-view.css` вручную, получает существующий лист.

## Колонки выбора и настроек

Колонку флажков и колонку настроек представление включает по своему `chrome`
(`select`, `settings`). Таблица, на которой страница сама написала
`selectable="false"` или `settings="false"`, их не получает: представление
запоминает, что было написано до него (`data-sf-host-selectable`,
`data-sf-host-settings`), как и для `row-actions`, и заготовка первой
отрисовки рисует те же колонки. Колонка настроек `sf-view-table` к тому же не
рисуется, когда открывать в ней нечего: нет настроек колонок, действий строки
и перестановки строк.

## Первая отрисовка

До первого ответа хоста представление показывает заготовку той же формы,
что и список с данными: панель, шапку и строки таблицы, на узком экране —
компактный список карточек, и строку страниц. Когда данные приходят, ничего
не сдвигается. Число строк — страница, которую запрашивает список: размер, сохранённый
человеком, иначе `page-size` строки страниц, напечатанной страницей (с ним же
уходит первый запрос), но не больше `row-cap`; без них — `row-cap`, иначе 10. Число столбцов
задаёт `expected-columns` (по умолчанию 4): это форма заготовки, а не
ограничение — столбцы приносит ответ хоста. Страница или сервер, который
выводит коллекцию, знает её столбцы и пишет их число:

```html
<sf-view aria-label="Связанные" chrome="" row-cap="5" expected-columns="2">
  <sf-view-table slot="content" aria-label="Связанные" toolbar="false"></sf-view-table>
</sf-view>
```

Таблица выбирает между таблицей и карточками по ширине своего контейнера
(`list-below`, 600 px); заготовка, напечатанная сервером, выбирает по той же
ширине через container query. Свой `list-below` у таблицы заготовка не
учитывает.

Если первая страница уже есть у сервера, он печатает её вместе со страницей —
настройкой `first-answer` в острове `data-sf-settings`, в той же форме, что
ответ хоста на `query.change` (`records` с `revision` у каждой записи, `total`
или `has_next`, `echo`, `columns`). Представление рисует её сразу, без
заготовки, и список работает до подключения порта; порт затем отвечает на тот
же запрос в фоне, без состояния загрузки. Тот же ответ (та же `revision`, если её
называют оба, иначе те же строки, число и столбцы) ничего на странице не меняет;
другой принимается на месте: строки по `id`, перерисовываются только изменённые,
без заготовки и загрузки между ними. Возможности порта представление знает до
порта: из порта, объявленного в элементе (`<script type="application/json"
data-sf-port>` с `port`, `version`, `url`, `capabilities` и `first: {intent,
payload}`, стандарт §4.9), или из `capabilities` рядом с ответом в `first-answer`.
Первая отрисовка — окончательная: панель и действия строк рисуются один раз, и
порт, пришедший с теми же возможностями, ничего не перерисовывает. Перепроверяется
напечатанный запрос — `first-answer.query`, иначе `first.payload.query` объявленного
порта, — а не `echo` ответа; без напечатанного ответа первый запрос представления —
объявленный, так что ранний вызов, начатый страницей, — его собственный (один
запрос). Напечатанный запрос — только значения по умолчанию: размер страницы и
сортировка, сохранённые человеком в этом браузере, идут поверх него. Тогда
представление спрашивает своё настоящее состояние; ранний ответ берётся, только
если совпадает, иначе уходит обычный запрос, а напечатанный ответ на другой
запрос не рисуется (заготовка остаётся до ответа):

```html
<sf-view aria-label="Каталог">
  <script type="application/json" data-sf-settings>
    {"first-answer": {"records": [{"id": "1", "revision": "r1", "title": "Первая"}],
      "total": 2400, "echo": {"page": 1, "per_page": 20},
      "columns": [{"key": "title", "label": "Название"}]}}
  </script>
  <sf-view-table slot="content" aria-label="Каталог"></sf-view-table>
  <sf-pagination slot="pagination" page-size="20"></sf-pagination>
</sf-view>
```

## Список ресурсов (с версии 1.11.0)

Представление передаёт таблице свой `layout` (раньше оно само ставило `auto`
списку страницы и `table` встроенному):
`layout="list"` у `sf-view` — список и на широком экране. Вместе с ним до
таблицы доходят `layout-switch`, `list-below`, `quick-actions` и `row-open`
(см. `sf-view-table`, «Список ресурсов»). Роли колонок в списке приходят
из порта: с `simai.dataview-port` 1.15.0 у колонки есть поле `list`
(`status`, `title`, `supporting`, `fact`, `hidden`), и представление
передаёт его таблице как есть:

```js
// ответ хоста на query.change
{columns: [
  {key: 'state', label: 'Состояние', list: 'status'},
  {key: 'name', label: 'Сайт', role: 'title', list: 'title'},
  {key: 'domain', label: 'Домен', list: 'supporting'},
  {key: 'ssl', label: 'SSL', list: 'fact'},
], records: [/* … */]}
```

`list-roles="ключ:роль,…"` — прежний способ для хоста на порте 1.14.0 и
раньше: устаревший псевдоним поля `list` до 2027-01-01, отмечается в
`SF.deprecations`. Роль, которую колонке дал хост, важнее:

```html
<sf-view aria-label="Сайты" preferences-key="sites" layout-switch quick-actions="visit,restart" row-open="row"
         list-roles="state:status,name:title,domain:supporting,kind:supporting,ssl:fact,backup:fact">
  <sf-view-table slot="content" aria-label="Сайты"></sf-view-table>
</sf-view>
```

`layout-switch` рисуется только там, где у таблицы есть панель. Выбор
«Список / Таблица» хранится у человека под `preferences-key`; первая отрисовка
сразу рисует заготовку выбранного вида. `view.save` кладёт его в
`settings.layout` рядом с фильтрами и колонками, а `view.open` возвращает.

## Действия и виды

- Поиск, фильтры, сортировка и окно меняют один `query.change`.
- `view.open` переключает вид и затем запрашивает его записи.
- `view.save` пишет личный вид. В порте 1.1.0 необязательный `level` у каждого
  вида равен `package`, `shared` или `personal`. `package` служит исходным
  уровнем, а не целью записи браузера.
- `view.save_shared` с `target: "shared"` требует отдельной возможности
  `shared-saved-views` и права на запись общего вида.
- `settings.save_personal` и `settings.save_shared` передают ревизию слоя;
  конфликт не стирает текущий ввод.
- Колонки сохранённого представления — свои (с 1.48.3). Хост, который хранит
  колонки человека (`personal-column-settings`) и присылает `column_settings`,
  главнее браузера: личный слой каждого ответа заменяет то, что было в таблице,
  а `settings.save_personal` несёт весь слой открытого представления вместе с
  новой правкой. Пустой `column_settings` значит «личного слоя нет». Хост без
  `column_settings` — как раньше: колонки помнит браузер, одни на список.
- Хост без `personal-column-settings` о колонках человека не спрашивают и
  сообщения об этом не показывают: правка остаётся на экране (с 1.48.4). Раньше
  «Сбросить» в окне фильтра кончалось там ошибкой о колонках.
- На `settings.save_personal` лучше отвечать с `data.column_settings`. Хост,
  который отвечает одним `applied`, перед следующей правкой колонок получит ещё
  один `query.change` с `reason: "settings-late"`: из ответа берётся только
  `column_settings`. Ревизия — строка или целое число; она сравнивается, а не
  считается. Правка другой вкладки не затирается: человек видит сообщение.
- Один список в двух окнах (с 1.49.14). Конфликт, который называет слой хоста
  (`data.column_settings`), показывает этот слой, а поверх — то, что человек
  изменил здесь и ещё не сохранил. Следующая правка сохраняет и то и другое.
  Конфликт без `column_settings` — как раньше.
- Действия записи берутся только из `record.actions`. Для изменения
  передаётся ревизия записи; пакет выбранных записей передаёт все ревизии.
  Действие под фильтром требует подтверждённого `total` и применённых фильтров.
  Под поиском оно предлагается и уходит только хосту, который объявил порт
  1.20.0: к `filters` добавляется `search`, те же, при которых выбраны «все»; без
  поиска он пустой. Число `confirmed_total` считается по ним вместе. Хосту на более раннем порте
  под поиском действие не предлагается и не уходит, потому что он применил бы
  его и к записям, которых поиск не показывает (с 1.49.0).
- В окне «Переместить» место заранее не выбрано, даже если оно одно: кнопка
  неактивна, пока человек не выберет место сам (с 1.49.15).
- Условие, которое хост не применил, он называет в `echo.filters_rejected` (с 1.49.13).
  Оно уходит из запроса и из фильтра таблицы, а человек читает: «Фильтр «Срок» не
  применён. Показаны записи без него.», или `message` ответа, если хост его прислал.
  Сообщение закрывает человек, крестиком или своим новым запросом (поиск, фильтр,
  порядок, страница, выбранный вид); чтения, о которых он не просил, его не трогают.
  Хост на 1.20.0 может вместо этого отказать всему запросу: `refused`,
  `reason: "filters_invalid"` и `message`; тогда строк нет, а условия остаются на
  месте, чтобы их исправить.
- Список под видом может стать другим: другие `port-owner`, `port-record`,
  `port-group` или `collection`. Тогда отметки снимаются, открытые меню и окна
  закрываются, и новому хосту ничего о старых записях не уходит. Пока он не
  ответил, старые строки не нажимаются, а всё, что называет запись, сохранённый вид
  или колонки прежнего списка, получает `unavailable` с `reason: "list-loading"`;
  открытое за это время закрывается с первым ответом (с 1.49.3). За новой
  `collection` должен следовать `setHostPort`: сам атрибут список не меняет.
  Сохранённый вид открывают (`openView`) после первого ответа нового списка: раньше
  ключ, который был и у прежнего, получит `list-loading`.
  Новый объект порта для того же списка отметки
  сохраняет, если список назван (`collection` или `port-group`); у списка без
  имени другой объект порта — это другой список (с 1.49.1).
- Массовое действие над выбранными записями (`sf-pagination-apply` из панели
  пагинации, прежнее имя `sf-action-apply`) всегда идёт в `bulk.apply_selected`, даже если выбрана одна
  запись, и может иметь свой id (`bulk_delete`), которого нет в `actions`
  записи: право на пакет проверяет хост. Вид только проверяет, что каждая
  выбранная запись есть в текущей выдаче, и прикладывает её ревизию;
  отсутствующая запись отклоняется на месте. Действие строки
  (`sf-table-action-intent`) по-прежнему должно быть в `actions` записи и
  идёт в `record.mutate` или `record.open`.

## Port 1.5.0: a write answered with its record, and a view that remembers its fields

Port [1.5.0](../../core/contracts/ports/simai.dataview-port/1.5.0/port.json) adds two things, both additive. The 24 cases
of the [1.4.0 kit](../../core/contracts/ports/simai.dataview-port/1.4.0/kit/manifest.json) are byte for byte the first 24
of the [1.5.0 kit](../../core/contracts/ports/simai.dataview-port/1.5.0/kit/manifest.json), so a host that passed 1.4.0
has two cases to run.

**A write may answer with the record it changed.** An `applied` answer to
`record.mutate` that carries `records` and nothing else — no `echo`, no `total`,
no `columns` — is a patch of exactly those rows:

```js
async raise(intent, payload) {
  if (intent === 'record.mutate') {
    const record = await this.publish(payload.record_ids[0]);
    return {answer: 'applied', data: {records: [record]}};  // one row is rewritten
  }
}
```

The view writes those rows and leaves the page, the scroll and the selection as
they are. A host that answers with nothing still has the page read again, which
is what every host did before this version. A record the page does not hold
cannot be patched into it, so the view falls back to a query.

The page can do the same itself, whatever port version the host declares:

```js
view.updateRecord('17', {status: 'published', revision: 'r2'});
```

**A saved view carries the filter fields it was showing.** `view.save` sends
`settings.filter_fields` — the keys of the filter fields, in order — and the
host stores `settings` as it is given. When that view is opened, the component
puts those fields back from `saved_views[].settings.filter_fields`.

The query on screen is written into the view on screen, and only by «Сохранить»
(since 1.48.2). Choosing another view raises `view.open` alone; the order, the pin
and the default mark raise nothing, as `view.save` has no field for them; a new
name goes with the stored view's own query, columns and settings. When the host
does not open the chosen view, the table goes back to the one whose rows are on
screen.

## Nothing found, and what went wrong

An empty result is shown by the table, in its own body. The view announces it to
a screen reader through its status region, which has no box of its own, so a
search that finds nothing moves nothing on the page.

A refusal, a conflict or an unreachable host is a notice over the top of the
card — an `sf-alert` the view puts in its own `notice` slot — which shifts
nothing. Its text is a sentence: a host that sends `message` is quoted as it is,
a reason the component knows is translated, and the reason code itself goes on a
second line for whoever reads codes. `notify(text, {kind, code})` shows one, and
`notify("")` takes it away; the next good answer clears it too.

A list the host refused or could not give says the host's own sentence when the
answer to `query.change` carries a non-empty `message`: it is the title of the
table's empty state (no access) or error state (could not load) and the line the
status region announces, drawn as text, never markup. An `unavailable` list with
a message raises no error notice — the state already says why, e.g. «Список
готовится…» while a large storage's list is built. Without a message the view
keeps its own words («Данные временно недоступны») and the notice.

A refused list is «no access» only when it was refused for access: the reason is
missing, `forbidden`, `access_denied`, `scope_denied`, or a host's own name ending
in `_access_denied` or `_scope_denied`. Then the rows go, and so do the toolbar,
the selection and «Создать». Any other reason is about the query — `query_invalid`
for a search longer than the host takes, a filter it does not allow: the list
shows the error state with the host's `message` as text, or «Запрос не выполнен»
without one, and the toolbar, the search the person typed and the filters stay,
so the query can be corrected in place. No notice is raised over it, and there is
no «Повторить» under it: the same query brings the same refusal, so the state says
what can help instead (since 1.48.2). A list that could not come keeps «Повторить».

A «Показать ещё» that did not come keeps the rows and gives its button back; the
next press asks for the same part (since 1.48.2).

## Done, with something left to do (since 1.48.1, port 1.19.0)

A host that did the write and leaves the person a step answers `applied` with
`message` and `message_status: "warning"`. The view shows the message as a
warning in the page's one notification area (`SF.notify`), where it stays until
it is closed. So for every write: a row's action, a batch, an action under the
filter, a move, a new order, a cell edited in place, a saved view, the column
settings. Without `message_status`, or with another word in it, the view says
nothing of an applied answer, as before; a read never says it.

A page that itself shows the `message` of an applied `sf-view-answer` leaves
out the answers with `message_status: "warning"`, or the person reads the
sentence twice.

Port 1.19.0 also lets a host take the default mark off a saved filter
(`filter.default {id, default: false}`). This copy has no saved filters and
never asks it.

## Port 1.2.0: the column that leads a record

Port [1.2.0](../../core/contracts/ports/simai.dataview-port/1.2.0/port.json) adds one optional column property, `role`,
whose only value is `title`. It marks the column that leads the record. The view
pins that column beside the box and the row menu while the rows scroll
sideways, and a reader names a row by it.

The step is additive: the twenty cases of the [1.2.0
kit](../../core/contracts/ports/simai.dataview-port/1.2.0/kit/manifest.json) are the nineteen of 1.1.0, byte for byte,
plus one case for the role, so a host that passed 1.1.0 has only the new case to
run. `sf-view` still accepts a host declaring 1.0.0 or 1.1.0; such a host
simply never sends the role, and then only the box and the row menu are pinned.
At most one column carries it — a second one is a host defect, and the view pins
the first it finds.

Pinning does not replace the person's own column settings: a column pinned by
hand through `sticky` keeps working exactly as before, independently of the role.

Порт [1.1.0](../../core/contracts/ports/simai.dataview-port/1.1.0/port.json) и его [kit](../../core/contracts/ports/simai.dataview-port/1.1.0/kit/manifest.json)
содержат точные требования. В 1.1.0 сохранены байты всех 18 исходных случаев
1.0.0; добавлен отдельный случай для разрешения общей записи. [Манифест
компонента](smart.manifest.json) объявляет точный хеш порта и пару версий.
`smart.view-table` остаётся прежним ID таблицы; новый композит имеет ID
`smart.view` и тег `sf-view`.

## Former tag

Until 2027-01-01 the former tag `sf-data-view` is a dated alias of `sf-view`
(rename plan R2, 2026-11-03): markup with the old tag upgrades as this element,
the Loader forwards the former rule name `cl-data-view` to `cl-view`, and each
use is noted once in `SF.deprecations`. Write the new tag in new markup.

Every event keeps its former name beside the new one, with the same detail:
`sf-data-view-open`, `sf-data-view-deleted`, `sf-data-view-answer`, `sf-data-view-state`, `sf-data-view-tree`, `sf-data-view-files-drop`, `sf-data-view-saved-view-intent`, `sf-data-view-list-open`.

The public CSS variables (`--sf-data-view-*`) and the class names keep the former name.

# sf-view-table

Основная документация по работе со smart-компонентом таблицы вынесена в отдельный файл:

- [smart-table-guide.md](smart-table-guide.md)

## С версии 1.10.0 (стандарт simai.smart-component 1.3.8)

- Интерфейс компонента описан в `component.json`, слова — в `lang/ru.json` и `lang/en.json`.
- События называются глаголами словаря: `sf-table-select {ids}`, `sf-table-apply {action, scope, ids, revisions}`,
  `sf-table-save {kind: columns, …}`, `sf-view-table-create`, `sf-view-table-query`, `sf-view-table-refresh`, `sf-view-table-expand`,
  `sf-view-table-load-more`, `sf-view-table-move`. Старые имена (`sf-table-action-intent`, `sf-port-output`,
  `sf-table-column-settings-change`, `onSearchEnd`, `onTemplateSave`, `onFilterUpdate`, `onColumnSettingsChange` и
  другие из `aliases.json`) приходят следом один раз до 2026-12-01 и отмечаются в `SF.deprecations`.
- `sf-view-table-search-change` несёт `{search}`; `onSearchEnd` по-прежнему получает сам текст.
- Длинный список (от 300 строк) рисует только видимые строки и запас вокруг них; какие строки нарисованы, сообщает
  `sf-table-window {first, last}`. Стрелки, Home и End переходят и к ненарисованной строке.
- Открытая запись отмечается настройкой `current` (`aria-current` у строки). Строка, на которой стоит
  клавиатура (`data-current`), — отдельно от неё: стрелки открытую запись не двигают.

## Список ресурсов (с версии 1.17.0)

Список сайтов, серверов, интеграций — запись строкой, где сразу видно, всё ли
в порядке (решение владельца C31, 2026-11-09). Новый тег не нужен: это
`layout="list"` (или `auto` ниже `list-below`), колонки которого назвали свою
роль в строке — `columns[].list`:

| `list` | Что в строке |
|---|---|
| `status` | точка `.sf-dot` слева; слово состояния — её подсказка и текст для экранного диктора. `ok` — success, `warning`, `error`, `stopped` — neutral (а также имена самой точки). Остановленная запись начинает вторую строку своим словом |
| `title` | название, ссылка на запись: цвет текста (`--sf-on-surface`), средняя насыщенность, подчёркивание, когда на строку наведён указатель или ссылка в фокусе |
| `supporting` | вторая строка: значения через « · » («домен · тип») |
| `fact` | бейдж без подписи (подпись слышит только диктор) в колонке одной ширины: спокойный, когда всё хорошо, `warning` или `error`, когда нет. Значение — текст или `{text, status, tip}` |
| `hidden` | не показывается в списке |

Колонка без роли в список не попадает — её место в карточке записи.

- `quick-actions="visit,restart"` — до трёх действий строки (ids из
  `ACTIONS_SETTINGS_ROW`) стоят в строке кнопками-иконками, всегда видны;
  остальные — в меню «Ещё» (`more_horiz`) вместо ≡. Когда контейнер списка уже
  37,5rem, быстрые действия уходят в это же меню.
- `row-open="row"` — вся строка открывает запись (тем же путём `view`, что и
  ссылка названия); кнопки строки делают своё. ↑/↓, Home и End ходят по
  строкам, Enter открывает. Двойной щелчок открывает запись один раз.
- `layout-switch` — переключатель «Список / Таблица» (`sf-segmented`) в
  панели; ниже `list-below` его нет. Выбор хранится у человека
  (`SF.Preferences`, поле `layout` под `preferences-key`), приходит событием
  `sf-view-table-layout-change {layout}` и действием `set-layout {layout}`,
  а сохранённый вид несёт его в `settings.layout`.
- На телефоне (уже 32rem) строка — `--sf-ui-3--control-height`, название —
  текст шага 1, кнопки строки и «Ещё» — `--sf-ui-1--control-height` (36px),
  а из фактов остаётся только самый тревожный (ни одного, когда всё хорошо).
- Открытая запись (`current`) залита основным цветом —
  `--sf-primary-container` (12 % в светлой теме, 24 % в тёмной) — и несёт
  `aria-current`, так что после возврата из карточки видно, какая запись была
  открыта. Строка клавиатуры показывает только рамку фокуса.
- Поле поиска, «Создать» и строки стоят по одной линии: у списка нет
  внутреннего отступа по краям, а пустая левая группа панели не берёт зазор.

Высота строки — лестница: `--sf-ui-2--control-height` (48px) на шаге 1/2,
`--sf-ui-3--control-height` (56px) на шаге 1.

## С версии 1.45.10

- «Сохранить» рядом с условиями и вкладка «Представления» в окне фильтра есть,
  только если хосту есть где хранить представления (возможность `saved-views`,
  у таблицы — `filter-templates`); иначе окно — одни поля.
- «Сбросить» в окне колонок возвращает колонки по умолчанию — те, что даёт хост
  без личных настроек, сразу и после перезагрузки. Таблица без `sf-view`
  сообщает `column-settings-reset` и `save` с пустыми `columnSettings`.
- У строки, которой не доступно ни одно действие, нет кнопки «≡».
- В списке на телефоне после «Создать» есть кнопка действий хоста (`toolbarActions`).

## С версии 1.45.11

- Ключ нового представления — `filter_template_<n>`, где `n` — время в
  миллисекундах (13 цифр), а не номер по счёту: после удаления номер мог совпасть
  с чужим, и новое представление записывалось поверх. Хосту нужно место на 29
  знаков, и `n` не помещается в 32-битное число.

## Коробка списка до его отрисовки

Чтобы страница держала место списка до того, как он нарисован (без сдвига, когда
приходят строки), таблица публикует свою геометрию на `:root` — из тех же токенов,
которыми рисует строки, без чисел в странице. По одному значению на шаг лестницы
(`size="1/2"` и `size="1"`; в CSS косая черта экранируется: `1\/2`):

| Переменная | Что это | 1/2 | 1 |
|---|---|---|---|
| `--sf-table-row-block-size-<шаг>` | строка в одну строку текста | 40px | 48px |
| `--sf-table-row-2-lines-block-size-<шаг>` | строка, где текст в две строки | 48px | 56px |
| `--sf-table-head-block-size-<шаг>` | строка заголовков | 33px | 41px |
| `--sf-table-toolbar-block-size-<шаг>` | панель (поиск, настройки, выгрузка) в одну строку | 32px | 40px |
| `--sf-table-toolbar-gap` | зазор между панелью и заголовками | 8px | 8px |

Строка — ступень лестницы (решение C31, дополнено 2026-11-09). Отступ ячейки
по вертикали берётся от ступени двух строк текста шага: это то, что остаётся
от неё после двух строк и линии под строкой. Ступень двух строк — на две выше
контрола шага: `--sf-ui-2--control-height` на шаге 1/2,
`--sf-ui-3--control-height` на шаге 1. Строка стоит не ниже ступени между ними:
`--sf-ui-1--control-height` на шаге 1/2, `--sf-ui-2--control-height` на шаге 1.
Поэтому строка в одну строку (с флажком и меню строки ≡) — 40px и 48px,
в две строки — и ссылка с подписью, и текст, перенесённый на вторую строку, —
48px и 56px, в три строки — на строку текста больше. Раньше строки шага 1
были 53px и 73px с меню строки, шага 1/2 — 45px, 53px и 48px рядом.
Строка заголовков — отступ шага вокруг строки текста шага.
В компактной плотности страницы (`data-sf-density="compact"`) лестница
сдвигается на ступень вниз, и строки вместе с ней; вид, выбранный человеком
(`data-sf-view-density`), оставляет свои отступы.
Текст ячеек — текст своего шага (`--sf-text-size-1\/2` и `--sf-text-height-1\/2`
на шаге 1/2, `-1` на шаге 1), а не текст страницы, поэтому значения верны на любой
странице. Числа в таблице — значения при теме по умолчанию; страница читает
переменные, не числа.

Переменные зарегистрированы как длины (`@property`, `<length>`) и есть на `:root`,
как только подключён лист таблицы, — таблица на странице для этого не нужна. Из
скрипта значение читается в пикселях, а имя пишется без экранирования, как его
видит CSSOM:

```js
getComputedStyle(document.documentElement).getPropertyValue('--sf-table-row-block-size-1/2'); // "40px"
```

Таблица из N строк:

```css
.list-room {
  min-block-size: calc(var(--sf-table-toolbar-block-size-1\/2) + var(--sf-table-toolbar-gap)
    + var(--sf-table-head-block-size-1\/2) + 20 * var(--sf-table-row-block-size-1\/2));
}
```

В `sf-view` под таблицей стоит строка страниц, через зазор
`--sf-data-view-gap` (по умолчанию `--sf-space-3`, 24px); её высота — высота
`sf-pagination`, которую Framework пока не публикует.

## Former tag

Until 2027-01-01 the former tag `sf-table` is a dated alias of `sf-view-table`
(rename plan R2, 2026-11-03): markup with the old tag upgrades as this element,
the Loader forwards the former rule name `cl-table` to `cl-view-table`, and each
use is noted once in `SF.deprecations`. Write the new tag in new markup.

Every event keeps its former name beside the new one, with the same detail:
`sf-table-select`, `sf-table-apply`, `sf-table-save`, `sf-table-column-settings-reset`, `sf-table-create`, `sf-table-filter-change`, `sf-table-query`, `sf-table-refresh`, `sf-table-search-change`, `sf-table-sort-change`, `sf-table-template-delete`, `sf-table-template-save`, `sf-table-template-select`, `sf-table-toolbar-action`, `sf-table-reference-open`, `sf-table-expand`, `sf-table-load-more`, `sf-table-rows-drag`, `sf-table-move`, `sf-table-cell-set`, `sf-table-view-change`, `sf-table-window`.

The public CSS variables (`--sf-table-*`) and the class names keep the former name.

# @tiavision/sinter-alloy

Opinionated components for [sinter](https://github.com/tiaforge/sinter): the part of a UI that needs a script
because it cannot be written as attributes. All built. Built for [temper](https://github.com/tiaforge/temper) (a required peer),
first used by [caley](https://github.com/tiavision/caley).

| Component | Status |
| --- | --- |
| [`<alloy-sortable>`](#alloy-sortable) | built: a list reordered with a pointer (mouse, touch, pen) or the keyboard |
| [`<alloy-board>`](#alloy-board) | built: cards moved within and between columns |
| [`<alloy-split>`](#alloy-split) | built: two panes and a separator that keeps its size |
| [`<alloy-date>`, `<alloy-range>`, `<alloy-day>`, `<alloy-month>`](#dates) | built: dates in the page's language, a range in the URL, a week or day to go to |
| [`<alloy-drop>`](#alloy-drop) | built: items dragged onto targets (messages onto mailboxes), mouse and touch |
| [`<alloy-palette>`](#alloy-palette) | built: a Ctrl+K command palette with no setup |
| [`<alloy-combobox>`](#alloy-combobox) | built: a text field with suggestions: a resource, a filter or both |
| [`<alloy-multiselect>`](#alloy-multiselect) | built: several options of a list, as chips in the field |
| [`<alloy-tabs>`](#alloy-tabs) | built: tabs and their panels, kept by the component, the page or the URL |
| [`<alloy-upload>`](#alloy-upload) | built: files chosen or dropped, sent one by one by the page's action |
| [`<alloy-virtual>`](#alloy-virtual) | built: a long list over sinter's `append` pagination |

**[Preview](https://tiavision.github.io/sinter-alloy/)**: every component running live, built from `preview/` and
published to GitHub Pages on every push to `main`. The screenshots below are taken from it (`npm run screenshots`). The
design, the decisions and the open questions are in [docs/DESIGN.md](docs/DESIGN.md).

```html
<sn-resource name="tasks" src="/api/tasks" key="id" order="rank" type="Task[]"></sn-resource>

<alloy-sortable data-sn-with="{ items: tasks, keyOf: (t) => t.id, nameOf: (t) => t.title, label: 'Tasks' }"
                data-sn-put="/api/tasks/order" data-sn-trigger="move"
                data-sn-body="{ order: alloy.keysAfter(tasks, $event.detail, (t) => t.id) }"
                data-sn-optimistic="merge(tasks.find((t) => t.id === $event.detail.key), { rank: alloy.between(tasks, $event.detail, 'rank') })"
                data-sn-catch="emit('toast', $error.message)">
  <span slot="item" data-tm-grow data-sn-text="$slot.item.title"></span>
</alloy-sortable>
```

The components take the page's data and change nothing themselves. The list renders in the first frame like any sinter
markup. A drop emits `move`, and an ordinary sinter action on the tag saves it: the row moves at once (one optimistic
merge of its `rank`: the resource's `order` sorts it into place), then the request goes out:

```
PUT /api/tasks/order      { "order": ["c", "a", "b"] }
```

A refused request drops the change (the row goes back) and runs `data-sn-catch`. Moves made before an answer are sent
one after another. A second tab follows through the server's own events, as for any change. The URL, the body and the
sort field are the page's, so any API shape works: "put it after X" is `{ id: $event.detail.key, after:
$event.detail.after }` (fixtures/manual.html).

## Install

```sh
npm install @tiavision/sinter-alloy
```

It needs `@tiaforge-ui/sinter` 0.23 or later and `@tiaforge-ui/temper` 0.5 or later (the `data-tm-*` attributes) in
the app. An unreleased commit installs from GitHub as a tarball:
`npm install https://codeload.github.com/tiavision/sinter-alloy/tar.gz/<commit>`.

```js
// vite.config.js
sinter({ libraries: ['@tiavision/sinter-alloy'] }),
// one sinter for the app and the library: `navigate()` in a component finds the page's app
resolve: { dedupe: ['@tiaforge-ui/sinter', '@tiaforge-ui/temper'] },
```

`dedupe` matters when the library is linked from a checkout (`npm link`, `file:`): its own `node_modules` then holds a
second sinter, and a link picked in the palette or a range written to the URL would not find the page's app.

```ts
// src/sinter.helpers.ts
export * as alloy from '@tiavision/sinter-alloy';
// src/sinter.types.ts
export type { Move, SortableText } from '@tiavision/sinter-alloy';
```

With temper's Vite plugin, add the components to its `paths` so the icons they name (`grip-vertical`) are served:
`temper({ paths: [..., 'node_modules/@tiavision/sinter-alloy/sinter/components'], icons: { lucide: true } })`.

## `<alloy-sortable>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/sortable-dark.png">
  <img src="docs/screenshots/sortable-light.png" width="454" alt="A sortable list of folders, one row picked up with the keyboard and a line where it will drop">
</picture>

| | |
| --- | --- |
| `items` | the rows, in their order |
| `keyOf` | a row's key (unique, stable) |
| `nameOf` | its name, for the handle's label and the announcements (default: the key) |
| `label` | the list's accessible name |
| `disabled` | no handles, nothing moves |
| `quiet` | handles show on hover and focus only (always on touch screens) |
| `text` | the words, for another language (`SortableText`, English by default) |
| slot `item` | a row: sees the page's scope plus `$slot.item`, `$slot.index` |
| event `move` | `Move`: `{ key, from, to, after, before, via }` (`to` in the list without the item; `after`/`before` the new neighbours' keys); the page saves it, as above |

Keyboard: the handle is a button. Space or Enter picks the row up, ArrowUp/ArrowDown/Home/End move it, Space or Enter
drops it, Escape or leaving the list puts it back. Each step is announced in the component's live region, and the
handle keeps the focus after the page has moved the row. Pointer: drag a handle; the row follows the pointer, a line
shows where it drops, the nearest scrolling box scrolls near its edges, Escape cancels. Only the handle has
`touch-action: none`, so the list still scrolls on a phone.

Helpers: `alloy.keysAfter(list, move, keyOf)` (every key in the new order; `list` may hold more than the rows shown,
the rest keep their places), `alloy.between(items, move, field)` (the sort value that puts the item between its new
neighbours), `alloy.reorder(list, move)` (a list in state: `data-sn-on-move="names = alloy.reorder(names,
$event.detail)"`), `alloy.moved(list, move, keyOf)`. Rows whose sort values are all equal (never ordered) cannot be
split: there the server's renumbered values decide, so load them with `data-sn-then="refresh(tasks)"`.

**From 0.2:** the sortable and the board no longer save themselves. `resource`, `save`, `field`, `sort-error` and
`text.failed` are gone: write the action on the tag as above, and the note for a refused move in its `data-sn-catch`.

## `<alloy-board>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/board-dark.png">
  <img src="docs/screenshots/board-light.png" width="900" alt="A board with three columns of cards: To do, Doing, Done">
</picture>

```html
<sn-resource name="cards" src="/api/cards" key="id" order="rank" type="Card[]"></sn-resource>

<alloy-board data-sn-with="{ lists: [{ id: 'todo', title: 'To do' }, { id: 'done', title: 'Done' }],
                             listKey: (c) => c.id, listName: (c) => c.title, items: cards, keyOf: (c) => c.id,
                             nameOf: (c) => c.title, group: 'status', label: 'Tasks' }"
             data-sn-put="/api/cards/order" data-sn-trigger="move"
             data-sn-body="{ group: $event.detail.toGroup, order: alloy.columnAfter(cards, $event.detail, (c) => c.id, 'status') }"
             data-sn-optimistic="merge(cards.find((c) => c.id === $event.detail.key), { status: $event.detail.toGroup, rank: alloy.rankIn(cards, $event.detail, (c) => c.id, 'status', 'rank') })">
  <span slot="item" data-tm-grow data-sn-text="$slot.item.title"></span>
</alloy-board>
```

One list of cards; each card's `group` field (`status`) names its column, and the list's order is the order in a
column. A drop emits `move` (a `BoardMove`: `fromGroup`, `toGroup` besides the sortable's fields). The action above
moves the card at once (one merge of its group and rank) and saves the column it landed in:

```
PUT /api/cards/order      { "group": "done", "order": ["b", "a"] }
```

The server sets the card's group and renumbers that column; a refused request puts the card back. For cards kept in
state: `data-sn-on-move="cards = alloy.regroup(cards, $event.detail, (c) => c.id, 'status')"`.

| | |
| --- | --- |
| `lists`, `listKey`, `listName` | the columns in order, a column's key (the value of the cards' `group`), its name |
| `items`, `keyOf`, `nameOf`, `group` | the cards, their key and name, the field naming their column |
| `label`, `disabled`, `text` | the board's accessible name; no handles; the words (`BoardText`) |
| slot `item` | a card: `$slot.item`, `$slot.index`, `$slot.list` |
| slot `list` | a column's header: `$slot.list`, `$slot.count` (default: its name and a count badge) |
| event `move` | `BoardMove`; the page saves it, as above |

Keyboard: Space or Enter on a card's handle picks it up, ArrowUp/ArrowDown/Home/End move it in its column,
ArrowLeft/ArrowRight to the neighbouring column, Space or Enter drops, Escape puts it back; each step is announced
with the column's name. Pointer: the card follows the pointer across columns, a line shows the place, an empty column
is outlined, the board scrolls sideways near its edges. Helpers: `alloy.columnAfter`, `alloy.rankIn`, `alloy.regroup`.

## `<alloy-split>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/split-dark.png">
  <img src="docs/screenshots/split-light.png" width="900" alt="Two panes, folders and a note, with the separator between them focused">
</picture>

```html
<alloy-split data-sn-with="{ name: 'mail-sidebar', initial: 220, min: 140, max: 400, label: 'Folders width' }">
  <nav slot="start">…</nav>
  <section slot="end">…</section>
</alloy-split>
```

Two panes and a separator. The component lays them out (a grid as large as its box; give a column split a height) and
keeps the size itself: with `name` it is stored in localStorage (`sn:alloy-split:<name>`) and comes back on the next
visit, so the page writes no state. A page that keeps the size in its own state binds it instead:
`data-sn-model="widths.sidebar"` (nothing is stored then).

| | |
| --- | --- |
| `initial`, `min`, `max`, `step` | the sized pane's size in px; one arrow key's move (16, Shift four times) |
| `direction`, `reverse` | `'row'` (side by side, default) or `'column'`; `reverse`: the end pane is the sized one |
| `name` | where the size is kept; without it, nothing is |
| `label`, `controls` | the separator's accessible name; the sized pane's id (`aria-controls`) |
| `value` / event `change` | the size, for `data-sn-model`; `change` after every move |

Keyboard: the separator is focusable (`role="separator"`, `aria-valuenow/min/max`); the arrows move it, Shift for
bigger steps, Home and End go to min and max, Enter collapses the pane and opens it again. Pointer: drag it with a
mouse, touch or pen; double-click puts it back to `initial`.

CSP: sinter writes the size into the first frame's HTML as a `style` attribute. A page served with `style-src 'self'`
alone needs `style-src-attr 'unsafe-inline'` for it, or the panes start at 30% until the page module applies the size.

## Dates

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/date-dark.png">
  <img src="docs/screenshots/date-light.png" width="580" alt="A date field with its calendar open under it, in English, the week starting on Sunday">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/range-dark.png">
  <img src="docs/screenshots/range-light.png" width="438" alt="A range picker: presets beside a calendar, the range filling from the 9th to the day under the pointer">
</picture>

```html
<alloy-date data-sn-model="draft.due" data-sn-with="{ label: 'Due date', min: '2026-01-01', marks: busyDays }"></alloy-date>
<alloy-range data-sn-with="{ params: ['start', 'end'], start: $url.start, end: $url.end, label: 'Period' }"></alloy-range>
<alloy-month data-sn-model="month" data-sn-with="{ label: 'Month' }"></alloy-month>
<!-- a calendar's heading: the page's own button, its week filled, its events' colours as dots -->
<alloy-day data-sn-with="{ value: weekStart, start: weekStart, end: weekEnd, label: 'Week', marks: colours }"
           data-sn-on-change="weekStart = mondayOf($event.detail)" data-sn-on-month="marksMonth = $event.detail">
  <button slot="button" type="button" data-tm-variant="ghost" data-sn-text="weekTitle"></button>
</alloy-day>
```

Values are ISO strings: a date `YYYY-MM-DD` (a calendar date: no time, no time zone, the same day for every reader),
a month `YYYY-MM`. Everything follows the page's language, not the browser's: the field shows the date as the
language writes it (sinter's `date()`, so it is in the first frame) and reads typed dates in its order ("10.11.2026"
in German, "11/10/2026" in American English), the week starts on its first day, the names are its own.

- `<alloy-date>`: a field and a calendar in a popover under it. `value`/`change` (data-sn-model), `label`,
  `placeholder`, `required`, `min`, `max`, `marks` (days with a dot). A typed text that is no date is marked invalid
  and changes nothing.
- `<alloy-range>`: a button showing the range and a calendar where the first pick starts the range and the second
  ends it (the days between fill as the pointer moves), with presets (last 7 and 30 days, this and last month) and
  Clear. The assumed shape is the URL's: with `params`, a range is written to those two query parameters through
  sinter's `navigate()` (the page's resources that read them reload); without, the page handles `change`
  (`{ start, end }`).
  One end only reads "From 10 Nov 2026" or "Until 16 Nov 2026".
- `<alloy-day>`: a day picked from a calendar a button opens, for a page that moves through days, weeks or months (a
  calendar's heading). `value`/`change`, `label`, `start`/`end` (a span shown filled: the week the page shows),
  `min`, `max`, `marks`; event `month` (the month the calendar shows, at opening and as it moves: load its marks then).
- `firstDay` (date, range, day): the week's first day, 0 (Sunday) to 6, for a page whose weeks start on a day of their
  own (a calendar of Monday weeks in an American English page); the language's otherwise.
- `<alloy-month>`: a year of months in a popover. `value`/`change`, `min`, `max`.

`marks` (date, range, day) is a list of days (one dot each) or days with colours (`{ '2026-11-12': ['#c33', '#3a3'] }`:
up to three dots in those colours). The pickers with a button (range, day, month) take `size: 'sm'`, or a button of
the page's own in the slot `button` (an icon in a toolbar, a heading): the component opens its popover from it and
keeps its `aria-expanded` and `aria-haspopup`; the page gives it its look and its accessible name.

Keys in a calendar: the arrows by a day or a week, PageUp/PageDown by a month (Shift: a year), Home/End to the week's
ends, Enter picks, Escape closes; Alt+ArrowDown in the date field opens it. Each picker takes `text` for its words.

## `<alloy-drop>`

```html
<alloy-drop data-sn-with="{ ghost: dragged.length > 1 ? dragged.length + ' messages' : '' }"
            data-sn-on-lift="dragged = marked.includes($event.detail) ? marked : [$event.detail]"
            data-sn-on-move="moveTo(dragged, $event.detail.target)" data-sn-on-cancel="dragged = []">
  <nav>… <button data-al-drop="Archive" data-sn-attr="{ 'aria-disabled': here === 'Archive' ? 'true' : null }">Archive</button> …</nav>
  <ul>… <li data-al-drag="42">…</li> …</ul>
</alloy-drop>
```

Items dragged onto targets anywhere in its content. It lays nothing out (`display: contents`): the page marks what
may be dragged (`data-al-drag="<key>"`) and where it may go (`data-al-drop="<key>"`; `aria-disabled="true"` refuses
the item being dragged, which the page knows from `lift`). A mouse drags after 5 px; a touch or pen after a press held
still for 400 ms (a swipe before that scrolls, a tap still taps), and the click that ends a mouse drag does not reach
the item. While dragging, the item carries temper's `data-tm-lifted`, the target under the pointer
`data-tm-drop="inside"`, a scrolling box scrolls near its edges, and `ghost` (a label, none when empty) follows the
pointer. Events: `lift` (the key), `move` (`{ key, target }`), `cancel` (Escape, a drop elsewhere or on a refused
target). With keys a drag is the slow way: offer the same move as a command ("Move to…"). `disabled`: no drags.

## `<alloy-palette>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/palette-dark.png">
  <img src="docs/screenshots/palette-light.png" width="608" alt="The command palette: a search field and the page's commands, grouped, with a shortcut">
</picture>

```html
<alloy-palette data-sn-with="{ label: 'Commands' }"></alloy-palette>
```

Ctrl+K (⌘K on a Mac) or its button opens it. With no setup it lists the page's own navigation (`nav a[href]`) and
buttons with a shortcut (`data-shortcut`, `aria-keyshortcuts`), as they are when it opens. A page adds its own
`commands`: a list, or a resource that reads the text typed, which `query` gives (`''` when it closes):

```html
<sn-resource name="found" src="/api/search/commands?q={q}" when="q" type="PaletteCommand[]"></sn-resource>

<alloy-palette data-sn-with="{ label: 'Commands', commands: found, loading: $meta.found.loading }"
               data-sn-on-query="q = $event.detail" data-sn-debounce-query="200"></alloy-palette>
```

A command is `{ id, label, href?, group?, keywords?, shortcut? }` (`PaletteCommand`). Both kinds together are one
expression: `commands: [...own, ...found]`.

Typing ranks them (every word must match: at the start, at a word's start, inside, or as an abbreviation; accents
ignored); an empty field shows the recent picks first. Picking one follows its link, clicks the page's button, or emits
`pick` for a page's own command. Keys: the arrows through the list, Enter, Escape. `keys: false` turns the shortcut off.

**From 0.2:** `src` is gone (the resource above does its work), and so is `text.results`: give the server's commands a
`group`. Their ids no longer get a `remote:` prefix in `pick`.

## `<alloy-combobox>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/combobox-dark.png">
  <img src="docs/screenshots/combobox-light.png" width="302" alt="A text field with six people suggested under it, the second one marked">
</picture>

```html
<sn-resource name="names" src="/api/people/names?q={q}" when="q" type="string[]"></sn-resource>

<alloy-combobox data-sn-model="task.assignee" data-sn-with="{ items: names, label: 'Assignee' }"
                data-sn-on-query="q = $event.detail" data-sn-debounce-query="200"></alloy-combobox>
```

A text field and the suggestions for what is typed in it. The value is the text: a suggestion completes it, and any
other text is as good. The component asks no server: `query` says what to look for (`''` once the list closes), and
`items` is the page's answer. That is a resource that reads the text, as above, a filter over a list the page has, or
both together; the resource brings its cache, types and `select`, and drops late answers.

A page that wants its own field (an `id` for a `<label for>`, a `type`, `required`) puts it in the slot `field`, with
`data-sn-options` and its own model. Here a pick fills two fields from contacts the page has:

```html
<alloy-combobox data-sn-with="{ items: contactsLike(contacts, q), keyOf: (c) => c.id, nameOf: (c) => c.name }"
                data-sn-on-query="q = $event.detail" data-sn-on-pick="guest.email = $event.detail.email">
  <input slot="field" id="guest" data-sn-model="guest.name" data-sn-options>
</alloy-combobox>
```

| | |
| --- | --- |
| `items` | the suggestions for the text searched |
| `nameOf`, `keyOf` | an item's text (default: the item, a string) and its key (default: its place in the list) |
| `value` / event `change` | the text, for `data-sn-model`, of the component's own field; `label`, `placeholder` are that field's |
| `text` | the words (`ComboboxText`) |
| slot `field`, slot `item` | the page's own field; a row: `$slot.item`, `$slot.index` |
| event `query` | the field's text at every keystroke, `''` when the list closes. `data-sn-debounce-query` waits for a pause: use it when a request follows |
| event `pick` | the item chosen; cancelable: prevented, the field is left for the page to change (an address list: `to = withAddress(to, $event.detail)`) |

A failed request leaves a resource's last data in place; `items: $meta.names.error ? [] : names` shows none then.

Keys: ArrowDown opens the list (in a textarea with Alt) and the arrows move through it, Enter picks, Tab picks the
marked item or the only one, Escape closes. A pick reaches the page as typing does (an `input` event). The number of
suggestions is announced.

## `<alloy-multiselect>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/multiselect-dark.png">
  <img src="docs/screenshots/multiselect-light.png" width="576" alt="A field with the chips Design and Bug, and the list of labels open under it, the two picked ones checked">
</picture>

```html
<sn-resource name="labels" src="/api/labels" key="id" type="Label[]"></sn-resource>

<alloy-multiselect data-sn-model="task.labels"
                   data-sn-with="{ items: labels, keyOf: (l) => l.id, nameOf: (l) => l.name, label: 'Labels' }"></alloy-multiselect>
```

The value is the picked options' keys, in the order they were picked. Typing narrows the list to the names that hold
every word (case and accents ignored), and the list stays open for the next pick. To save each pick, put the action on
the tag: `data-sn-put="/api/tasks/{task.id}/labels" data-sn-trigger="change" data-sn-body="{ labels: $event.detail }"`.

| | |
| --- | --- |
| `items` | every option, a list or a resource: the chips find their names in it |
| `keyOf`, `nameOf` | an option's key and name (default: the item, a string) |
| `value` / event `change` | the keys, for `data-sn-model` |
| `label`, `placeholder`, `disabled` | the field's; a `<label>` around the tag names it too |
| `text` | the words (`MultiselectText`) |
| slot `item` | an option: `$slot.item`, `$slot.selected` |

Keys: ArrowDown opens the list and the arrows move through it, Enter picks the marked option (with a text typed, the
first one) or takes it out again, Backspace in an empty field takes out the last chip, Escape closes, Tab leaves.

## `<alloy-tabs>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/tabs-dark.png">
  <img src="docs/screenshots/tabs-light.png" width="900" alt="Three tabs, General, Members and Danger zone, with the General panel under them">
</picture>

```html
<alloy-tabs data-sn-with="{ items: [{ key: 'general', name: 'General' }, { key: 'keys', name: 'Keys' }],
                            keyOf: (t) => t.key, nameOf: (t) => t.name, label: 'Settings', value: $url.tab }"
            data-sn-on-pick="navigate('?tab=' + $event.detail)">
  <template slot="panel" data-sn-if="$slot.key === 'general'"><general-settings></general-settings></template>
  <template data-sn-else><key-settings></key-settings></template>
</alloy-tabs>
```

Here the selected tab is in the URL, so Back and a shared link work. `data-sn-model="tab"` keeps it in the page's state,
and with neither the component keeps it. The first tab is selected when the value names none.

| | |
| --- | --- |
| `items`, `keyOf`, `nameOf` | the tabs, a list or a resource; a tab's key and name (default: the item, a string) |
| `label` | the tab list's accessible name |
| `value` / event `change` | the selected tab's key, for `data-sn-model` |
| event `pick` | the key of the tab the user selected, for a page that writes it elsewhere |
| slot `panel` | a tab's content: `$slot.item`, `$slot.key`, `$slot.selected` |
| slot `tab` | a tab's face, with the same values |

Every panel is rendered and all but one are hidden, so a hidden panel keeps what was typed in it. Content that should
exist only while its tab is selected goes in a `data-sn-if="$slot.selected"`. Use `pick`, not a `change` handler: that
one would also hear the fields in the panels. Tabs inside a panel of tabs with a `pick` handler need
`data-sn-on-pick="$event.preventDefault()"`, or the outer handler hears theirs. Keys: ArrowLeft and ArrowRight
(round at the ends), Home, End.

## `<alloy-upload>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/upload-dark.png">
  <img src="docs/screenshots/upload-light.png" width="576" alt="Five files under a drop area: two uploaded, one refused with a button to send it again, one being sent, one waiting">
</picture>

```html
<main data-sn-state="{ sending: /** @type {Upload[]} */ ([]) }">
  <alloy-upload data-sn-with="{ items: sending, label: 'Attachments', multiple: true, maxSize: 10485760 }"
                data-sn-on-add="sending = alloy.queued(sending, $event.detail)"
                data-sn-post="/api/files" data-sn-trigger="add"
                data-sn-body="alloy.formData({ file: $event.detail.file })"
                data-sn-then="sending = alloy.sent(sending); upsert(files, $result)"
                data-sn-catch="sending = alloy.sent(sending, $error.message)"
                data-sn-on-remove="sending = sending.filter((u) => u.key !== $event.detail.key)"></alloy-upload>
</main>
```

Files chosen or dropped. The component sends nothing: it emits `add` once per file, and the action on the tag sends it as
`multipart/form-data`. sinter queues an action's requests, so the files go one after another, and the count over them
("2 of 5 uploaded") is the progress. A failed file can be sent again (another `add`).

| | |
| --- | --- |
| `items` | the files and their states (`Upload[]`), kept by the page with the helpers below |
| `label` | the group's accessible name |
| `accept`, `multiple` | as on `<input type="file">`; `accept` holds for a drop too |
| `maxSize` | in bytes; a file that is refused is named in an alert and not emitted |
| `disabled`, `text` | no files taken; the words (`UploadText`) |
| event `add` | an `Upload` to send: `{ key, name, size, file }` |
| event `remove` | the `Upload` whose row's remove button was pressed (sent or failed) |

Helpers: `alloy.queued(list, item)` adds a file to send, `alloy.sent(list)` and `alloy.sent(list, error)` settle the one
being sent, `alloy.formData(fields)` makes the body. "The one being sent" is the first file without a result, so leave
the action's `data-sn-concurrency` as it is and a file on its way in the list.

**How much of a file is sent.** Without more, the bar of the file being sent only moves. It fills once the app adds
alloy's request middleware to its sinter config, last in the list:

```ts
// src/sinter.config.ts
import { configure } from '@tiaforge-ui/sinter';
import { uploadProgress } from '@tiavision/sinter-alloy';

configure({ request: [uploadProgress()] });
```

The page stays as it is. Such an upload also fails only after 30 seconds without movement; without the middleware sinter
0.25 ends every request after 30 seconds, so a large file on a slow connection fails with "request timed out".

With sinter 0.25 it has a cost: that version sends the first requests of a page early only when it can read that no middleware changes them, and
it cannot read one from a package. With `uploadProgress()` they wait for the page's script, about one round trip later,
on every page of the app; not those of an API with a `token`, and nothing changes where the config already has `header()`
or a middleware that changes requests. To another origin, the browser asks the server first (a CORS preflight).

A page that knows the amount itself puts a `progress` (0 to 1) on the file. A file on its way cannot be cancelled
([docs/DESIGN.md](docs/DESIGN.md), S18).

Inside a `<form>` the component's file input is not one of the form's fields: the form still sends JSON.

## `<alloy-virtual>`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/virtual-dark.png">
  <img src="docs/screenshots/virtual-light.png" width="900" alt="A long list of contacts, rows 244 to 250 of 5,000">
</picture>

```html
<sn-resource name="contacts" src="/contacts" key="id" paginate="{ append: { after: $item.id }, size: 100 }"></sn-resource>
<alloy-virtual data-sn-with="{ items: contacts, keyOf: (c) => c.id, label: 'Contacts', total: $meta.contacts.total }"
               data-sn-on-end="page(contacts, 'next')">
  <contact-row slot="item" data-sn-with="{ contact: $slot.item }"></contact-row>
</alloy-virtual>
```

It renders only the rows in view (and a few around them) between two spacers sized from the rows' measured heights,
so the scrollbar is right, and keeps the first row in view where it was when rows change height or the list grows.
Paging is sinter's: a resource in `append` mode is the list, and `end` (the view reached the last loaded row) is
answered with `page(list, 'next')`. It is the scrolling box: give it a height. Before reaching for it, try temper's
`data-tm-lazy` (CSS only, every row stays in the page): it is enough up to a few thousand rows.

## The package

```
sinter/
  components/alloy-sortable.html   markup, contract, scoped styles (tokens only)
  components/alloy-sortable.ts     the script: pointer and keyboard, writes only its state
  components/alloy-board.html/.ts  the board, the same way
  components/alloy-split.html/.ts  the split panes
  split.ts                         the split's decisions, pure
  components/alloy-date, -range, -month (.html/.ts), internal/alloy-calendar (the day grid)
  calendar.ts                      dates, grids, names, parsing and keys, pure
  popover.ts                       the pickers' popovers, opened from their button
  components/alloy-palette.html/.ts, palette.ts (ranking, the page's own commands)
  components/alloy-combobox.html/.ts
  components/alloy-multiselect.html/.ts, multiselect.ts (the options for a text)
  components/alloy-tabs.html/.ts, tabs.ts (the keys)
  components/alloy-upload.html/.ts, upload.ts (the list of files, the body, `accept`),
                                   progress.ts (`uploadProgress()`: how much of a file is sent)
  components/alloy-virtual.html/.ts, virtual.ts (the window)
  board.ts                         the board's state machine, pure
  sortable.ts                      the state machine, pure
  order.ts                         the helpers, pure
  sinter.helpers.ts, sinter.types.ts, index.ts
fixtures/                          pages for `sinter check` and the browser tests
preview/                           the preview page (`npm run preview:build`), on GitHub Pages
scripts/screenshots.mjs            the README's screenshots from the preview (`npm run screenshots`)
test/                              unit tests, `sinter check`, render tests with the real script, browser tests
                                   (Chromium by default; `BROWSER=firefox` or `webkit`; CI runs all three)
docs/DESIGN.md                     the design of the whole library
```

```sh
npm install
npx sinter check --strict
npm run typecheck
npm test
```

## Releasing

From GitHub: Actions → Release → Run workflow on `main`, with a version such as `0.2.0` (`0.2.0-rc.1` is a
pre-release, published under npm's `next` tag). The workflow (`.github/workflows/release.yml`) runs CI in all three
engines, commits "Release v<version>" on `main` with the version in `package.json` and its lockfile, tags it, publishes
to npm with provenance and makes the GitHub release. Pull `main` afterwards. When the publish fails after the tag was
pushed (npm refused it), run it again with the same version: it publishes the tagged commit.

It publishes through npm's trusted publishing (OIDC, no token stored in GitHub), which npm lets a package set up only
once the package exists. So the first version is published by hand, once:

```sh
git checkout main && git pull && npm ci && npm test
npm login
npm publish --access public
git tag v0.1.0 && git push origin v0.1.0
```

then on npmjs.com, the package's Settings → Trusted publishing → GitHub Actions: organization `tiavision`, repository
`sinter-alloy`, workflow `release.yml`, environment `release`. Every later version goes through the workflow.

## License

MIT

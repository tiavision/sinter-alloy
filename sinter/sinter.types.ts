// The types alloy's components name in their props and events. An app names them in its own
// declarations by re-exporting them from its src/sinter.types.ts:
// `export type { Move, SortableText } from '@tiavision/sinter-alloy'`.

/**
 * One item moved within an <alloy-sortable>: the `move` event's detail.
 *
 * `from` and `to` are indexes in the list as it was when the move started: the item at `from` is now
 * at `to` (so `to` counts the list without the item, as `Array.prototype.splice` would put it back).
 * `after` and `before` are the keys of its new neighbours, `null` at an end: an API that takes
 * "put it after X" needs nothing else.
 */
export interface Move {
  key: string;
  from: number;
  to: number;
  after: string | null;
  before: string | null;
  /** how the move was made: a pointer drag, or the keyboard */
  via: 'pointer' | 'keyboard';
}

/**
 * The words <alloy-sortable> says: the handle's label and description, and what the live region
 * announces while an item is moved. English by default; an app in another language passes its own
 * messages. `name` is the item's name (`nameOf`), `position` counts from 1.
 */
export interface SortableText {
  /** the handle's accessible name: "Move Work" */
  handle: (name: string) => string;
  /** the handle's description: how to move with the keyboard */
  instructions: string;
  lifted: (name: string, position: number, total: number) => string;
  moved: (name: string, position: number, total: number) => string;
  dropped: (name: string, position: number, total: number) => string;
  cancelled: (name: string, position: number) => string;
}

/**
 * One card moved on an <alloy-board>: the `move` event's detail. `from` is its index in its old column, `to` its index
 * in the new one (counted without it); `after` and `before` are its new neighbours' keys in that column.
 */
export interface BoardMove extends Move {
  fromGroup: string;
  toGroup: string;
}

/** The words <alloy-board> says; `list` is the column's name, `position` counts from 1 within it. */
export interface BoardText {
  handle: (name: string) => string;
  instructions: string;
  lifted: (name: string, list: string, position: number, total: number) => string;
  moved: (name: string, list: string, position: number, total: number) => string;
  dropped: (name: string, list: string, position: number, total: number) => string;
  cancelled: (name: string, list: string, position: number) => string;
}

/** A day of a calendar grid (alloy-date, alloy-range). */
export interface CalendarDay {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** A weekday's names, in the page's language. */
export interface WeekdayName {
  short: string;
  long: string;
}

/** The words of <alloy-date>: its button, the month buttons, a typed date that is not one. */
export interface DateText {
  open: string;
  prev: string;
  next: string;
  invalid: string;
}

/** The words of <alloy-range>: its button with no range, the presets, the month buttons, the hint while picking. */
export interface RangeText {
  placeholder: string;
  /** before the start of a range with no end: "From" 10 Nov 2026 */
  from: string;
  /** before the end of a range with no start: "Until" 16 Nov 2026 */
  until: string;
  prev: string;
  next: string;
  pickEnd: string;
  clear: string;
  last7: string;
  last30: string;
  month: string;
  lastMonth: string;
}

/** A range: two ISO dates, `''` for none. */
export interface DateRange {
  start: string;
  end: string;
}

/** The words of <alloy-day>: its default button with no day, the month buttons. */
export interface DayText {
  placeholder: string;
  prev: string;
  next: string;
}

/** The words of <alloy-month>. */
export interface MonthText {
  open: string;
  prev: string;
  next: string;
}

/**
 * A command of <alloy-palette>: what it lists and runs. `href`: a link it follows (sinter's navigate()); without one,
 * picking it emits `pick` for the page. `group` titles it ("Go to", "Actions", a search's kinds).
 */
export interface PaletteCommand {
  id: string;
  label: string;
  group?: string;
  keywords?: string;
  href?: string;
  /** shown as keys, e.g. "R" or "Ctrl+K" */
  shortcut?: string;
}

/** The words of <alloy-palette>. */
export interface PaletteText {
  open: string;
  placeholder: string;
  empty: string;
  recent: string;
  pages: string;
  actions: string;
}

/** <alloy-drop>'s `move`: the dragged item's key and the target's. */
export interface DropMove {
  key: string;
  target: string;
}

/** The words of <alloy-combobox>. */
export interface ComboboxText {
  /** the list's accessible name, without a `label` */
  list: string;
  /** announced when suggestions are shown: "3 suggestions" */
  count: (n: number) => string;
}

/** The words of <alloy-multiselect>. */
export interface MultiselectText {
  /** the list's accessible name, without a `label` */
  list: string;
  /** a picked option's button: "Remove Bug" */
  remove: (name: string) => string;
  /** shown when no option matches the text */
  empty: string;
  /** announced as the text narrows the list: "3 options" */
  count: (n: number) => string;
}

/**
 * A file of <alloy-upload>, picked or dropped: the detail of its `add` and `remove` events, and an entry of the list
 * the page keeps with `alloy.queued()` and `alloy.sent()`. Without `done` or `error` it is still to be sent.
 */
export interface Upload {
  /** unique in the page */
  key: string;
  name: string;
  /** in bytes */
  size: number;
  file: File;
  /** the part sent, 0 to 1, where the page knows it; without it the bar only says that the file is being sent */
  progress?: number;
  done?: boolean;
  /** why it was not sent, in words */
  error?: string;
}

/** The words of <alloy-upload>. */
export interface UploadText {
  choose: string;
  /** beside the button: files can be dropped here */
  drop: string;
  waiting: string;
  sending: string;
  done: string;
  retry: (name: string) => string;
  remove: (name: string) => string;
  /** shown over the files and announced: "2 of 5 uploaded" */
  count: (done: number, total: number) => string;
  /** a file larger than `maxSize`; `max` is the limit in words ("10 MB") */
  tooLarge: (name: string, max: string) => string;
  /** a file `accept` does not take */
  wrongType: (name: string) => string;
}

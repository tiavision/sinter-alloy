# Changelog

## Unreleased

### Changed

- `<alloy-multiselect>` no longer sets temper's derived token `--tm-tone-ink`, which had no effect. It looks the same.

## 0.4.0

### Breaking

- It needs `@tiaforge-ui/sinter` 0.26 or later. No markup changes.

### Added

- `<alloy-multiselect>`: several options of a list, as chips in the field.
- `<alloy-tabs>`: tabs and their panels; the selected one kept by the component, the page's state or the URL.
- `<alloy-upload>`: files chosen or dropped, sent one after another by the page's action, each with its state.
- `uploadProgress()`, a request middleware for the app's sinter config: the bar of the file being sent shows how much of it
  is sent, and the upload fails once nothing has moved for 30 seconds ([README](README.md#alloy-upload)).
- Helpers `alloy.queued`, `alloy.sent` and `alloy.formData` for it.

## 0.3.0

### Breaking

- `<alloy-sortable>` and `<alloy-board>` no longer save themselves. The props `resource`, `save` and `field`, the event
  `sort-error` and `text.failed` are gone: the page saves a `move` with an action on the component's tag
  (`data-sn-put`, `data-sn-trigger="move"`, `data-sn-body`, `data-sn-optimistic`, `data-sn-catch`). The README's
  sections on both show the markup.
- `<alloy-palette>` no longer requests its server's commands. `src` and `text.results` are gone: a resource of the page
  reads the text the `query` event gives and is passed as `commands`.
- It needs `@tiaforge-ui/sinter` 0.23 or later.

### Added

- `<alloy-combobox>`: a text field with suggestions from a resource, a filter over a list, or both.
- `alloy.keysAfter` places the item by its new neighbours' keys, so the list may hold more than the rows shown.

### Fixed

- `<alloy-virtual>`: when its script runs before the page's stylesheets are there, it no longer renders every loaded
  row and asks for the next page.
- `<alloy-palette>`: closed and opened again at once, it says "Nothing found" and asks for commands as usual.

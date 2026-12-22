# Changelog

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

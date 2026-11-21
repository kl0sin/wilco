import { Directive, input } from '@angular/core';

/** The link of a `.wl-row` that holds more than its name (docs/design/design-system.md 5.2): it wraps the name alone, so its accessible name is the name it shows (WCAG 2.5.3), and it stretches over the whole row, so the whole row takes the click, the hover and the focus ring (`.wl-row-link` in list.css). The rest of the row describes it: `details` are the ids of those elements. */
@Directive({
  selector: 'a[appListRow]',
  host: {
    class: 'wl-row-link',
    '[attr.aria-describedby]': 'details() || null',
  },
})
export class ListRow {
  /** The ids of the elements that describe the row, separated by spaces. */
  readonly details = input<string>();
}

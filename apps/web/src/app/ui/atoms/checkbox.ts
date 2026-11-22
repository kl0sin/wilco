import { Directive, input } from '@angular/core';

/** The system's checkbox on a native `input type="checkbox"` that stays itself (checked, disabled, Space, the form's own submit); its CSS is `checkbox.css`. It is named by a `<label>` around it or pointing at it, and that label is its 24 px target: the box itself is 16 px (controls mockup). `unavailable`: not to be changed now (another command of the page is on its way) but kept in the tab order with its focus, as the button atom's: `aria-disabled`, the disabled look, and clicks (Space included) swallowed before they toggle it. `describedBy`: the id of the words that describe it (its group's error line), so a page never writes `aria-describedby` by hand. */
@Directive({
  selector: 'input[type=checkbox][appCheckbox]',
  host: {
    class: 'wl-checkbox',
    '[attr.aria-disabled]': "unavailable() ? 'true' : null",
    '[attr.aria-describedby]': 'describedBy()',
    '(click)': 'swallow($event)',
  },
})
export class CheckboxDirective {
  readonly unavailable = input(false);
  readonly describedBy = input<string | null>(null);

  protected swallow(event: Event): void {
    if (this.unavailable()) event.preventDefault();
  }
}

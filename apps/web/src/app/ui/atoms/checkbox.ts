import { Directive } from '@angular/core';

/** The system's checkbox on a native `input type="checkbox"` that stays itself (checked, disabled, Space, the form's own submit); its CSS is `checkbox.css`. It is named by a `<label>` around it or pointing at it, and that label is its 24 px target: the box itself is 16 px (controls mockup). */
@Directive({
  selector: 'input[type=checkbox][appCheckbox]',
  host: { class: 'wl-checkbox' },
})
export class CheckboxDirective {}

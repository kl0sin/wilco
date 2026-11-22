import { Directive, input } from '@angular/core';

/** The system's radio on a native `input type="radio"` that stays itself (checked, the group's arrow keys, the form's own submit); its CSS is `radio.css`, which also holds the dot a tile draws for a radio it stretches over itself (`app-radio-tile`) and the selection tile both choices share. It is named by a `<label>` around it, which is its target: the dot itself is 16 px (new-project and connect mockups). `describedBy`: the id of the words that describe it (its group's error line), so a page never writes `aria-describedby` by hand. */
@Directive({
  selector: 'input[type=radio][appRadio]',
  host: { class: 'wl-radio', '[attr.aria-describedby]': 'describedBy()' },
})
export class RadioDirective {
  readonly describedBy = input<string | null>(null);
}

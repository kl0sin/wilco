import { Directive, input } from '@angular/core';

/** `default`: an underlined text link or text button; `quiet`: the crumb and Cancel, in the second text colour. */
export type LinkTone = 'default' | 'quiet';

/** The text link look on a native `a` or `button`; its CSS is `link.css`. At least 24 px high, for WCAG 2.5.8. */
@Directive({
  selector: 'a[appLink], button[appLink]',
  host: {
    class: 'wl-link',
    '[class.wl-link--quiet]': "tone() === 'quiet'",
  },
})
export class LinkDirective {
  readonly tone = input<LinkTone>('default');
}

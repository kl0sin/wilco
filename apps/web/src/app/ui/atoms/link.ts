import { Directive, input } from '@angular/core';

/** `default`: an underlined text link or text button; `quiet`: Cancel, in the second text colour; `crumb`: the way back above a page heading, quiet and underlined only on hover (new-project mockup). */
export type LinkTone = 'default' | 'quiet' | 'crumb';

/** The text link look on a native `a` or `button`; its CSS is `link.css`. At least 24 px high, for WCAG 2.5.8. */
@Directive({
  selector: 'a[appLink], button[appLink]',
  host: {
    class: 'wl-link',
    '[class.wl-link--quiet]': "tone() !== 'default'",
    '[class.wl-link--crumb]': "tone() === 'crumb'",
  },
})
export class LinkDirective {
  readonly tone = input<LinkTone>('default');
}

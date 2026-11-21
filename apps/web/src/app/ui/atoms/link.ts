import { Directive, input } from '@angular/core';

/** `default`: an underlined text link or text button; `quiet`: Cancel, in the second text colour; `crumb`: the way back above a page heading, quiet and underlined only on hover (new-project mockup); `danger`: a text button whose verb destroys something, in the danger colour (controls mockup). */
export type LinkTone = 'default' | 'quiet' | 'crumb' | 'danger';

/** The text link look on a native `a` or `button`; its CSS is `link.css`. At least 24 px high, for WCAG 2.5.8. */
@Directive({
  selector: 'a[appLink], button[appLink]',
  host: {
    class: 'wl-link',
    '[class.wl-link--quiet]': "tone() === 'quiet' || tone() === 'crumb'",
    '[class.wl-link--crumb]': "tone() === 'crumb'",
    '[class.wl-link--danger]': "tone() === 'danger'",
  },
})
export class LinkDirective {
  readonly tone = input<LinkTone>('default');
}

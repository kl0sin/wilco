import { InjectionToken, type Signal } from '@angular/core';

/** The help of the screen on show, for the page header's quiet help button (help prototype, recommendation 8): `title` is its guide page's title, null where the screen has none (no button then); `expanded` is whether its pane is open beside the page, null where the button opens the page instead (under 900 px); `toggle` opens or closes it from the button. Provided by the app (the help feature), so the header imports nothing of it. */
export interface PageHelp {
  readonly title: Signal<string | null>;
  readonly expanded: Signal<boolean | null>;
  toggle(button: HTMLElement): void;
}

export const PAGE_HELP = new InjectionToken<PageHelp>('PAGE_HELP');

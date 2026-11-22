import type { ConnectedPosition } from '@angular/cdk/overlay';
import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Under the trigger, aligned to its end; above it when there is no room below (the user menu, a row's "More"). */
export const MENU_POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
];

/** The same, aligned to the trigger's start: a trigger at the start of a bar (the project switcher). */
export const MENU_POSITIONS_START: ConnectedPosition[] = MENU_POSITIONS.map((position) => ({
  ...position,
  originX: 'start',
  overlayX: 'start',
}));

/** The look of a CDK menu's panel (controls-m6 mockup frame 04; docs/design/design-system.md 5.5 Menu panel): put on the element that carries `cdkMenu`, which keeps the role and the keyboard, or on a wrapper around it when the panel holds more than the menu (the issue's status: a "Move to" heading outside the `menu` role that names it). Its CSS is `menu.css`. */
@Directive({ selector: '[appMenuPanel]', host: { class: 'wl-menu-panel' } })
export class MenuPanel {}

/** The look of one item of a menu panel, on the element that carries `cdkMenuItem`, `cdkMenuItemRadio` or `cdkMenuItemCheckbox`. `danger` paints a destructive item in the danger colour; its text is the verb that says so ("Disable Piotr…"). */
@Directive({
  selector: '[appMenuItem]',
  host: { class: 'wl-menu-item', '[class.wl-menu-item--danger]': "tone() === 'danger'" },
})
export class MenuItem {
  readonly tone = input<'default' | 'danger'>('default');
}

/** The keys with which a CDK menu trigger opens its menu. */
const OPENING_KEYS = new Set(['Enter', ' ', 'ArrowDown', 'ArrowUp']);

/** Keeps a menu trigger from opening its menu while `appMenuHeld` is true (another command of the page runs), with the menu still bound. Unbinding it instead (`[cdkMenuTriggerFor]="held ? null : menu"`) drops `aria-expanded` but leaves CDK's `aria-controls` naming a menu that is gone once it was opened, which axe refuses (`aria-valid-attr-value`); bound, the trigger says `aria-expanded="false"`. Swallows the click and the keys that open a menu, in the capture phase, before CDK's own listeners; the trigger keeps its focus. Its look while held is the caller's (the button atom's `unavailable`). */
@Directive({ selector: '[appMenuHeld]' })
export class MenuHeld {
  readonly held = input(false, { alias: 'appMenuHeld' });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const swallow = (event: Event) => {
      if (!this.held()) return;
      if (event instanceof KeyboardEvent && !OPENING_KEYS.has(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    host.addEventListener('click', swallow, { capture: true });
    host.addEventListener('keydown', swallow, { capture: true });
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('click', swallow, { capture: true });
      host.removeEventListener('keydown', swallow, { capture: true });
    });
  }
}

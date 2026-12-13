import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemCheckbox,
  CdkMenuItemRadio,
  MENU_STACK,
  type MenuStack,
} from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  Directive,
  Injector,
  ElementRef,
  type TemplateRef,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { Icon } from '../atoms/icon';
import { MenuItem, MenuPanel } from '../atoms/menu';
import { SearchField } from '../atoms/search-field';

/** One choice of a filter: its value in the URL's spelling, the words shown, and an optional glyph drawn before them (a status's, a person's face), rendered with the option as its context (`let-option`), so one template serves every option. */
export interface FilterOption {
  value: string;
  label: string;
  glyph?: TemplateRef<unknown>;
}

let menus = 0;

/** The search field of an open menu sits beside the menu, not in it: CDK closes the menu when focus leaves every menu of its stack, so the field tells the stack that focus is still at home. It takes the focus once the menu has opened, and what was typed is forgotten when the menu closes. */
@Directive({
  selector: '[appMenuSearch]',
  exportAs: 'appMenuSearch',
  host: { '(focusin)': 'stack.setHasFocus(true)', '(focusout)': 'stack.setHasFocus(false)' },
})
class MenuSearch {
  protected readonly stack = inject<MenuStack>(MENU_STACK);
  private readonly field = inject(SearchField);

  constructor() {
    const menu = inject(FilterMenu);
    afterNextRender(() => this.field.focus());
    inject(DestroyRef).onDestroy(() => menu.query.set(''));
  }

  /** Escape on an empty field: the menu closes and focus returns to its pill. */
  close(): void {
    this.stack.closeAll({ focusParentTrigger: true });
  }
}

/** A checkbox item that toggles and keeps its menu open, for the click, Enter and Space alike: CDK's checkbox item closes the menu on a click and on Enter, and on a native button Space sends a click too. Caught in the capture phase, before CDK's own listeners on the same element. */
@Directive({ selector: '[appToggleItem]' })
class ToggleItem {
  readonly toggled = output<void>({ alias: 'appToggleItem' });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const toggle = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.toggled.emit();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') toggle(event);
    };
    host.addEventListener('click', toggle, { capture: true });
    host.addEventListener('keydown', key, { capture: true });
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('click', toggle, { capture: true });
      host.removeEventListener('keydown', key, { capture: true });
    });
  }
}

/** A menu of checkbox items for one filter (controls-m6 mockup frame 05; docs/design/design-system.md 5.5 Multi-select menu). It renders nothing where it stands: the page passes `menu()` to the pill that opens it (`app-filter-pill`, milestone 6 decision 13). Space and Enter toggle an item and leave the menu open; Escape closes it and focus returns to the pill. `searchable` puts a search field above the menu, a sibling of `role="menu"` and never inside it: typing filters the items without moving focus, Arrow Down goes into them, Escape clears it and then closes. A value from the URL that no option names is listed, checked, as "<value> (not found)", and unchecking it takes it away. `single` makes it a menu of radio items for a filter that takes one value. */
@Component({
  selector: 'app-filter-menu',
  imports: [
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemCheckbox,
    CdkMenuItemRadio,
    Icon,
    NgTemplateOutlet,
    MenuItem,
    MenuPanel,
    SearchField,
    MenuSearch,
    ToggleItem,
  ],
  template: `
    <ng-template #menu>
      <div appMenuPanel class="panel">
        @if (searchable()) {
          <app-search-field
            appMenuSearch
            #search="appMenuSearch"
            size="md"
            [label]="searchLabel() ?? label()"
            [(value)]="query"
            (keydown)="searchKey($event, list, search)"
          />
        }
        <div
          cdkMenu
          #list="cdkMenu"
          class="items"
          [id]="menuId"
          [attr.aria-label]="label()"
          [hidden]="!any()"
        >
          @for (option of shown(); track option.value) {
            @if (single()) {
              <button
                type="button"
                cdkMenuItemRadio
                appMenuItem
                [cdkMenuItemChecked]="checked().has(option.value)"
                (cdkMenuItemTriggered)="values.set([option.value])"
              >
                <span>{{ option.label }}</span>
              </button>
            } @else {
              <button
                type="button"
                cdkMenuItemCheckbox
                appMenuItem
                [cdkMenuItemChecked]="checked().has(option.value)"
                (appToggleItem)="toggle(option.value)"
              >
                <span
                  class="wl-checkbox"
                  [class.wl-checkbox--checked]="checked().has(option.value)"
                ></span>
                @if (option.glyph) {
                  <ng-container
                    [ngTemplateOutlet]="option.glyph"
                    [ngTemplateOutletContext]="{ $implicit: option }"
                  />
                }
                <span>{{ option.label }}</span>
              </button>
            }
          }
          @for (value of lost(); track value) {
            <button
              type="button"
              cdkMenuItemCheckbox
              appMenuItem
              [cdkMenuItemChecked]="true"
              (appToggleItem)="toggle(value)"
            >
              <span class="wl-checkbox wl-checkbox--checked"></span>
              <span i18n>{{ value }} <span class="quiet">(not found)</span></span>
            </button>
          }
          @if (clearLabel() && values().length > 0) {
            <div class="clear" cdkMenuGroup>
              <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="values.set([])">
                <app-icon name="close" [size]="10" /><span>{{ clearLabel() }}</span>
              </button>
            </div>
          }
        </div>
        @if (!any()) {
          <p class="none" role="status">{{ none() }}</p>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: contents;
    }
    /* A fixed width, so a long name wraps inside it (controls-m6 frame 04) instead of widening the panel, never wider than the viewport's gutters; a long list scrolls inside the panel under its search field, so the panel stays under its pill (the project switcher's rule). */
    .panel {
      --menu-min-width: 260px;
      --filter-menu-width: min(300px, 100vw - 2 * var(--space-16));
      --filter-menu-max-height: min(360px, 50dvh);
      inline-size: var(--filter-menu-width);
      gap: var(--space-8);
    }
    .items[hidden] {
      display: none;
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      max-block-size: var(--filter-menu-max-height);
      overflow-y: auto;
      outline: none;
    }
    .items button {
      flex-shrink: 0;
      gap: var(--space-10);
      color: var(--text);
    }
    /* A single choice's chosen item is ink, as every chosen radio item of a menu (menu.css: the theme): its words in --on-ink. */
    .items button[role='menuitemradio'][aria-checked='true'] {
      color: var(--on-ink);
    }
    .items button > * {
      flex-shrink: 0;
    }
    .items button > span:last-child {
      flex-shrink: 1;
      min-inline-size: 0;
    }
    .quiet {
      color: var(--text3);
    }
    /* Clear under a hairline, after the options. */
    .clear {
      display: flex;
      flex-direction: column;
      padding-block-start: var(--space-6);
      box-shadow: var(--divider);
    }
    .clear button {
      gap: var(--space-10);
      color: var(--text);
    }
    .none {
      margin: 0;
      padding: var(--space-6) var(--space-10);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
  `,
})
export class FilterMenu {
  /** Names the menu ("Status"). */
  readonly label = input.required<string>();
  readonly options = input.required<readonly FilterOption[]>();
  /** The checked values, in the URL's spelling, in the order they were chosen. */
  readonly values = model<readonly string[]>([]);
  readonly searchable = input(false, { transform: booleanAttribute });
  /** The search field's name and placeholder ("Find a person"); the label when not given. */
  readonly searchLabel = input<string>();
  /** The words of an item after the others that unchecks every value and closes the menu ("Clear": a custom field in the issue's Details, settings-issue-fields frame 03); none without it, or while nothing is checked. */
  readonly clearLabel = input<string>();
  /** One value at most (the sprint): radio items, the chosen one ink as every chosen radio item of a menu (the theme's), and picking one replaces the value and closes the menu, as a select does; the pill's clear button takes it away. Its options draw no glyph. */
  readonly single = input(false, { transform: booleanAttribute });
  /** Checked values no option names, listed as "(not found)". */
  readonly notFound = input<readonly string[]>([]);
  /** What the menu says while it has no option at all, as the select's `emptyLabel` ("Nothing to choose from. Add options in …"); "Nothing to choose from." when not given. */
  readonly emptyLabel = input<string>();
  readonly menu = viewChild.required<TemplateRef<unknown>>('menu');

  protected readonly menuId = `wl-filter-menu-${++menus}`;
  /** What the search field holds while the menu is open. */
  readonly query = signal('');
  protected readonly checked = computed(() => new Set(this.values()));
  private readonly matches = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    return (text: string) => !query || text.toLocaleLowerCase().includes(query);
  });
  protected readonly shown = computed(() =>
    this.options().filter((option) => this.matches()(option.label)),
  );
  /** A "(not found)" value stays listed while it is checked; unchecked, it is gone for good. */
  protected readonly lost = computed(() =>
    this.notFound().filter((value) => this.checked().has(value) && this.matches()(value)),
  );

  /** Whether the menu has an item to show: without one its `role="menu"` element is hidden (a menu with no item fails WCAG 1.3.1) and the line beside it says why. */
  protected readonly any = computed(() => this.shown().length > 0 || this.lost().length > 0);
  /** "No match for “zz”." while a search leaves nothing; `emptyLabel`, or "Nothing to choose from.", for a menu with no options at all. */
  protected readonly none = computed(() => {
    const query = this.query().trim();
    return query && this.options().length
      ? $localize`No match for “${query}:query:”.`
      : (this.emptyLabel() ?? $localize`Nothing to choose from.`);
  });

  constructor() {
    const injector = inject(Injector);
    // Said politely: the line is put in place beside the menu, and a freshly inserted status is not reliably read.
    effect(() => {
      if (!this.any() && this.query().trim()) announcePolitely(injector, this.none());
    });
  }

  protected toggle(value: string): void {
    const values = this.values();
    this.values.set(
      values.includes(value) ? values.filter((each) => each !== value) : [...values, value],
    );
  }

  protected searchKey(event: KeyboardEvent, list: CdkMenu, search: MenuSearch): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.focusFirstItem('keyboard');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (this.query()) this.query.set('');
      else search.close();
    }
  }
}

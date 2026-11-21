import { Directionality } from '@angular/cdk/bidi';
import { Component, ElementRef, computed, inject, input, model } from '@angular/core';
import { ButtonDirective } from '../atoms/button';

export interface SegmentedOption {
  value: string;
  label: string;
}

let groups = 0;

/** Tabs that switch panels (controls mockup, 28 px; docs/design/design-system.md 5.5 Segmented tabs): a `tablist` named by `label`, one `tab` per option as a small ghost button, the chosen one selected and the only one in the tab order. Arrow keys (either pair) move and choose, wrapping at the ends, and Home and End go to the first and last. The page renders one panel per option, always in the page and `hidden` unless chosen, with `tabPanelId(value)` as its id and `tabId(value)` in its `aria-labelledby`, so every tab's `aria-controls` names an element that exists. */
@Component({
  selector: 'app-segmented',
  imports: [ButtonDirective],
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="label()">
      @for (option of options(); track option.value) {
        <button
          type="button"
          role="tab"
          appButton="ghost"
          size="sm"
          [id]="tabId(option.value)"
          [attr.aria-controls]="tabPanelId(option.value)"
          [attr.aria-selected]="option.value === value()"
          [attr.tabindex]="$index === current() ? 0 : -1"
          (click)="value.set(option.value)"
          (keydown)="key($event)"
        >
          {{ option.label }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
      max-inline-size: 100%;
    }
    /* The ring around the group is the mockup's hairline; the tabs take the type and colour set here (ghost). */
    .tabs {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      padding: var(--space-2);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-hairline);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-ui);
      color: var(--text2);
    }
    /* 28 px exactly, as drawn: the small button without its block padding (a public token of the button). */
    button {
      --button-pad-block: 0;
    }
  `,
})
export class Segmented {
  /** Names the tablist ("Assistant"). */
  readonly label = input.required<string>();
  readonly options = input.required<readonly SegmentedOption[]>();
  readonly value = model.required<string>();
  private readonly base = `wl-segmented-${++groups}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dir = inject(Directionality);
  /** The tab in the tab order: the chosen one, or the first when the value is none of the options, so the list can always be reached. */
  protected readonly current = computed(() => Math.max(this.index(this.value()), 0));

  /** The id of the tab of `value`, for its panel's `aria-labelledby`. */
  tabId(value: string): string {
    return `${this.base}-tab-${this.index(value)}`;
  }

  /** The id the page gives the panel of `value`. */
  tabPanelId(value: string): string {
    return `${this.base}-panel-${this.index(value)}`;
  }

  protected key(event: KeyboardEvent): void {
    const options = this.options();
    const now = options.findIndex((option) => option.value === this.value());
    // Right and left follow the reading direction: in a right-to-left page the next tab is on the left.
    const forward = this.dir.value === 'rtl' ? -1 : 1;
    const step: Record<string, number> = {
      ArrowRight: now + forward,
      ArrowDown: now + 1,
      ArrowLeft: now - forward,
      ArrowUp: now - 1,
      Home: 0,
      End: options.length - 1,
    };
    const next = step[event.key];
    if (next === undefined || options.length === 0) return;
    event.preventDefault();
    const option = options[(next + options.length) % options.length];
    if (!option) return;
    this.value.set(option.value);
    // The tab that is chosen takes focus, so the arrows go on from it.
    this.host.querySelector<HTMLElement>(`[id="${this.tabId(option.value)}"]`)?.focus();
  }

  /** Ids from the option's place, not its value, so any value makes a valid id. */
  private index(value: string): number {
    return this.options().findIndex((option) => option.value === value);
  }
}

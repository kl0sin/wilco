import { Component, ElementRef, input, model, viewChild } from '@angular/core';
import { Icon } from './icon';
import { InputDirective } from './input';

/** `lg` is the 36 px pill above a list (people), with a clear button once there is text; `md` is the 32 px field at the top of a menu or a select's panel, which Escape clears. */
export type SearchFieldSize = 'md' | 'lg';

/** A text field that finds within a list (controls-m6 mockup frames 01, 05 and 09): a search icon at its start, its label as the accessible name and the placeholder. The part around it listens to its keys (they bubble from the field) and reads `value`. */
@Component({
  selector: 'app-search-field',
  imports: [Icon, InputDirective],
  host: { '[attr.data-size]': 'size()' },
  template: `
    <app-icon name="search" [size]="12" />
    <input
      #field
      appInput
      type="search"
      [shape]="size() === 'lg' ? 'pill' : 'field'"
      [attr.aria-label]="label()"
      [placeholder]="label()"
      [value]="value()"
      autocomplete="off"
      spellcheck="false"
      (input)="value.set(field.value)"
    />
    @if (size() === 'lg' && value()) {
      <button
        type="button"
        class="clear"
        aria-label="Clear search"
        i18n-aria-label
        (click)="clear()"
      >
        <app-icon name="close" [size]="10" />
      </button>
    }
  `,
  styles: `
    :host {
      --search-icon-start: var(--space-14);
      --search-clear-size: var(--space-24);
      position: relative;
      display: block;
      color: var(--text3);
    }
    /* The lens only: the clear button's cross sits centred in its own box. */
    :host > app-icon {
      position: absolute;
      inset-block: 0;
      inset-inline-start: var(--search-icon-start);
      align-items: center;
      pointer-events: none;
    }
    input {
      --input-pad-start: var(--space-32);
    }
    :host([data-size='lg']) input {
      --input-pad: var(--space-36);
    }
    :host([data-size='md']) {
      --search-icon-start: var(--space-10);
    }
    :host([data-size='md']) input {
      --input-height: var(--control-md);
      --input-pad: var(--space-10);
      --input-pad-start: var(--space-28);
      border-radius: var(--radius-md);
    }
    /* The browser's own clear control would be a second one. */
    input::-webkit-search-cancel-button {
      appearance: none;
    }
    .clear {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-end: var(--space-8);
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--search-clear-size);
      block-size: var(--search-clear-size);
      padding: 0;
      border: 0;
      border-radius: var(--radius-round);
      background: none;
      color: var(--text2);
      cursor: pointer;
      transform: translateY(-50%);
      transition: var(--transition-colors);
    }
    @media (hover: hover) {
      .clear:hover {
        background: var(--hover-veil);
        color: var(--text);
      }
    }
  `,
})
export class SearchField {
  /** Names the field and is its placeholder: "Find by name or email", "Find a person". */
  readonly label = input.required<string>();
  readonly value = model('');
  readonly size = input<SearchFieldSize>('lg');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  focus(): void {
    this.field().nativeElement.focus();
  }

  protected clear(): void {
    this.value.set('');
    this.focus();
  }
}

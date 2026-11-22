import {
  Component,
  ElementRef,
  Injector,
  type OnInit,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChildren,
} from '@angular/core';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';

/** At most this many resolutions on one status (decision 10; the contract's `resolutionsSchema`). */
const MOST = 20;

let editors = 0;

interface Row {
  key: number;
  text: string;
}

/** A done status's resolutions, edited in its row (settings-statuses frames 05 and 18; decision 10): each resolution a field (renamed in place) with Move up, Move down and Remove, "Add a resolution" with Add, then Save and Cancel. Nothing is sent before Save, which emits the whole list, trimmed, emptied fields left out; two alike in any case are refused here ("Each resolution once.", the second marked and focused through its form field, which says it when it has focus already). At most 20: Add is held with its reason. A move is said as the reorder list says it ("Won't do moved to position 2."). Opening puts focus on the first field (the add field when there is none); the stored list is read once, so an answer to another command never refills a draft. While the page saves (`busy`), Save spins and every other control waits, Escape included; while another command of the page runs (`held`), Save and Cancel wait. `error` is the server's sentence for the list: shown under it and said once, with focus on the first field. */
@Component({
  selector: 'app-resolutions-editor',
  imports: [ButtonDirective, FormField, Icon, InputDirective],
  host: { '(keydown.escape)': 'escape()' },
  template: `
    <form
      class="editor"
      role="group"
      novalidate
      [attr.aria-labelledby]="id"
      (submit)="$event.preventDefault(); submit()"
    >
      <p class="title" [id]="id" i18n>Resolutions of {{ name() }}</p>
      <p class="lead" i18n>
        People choose one when they move an issue to {{ name() }}. Issues keep the word they were
        closed with.
      </p>
      <ol class="rows">
        @for (row of rows(); track row.key; let index = $index, first = $first, last = $last) {
          <li class="row" [attr.data-key]="row.key">
            <app-form-field
              class="text"
              [label]="placeLabel(index)"
              hideLabel
              [error]="taken() === row.key ? once : null"
            >
              <input
                appInput
                name="resolution"
                maxlength="50"
                autocomplete="off"
                [value]="row.text"
                (input)="edit(row.key, $any($event.target).value)"
              />
            </app-form-field>
            <span class="moves">
              @if (first) {
                <span class="slot"></span>
              } @else {
                <button
                  type="button"
                  class="icon"
                  appButton="ghost"
                  size="sm"
                  [attr.data-move]="'up'"
                  [attr.aria-label]="moveLabel(row, 'up')"
                  [unavailable]="busy()"
                  (click)="move(index, -1)"
                >
                  <app-icon name="arrow-up" />
                </button>
              }
              @if (last) {
                <span class="slot"></span>
              } @else {
                <button
                  type="button"
                  class="icon"
                  appButton="ghost"
                  size="sm"
                  [attr.data-move]="'down'"
                  [attr.aria-label]="moveLabel(row, 'down')"
                  [unavailable]="busy()"
                  (click)="move(index, 1)"
                >
                  <app-icon name="arrow-down" />
                </button>
              }
              <button
                type="button"
                class="icon"
                appButton="ghost"
                size="sm"
                [attr.aria-label]="removeLabel(row)"
                [unavailable]="busy()"
                (click)="remove(index)"
              >
                <app-icon name="close" />
              </button>
            </span>
          </li>
        }
      </ol>
      @if (error(); as error) {
        <p class="wl-error" animate.enter="wl-enter">{{ error }}</p>
      }
      <div class="add">
        <app-form-field class="text" label="Add a resolution" i18n-label hideLabel>
          <input
            appInput
            name="new-resolution"
            maxlength="50"
            autocomplete="off"
            placeholder="Add a resolution"
            i18n-placeholder
            [value]="adding()"
            (input)="adding.set($any($event.target).value)"
            (keydown.enter)="$event.preventDefault(); add()"
          />
        </app-form-field>
        <button
          type="button"
          appButton
          [unavailable]="busy() || full()"
          [describedBy]="full() ? id + '-full' : null"
          (click)="add()"
        >
          <app-icon name="plus" /><ng-container i18n>Add</ng-container>
        </button>
      </div>
      @if (full()) {
        <p class="wl-hint" [id]="id + '-full'" i18n>At most 20 resolutions.</p>
      }
      <div class="actions">
        <button
          type="submit"
          appButton="ink"
          [busy]="busy()"
          [unavailable]="held()"
          busyLabel="Saving…"
          i18n-busyLabel
          i18n
        >
          Save
        </button>
        <button type="button" appButton [unavailable]="busy() || held()" (click)="escape()" i18n>
          Cancel
        </button>
      </div>
    </form>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .editor {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      margin-block-start: var(--space-10);
      padding: var(--space-16);
      border-radius: var(--radius-panel);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
    }
    .title {
      margin: 0;
      font-weight: var(--fw-semibold);
    }
    .lead {
      margin: calc(-1 * var(--space-8)) 0 0;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text2);
    }
    .rows {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .row,
    .add {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
    }
    .text {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .moves {
      --resolution-button: var(--control-sm);
      display: flex;
      flex: none;
      align-items: center;
      min-block-size: var(--control-xl);
    }
    .icon {
      --button-height: var(--resolution-button);
      --button-pad: 0;
      --button-width: var(--resolution-button);
      flex: none;
      color: var(--text2);
    }
    .slot {
      flex: none;
      inline-size: var(--resolution-button);
    }
    .add [appButton] {
      --button-height: var(--control-xl);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
      margin-block-start: var(--space-4);
    }
    @media (width < 640px) {
      .editor {
        padding: var(--space-12);
      }
      .moves {
        --resolution-button: var(--control-xxl);
      }
    }
  `,
})
export class ResolutionsEditor implements OnInit {
  /** The status's name: "Resolutions of Closed". */
  readonly name = input.required<string>();
  /** The stored list; read once, when the editor opens. */
  readonly value = input.required<readonly string[]>();
  /** The page is saving the list. */
  readonly busy = input(false);
  /** Another command of the page runs: Save and Cancel wait. */
  readonly held = input(false);
  /** The server's sentence about the list, or null. */
  readonly error = input<string | null>(null);
  readonly save = output<readonly string[]>();
  readonly cancelled = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  /** The rows' fields in their order, then the add field. */
  private readonly fields = viewChildren(FormField);
  protected readonly id = `wl-resolutions-${++editors}`;
  protected readonly once = $localize`Each resolution once.`;
  private next = 0;
  protected readonly rows = signal<readonly Row[]>([]);
  protected readonly adding = signal('');
  /** The key of the field that repeats an earlier one, or null. */
  protected readonly taken = signal<number | null>(null);
  protected readonly full = () => this.rows().length >= MOST;

  constructor() {
    effect(() => {
      const error = this.error();
      if (!error) return;
      untracked(() => {
        this.focus('input[name="resolution"]', 'input[name="new-resolution"]');
        announcePolitely(this.injector, error, () => this.error() === error);
      });
    });
  }

  /** The stored list, read once: an answer to another command brings a new array, which must not refill an emptied draft. */
  ngOnInit(): void {
    this.rows.set(this.value().map((text) => this.row(text)));
    this.focus('input[name="resolution"]', 'input[name="new-resolution"]');
  }

  protected placeLabel(index: number): string {
    return $localize`Resolution ${index + 1}:position:`;
  }

  protected moveLabel(row: Row, direction: 'up' | 'down'): string {
    const name = row.text.trim();
    return direction === 'up'
      ? $localize`Move ${name}:name: up`
      : $localize`Move ${name}:name: down`;
  }

  protected removeLabel(row: Row): string {
    return $localize`Remove ${row.text.trim()}:name:`;
  }

  protected edit(key: number, text: string): void {
    this.rows.update((rows) => rows.map((row) => (row.key === key ? { key, text } : row)));
    if (this.taken() === key) this.taken.set(null);
  }

  protected move(index: number, by: -1 | 1): void {
    if (this.busy()) return;
    const rows = [...this.rows()];
    const [row] = rows.splice(index, 1);
    if (!row) return;
    rows.splice(index + by, 0, row);
    this.rows.set(rows);
    // The same sentence as the reorder list's, so it is translated once.
    const name = row.text.trim();
    const position = index + by + 1;
    announcePolitely(
      this.injector,
      $localize`${name}:name: moved to position ${position}:position:.`,
    );
    // The pressed button, or the row's other Move button when the row reached an end.
    const pressed = by < 0 ? 'up' : 'down';
    const other = by < 0 ? 'down' : 'up';
    this.focus(
      `[data-key="${row.key}"] [data-move="${pressed}"]`,
      `[data-key="${row.key}"] [data-move="${other}"]`,
    );
  }

  protected remove(index: number): void {
    if (this.busy()) return;
    const rows = this.rows().filter((_, at) => at !== index);
    this.rows.set(rows);
    if (this.taken() !== null && !rows.some((row) => row.key === this.taken()))
      this.taken.set(null);
    // Its place goes to the next field, the one before after the last, and the add field when none is left.
    const next = rows[index] ?? rows[index - 1];
    this.focus(next ? `[data-key="${next.key}"] input` : 'input[name="new-resolution"]');
  }

  protected add(): void {
    const text = this.adding().trim();
    if (this.busy() || this.full() || !text) return;
    this.rows.update((rows) => [...rows, this.row(text)]);
    this.adding.set('');
    // Back to the add field, for the next one.
    this.focus('input[name="new-resolution"]');
  }

  protected submit(): void {
    if (this.busy() || this.held()) return;
    const seen = new Set<string>();
    const kept = this.rows().filter((row) => row.text.trim());
    for (const row of kept) {
      const word = row.text.trim().toLowerCase();
      if (seen.has(word)) {
        this.taken.set(row.key);
        // Through the form field: it says the error when the field has focus already (Enter pressed in it).
        this.fields()[this.rows().indexOf(row)]?.focus();
        return;
      }
      seen.add(word);
    }
    this.save.emit(kept.map((row) => row.text.trim()));
  }

  protected escape(): void {
    if (!this.busy() && !this.held()) this.cancelled.emit();
  }

  private row(text: string): Row {
    return { key: ++this.next, text };
  }

  private focus(...selectors: string[]): void {
    afterNextRender(
      () => {
        for (const selector of selectors) {
          const target = this.host.querySelector<HTMLElement>(selector);
          if (target) {
            target.focus();
            return;
          }
        }
      },
      { injector: this.injector },
    );
  }
}

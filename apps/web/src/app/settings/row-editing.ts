import { afterNextRender, signal, type Injector } from '@angular/core';
import { refocusAfterRender } from '../ui/atoms/refocus';
import type { FormField } from '../ui/molecules/form-field';
import type { SettingsOutcome } from './settings.store';

type Refusal = Exclude<SettingsOutcome, { ok: true }>;

/** What a section with a reorderable list of named rows does the same way (the issue types and the statuses, settings-types and settings-statuses): rename a row in place, put focus on a row's control after the render, and give focus a place after a row is removed. One per section, made with its injector and host element. */
export class RowEditing {
  /** The id of the row whose name is a field, or null. */
  readonly renaming = signal<string | null>(null);
  readonly draft = signal('');
  readonly renameError = signal<string | null>(null);

  constructor(
    private readonly injector: Injector,
    private readonly host: HTMLElement,
  ) {}

  /** From the menu: once it has closed and given focus back to More, the name becomes a field in the row, focused with its text selected. */
  startRenaming(row: { id: string; name: string }): void {
    queueMicrotask(() => {
      this.renaming.set(row.id);
      this.draft.set(row.name);
      this.renameError.set(null);
      afterNextRender(
        () => {
          const field = this.host.querySelector<HTMLInputElement>('input[name="rename"]');
          field?.focus();
          field?.select();
        },
        { injector: this.injector },
      );
    });
  }

  stopRenaming(id: string): void {
    this.renaming.set(null);
    this.renameError.set(null);
    this.focusIn(id, '.more');
  }

  /** Saves the draft as the row's name: an empty draft or a name the server refuses is said under the field, the same name closes the field, any other refusal goes to `refused` and keeps the typed name in the field unless the row itself is gone or the person may no longer change it (decision 31). */
  async rename(
    row: { id: string; name: string },
    options: {
      field: FormField | undefined;
      send: (name: string) => Promise<SettingsOutcome>;
      taken: (name: string) => string;
      refused: (outcome: Refusal) => void;
    },
  ): Promise<void> {
    const name = this.draft().trim();
    if (!name) {
      this.renameError.set($localize`Enter a name.`);
      options.field?.focus();
      return;
    }
    if (name === row.name) {
      this.stopRenaming(row.id);
      return;
    }
    const outcome = await options.send(name);
    if (outcome.ok) {
      this.stopRenaming(row.id);
      return;
    }
    if (outcome.reason === 'invalid') {
      this.renameError.set(nameError(outcome.fields['name'], () => options.taken(name)));
      options.field?.focus();
      return;
    }
    options.refused(outcome);
    if (outcome.reason === 'gone' || outcome.reason === 'forbidden') this.renaming.set(null);
  }

  /** After the render, focus on a control of a row; never in a row still fading out of the list it left (a category change moves the row to another list, with the same id). */
  focusIn(id: string, selector: string): void {
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`li[data-id="${id}"]:not(.wl-fade-out) ${selector}`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** The row at `index` and its More are gone: the next row's More takes the focus, the previous one's after the last row, never one still fading out. */
  refocusAfterRemove(index: number): void {
    refocusAfterRender(this.injector, this.host, () => {
      const rows = this.host.querySelectorAll('li[data-id]:not(.wl-fade-out)');
      const row = rows[index] ?? rows[index - 1];
      return row?.querySelector<HTMLElement>('.more') ?? null;
    });
  }
}

/** The sentence for a name the server refused, by its code; `taken` says a taken name in the spelling of the row that has it ("A type named Bug exists."). */
export function nameError(code: string | undefined, taken: () => string): string {
  if (code === 'taken') return taken();
  if (code === 'too_small') return $localize`Enter a name.`;
  if (code === 'too_big') return $localize`At most 50 characters.`;
  return $localize`The name has a character that cannot be kept. Remove it.`;
}

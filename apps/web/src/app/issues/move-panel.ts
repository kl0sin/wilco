import {
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { FormField } from '../ui/molecules/form-field';

const CHOOSE = $localize`Choose a resolution.`;

/** Confirms a move to one status: its resolution when it has a list, and an optional note. Sends nothing itself. */
@Component({
  selector: 'app-move-panel',
  imports: [StatusGlyph, ButtonDirective, InputDirective, FormField],
  templateUrl: './move-panel.html',
  host: { '(keydown.escape)': 'cancelled.emit()' },
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding: var(--space-16) var(--space-18);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      margin: 0;
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-6) var(--space-16);
    }
    legend {
      margin-block-end: var(--space-6);
    }
    .choice {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-height: var(--space-24);
      margin: 0;
      color: var(--text);
    }
    .choice input {
      width: 18px;
      height: 18px;
      margin: 3px;
    }
    .actions {
      display: flex;
      gap: var(--space-8);
    }
  `,
})
export class MovePanel {
  readonly status = input.required<Status>();
  readonly confirmed = output<{ resolution?: string; note?: string }>();
  readonly cancelled = output<void>();
  protected readonly resolution = signal<string | null>(null);
  protected readonly note = signal('');
  protected readonly error = signal('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterNextRender(() => this.host.querySelector<HTMLElement>('input, textarea')?.focus());
  }

  protected choose(option: string): void {
    this.resolution.set(option);
    this.error.set('');
  }

  protected move(): void {
    const resolution = this.resolution();
    if (this.status().resolutions.length > 0 && resolution === null) {
      this.error.set(CHOOSE);
      this.host.querySelector<HTMLElement>('input')?.focus();
      return;
    }
    // PostgreSQL text cannot hold U+0000, and the API refuses it.
    const note = this.note().replaceAll('\u0000', '').trim();
    this.confirmed.emit({
      ...(resolution === null ? {} : { resolution }),
      ...(note === '' ? {} : { note }),
    });
  }
}

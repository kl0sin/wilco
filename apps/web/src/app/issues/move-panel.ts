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
import { StatusGlyph } from '../parts/status-glyph';

const CHOOSE = $localize`Choose a resolution.`;

/** Confirms a move to one status: its resolution when it has a list, and an optional note. Sends nothing itself. */
@Component({
  selector: 'app-move-panel',
  imports: [StatusGlyph],
  templateUrl: './move-panel.html',
  host: { '(keydown.escape)': 'cancelled.emit()' },
  styles: `
    section {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px 18px;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    label[for] {
      display: block;
    }
    legend,
    label {
      margin-bottom: 6px;
      font-size: 13px;
      color: var(--text2);
    }
    .choice {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 24px;
      margin: 0;
      color: var(--text);
    }
    input {
      width: 18px;
      height: 18px;
      margin: 3px;
    }
    textarea {
      display: block;
      width: 100%;
      box-sizing: border-box;
      padding: 8px 14px;
      border: 0;
      border-radius: 8px;
      background: var(--field);
      box-shadow: inset 0 0 0 1px var(--control-ring);
      font: inherit;
      color: var(--text);
    }
    .said {
      margin: 0;
      font-size: 13px;
      color: var(--danger-text);
    }
    .said:empty {
      display: none;
    }
    .actions {
      display: flex;
      gap: 8px;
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

import { Component, ElementRef, inject, viewChildren } from '@angular/core';
import { ThemeService, type ThemeChoice } from '../theme/theme.service';

@Component({
  selector: 'app-top-bar',
  templateUrl: './top-bar.html',
  styles: `
    :host {
      display: block;
    }
    header {
      display: flex;
      align-items: center;
      gap: 8px 24px;
      min-height: 64px;
      padding: 0 24px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-display);
      font-size: 28px;
      line-height: 28px;
      font-weight: 800;
      color: var(--text);
    }
    .brand svg {
      flex-shrink: 0;
      display: block;
    }
    .brand rect {
      fill: var(--accent);
    }
    .brand circle {
      fill: var(--on-accent);
    }
    .brand path {
      stroke: var(--on-accent);
    }
    .brand > span {
      margin-top: -3px;
    }
    [role='radiogroup'] {
      display: flex;
      gap: 4px;
      margin-left: auto;
    }
    [role='radio'] {
      display: flex;
      align-items: center;
      height: 32px;
      padding: 0 14px;
      border: 0;
      border-radius: 999px;
      background: none;
      font: inherit;
      color: var(--text2);
      cursor: pointer;
    }
    [role='radio'][aria-checked='true'] {
      background: var(--ink);
      box-shadow: inset 0 0 0 1px var(--ink-ring);
      color: var(--on-ink);
      font-weight: 600;
    }
  `,
})
export class TopBar {
  private readonly theme = inject(ThemeService);
  private readonly radios = viewChildren<ElementRef<HTMLButtonElement>>('radio');
  protected readonly choice = this.theme.choice;
  protected readonly options: readonly { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: $localize`System` },
    { value: 'light', label: $localize`Light` },
    { value: 'dark', label: $localize`Dark` },
  ];

  protected pick(choice: ThemeChoice): void {
    this.theme.set(choice);
  }

  /** Arrow keys move and select, wrapping around, as in a native radio group. */
  protected move(event: KeyboardEvent, index: number): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (index + step + this.options.length) % this.options.length;
    const option = this.options[next];
    if (!option) return;
    this.theme.set(option.value);
    this.radios()[next]?.nativeElement.focus();
  }
}

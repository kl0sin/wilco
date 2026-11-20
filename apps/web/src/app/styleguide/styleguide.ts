import { Component, Injectable, inject, signal } from '@angular/core';
import type { Priority, Size } from '@wilco/contracts';
import { ThemeService, themeOptions } from '../theme/theme.service';
import { ToastService, type ToastTone } from '../toasts/toast.service';
import { Toasts } from '../toasts/toasts';
import { ButtonDirective, type ButtonSize, type ButtonVariant } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FormField } from '../ui/molecules/form-field';

/** Stands in for ToastService, which shows nothing without a session: the styleguide has none. */
@Injectable()
class SampleToasts {
  readonly current = signal<{ text: string; tone: ToastTone } | null>(null);
  dismiss(): void {
    this.current.set(null);
  }
}

/** Every part in every state, light and dark, for development and the styleguide e2e checks. Invented data only. */
@Component({
  selector: 'app-styleguide',
  imports: [
    ButtonDirective,
    LinkDirective,
    InputDirective,
    FormField,
    Face,
    IssueKey,
    PriorityGlyph,
    SizeChip,
    StatusGlyph,
    TypeIcon,
    Toasts,
  ],
  providers: [SampleToasts, { provide: ToastService, useExisting: SampleToasts }],
  templateUrl: './styleguide.html',
  // The production build is checked for this class: it must exist only in the styleguide's chunk.
  host: { class: 'wl-styleguide' },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-32);
      padding: var(--page-pad-top) var(--gutter) var(--page-pad-bottom);
    }
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-page);
      line-height: var(--lh-display-page);
      font-weight: var(--fw-display);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lead);
      font-weight: var(--fw-semibold);
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .themes {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
    }
    legend {
      margin-block-end: var(--space-8);
    }
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      max-inline-size: var(--auth-width);
    }
    label,
    li {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .column {
      max-inline-size: var(--auth-width);
    }
    .sample-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: var(--auth-width);
    }
    .sample-form p {
      margin: 0;
    }
    .sample {
      margin: var(--space-12) 0 0;
      padding: var(--space-16) var(--space-18);
      max-inline-size: var(--measure);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
})
export class Styleguide {
  protected readonly theme = inject(ThemeService);
  private readonly toasts = inject(SampleToasts);
  protected readonly sample = signal(false);
  protected readonly busy = signal(false);
  /** How often the busy sample's form went out: Enter while busy must not count. */
  protected readonly sent = signal(0);
  protected readonly variants: readonly { value: ButtonVariant; name: string }[] = [
    { value: 'accent', name: $localize`Accent` },
    { value: 'ink', name: $localize`Ink` },
    { value: 'line', name: $localize`Line` },
    { value: 'ghost', name: $localize`Ghost` },
  ];
  protected readonly buttonSizes: readonly { value: ButtonSize; name: string }[] = [
    { value: 'md', name: $localize`Medium, 32 px: toolbars, nav, menus, the issue pages` },
    { value: 'lg', name: $localize`Large, 36 px, the default` },
    { value: 'xl', name: $localize`Extra large, 40 px` },
  ];
  protected toast(tone: ToastTone): void {
    this.toasts.current.set({
      tone,
      text:
        tone === 'done'
          ? $localize`FLT-449 moved to Done.`
          : $localize`Your change was not saved. Try again.`,
    });
  }
  protected readonly themes = themeOptions();
  protected readonly statuses = [
    { color: 'st-todo', name: $localize`To do` },
    { color: 'st-reopened', name: $localize`Reopened` },
    { color: 'st-progress', name: $localize`In progress` },
    { color: 'st-review', name: $localize`Code review` },
    { color: 'st-readyqa', name: $localize`Ready for QA` },
    { color: 'st-inqa', name: $localize`In QA` },
    { color: 'st-done', name: $localize`Done` },
    { color: 'st-closed', name: $localize`Closed` },
    { color: 'st-unknown', name: $localize`An unknown palette token` },
  ];
  protected readonly types = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
    { icon: 'story', name: $localize`Story` },
  ];
  protected readonly priorities: readonly { value: Priority; name: string }[] = [
    { value: 'highest', name: $localize`Highest` },
    { value: 'high', name: $localize`High` },
    { value: 'medium', name: $localize`Medium` },
    { value: 'low', name: $localize`Low` },
    { value: 'lowest', name: $localize`Lowest` },
  ];
  protected readonly sizes: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];
  protected readonly keys = ['FLT-449', 'FLEETOPS10-1234'];
  /** Sample field values: data, not interface text. */
  protected readonly values = {
    name: 'Fleet',
    key: 'FLT',
    longKey: 'FLEETOPS10',
    markdown: '## Steps\n\n1. Open the **login** page\n2. Sign in with an expired session',
  };
  /** Ids chosen so that each picks one of the four drawings, in order. */
  protected readonly people = [
    { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Tom R.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Piotr', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Jan S.', image: null },
  ];
}

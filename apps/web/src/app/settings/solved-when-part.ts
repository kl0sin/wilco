import { Component, input, model } from '@angular/core';
import type { SolvedWhen } from '@wilco/contracts';
import { RadioDirective } from '../ui/atoms/radio';

/** "Tell the customer it is solved" (solved-when-shipped design, "The setting"): two radio rows drawn as Response targets' Count, the help line, and while the draft says When it is Done over a stored When its fix ships, the line that requests held now hear within 10 minutes of saving. Read-only for a Member. */
@Component({
  selector: 'app-solved-when-part',
  imports: [RadioDirective],
  template: `
    <fieldset [disabled]="readonly()">
      <legend class="tw:sr-only" i18n>Tell the customer it is solved</legend>
      <label class="pick">
        <input
          type="radio"
          appRadio
          [name]="name()"
          value="ships"
          [checked]="value() === 'ships'"
          (change)="value.set('ships')"
        />
        <span
          ><b i18n>When its fix ships</b
          ><small i18n
            >While the request or an issue that blocks it is in a release not shipped yet, the
            portal says “Fixed, on its way”. The email goes when that release ships. With nothing in
            a release, at Done.</small
          ></span
        >
      </label>
      <label class="pick">
        <input
          type="radio"
          appRadio
          [name]="name()"
          value="done"
          [checked]="value() === 'done'"
          (change)="value.set('done')"
        />
        <span
          ><b i18n>When it is Done</b
          ><small i18n>The email goes when the request is Done, whatever its fix.</small></span
        >
      </label>
    </fieldset>
    <p class="hint" i18n>
      Choose “When it is Done” if {{ project() }} does not ship releases in wilco: with “When its
      fix ships”, a release nobody ships keeps its customers waiting.
    </p>
    @if (value() === 'done' && stored() === 'ships') {
      <p class="hint" i18n>
        Requests fixed and not out yet hear it is solved within 10 minutes of saving.
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    .pick {
      display: flex;
      align-items: flex-start;
      gap: var(--space-10);
      cursor: pointer;
    }
    .pick span {
      display: flex;
      flex-direction: column;
    }
    .pick b {
      font-weight: var(--fw-semibold);
    }
    small,
    .hint {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
  `,
})
export class SolvedWhenPart {
  readonly value = model.required<SolvedWhen>();
  /** What is saved: the 10 minutes line shows only while the draft moves off When its fix ships. */
  readonly stored = input.required<SolvedWhen>();
  readonly project = input.required<string>();
  readonly readonly = input(false);
  /** The radio group's name, one per part on a page. */
  readonly name = input('solved-when');
}

import { Component, input } from '@angular/core';
import { Enter } from '../atoms/enter-leave';

let groups = 0;

/** A group of controls that is answered as one (the token form's projects: a choice and the projects to tick): a fieldset named by its legend, the controls it is given, and its error line under them. The group is described by the error while there is one, so a screen reader that comes back into the group hears it again; whoever shows the error moves focus into the group and says it once (the form field's rule, docs/design/design-system.md 5.2). Its public --field-group-indent lines the error up with indented controls. */
@Component({
  selector: 'app-field-group',
  imports: [Enter],
  template: `
    <fieldset [attr.aria-describedby]="error() ? errorId : null">
      <legend class="wl-label">{{ legend() }}</legend>
      <ng-content />
      @if (error(); as error) {
        <p class="wl-error" [id]="errorId" [appEnter]="'wl-enter'">{{ error }}</p>
      }
    </fieldset>
  `,
  styles: `
    :host {
      --field-group-indent: 0;
      display: block;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin-block-end: var(--space-8);
    }
    p {
      margin-block-start: var(--space-8);
      margin-inline-start: var(--field-group-indent);
    }
  `,
})
export class FieldGroup {
  readonly legend = input.required<string>();
  readonly error = input<string | null>(null);
  protected readonly errorId = `wl-field-group-${++groups}-error`;
}

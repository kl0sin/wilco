import { InjectionToken, type Signal } from '@angular/core';

/** What a field tells the control inside it, so the input atom does not depend on the form-field molecule (docs/design/design-system.md 7): the control's id, its label's id (for a control a `<label for>` cannot name alone, such as a select whose name must also carry the value it shows), the ids that describe it (only those rendered), whether it is invalid, and whether it is required. */
export interface FieldContext {
  readonly id: string;
  readonly labelId: string;
  readonly describedBy: Signal<string | null>;
  readonly invalid: Signal<boolean>;
  readonly required: Signal<boolean>;
}

export const FIELD_CONTEXT = new InjectionToken<FieldContext>('FIELD_CONTEXT');

let fields = 0;

/** A new field id, `wl-field-1`, `wl-field-2` …: unique per instance on the page, so two fields with the same label get their own. A counter rather than CDK's `_IdGenerator`, which is not public API; the app has no server rendering that a counter would trip. */
export function nextFieldId(): string {
  fields += 1;
  return `wl-field-${fields}`;
}

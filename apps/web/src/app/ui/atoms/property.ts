import { Directive, ElementRef, Renderer2, effect, inject } from '@angular/core';
import { FIELD_CONTEXT } from './field-context';

/** The Details rail's value look on a native `button` that opens or edits a value (a multi-select's menu trigger, a value edited in place); its CSS is `property.css`, which the select's property look shares, with the public token `--prop-row`. Inside a field (anything that provides FIELD_CONTEXT, such as `app-form-field`) it takes the field's id and is described by its hint and error while they are shown, so a refused save's sentence is said again whenever the control gets focus; outside one it leaves the id and aria the page wrote alone. The page names it (`aria-label` with the words it shows). */
@Directive({ selector: 'button[appProperty]', host: { class: 'wl-prop' } })
export class PropertyDirective {
  constructor() {
    const field = inject(FIELD_CONTEXT, { optional: true });
    if (!field) return;
    const host = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    // Not host bindings: a binding that evaluates to null would also strip what a page wrote on a control outside a field.
    renderer.setAttribute(host, 'id', field.id);
    effect(() => {
      const describedBy = field.describedBy();
      if (describedBy) renderer.setAttribute(host, 'aria-describedby', describedBy);
      else renderer.removeAttribute(host, 'aria-describedby');
    });
  }
}

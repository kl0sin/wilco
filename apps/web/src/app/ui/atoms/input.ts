import {
  Directive,
  ElementRef,
  Renderer2,
  booleanAttribute,
  effect,
  inject,
  input,
} from '@angular/core';
import { FIELD_CONTEXT } from './field-context';

export type InputShape = 'field' | 'pill';

/** The text field look on a native `input` or `textarea` that stays itself (`[value]`, `(input)`, form submit); its CSS is `input.css`, with the public tokens `--input-height`, `--input-pad`, `--input-pad-start` and `--input-font`. Inside a field (anything that provides FIELD_CONTEXT, such as `app-form-field`) it takes its id, description, invalid state and required from it; outside one it leaves the id and aria the page wrote alone. */
@Directive({
  selector: 'input[appInput], textarea[appInput]',
  host: {
    class: 'wl-input',
    '[class.wl-input--pill]': "shape() === 'pill'",
    '[class.wl-input--mono]': 'mono()',
  },
})
export class InputDirective {
  /** `field` is 40 px with the 10 px corner of forms; `pill` is the 36 px search and quick-add field. */
  readonly shape = input<InputShape>('field');
  readonly mono = input(false, { transform: booleanAttribute });

  constructor() {
    const field = inject(FIELD_CONTEXT, { optional: true });
    if (!field) return;
    const host =
      inject<ElementRef<HTMLInputElement | HTMLTextAreaElement>>(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    // Not host bindings: a binding that evaluates to null would also strip what a page wrote on an input outside a field.
    renderer.setAttribute(host, 'id', field.id);
    effect(() => {
      const describedBy = field.describedBy();
      if (describedBy) renderer.setAttribute(host, 'aria-describedby', describedBy);
      else renderer.removeAttribute(host, 'aria-describedby');
      if (field.invalid()) renderer.setAttribute(host, 'aria-invalid', 'true');
      else renderer.removeAttribute(host, 'aria-invalid');
      renderer.setProperty(host, 'required', field.required());
    });
  }
}

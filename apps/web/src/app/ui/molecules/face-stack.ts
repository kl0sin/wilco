import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../atoms/face';

/** The last few people who changed something: at most three faces, overlapping, and no "+N". One image named "Recently active: Anna K., Piotr"; the faces say nothing themselves. Nothing at all when nobody was active. */
@Component({
  selector: 'app-face-stack',
  imports: [Face],
  host: { '[attr.role]': "label() ? 'img' : null", '[attr.aria-label]': 'label()' },
  template: `
    @for (person of shown(); track person.id) {
      <span class="slot"><app-face [person]="person" [size]="24" decorative /></span>
    }
  `,
  styles: `
    :host {
      --stack-overlap: -4px;
      display: inline-flex;
    }
    /* The ring that parts one face from the next, on a wrapper as drawn: the face's own look stays its own. */
    .slot {
      display: flex;
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge), var(--ring-gap);
    }
    .slot + .slot {
      margin-inline-start: var(--stack-overlap);
    }
  `,
})
export class FaceStack {
  readonly people = input.required<readonly PersonRef[]>();
  protected readonly shown = computed(() => this.people().slice(0, 3));
  /** The list in the locale's own words ("Anna K., Piotr, Jan S." in English). */
  private readonly list = new Intl.ListFormat(inject(LOCALE_ID), {
    style: 'narrow',
    type: 'conjunction',
  });
  protected readonly label = computed(() => {
    const names = this.list.format(this.shown().map((person) => person.name));
    return names ? $localize`Recently active: ${names}:names:` : null;
  });
}

import { Component, LOCALE_ID, booleanAttribute, computed, inject, input } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face, type FaceSize } from '../atoms/face';

/** The last few people who changed something: at most three faces, overlapping, and no "+N". One image named "Recently active: Anna K., Piotr"; the faces say nothing themselves. Nothing at all when nobody was active. `decorative`: no role and no name, for a control that names the people itself (presence's faces button); `size`: the faces' size (24). A host with the class `arrive` fades each face in as it comes (opacity; nothing under reduced motion): a face already drawn stays as it is. */
@Component({
  selector: 'app-face-stack',
  imports: [Face],
  host: {
    '[attr.role]': "label() && !decorative() ? 'img' : null",
    '[attr.aria-label]': 'decorative() ? null : label()',
  },
  template: `
    @for (person of shown(); track person.id) {
      <span class="slot"><app-face [person]="person" [size]="size()" decorative /></span>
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
    @media (prefers-reduced-motion: no-preference) {
      :host(.arrive) .slot {
        animation: wl-fade-in var(--dur-base) var(--curve-out) both;
      }
    }
  `,
})
export class FaceStack {
  readonly people = input.required<readonly PersonRef[]>();
  readonly size = input<FaceSize>(24);
  readonly decorative = input(false, { transform: booleanAttribute });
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

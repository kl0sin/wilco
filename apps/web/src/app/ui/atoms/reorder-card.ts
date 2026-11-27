import { DOCUMENT, Directive, inject } from '@angular/core';

/** Links the reorder motion's rules for a card whose rows leave or return (class `wl-card` on the card, `wl-arriving` on a returning row; `styles/reorder-card.css`, built on its own and not injected: angular.json) once, with the first lazy part that uses them, so they are never in the initial styles. The link stays, so the rules never go in the middle of a slide. Put it on the part's section. */
@Directive({ selector: '[appReorderCard]' })
export class ReorderCard {
  constructor() {
    const document = inject(DOCUMENT);
    if (document.head.querySelector('link[data-wl-reorder-card]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'reorder-card.css';
    link.dataset['wlReorderCard'] = '';
    document.head.append(link);
  }
}

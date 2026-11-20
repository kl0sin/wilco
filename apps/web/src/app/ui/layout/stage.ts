import { Component } from '@angular/core';

/** A centred column that fills the viewport under the top bar, for a page that stands alone (sign-in, later not-found): a backdrop behind it, the content in the middle, a foot at the bottom. */
@Component({
  selector: 'app-stage',
  template: `
    <ng-content select="[backdrop]" />
    <div class="content"><ng-content /></div>
    <ng-content select="[foot]" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      box-sizing: border-box;
      min-block-size: calc(100dvh - var(--bar-height));
      padding: var(--space-24) var(--space-24) var(--space-72);
      position: relative;
      overflow: clip;
    }
    .content {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      inline-size: 100%;
      max-inline-size: var(--auth-width);
      position: relative;
      z-index: var(--z-content);
    }
  `,
})
export class Stage {}

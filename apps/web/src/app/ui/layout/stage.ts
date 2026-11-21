import { Component } from '@angular/core';

/** A centred column that fills the viewport under the top bar, for a page that stands alone (sign-in, later not-found): a backdrop behind it, the content in the middle, a foot at the bottom. The foot spans the stage's width; its own layout is the page's. Content and foot sit above the backdrop. */
@Component({
  selector: 'app-stage',
  template: `
    <ng-content select="[backdrop]" />
    <div class="content"><ng-content /></div>
    <div class="foot"><ng-content select="[foot]" /></div>
  `,
  styles: `
    /* Clipped at the sides only: the backdrop reaches up behind the top bar, as the signin mockup draws it, and clips itself. */
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      box-sizing: border-box;
      min-block-size: calc(100dvh - var(--bar-height));
      padding: var(--space-24) var(--gutter) var(--space-24);
      position: relative;
      overflow-x: clip;
    }
    /* The mockup's 72 under the content; the foot then sits 24 above the bottom. */
    .content {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: var(--auth-width);
      padding-block-end: var(--space-72);
      position: relative;
      z-index: var(--z-content);
    }
    .foot {
      align-self: stretch;
      position: relative;
      z-index: var(--z-content);
    }
    @media (width < 640px) {
      :host {
        padding-inline: var(--gutter-narrow);
      }
    }
  `,
})
export class Stage {}

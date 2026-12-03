import { Component, booleanAttribute, input, output } from '@angular/core';
import type { Token } from '@wilco/contracts';
import { TokenRow } from './token-row';

/** The tokens as one list card (connect mockup): a column head for sight (the rows say it all to a screen reader), then one row per token, its cells drawn by `TokenRow` on the grid set here; the ended list has no head and no Revoke. `null` draws placeholder rows of the same shape while the list is on its way (inside the page state, which says the words). Below 640 px a row stacks: the name, the access and projects, the last use beside the expiry, then Revoke. */
@Component({
  selector: 'app-token-list',
  imports: [TokenRow],
  template: `
    @if (tokens(); as tokens) {
      @if (!ended()) {
        <div class="cols" aria-hidden="true">
          <span i18n>Token</span>&ngsp;<span i18n>Access and projects</span>&ngsp;<span i18n
            >Last used</span
          >&ngsp;<span i18n>Expires</span>
        </div>
      }
      <ul class="wl-list" [class.tokens]="!ended()" [class.ended]="ended()">
        @for (token of tokens; track token.id) {
          <!-- A revoked row fades out (opacity only, inside the clipping card) before the rows below close up, so the change is seen. -->
          <li class="wl-row row" [attr.data-token]="token.id" animate.leave="wl-fade-out">
            <app-token-row
              [token]="token"
              [ended]="ended()"
              [busy]="busy() === token.id"
              (revoke)="revoke.emit($event)"
            />
          </li>
        }
      </ul>
    } @else {
      <div class="wl-list">
        @for (width of placeholders; track $index) {
          <div class="wl-row row">
            <span class="who">
              <span class="wl-skeleton bot"></span>
              <span class="lines">
                <span class="wl-skeleton line" [style.--token-list-line]="width"></span>
                <span class="wl-skeleton line short"></span>
              </span>
            </span>
            <span class="wl-skeleton pill access"></span>
            <span class="wl-skeleton line used"></span>
            <span class="wl-skeleton line expires"></span>
            <span class="wl-skeleton pill end"></span>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      --token-columns: minmax(0, 1.45fr) minmax(0, 1.35fr) 190px 170px 96px;
      --skeleton-line: 12px;
      --skeleton-pill: 22px;
      --skeleton-bot: 28px;
      display: block;
    }
    .cols,
    .row {
      display: grid;
      grid-template-columns: var(--token-columns);
      column-gap: var(--space-20);
      padding-inline: var(--space-24);
    }
    .cols {
      padding-block-end: var(--space-8);
      font-size: var(--fs-caption);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .row {
      grid-template-areas: 'who access used expires end';
      align-items: center;
      padding-block: var(--space-16);
    }
    /* The placeholder's cells, on the same areas as a row's. */
    .who {
      grid-area: who;
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    .lines {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      flex: 1;
    }
    .bot {
      flex-shrink: 0;
      inline-size: var(--skeleton-bot);
      block-size: var(--skeleton-bot);
    }
    .line {
      inline-size: var(--token-list-line, 60%);
      block-size: var(--skeleton-line);
    }
    .short {
      inline-size: 40%;
    }
    .pill {
      inline-size: 60%;
      block-size: var(--skeleton-pill);
      border-radius: var(--radius-pill);
    }
    .access {
      grid-area: access;
    }
    .used {
      grid-area: used;
    }
    .expires {
      grid-area: expires;
    }
    .end {
      grid-area: end;
      inline-size: 100%;
    }
    @media (width < 640px) {
      .cols {
        display: none;
      }
      .row {
        /* The last use as wide as it needs, up to half the row: an assistant's long name wraps instead of pushing Expires out. */
        grid-template-columns: fit-content(50%) minmax(0, 1fr);
        grid-template-areas: 'who who' 'access access' 'used expires' 'end end';
        column-gap: var(--space-16);
        row-gap: var(--space-8);
        padding: var(--space-16);
      }
    }
  `,
})
export class TokenList {
  /** null while the list is on its way. */
  readonly tokens = input.required<readonly Token[] | null>();
  readonly ended = input(false, { transform: booleanAttribute });
  /** The id of the token whose revoke is on its way. */
  readonly busy = input<string | null>(null);
  readonly revoke = output<Token>();
  /** Widths of the placeholder names, so the rows do not look stamped. */
  protected readonly placeholders = ['55%', '42%', '62%'];
}

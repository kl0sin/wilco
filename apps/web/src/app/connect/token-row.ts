import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import type { Token } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { NOW } from '../ui/format/now';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { clientDisplayName } from './clients';

/** From how far ahead an expiry is shown as a warning. */
const WARN_MS = 7 * 86_400_000;

let rows = 0;

/** The cells of one token row (connect mockup): the assistant tile, the name and the prefix; the access chip and the projects (keys, or "All projects", and how many are no longer visible, counted, never named); when it was last used, and by which assistant (the name it gave itself); when it expires (the warn chip from 7 days before) or when it ended; and Revoke while it is active, named "Revoke <token>". Each time sits in a `<time datetime>`. Wide, the column head says "Last used" and "Expires", so the cells keep those words for screen readers only; below 640 px they show. Each is one sentence for translation, the time inside it. It lays out nothing itself: its cells take the grid areas `who`, `access`, `used`, `expires` and `end` of the row `TokenList` draws around it. */
@Component({
  selector: 'app-token-row',
  host: { '[class.ended]': 'ended()' },
  imports: [DatePipe, ButtonDirective, Chip, Icon, RelativeTimePipe],
  template: `
    @let token = this.token();
    <span class="who">
      <span class="bot" aria-hidden="true"><app-icon name="terminal" /></span>
      <span class="names">
        <b class="name" [id]="nameId">{{ token.name }}</b>
        <span class="prefix">{{ token.prefix }}</span>
      </span>
    </span>
    <span class="access">
      @if (token.scope === 'issues:write') {
        <app-chip><app-icon name="pen" [size]="12" /><span i18n>Read and change</span></app-chip>
      } @else {
        <app-chip><app-icon name="eye" [size]="12" /><span i18n>Read only</span></app-chip>
      }
      <span class="projects">
        <span class="tw:sr-only" i18n>Projects:&ngsp;</span>
        @if (token.projects === null) {
          <span i18n>All projects</span>
        } @else {
          @for (project of token.projects; track project.id) {
            <span class="key">{{ project.key }}</span>&ngsp;
          }
        }
        @if (token.hiddenProjects > 0) {
          <span class="gone"
            ><app-icon name="eye-off" [size]="12" /><span i18n>{token.hiddenProjects, plural,
              =1 {1 project no longer visible}
              other {{{ token.hiddenProjects }} projects no longer visible}
            }</span></span
          >
        }
      </span>
    </span>
    <span class="used when">
      @if (token.lastUsedAt; as used) {
        <!-- One sentence for translation; its words show below 640 px only, where no column head says them. -->
        <span i18n
          ><span class="tw:sr-only tw:max-narrow:not-sr-only">Last used</span>&ngsp;<time
            [attr.datetime]="used"
            >{{ used | relativeTime }}</time
          ></span
        >
        @if (client(); as client) {
          <!-- The assistant's own name for itself, on a line of its own under the time. -->
          <span class="client" i18n>&ngsp;by {{ client }}</span>
        }
      } @else if (ended()) {
        <span i18n>Never used</span>
      } @else {
        <span i18n>Not used yet</span>
      }
    </span>
    <span class="expires when">
      @if (ended()) {
        @if (token.revokedAt; as at) {
          <span i18n
            >Revoked <time [attr.datetime]="at">{{ at | date: 'd MMM' }}</time></span
          >
        } @else {
          <span i18n
            >Expired
            <time [attr.datetime]="token.expiresAt">{{
              token.expiresAt | date: 'd MMM'
            }}</time></span
          >
        }
      } @else if (soon()) {
        <!-- The words are one item of the chip's flex row, so its gap does not part "Expires" from the time. -->
        <app-chip tone="warn"
          ><app-icon name="clock" [size]="12" /><span i18n
            ><span class="tw:sr-only tw:max-narrow:not-sr-only">Expires</span>&ngsp;<time
              [attr.datetime]="token.expiresAt"
              >{{ token.expiresAt | relativeTime }}</time
            ></span
          ></app-chip
        >
      } @else {
        <span i18n
          ><span class="tw:sr-only tw:max-narrow:not-sr-only">Expires</span>&ngsp;<time
            [attr.datetime]="token.expiresAt"
            >{{ token.expiresAt | relativeTime }}</time
          ></span
        >
      }
    </span>
    @if (!ended()) {
      <span class="end">
        <button
          type="button"
          appButton="danger"
          size="md"
          [id]="revokeId"
          [attr.aria-labelledby]="revokeId + ' ' + nameId"
          [busy]="busy()"
          busyLabel="Revoking…"
          i18n-busyLabel
          (click)="revoke.emit(token)"
          i18n
        >
          Revoke
        </button>
      </span>
    }
  `,
  styles: `
    :host {
      --token-row-bot: 28px;
      display: contents;
    }
    .who {
      grid-area: who;
      display: flex;
      align-items: flex-start;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    /* The assistant's tile: the terminal glyph on ink, as the empty state draws it. */
    .bot {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--token-row-bot);
      block-size: var(--token-row-bot);
      border-radius: var(--radius-md);
      background: var(--ink);
      box-shadow: var(--ring-ink);
      color: var(--on-ink);
    }
    .names {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
    }
    .name {
      font-size: var(--fs-emphasis);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
      overflow-wrap: anywhere;
    }
    .prefix,
    .key {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      line-height: var(--lh-mono-sm);
      font-stretch: var(--stretch-mono);
      font-variant-numeric: tabular-nums;
      color: var(--text3);
    }
    .key {
      font-weight: var(--fw-medium);
      color: var(--text2);
    }
    .access {
      grid-area: access;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    .projects {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .gone {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      color: var(--text3);
    }
    .when {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .used {
      grid-area: used;
    }
    .client {
      display: block;
      color: var(--text3);
      overflow-wrap: anywhere;
    }
    .expires {
      grid-area: expires;
    }
    /* "In 90 days" under the head "Expires", as drawn; the sentence keeps its lower case where it is one. */
    .when time {
      display: inline-block;
    }
    .when time::first-letter {
      text-transform: uppercase;
    }
    .end {
      grid-area: end;
      justify-self: end;
    }
    :host(.ended) .bot {
      opacity: 0.55;
    }
    :host(.ended) .name {
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    @media (width < 640px) {
      .access {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-6) var(--space-10);
      }
      .when time::first-letter {
        text-transform: none;
      }
      .end {
        justify-self: start;
        margin-block-start: var(--space-4);
      }
    }
  `,
})
export class TokenRow {
  readonly token = input.required<Token>();
  /** Revoked or expired: no Revoke, and when it ended instead of when it expires. */
  readonly ended = input(false);
  /** Its revoke is on its way. */
  readonly busy = input(false);
  readonly revoke = output<Token>();
  private readonly now = inject(NOW);
  private readonly base = `wl-token-row-${++rows}`;
  protected readonly nameId = `${this.base}-name`;
  protected readonly revokeId = `${this.base}-revoke`;
  protected readonly client = computed(() => {
    const sent = this.token().lastClient;
    return sent ? clientDisplayName(sent) : null;
  });
  protected readonly soon = computed(
    () => Date.parse(this.token().expiresAt) - this.now().getTime() <= WARN_MS,
  );
}

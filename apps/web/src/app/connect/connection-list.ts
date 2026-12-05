import { DatePipe } from '../ui/format/date';
import { Component, booleanAttribute, input, output } from '@angular/core';
import type { Token } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { connectionName } from './clients';
import { assistantIcon } from './connect-tiles';
import { Leave } from '../ui/atoms/enter-leave';

let lists = 0;

/** "Your connections" (connect-simple prototype): sign-ins and tokens in one list card for the rail, newest first. Each row: the assistant's icon (a key for a token), its name, how it connected ("Signed in with your browser" or "Token wilco_3f9a…"), when it was last used, and Revoke named "Revoke <name>". The connection that just arrived says "Connected just now". The ended list has no Revoke and says when each ended. */
@Component({
  selector: 'app-connection-list',
  imports: [Leave, ButtonDirective, DatePipe, Icon, RelativeTimePipe],
  template: `
    <ul class="wl-card conns">
      @for (token of tokens(); track token.id) {
        @let name = nameOf(token);
        <li class="conn" [attr.data-token]="token.id" [appLeave]="'wl-fade-out'">
          <span class="bot" aria-hidden="true"
            ><app-icon [name]="token.kind === 'sign-in' ? iconOf(name) : 'key'"
          /></span>
          <span class="names">
            <b [id]="base + token.id">{{ name }}</b>
            @if (token.kind === 'sign-in') {
              <span i18n>Signed in with your browser</span>
            } @else {
              <span i18n>Token {{ token.prefix }}</span>
            }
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
            } @else if (token.id === fresh()) {
              <span class="ok" i18n>Connected just now</span>
            } @else if (token.lastUsedAt; as used) {
              <span i18n
                >Last used <time [attr.datetime]="used">{{ used | relativeTime }}</time></span
              >
            } @else {
              <span i18n>Not used yet</span>
            }
          </span>
          @if (!ended()) {
            <button
              type="button"
              appButton="ghost"
              size="sm"
              [id]="base + token.id + '-revoke'"
              [attr.aria-labelledby]="base + token.id + '-revoke ' + base + token.id"
              [busy]="busy() === token.id"
              busyLabel="Revoking…"
              i18n-busyLabel
              (click)="revoke.emit(token)"
              i18n
            >
              Revoke
            </button>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      --connect-rule: inset 0 1px 0 var(--hairline);
      display: block;
    }
    .conns {
      margin: 0;
      padding: var(--space-4) var(--space-16);
      list-style: none;
    }
    .conn {
      display: grid;
      grid-template-columns: var(--control-md) minmax(0, 1fr) auto;
      align-items: start;
      gap: var(--space-12);
      padding-block: var(--space-12);
    }
    .conn + .conn {
      box-shadow: var(--connect-rule);
    }
    .bot {
      display: grid;
      place-items: center;
      inline-size: var(--control-md);
      block-size: var(--control-md);
      border-radius: var(--radius-md);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
      color: var(--text2);
    }
    .names {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    b {
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .ok {
      color: var(--text);
      font-weight: var(--fw-ui);
    }
    :host([ended]) .bot {
      opacity: 0.55;
    }
    :host([ended]) b {
      color: var(--text2);
    }
    @media (width < 640px) {
      .conns {
        padding-inline: var(--space-14);
      }
    }
  `,
})
export class ConnectionList {
  readonly tokens = input.required<readonly Token[]>();
  readonly ended = input(false, { transform: booleanAttribute });
  /** The id of the connection whose revoke is on its way. */
  readonly busy = input<string | null>(null);
  /** The id of the connection that just arrived. */
  readonly fresh = input<string | null>(null);
  readonly revoke = output<Token>();
  protected readonly base = `wl-conn-${++lists}-`;
  protected readonly nameOf = connectionName;
  protected readonly iconOf = assistantIcon;
}

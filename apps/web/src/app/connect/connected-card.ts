import { Clipboard } from '@angular/cdk/clipboard';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  Injector,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PersonRef, Token } from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { NOW } from '../ui/format/now';
import { knownAssistant } from './clients';

let cards = 0;

/** What to try first: fixed words, true in any install (connect-done notes, "The words": no issue key or project that may not exist). */
const ASKS = [
  $localize`What needs me today?`,
  $localize`Brief me on my newest issue`,
  $localize`File a bug: the export fails`,
];

/** The Connected card (connect-done prototype, take A, approved 2026-12-04): the check that draws itself once, "Connected", who now works in wilco as whom, the access the person gave (the consent's own words, the projects by key, the end date), three things to try asking with Copy each, and the way back. With no connection that just arrived (`token` null) it says the same without the access line, for an assistant it cannot name. Denied: "Not connected", nothing was shared, and the way to connect. An assistant's name is shown only when wilco knows it (a registered name is self-chosen). Every motion declares only its start, so reduced motion and a finished run are the same picture; only transform and opacity move. */
@Component({
  selector: 'app-connected-card',
  imports: [DatePipe, Face, Icon, LinkDirective, NgTemplateOutlet, RouterLink],
  template: `
    <!-- The page's h1; an h2 where the card is one sample among others (the styleguide). -->
    <ng-template #title>
      @if (level() === 1) {
        <h1 class="wl-page-title" [id]="id + '-h'">{{ heading() }}</h1>
      } @else {
        <h2 class="wl-page-title" [id]="id + '-h'">{{ heading() }}</h2>
      }
    </ng-template>
    <section class="wl-card card" [attr.aria-labelledby]="id + '-h'">
      @if (denied()) {
        <svg
          class="sign no"
          aria-hidden="true"
          width="44"
          height="44"
          viewBox="0 0 44 44"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
        >
          <circle class="disc" cx="22" cy="22" r="20.5" stroke-width="1.5" />
          <path d="M15 22h14" stroke-width="2.6" />
        </svg>
        <ng-container *ngTemplateOutlet="title" />
        <p class="who" i18n>Nothing was shared. You can close this tab.</p>
        <p class="end"><a appLink routerLink="/connect" i18n>Connect your assistant</a></p>
      } @else {
        <svg
          class="sign ok"
          aria-hidden="true"
          width="44"
          height="44"
          viewBox="0 0 44 44"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <mask
            [attr.id]="id + '-wipe'"
            [attr.maskUnits]="'userSpaceOnUse'"
            x="0"
            y="0"
            width="44"
            height="44"
          >
            <rect class="wipe" x="0" y="0" width="44" height="44" fill="white" />
          </mask>
          <circle class="disc" cx="22" cy="22" r="20.5" stroke-width="1.5" />
          <path
            d="M14 22.6 19.4 28 30.5 16.4"
            stroke-width="2.6"
            [attr.mask]="'url(#' + id + '-wipe)'"
          />
        </svg>
        <ng-container *ngTemplateOutlet="title" />
        @let known = assistant();
        @if (person(); as who) {
          <p class="who">
            @if (known) {
              <ng-container i18n
                >{{ known.name }} can now work in wilco as
                <span class="me"
                  ><app-face [person]="who" [size]="20" decorative />{{ who.name }}</span
                ></ng-container
              >
            } @else {
              <ng-container i18n
                >Your assistant can now work in wilco as
                <span class="me"
                  ><app-face [person]="who" [size]="20" decorative />{{ who.name }}</span
                ></ng-container
              >
            }
          </p>
        }
        @if (token(); as token) {
          <ul class="grant" aria-label="What it may do" i18n-aria-label>
            <li>
              @if (token.scope === 'issues:write') {
                <ng-container i18n>Read and change issues</ng-container>
              } @else {
                <ng-container i18n>Read issues</ng-container>
              }
            </li>
            @if (token.projects === null) {
              <li i18n>All projects</li>
            } @else if (token.projects.length) {
              <li>{{ keys() }}</li>
            }
            <li i18n>Until {{ token.expiresAt | date: untilFormat() }}</li>
          </ul>
        }
        <section class="try" [attr.aria-labelledby]="id + '-try'">
          <h2 [id]="id + '-try'">
            @if (known) {
              <ng-container i18n>Try asking {{ known.back }}</ng-container>
            } @else {
              <ng-container i18n>Try asking it</ng-container>
            }
          </h2>
          <ul class="asks">
            @for (ask of asks; track ask; let i = $index) {
              <li [style.--n]="i">
                <button type="button" class="ask" [class.copied]="copied() === i" (click)="copy(i)">
                  <span class="q">“{{ ask }}”</span>
                  <span class="cp">
                    @if (copied() === i) {
                      <app-icon name="check" /><span i18n>Copied</span>
                    } @else {
                      <app-icon name="copy" /><span i18n>Copy</span>
                    }
                  </span>
                </button>
              </li>
            }
          </ul>
        </section>
        <div class="end">
          <p>
            @if (known) {
              <ng-container i18n
                >You can close this tab and go back to {{ known.back }}.</ng-container
              >
            } @else {
              <ng-container i18n
                >You can close this tab and go back to your assistant.</ng-container
              >
            }
          </p>
          <a appLink routerLink="/connect" i18n>Manage connections</a>
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      --page-title-size: var(--fs-display-reading);
      --page-title-line: var(--lh-display-reading);
      box-sizing: border-box;
      inline-size: 100%;
      padding: var(--space-36) var(--space-36) var(--space-32);
      animation: wl-rise var(--dur-slow) var(--curve-out) both;
    }
    @keyframes wl-rise {
      from {
        opacity: 0;
        transform: translateY(var(--shift-md));
      }
    }
    .ok {
      color: var(--chip-ok);
    }
    .no {
      color: var(--text3);
    }
    .sign {
      display: block;
      margin-block-end: var(--space-20);
    }
    .sign .disc {
      transform-box: fill-box;
      transform-origin: center;
      animation: wl-pop var(--dur-slow) var(--curve-out) calc(var(--dur-slow) * 0.6) both;
    }
    @keyframes wl-pop {
      from {
        opacity: 0;
        transform: scale(0.6);
      }
    }
    /* The tick is revealed left to right by its mask's rect growing: transform only, no stroke-dashoffset. */
    .wipe {
      transform-box: fill-box;
      transform-origin: left center;
      animation: wl-wipe calc(var(--dur-slow) * 1.6) var(--curve-move) calc(var(--dur-slow) * 1.1)
        both;
    }
    @keyframes wl-wipe {
      from {
        transform: scaleX(0);
      }
    }
    p {
      margin: 0;
    }
    .who {
      margin-block-start: var(--space-8);
      color: var(--text2);
    }
    .me {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      color: var(--text);
      font-weight: var(--fw-semibold);
      white-space: nowrap;
      vertical-align: bottom;
    }
    .grant {
      display: flex;
      flex-wrap: wrap;
      gap: 0 var(--space-8);
      margin: var(--space-12) 0 0;
      padding: 0;
      list-style: none;
      color: var(--text3);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .grant li {
      white-space: nowrap;
    }
    /* The dot ends an item, so a wrapped line never starts with one. */
    .grant li:not(:last-child)::after {
      content: '·';
      margin-inline-start: var(--space-8);
    }
    .try {
      margin-block-start: var(--space-28);
    }
    .try h2 {
      margin: 0 0 var(--space-4);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .asks {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .asks li {
      animation: wl-in var(--dur-base) var(--curve-out)
        calc(var(--dur-slow) * 2.2 + var(--n) * var(--dur-stagger) * 3) both;
    }
    .asks li + li {
      box-shadow: var(--divider);
    }
    @keyframes wl-in {
      from {
        opacity: 0;
        transform: translateY(var(--shift-sm));
      }
    }
    /* A prompt row: the whole row copies it. Its hover veil reaches 8 px past the words on both sides, so the words line up with the card's. */
    .ask {
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: var(--space-12);
      inline-size: calc(100% + 2 * var(--space-8));
      min-block-size: var(--control-xl);
      margin-inline: calc(var(--space-8) * -1);
      padding: var(--space-8);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors), var(--transition-press);
    }
    .q {
      flex: 1;
    }
    .cp {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      color: var(--text3);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
    }
    /* As CopyButton's "Copied": the check in --chip-ok, the word in the text colour (green small text falls under 4.5:1 on the hover veil). */
    .copied .cp {
      color: var(--text);
    }
    .copied .cp app-icon {
      color: var(--chip-ok);
    }
    @media (hover: hover) {
      .ask:hover {
        background: var(--hover-veil);
      }
      .ask:hover .cp {
        color: var(--text);
      }
    }
    .ask:active {
      transform: scale(var(--press-scale));
    }
    .end {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-4);
      margin-block-start: var(--space-24);
      padding-block-start: var(--space-16);
      box-shadow: var(--divider);
      color: var(--text2);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .end a {
      color: var(--text2);
    }
    p.end {
      margin-block-start: var(--space-12);
      padding: 0;
      box-shadow: none;
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-28) var(--space-20) var(--space-24);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .card,
      .sign .disc,
      .wipe,
      .asks li {
        animation: none;
      }
    }
  `,
})
export class ConnectedCard {
  /** The person the assistant now works as. */
  readonly person = input<PersonRef | null>(null);
  /** The connection that just arrived, or null when none was found. */
  readonly token = input<Token | null>(null);
  readonly denied = input(false, { transform: booleanAttribute });
  /** The heading's level: 1 on the page, 2 among other samples. */
  readonly level = input<1 | 2>(1);
  protected readonly heading = computed(() =>
    this.denied() ? $localize`Not connected` : $localize`Connected`,
  );
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);
  private readonly now = inject(NOW);
  protected readonly id = `wl-done-${++cards}`;
  protected readonly asks = ASKS;
  protected readonly assistant = computed(() => {
    const token = this.token();
    return token ? knownAssistant(token) : null;
  });
  protected readonly keys = computed(() =>
    (this.token()?.projects ?? []).map((project) => project.key).join(', '),
  );
  /** The year only when the end is in another year than today's. */
  protected readonly untilFormat = computed(() => {
    const until = this.token()?.expiresAt;
    return until && new Date(until).getFullYear() !== this.now().getFullYear()
      ? 'd MMM y'
      : 'd MMM';
  });
  /** The row that says "Copied", one at a time; focus stays on it. */
  protected readonly copied = signal<number | null>(null);

  protected copy(index: number): void {
    const text = this.asks[index];
    if (text === undefined || !this.clipboard.copy(text)) return;
    this.copied.set(index);
    announcePolitely(this.injector, $localize`Copied. Paste it in your assistant.`);
  }
}

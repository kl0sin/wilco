import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import type { ForYou } from '@wilco/contracts';
import { ForYouProbe } from '../session/for-you-probe';
import { ForYouVisit } from '../session/for-you-visit';
import { forYouWords } from '../session/for-you-words';
import { ForYouClient } from '../session/for-you.client';
import { SessionStore } from '../session/session.store';
import { Retry } from '../ui/atoms/retry';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ForYouRow } from './for-you-row';

/** A visit that began on a first look reads again from before any act, so a return shows what the first entry showed (the read's window starts at its horizon). */
const FIRST_LOOK = new Date(0).toISOString();

/**
 * For you (`/for-you`, For you design "The page"), its own route chunk: its host class is the chunk's marker for `scripts/initial-bundle.mjs`. One header in every state; under it, while the read is on its way, nothing until the app's busy delay and then the issue list's look of skeleton rows (the page state's delayed fade), or the failure with Try again (the sidebar's mark left as it was). Ready: the since-line ("Since your last look, …" or "This is your first look.") and one card of two parts, Needs you and On what you follow, each a heading over a list labelled by it, in the server's order, which stays for the visit: the list is never read again while the page is shown. Needs you says "Nothing needs you." when only what the person follows has rows; with nothing in either, the calm state: "Nothing needs you." alone. Once the whole read was drawn, the look is stamped with the read's own time, once per page entry, and the mark cleared. The visit (`ForYouVisit`) is kept for the app session: a return from an issue reads since its look, so On what you follow stays, and the rows keep the places they were drawn in (new ones after them); a reload starts a new visit. A row's link goes to the issue's (or the idea's) page; the pane, J and K come later.
 */
@Component({
  selector: 'app-for-you-page',
  imports: [Page, PageHeader, PageState, ForYouRow, RelativeTimePipe],
  host: { class: 'wl-for-you' },
  template: `
    <app-page>
      <app-page-header [heading]="words.title" [lead]="words.lead" />
      @let state = retry.busy() ? 'failed' : this.state();
      @switch (state) {
        @case ('loading') {
          <app-page-state look="framed" kind="loading" message="Loading For you…" i18n-message>
            <div class="wl-card skeleton">
              @for (width of skeleton; track $index) {
                <div class="sk-row">
                  <span class="wl-skeleton sk-head"></span>
                  <span class="wl-skeleton" [style.inline-size]="width"></span>
                </div>
              }
            </div>
          </app-page-state>
        }
        @case ('failed') {
          <app-page-state
            look="framed"
            kind="failed"
            [message]="words.failed"
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('ready') {
          @let read = answer();
          @if (read && (read.needs.length > 0 || read.follow.length > 0)) {
            @if (look(); as look) {
              <p class="showing" i18n>
                Since your last look,
                <time [attr.datetime]="look">{{ look | relativeTime }}</time>.
              </p>
            } @else {
              <p class="showing">{{ words.firstLook }}</p>
            }
            <div class="wl-card parts wl-fade-in">
              <section>
                <h2 id="wl-fy-needs">{{ words.needs }}</h2>
                @if (read.needs.length > 0) {
                  <ul class="wl-list" aria-labelledby="wl-fy-needs">
                    @for (item of read.needs; track item.issue.key) {
                      <li appForYouRow [item]="item" [me]="me()"></li>
                    }
                  </ul>
                } @else {
                  <p class="note">{{ words.nothing }}</p>
                }
                @if (read.older.needs) {
                  <p class="note">{{ words.older }}</p>
                }
              </section>
              @if (read.follow.length > 0) {
                <section>
                  <h2 id="wl-fy-follow">{{ words.follow }}</h2>
                  <ul class="wl-list" aria-labelledby="wl-fy-follow">
                    @for (item of read.follow; track item.issue.key) {
                      <li appForYouRow [item]="item" [me]="me()"></li>
                    }
                  </ul>
                  @if (read.older.follow) {
                    <p class="note">{{ words.older }}</p>
                  }
                </section>
              }
            </div>
          } @else {
            <p class="calm wl-fade-in">{{ words.nothing }}</p>
          }
        }
      }
    </app-page>
  `,
  styles: `
    :host {
      display: block;
    }
    .showing {
      margin: calc(var(--space-12) * -1) 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .parts {
      container: for-you-list / inline-size;
      padding-block: var(--space-2) var(--space-6);
    }
    /* The lists are the card's rows, not cards of their own (no box inside a box). */
    .parts .wl-list {
      border-radius: 0;
      background: none;
      box-shadow: none;
    }
    h2 {
      margin: 0;
      padding: var(--space-16) var(--space-20) var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    section + section h2 {
      padding-block-start: var(--space-24);
    }
    .note {
      margin: 0;
      padding: var(--space-6) var(--space-20) var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .calm {
      margin: 0;
      max-inline-size: var(--measure);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      color: var(--text);
    }
    .skeleton {
      display: grid;
      gap: var(--space-20);
      padding: var(--space-20);
    }
    .sk-row {
      display: grid;
      gap: var(--space-8);
    }
    .sk-row .wl-skeleton {
      block-size: var(--space-10);
    }
    .sk-head {
      inline-size: 40%;
    }
    @container for-you-list (width < 560px) {
      h2,
      .note {
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class ForYouPage {
  private readonly client = inject(ForYouClient);
  private readonly visit = inject(ForYouVisit);
  private readonly probe = inject(ForYouProbe);
  private readonly injector = inject(Injector);
  private readonly person = inject(SessionStore).person;
  protected readonly me = computed(() => this.person()?.id ?? '');
  protected readonly words = forYouWords;
  protected readonly retry = new Retry();
  protected readonly state = signal<'loading' | 'failed' | 'ready'>('loading');
  protected readonly answer = signal<ForYou | null>(null);
  /** The visit's look: the one the first entry of this app session found (null: a first look). */
  protected readonly look = signal<string | null>(null);
  protected readonly skeleton = ['72%', '58%', '66%', '48%'];
  /** The look is stamped once per page entry. */
  private stamped = false;

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    const held = this.visit.since();
    const result = await this.client.read(
      held === undefined ? undefined : (held ?? FIRST_LOOK),
      this.visit.began(),
    );
    if (!result.ok) {
      this.state.set('failed');
      return;
    }
    this.visit.remember(result.data.look, result.data.readAt);
    this.look.set(this.visit.since() ?? null);
    this.answer.set({ ...result.data, ...this.visit.keep(result.data) });
    this.state.set('ready');
    if (this.stamped) return;
    this.stamped = true;
    // The whole read is on the screen: the look takes the read's own time, then the mark goes.
    afterNextRender(
      () => void this.client.look(result.data.readAt).then(() => this.probe.cleared()),
      { injector: this.injector },
    );
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.load());
  }
}

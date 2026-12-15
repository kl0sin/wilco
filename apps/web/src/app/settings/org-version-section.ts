import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, NavigationSkipped, Router } from '@angular/router';
import { WilcoVersionStore } from '../session/wilco-version';
import { CodeBlock } from '../ui/atoms/code-block';
import { LinkDirective } from '../ui/atoms/link';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { formatDate } from '../ui/format/date';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { PageState } from '../ui/molecules/page-state';

/** A release wilco can be told about: the update check runs only for these (`update-check.ts`); anything else (`dev`, `main`) is a development build. */
const RELEASE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const BACKUPS = 'https://kl0sin.github.io/wilco/docs/self-host/backups-and-upgrades.html';
const COMMANDS = 'docker compose pull\ndocker compose up -d --wait';

/** When the last check succeeded, in the viewer's zone: "Checked today at 09:12", "Checked yesterday at 18:40", then the day as `lastChange` says it ("Checked on Mon 7 Dec"). A clock ahead of the viewer's is today. */
export function checkedWords(at: Date, now: Date, locale = 'en-US'): string {
  const days = calendarDays(at, now);
  const time = formatDate(at, 'HH:mm', locale);
  if (days <= 0) return $localize`Checked today at ${time}:time:`;
  if (days === 1) return $localize`Checked yesterday at ${time}:time:`;
  return $localize`Checked on ${lastChange(at, now, locale)}:day:`;
}

/** "wilco version" on the organisation's Settings, General, under General (update notice design, option B): whether a newer release is out, and how to take it; a patch with the two commands (and, for an install that may be pinned to a full version, the tag to change), a new minor with the tag to change first; for an install the API knows is pinned (`pinned`), the tag to change in whole versions, and for one it knows is not, no word about it. Owners and Admins only: for anyone else nothing, and nothing is asked. The sidebar's line links here (`#version`): the heading then takes focus once the version is drawn. */
@Component({
  selector: 'app-org-version-section',
  imports: [CodeBlock, LinkDirective, PageState],
  template: `
    @if (store.allowed()) {
      <section id="version" aria-labelledby="org-version-heading">
        <h2 #heading id="org-version-heading" class="wl-heading-section" i18n>wilco version</h2>
        @let state = retry.busy() ? 'failed' : store.state();
        @let version = store.version();
        @if (state === 'failed') {
          <app-page-state
            look="framed"
            kind="failed"
            message="The version could not be loaded. Check your connection and try again."
            i18n-message
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        } @else if (!version) {
          <app-page-state kind="loading" message="Loading the version…" i18n-message>
            <div class="wl-card card">
              <span class="wl-skeleton line-wait"></span>
              <span class="wl-skeleton hint-wait"></span>
            </div>
          </app-page-state>
        } @else {
          <div class="wl-card card">
            @if (!release()) {
              @if (version.current === 'dev' || version.current === 'main') {
                <p i18n>This is a development build of wilco.</p>
              } @else {
                <p i18n>This is wilco {{ version.current }}.</p>
              }
            } @else if (version.newest; as newest) {
              <div class="head">
                <h3 class="wl-heading-small" i18n>wilco {{ newest.version }} is out.</h3>
                <a appLink [href]="newest.url" target="_blank" [attr.rel]="'noopener noreferrer'">
                  @if (newest.kind === 'minor') {
                    <ng-container i18n>Read what to do first</ng-container>
                  } @else {
                    <ng-container i18n>What changed</ng-container>
                  }
                  <span class="tw:sr-only" i18n> (opens in a new tab)</span></a
                >
              </div>
              <p class="wl-hint">
                <ng-container i18n>This is {{ version.current }}.</ng-container>
                @if (checked(); as checked) {
                  {{ checked }}
                }
              </p>
              @if (newest.kind === 'minor') {
                <p class="next" i18n>
                  Change the image tag in .env from {{ tag(version.current) }} to
                  {{ tag(newest.version) }}, then pull and start.
                </p>
              } @else {
                @if (version.pinned) {
                  <!-- Pinned to a full version, a pull gets nothing until the tag names the new one. -->
                  <p class="next" i18n>
                    Change the image tag in .env from {{ version.current }} to
                    {{ newest.version }} first.
                  </p>
                }
                <p class="steps">
                  <span i18n>To update, run these in the install’s folder.</span>
                  <a appLink [href]="backups" target="_blank" [attr.rel]="'noopener noreferrer'"
                    ><ng-container i18n>Back up first</ng-container
                    ><span class="tw:sr-only" i18n> (opens in a new tab)</span></a
                  >
                </p>
                @if (version.pinned === undefined) {
                  <!-- Not known (0.1.0's compose.yml does not hand WILCO_IMAGE on): the step for a pinned install, in case. -->
                  <p class="wl-hint" i18n>
                    If WILCO_IMAGE in .env names a full version such as {{ version.current }},
                    change it to {{ newest.version }} first.
                  </p>
                }
                <app-code-block
                  [code]="commands"
                  label="Update commands"
                  i18n-label
                  caption="Terminal"
                  i18n-caption
                />
              }
            } @else if (checked(); as checked) {
              <p i18n>This is wilco {{ version.current }}, the newest.</p>
              <p class="wl-hint">{{ checked }}</p>
            } @else {
              <p i18n>This is wilco {{ version.current }}.</p>
            }
          </div>
        }
      </section>
    }
  `,
  styles: `
    /* As the project's Code settings stack their sections: 40 under General, its heading and card. */
    :host {
      display: block;
    }
    section {
      margin-block-start: var(--space-40);
    }
    /* Beside General from 844 px of sheet (org-general-section.css): level with its heading. */
    @container sheet (width >= 844px) {
      section {
        margin-block-start: 0;
      }
    }
    h2 {
      margin: 0 0 var(--space-16);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding: var(--space-28);
    }
    p,
    h3 {
      margin: 0;
    }
    .head,
    .steps {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-4) var(--space-12);
    }
    /* The quiet line sits close under the line above it; the steps stand a little apart. */
    .wl-hint {
      margin-block-start: calc(var(--space-8) * -1);
    }
    .steps,
    .next {
      margin-block-start: var(--space-8);
    }
    .line-wait {
      inline-size: 40%;
      block-size: var(--space-16);
    }
    .hint-wait {
      inline-size: 25%;
      block-size: var(--space-12);
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-20) var(--space-16);
      }
    }
  `,
})
export class OrgVersionSection {
  protected readonly store = inject(WilcoVersionStore);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly headingRef = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly heading = () => this.headingRef()?.nativeElement ?? null;
  protected readonly retry = new Retry(this.heading);
  protected readonly backups = BACKUPS;
  protected readonly commands = COMMANDS;

  protected readonly release = computed(() => RELEASE.test(this.store.version()?.current ?? ''));
  protected readonly checked = computed(() => {
    const at = this.store.version()?.checkedAt;
    return at ? checkedWords(new Date(at), this.now(), this.locale) : null;
  });

  constructor() {
    const landed = this.store.refresh();
    // The sidebar's line (`#version`), from another page or from this one: once the version is drawn, the heading takes focus and comes into sight (the router does not scroll to a fragment, and the app focuses the page's h1).
    const arrive = () =>
      void landed.then(() =>
        afterNextRender(() => this.heading() && focusHeading(this.host, this.heading), {
          injector: this.injector,
        }),
      );
    const fragment = inject(ActivatedRoute).fragment.subscribe((name) => {
      if (name === 'version') arrive();
    });
    // The line again, already on `#version`: no address changes, so the router skips it and the fragment says nothing new; the heading takes focus all the same.
    const again = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationSkipped && event.url.split('#')[1] === 'version') arrive();
    });
    inject(DestroyRef).onDestroy(() => {
      fragment.unsubscribe();
      again.unsubscribe();
    });
  }

  /** The image's tag for a version: its line ("0.1" of "0.1.2"), or the whole version for an install pinned to one. */
  protected tag(version: string): string {
    const parts = RELEASE.exec(version);
    return parts && !this.store.version()?.pinned ? `${parts[1]}.${parts[2]}` : version;
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }
}

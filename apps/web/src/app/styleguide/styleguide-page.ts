import { Component, Injectable, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { PAGE_HELP, type PageHelp } from '../ui/atoms/page-help';
import { Page } from '../ui/layout/page';
import { Stage } from '../ui/layout/stage';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { Mark } from '../ui/atoms/mark';

export type SamplePage =
  | 'header'
  | 'loading'
  | 'failed'
  | 'retrying'
  | 'missing'
  | 'empty'
  | 'empty-member'
  | 'empty-filtered'
  | 'stage'
  | 'failed-framed'
  | 'missing-framed';

/** The page-level samples: each is a whole page with its one h1, so the styleguide itself keeps one. */
export const SAMPLE_PAGES: readonly { sample: SamplePage; name: string }[] = [
  { sample: 'header', name: $localize`Page header: crumb, a long heading, lead, actions` },
  { sample: 'loading', name: $localize`Loading, with skeleton rows after 300 ms` },
  { sample: 'failed', name: $localize`Loading failed, with Try again` },
  { sample: 'retrying', name: $localize`Trying again: the failed state stays, Try again busy` },
  { sample: 'missing', name: $localize`Not there, with the way back` },
  { sample: 'empty', name: $localize`Empty, for someone who may create` },
  { sample: 'empty-member', name: $localize`Empty, for someone who may not` },
  { sample: 'empty-filtered', name: $localize`Empty: a filter with no match` },
  { sample: 'stage', name: $localize`Stage: a card in the centred column, a foot across the page` },
  { sample: 'failed-framed', name: $localize`Loading failed, in the quiet frame (the issue page)` },
  { sample: 'missing-framed', name: $localize`Not there, in the quiet frame (the issue page)` },
];

/** The header sample's help (help prototype, recommendation 8): its quiet help button, last in the actions; it opens nothing here. */
@Injectable()
class SampleHelp implements PageHelp {
  readonly sample = signal('');
  private readonly open = signal(false);
  readonly title = computed(() =>
    this.sample() === 'header' ? $localize`Plan and ship a release` : null,
  );
  readonly expanded = this.open.asReadonly();
  toggle(): void {
    this.open.update((open) => !open);
  }
}

/** One page-level state of section 5.2 as a whole page, at /styleguide/pages/:sample (invented data only). */
@Component({
  selector: 'app-styleguide-page',
  imports: [
    RouterLink,
    ButtonDirective,
    LinkDirective,
    Icon,
    Mark,
    Page,
    Stage,
    PageHeader,
    PageState,
    EmptyState,
  ],
  host: { class: 'wl-styleguide' },
  providers: [SampleHelp, { provide: PAGE_HELP, useExisting: SampleHelp }],
  template: `
    @if (sample() === 'stage') {
      <!-- The stage stands alone, as sign-in does: it fills the viewport under the bar, so it is not inside a page. -->
      <app-stage>
        <section class="wl-card stage-card">
          <app-page-header
            heading="A stage card"
            i18n-heading
            lead="The card sits in the middle of the stage, as wide as the sign-in card at most."
            i18n-lead
          />
          <button type="button" appButton="ink" size="xl" block i18n>A block button</button>
        </section>
        <footer foot class="wl-quiet stage-foot">
          <span i18n>Runs on wilco</span>&ngsp;<span i18n>Open source</span>
        </footer>
      </app-stage>
    } @else {
      <app-page>
        @switch (sample()) {
          @case ('header') {
            <app-page-header
              heading="Projektverwaltungsübersichtsseite für Außendienstmitarbeiter"
              i18n-heading
              lead="Pick a project to open its issues. A lead wraps at the page width and keeps its measure."
              i18n-lead
            >
              <a crumb appLink tone="quiet" routerLink="/styleguide"
                ><app-icon name="chevron-left" /><ng-container i18n>All projects</ng-container></a
              >
              <button actions type="button" appButton="line" i18n>Settings</button>
              <a actions appButton="accent" routerLink="/styleguide" i18n>New project</a>
            </app-page-header>
          }
          @case ('loading') {
            <app-page-header
              heading="Projects"
              i18n-heading
              lead="Pick a project to open its issues."
              i18n-lead
            />
            <app-page-state kind="loading" message="Loading projects…" i18n-message>
              <div class="wl-list">
                @for (row of rows; track row) {
                  <div class="row">
                    <div class="wl-skeleton tile"></div>
                    <div class="lines">
                      <div class="wl-skeleton name" [style.--w]="row"></div>
                      <div class="wl-skeleton line"></div>
                    </div>
                  </div>
                }
              </div>
            </app-page-state>
          }
          @case ('failed') {
            <app-page-header heading="Projects" i18n-heading />
            <app-page-state
              kind="failed"
              message="The projects could not be loaded."
              i18n-message
              (retry)="tries.set(tries() + 1)"
            />
            <p class="wl-quiet tries" i18n>Tries so far: {{ tries() }}</p>
          }
          @case ('retrying') {
            <app-page-header heading="Projects" i18n-heading />
            <app-page-state
              kind="failed"
              message="The projects could not be loaded."
              i18n-message
              [busy]="true"
            />
          }
          @case ('missing') {
            <app-page-state
              kind="missing"
              heading="Project not found"
              i18n-heading
              message="There is no project with this key, or you cannot see it."
              i18n-message
            >
              <a action appLink routerLink="/styleguide" i18n>All projects</a>
            </app-page-state>
          }
          @case ('failed-framed') {
            <app-page-state
              kind="failed"
              look="framed"
              [heading]="sampleKey"
              message="The issue could not be loaded."
              i18n-message
              (retry)="tries.set(tries() + 1)"
            />
          }
          @case ('missing-framed') {
            <app-page-state
              kind="missing"
              look="framed"
              heading="Issue not found"
              i18n-heading
              message="There is no issue with this key, or you cannot see it. If someone sent you this link, ask them to add you to its project."
              i18n-message
            >
              <a action appLink routerLink="/styleguide" i18n>All projects</a>
            </app-page-state>
          }
          @case ('empty') {
            <app-page-header heading="Projects" i18n-heading lead="Nothing here yet." i18n-lead>
              <a actions appButton="accent" routerLink="/styleguide" i18n>New project</a>
            </app-page-header>
            <app-empty-state
              fill
              scene="first"
              heading="Start with your first project"
              i18n-heading
              lead="A project holds the issues of one team. Pick a template and you can add the first issue a minute from now."
              i18n-lead
            >
              <a appButton="ink" size="md" routerLink="/styleguide" i18n>New project</a>
            </app-empty-state>
          }
          @case ('empty-member') {
            <app-page-header heading="Projects" i18n-heading lead="Nothing here yet." i18n-lead />
            <app-empty-state
              fill
              scene="calm"
              heading="No projects yet"
              i18n-heading
              lead="Ask an Owner or Admin to create one."
              i18n-lead
            />
          }
          @case ('empty-filtered') {
            <app-page-header heading="Issues" i18n-heading lead="Bugs assigned to you." i18n-lead />
            <app-empty-state fill scene="quiet" lead="Nothing matches these filters." i18n-lead>
              <app-mark art tone="quiet" [size]="40" />
              <button type="button" appButton="line" size="md" i18n>Clear filters</button>
            </app-empty-state>
          }
          @default {
            <app-page-header heading="No such sample" i18n-heading>
              <a actions appLink routerLink="/styleguide" i18n>All samples</a>
            </app-page-header>
          }
        }
      </app-page>
    }
  `,
  styles: `
    :host {
      display: block;
      --sk-tile: 48px;
      --sk-name: 16px;
      --sk-line: 12px;
    }
    /* Skeleton rows drawn on the project row's grid: the tile, then the name and the description. */
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-20);
      padding: var(--space-16) var(--space-24);
    }
    .row + .row {
      box-shadow: var(--divider);
    }
    .tile {
      flex-shrink: 0;
      inline-size: var(--sk-tile);
      block-size: var(--sk-tile);
      border-radius: var(--radius-lg);
    }
    .lines {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      flex: 1;
    }
    .name {
      inline-size: var(--w);
      block-size: var(--sk-name);
    }
    .line {
      inline-size: 70%;
      block-size: var(--sk-line);
    }
    .tries {
      margin-block: var(--space-12) 0;
    }
    .stage-card {
      --page-header-space: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      padding: var(--space-36) var(--space-36) var(--space-32);
    }
    .stage-foot {
      display: flex;
      justify-content: space-between;
      gap: var(--space-16);
    }
    /* The sign-in card's narrow padding (sign-in-page.ts), so the sample at 390 px is the layout sign-in has. */
    @media (width < 640px) {
      .stage-card {
        padding: var(--space-28) var(--space-20) var(--space-24);
      }
    }
  `,
})
export class StyleguidePage {
  /** From the address, so anything may come: an unknown name gets the default page. */
  readonly sample = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['sample'] as string)),
    { requireSync: true },
  );
  /** Widths of the skeleton names, so the rows do not look stamped. */
  protected readonly rows = ['30%', '22%', '36%'];
  /** How often Try again was pressed on the failed sample, so the keyboard test sees the press arrive. */
  protected readonly tries = signal(0);
  /** The issue key a framed sample's hidden h1 names. */
  protected readonly sampleKey = 'FLT-449';

  constructor() {
    const help = inject(SampleHelp);
    effect(() => help.sample.set(this.sample()));
  }
}

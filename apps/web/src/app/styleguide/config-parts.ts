import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '../ui/format/date';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';
import { STATUS_COLOURS, type PersonRef, type StatusColour } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { ProjectTile } from '../ui/atoms/project-tile';
import { PropertyDirective } from '../ui/atoms/property';
import { RadioDirective } from '../ui/atoms/radio';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Banner } from '../ui/molecules/banner';
import { Disclosure } from '../ui/molecules/disclosure';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { FormField } from '../ui/molecules/form-field';
import { halves } from '../ui/molecules/halves';
import { Select, type SelectOption } from '../ui/molecules/select';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';
import { answerLater } from './pretend-server';

const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000a01',
  name: 'Anna K.',
  image: null,
};
const SAME_YEAR = 'EEE d MMM, HH:mm';
const OTHER_YEAR = 'EEE d MMM y, HH:mm';
const JAN: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000a03', name: 'Jan S.', image: null };

/** The shared parts milestone 7 added or grew outside the settings controls (settings-* mockups), each in its states for the styleguide's "Configuration parts" section: the banner, the history card's foot, the rail's value control with its refusal, a select with a Clear after a hairline, the compact swatches, a held menu trigger, unavailable and described controls, the quiet chip, the counter and the read-only field, a disclosure with words and a summary that describes it, and a quiet project tile. Imports `ui/` only (the styleguide's boundary); invented data only. */
@Component({
  selector: 'app-config-parts',
  imports: [
    DatePipe,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    CheckboxDirective,
    Chip,
    Face,
    Icon,
    InputDirective,
    MenuHeld,
    MenuItem,
    MenuPanel,
    ProjectTile,
    PropertyDirective,
    RadioDirective,
    StatusGlyph,
    Banner,
    Disclosure,
    EntriesFoot,
    FormField,
    Select,
    SwatchGroup,
  ],
  template: `
    <h3 i18n>Banner</h3>
    <div class="stack">
      <app-banner [icon]="'archive'">
        <ng-container i18n>Fleet is archived. It is read-only.</ng-container>
        <button action type="button" appButton="ink" size="md" i18n>Unarchive</button>
      </app-banner>
      <app-banner [icon]="'archive'" i18n>
        Logistics of northern warehouses is archived. It is read-only.
      </app-banner>
    </div>

    <h3 i18n>History card (Show earlier changes takes a moment)</h3>
    <div class="wl-card history">
      <ol class="wl-entries" aria-label="Sample changes" i18n-aria-label>
        @for (entry of entries(); track $index) {
          <!-- tabindex -1: as in the Changes section, focus goes to the first entry that arrived when the foot goes. -->
          <li tabindex="-1">
            <app-face [person]="entry.who" [size]="22" decorative />
            <span>{{ entry.who.name }}&ngsp;{{ entry.words }}</span>
            <time [attr.datetime]="entry.at">{{ entry.at | date: entry.format }}</time>
          </li>
        }
      </ol>
      @if (entries().length < 4) {
        <app-entries-foot
          [busy]="loading()"
          busyLabel="Loading earlier changes…"
          i18n-busyLabel
          (more)="more()"
          i18n
          >Show earlier changes</app-entries-foot
        >
      }
    </div>

    <h3 i18n>Rail values</h3>
    <dl class="rail">
      <div>
        <dt class="term" i18n>Platforms</dt>
        <dd>
          <app-form-field label="Platforms" i18n-label hideLabel errorSign>
            <button type="button" appProperty aria-label="Platforms: iOS, Android" i18n-aria-label>
              <span class="chips" aria-hidden="true"
                ><app-chip tone="label" i18n>iOS</app-chip>&ngsp;<app-chip tone="label" i18n
                  >Android</app-chip
                ></span
              >
            </button>
          </app-form-field>
        </dd>
      </div>
      <div>
        <dt class="term" i18n>Customer</dt>
        <dd>
          <app-form-field
            label="Customer"
            i18n-label
            hideLabel
            errorSign
            error="Choose a value for Customer; it is required."
            i18n-error
          >
            <button type="button" appProperty aria-label="Customer: None, Required" i18n-aria-label>
              <span class="none" aria-hidden="true" i18n>None</span>&ngsp;<span
                class="required"
                aria-hidden="true"
                i18n
                >Required</span
              >
            </button>
          </app-form-field>
        </dd>
      </div>
      <div>
        <dt class="term" i18n>Region</dt>
        <dd>
          <app-select
            look="property"
            label="Region:"
            i18n-label
            [options]="regions"
            [(value)]="region"
          />
        </dd>
      </div>
    </dl>

    <h3 i18n>Compact swatches (an option's colour)</h3>
    <app-swatch-group
      legend="Colour of Northwind"
      i18n-legend
      compact
      [glyph]="'status'"
      [options]="colours"
      [value]="colour()"
      (chosen)="colour.set($event)"
    />

    <h3 i18n>Held and unavailable controls</h3>
    <div class="row">
      <button
        type="button"
        appButton="ghost"
        size="sm"
        aria-label="More for Bug"
        i18n-aria-label
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="positions"
      >
        <app-icon name="more" />
      </button>
      <button
        type="button"
        appButton="ghost"
        size="sm"
        aria-label="More for Epic, held"
        i18n-aria-label
        [cdkMenuTriggerFor]="menu"
        [cdkMenuPosition]="positions"
        [appMenuHeld]="true"
        [unavailable]="true"
      >
        <app-icon name="more" />
      </button>
      <button
        type="button"
        class="square"
        appButton
        size="sm"
        aria-label="Move Bug up"
        i18n-aria-label
      >
        <app-icon name="arrow-up" />
      </button>
      <button
        type="button"
        appButton="danger"
        [unavailable]="true"
        [describedBy]="'sg-archive-why'"
        i18n
      >
        Archive project
      </button>
      <p id="sg-archive-why" class="why" i18n>Save or discard your changes first.</p>
    </div>
    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        <button type="button" cdkMenuItem appMenuItem i18n>Rename</button>
        <button type="button" cdkMenuItem appMenuItem tone="danger" i18n>Remove Bug…</button>
      </div>
    </ng-template>
    <div class="row">
      <label class="choice"
        ><input type="checkbox" appCheckbox [unavailable]="true" checked /><span i18n
          >Show Due for Task, held</span
        ></label
      >
      <label class="choice"
        ><input type="checkbox" appCheckbox [describedBy]="'sg-types-error'" /><span i18n
          >Show Due for Bug</span
        ></label
      >
      <label class="choice"
        ><input
          type="radio"
          appRadio
          name="sg-show-for"
          [describedBy]="'sg-types-error'"
          checked
        /><span i18n>Chosen types</span></label
      >
      <p id="sg-types-error" class="wl-error">
        <app-icon name="warning" /><ng-container i18n>Choose at least one type.</ng-container>
      </p>
    </div>

    <h3 i18n>Chips, counter and read-only field</h3>
    <div class="row">
      <app-chip tone="quiet" i18n>Default for new issues</app-chip>
      <app-chip tone="quiet" i18n>Retired</app-chip>
    </div>
    <div class="fields">
      <app-form-field
        label="Description"
        i18n-label
        optional
        hint="Shown under the name on the project list."
        i18n-hint
        [counter]="counter()"
      >
        <textarea
          appInput
          rows="2"
          maxlength="200"
          [value]="description()"
          (input)="description.set($any($event.target).value)"
        ></textarea>
      </app-form-field>
      <app-form-field label="Key" i18n-label hint="Keys cannot change yet." i18n-hint readonly>
        <input appInput mono readonly [value]="'LOGISTICS1'" />
      </app-form-field>
    </div>

    <h3 i18n>Disclosure with words and a summary that describes it</h3>
    <app-disclosure heading="Can reach Ready for QA from" i18n-heading described>
      <span toggleText class="target" i18n
        >Can reach <app-status-glyph [color]="'st-readyqa'" />Ready for QA from</span
      >
      <p summary class="summary" i18n>From In progress, Code review</p>
      <p i18n>In progress and Code review move into Ready for QA.</p>
    </app-disclosure>

    <h3 i18n>List in two fixed columns (side by side from 844 px of sheet)</h3>
    <div class="sheet">
      <div class="wl-list wl-pair" role="list" aria-label="Sample columns" i18n-aria-label>
        @for (half of pairs; track $index) {
          <ul role="none">
            @for (name of half; track name) {
              <li class="wl-row pair-row" role="listitem">{{ name }}</li>
            }
          </ul>
        }
      </div>
    </div>

    <h3 i18n>Project tiles, active and archived</h3>
    <div class="row">
      <app-project-tile [project]="{ id: 'flt', key: 'FLT' }" />
      <app-project-tile [project]="{ id: 'old', key: 'OLD' }" quiet />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    /* The page's sheet, so the two columns stand side by side from 844 px here as they do in the settings. */
    .sheet {
      container: sheet / inline-size;
    }
    .pair-row {
      padding: var(--space-16) var(--space-24);
    }
    .stack,
    .fields {
      display: grid;
      gap: var(--space-12);
      max-inline-size: var(--page-form);
    }
    .history {
      max-inline-size: var(--page-form);
      overflow: hidden;
    }
    .rail {
      /* Copies the term column of the Details rail with custom fields (issues/details-rail.ts, .with-fields --rail-label): that token is private to the rail, so a change there is made here too. */
      --sample-rail-label: 112px;
      display: grid;
      gap: var(--space-4);
      max-inline-size: var(--rail-width);
      margin: 0;
    }
    .rail > div {
      display: grid;
      grid-template-columns: var(--sample-rail-label) minmax(0, 1fr);
      align-items: start;
    }
    dt {
      padding-block-start: var(--space-4);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    /* As the rail's .term: a long name ends in an ellipsis instead of wrapping. */
    .term {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* The gap the Workflow section gives its toggle's words (settings/transition-list.ts .target), so the glyph does not touch them. */
    .target {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    dd {
      margin: 0;
      min-inline-size: 0;
    }
    .none,
    .required {
      color: var(--text3);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-16);
    }
    .square {
      --button-width: var(--control-sm);
      --button-pad: 0;
    }
    .why,
    .summary {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .choice {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--space-24);
    }
  `,
})
export class ConfigParts {
  protected readonly positions = MENU_POSITIONS;
  protected readonly colours = colourOptions(STATUS_COLOURS);
  protected readonly colour = signal<StatusColour>('st-review');
  protected readonly regions: readonly SelectOption<string | null>[] = [
    { value: 'north', label: $localize`North` },
    { value: 'south', label: $localize`South` },
    { value: null, label: $localize`Clear`, divided: true },
  ];
  protected readonly region = signal<string | null>('north');
  protected readonly description = signal($localize`Trucks, drivers and the northern depots.`);
  protected readonly counter = computed(
    () => $localize`${this.description().length}:count: of 200`,
  );

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Local times without a zone, so the sample reads the same everywhere; each with the format the Changes section picks for it (the year only outside the current one, fixed here so the sample does not change in January). */
  /** Five rows in reading order: three in the first column, two in the second. */
  protected readonly pairs = halves([
    $localize`To do`,
    $localize`Reopened`,
    $localize`In progress`,
    $localize`Code review`,
    $localize`Ready for QA`,
  ]);
  protected readonly entries = signal([
    {
      who: ANNA,
      words: $localize`showed the field Customer.`,
      at: '2026-11-20T14:35',
      format: SAME_YEAR,
    },
    { who: JAN, words: $localize`made Fleet private.`, at: '2026-11-19T09:12', format: SAME_YEAR },
  ]);
  protected readonly loading = signal(false);

  protected more(): void {
    if (this.loading()) return;
    const first = this.entries().length;
    answerLater(
      this.loading,
      () => {
        this.entries.update((list) => [
          ...list,
          {
            who: ANNA,
            words: $localize`created Fleet.`,
            at: '2026-11-16T08:00',
            format: SAME_YEAR,
          },
          {
            who: JAN,
            words: $localize`changed the name of the issue type Story.`,
            at: '2025-11-03T10:20',
            format: OTHER_YEAR,
          },
        ]);
        // The last page takes the foot away: focus goes to the first entry that arrived, as in the Changes section.
        refocusAfterRender(
          this.injector,
          this.host,
          () => this.host.querySelectorAll<HTMLElement>('ol.wl-entries > li')[first] ?? null,
        );
      },
      this.destroyRef,
    );
  }
}

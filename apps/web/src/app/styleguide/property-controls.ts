import { Component, signal } from '@angular/core';
import type { PersonRef, Priority, Size } from '@wilco/contracts';
import { PersonLabel } from '../ui/atoms/person-label';
import { PRIORITY_NAMES, PriorityLabel } from '../ui/atoms/priority-label';
import { SIZE_NAMES, SIZE_NONE, SizeLabel } from '../ui/atoms/size-label';
import { TypeLabel } from '../ui/atoms/type-label';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';

interface PersonOption extends SelectOption<string | null> {
  face: PersonRef | null;
}
interface TypeOption extends SelectOption<string> {
  type: { name: string; icon: string };
}
interface SizeOption extends SelectOption<Size | null> {
  size: Size | null;
}

/** The select's property look (issue-c-rail frames 01 to 06) in rail-like rows at 340 and 320 px, drawn with the value labels: people with faces and a search, Unassigned first with the empty face; types with their icons; priorities with their glyphs; sizes with their chips, None first; disabled with its reason and busy. Invented data only. */
@Component({
  selector: 'app-property-controls',
  imports: [Select, SelectOptionTemplate, PersonLabel, PriorityLabel, SizeLabel, TypeLabel],
  template: `
    @for (width of widths; track width) {
      <h3 i18n>At {{ width }} px</h3>
      <dl class="rail" [class.compact]="width === 320">
        <div>
          <dt i18n>Assignee</dt>
          <dd>
            <app-select
              look="property"
              [options]="people"
              [(value)]="assignee"
              [searchable]="true"
              searchLabel="Find a person"
              i18n-searchLabel
              label="Assignee:"
              i18n-label
              [noMatch]="nobody"
            >
              <ng-template appSelectOption [appSelectOptionOf]="people" let-option>
                <app-person-label [person]="option.face" [size]="22" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Type</dt>
          <dd>
            <app-select look="property" [options]="types" [(value)]="type" label="Type:" i18n-label>
              <ng-template appSelectOption [appSelectOptionOf]="types" let-option>
                <app-type-label [type]="option.type" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Priority</dt>
          <dd>
            <app-select
              look="property"
              [options]="priorities"
              [(value)]="priority"
              label="Priority:"
              i18n-label
            >
              <ng-template appSelectOption [appSelectOptionOf]="priorities" let-option>
                <app-priority-label [priority]="option.value" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Size</dt>
          <dd>
            <app-select look="property" [options]="sizes" [(value)]="size" label="Size:" i18n-label>
              <!-- The trigger shows the chip alone, as the rail draws it; the list adds the name. -->
              <ng-template
                appSelectOption
                [appSelectOptionOf]="sizes"
                let-option
                let-inTrigger="inTrigger"
              >
                <app-size-label [size]="option.size" [name]="option.label" [chipOnly]="inTrigger" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Long list</dt>
          <dd>
            <app-select
              look="property"
              [options]="crowd"
              [(value)]="reviewer"
              [searchable]="true"
              searchLabel="Find a person"
              i18n-searchLabel
              label="Reviewer:"
              i18n-label
            >
              <ng-template appSelectOption [appSelectOptionOf]="crowd" let-option>
                <app-person-label [person]="option.face" [size]="22" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Disabled</dt>
          <dd>
            <app-select
              look="property"
              [options]="priorities"
              [(value)]="priority"
              label="Priority:"
              i18n-label
              [disabled]="true"
              disabledReason="You can no longer change issues in this project."
              i18n-disabledReason
            >
              <ng-template appSelectOption [appSelectOptionOf]="priorities" let-option>
                <app-priority-label [priority]="option.value" />
              </ng-template>
            </app-select>
          </dd>
        </div>
        <div>
          <dt i18n>Busy</dt>
          <dd>
            <app-select
              look="property"
              [options]="sizes"
              [(value)]="size"
              label="Size:"
              i18n-label
              [busy]="true"
            >
              <ng-template
                appSelectOption
                [appSelectOptionOf]="sizes"
                let-option
                let-inTrigger="inTrigger"
              >
                <app-size-label [size]="option.size" [name]="option.label" [chipOnly]="inTrigger" />
              </ng-template>
            </app-select>
          </dd>
        </div>
      </dl>
    }
    <h3 i18n>Pills</h3>
    <!-- The pill look (the New issue dialog, variant B): set values on a fill, unset ones (Unassigned, no size) as their property's name on an outline. -->
    <div class="pills">
      <app-select look="pill" [options]="types" [(value)]="pillType" label="Type:" i18n-label>
        <ng-template appSelectOption [appSelectOptionOf]="types" let-option>
          <app-type-label [type]="option.type" />
        </ng-template>
      </app-select>
      <app-select
        look="pill"
        [options]="priorities"
        [(value)]="pillPriority"
        label="Priority:"
        i18n-label
      >
        <ng-template appSelectOption [appSelectOptionOf]="priorities" let-option>
          <app-priority-label [priority]="option.value" />
        </ng-template>
      </app-select>
      <app-select
        look="pill"
        [options]="people"
        [(value)]="pillAssignee"
        [searchable]="true"
        searchLabel="Find a person"
        i18n-searchLabel
        label="Assignee:"
        i18n-label
        [noMatch]="nobody"
      >
        <ng-template
          appSelectOption
          [appSelectOptionOf]="people"
          let-option
          let-inTrigger="inTrigger"
        >
          <app-person-label
            [person]="option.face"
            [size]="inTrigger ? 20 : 22"
            [empty]="inTrigger ? assigneeWord : option.label"
          />
        </ng-template>
      </app-select>
      <app-select look="pill" [options]="sizes" [(value)]="pillSize" label="Size:" i18n-label>
        <ng-template
          appSelectOption
          [appSelectOptionOf]="sizes"
          let-option
          let-inTrigger="inTrigger"
        >
          @if (inTrigger && !option.size) {
            <ng-container i18n>Size</ng-container>
          } @else {
            <app-size-label [size]="option.size" [name]="option.label" [chipOnly]="inTrigger" />
          }
        </ng-template>
      </app-select>
      <app-select look="pill" [options]="sprints" [(value)]="pillSprint" label="Sprint:" i18n-label>
        <ng-template
          appSelectOption
          [appSelectOptionOf]="sprints"
          let-option
          let-inTrigger="inTrigger"
        >
          @if (inTrigger) {
            <span class="quiet" i18n>Sprint</span>&ngsp;
          }
          {{ option.label }}
        </ng-template>
      </app-select>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    /* The rail's rows as issue-c-rail draws them: a 96 px label column, 28 px rows, 13/18. */
    .rail {
      --sample-rail-label: 96px;
      --sample-rail-compact: 320px;
      box-sizing: border-box;
      display: grid;
      gap: var(--space-2);
      inline-size: min(100%, var(--rail-width));
      max-inline-size: 100%;
      margin: 0;
      padding: var(--space-16);
      border-radius: var(--radius-card);
      background: var(--card);
      box-shadow: var(--card-shadow);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .rail.compact {
      inline-size: var(--sample-rail-compact);
    }
    .rail > div {
      display: grid;
      grid-template-columns: var(--sample-rail-label) minmax(0, 1fr);
      align-items: start;
    }
    dt {
      display: flex;
      align-items: center;
      min-block-size: var(--control-sm);
      padding-inline-start: var(--space-8);
      color: var(--text2);
    }
    dd {
      margin: 0;
      min-inline-size: 0;
    }
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
      max-inline-size: var(--rail-width);
      padding: var(--space-16);
      border-radius: var(--radius-card);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .quiet {
      font-weight: var(--fw-regular);
      color: var(--text3);
      margin-inline-end: var(--space-6);
    }
  `,
})
export class PropertyControls {
  protected readonly widths = [340, 320] as const;
  protected readonly pillType = signal('task');
  protected readonly pillPriority = signal<Priority>('medium');
  protected readonly pillAssignee = signal<string | null>(null);
  protected readonly pillSize = signal<Size | null>(null);
  protected readonly pillSprint = signal<number | null>(null);
  protected readonly assigneeWord = $localize`Assignee`;
  protected readonly sprints: readonly SelectOption<number | null>[] = [
    { value: null, label: $localize`Backlog` },
    { value: 14, label: $localize`Sprint 14` },
  ];
  protected readonly assignee = signal<string | null>('019aa0c0-0000-7000-8000-000000000002');
  protected readonly people: readonly PersonOption[] = [
    { value: null, label: $localize`Unassigned`, face: null, unset: true },
    ...[
      { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.' },
      { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.' },
      { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr' },
      { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Tom R.' },
      {
        id: '019aa0c0-0000-7000-8000-000000000005',
        name: 'Jan S. – test account for the maintenance crew',
      },
    ].map(({ id, name }) => ({
      value: id,
      label: name,
      face: { id, name, image: null },
    })),
  ];
  /** Forty people: the list scrolls inside itself under the search field. */
  protected readonly reviewer = signal<string | null>(null);
  protected readonly crowd: readonly PersonOption[] = [
    { value: null, label: $localize`Unassigned`, face: null },
    ...Array.from({ length: 40 }, (_, i) => {
      const id = `019aa0c0-0000-7000-8000-0000000001${String(i).padStart(2, '0')}`;
      const name = $localize`Person ${i + 1}:number:`;
      return { value: id, label: name, face: { id, name, image: null } };
    }),
  ];
  /** The people picker's own sentence when nobody matches (issue-c-rail frame 04). */
  protected readonly nobody = (query: string) =>
    $localize`Nobody matches “${query}:query:”. Check the spelling.`;
  protected readonly priority = signal<Priority>('highest');
  protected readonly priorities: readonly SelectOption<Priority>[] = (
    ['highest', 'high', 'medium', 'low', 'lowest'] as const
  ).map((value) => ({ value, label: PRIORITY_NAMES[value] ?? value }));
  protected readonly type = signal('bug');
  protected readonly types: readonly TypeOption[] = (
    [
      ['task', $localize`Task`],
      ['bug', $localize`Bug`],
      ['epic', $localize`Epic`],
    ] as const
  ).map(([icon, name]) => ({ value: icon, label: name, type: { name, icon } }));
  protected readonly size = signal<Size | null>('L');
  protected readonly sizes: readonly SizeOption[] = [
    { value: null, label: SIZE_NONE, size: null, unset: true },
    ...(['XS', 'S', 'M', 'L', 'XL'] as const).map((size) => ({
      value: size,
      label: SIZE_NAMES[size],
      size,
    })),
  ];
}

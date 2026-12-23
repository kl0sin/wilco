import { Component, signal } from '@angular/core';
import { STATUS_COLOURS_BY_CATEGORY, type StatusColour } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Switch } from '../ui/atoms/switch';
import { TypeIcon } from '../ui/atoms/type-icon';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import {
  ReorderList,
  ReorderRowBelow,
  ReorderRowEnd,
  ReorderRowTemplate,
} from '../ui/molecules/reorder-list';
import { SaveBar } from '../ui/molecules/save-bar';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';
import { answerLater, reordered } from './pretend-server';
import { browserZones, zoneOptions } from '../settings/time-zones';
import { ZoneSelect } from '../settings/zone-select';

interface Kind {
  id: string;
  name: string;
  icon: string;
  level: string;
}

/** Invented issue types; each list gets its own ids, so no two rows on the page share a slide name. */
const kinds = (list: number): Kind[] =>
  [
    ['Task', 'task', 'Standard'],
    ['Incident', 'bug', 'Standard'],
    ['Bug', 'bug', 'Standard'],
    ['Epic', 'epic', 'Epic'],
    // 50 characters, to wrap inside its row at 390 px (settings-types frame 15).
    ['Service request – periodic inspection for tractors', 'bug', 'Standard'],
  ].map(([name = '', icon = '', level = ''], index) => ({
    id: `019aa0c0-0000-7000-8000-0000000${list}000${index}`,
    name,
    icon,
    level,
  }));

interface Done {
  id: string;
  name: string;
  color: StatusColour;
  resolutions: readonly string[];
}

/** The parts of milestone 7 (settings-controls mockup) in their states, for the styleguide's "Settings controls" section: the switch, the reorderable list and the swatch group. The pretend server takes every change up after a short wait, so the busy state and the announcement after the answer can be seen. Invented data only. */
@Component({
  selector: 'app-settings-controls',
  imports: [
    CheckboxDirective,
    Chip,
    Switch,
    TypeIcon,
    FormField,
    InputDirective,
    ReorderList,
    ReorderRowTemplate,
    ReorderRowEnd,
    ReorderRowBelow,
    StatusGlyph,
    SwatchGroup,
    SaveBar,
    ZoneSelect,
  ],
  template: `
    <h3 i18n>Switch</h3>
    <ul class="switches">
      <li>
        <span id="sg-switch-fleet" i18n>Show in Fleet</span>
        <app-switch
          labelledBy="sg-switch-fleet"
          [checked]="shown()"
          [busy]="switching()"
          (toggled)="toggle($event)"
        />
      </li>
      <li>
        <span id="sg-switch-on" i18n>Customer required</span>
        <app-switch labelledBy="sg-switch-on" [describedBy]="'sg-switch-on-why'" [checked]="true" />
        <span id="sg-switch-on-why" class="why" i18n
          >Asked when someone clears it. Existing issues are not blocked.</span
        >
      </li>
      <li>
        <span id="sg-switch-busy" i18n>Release note required</span>
        <app-switch labelledBy="sg-switch-busy" [busy]="true" />
      </li>
      <li>
        <app-form-field
          label="Needs design required"
          i18n-label
          hint="A checkbox is never required."
          i18n-hint
        >
          <app-switch [disabled]="true" />
        </app-form-field>
      </li>
    </ul>

    <h3 i18n>Reorderable list (moves are taken up after a moment)</h3>
    <app-reorder-list
      class="list"
      label="Issue types"
      i18n-label
      [items]="types()"
      [nameOf]="nameOf"
      [idOf]="idOf"
      [busy]="moving()"
      (moved)="move($event)"
    >
      <ng-template appReorderRow [appReorderRowOf]="types()" let-type>
        <span class="type"
          ><span class="title"
            ><span class="glyph"
              ><app-type-icon [icon]="type.icon" [name]="type.name" aria-hidden="true" /></span
            ><b>{{ type.name }}</b></span
          ><app-chip>{{ type.level }}</app-chip></span
        >
      </ng-template>
    </app-reorder-list>

    <h3 i18n>Reorderable list, read-only, and with one item</h3>
    <app-reorder-list
      class="list"
      label="Issue types, read-only"
      i18n-label
      [items]="readOnly"
      [nameOf]="nameOf"
      [idOf]="idOf"
      [disabled]="true"
    >
      <ng-template appReorderRow [appReorderRowOf]="readOnly" let-type>
        <span class="type"
          ><b>{{ type.name }}</b></span
        >
      </ng-template>
    </app-reorder-list>
    <app-reorder-list
      class="list"
      label="One issue type"
      i18n-label
      [items]="single"
      [nameOf]="nameOf"
      [idOf]="idOf"
    >
      <ng-template appReorderRow [appReorderRowOf]="single" let-type>
        <span class="type"
          ><b>{{ type.name }}</b></span
        >
      </ng-template>
      <ng-template appReorderRowEnd [appReorderRowEndOf]="single" let-type>
        <app-chip>{{ type.level }}</app-chip>
      </ng-template>
    </app-reorder-list>

    <h3 i18n>Reorderable list inside a card, with a line under each row</h3>
    <div class="wl-card list card">
      <app-reorder-list
        label="Done"
        i18n-label
        [framed]="false"
        [items]="doneStatuses()"
        [nameOf]="statusName"
        [idOf]="statusId"
        [busy]="movingDone()"
        (moved)="moveDone($event)"
      >
        <ng-template appReorderRow [appReorderRowOf]="doneStatuses()" let-status>
          <span class="type"
            ><app-status-glyph [color]="status.color" /><b>{{ status.name }}</b></span
          >
        </ng-template>
        <ng-template appReorderRowBelow [appReorderRowBelowOf]="doneStatuses()" let-status>
          <span class="chips">
            @for (resolution of status.resolutions; track resolution) {
              <app-chip tone="label" [title]="resolution">{{ resolution }}</app-chip>&ngsp;
            } @empty {
              <span class="why" i18n>No resolutions.</span>
            }
          </span>
        </ng-template>
      </app-reorder-list>
    </div>

    <h3 i18n>Time zone picker (the organisation’s settings)</h3>
    <app-form-field
      class="zone"
      label="Time zone"
      i18n-label
      hint="Wednesday 25 November, 07:00 UTC: Warsaw is the browser’s zone, UTC the saved one. Try “tok”, “calc” or “+5:30”."
      i18n-hint
    >
      <app-zone-select [zones]="zones" [(value)]="zone" />
    </app-form-field>

    <h3 i18n>Colour swatch group</h3>
    <div class="swatches">
      <app-swatch-group
        legend="Colour"
        i18n-legend
        [glyph]="'status'"
        [options]="allColours"
        [value]="colour()"
        (chosen)="colour.set($event)"
      />
      <app-swatch-group
        legend="Colour of In QA"
        i18n-legend
        [glyph]="'status'"
        [options]="inProgress"
        [value]="inQa()"
        (chosen)="inQa.set($event)"
      />
      <app-swatch-group
        legend="Colour of Closed, read-only"
        i18n-legend
        [glyph]="'status'"
        [options]="done"
        value="st-closed"
        [disabled]="true"
      />
      <app-swatch-group
        legend="Icon"
        i18n-legend
        [glyph]="'type'"
        [options]="icons"
        [value]="icon()"
        (chosen)="icon.set($event)"
      />
    </div>

    <h3 i18n>Save bar (change the name to see it; saving takes a moment)</h3>
    <div class="draft">
      <app-form-field label="Settings sample name" i18n-label>
        <input
          appInput
          autocomplete="off"
          [value]="draft()"
          (input)="edit($any($event.target).value)"
        />
      </app-form-field>
      <label class="tell"
        ><input
          type="checkbox"
          appCheckbox
          [checked]="tell()"
          (change)="tell.set($any($event.target).checked)"
        /><span i18n>After a save, say what now happens</span></label
      >
      <app-save-bar
        [dirty]="draft() !== stored()"
        [busy]="saving()"
        [saved]="saved()"
        [savedWords]="tell() ? tellWords : null"
        (save)="save()"
        (discard)="draft.set(stored())"
      />
    </div>
  `,
  styles: `
    .zone {
      max-inline-size: var(--auth-width);
    }
    .switches {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-16) var(--space-32);
    }
    .switches li {
      display: flex;
      align-items: center;
      gap: var(--space-10);
    }
    .list {
      max-inline-size: var(--page-form);
      margin-block-end: var(--space-16);
    }
    /* As the issue types section draws a row: the icon beside the name's first line, the chips after the name. */
    .type {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
    }
    .title {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    .glyph {
      display: flex;
      flex: none;
      align-items: center;
      block-size: var(--lh-body);
    }
    .title b {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    .card {
      overflow: hidden;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-6);
    }
    .why {
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .swatches {
      display: grid;
      gap: var(--space-24);
    }
    .draft {
      max-inline-size: var(--page-form);
    }
    .tell {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--space-24);
      margin-block-start: var(--space-12);
    }
  `,
})
export class SettingsControls {
  /** Every zone this browser knows, at a fixed moment, so the picker reads the same on every visit. */
  protected readonly zones = zoneOptions(
    new Date('2026-11-25T07:00:00Z'),
    browserZones('Europe/Warsaw'),
    { browser: 'Europe/Warsaw', saved: 'UTC' },
  );
  protected readonly zone = signal('UTC');
  protected readonly shown = signal(false);
  protected readonly switching = signal(false);
  protected readonly types = signal<readonly Kind[]>(kinds(1));
  protected readonly moving = signal(false);
  protected readonly readOnly = kinds(2);
  protected readonly single = kinds(3).slice(0, 1);
  protected readonly nameOf = (kind: Kind) => kind.name;
  protected readonly idOf = (kind: Kind) => kind.id;

  /** Two done statuses: one with resolutions, one without. */
  protected readonly doneStatuses = signal<readonly Done[]>([
    {
      id: '019aa0c0-0000-7000-8000-000000004001',
      name: $localize`Closed`,
      color: 'st-closed',
      resolutions: [$localize`Duplicate`, $localize`Won’t do`, $localize`No repro`],
    },
    {
      id: '019aa0c0-0000-7000-8000-000000004002',
      name: $localize`Done`,
      color: 'st-done',
      resolutions: [],
    },
  ]);
  protected readonly movingDone = signal(false);
  protected readonly statusName = (status: Done) => status.name;
  protected readonly statusId = (status: Done) => status.id;

  protected readonly allColours = colourOptions();
  protected readonly inProgress = colourOptions(STATUS_COLOURS_BY_CATEGORY.in_progress);
  protected readonly done = colourOptions(STATUS_COLOURS_BY_CATEGORY.done);
  protected readonly colour = signal<StatusColour>('st-todo');
  protected readonly inQa = signal<StatusColour>('st-inqa');
  protected readonly icons = [
    { value: 'task', label: $localize`Task` },
    { value: 'bug', label: $localize`Bug` },
    { value: 'epic', label: $localize`Epic` },
  ];
  protected readonly icon = signal('task');

  protected readonly stored = signal('Fleet');
  protected readonly draft = signal('Fleet');
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  /** The words Settings › Code's first Save leaves in the bar (code settings setup design). */
  protected readonly tell = signal(false);
  protected readonly tellWords = $localize`Saved. From now on, branches, pull requests and commits that name a Dispatch issue show on it.`;

  protected edit(value: string): void {
    this.draft.set(value);
    this.saved.set(false);
  }

  protected save(): void {
    answerLater(this.saving, () => {
      this.stored.set(this.draft());
      this.saved.set(true);
    });
  }

  protected moveDone(move: { from: number; to: number }): void {
    answerLater(this.movingDone, () => this.doneStatuses.update((list) => reordered(list, move)));
  }

  protected toggle(on: boolean): void {
    answerLater(this.switching, () => this.shown.set(on));
  }

  protected move(move: { from: number; to: number }): void {
    answerLater(this.moving, () => this.types.update((list) => reordered(list, move)));
  }
}

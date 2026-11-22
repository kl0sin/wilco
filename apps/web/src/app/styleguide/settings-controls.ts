import { Component, signal } from '@angular/core';
import { STATUS_COLOURS_BY_CATEGORY, type StatusColour } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { Switch } from '../ui/atoms/switch';
import { TypeIcon } from '../ui/atoms/type-icon';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { ReorderList, ReorderRowEnd, ReorderRowTemplate } from '../ui/molecules/reorder-list';
import { SaveBar } from '../ui/molecules/save-bar';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';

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

/** How long the styleguide's pretend server takes to answer a move or a switch. */
const ANSWER_MS = 700;

/** The parts of milestone 7 (settings-controls mockup) in their states, for the styleguide's "Settings controls" section: the switch, the reorderable list and the swatch group. The pretend server takes every change up after a short wait, so the busy state and the announcement after the answer can be seen. Invented data only. */
@Component({
  selector: 'app-settings-controls',
  imports: [
    Chip,
    Switch,
    TypeIcon,
    FormField,
    InputDirective,
    ReorderList,
    ReorderRowTemplate,
    ReorderRowEnd,
    SwatchGroup,
    SaveBar,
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
        <app-switch labelledBy="sg-switch-on" [checked]="true" />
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
      <app-save-bar
        [dirty]="draft() !== stored()"
        [busy]="saving()"
        [saved]="saved()"
        (save)="save()"
        (discard)="draft.set(stored())"
      />
    </div>
  `,
  styles: `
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
    .swatches {
      display: grid;
      gap: var(--space-24);
    }
    .draft {
      max-inline-size: var(--page-form);
    }
  `,
})
export class SettingsControls {
  protected readonly shown = signal(false);
  protected readonly switching = signal(false);
  protected readonly types = signal<readonly Kind[]>(kinds(1));
  protected readonly moving = signal(false);
  protected readonly readOnly = kinds(2);
  protected readonly single = kinds(3).slice(0, 1);
  protected readonly nameOf = (kind: Kind) => kind.name;
  protected readonly idOf = (kind: Kind) => kind.id;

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

  protected edit(value: string): void {
    this.draft.set(value);
    this.saved.set(false);
  }

  protected save(): void {
    this.saving.set(true);
    setTimeout(() => {
      this.stored.set(this.draft());
      this.saving.set(false);
      this.saved.set(true);
    }, ANSWER_MS);
  }

  protected toggle(on: boolean): void {
    this.switching.set(true);
    setTimeout(() => {
      this.shown.set(on);
      this.switching.set(false);
    }, ANSWER_MS);
  }

  protected move({ from, to }: { from: number; to: number }): void {
    this.moving.set(true);
    setTimeout(() => {
      const order = [...this.types()];
      const [item] = order.splice(from, 1);
      if (item) order.splice(to, 0, item);
      this.types.set(order);
      this.moving.set(false);
    }, ANSWER_MS);
  }
}

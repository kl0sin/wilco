import { Component, computed, input, output, viewChild } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';

type ParentOption = SelectOption<string | null> & { epic?: EpicRef };

const option = (epic: EpicRef): ParentOption => ({
  value: epic.key,
  label: `${epic.key}, ${epic.title}`,
  epic,
});

/** The Parent row's value in Details (epics design, "The web: the Parent row"): the epic's key in the rail's mono and then its tag, as tall as every other row (`--prop-row`) until the epic's name takes more lines. For a person who may change the issue it is the rail's property select: "No epic", then the project's epics with key and tag, a search ("Find an epic") and the hint; before the epics are read it shows the issue's own epic. Otherwise the same line as text. Tells the key picked, or null; nothing for the epic it has. */
@Component({
  selector: 'app-parent-property',
  imports: [EpicTag, Select, SelectOptionTemplate],
  template: `
    @if (canEdit()) {
      <app-select
        look="property"
        [snug]="snug()"
        [options]="options()"
        [value]="parent()?.key ?? null"
        controlled
        (picked)="pick($event)"
        [fallback]="shown()"
        searchable
        searchLabel="Find an epic"
        i18n-searchLabel
        [hint]="hint()"
        [menuMin]="360"
        (searched)="search($event)"
        label="Parent:"
        i18n-label
      >
        <ng-template
          appSelectOption
          [appSelectOptionOf]="options()"
          let-option
          let-inTrigger="inTrigger"
        >
          @if (option.epic; as epic) {
            <span class="line"
              ><span class="key">{{ epic.key }}</span
              >&ngsp;<app-epic-tag [epic]="epic"
            /></span>
          } @else if (inTrigger) {
            <span class="none">{{ none }}</span>
          } @else {
            {{ option.label }}
          }
        </ng-template>
      </app-select>
    } @else {
      <span class="value">
        @if (parent(); as epic) {
          <span class="line" aria-hidden="true"
            ><span class="key">{{ epic.key }}</span
            >&ngsp;<app-epic-tag [epic]="epic"
          /></span>
          <span class="tw:sr-only">{{ epic.key }}, {{ epic.title }}</span>
        } @else {
          <span class="none">{{ none }}</span>
        }
      </span>
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    /* The key keeps its width on the tag's first line, which stands where a one-line value does; the tag's name wraps in whole words. */
    .line {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      min-inline-size: 0;
      margin-block: calc((var(--prop-row, var(--control-tag)) - var(--control-tag)) / 2);
    }
    /* The key in the rail's mono (as Created), in the ink around it, so a chosen option's fill keeps it legible. */
    .key {
      flex: none;
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--control-tag);
      font-variant-numeric: tabular-nums;
    }
    app-epic-tag {
      flex: 0 1 auto;
      min-inline-size: 0;
    }
    .none {
      color: var(--text3);
    }
    /* A read-only value starts where a select's value does, as the rail's other values. */
    .value {
      display: flex;
      align-items: center;
      min-block-size: var(--prop-row);
      min-inline-size: 0;
      padding-inline: var(--space-8);
    }
  `,
})
export class ParentProperty {
  /** The issue's live epic, or null. */
  readonly parent = input.required<EpicRef | null>();
  /** The project's epics, null until read. */
  readonly epics = input.required<readonly EpicRef[] | null>();
  /** The epics read are all there are: the menu's own search is enough. */
  readonly complete = input(true);
  /** The project's name, for the hint. */
  readonly project = input.required<string>();
  readonly canEdit = input(false);
  /** As wide as its value, while a who-tag stands after it (details rail). */
  readonly snug = input(false);
  readonly picked = output<string | null>();
  /** What was typed, when the epics read are not all there are. */
  readonly searched = output<string>();
  protected readonly none = $localize`None`;
  protected readonly options = computed<readonly ParentOption[]>(() => [
    { value: null, label: $localize`No epic`, shownAs: this.none },
    ...(this.epics() ?? []).map(option),
  ]);
  /** The issue's epic when the list does not hold it (not read yet, or past its first page). */
  protected readonly shown = computed(() => {
    const parent = this.parent();
    return parent ? option(parent) : undefined;
  });
  protected readonly hint = computed(
    () => $localize`Only epics of ${this.project()}:project: can be parents.`,
  );

  private readonly select = viewChild(Select);

  focus(): void {
    this.select()?.focus();
  }

  protected pick(key: string | null): void {
    if (key !== (this.parent()?.key ?? null)) this.picked.emit(key);
  }

  protected search(text: string): void {
    if (text && !this.complete()) this.searched.emit(text);
  }
}

import { Component, computed, input, model } from '@angular/core';
import type { IssueType } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption } from '../ui/molecules/select';

/** A kind of request as the save bar's draft holds it: its id once saved. */
export interface KindDraft {
  id?: string;
  label: string;
  description: string;
  typeId: string;
}

/** "Kinds of request" (Customer Service prototype, screen 7): each kind its label, the issue type it becomes and the one line customers read under it, with Remove; "Add a kind" under them. Only standard types are offered (an epic is refused by the API). The last kind stays while Customer Service is on. Presentational: it edits `kinds` and says a refused label under its row. */
@Component({
  selector: 'app-kinds-editor',
  imports: [ButtonDirective, FormField, Icon, InputDirective, Select, TypeIcon],
  template: `
    <ul class="kinds">
      @for (kind of kinds(); track $index; let i = $index) {
        <li class="kind">
          @let type = typeOf(kind.typeId);
          <span class="glyph">
            @if (type) {
              <app-type-icon [icon]="type.icon" [name]="type.name" />
            }
          </span>
          <app-form-field
            class="label"
            [label]="i ? labelOf(i) : labelWord"
            [hideLabel]="i > 0"
            [readonly]="readonly()"
            [error]="errors()[i] ?? null"
          >
            <input
              appInput
              autocomplete="off"
              maxlength="60"
              [readOnly]="readonly()"
              [value]="kind.label"
              (input)="edit(i, { label: $any($event.target).value })"
            />
          </app-form-field>
          <app-form-field class="type" [label]="i ? becomesOf(i) : becomesWord" [hideLabel]="i > 0">
            <app-select
              [options]="typeOptions()"
              [disabled]="readonly()"
              [value]="kind.typeId"
              (valueChange)="edit(i, { typeId: $event })"
            />
          </app-form-field>
          <app-form-field
            class="line"
            [label]="i ? lineOf(i) : lineWord"
            [hideLabel]="i > 0"
            [readonly]="readonly()"
          >
            <input
              appInput
              autocomplete="off"
              maxlength="160"
              [readOnly]="readonly()"
              [value]="kind.description"
              (input)="edit(i, { description: $any($event.target).value })"
            />
          </app-form-field>
          @if (!readonly()) {
            <button
              type="button"
              class="remove"
              appButton="ghost"
              size="sm"
              [unavailable]="kinds().length === 1 && keepOne()"
              [attr.aria-label]="removeLabel(kind.label)"
              (click)="remove(i)"
              i18n
            >
              Remove
            </button>
          }
        </li>
      }
    </ul>
    @if (!readonly()) {
      <div class="foot">
        <button
          type="button"
          appButton
          size="md"
          [unavailable]="kinds().length >= 20"
          (click)="add()"
        >
          <app-icon name="plus" [size]="14" /><ng-container i18n>Add a kind</ng-container>
        </button>
        @if (kinds().length === 1 && keepOne()) {
          <span class="hint" i18n>The last kind stays while Customer Service is on.</span>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .kinds {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .kind {
      display: grid;
      grid-template-columns: var(--space-24) minmax(0, 1fr) minmax(0, 0.6fr) auto;
      grid-template-areas:
        'glyph label type .'
        '. line line remove';
      align-items: end;
      gap: var(--space-10) var(--space-12);
      padding-block: var(--space-16);
    }
    .kind + .kind {
      box-shadow: var(--divider);
    }
    .glyph {
      grid-area: glyph;
      align-self: end;
      display: flex;
      align-items: center;
      block-size: var(--control-xl);
    }
    .label {
      grid-area: label;
    }
    .type {
      grid-area: type;
    }
    .line {
      grid-area: line;
    }
    .remove {
      grid-area: remove;
      align-self: center;
    }
    .foot {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-12);
      padding-block-start: var(--space-16);
      box-shadow: var(--divider);
    }
    .hint {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    @container sheet (width < 640px) {
      .kind {
        grid-template-columns: var(--space-24) minmax(0, 1fr);
        grid-template-areas:
          'glyph label'
          '. type'
          '. line'
          '. remove';
      }
      .remove {
        justify-self: start;
      }
    }
  `,
})
export class KindsEditor {
  readonly kinds = model.required<readonly KindDraft[]>();
  /** The project's issue types; only standard ones are offered. */
  readonly types = input.required<readonly IssueType[]>();
  readonly readonly = input(false);
  /** Whether one kind must stay (Customer Service is on). */
  readonly keepOne = input(true);
  /** A refused label's words, by the kind's place. */
  readonly errors = input<Readonly<Record<number, string>>>({});

  protected readonly labelWord = $localize`Label`;
  protected readonly becomesWord = $localize`Becomes`;
  protected readonly lineWord = $localize`One line under it`;
  protected readonly typeOptions = computed<SelectOption<string>[]>(() =>
    this.types()
      .filter((type) => type.level === 'standard')
      .map((type) => ({ value: type.id, label: type.name })),
  );

  protected typeOf(id: string): IssueType | undefined {
    return this.types().find((type) => type.id === id);
  }

  protected labelOf(i: number): string {
    return $localize`Label of kind ${i + 1}:n:`;
  }
  protected becomesOf(i: number): string {
    return $localize`Becomes (kind ${i + 1}:n:)`;
  }
  protected lineOf(i: number): string {
    return $localize`One line under it (kind ${i + 1}:n:)`;
  }
  protected removeLabel(label: string): string {
    return label.trim() ? $localize`Remove “${label.trim()}:label:”` : $localize`Remove this kind`;
  }

  protected edit(at: number, change: Partial<KindDraft>): void {
    this.kinds.update((kinds) =>
      kinds.map((kind, i) => (i === at ? { ...kind, ...change } : kind)),
    );
  }

  protected remove(at: number): void {
    if (this.kinds().length === 1 && this.keepOne()) return;
    this.kinds.update((kinds) => kinds.filter((_, i) => i !== at));
  }

  protected add(): void {
    const first = this.typeOptions()[0];
    if (!first || this.kinds().length >= 20) return;
    this.kinds.update((kinds) => [...kinds, { label: '', description: '', typeId: first.value }]);
  }
}

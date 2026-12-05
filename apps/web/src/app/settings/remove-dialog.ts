import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { Component, Injector, computed, inject, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { DialogCard, openDialogCard, type DialogIds } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';
import { Enter } from '../ui/atoms/enter-leave';

/** Where a removed status's or type's issues go (decision 7), and for a status with resolutions which one they get. Empty when no issue uses it. */
export interface RemoveChoice {
  moveTo?: string;
  resolution?: string;
}

/** A place the issues may go: an active type of the same level, or an active status; `glyph` is the type's icon or the status's palette token. */
export interface RemoveTarget {
  id: string;
  name: string;
  glyph: string;
  resolutions: readonly string[];
}

export interface RemoveDialogData {
  kind: 'type' | 'status';
  name: string;
  /** Read again after a refusal, so the dialog follows the settings as they are now. */
  inUse: () => boolean;
  targets: () => readonly RemoveTarget[];
  /** Sends the removal: null when it is done or the page has said why not (the dialog closes), or the sentence to show under the choice (it stays open: a destination that went meanwhile). */
  remove: (choice: RemoveChoice) => Promise<string | null>;
}

interface Option extends SelectOption<string | null> {
  glyph: string;
}

type CardData = RemoveDialogData & DialogIds;

/** "Remove Bug?" (settings-types frames 05 to 09, settings-statuses frame 06), in the dialog card: when issues use it, the select "Move its issues to" (only the targets the page gives) and, for a status target with resolutions, "Resolution"; the danger action, held (focusable, described by the sentence that says what to choose) until a choice is made, busy while the removal runs, with the dialog kept open on a refusal it can explain. Focus starts on Cancel; Escape and the backdrop cancel, except while the removal runs; focus returns to the trigger. */
@Component({
  selector: 'app-remove-dialog',
  imports: [
    Enter,
    ButtonDirective,
    DialogCard,
    FormField,
    Select,
    SelectOptionTemplate,
    StatusGlyph,
    TypeIcon,
  ],
  template: `
    <app-dialog-card [heading]="heading">
      @if (!inUse()) {
        <ng-container i18n>No issue uses {{ data.name }}.</ng-container>
      } @else if (data.kind === 'type') {
        <ng-container i18n>Issues use {{ data.name }}. Choose the type they move to.</ng-container>
      } @else {
        <ng-container i18n
          >Issues use {{ data.name }}. Choose the status they move to.</ng-container
        >
      }
      @if (inUse()) {
        <div class="choices" cardExtra>
          <app-form-field #moveField label="Move its issues to" i18n-label [error]="error()">
            <app-select
              [options]="options()"
              [value]="moveTo()"
              (valueChange)="choose($event)"
              [placeholder]="placeholder"
            >
              <ng-template appSelectOption [appSelectOptionOf]="options()" let-option>
                <span class="option">
                  @if (data.kind === 'type') {
                    <app-type-icon [icon]="option.glyph" [name]="option.label" aria-hidden="true" />
                  } @else {
                    <app-status-glyph [color]="option.glyph" />
                  }
                  {{ option.label }}
                </span>
              </ng-template>
            </app-select>
          </app-form-field>
          @if (resolutions().length) {
            <app-form-field label="Resolution" i18n-label>
              <app-select
                [options]="resolutionOptions()"
                [(value)]="resolution"
                placeholder="Choose a resolution"
                i18n-placeholder
              />
            </app-form-field>
          }
        </div>
      }
      @if (!inUse() && error(); as error) {
        <p class="wl-error refused" cardExtra [appEnter]="'wl-enter'">{{ error }}</p>
      }
      <button
        type="button"
        cardAction
        appButton
        data-autofocus
        [unavailable]="busy()"
        (click)="ref.close()"
        i18n
      >
        Cancel
      </button>
      <button
        type="button"
        cardAction
        appButton="danger"
        [unavailable]="!ready()"
        [describedBy]="ready() ? null : data.bodyId"
        [busy]="busy()"
        busyLabel="Removing…"
        i18n-busyLabel
        (click)="remove()"
        i18n
      >
        Remove {{ data.name }}
      </button>
    </app-dialog-card>
  `,
  styles: `
    :host {
      display: block;
    }
    .refused {
      margin-block-start: var(--space-16);
    }
    .choices {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      margin-block-start: var(--space-20);
    }
    app-select {
      --select-width: 100%;
    }
    .option {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
    }
  `,
})
class RemoveDialogCard {
  protected readonly data = inject<CardData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly injector = inject(Injector);
  private readonly moveField = viewChild<FormField>('moveField');

  /** Bumped after each refusal, so the functions the page gave are read again. */
  private readonly round = signal(0);
  protected readonly inUse = computed(() => (this.round(), this.data.inUse()));
  private readonly targets = computed(() => (this.round(), this.data.targets()));
  protected readonly options = computed<readonly Option[]>(() =>
    this.targets().map((target) => ({ value: target.id, label: target.name, glyph: target.glyph })),
  );
  protected readonly moveTo = signal<string | null>(null);
  protected readonly resolution = signal<string | null>(null);
  protected readonly resolutions = computed(
    () => this.targets().find((target) => target.id === this.moveTo())?.resolutions ?? [],
  );
  protected readonly resolutionOptions = computed(() =>
    this.resolutions().map((value) => ({ value: value as string | null, label: value })),
  );
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly ready = computed(
    () =>
      !this.inUse() ||
      (this.moveTo() !== null && (!this.resolutions().length || this.resolution() !== null)),
  );
  protected readonly heading = $localize`Remove ${this.data.name}:name:?`;
  protected readonly placeholder =
    this.data.kind === 'type' ? $localize`Choose a type` : $localize`Choose a status`;

  protected choose(id: string | null): void {
    this.moveTo.set(id);
    this.resolution.set(null);
    this.error.set(null);
  }

  protected async remove(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    const moveTo = this.moveTo();
    const resolution = this.resolution();
    const choice: RemoveChoice = {};
    if (this.inUse() && moveTo !== null) choice.moveTo = moveTo;
    if (this.inUse() && this.resolutions().length && resolution !== null)
      choice.resolution = resolution;
    this.busy.set(true);
    // Escape and the backdrop wait too: the removal is on its way, and what it comes to is said here.
    this.ref.disableClose = true;
    const refused = await this.data.remove(choice);
    this.busy.set(false);
    this.ref.disableClose = false;
    if (refused === null) {
      this.ref.close();
      return;
    }
    this.round.update((n) => n + 1);
    if (!this.targets().some((target) => target.id === this.moveTo())) this.choose(null);
    this.error.set(refused);
    // The choice is the field the sentence is about: focus goes there and its description says it; with no choice to make, it is said where Remove kept the focus.
    if (this.inUse()) this.moveField()?.focus();
    else announcePolitely(this.injector, refused, () => this.error() === refused);
  }
}

/** Opens "Remove Bug?" and resolves when it has closed, removed or not. */
export async function openRemoveDialog(dialog: Dialog, data: RemoveDialogData): Promise<void> {
  await firstValueFrom(
    openDialogCard<void, RemoveDialogData, RemoveDialogCard>(dialog, RemoveDialogCard, data).closed,
  );
}

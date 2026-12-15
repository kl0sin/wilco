import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import {
  STATUS_COLOURS,
  type ChangeField,
  type CreateField,
  type CustomField,
  type CustomFieldType,
  type StatusColour,
} from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { FieldGroup } from '../ui/molecules/field-group';
import { FormField } from '../ui/molecules/form-field';
import { Select } from '../ui/molecules/select';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';
import { StatusColourButton } from './status-colour';
import { FIELD_KINDS, FIELD_KIND_OPTIONS, hasOptions } from './field-kinds';
import { moveLabel, moved, movedSentence } from './row-moves';
import { ToastClear } from '../ui/atoms/toast-clear';

/** At most this many options on a field, retired ones included (decision 19). */
const MOST = 50;

let forms = 0;

/** One option as the form holds it: `id` for a stored one (never removed, only retired), `key` for the form's own bookkeeping. */
interface Row {
  key: number;
  id: string | null;
  label: string;
  color: StatusColour;
  retired: boolean;
}

/** Creates a field (name, type, options) or edits one (name, options; the type as text), settings-org-fields frames 03 to 05 and 11 (plan M7 Task 22, decision 19). The options editor shows for select and multi-select: each active option a label field, its colour as compact swatches in its row (never a radio group inside a menu), Move up and Move down, and Retire for a stored option or Remove for a new one; retired options after them, struck through with "Retired" and Restore; "Add option" up to 50 options, retired ones included. Nothing is sent before Create field or Save, which emits the body: names trimmed, empty new options left out, active options in their order and then the retired ones. Refused here: an empty name ("Enter a name."), a stored option emptied ("Enter a label."), two active options alike in any case ("Each option once.", on the second). `errors` are the server's (`name: taken` says "A field named Customer exists."); every error focuses its field. Presentational: the page sends and shows the outcome. */
@Component({
  selector: 'app-field-form',
  imports: [
    ButtonDirective,
    Chip,
    FieldGroup,
    FormField,
    Icon,
    InputDirective,
    Select,
    StatusColourButton,
    StatusGlyph,
    SwatchGroup,
    ToastClear,
  ],
  templateUrl: './field-form.html',
  styleUrl: './field-form.css',
})
export class FieldForm {
  /** The field edited, or null to create one. */
  readonly field = input<CustomField | null>(null);
  readonly busy = input(false);
  /** False inside a panel that is the box already (the Ideas list's Columns): no card of its own. */
  readonly framed = input(true);
  /** Inside a menu panel (the Ideas list's Columns › Options): the panel names the field, so the heading is for screen readers only, the type and the colours' explanation are left out, options are plain rows, each colour one swatch button opening the colours, and Retire a quiet text button. */
  readonly embedded = input(false);
  /** The server's refusal of the last submit, by body field (`name`, `options`). */
  readonly errors = input<Readonly<Record<string, string>>>({});
  readonly submitted = output<CreateField | Omit<ChangeField, 'version'>>();
  readonly cancelled = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly nameField = viewChild.required<FormField>('nameField');
  private readonly optionFields = viewChildren<FormField>('optionField');
  protected readonly id = `wl-field-form-${++forms}`;
  protected readonly kinds = FIELD_KIND_OPTIONS;
  protected readonly colours = colourOptions();
  private next = 0;

  protected readonly name = signal('');
  protected readonly type = signal<CustomFieldType>('text');
  protected readonly rows = signal<readonly Row[]>([]);
  /** Errors found here: on the name, or on one option by its key. */
  private readonly nameProblem = signal<string | null>(null);
  /** The server's word on the name is about the name it was sent: it goes once the person edits the name. */
  private readonly nameEdited = signal(false);
  private readonly optionProblem = signal<{ key: number; text: string } | null>(null);

  private readonly fieldId = computed(() => this.field()?.id ?? null);
  protected readonly editing = computed(() => this.field() !== null);
  protected readonly withOptions = computed(() => hasOptions(this.type()));
  protected readonly active = computed(() => this.rows().filter((row) => !row.retired));
  protected readonly retired = computed(() => this.rows().filter((row) => row.retired));
  protected readonly full = computed(() => this.rows().length >= MOST);
  protected readonly typeWords = computed(() => FIELD_KINDS[this.type()]);
  protected readonly heading = computed(() => {
    const field = this.field();
    return field ? $localize`Edit ${field.name}:name:` : $localize`Create field`;
  });
  protected readonly nameError = computed(() => {
    if (this.nameProblem()) return this.nameProblem();
    const code = this.nameEdited() ? undefined : this.errors()['name'];
    if (code === 'taken') return $localize`A field named ${this.name().trim()}:name: exists.`;
    return code ? $localize`Enter a name of at most 60 characters.` : null;
  });
  /** The server's word on the options as a whole (a label taken among the active options, or one it cannot keep). */
  protected readonly optionsError = computed(() => {
    const code = this.errors()['options'];
    if (!code) return null;
    return code === 'taken'
      ? this.once
      : $localize`These options could not be saved. Check them and save again.`;
  });
  protected readonly once = $localize`Each option once.`;
  protected readonly creatingLabel = $localize`Creating the field…`;
  protected readonly savingLabel = $localize`Saving the field…`;

  constructor() {
    // The field to edit, read when the form opens and when the page hands it another field: never when the same field comes back in a new answer (a conflict read the list again), so what the person typed stays.
    effect(() => {
      this.fieldId();
      untracked(() => {
        const field = this.field();
        this.name.set(field?.name ?? '');
        this.type.set(field?.type ?? 'text');
        this.rows.set((field?.options ?? []).map((option) => ({ key: this.next++, ...option })));
        this.nameProblem.set(null);
        this.optionProblem.set(null);
      });
    });
    // A refusal from the server: focus goes to the field it is about, which says it.
    effect(() => {
      const errors = this.errors();
      untracked(() => {
        this.nameEdited.set(false);
        if (errors['name']) this.nameField().focus();
        else if (errors['options']) {
          const field = this.host.querySelector<HTMLElement>('input[name="option"]');
          if (field) field.focus();
          announcePolitely(this.injector, this.optionsError() ?? '');
        }
      });
    });
  }

  /** The name field, when the page opens the form. */
  focus(): void {
    this.nameField().focus();
  }

  protected optionError(row: Row): string | null {
    const problem = this.optionProblem();
    return problem?.key === row.key ? problem.text : null;
  }

  protected optionLabel(index: number): string {
    return $localize`Option ${index + 1}:position:`;
  }

  protected words(row: Row, index: number): string {
    return row.label.trim() || this.optionLabel(index);
  }

  protected colourLegend(row: Row, index: number): string {
    return $localize`Colour of ${this.words(row, index)}:name:`;
  }

  protected moveLabel(row: Row, index: number, direction: 'up' | 'down'): string {
    return moveLabel(this.words(row, index), direction);
  }

  protected retireLabel(row: Row, index: number): string {
    return $localize`Retire ${this.words(row, index)}:name:`;
  }

  protected removeLabel(row: Row, index: number): string {
    return $localize`Remove ${this.words(row, index)}:name:`;
  }

  protected restoreLabel(row: Row): string {
    return $localize`Restore ${row.label}:name:`;
  }

  protected typeName(name: string): void {
    this.name.set(name);
    this.nameProblem.set(null);
    this.nameEdited.set(true);
  }

  protected edit(key: number, change: Partial<Pick<Row, 'label' | 'color' | 'retired'>>): void {
    this.rows.update((rows) => rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
    if (this.optionProblem()?.key === key) this.optionProblem.set(null);
  }

  /** A new option takes the first colour no active option has yet. */
  protected add(): void {
    if (this.full() || this.busy()) return;
    const used = new Set(this.active().map((row) => row.color));
    const color = STATUS_COLOURS.find((each) => !used.has(each)) ?? STATUS_COLOURS[0];
    const key = this.next++;
    this.rows.update((rows) => [...rows, { key, id: null, label: '', color, retired: false }]);
    this.focusLater(`[data-key="${key}"] input[name="option"]`);
  }

  protected move(index: number, by: -1 | 1): void {
    const row = this.active()[index];
    if (!row || this.busy()) return;
    this.rows.set([...moved(this.active(), index, by), ...this.retired()]);
    announcePolitely(this.injector, movedSentence(this.words(row, index + by), index + by + 1));
    const pressed = by < 0 ? 'up' : 'down';
    const other = by < 0 ? 'down' : 'up';
    this.focusLater(
      `[data-key="${row.key}"] [data-move="${pressed}"]`,
      `[data-key="${row.key}"] [data-move="${other}"]`,
    );
  }

  /** Retire keeps a stored option on the issues that hold it; a new one is just taken out. Focus goes to the next option, or Add option. */
  protected retireOrRemove(row: Row, index: number): void {
    if (this.busy()) return;
    if (row.id === null) this.rows.update((rows) => rows.filter((each) => each.key !== row.key));
    else {
      // Retired options keep the order they had when the form opened.
      const retired = [...this.retired(), { ...row, retired: true }].sort((a, b) => a.key - b.key);
      this.rows.set([...this.active().filter((each) => each.key !== row.key), ...retired]);
    }
    const after = this.active()[index] ?? this.active()[index - 1];
    this.focusLater(
      after ? `[data-key="${after.key}"] input[name="option"]` : '[data-add]',
      '[data-add]',
    );
  }

  protected restore(row: Row): void {
    if (this.busy()) return;
    this.rows.set([
      ...this.active(),
      { ...row, retired: false },
      ...this.retired().filter((each) => each.key !== row.key),
    ]);
    this.focusLater(`[data-key="${row.key}"] input[name="option"]`);
  }

  /** Every problem is marked at once (settings-org-fields frame 11), focus on the first: the name, then the option. */
  protected submit(): void {
    if (this.busy()) return;
    const name = this.name().trim();
    if (!name) this.nameProblem.set($localize`Enter a name.`);
    const options = this.withOptions() ? this.checkedOptions(!name) : [];
    if (!name) {
      this.nameField().focus();
      return;
    }
    if (options === null) return;
    const field = this.field();
    if (field === null) {
      this.submitted.emit({
        name,
        type: this.type(),
        ...(options.length > 0
          ? { options: options.map(({ label, color }) => ({ label, color })) }
          : {}),
      });
      return;
    }
    this.submitted.emit({
      name,
      ...(hasOptions(field.type)
        ? {
            options: options.map(({ id, label, color, retired }) => ({
              ...(id === null ? {} : { id }),
              label,
              color,
              retired,
            })),
          }
        : {}),
    });
  }

  /** Cancel, and Escape anywhere in the form ("Escape closes what opened"; the type's open list sits in an overlay outside the form, so its Escape closes only the list). Nothing while busy. */
  protected cancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  /** The options to send, trimmed, empty new ones left out; null (and the first problem marked, and focused unless something before it has focus) when one does not fit. */
  private checkedOptions(quiet = false): Row[] | null {
    const kept = this.rows()
      .map((row) => ({ ...row, label: row.label.trim() }))
      .filter((row) => row.id !== null || row.label !== '');
    const seen = new Set<string>();
    for (const row of kept.filter((each) => !each.retired)) {
      const problem = !row.label
        ? $localize`Enter a label.`
        : seen.has(row.label.toLocaleLowerCase())
          ? this.once
          : null;
      seen.add(row.label.toLocaleLowerCase());
      if (problem) {
        this.optionProblem.set({ key: row.key, text: problem });
        if (quiet) return null;
        const at = this.active().findIndex((each) => each.key === row.key);
        afterNextRender(() => this.optionFields()[at]?.focus(), { injector: this.injector });
        return null;
      }
    }
    return [...kept.filter((row) => !row.retired), ...kept.filter((row) => row.retired)];
  }

  private focusLater(...selectors: string[]): void {
    afterNextRender(
      () => {
        for (const selector of selectors) {
          const target = this.host.querySelector<HTMLElement>(selector);
          if (target) {
            target.focus();
            return;
          }
        }
      },
      { injector: this.injector },
    );
  }
}

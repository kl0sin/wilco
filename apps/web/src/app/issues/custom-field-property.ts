import { CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  type TemplateRef,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { CustomValue, PersonRef, ProjectField, StatusColour } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { PersonLabel } from '../ui/atoms/person-label';
import { PropertyDirective } from '../ui/atoms/property';
import { ScaleTicks } from '../ui/atoms/scale-ticks';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Switch } from '../ui/atoms/switch';
import { FilterMenu, type FilterOption } from '../ui/molecules/filter-menu';
import { FormField } from '../ui/molecules/form-field';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';
import { dateWords, isEmpty, refusalWords, valueFromInput, valueWords } from './custom-value';

/** One choice of a field's picker: an option (its colour), a person (their face), Clear (the value '': the select keeps null for "no value"), or what the trigger shows for a value none of them is ("None", "Fabrikam (retired)", "Someone"). */
type Choice = SelectOption<string | null> & {
  color?: StatusColour;
  face?: PersonRef | null;
  clear?: boolean;
  none?: boolean;
};

const CLEAR = '';

/** One custom field of an issue in its Details rail (settings-issue-fields frames 01 to 07; plan M7 Task 25, decisions 21, 22, 24): a select and a person as property selects (the options with their glyphs, the people with their faces, "Clear" last while there is a value, a retired option or a person no longer offered shown in the trigger only), a multi-select as checkbox items (the filters' menu) saved when it closes, a checkbox as a switch with Yes or No, and a date, a number or a text as a value that turns into a field in place (Enter or leaving saves, Escape cancels; emptied, it clears). An empty field reads "None", marked "Required" when it is. Each control is named by the field and its value ("Customer: Northwind"); a refused save's sentence (`error`) stands under it and describes it. Read-only, the same values as plain text. Emits the new value, null to clear, only when it differs; the page saves it. */
@Component({
  selector: 'app-custom-field-property',
  imports: [
    CdkMenuTrigger,
    NgTemplateOutlet,
    Chip,
    FilterMenu,
    FormField,
    Icon,
    InputDirective,
    PersonLabel,
    PropertyDirective,
    Select,
    SelectOptionTemplate,
    ScaleTicks,
    StatusGlyph,
    Switch,
  ],
  templateUrl: './custom-field-property.html',
  styleUrl: './custom-field-property.css',
  host: { '[class.quiet-empty]': 'quietEmpty()', '[class.empty]': 'empty()' },
})
export class CustomFieldProperty {
  readonly field = input.required<ProjectField>();
  readonly value = input<CustomValue | null | undefined>(null);
  /** Who a person field may name: the people the issue can be assigned to. */
  readonly people = input<readonly PersonRef[]>([]);
  readonly canEdit = input(false);
  /** The sentence of a refused save of this field, or null. */
  readonly error = input<string | null>(null);
  /** What the open menu of a list field with no option says ("Nothing to choose from. Add options in …", where a person who may add options adds them); "Nothing to choose from." when not given. */
  readonly emptyOptions = input<string>();
  /** An idea's Details (ideas design, "Details"): an empty value reads nothing at rest and "Set" on hover or focus, in place of "None". */
  readonly quietEmpty = input(false, { transform: (value: boolean | '') => value !== false });
  /** A select drawn as a scale (an idea's Impact and Effort, ideas design, "The idea's own fields"): its value as the scale's ticks with the word, as the Ideas list's rows draw it, in the trigger and read-only; the options stay words. */
  readonly scale = input(false);
  /** The scale's levels: the active options' words, lowest first. */
  protected readonly levels = computed(() => this.activeOptions().map((option) => option.label));
  /** Options drawn with their glyphs, a multi-select's as chips; false on an idea's Details, where an option is its word and a multi-select its words joined (ideas design, the template's fields). */
  readonly glyphs = input(true);
  readonly changed = output<CustomValue | null>();
  /** A field in place or the multi-select's menu opened: the page pins the value and version it opened on (review 2026-12-11). */
  readonly opened = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly formField = viewChild(FormField);
  private readonly optionGlyph = viewChild.required<TemplateRef<unknown>>('optionGlyph');
  /** A date, number or text field is open in place. */
  protected readonly editing = signal(false);
  protected readonly draft = signal('');
  /** The browser holds what was typed as no date (a segment of the date input deleted): never read as empty. */
  private readonly badInput = signal(false);
  /** What this part refuses itself: a number that is no number, a date half typed. */
  protected readonly problem = signal<string | null>(null);
  /** The multi-select's checked options while its menu is open. */
  protected readonly checked = signal<readonly string[]>([]);

  protected readonly empty = computed(() => isEmpty(this.value()));
  protected readonly required = computed(() => this.field().required && this.empty());
  /** The value in words; a checkbox never set reads "No", as it is off (frame 02). */
  protected readonly words = computed(() => {
    const field = this.field();
    const value = field.type === 'checkbox' ? this.value() === true : this.value();
    return valueWords(field, value, (id) => this.personName(id)) ?? '';
  });
  protected readonly label = computed(() => $localize`${this.field().name}:field::`);
  private readonly none = $localize`None`;
  private readonly set = $localize`Set`;
  protected get noneWord(): string {
    return this.quietEmpty() ? this.set : this.none;
  }
  private readonly requiredWord = $localize`Required`;
  /** What the value shows: "None" when empty, a date as "12 Dec 2026" (the same day in every zone), else its words. */
  protected readonly shown = computed(() => {
    const value = this.value();
    if (this.empty()) return this.noneWord;
    return this.field().type === 'date' ? dateWords(String(value), this.locale) : this.words();
  });
  /** The words of an empty value, "Required" too when it is: what the control draws, in the order drawn. */
  private readonly emptyWords = computed(() =>
    this.required()
      ? $localize`${this.noneWord}:none:, ${this.requiredWord}:required:`
      : this.noneWord,
  );
  /** The in-place value's and the multi-select's name: the field, then the words it shows (WCAG 2.5.3, label in name). */
  protected readonly name = computed(() => {
    const shown = this.empty() ? this.emptyWords() : this.shown();
    return $localize`${this.field().name}:field:: ${shown}:value:`;
  });
  protected readonly hint = computed(() =>
    this.field().type === 'date'
      ? $localize`Empty it to clear.`
      : $localize`Enter saves, Escape cancels.`,
  );
  protected readonly activeOptions = computed(() =>
    this.field().options.filter((option) => !option.retired),
  );
  /** The options of a single-select, or the people of a person field, and Clear while there is a value. */
  protected readonly choices = computed<Choice[]>(() => {
    const field = this.field();
    const list: Choice[] =
      field.type === 'user'
        ? this.people().map((person) => ({ value: person.id, label: person.name, face: person }))
        : this.activeOptions().map((option) => ({
            value: option.id,
            label: option.label,
            color: option.color,
          }));
    return this.empty()
      ? list
      : [...list, { value: CLEAR, label: $localize`Clear`, clear: true, divided: true }];
  });
  /** What the trigger shows for a value the list does not offer. */
  protected readonly fallback = computed<Choice>(() => {
    const value = this.value();
    if (typeof value !== 'string') return { value: null, label: this.emptyWords(), none: true };
    const option = this.field().options.find((each) => each.id === value);
    return {
      value,
      label: this.words(),
      ...(option ? { color: option.color } : {}),
      ...(this.field().type === 'user'
        ? { face: { id: value, name: this.words(), image: null } }
        : {}),
    };
  });
  protected readonly selectValue = computed(() => {
    const value = this.value();
    return typeof value === 'string' && value !== '' ? value : null;
  });
  protected readonly menuOptions = computed<FilterOption[]>(() =>
    this.activeOptions().map((option) => ({
      value: option.id,
      label: option.label,
      ...(this.glyphs() ? { glyph: this.optionGlyph() } : {}),
    })),
  );
  /** The options a multi-select holds, retired ones too, for its chips. */
  protected readonly held = computed(() => {
    const value = this.value();
    const ids = Array.isArray(value) ? value : [];
    return ids.map(
      (id) =>
        this.field().options.find((option) => option.id === id) ?? {
          id,
          label: $localize`Unknown option`,
          color: 'st-todo' as const,
          retired: true,
        },
    );
  });
  protected readonly person = computed<PersonRef | null>(() => {
    const value = this.value();
    if (typeof value !== 'string') return null;
    return (
      this.people().find((each) => each.id === value) ?? {
        id: value,
        name: this.words(),
        image: null,
      }
    );
  });
  protected readonly findLabel = $localize`Find a person`;
  protected readonly nobody = (query: string) =>
    $localize`Nobody matches “${query}:query:”. Check the spelling.`;

  constructor() {
    // A refused save of a field edited in place opens it again with the stored value, the sentence under it; every other control is described by the sentence its form field draws.
    effect(() => {
      if (!this.error()) return;
      untracked(() => {
        if (this.inPlace()) this.open();
      });
    });
  }

  /** Focus on the field whose save was refused: its control, which its error line describes. */
  focusError(): void {
    if (this.inPlace()) this.open();
    else this.formField()?.focus();
  }

  protected pick(value: string | null): void {
    const next = value === CLEAR ? null : value;
    if (next !== this.selectValue()) this.changed.emit(next);
  }

  protected toggle(on: boolean): void {
    this.changed.emit(on);
  }

  protected openMenu(): void {
    const value = this.value();
    this.checked.set(Array.isArray(value) ? value : []);
    this.opened.emit();
  }

  /** The menu closed: the options checked, in the field's order, are saved when they are not the stored ones (unchecked and checked again is no change). */
  protected closeMenu(): void {
    const before = new Set(this.held().map((option) => option.id));
    const checked = new Set(this.checked());
    if (before.size === checked.size && [...checked].every((id) => before.has(id))) return;
    const after = this.field()
      .options.map((option) => option.id)
      .filter((id) => checked.has(id));
    this.changed.emit(after.length ? after : null);
  }

  protected open(): void {
    const value = this.value();
    this.draft.set(value === null || value === undefined ? '' : String(value));
    this.badInput.set(false);
    this.problem.set(null);
    this.editing.set(true);
    this.opened.emit();
    afterNextRender(() => this.formField()?.focus(), { injector: this.injector });
  }

  protected type(text: string, badInput = false): void {
    this.draft.set(text);
    this.badInput.set(badInput);
    this.problem.set(null);
  }

  /** Enter (`back`: focus returns to the value) or leaving the field. */
  protected commit(back: boolean): void {
    if (!this.editing()) return;
    const next = this.badInput() ? 'invalid' : valueFromInput(this.field(), this.draft());
    if (next === 'invalid') {
      // Enter keeps focus in the field, which its error describes; leaving it keeps the field open with the error and lets focus go where the person moved it.
      this.problem.set(refusalWords(this.field(), 'invalid'));
      if (back) this.formField()?.focus();
      return;
    }
    this.close(back);
    const stored = this.value();
    if (JSON.stringify(next) !== JSON.stringify(isEmpty(stored) ? null : stored))
      this.changed.emit(next);
  }

  protected close(back: boolean): void {
    this.editing.set(false);
    this.badInput.set(false);
    this.problem.set(null);
    if (back)
      afterNextRender(() => this.host.querySelector<HTMLElement>('.in-place')?.focus(), {
        injector: this.injector,
      });
  }

  private inPlace(): boolean {
    const type = this.field().type;
    return type === 'date' || type === 'number' || type === 'text';
  }

  /** An option's colour by its id, for its glyph in the multi-select's menu. */
  protected colourOf(id: string): StatusColour {
    return this.field().options.find((option) => option.id === id)?.color ?? 'st-todo';
  }

  private personName(id: string): string | null {
    return this.people().find((person) => person.id === id)?.name ?? null;
  }
}

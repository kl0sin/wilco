import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type {
  ChangeField,
  CreateField,
  CustomField,
  CustomFieldType,
  FieldOption,
} from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { EmptyState } from '../ui/molecules/empty-state';
import { halves } from '../ui/molecules/halves';
import { PageState } from '../ui/molecules/page-state';
import { FieldForm } from './field-form';
import { FIELD_KINDS } from './field-kinds';
import { FieldsStore, type FieldOutcome } from './fields.store';

/** The form shown: creating a field, editing one, or none. */
type Form = 'create' | CustomField | null;

/** `/settings/fields`, the organisation's custom fields, a section of the organisation's settings (org-settings prototype, variant B: today's page under its own h2, Create field the section's action; settings-org-fields frames 01 to 19; plan M7 Task 22, decisions 18, 19, 29): a container that loads the list and maps outcomes to words and focus. Owners and Admins (`defineFields`) create a field (the section's accent Create field opens the form above the list, focused, and hides while a form is open), edit one (its More: the form above the list, the row out of the list meanwhile), retire one after a confirm (it moves under the closed "Retired fields" disclosure) and restore it there. Everyone else reads the same list. Never optimistic: a row is busy (its spinner, its More held) while its command runs and the others stay usable. The rows stand in two fixed columns from 1184 px of sheet (they need more room than the project's lists), in order down the first, then the second (`.wl-pair-wide`, settings-width option 3). */
@Component({
  selector: 'app-org-fields-section',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    NgTemplateOutlet,
    ButtonDirective,
    Chip,
    Disclosure,
    EmptyState,
    FieldForm,
    Icon,
    MenuHeld,
    MenuItem,
    MenuPanel,
    PageState,
    StatusGlyph,
  ],
  providers: [FieldsStore],
  templateUrl: './org-fields-section.html',
  styleUrl: './org-fields-section.css',
})
export class OrgFieldsSection {
  protected readonly store = inject(FieldsStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly formPart = viewChild(FieldForm);
  protected readonly retry = new Retry();
  protected readonly positions = MENU_POSITIONS;
  /** The skeleton rows' name bars, as wide as names roughly are. */
  protected readonly waiting = ['22%', '12%', '24%', '20%'];

  protected readonly mayDefine = computed(() => this.session.can('defineFields', 'Organisation'));
  protected readonly form = signal<Form>(null);
  protected readonly formErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly active = computed(() =>
    this.store.fields().filter((field) => field.retiredAt === null),
  );
  protected readonly retired = computed(() =>
    this.store.fields().filter((field) => field.retiredAt !== null),
  );
  /** The active fields, without the one whose form is open (frame 05). */
  protected readonly listed = computed(() => {
    const open = this.form();
    return this.active().filter((field) => typeof open !== 'object' || field.id !== open?.id);
  });
  /** The listed fields in their two fixed columns, halved before the open form's field leaves its column, so no other row changes column while one is edited. */
  protected readonly columns = computed(() => {
    const listed = new Set(this.listed());
    return halves(this.active()).map((half) => half.filter((field) => listed.has(field)));
  });

  constructor() {
    void this.store.load();
  }

  protected kind(type: CustomFieldType): string {
    return FIELD_KINDS[type];
  }

  protected activeOptions(field: CustomField): FieldOption[] {
    return field.options.filter((option) => !option.retired);
  }

  protected moreLabel(field: CustomField): string {
    return $localize`More for ${field.name}:name:`;
  }

  protected restoreLabel(field: CustomField): string {
    return $localize`Restore ${field.name}:name:`;
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  protected openCreate(): void {
    this.open('create');
  }

  protected openEdit(field: CustomField): void {
    this.open(field);
  }

  /** Cancel: focus goes back to where the form was opened from. */
  protected closeForm(): void {
    const open = this.form();
    this.form.set(null);
    this.refocus(open === 'create' || open === null ? null : open.id);
  }

  protected async save(body: CreateField | Omit<ChangeField, 'version'>): Promise<void> {
    const open = this.form();
    if (open === null) return;
    this.formErrors.set({});
    const outcome =
      open === 'create'
        ? await this.store.create(body as CreateField)
        : await this.store.change(open.id, body as Omit<ChangeField, 'version'>);
    if (outcome.ok) {
      this.form.set(null);
      this.refocus(outcome.id);
      return;
    }
    if (outcome.reason === 'invalid') {
      this.formErrors.set(outcome.fields);
      return;
    }
    if (outcome.reason === 'gone' || outcome.reason === 'forbidden') this.form.set(null);
    const words = this.words(outcome, {
      failed:
        open === 'create'
          ? $localize`The field could not be created. Try again.`
          : $localize`The field could not be saved. Try again.`,
    });
    this.toasts.show(words);
    if (this.form() === null) this.refocus(null);
  }

  protected async retire(field: CustomField): Promise<void> {
    const yes = await this.confirm.confirm({
      heading: $localize`Retire ${field.name}:name:?`,
      body: $localize`${field.name}:name: disappears from every project. Values stay on the issues and come back if you restore it.`,
      action: $localize`Retire ${field.name}:name:`,
      tone: 'danger',
    });
    if (!yes) {
      // The menu item that opened the confirm is gone with its menu: focus goes back to the field's More.
      this.refocus(field.id);
      return;
    }
    const index = this.listed().findIndex((each) => each.id === field.id);
    const outcome = await this.store.retire(field.id);
    if (outcome.ok) {
      // The next row's More, or the one before, or the page's h1 when none is left.
      const after = this.listed()[index] ?? this.listed()[index - 1];
      this.refocus(after?.id ?? null);
      return;
    }
    this.toasts.show(
      this.words(outcome, {
        failed: $localize`${field.name}:name: could not be retired. Try again.`,
      }),
    );
    this.refocus(field.id);
  }

  protected async restore(field: CustomField): Promise<void> {
    const outcome = await this.store.restore(field.id);
    if (outcome.ok) {
      this.refocus(field.id);
      return;
    }
    if (outcome.reason === 'invalid' && outcome.fields['name'] === 'taken') {
      this.toasts.show(
        $localize`A field named ${field.name}:name: is in use. Rename that one, then restore ${field.name}:name:.`,
      );
      return;
    }
    this.toasts.show(
      this.words(outcome, {
        failed: $localize`${field.name}:name: could not be restored. Try again.`,
      }),
    );
    refocusAfterRender(this.injector, this.host);
  }

  private open(form: Exclude<Form, null>): void {
    this.formErrors.set({});
    this.form.set(form);
    // The form's name field, always: the control that opened it is gone (the header's Create field hides, the edited row leaves the list).
    afterNextRender(() => this.formPart()?.focus(), { injector: this.injector });
  }

  private words(
    outcome: Exclude<FieldOutcome, { ok: true; id: string }>,
    words: { failed: string },
  ): string {
    switch (outcome.reason) {
      case 'conflict':
        return $localize`Somebody else changed this field. Your change was not saved; check it and save again.`;
      case 'forbidden':
        return $localize`You can no longer do this. Your role may have changed.`;
      case 'gone':
        return $localize`This field no longer exists. The list was read again.`;
      default:
        return words.failed;
    }
  }

  /** After the render, focus goes to the field's More (or Restore), else to the page's h1 (the organisation settings' h1 around the section), unless the person has put it somewhere. */
  private refocus(id: string | null): void {
    refocusAfterRender(this.injector, this.host, () =>
      id === null
        ? null
        : this.host.querySelector<HTMLElement>(
            `[data-field="${id}"] .more, [data-field="${id}"] .restore`,
          ),
    );
  }
}

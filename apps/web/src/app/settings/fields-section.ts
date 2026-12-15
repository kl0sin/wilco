import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CustomFieldType, FieldSwitch, SetProjectField } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { RadioDirective } from '../ui/atoms/radio';
import { Switch } from '../ui/atoms/switch';
import { TypeIcon } from '../ui/atoms/type-icon';
import { EmptyState } from '../ui/molecules/empty-state';
import { halves } from '../ui/molecules/halves';
import { refocusInSettings, refusalText, reloaded } from './refusals';
import { FIELD_KINDS } from './field-kinds';
import { SettingsStore } from './settings.store';
import { Enter } from '../ui/atoms/enter-leave';

type Change = Omit<SetProjectField, 'version'>;

/** The project's fields (settings-fields frames 01 to 10; plan M7 decisions 20, 22, 31): every organisation field as a row with its type in words and the switch "Show in Fleet"; when shown, "Show for" all types or chosen types (a checkbox per type) and the Required switch ("A checkbox is never required." for a checkbox field); when off, "Off. Values on issues are kept." Each change is one command with the field's whole switch, never optimistic: the switches show what is stored, and a radio or checkbox put back at once follows the answer. "Chosen types" with none checked keeps the stored switch and says "Choose at least one type." (nothing sent). While one command runs every other control waits (its version would conflict). Empty: "No fields in this organisation yet.", with "Create fields" for whoever may define them. Read-only for a Member or Viewer and for an archived project: Shown or Off and the scope in words. The rows stand in two fixed columns from 844 px of sheet, in order down the first, then the second (`.wl-pair`, settings-width option 3). */
@Component({
  selector: 'app-fields-section',
  imports: [
    Enter,
    RouterLink,
    ButtonDirective,
    CheckboxDirective,
    EmptyState,
    Icon,
    RadioDirective,
    Switch,
    TypeIcon,
  ],
  templateUrl: './fields-section.html',
  styleUrl: './fields-section.css',
})
export class FieldsSection {
  protected readonly store = inject(SettingsStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** "Task, Bug" with the page language's separators. */
  private readonly list = new Intl.ListFormat(inject(LOCALE_ID), { style: 'short', type: 'unit' });

  protected readonly fields = computed(() => this.store.settings()?.fields ?? []);
  protected readonly halves = halves;
  protected readonly types = computed(() => this.store.project()?.types ?? []);
  protected readonly held = computed(() => this.store.busy().size > 0);
  /** Organisation Owners and Admins define fields (decision 18). */
  protected readonly mayDefine = computed(() => this.session.can('defineFields', 'Organisation'));
  /** Fields set to "Chosen types" with none chosen yet: shown here only, nothing sent. */
  private readonly choosing = signal<ReadonlySet<string>>(new Set());
  /** The switch that was pressed, so only it spins: `<field id>:show` or `<field id>:required`. */
  private readonly pressed = signal<string | null>(null);

  protected kind(type: CustomFieldType): string {
    return FIELD_KINDS[type];
  }

  protected spinning(item: FieldSwitch, control: 'show' | 'required'): boolean {
    return (
      this.pressed() === `${item.field.id}:${control}` &&
      this.store.busy().has(`field:${item.field.id}`)
    );
  }

  protected chosenMode(item: FieldSwitch): boolean {
    return item.typeIds !== null || this.choosing().has(item.field.id);
  }

  /** The types checked: none while choosing, else the stored ones. */
  protected checked(item: FieldSwitch): ReadonlySet<string> {
    return this.choosing().has(item.field.id) ? new Set() : new Set(item.typeIds ?? []);
  }

  /** The visible "Show in Fleet" first, as one run, then the field (WCAG 2.5.3: the name holds the label one sees). */
  protected showLabel(item: FieldSwitch, project: string): string {
    return $localize`Show in ${project}:project:: ${item.field.name}:name:`;
  }

  protected forLabel(item: FieldSwitch): string {
    return $localize`Show ${item.field.name}:name: for`;
  }

  protected typeLabel(item: FieldSwitch, type: string): string {
    return $localize`Show ${item.field.name}:name: for ${type}:type:`;
  }

  protected requiredLabel(item: FieldSwitch): string {
    return $localize`${item.field.name}:name: required`;
  }

  /** The read-only scope, one whole message each: "For every type." or "For Task, Bug.", with " Required." when it is. */
  protected scope(item: FieldSwitch): string {
    if (item.typeIds === null)
      return item.required ? $localize`For every type. Required.` : $localize`For every type.`;
    const names = this.list.format(
      this.types()
        .filter((type) => item.typeIds?.includes(type.id))
        .map((type) => type.name),
    );
    return item.required
      ? $localize`For ${names}:types:. Required.`
      : $localize`For ${names}:types:.`;
  }

  protected show(item: FieldSwitch, enabled: boolean): void {
    void this.send(item, 'show', { enabled });
  }

  protected require(item: FieldSwitch, required: boolean): void {
    void this.send(item, 'required', { required });
  }

  /** All types sends null when the stored switch names types; Chosen types only shows the checkboxes, none checked. The radios are put back at once: the answer moves them. */
  protected showFor(item: FieldSwitch, mode: 'all' | 'chosen', event: Event): void {
    this.putBack(event, this.chosenMode(item));
    if (this.held()) return;
    if (mode === 'chosen') {
      if (item.typeIds === null) this.askForType(item.field.id);
      return;
    }
    this.choose(item.field.id, false);
    if (item.typeIds !== null) void this.send(item, null, { typeIds: null });
  }

  /** One type checked or unchecked: the list goes in the project's type order (all of them too: the person chose them). Unchecking the last keeps the stored switch and asks for one. */
  protected toggleType(item: FieldSwitch, id: string, event: Event): void {
    const target = event.target as HTMLInputElement;
    const next = new Set(this.checked(item));
    if (target.checked) next.add(id);
    else next.delete(id);
    target.checked = !target.checked;
    if (this.held()) return;
    if (!next.size) {
      this.askForType(item.field.id);
      return;
    }
    const typeIds = this.types()
      .filter((type) => next.has(type.id))
      .map((type) => type.id);
    void this.send(item, null, { typeIds });
  }

  private async send(
    item: FieldSwitch,
    control: 'show' | 'required' | null,
    change: Partial<Change>,
  ): Promise<void> {
    if (this.held()) return;
    const { field } = item;
    this.pressed.set(control && `${field.id}:${control}`);
    const outcome = await this.store.send(`field:${field.id}`, 'put', `/fields/${field.id}`, {
      enabled: item.enabled,
      required: item.required,
      typeIds: item.typeIds,
      ...change,
    });
    this.pressed.set(null);
    if (outcome.ok) {
      this.choose(field.id, false);
      return;
    }
    if (outcome.reason === 'invalid' && outcome.fields['typeIds']) {
      // A type was removed meanwhile.
      await this.store.load(this.store.project()?.key ?? '');
      this.toasts.show($localize`An issue type is gone. Choose the types again.`);
      return;
    }
    const text = refusalText(outcome, {
      failed: $localize`${field.name}:name: did not change. Try again.`,
      gone: $localize`${field.name}:name: was retired; it can no longer be shown.`,
    });
    if (text) this.toasts.show(text);
    if (reloaded(outcome)) refocusInSettings(this.injector, this.host);
  }

  /** Chosen types with none checked: the error line shows under the types, describes them and the radio, and is said once, now, since focus stays on the control the person used. */
  private askForType(id: string): void {
    if (this.choosing().has(id)) return;
    this.choose(id, true);
    announcePolitely(this.injector, $localize`Choose at least one type.`, () =>
      this.choosing().has(id),
    );
  }

  private choose(id: string, on: boolean): void {
    this.choosing.update((ids) => {
      const next = new Set(ids);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** A native radio checks itself: it is put back to what is shown until the page moves it. */
  private putBack(event: Event, chosen: boolean): void {
    const radios = (event.target as HTMLElement)
      .closest('fieldset')
      ?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    radios?.forEach((radio, index) => (radio.checked = (index === 1) === chosen));
  }
}

import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { IssueType, TypeIcon as TypeIconName } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FormField } from '../ui/molecules/form-field';
import { ReorderList, ReorderRowEnd, ReorderRowTemplate } from '../ui/molecules/reorder-list';
import { SwatchGroup, type SwatchOption } from '../ui/molecules/swatch-group';
import { openRemoveDialog, type RemoveChoice } from './remove-dialog';
import { refocusInSettings, refusalText, reloaded } from './refusals';
import { RowEditing, nameError } from './row-editing';
import { SettingsStore, type SettingsOutcome } from './settings.store';

type Level = IssueType['level'];

const LEVEL_NAMES: Record<Level, string> = {
  standard: $localize`Standard`,
  epic: $localize`Epic`,
};

/** A project's issue types (settings-types frames 01 to 16; plan M7 decisions 7, 8, 12, 13, 31): the reorderable list with each type's icon, name, level and the default for new issues; each row's More (Rename in place, the level change, Remove with the remove dialog), the add row, and the minimums said where a control is held (the last standard type, a level that issues use). Every change is one command on the settings shown, never optimistic, with the row busy while it runs. Read-only for a Member or Viewer and for an archived project. */
@Component({
  selector: 'app-types-section',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    Chip,
    Icon,
    InputDirective,
    MenuItem,
    MenuHeld,
    MenuPanel,
    TypeIcon,
    FormField,
    ReorderList,
    ReorderRowEnd,
    ReorderRowTemplate,
    SwatchGroup,
  ],
  templateUrl: './types-section.html',
  styleUrls: ['./settings-list.css', './types-section.css'],
})
export class TypesSection {
  protected readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly addField = viewChild<FormField>('addField');
  private readonly renameField = viewChild<FormField>('renameField');

  protected readonly positions = MENU_POSITIONS;
  protected readonly nameOf = (type: IssueType) => type.name;
  protected readonly idOf = (type: IssueType) => type.id;
  protected readonly icons: readonly SwatchOption<TypeIconName>[] = [
    { value: 'task', label: $localize`Task` },
    { value: 'bug', label: $localize`Bug` },
    { value: 'epic', label: $localize`Epic` },
    { value: 'idea', label: $localize`Idea` },
  ];
  protected readonly levels: readonly SwatchOption<Level>[] = [
    { value: 'standard', label: LEVEL_NAMES.standard },
    { value: 'epic', label: LEVEL_NAMES.epic },
  ];

  private readonly types = computed(() => this.store.project()?.types ?? []);
  /** Every command carries the configuration version shown, so while one runs every other control of the section waits (deviation 12): a second command sent beside it would meet a version conflict of its own making. */
  protected readonly held = computed(() => this.store.busy().size > 0);
  /** New issues start in the first standard type by position (decision 8). */
  protected readonly defaultId = computed(
    () => this.types().find((type) => type.level === 'standard')?.id ?? null,
  );
  protected readonly lead = computed(() => {
    const first = this.types().find((type) => type.id === this.defaultId());
    return first
      ? $localize`Menus list the types in this order. New issues get the type ${first.name}:name:.`
      : $localize`Menus list the types in this order.`;
  });

  private readonly rows = new RowEditing(this.injector, this.host);
  protected readonly renaming = this.rows.renaming;
  protected readonly draft = this.rows.draft;
  protected readonly renameError = this.rows.renameError;
  protected readonly addName = signal('');
  protected readonly addIcon = signal<TypeIconName>('task');
  protected readonly addLevel = signal<Level>('standard');
  protected readonly addError = signal<string | null>(null);

  protected levelName(level: Level): string {
    return LEVEL_NAMES[level];
  }

  protected moreLabel(type: IssueType): string {
    return $localize`More for ${type.name}:name:`;
  }

  protected renameLabel(type: IssueType): string {
    return $localize`Name of ${type.name}:name:`;
  }

  protected levelAction(type: IssueType): string {
    return type.level === 'epic'
      ? $localize`Make ${type.name}:name: a standard type`
      : $localize`Make ${type.name}:name: an epic`;
  }

  /** Why the level cannot change now, or null: the last standard type (decision 8), a type issues use (decision 7). */
  protected levelReason(type: IssueType): string | null {
    if (this.lastStandard(type))
      return $localize`A project keeps at least one standard issue type.`;
    if (this.inUse(type))
      return $localize`Issues use ${type.name}:name:, so its level cannot change. To change it, add a type of the level you want and remove ${type.name}:name:, moving its issues there.`;
    return null;
  }

  /** Why it cannot be removed now, or null: the last standard type, or issues with nowhere of their level to go (app-designed). */
  protected removeReason(type: IssueType): string | null {
    if (this.lastStandard(type))
      return $localize`A project keeps at least one standard issue type.`;
    if (this.inUse(type) && !this.targets(type).length)
      return $localize`Issues use ${type.name}:name:, and no other type of its level can take them. Add one first.`;
    return null;
  }

  protected startRenaming(type: IssueType): void {
    this.rows.startRenaming(type);
  }

  protected stopRenaming(id: string): void {
    this.rows.stopRenaming(id);
  }

  protected async rename(type: IssueType): Promise<void> {
    if (this.held()) return;
    await this.rows.rename(type, {
      field: this.renameField(),
      send: (name) => this.store.send(`type:${type.id}`, 'patch', `/types/${type.id}`, { name }),
      taken: (name) => this.taken(name),
      refused: (outcome) =>
        this.refused(outcome, $localize`${type.name}:name: was not renamed. Try again.`),
    });
  }

  protected async changeLevel(type: IssueType): Promise<void> {
    const level: Level = type.level === 'epic' ? 'standard' : 'epic';
    const outcome = await this.store.send(`type:${type.id}`, 'patch', `/types/${type.id}`, {
      level,
    });
    if (!outcome.ok)
      this.refused(outcome, $localize`The level of ${type.name}:name: did not change. Try again.`);
  }

  protected async move({ from, to }: { from: number; to: number }): Promise<void> {
    const ids = this.types().map((type) => type.id);
    const [id] = ids.splice(from, 1);
    if (id === undefined) return;
    ids.splice(to, 0, id);
    const outcome = await this.store.send('types-order', 'put', '/types/order', { ids });
    if (!outcome.ok) this.refused(outcome, $localize`The order did not change. Try again.`);
  }

  protected typeAddName(value: string): void {
    this.addName.set(value);
    this.addError.set(null);
  }

  protected async add(): Promise<void> {
    if (this.held()) return;
    const name = this.addName().trim();
    if (!name) {
      this.addError.set($localize`Enter a name.`);
      this.addField()?.focus();
      return;
    }
    const outcome = await this.store.send('add-type', 'post', '/types', {
      name,
      icon: this.addIcon(),
      level: this.addLevel(),
    });
    if (outcome.ok) {
      this.toasts.show($localize`${name}:name: added.`, 'done');
      this.addName.set('');
      return;
    }
    if (outcome.reason === 'invalid') {
      this.addError.set(nameError(outcome.fields['name'], () => this.taken(name)));
      this.addField()?.focus();
      return;
    }
    if (outcome.reason === 'refused' && outcome.code === 'too_many') {
      this.addError.set($localize`A project has at most 100 issue types.`);
      this.addField()?.focus();
      return;
    }
    this.refused(outcome, $localize`${name}:name: was not added. Try again.`);
  }

  /** From the menu: the dialog opens once the menu has closed and given focus back to More. */
  protected later(type: IssueType): void {
    queueMicrotask(() => void this.remove(type));
  }

  private async remove(type: IssueType): Promise<void> {
    const index = this.types().findIndex((each) => each.id === type.id);
    let removed = false;
    await openRemoveDialog(this.dialog, {
      kind: 'type',
      name: type.name,
      inUse: () => this.inUse(type),
      targets: () =>
        this.targets(type).map((each) => ({
          id: each.id,
          name: each.name,
          glyph: each.icon,
          resolutions: [],
        })),
      remove: async (choice: RemoveChoice) => {
        const outcome = await this.store.send(
          `type:${type.id}`,
          'post',
          `/types/${type.id}/retire`,
          choice,
        );
        if (outcome.ok) {
          removed = true;
          this.toasts.show($localize`${type.name}:name: removed.`, 'done');
          return null;
        }
        if (outcome.reason === 'invalid' && outcome.fields['moveTo']) {
          // The destination went, or issues came meanwhile: the dialog reads the settings again.
          await this.store.load(this.store.project()?.key ?? '');
          return outcome.fields['moveTo'] === 'required'
            ? $localize`Issues use ${type.name}:name: now. Choose the type they move to.`
            : $localize`That type is gone. Choose another.`;
        }
        if (outcome.reason === 'failed')
          return $localize`${type.name}:name: was not removed. Try again.`;
        this.refused(outcome, $localize`${type.name}:name: was not removed. Try again.`);
        return null;
      },
    });
    if (removed) this.rows.refocusAfterRemove(index);
  }

  private inUse(type: IssueType): boolean {
    return this.store.settings()?.inUse.types.includes(type.id) ?? false;
  }

  private lastStandard(type: IssueType): boolean {
    return (
      type.level === 'standard' &&
      this.types().filter((each) => each.level === 'standard').length === 1
    );
  }

  /** Where its issues may go: the other active types of its level, so no issue silently becomes an epic or stops being one (decision 7). */
  private targets(type: IssueType): readonly IssueType[] {
    return this.types().filter((each) => each.id !== type.id && each.level === type.level);
  }

  /** A taken name is said in the spelling of the type that has it ("bug" typed, "A type named Bug exists."). */
  private taken(name: string): string {
    const taken = this.types().find((type) => type.name.toLowerCase() === name.toLowerCase());
    return $localize`A type named ${taken?.name ?? name}:name: exists.`;
  }

  /** A refusal other than a field: the store has read the settings again where it says so. */
  private refused(outcome: Exclude<SettingsOutcome, { ok: true }>, failed: string): void {
    const text = refusalText(outcome, {
      failed,
      gone: $localize`That issue type is gone. Somebody removed it meanwhile.`,
      rules: RULES,
    });
    if (text) this.toasts.show(text);
    // The settings were read again: the controls go for a role that changed or a project archived meanwhile.
    if (reloaded(outcome)) refocusInSettings(this.injector, this.host);
  }
}

/** The rules of the server about types, in the words of the screen (decisions 7, 8, 13). */
const RULES: Readonly<Record<string, string>> = {
  last_standard_type: $localize`A project keeps at least one standard issue type.`,
  type_in_use: $localize`Issues use this issue type, so its level cannot change.`,
  too_many: $localize`A project has at most 100 issue types.`,
};

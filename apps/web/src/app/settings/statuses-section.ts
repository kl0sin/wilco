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
import {
  STATUS_COLOURS_BY_CATEGORY,
  type Status,
  type StatusCategory,
  type StatusColour,
} from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Chip } from '../ui/atoms/chip';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { STATUS_LOOK_NAMES, StatusGlyph } from '../ui/atoms/status-glyph';
import { FormField } from '../ui/molecules/form-field';
import {
  ReorderList,
  ReorderRowBelow,
  ReorderRowEnd,
  ReorderRowTemplate,
} from '../ui/molecules/reorder-list';
import { Select, type SelectOption } from '../ui/molecules/select';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';
import { openRemoveDialog, type RemoveChoice } from './remove-dialog';
import { refocusInSettings, refusalText, reloaded } from './refusals';
import { ResolutionsEditor } from './resolutions-editor';
import { RowEditing, nameError } from './row-editing';
import { SettingsStore, type SettingsOutcome } from './settings.store';
import { StatusColourButton } from './status-colour';

const CATEGORIES: readonly StatusCategory[] = ['todo', 'in_progress', 'done'];
const CATEGORY_NAMES: Readonly<Record<StatusCategory, string>> = {
  todo: $localize`To do`,
  in_progress: $localize`In progress`,
  done: $localize`Done`,
};

/** A project's statuses (settings-statuses frames 01 to 19; plan M7 decisions 8 to 14, 31): one reorderable list per category under its heading, in one card; each row the status glyph as its colour button (only the category's colours), the name, Move up and Move down inside its category (the whole active order is sent), and More: Rename in place, the category change ("Make Done a to-do status"), Remove with the remove dialog. A done status shows its resolutions as chips with "Edit resolutions" (or "No resolutions." with "Add resolutions"), edited in the row. The add row: name, category, the category's colours. Every change is one command on the settings shown, never optimistic; while one runs, every other control of the section waits (its version would conflict). Held controls say why (the last status of a category, a category that issues use). Read-only for a Member or Viewer and for an archived project: glyph, name, the colour in words, the resolutions. */
@Component({
  selector: 'app-statuses-section',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    Chip,
    Icon,
    InputDirective,
    LinkDirective,
    MenuItem,
    MenuHeld,
    MenuPanel,
    StatusGlyph,
    FormField,
    ReorderList,
    ReorderRowBelow,
    ReorderRowEnd,
    ReorderRowTemplate,
    ResolutionsEditor,
    Select,
    StatusColourButton,
    SwatchGroup,
  ],
  templateUrl: './statuses-section.html',
  styleUrls: ['./settings-list.css', './statuses-section.css'],
})
export class StatusesSection {
  protected readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly addField = viewChild<FormField>('addField');
  private readonly renameField = viewChild<FormField>('renameField');

  protected readonly positions = MENU_POSITIONS;
  protected readonly nameOf = (status: Status) => status.name;
  protected readonly idOf = (status: Status) => status.id;
  protected readonly categoryOptions: readonly SelectOption<StatusCategory>[] = CATEGORIES.map(
    (value) => ({ value, label: CATEGORY_NAMES[value] }),
  );

  private readonly statuses = computed(() => this.store.project()?.statuses ?? []);
  /** The categories in their order, each with its statuses in the stored order. */
  protected readonly groups = computed(() =>
    CATEGORIES.map((category) => ({
      category,
      name: CATEGORY_NAMES[category],
      statuses: this.statuses().filter((status) => status.category === category),
    })),
  );
  /** Every command carries the configuration version shown, so while one runs every other control of the section waits. */
  protected readonly held = computed(() => this.store.busy().size > 0);
  protected readonly lead = computed(() => {
    const first = this.statuses().find((status) => status.category === 'todo');
    return first
      ? $localize`Issues move through these, in this order on the board. New issues start in ${first.name}:name:.`
      : $localize`Issues move through these, in this order on the board.`;
  });

  private readonly rows = new RowEditing(this.injector, this.host);
  protected readonly renaming = this.rows.renaming;
  protected readonly draft = this.rows.draft;
  protected readonly renameError = this.rows.renameError;
  protected readonly resolving = signal<string | null>(null);
  protected readonly resolutionsError = signal<string | null>(null);
  protected readonly addName = signal('');
  protected readonly addCategory = signal<StatusCategory>('in_progress');
  protected readonly addColour = signal<StatusColour>(STATUS_COLOURS_BY_CATEGORY.in_progress[0]);
  protected readonly addColours = computed(() =>
    colourOptions(STATUS_COLOURS_BY_CATEGORY[this.addCategory()]),
  );
  protected readonly addError = signal<string | null>(null);

  protected look(status: Status): string {
    return STATUS_LOOK_NAMES[status.color as StatusColour] ?? '';
  }

  protected moreLabel(status: Status): string {
    return $localize`More for ${status.name}:name:`;
  }

  protected renameLabel(status: Status): string {
    return $localize`Name of ${status.name}:name:`;
  }

  /** The category items of a row's More: the two other categories, in their order. */
  protected moves(status: Status): readonly { category: StatusCategory; words: string }[] {
    return CATEGORIES.filter((category) => category !== status.category).map((category) => ({
      category,
      words:
        category === 'todo'
          ? $localize`Make ${status.name}:name: a to-do status`
          : category === 'in_progress'
            ? $localize`Make ${status.name}:name: an in-progress status`
            : $localize`Make ${status.name}:name: a done status`,
    }));
  }

  /** Why the category cannot change now, or null: the last of its category (decision 8), a status issues use (decision 9). */
  protected categoryReason(status: Status): string | null {
    if (this.lastOfCategory(status))
      return $localize`A project keeps at least one status in each category.`;
    if (this.inUse(status))
      return $localize`Issues use ${status.name}:name:, so its category cannot change. To change it, add a status in the category you want and remove ${status.name}:name:, moving its issues there.`;
    return null;
  }

  protected removeReason(status: Status): string | null {
    return this.lastOfCategory(status)
      ? $localize`A project keeps at least one status in each category.`
      : null;
  }

  protected startRenaming(status: Status): void {
    this.rows.startRenaming(status);
  }

  protected stopRenaming(id: string): void {
    this.rows.stopRenaming(id);
  }

  protected async rename(status: Status): Promise<void> {
    if (this.held()) return;
    await this.rows.rename(status, {
      field: this.renameField(),
      send: (name) => this.send(status, { name }),
      taken: (name) => this.taken(name),
      refused: (outcome) =>
        this.refused(outcome, $localize`${status.name}:name: was not renamed. Try again.`),
    });
  }

  protected async recolour(status: Status, color: StatusColour): Promise<void> {
    if (this.held()) return;
    const outcome = await this.send(status, { color });
    if (!outcome.ok)
      this.refused(
        outcome,
        $localize`The colour of ${status.name}:name: did not change. Try again.`,
      );
  }

  /** The row moves under its new heading: focus follows it to its More (frame 03). A colour that does not fit is the server's to change (decision 14). */
  protected async changeCategory(status: Status, category: StatusCategory): Promise<void> {
    const outcome = await this.send(status, { category });
    if (outcome.ok) this.rows.focusIn(status.id, '.more');
    else
      this.refused(
        outcome,
        $localize`The category of ${status.name}:name: did not change. Try again.`,
      );
  }

  protected openResolutions(status: Status): void {
    this.resolving.set(status.id);
    this.resolutionsError.set(null);
  }

  protected closeResolutions(id: string): void {
    this.resolving.set(null);
    this.resolutionsError.set(null);
    this.rows.focusIn(id, '[data-resolutions]');
  }

  protected async saveResolutions(status: Status, resolutions: readonly string[]): Promise<void> {
    if (this.held()) return;
    this.resolutionsError.set(null);
    const outcome = await this.send(status, { resolutions });
    if (outcome.ok) {
      this.closeResolutions(status.id);
      return;
    }
    if (outcome.reason === 'invalid') {
      this.resolutionsError.set(
        outcome.fields['resolutions'] === 'taken'
          ? $localize`Each resolution once.`
          : outcome.fields['resolutions'] === 'invalid_value'
            ? $localize`Only done statuses take resolutions.`
            : $localize`A resolution has a character that cannot be kept, or is longer than 50 characters.`,
      );
      return;
    }
    // The edited list stays in the editor to check and save again, unless the status itself is gone (decision 31).
    this.refused(
      outcome,
      $localize`The resolutions of ${status.name}:name: did not change. Try again.`,
    );
    if (outcome.reason === 'gone' || outcome.reason === 'forbidden') this.resolving.set(null);
  }

  /** A move inside one category: the whole active order goes, the categories in their order (decision 13). */
  protected async move(
    category: StatusCategory,
    { from, to }: { from: number; to: number },
  ): Promise<void> {
    const ids = this.groups().flatMap((group) => {
      const own = group.statuses.map((status) => status.id);
      if (group.category !== category) return own;
      const [id] = own.splice(from, 1);
      if (id !== undefined) own.splice(to, 0, id);
      return own;
    });
    const outcome = await this.store.send('statuses-order', 'put', '/statuses/order', { ids });
    if (!outcome.ok) this.refused(outcome, $localize`The order did not change. Try again.`);
  }

  protected typeAddName(value: string): void {
    this.addName.set(value);
    this.addError.set(null);
  }

  /** Another category swaps the colours and takes its first (frame 06). */
  protected chooseCategory(category: StatusCategory): void {
    this.addCategory.set(category);
    this.addColour.set(STATUS_COLOURS_BY_CATEGORY[category][0]);
  }

  protected async add(): Promise<void> {
    if (this.held()) return;
    const name = this.addName().trim();
    if (!name) {
      this.addError.set($localize`Enter a name.`);
      this.addField()?.focus();
      return;
    }
    const outcome = await this.store.send('add-status', 'post', '/statuses', {
      name,
      category: this.addCategory(),
      color: this.addColour(),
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
      this.addError.set($localize`A project has at most 100 statuses.`);
      this.addField()?.focus();
      return;
    }
    this.refused(outcome, $localize`${name}:name: was not added. Try again.`);
  }

  /** From the menu: the dialog opens once the menu has closed and given focus back to More. */
  protected later(status: Status): void {
    queueMicrotask(() => void this.remove(status));
  }

  private async remove(status: Status): Promise<void> {
    const order = this.groups().flatMap((group) => group.statuses);
    const index = order.findIndex((each) => each.id === status.id);
    let removed = false;
    await openRemoveDialog(this.dialog, {
      kind: 'status',
      name: status.name,
      inUse: () => this.inUse(status),
      targets: () =>
        this.statuses()
          .filter((each) => each.id !== status.id)
          .map((each) => ({
            id: each.id,
            name: each.name,
            glyph: each.color,
            resolutions: each.resolutions,
          })),
      remove: async (choice: RemoveChoice) => {
        const outcome = await this.store.send(
          `status:${status.id}`,
          'post',
          `/statuses/${status.id}/retire`,
          choice,
        );
        if (outcome.ok) {
          removed = true;
          this.toasts.show($localize`${status.name}:name: removed.`, 'done');
          return null;
        }
        if (
          outcome.reason === 'invalid' &&
          (outcome.fields['moveTo'] || outcome.fields['resolution'])
        ) {
          // The destination went, or issues came meanwhile: the dialog reads the settings again.
          await this.store.load(this.store.project()?.key ?? '');
          if (outcome.fields['moveTo'] === 'required')
            return $localize`Issues use ${status.name}:name: now. Choose the status they move to.`;
          if (outcome.fields['moveTo']) return $localize`That status is gone. Choose another.`;
          return $localize`That resolution is gone. Choose another.`;
        }
        if (outcome.reason === 'failed')
          return $localize`${status.name}:name: was not removed. Try again.`;
        this.refused(outcome, $localize`${status.name}:name: was not removed. Try again.`);
        return null;
      },
    });
    if (removed) this.rows.refocusAfterRemove(index);
  }

  private send(status: Status, body: object): Promise<SettingsOutcome> {
    return this.store.send(`status:${status.id}`, 'patch', `/statuses/${status.id}`, body);
  }

  private inUse(status: Status): boolean {
    return this.store.settings()?.inUse.statuses.includes(status.id) ?? false;
  }

  private lastOfCategory(status: Status): boolean {
    return this.statuses().filter((each) => each.category === status.category).length === 1;
  }

  /** A taken name is said in the spelling of the status that has it. */
  private taken(name: string): string {
    const taken = this.statuses().find(
      (status) => status.name.toLowerCase() === name.toLowerCase(),
    );
    return $localize`A status named ${taken?.name ?? name}:name: exists.`;
  }

  /** A refusal other than a field: the store has read the settings again where it says so. */
  private refused(outcome: Exclude<SettingsOutcome, { ok: true }>, failed: string): void {
    const text = refusalText(outcome, {
      failed,
      gone: $localize`That status is gone. Somebody removed it meanwhile.`,
      rules: RULES,
    });
    if (text) this.toasts.show(text);
    if (reloaded(outcome)) refocusInSettings(this.injector, this.host);
  }
}

/** The rules of the server about statuses, in the words of the screen (decisions 8, 9, 13). */
const RULES: Readonly<Record<string, string>> = {
  last_status_in_category: $localize`A project keeps at least one status in each category.`,
  status_in_use: $localize`Issues use this status, so its category cannot change.`,
  too_many: $localize`A project has at most 100 statuses.`,
};

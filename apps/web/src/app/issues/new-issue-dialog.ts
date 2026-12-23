import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  attachmentIdsIn,
  issueSchema,
  placedIssuesSchema,
  projectPeopleSchema,
  sprintListSchema,
  type EpicRef,
  type PersonRef,
  type Priority,
  type Size,
  type SprintList,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { SessionStore } from '../session/session.store';
import { AttachmentsStore, type Upload } from '../attachments/attachments.store';
import { ComposerFiles } from '../attachments/composer-files';
import { DropVeil } from '../attachments/drop-veil';
import { announcePolitely } from '../ui/atoms/announce';
import { newId } from '../api/new-id';
import { ButtonDirective } from '../ui/atoms/button';
import { EpicTag } from '../ui/atoms/epic-tag';
import { FIELD_CONTEXT, nextFieldId, type FieldContext } from '../ui/atoms/field-context';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { KeyCap } from '../ui/atoms/key-cap';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { reducedMotion } from '../ui/atoms/reorder-motion';
import { ProjectTile } from '../ui/atoms/project-tile';
import { SizeLabel } from '../ui/atoms/size-label';
import { ON_MAC, shortcutAria, shortcutCaps } from '../ui/atoms/shortcut';
import { Switch } from '../ui/atoms/switch';
import { TypeLabel } from '../ui/atoms/type-label';
import { ConfirmDialog, openDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';
import { DescriptionField } from './description-field';
import { FilterChoices } from './filter-choices';
import { holdMenuEnter } from './menu-enter';
import { parseLabels, splitLabels, type NewIssueData } from './new-issue';
import { sprintsOffSaid } from './placement';
import {
  assigneeOptions,
  priorityOptions,
  sizeOptions,
  sprintOptions,
  typeOptions,
} from './property-options';
import { Enter } from '../ui/atoms/enter-leave';

const TITLE_EMPTY = $localize`Give the issue a title.`;
const TITLE_LONG = $localize`A title has at most 255 characters.`;
const LABELS_TOO_MANY = $localize`Up to 20 labels, each at most 50 characters.`;
const NOT_CREATED = $localize`The issue was not created. Try again.`;
const DESCRIPTION_LONG = $localize`A description has at most 50,000 characters. Shorten it to create the issue.`;
const FORBIDDEN = $localize`Only people with access can add issues here.`;
const ARCHIVED = $localize`This project is archived.`;
const NOT_NOW = $localize`The description cannot take a file now.`;

type ParentChoice = SelectOption<string | null> & { epic?: EpicRef };

const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

/** Opens the dialog over the page; focus starts in Title and returns to `returnTo` (the New issue button) when it closes. Escape and the backdrop go through the dialog's own guard. */
export function openNewIssue(
  dialog: Dialog,
  returnTo: HTMLElement,
  data: NewIssueData,
): DialogRef<void, NewIssueDialog> {
  return openDialog<void, NewIssueData, NewIssueDialog>(dialog, NewIssueDialog, {
    data,
    role: 'dialog',
    ariaModal: true,
    ariaLabelledBy: 'wl-new-issue-heading',
    autoFocus: '[data-autofocus]',
    restoreFocus: returnTo,
    hasBackdrop: true,
    disableClose: true,
    backdropClass: 'wl-veil',
    panelClass: 'wl-dialog-pane',
  });
}

/** The Labels pill's field, as a form field would give it: the input atom takes its id, its description (the hint, and the error once there is one, both under the row of pills, outside this element) and its invalid state from here. */
@Directive({
  selector: '[appLabelsField]',
  exportAs: 'labelsField',
  providers: [{ provide: FIELD_CONTEXT, useExisting: LabelsField }],
})
export class LabelsField implements FieldContext {
  readonly error = input<string | null>(null, { alias: 'appLabelsField' });
  readonly id = nextFieldId();
  readonly labelId = `${this.id}-label`;
  readonly hintId = `${this.id}-hint`;
  readonly errorId = `${this.id}-error`;
  readonly invalid = computed(() => !!this.error());
  readonly required = computed(() => false);
  readonly describedBy = computed(() =>
    this.invalid() ? `${this.hintId} ${this.errorId}` : this.hintId,
  );
}

/** Asks the browser's own question before the tab closes or reloads. */
const stay = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  // Older browsers ask only when a return value is set.
  event.returnValue = '';
};

/** How a file sent after Create ended: added, not added (refused, failed, or stopped while its bytes went out), or `left` to finish on its own when the stop came after its last byte. */
function endOf(upload: Upload, stopping: Promise<void>): Promise<'added' | 'not' | 'left'> {
  const ended = upload.done.then((stored): 'added' | 'not' => (stored ? 'added' : 'not'));
  return Promise.race([
    ended,
    stopping.then(() => (upload.progress() < 1 ? ended : ('left' as const))),
  ]);
}

/** The "New issue" dialog (design 2026-11-23, backlog-new-issue mockup; its properties as variant B of new-issue/variants.html, the owner's choice): the project as read-only words, Title (required, one line, Enter creates, Tab goes on into the description's text past its toolbar), Description (the description editor with its toolbar on top, as on the issue page: design 2026-11-24), and a row of property pills: Type, Priority, Assignee (with search), Size, Labels (a pill that turns into its comma field in place), and Sprint when the project has open sprints (Backlog by default). "Create another" keeps it open after a create with the properties kept, the title and description cleared and focus in Title, and says what was made. A picture pasted, dropped or attached into Description lands in its text, drawn from the local file; any other file stands as a row under it, as in a comment, with "×". Both are kept in the browser and sent to the issue once it is created, the rows' files as Attach a file sends them, so they are in its strip (attachments design, "Files in the New issue dialog"); Create waits for them, and a file that fails is said by a toast, the issue created with the rest. Create issue (Ctrl or ⌘ and Enter anywhere) creates through the page, then places the issue in the chosen sprint; when that second step fails the issue stays created in the backlog and the page says why. Server refusals show on their field or on the error line; a lost right or an archive closes it. Cancel, Escape and the backdrop ask first when something was typed (after Create another, the properties it kept count as the start); Escape in the link popover closes only the popover. While a create is on its way, Escape, Cancel and Close stop it (`stop`) and the backdrop does nothing. */
@Component({
  selector: 'app-new-issue-dialog',
  imports: [
    Enter,
    ButtonDirective,
    ComposerFiles,
    DescriptionField,
    DropVeil,
    EpicTag,
    FormField,
    Icon,
    InputDirective,
    KeyCap,
    LabelsField,
    PersonLabel,
    PriorityLabel,
    ProjectTile,
    Select,
    SelectOptionTemplate,
    SizeLabel,
    Switch,
    TypeLabel,
  ],
  host: { '(keydown)': 'keydown($event)' },
  providers: [AttachmentsStore],
  templateUrl: './new-issue-dialog.html',
  // The Labels pill shares the select's pill look.
  styleUrls: ['./new-issue-dialog.css', '../ui/atoms/property-pill.css'],
})
export class NewIssueDialog {
  protected readonly data = inject<NewIssueData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly api = inject(ApiClient);
  private readonly confirm = inject(ConfirmDialog);
  /** The files put in Description, a picture in its text and any other file as a row under it: there is no issue yet, so they are kept unsent till it is created. */
  private readonly files = inject(AttachmentsStore);
  /** The rows under the description stand only while there is one, so an empty list adds no gap. */
  protected readonly rows = computed(() => this.files.composerIds().length > 0);
  /** The dialog has closed; a create on its way still finishes. */
  private gone = false;
  /** Escape, Cancel or Close came while the create or its files were on their way: once it answers, the dialog closes with what was made (`stop`). */
  private stopped = false;
  /** Ends the wait for the files sent after Create (`stop`). */
  private heard = (): void => undefined;
  private readonly titleField = viewChild.required<ElementRef<HTMLTextAreaElement>>('titleInput');
  private readonly descriptionField = viewChild.required<DescriptionField>('descriptionRef');
  private readonly titleRef = viewChild.required<FormField>('titleRef');
  private readonly labelsInput = viewChild<ElementRef<HTMLInputElement>>('labelsInput');
  private readonly injector = inject(Injector);
  protected readonly project = this.data.project;
  /** A title typed in the command menu starts it; setting a field's value leaves the caret at its end. */
  protected readonly title = signal(oneLine(this.data.title ?? ''));
  protected readonly description = signal('');
  protected readonly createKeys = shortcutAria('Mod Enter');
  protected readonly createCap = shortcutCaps('Mod Enter').join(ON_MAC ? '' : ' ');
  protected readonly typeId = signal(this.project.types[0]?.id ?? '');
  protected readonly priority = signal<Priority>('medium');
  protected readonly size = signal<Size | null>(null);
  protected readonly assignee = signal<string | null>(null);
  protected readonly labels = signal('');
  /** The Labels pill is its text field while this is true: from its activation until the field loses focus. */
  protected readonly editingLabels = signal(false);
  /** The pill shows three labels as words, then "+ more" without a number; its name says them all. */
  protected readonly labelList = computed(() => splitLabels(this.labels()));
  protected readonly firstLabels = computed(() => this.labelList().slice(0, 3).join(', '));
  protected readonly moreLabels = computed(() => this.labelList().length > 3);
  protected readonly labelsName = computed(() => {
    const list = this.labelList();
    const rest = list.slice(3).join(', ');
    if (!list.length) return $localize`Labels: none`;
    return rest
      ? $localize`Labels: ${this.firstLabels()}:shown: + more: ${rest}:rest:`
      : $localize`Labels: ${this.firstLabels()}:shown:`;
  });
  /** The empty pill's word beside the dashed face; the list still says "Unassigned". */
  protected readonly assigneeWord = $localize`Assignee`;
  protected readonly sprint = signal<number | null>(null);
  /** The epic chosen in Parent, by key (epics design, "The web: New issue and the command menu"). */
  protected readonly parent = signal<string | null>(null);
  /** The project's epics for Parent (the first 100, with those found by their words). */
  protected readonly epics = new FilterChoices();
  /** Parent is there when the project has an epic-level type and the chosen type is standard. */
  protected readonly parentShown = computed(
    () =>
      this.project.types.some((type) => type.level === 'epic') &&
      this.project.types.find((type) => type.id === this.typeId())?.level !== 'epic',
  );
  protected readonly parentChoices = computed((): readonly ParentChoice[] => [
    { value: null, label: $localize`No epic`, unset: true },
    ...(this.epics.epics() ?? []).map((epic) => ({
      value: epic.key as string | null,
      label: `${epic.key}, ${epic.title}`,
      epic: { key: epic.key, title: epic.title, color: epic.color },
    })),
  ]);
  protected readonly parentHint = $localize`Only epics of ${this.project.name}:project: can be parents.`;
  protected readonly another = signal(false);
  protected readonly busy = signal(false);
  /** The issue is made and its kept files are on their way to it: the button says so. */
  protected readonly busyLabel = computed(() =>
    this.sending() ? $localize`Adding the files…` : $localize`Creating the issue…`,
  );
  private readonly sending = signal(false);
  protected readonly closing = signal(false);
  protected readonly titleError = signal<string | null>(null);
  protected readonly labelsError = signal<string | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly said = signal('');
  /** A refused file's line, as an open editor's foot says it on the issue page; else what was said last. */
  protected readonly status = computed(() => this.files.footLine()?.text ?? this.said());
  private readonly people = signal<readonly PersonRef[]>([]);
  private readonly sprints = signal<SprintList | null>(null);
  /** One id per draft: a failed try sends the same id again, so a lost answer never makes two issues (spec section 6). */
  private id = newId();
  protected readonly types = typeOptions(this.project.types);
  protected readonly priorities = priorityOptions();
  protected readonly sizes = sizeOptions();
  private readonly me = inject(SessionStore).person;
  /** You first after Unassigned, as in every assignee picker. */
  protected readonly assignees = computed(() => assigneeOptions(this.people(), this.me()?.id));
  protected readonly sprintChoices = computed(() => {
    const list = this.sprints();
    return list && list.sprints.length > 0 ? sprintOptions(list) : null;
  });
  protected readonly nobody = (query: string) =>
    $localize`Nobody matches “${query}:query:”. Check the spelling.`;
  /** The properties a draft starts with: the defaults, then after a create with Create another the ones it kept. */
  private readonly start = signal(this.properties());
  /** Something typed would be lost on close: text in Title or Description, or Labels or a property changed from what the draft started with (Create another keeps the last issue's, which are not lost). */
  private readonly wrote = computed(
    () =>
      this.title().trim() !== '' ||
      this.description() !== '' ||
      JSON.stringify(this.properties()) !== JSON.stringify(this.start()),
  );
  /** Something would be lost on close: what was typed, or a file in the rows. */
  protected readonly typed = computed(() => this.wrote() || this.rows());

  private properties() {
    return {
      labels: this.labels().trim(),
      typeId: this.typeId(),
      priority: this.priority(),
      size: this.size(),
      assignee: this.assignee(),
      parent: this.parent(),
    };
  }

  constructor() {
    this.files.keepUnsent = true;
    void this.read();
    // An epic has no parent: choosing an epic-level type drops the one chosen.
    effect(() => {
      if (!this.parentShown()) untracked(() => this.parent.set(null));
    });
    const destroyRef = inject(DestroyRef);
    if (this.data.fromMenu)
      holdMenuEnter(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, destroyRef);
    // A click beside the dialog while it is busy does nothing: only Escape, Cancel and Close stop the files.
    this.ref.backdropClick.subscribe(() => this.busy() || void this.cancel());
    const keys = this.ref.keydownEvents.subscribe((event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      void this.cancel();
    });
    destroyRef.onDestroy(() => {
      keys.unsubscribe();
      this.gone = true;
      // Closed without creating (Cancel, Escape, a lost right): the kept files go with it, unsent. Closed while a create is on its way (Back closes the dialog), the create still sends them, then lets go of the rest.
      if (!this.busy()) this.files.dropKept();
    });
  }

  /** A file dropped or pasted in the dialog but off the text goes to the description: a picture into its text at its end, any other file as a row under it; when the text cannot take it now (its editor still loading, the Markdown source shown, a create on its way), the foot line says so. */
  protected takeFiles(files: File[]): void {
    if (!this.descriptionField().takeFiles(files))
      this.files.footLine.set({ target: 'description', text: NOT_NOW });
  }

  /** The project's people for Assignee, and its open sprints for Sprint (shown only when there are some; never read with sprints off, sprints switch design). */
  private async read(): Promise<void> {
    const path = `/projects/${encodeURIComponent(this.project.key)}`;
    if (this.project.types.some((type) => type.level === 'epic')) {
      this.epics.use(this.project.key);
      void this.epics.loadEpics();
    }
    const [people, sprints] = await Promise.all([
      this.api.get(`${path}/people`, projectPeopleSchema),
      this.project.sprints ? this.api.get(`${path}/sprints`, sprintListSchema) : null,
    ]);
    if (people.ok) this.people.set(people.data);
    if (sprints?.ok) {
      this.sprints.set(sprints.data);
      const wanted = this.data.sprint;
      if (wanted !== null && sprints.data.sprints.some((each) => each.number === wanted))
        this.sprint.set(wanted);
    }
  }

  /** Ctrl/⌘+Enter anywhere in the dialog; the description answers its own (`commit`), so it is not counted twice. */
  protected keydown(event: KeyboardEvent): void {
    if ((event.target as Element | null)?.closest?.('app-description-field')) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void this.create();
    }
  }

  protected titleKey(event: Event): void {
    event.preventDefault();
    void this.create();
  }

  /** A title is one line: a pasted line break becomes a space. */
  protected typeTitle(value: string): void {
    this.title.set(oneLine(value));
    this.titleError.set(null);
  }

  protected async create(): Promise<void> {
    if (this.busy() || this.closing()) return;
    this.descriptionField().flush();
    const title = this.title().trim();
    const labels = parseLabels(this.labels());
    this.titleError.set(title === '' ? TITLE_EMPTY : title.length > 255 ? TITLE_LONG : null);
    // The text area's maxlength went with the editor: the limit is said here instead.
    if (!this.titleError() && this.description().length > 50_000) {
      this.problem.set(DESCRIPTION_LONG);
      return this.descriptionField().focus();
    }
    this.labelsError.set(labels === null ? LABELS_TOO_MANY : null);
    if (this.titleError()) return this.titleRef().focus();
    if (labels === null) return this.focusLabels();
    this.problem.set(null);
    this.stopped = false;
    this.busy.set(true);
    // With files kept, closing or reloading the tab asks first from here to the create's end, the dialog closed or not: a reload would leave links that draw nothing.
    const kept = this.files.uploads().some((each) => each.kept());
    if (kept) window.addEventListener('beforeunload', stay);
    let made = false;
    try {
      const description = this.description();
      // The create takes the epic's id, the menu holds its key: the epic is read for it.
      const epic = this.parentShown() ? this.parent() : null;
      let parentId: string | undefined;
      if (epic !== null) {
        const read = await this.api.get(`/issues/${encodeURIComponent(epic)}`, issueSchema);
        if (!read.ok) return this.problem.set(this.parentHint);
        parentId = read.data.id;
        // Stopped before the create left: nothing is made.
        if (this.stopped) return;
      }
      const result = await this.data.submit({
        id: this.id,
        title,
        ...(description.trim() ? { description } : {}),
        ...(this.typeId() ? { typeId: this.typeId() } : {}),
        priority: this.priority(),
        size: this.size(),
        assigneeId: this.assignee(),
        labels,
        ...(parentId ? { parentId } : {}),
      });
      if (!result.ok)
        return this.refusedWith(result.status, result.error.code, result.error.fields);
      made = true;
      this.id = newId();
      this.files.footLine.set(null);
      // The files the text still links go to the new issue, which takes them as its description's, and the rows' files as Attach a file sends them; the rest end unsent. Stopped while it was created, none is sent.
      const wanted = [...attachmentIdsIn(description), ...this.files.composerIds()];
      const wantedKept = this.files
        .uploads()
        .filter((each) => each.kept() && wanted.includes(each.id)).length;
      const stopping = new Promise<void>((resolve) => (this.heard = resolve));
      this.sending.set(true);
      const sent = this.files.sendKept(result.data.key, this.stopped ? [] : wanted);
      const ended = await Promise.all(sent.map((each) => endOf(each, stopping)));
      this.sending.set(false);
      const lost = sent.filter((_, at) => ended[at] === 'not');
      const count = wantedKept - sent.length + lost.length;
      // The one refused or failed is named with its own words, as the page's toast replaces its own.
      const said = count === 1 ? lost[0]?.said() : null;
      const sprint = this.sprint();
      const sprintFailed = sprint === null ? null : await this.place(result.data.key, sprint);
      const another = this.another() && !this.stopped;
      this.data.created({
        key: result.data.key,
        sprint: sprintFailed === null ? sprint : null,
        sprintFailed,
        another,
        notAdded: said == null ? count : { name: lost[0]!.name, said },
      });
      if (!another) return this.close();
      this.start.set(this.properties());
      // The fields too: the bound value may not have changed since the last render.
      this.title.set('');
      this.descriptionField().clear();
      this.files.composerIds.set([]);
      this.titleField().nativeElement.value = '';
      this.said.set(
        sprintFailed ?? $localize`Created ${result.data.key}:key:. Write the next one.`,
      );
      this.titleField().nativeElement.focus();
    } finally {
      window.removeEventListener('beforeunload', stay);
      this.busy.set(false);
      this.sending.set(false);
      if (this.gone) this.files.dropKept();
      // Stopped, and nothing was made: Escape or Cancel now act as they do on a draft.
      if (this.stopped && !made) {
        this.stopped = false;
        void this.cancel();
      }
    }
  }

  /** The planning command, after the create: null when placed, else the sentence that says the issue is in the backlog and why. */
  private async place(key: string, sprint: number): Promise<string | null> {
    const placed = await this.api.post(
      `/projects/${encodeURIComponent(this.project.key)}/order`,
      { keys: [key], sprint, at: 'bottom' },
      placedIssuesSchema,
    );
    if (placed.ok) return null;
    // Sprints turned off while the dialog was open: the server's sentence, naming no sprint (sprints switch review M3).
    const off = sprintsOffSaid(placed).said;
    if (off !== undefined) return $localize`Created ${key}:key:. ${off}:said:`;
    const name = this.sprints()?.sprints.find((each) => each.number === sprint)?.name ?? '';
    const why =
      placed.status === 403
        ? $localize`you may not plan sprints here`
        : placed.status === 0
          ? $localize`the request did not get through`
          : $localize`the sprint no longer takes it`;
    return $localize`Created ${key}:key: in the backlog: it could not be added to ${name}:sprint:, because ${why}:why:.`;
  }

  private refusedWith(status: number, code: string, fields?: Readonly<Record<string, string>>) {
    if (status === 403 || code === 'project_archived') {
      // Told once the dialog closed and focus went back, so the page can move focus on when the button left.
      return this.close(() => this.data.refused(status === 403 ? FORBIDDEN : ARCHIVED));
    }
    if (code === 'validation_failed' && fields) {
      if (fields['title']) {
        this.titleError.set(TITLE_EMPTY);
        return this.titleRef().focus();
      }
      if (fields['labels']) {
        this.labelsError.set(LABELS_TOO_MANY);
        return this.focusLabels();
      }
      if (fields['description']) {
        this.problem.set(DESCRIPTION_LONG);
        return this.descriptionField().focus();
      }
      if (fields['parentId']) return this.problem.set(this.parentHint);
    }
    this.problem.set(NOT_CREATED);
  }

  /** Turns the Labels pill into its field and puts focus in it once rendered; a field that already has focus is not read again, so its error is said politely instead (as `FormField.focus()` does). */
  protected focusLabels(): void {
    this.editingLabels.set(true);
    afterNextRender(
      () => {
        const field = this.labelsInput()?.nativeElement;
        if (!field) return;
        const error = this.labelsError();
        if (field !== document.activeElement) field.focus();
        else if (error) announcePolitely(this.injector, error, () => field.isConnected);
      },
      { injector: this.injector },
    );
  }

  protected async cancel(): Promise<void> {
    if (this.closing() || this.gone) return;
    if (this.busy()) return this.stop();
    // What was typed in the description a moment ago counts too.
    this.descriptionField().flush();
    if (
      this.typed() &&
      !(await this.confirm.confirm({
        heading: $localize`Discard this issue?`,
        body: this.wrote()
          ? $localize`What you typed is not saved.`
          : $localize`What you added is not saved.`,
        action: $localize`Discard`,
        tone: 'danger',
        cancel: $localize`Keep writing`,
      }))
    )
      return;
    this.close();
  }

  /** Escape, Cancel or Close while busy: the create's answer is waited for, as the issue may exist already; then the files whose bytes are still going out stop, those added stay, the dialog closes, and the page's toast says what was not added. A file whose bytes are all out would be stored all the same: it is left to finish, as after Back, and not waited for, so a server that never answers cannot hold the dialog; refused then, it says so itself. */
  private stop(): void {
    this.stopped = true;
    this.heard();
    if (!this.sending()) return;
    for (const each of this.files.uploads()) if (each.progress() < 1) this.files.stop(each.id);
  }

  /** Closes 6 px down in 140 ms (README motion table), at once under reduced motion. */
  private close(then?: () => void): void {
    const shut = () => {
      this.ref.close();
      then?.();
    };
    if (reducedMotion()) return shut();
    this.closing.set(true);
    setTimeout(shut, 140);
  }
}

import {
  Component,
  ElementRef,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { ProjectDetail, UpdateProject, Visibility } from '@wilco/contracts';
import { IdeasStart, ideasOfProject, ideasPlaces, parentOf } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { SaveBar } from '../ui/molecules/save-bar';
import { Switch } from '../ui/atoms/switch';
import { IdeasPart } from './ideas-part';
import { SettingsStore, type SettingsOutcome } from './settings.store';
import { CONFLICT, nameErrorText, refocusInSettings, refusalText, reloaded } from './refusals';
import { askToLeave, warnBeforeUnload, type HasDraft } from './unsaved';

type Field = 'name' | 'description' | 'visibility' | 'sprints';

/** The project's name, description, who sees it and (a delivery project's) Sprints, edited as a draft with the save bar, and the archive card (settings-general frames 02 to 10; plan M7 decisions 15 to 17, 31). The draft keeps the fields the person touched; every other one follows each answer and reload, and Save sends only touched fields that differ from the settings shown, so a reload after a conflict never carries an old value back. Changing who sees it asks first, both ways. Archive is held while there are unsaved changes. Read-only (a definition list) for a Member or Viewer and for an archived project. */
@Component({
  selector: 'app-general-section',
  imports: [
    IdeasPart,
    ButtonDirective,
    InputDirective,
    FormField,
    RadioTiles,
    RadioTile,
    SaveBar,
    Switch,
  ],
  templateUrl: './general-section.html',
  styles: `
    :host {
      --key-field-width: 200px;
      --danger-words: 260px;
      display: block;
    }
    h2 {
      margin: 0 0 var(--space-16);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      padding: var(--space-28);
    }
    .key {
      max-inline-size: var(--key-field-width);
    }
    /* At most 200 characters: three lines always hold it, so no grip (settings-general frame 02). */
    textarea {
      --input-resize: none;
    }
    .danger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-24);
      /* A plain row under the form, no frame (the owner, 2026-12-01); a hairline parts it from the Ideas row above it. */
      margin-block-start: var(--space-8);
      padding: var(--space-20) var(--space-24);
    }
    /* Sprints under who sees it: its words and the switch on one line, the switch at the end. */
    .sprints {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-16);
    }
    .sprints .wl-hint {
      margin: var(--space-2) 0 0;
    }
    app-ideas-part + .danger {
      margin-block-start: 0;
      box-shadow: var(--divider);
    }

    .words {
      flex: 1 1 var(--danger-words);
      min-inline-size: 0;
    }
    .words b {
      display: block;
      margin-block-end: var(--space-2);
      font-weight: var(--fw-strong);
    }
    .words p,
    .why {
      margin: 0;
      color: var(--text2);
    }
    .act {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--space-6);
    }
    .why {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      text-align: end;
    }
    .read {
      display: grid;
      grid-template-columns: max-content minmax(0, 1fr);
      gap: var(--space-14) var(--space-40);
      margin: 0;
      padding: var(--space-28);
    }
    dt {
      font-weight: var(--fw-medium);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .key-text {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-md);
      line-height: var(--lh-mono-md);
      font-variant-numeric: tabular-nums;
      letter-spacing: var(--tracking-key);
    }
    .read .wl-hint {
      display: block;
    }
    .quiet {
      color: var(--text3);
    }
    @media (width < 640px) {
      .form,
      .read {
        padding: var(--space-20) var(--space-16);
      }
      .read {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-4);
      }
      .read dd + dt {
        margin-block-start: var(--space-12);
      }
      .danger {
        padding: var(--space-16);
      }
      .act {
        align-items: stretch;
        inline-size: 100%;
      }
      .why {
        text-align: start;
      }
    }
  `,
})
export class GeneralSection implements HasDraft {
  protected readonly store = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly nameField = viewChild<FormField>('nameField');
  private readonly descriptionField = viewChild<FormField>('descriptionField');

  protected readonly name = signal('');
  protected readonly description = signal('');
  protected readonly visibility = signal<Visibility>('organisation');
  protected readonly sprints = signal(true);
  /** The fields the person changed since the last save or discard. */
  private readonly touched = signal<ReadonlySet<Field>>(new Set());
  protected readonly saved = signal(false);
  protected readonly nameError = signal<string | null>(null);
  protected readonly descriptionError = signal<string | null>(null);

  private readonly session = inject(SessionStore);
  private readonly starter = inject(IdeasStart);
  /** The project's own live Ideas (Ideas per project design, "Switching on"), else null. */
  protected readonly ideas = computed(() => {
    const project = this.store.project();
    return project ? ideasOfProject(ideasPlaces(this.session), project.key) : null;
  });
  /** This is a project's own Ideas: it follows its project's name, visibility and archive, so General reads them and offers no archive. */
  protected readonly follows = computed(() => {
    const project = this.store.project();
    return !!project && parentOf(ideasPlaces(this.session), project.key) !== null;
  });
  protected readonly starting = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Start Ideas for the project: its Ideas page opens with the caret in the adder, the toast with Undo (`IdeasStart`). */
  protected async start(key: string, name: string): Promise<void> {
    if (this.starting()) return;
    this.starting.set(true);
    this.refusal.set(null);
    const refused = await this.starter.start({ key, name });
    this.starting.set(false);
    this.refusal.set(refused);
  }

  protected readonly count = computed(() => $localize`${this.description().length}:count: of 200`);
  /** A touched field that differs from the settings shown. */
  readonly dirty = computed(() => {
    const project = this.store.project();
    return !!project && Object.keys(this.changes(project)).length > 0;
  });

  constructor() {
    // Every answer and every reload: the fields the person did not touch follow the settings.
    effect(() => {
      const project = this.store.project();
      if (project) untracked(() => this.reseed(project));
    });
    warnBeforeUnload(this.dirty);
    // The page's aside previews the draft as others would see it, as one types (d-beacon-signal settings.html): the stored name while the field is empty, since an empty name is not saved.
    effect(() => {
      const project = this.store.project();
      this.store.preview.set(
        project && {
          name: this.name().trim() || project.name,
          description: this.description().trim(),
          visibility: this.visibility(),
        },
      );
    });
    inject(DestroyRef).onDestroy(() => this.store.preview.set(null));
  }

  canLeave(): boolean | Promise<boolean> {
    return askToLeave(this.confirm, this.dirty(), this.store.busy().has('general'));
  }

  protected edit(field: Exclude<Field, 'sprints'>, value: string): void {
    if (field === 'visibility') {
      if (value !== 'organisation' && value !== 'organisation_read' && value !== 'private') return;
      this.visibility.set(value);
    } else {
      this[field].set(value);
      (field === 'name' ? this.nameError : this.descriptionError).set(null);
    }
    this.touched.update((fields) => new Set(fields).add(field));
    this.saved.set(false);
  }

  /** The Sprints switch: a field of the draft, as the others, sent with Save (refused with "End Sprint 14 first." while a sprint runs). */
  protected switchSprints(on: boolean): void {
    this.sprints.set(on);
    this.touched.update((fields) => new Set(fields).add('sprints'));
    this.saved.set(false);
  }

  protected async save(): Promise<void> {
    const project = this.store.project();
    if (!project || this.store.busy().has('general')) return;
    const changes = this.changes(project);
    if (!Object.keys(changes).length) return;
    if (changes.name !== undefined && !changes.name) {
      this.nameError.set($localize`Enter a name.`);
      this.nameField()?.focus();
      return;
    }
    if (
      changes.visibility &&
      !(await this.confirm.confirm(this.question(project, changes.visibility)))
    )
      return;
    const outcome = await this.store.send('general', 'patch', '', changes);
    if (outcome.ok) {
      // A conflict said before this save is answered now.
      if (this.toasts.message() === CONFLICT) this.toasts.dismiss();
      this.touched.set(new Set());
      const shown = this.store.project();
      if (shown) this.reseed(shown);
      this.saved.set(true);
      return;
    }
    if (outcome.reason === 'invalid') {
      this.showErrors(outcome.fields);
      return;
    }
    this.refused(outcome, $localize`Your changes were not saved. Try again.`);
  }

  protected discard(): void {
    this.touched.set(new Set());
    this.nameError.set(null);
    this.descriptionError.set(null);
    this.saved.set(false);
    const project = this.store.project();
    if (project) this.reseed(project);
    // The save bar and its Discard are gone: the first field takes the focus.
    this.nameField()?.focus();
  }

  protected async archive(): Promise<void> {
    const project = this.store.project();
    if (!project || this.dirty() || this.store.busy().has('archive')) return;
    const yes = await this.confirm.confirm({
      heading: $localize`Archive ${project.name}:name:?`,
      body: $localize`${project.name}:name: becomes read-only until an Admin unarchives it: nobody can add or change its issues or its settings. Everyone who sees it can still read it, and members can still be added and removed.`,
      action: $localize`Archive ${project.name}:name:`,
      tone: 'danger',
    });
    if (!yes) return;
    const outcome = await this.store.send('archive', 'post', '/archive', {});
    if (!outcome.ok)
      this.refused(outcome, $localize`${project.name}:name: was not archived. Try again.`);
    // The form is read-only now (or for a refusal, may be): focus goes to Unarchive rather than the page's end.
    if (outcome.ok) refocusInSettings(this.injector, this.host);
  }

  /** Only touched fields that differ from what is stored; the server trims, so a space more is no change. */
  private changes(project: ProjectDetail): Omit<UpdateProject, 'version'> {
    const touched = this.touched();
    const changes: Omit<UpdateProject, 'version'> = {};
    const name = this.name().trim();
    const description = this.description().trim();
    if (touched.has('name') && name !== project.name) changes.name = name;
    if (touched.has('description') && description !== (project.description ?? ''))
      changes.description = description;
    if (touched.has('visibility') && this.visibility() !== project.visibility)
      changes.visibility = this.visibility();
    if (touched.has('sprints') && this.sprints() !== project.sprints)
      changes.sprints = this.sprints();
    return changes;
  }

  private reseed(project: ProjectDetail): void {
    const touched = this.touched();
    if (!touched.has('name')) this.name.set(project.name);
    if (!touched.has('description')) this.description.set(project.description ?? '');
    if (!touched.has('visibility')) this.visibility.set(project.visibility);
    if (!touched.has('sprints')) this.sprints.set(project.sprints);
  }

  /** Decision 16: who gains or loses sight of the project, said before it happens. */
  private question(project: ProjectDetail, to: Visibility) {
    const name = project.name;
    if (to === 'organisation_read' && project.visibility === 'private')
      return {
        heading: $localize`Let the organisation read ${name}:name:?`,
        body: $localize`Everyone in the organisation will read ${name}:name: and its issues. Only its members, and organisation Owners and Admins, change them.`,
        action: $localize`Let it read`,
        tone: 'default' as const,
      };
    if (to === 'organisation' && project.visibility === 'organisation_read')
      return {
        heading: $localize`Let everyone in the organisation change ${name}:name:?`,
        body: $localize`Every member of the organisation will add, change and move the issues of ${name}:name:, not only its members.`,
        action: $localize`Let everyone change it`,
        tone: 'default' as const,
      };
    if (to === 'organisation_read')
      return {
        heading: $localize`Let only the members of ${name}:name: change it?`,
        body: $localize`Everyone in the organisation still reads ${name}:name: and its issues. Only its members, and organisation Owners and Admins, change them.`,
        action: $localize`Save`,
        tone: 'default' as const,
      };
    return to === 'private'
      ? {
          heading: $localize`Make ${name}:name: private?`,
          body: $localize`Members of the organisation who are not added to ${name}:name: will no longer see it or its issues. Their assistant tokens limited to ${name}:name: stop reading it.`,
          action: $localize`Make private`,
          tone: 'default' as const,
        }
      : {
          heading: $localize`Make ${name}:name: visible to the organisation?`,
          body: $localize`Every member of the organisation will see ${name}:name: and its issues.`,
          action: $localize`Make visible`,
          tone: 'default' as const,
        };
  }

  private showErrors(fields: Readonly<Record<string, string>>): void {
    const name = fields['name'];
    const description = fields['description'];
    if (name) this.nameError.set(nameErrorText(name));
    if (description)
      this.descriptionError.set(
        description === 'too_big'
          ? $localize`At most 200 characters.`
          : $localize`The description has a character that cannot be kept. Remove it.`,
      );
    if (name) this.nameField()?.focus();
    else if (description) this.descriptionField()?.focus();
    else this.toasts.show($localize`Your changes were not saved. Try again.`);
  }

  /** A refusal other than a field: the store has read the settings again where it says so, and the draft stays as typed. */
  private refused(outcome: Exclude<SettingsOutcome, { ok: true }>, failed: string): void {
    const text = refusalText(outcome, { failed });
    if (text) this.toasts.show(text);
    // The settings were read again: the controls go for a role that changed or a project archived meanwhile.
    if (reloaded(outcome)) refocusInSettings(this.injector, this.host);
  }
}

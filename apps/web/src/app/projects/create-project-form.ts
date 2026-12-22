import {
  Component,
  effect,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  createProjectSchema,
  type CreateProject,
  type TemplateName,
  type Visibility,
} from '@wilco/contracts';
import { KeyPreview } from './key-preview';
import { suggestKey } from './suggest-key';
import { TEMPLATES, TEMPLATE_NAMES } from './templates';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { FormField } from '../ui/molecules/form-field';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { StatusFlow } from '../ui/molecules/status-flow';
import { ToastClear } from '../ui/atoms/toast-clear';

/** What a server said about the fields, one sentence per field. */
export interface ProjectErrors {
  name?: string;
  key?: string;
  description?: string;
}

/** Short, because the key's hint right above it already says what a key is. */
export const KEY_RULE = $localize`This is not a key yet.`;
export const NAME_RULE = $localize`Give the project a name of up to 100 characters.`;
export const DESCRIPTION_RULE = $localize`Keep the description to one sentence of plain text, up to 200 characters.`;

/** Who sees a project that is not private: an Ideas board is read by everyone and changed by its members; a delivery project is open to everyone. */
const openTo = (template: TemplateName): Visibility =>
  template === 'ideas' ? 'organisation_read' : 'organisation';

/** The new-project form (new-project mockup, new-project-states for the description and the errors, new-project-visibility for who sees it): template, who sees it, name, key with its suggestion and preview, an optional description, Create project and Cancel. It checks the fields with the contract and sends a project only when they fit; what happens then is the page's, which hands back the server's sentences as `errors`. Whenever errors arrive, from the page or its own check, focus moves to the first field they are about. */
@Component({
  selector: 'app-create-project-form',
  imports: [
    RouterLink,
    ButtonDirective,
    InputDirective,
    LinkDirective,
    FormField,
    RadioTiles,
    RadioTile,
    StatusFlow,
    KeyPreview,
    ToastClear,
  ],
  template: `
    <form class="wl-card" novalidate [attr.aria-busy]="busy() || null" (submit)="send($event)">
      <app-radio-tiles
        legend="Template"
        i18n-legend
        [value]="template()"
        (valueChange)="pick($event)"
      >
        @for (name of names(); track name) {
          @let summary = templates[name];
          <app-radio-tile [value]="name" [heading]="summary.heading">
            <app-status-flow [statuses]="summary.statuses" />&ngsp;
            <span>{{ summary.description }}</span>
            @if (summary.sprints) {
              &ngsp;<span>{{ summary.sprints }}</span>
            }
          </app-radio-tile>
        }
      </app-radio-tiles>
      <app-radio-tiles
        legend="Who sees it"
        i18n-legend
        [value]="visibility()"
        (valueChange)="pickVisibility($event)"
      >
        @if (template() === 'ideas') {
          <app-radio-tile
            value="organisation_read"
            heading="Everyone in the organisation reads it; its members change it"
            i18n-heading
          >
            <span i18n>Add people as members to let them change it.</span>
          </app-radio-tile>
        } @else {
          <app-radio-tile value="organisation" heading="Everyone in the organisation" i18n-heading>
            <span i18n>Everyone who signs in can see it and add issues.</span>
          </app-radio-tile>
        }
        <app-radio-tile value="private" heading="Private" i18n-heading>
          <span i18n>Visible to its members and to organisation Owners and Admins.</span>
        </app-radio-tile>
      </app-radio-tiles>
      <app-form-field #nameField label="Name" i18n-label [error]="nameError()">
        <input
          appInput
          name="name"
          autocomplete="off"
          [value]="name()"
          (input)="typeName($any($event.target).value)"
        />
      </app-form-field>
      <div class="key-row">
        <app-form-field
          #keyField
          class="key"
          label="Key"
          i18n-label
          hint="2 to 10 capital letters and digits, starting with a letter."
          i18n-hint
          [error]="keyError()"
        >
          <div class="key-control">
            <input
              appInput
              mono
              name="key"
              autocomplete="off"
              [value]="key()"
              (input)="typeKey($any($event.target))"
            />
          </div>
        </app-form-field>
        <app-key-preview class="preview" [key]="key()" />
      </div>
      <app-form-field
        #descriptionField
        label="Description"
        i18n-label
        optional
        hint="One sentence, shown under the name on the project list. Up to 200 characters."
        i18n-hint
        [error]="descriptionError()"
      >
        <input
          appInput
          name="description"
          autocomplete="off"
          maxlength="200"
          [value]="description()"
          (input)="typeDescription($any($event.target).value)"
        />
      </app-form-field>
      <div class="actions" appToastClear>
        <button
          type="submit"
          appButton="accent"
          [busy]="busy()"
          busyLabel="Creating the project…"
          i18n-busyLabel
          i18n
        >
          Create project
        </button>
        <a appLink tone="quiet" routerLink="/" i18n>Cancel</a>
      </div>
    </form>
  `,
  styles: `
    :host {
      --key-width: 180px;
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      padding: var(--space-28);
    }
    /* The preview sits beside the key, over the field's empty right side, so the field's hint and error run under both (new-project mockup). */
    .key-row {
      display: grid;
      grid-template-columns: var(--key-width) minmax(0, 1fr);
      column-gap: var(--space-16);
    }
    .key {
      grid-area: 1 / 1 / 2 / 3;
    }
    .key-control {
      inline-size: var(--key-width);
    }
    .preview {
      grid-area: 1 / 2;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-16);
      margin-block-start: var(--space-4);
      padding-block-start: var(--space-24);
      box-shadow: var(--divider);
    }
    @media (width < 640px) {
      form {
        padding: var(--space-20);
      }
      .key-row {
        grid-template-columns: minmax(0, 1fr);
      }
      /* The preview takes room under the key only once it names issues. */
      .key-row:has(app-issue-key) {
        row-gap: var(--space-16);
      }
      .key,
      .preview {
        grid-area: auto;
      }
      .key-control {
        inline-size: auto;
      }
    }
  `,
})
export class CreateProjectForm {
  /** A create is on its way: the button says so and the form sends nothing more. */
  readonly busy = input(false);
  /** The server's sentences; each goes as soon as its field is edited. */
  readonly errors = input<ProjectErrors>({});
  readonly template = model<TemplateName>('software');
  readonly visibility = model<Visibility>('organisation');
  readonly submitted = output<CreateProject>();

  /** The templates offered, in the page's order: Ideas only while the organisation has no Ideas board (the page decides). */
  readonly names = input<readonly TemplateName[]>(TEMPLATE_NAMES);
  protected readonly templates = TEMPLATES;
  private readonly nameField = viewChild.required<FormField>('nameField');
  private readonly keyField = viewChild.required<FormField>('keyField');
  private readonly descriptionField = viewChild.required<FormField>('descriptionField');
  protected readonly name = signal('');
  protected readonly key = signal('');
  protected readonly description = signal('');
  protected readonly nameError = linkedSignal(() => this.errors().name ?? '');
  protected readonly keyError = linkedSignal(() => this.errors().key ?? '');
  protected readonly descriptionError = linkedSignal(() => this.errors().description ?? '');
  private keyEdited = false;

  constructor() {
    // The page's errors reach the form with the next render: move to them then, not when the page set them.
    effect(() => {
      this.errors();
      untracked(() => this.focusFirstError());
    });
  }

  /** Moves to the first field that says what is wrong, in the order of the form. */
  private focusFirstError(): void {
    if (this.nameError()) this.nameField().focus();
    else if (this.keyError()) this.keyField().focus();
    else if (this.descriptionError()) this.descriptionField().focus();
  }

  protected pick(value: string): void {
    const name = this.names().find((candidate) => candidate === value);
    if (!name) return;
    this.template.set(name);
    if (this.visibility() !== 'private') this.visibility.set(openTo(name));
  }

  protected pickVisibility(value: string): void {
    if (value === 'private' || value === openTo(this.template())) this.visibility.set(value);
  }

  protected typeName(value: string): void {
    this.name.set(value);
    this.nameError.set('');
    if (this.keyEdited) return;
    this.key.set(suggestKey(value) ?? '');
    this.keyError.set('');
  }

  /** Upper-cases as the person types, and keeps the caret where it was. */
  protected typeKey(input: HTMLInputElement): void {
    this.keyEdited = true;
    this.keyError.set('');
    this.key.set(input.value.toUpperCase());
    if (input.value === this.key()) return;
    const { selectionStart, selectionEnd } = input;
    input.value = this.key();
    input.setSelectionRange(selectionStart, selectionEnd);
  }

  protected typeDescription(value: string): void {
    this.description.set(value);
    this.descriptionError.set('');
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const description = this.description().trim();
    const parsed = createProjectSchema.safeParse({
      key: this.key(),
      name: this.name(),
      template: this.template(),
      // A blank description is none at all.
      ...(description ? { description } : {}),
      // Whatever the tiles last showed, an Ideas board is never open for every Member to change (decision 5).
      visibility: this.visibility() === 'private' ? 'private' : openTo(this.template()),
    });
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
      this.nameError.set(fields.has('name') ? NAME_RULE : '');
      this.keyError.set(fields.has('key') ? KEY_RULE : '');
      this.descriptionError.set(fields.has('description') ? DESCRIPTION_RULE : '');
      this.focusFirstError();
      return;
    }
    this.nameError.set('');
    this.keyError.set('');
    this.descriptionError.set('');
    this.submitted.emit(parsed.data);
  }
}

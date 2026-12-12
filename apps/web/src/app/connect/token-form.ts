import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  TOKEN_EXPIRY_DAYS,
  createTokenSchema,
  type CreateToken,
  type TokenScope,
} from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { RadioDirective } from '../ui/atoms/radio';
import { InputDirective } from '../ui/atoms/input';
import { ProjectTile } from '../ui/atoms/project-tile';
import { FieldGroup } from '../ui/molecules/field-group';
import { FormField } from '../ui/molecules/form-field';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { Select, type SelectOption } from '../ui/molecules/select';
import type { TokenProject } from './tokens.store';
import { ToastClear } from '../ui/atoms/toast-clear';

/** What a server said about the fields, one sentence per field. */
export interface TokenErrors {
  name?: string;
  projectIds?: string;
}

export const NAME_UNSTORABLE = $localize`The name has a character that cannot be kept. Remove it.`;
export const NAME_TOO_LONG = $localize`Keep the name to 100 characters.`;
export const PROJECTS_MISSING = $localize`Choose at least one project.`;

let forms = 0;

/** The create form (connect mockup, frames 06 to 08 and 13 to 17): Name (optional: left empty, the token takes `defaultName`), Access as two tiles (Read and change chosen), Projects (all the person can see, or only the ones ticked), Expires, then Cancel and Create token. It checks the fields with the contract and sends a token only when they fit; what happens then is the page's, which hands back the server's sentences as `errors`. Whenever errors arrive, from the page or its own check, focus moves to the first field they are about. While a create is on its way it sends nothing more and cannot be cancelled, so a secret that arrives is never lost. */
@Component({
  selector: 'app-token-form',
  imports: [
    ButtonDirective,
    CheckboxDirective,
    RadioDirective,
    InputDirective,
    ProjectTile,
    FieldGroup,
    FormField,
    RadioTiles,
    RadioTile,
    Select,
    ToastClear,
  ],
  template: `
    <form
      class="wl-card"
      novalidate
      [attr.aria-labelledby]="headingId"
      [attr.aria-busy]="busy() || null"
      (submit)="send($event)"
    >
      <h2 class="wl-heading-section" [id]="headingId">{{ heading() }}</h2>
      <app-form-field #nameField label="Name" i18n-label [hint]="nameHint()" [error]="nameError()">
        <input
          #name
          appInput
          name="name"
          autocomplete="off"
          maxlength="100"
          [placeholder]="defaultName()"
          [value]="nameValue()"
          (input)="typeName($any($event.target).value)"
        />
      </app-form-field>
      <app-radio-tiles
        legend="Access"
        i18n-legend
        [value]="scope()"
        (valueChange)="pickScope($event)"
      >
        <app-radio-tile value="issues:read" heading="Read issues" i18n-heading>
          <span i18n>Search and read issues and their history.</span>
        </app-radio-tile>
        <app-radio-tile value="issues:write" heading="Read and change issues" i18n-heading>
          <span i18n
            >Also create, edit and move issues, and delete them where you are an Admin.</span
          >
        </app-radio-tile>
      </app-radio-tiles>
      <app-field-group class="projects" legend="Projects" i18n-legend [error]="projectsError()">
        <label class="choice"
          ><input
            type="radio"
            appRadio
            [name]="groupName"
            [checked]="!limited()"
            (change)="limit(false)"
          /><span i18n>All projects I can see</span></label
        >
        @if (projects().length === 0) {
          <p class="wl-hint none" i18n>You cannot see any projects yet.</p>
        } @else {
          <label class="choice"
            ><input
              type="radio"
              appRadio
              [name]="groupName"
              [checked]="limited()"
              (change)="limit(true)"
            /><span i18n>Only these</span></label
          >
          @if (limited()) {
            <div class="tiles" #tiles>
              @for (project of projects(); track project.id) {
                <label class="tile wl-choice-tile">
                  <input
                    type="checkbox"
                    appCheckbox
                    [checked]="chosen().has(project.id)"
                    (change)="toggle(project.id, $any($event.target).checked)"
                  />
                  <app-project-tile [project]="project" [size]="28" />
                  <span class="names"
                    ><b>{{ project.name }}&ngsp;</b><span class="key">{{ project.key }}</span></span
                  >
                </label>
              }
            </div>
          }
        }
      </app-field-group>
      <app-form-field label="Expires" i18n-label>
        <app-select [options]="expiries" [(value)]="expiresInDays" />
      </app-form-field>
      <div class="actions" appToastClear>
        <button type="button" appButton [disabled]="busy()" (click)="cancelled.emit()">
          {{ cancelLabel() }}
        </button>
        <button type="submit" appButton="ink" [busy]="busy()" [busyLabel]="busyLabel()">
          {{ submitLabel() }}
        </button>
      </div>
    </form>
  `,
  styles: `
    :host {
      /* The radio's 16 px: what the projects and the error line are indented by, under the words. */
      --token-form-indent: calc(16px + var(--space-10));
      display: block;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      padding: var(--space-28);
    }
    .projects {
      --field-group-indent: var(--token-form-indent);
    }
    /* A plain radio (the system's) and its words: the label is the 32 px target. */
    .choice {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      align-self: flex-start;
      min-block-size: var(--control-md);
      cursor: pointer;
    }
    .none {
      margin-inline-start: var(--token-form-indent);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-10);
      margin-block-start: var(--space-8);
      margin-inline-start: var(--token-form-indent);
    }
    /* A project to tick (the shared selection tile, radio.css): the checkbox, the 28 px tile, the name and the key. */
    .tile {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-inline-size: 0;
      padding: var(--space-10) var(--space-12);
    }
    .names {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      line-height: var(--lh-small);
    }
    .names b {
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    .key {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-xs);
      font-stretch: var(--stretch-mono);
      font-weight: var(--fw-medium);
      color: var(--text3);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-12);
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
    }
    @media (width < 640px) {
      form {
        padding: var(--space-20);
      }
      .projects {
        --field-group-indent: 0;
      }
      .tiles {
        grid-template-columns: minmax(0, 1fr);
        margin-inline-start: 0;
      }
      .none {
        margin-inline-start: 0;
      }
      .actions button {
        flex: 1;
      }
    }
  `,
})
export class TokenForm {
  /** The projects the person can see, for "Only these". */
  readonly projects = input.required<readonly TokenProject[]>();
  /** A create is on its way: Create token says so, the form sends nothing more and Cancel waits. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** The server's sentences; each goes as soon as its field is edited. */
  readonly errors = input<TokenErrors>({});
  /** The name a token gets when Name is left empty ("Claude Code on 3 Dec"): shown in the field and its hint, sent in its place. */
  readonly defaultName = input.required<string>();
  /** The words of the consent page (MCP sign-in, decision 7) where they differ from a create's. */
  readonly heading = input($localize`Create a token`);
  readonly cancelLabel = input($localize`Cancel`);
  readonly submitLabel = input($localize`Create token`);
  readonly busyLabel = input($localize`Creating token…`);
  /** The access chosen at first: the consent page preselects what the assistant asked for. */
  readonly initialScope = input<TokenScope>('issues:write');
  readonly submitted = output<CreateToken>();
  readonly cancelled = output<void>();

  protected readonly headingId = `wl-token-form-${++forms}`;
  protected readonly groupName = `${this.headingId}-projects`;
  protected readonly expiries: readonly SelectOption<number>[] = TOKEN_EXPIRY_DAYS.map((days) => ({
    value: days,
    label: $localize`In ${days}:days: days`,
  }));
  protected readonly nameValue = signal('');
  protected readonly nameHint = computed(
    () => $localize`Optional. Left empty, it is called “${this.defaultName()}:name:”.`,
  );
  // Most people want their assistant to work on issues, not only read them (MCP connect, delivery A2).
  protected readonly scope = linkedSignal<TokenScope>(() => this.initialScope());
  protected readonly limited = signal(false);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly expiresInDays = signal<number>(90);
  protected readonly nameError = linkedSignal(() => this.errors().name ?? '');
  protected readonly projectsError = linkedSignal(() => this.errors().projectIds ?? '');
  private readonly nameField = viewChild.required<FormField>('nameField');
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('name');
  private readonly tiles = viewChild<ElementRef<HTMLElement>>('tiles');
  private readonly injector = inject(Injector);

  constructor() {
    // The form opens with the person on Name.
    afterNextRender(() => this.nameInput().nativeElement.focus());
    // The page's errors reach the form with the next render: move to them then, not when the page set them.
    effect(() => {
      // A project that is gone is chosen again from the list: the list opens with the error.
      if (this.errors().projectIds) untracked(() => this.limited.set(true));
      untracked(() => this.focusFirstError());
    });
  }

  protected typeName(value: string): void {
    this.nameValue.set(value);
    this.nameError.set('');
  }

  protected pickScope(value: string): void {
    if (value === 'issues:read' || value === 'issues:write') this.scope.set(value);
  }

  protected limit(limited: boolean): void {
    this.limited.set(limited);
    this.projectsError.set('');
  }

  protected toggle(id: string, checked: boolean): void {
    const chosen = new Set(this.chosen());
    if (checked) chosen.add(id);
    else chosen.delete(id);
    this.chosen.set(chosen);
    this.projectsError.set('');
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    // Only projects still offered: one that left the list since it was ticked is not sent.
    const projectIds = this.projects()
      .map((project) => project.id)
      .filter((id) => this.chosen().has(id));
    const limited = this.limited() && this.projects().length > 0;
    const parsed = createTokenSchema.safeParse({
      name: this.nameValue().trim() || this.defaultName(),
      scope: this.scope(),
      ...(limited ? { projectIds } : {}),
      expiresInDays: this.expiresInDays(),
    });
    if (!parsed.success) {
      const name = parsed.error.issues.find((issue) => issue.path[0] === 'name');
      this.nameError.set(!name ? '' : name.code === 'too_big' ? NAME_TOO_LONG : NAME_UNSTORABLE);
      this.projectsError.set(
        parsed.error.issues.some((issue) => issue.path[0] === 'projectIds') ? PROJECTS_MISSING : '',
      );
      this.focusFirstError();
      return;
    }
    this.nameError.set('');
    this.projectsError.set('');
    this.submitted.emit(parsed.data);
  }

  /** Moves to the first field that says what is wrong, in the order of the form. The projects group is not a field: focus goes to its first project, which the group's error describes from then on, and the sentence is said politely once, as the field would say it. */
  private focusFirstError(): void {
    if (this.nameError()) {
      this.nameField().focus();
      return;
    }
    const error = this.projectsError();
    if (!error) return;
    afterNextRender(
      () => {
        this.tiles()?.nativeElement.querySelector<HTMLElement>('input')?.focus();
        announcePolitely(this.injector, error);
      },
      { injector: this.injector },
    );
  }
}

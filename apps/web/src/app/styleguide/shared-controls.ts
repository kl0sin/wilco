import { Component, inject, signal } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { InputDirective } from '../ui/atoms/input';
import { RadioDirective } from '../ui/atoms/radio';
import { CodeBlock } from '../ui/atoms/code-block';
import { CopyButton } from '../ui/atoms/copy-button';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { SecretField } from '../ui/molecules/secret-field';
import { LinkDirective } from '../ui/atoms/link';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { FieldGroup } from '../ui/molecules/field-group';
import { FormField } from '../ui/molecules/form-field';
import { Segmented } from '../ui/molecules/segmented';
import { Select, type SelectOption } from '../ui/molecules/select';

/** The shared controls of milestone 5 (controls mockup) in every state, for the styleguide's "Shared controls" section. Invented data only. */
@Component({
  selector: 'app-shared-controls',
  imports: [
    ButtonDirective,
    CheckboxDirective,
    RadioDirective,
    LinkDirective,
    FieldGroup,
    Disclosure,
    FormField,
    InputDirective,
    Segmented,
    Select,
    CopyButton,
    CodeBlock,
    SecretField,
    RelativeTimePipe,
  ],
  template: `
    <h3 i18n>Checkbox</h3>
    <ul>
      <li>
        <label><input type="checkbox" appCheckbox /><span i18n>Operations</span></label>
      </li>
      <li>
        <label><input type="checkbox" appCheckbox checked /><span i18n>Fleet</span></label>
      </li>
      <li>
        <label><input type="checkbox" appCheckbox disabled /><span i18n>Desk</span></label>
      </li>
      <li>
        <label
          ><input type="checkbox" appCheckbox disabled checked /><span i18n>Platform</span></label
        >
      </li>
    </ul>

    <h3 i18n>Radio and field group</h3>
    <div class="wide stack">
      <app-field-group legend="Projects" i18n-legend>
        <label
          ><input type="radio" appRadio name="styleguide-projects" checked /><span i18n
            >All projects I can see</span
          ></label
        >
        <label
          ><input type="radio" appRadio name="styleguide-projects" /><span i18n
            >Only these</span
          ></label
        >
      </app-field-group>
      <app-field-group
        legend="Projects, refused"
        i18n-legend
        error="Choose at least one project."
        i18n-error
      >
        <label
          ><input type="radio" appRadio name="styleguide-refused" /><span i18n
            >All projects I can see</span
          ></label
        >
        <label
          ><input type="radio" appRadio name="styleguide-refused" checked /><span i18n
            >Only these</span
          ></label
        >
        <label class="wl-choice-tile choice-tile"
          ><input type="checkbox" appCheckbox /><span i18n>Fleet</span></label
        >
        <label class="wl-choice-tile choice-tile"
          ><input type="checkbox" appCheckbox checked /><span i18n>Operations</span></label
        >
      </app-field-group>
    </div>

    <h3 i18n>Danger tone</h3>
    <ul>
      <li><button type="button" appButton="danger" size="md" i18n>Revoke</button></li>
      <li>
        <button
          type="button"
          appButton="danger"
          size="md"
          [busy]="true"
          busyLabel="Revoking…"
          i18n-busyLabel
          i18n
        >
          Revoking
        </button>
      </li>
      <li><button type="button" appButton="danger" i18n>Revoke token</button></li>
      <li><button type="button" appLink tone="danger" i18n>Remove the label</button></li>
    </ul>

    <h3 i18n>Segmented tabs</h3>
    <div class="stack">
      <app-segmented
        #clients
        label="Assistant"
        i18n-label
        [options]="clientOptions"
        [(value)]="client"
      />
      @for (option of clientOptions; track option.value) {
        <p
          class="quiet"
          role="tabpanel"
          [id]="clients.tabPanelId(option.value)"
          [attr.aria-labelledby]="clients.tabId(option.value)"
          [hidden]="client() !== option.value"
          i18n
        >
          The lines for {{ option.label }} go here.
        </p>
      }
      <!-- The same look for links that show the page they are on (the board's scope) and for toggles that change one list (the issue's Activity filter): the current link and the pressed toggle read as the chosen tab. -->
      <div class="row-of">
        <nav class="wl-segmented" aria-label="Scope" i18n-aria-label>
          <a
            appButton="ghost"
            size="sm"
            href="/styleguide"
            [attr.aria-current]="'page'"
            (click)="$event.preventDefault()"
            i18n
            >Sprint</a
          >
          <a appButton="ghost" size="sm" href="/styleguide" (click)="$event.preventDefault()" i18n
            >All issues</a
          >
        </nav>
        <div class="wl-segmented" role="group" aria-label="Show entries" i18n-aria-label>
          @for (choice of toggles; track choice) {
            <button
              type="button"
              appButton="ghost"
              size="sm"
              [attr.aria-pressed]="toggle() === choice"
              (click)="toggle.set(choice)"
            >
              {{ choice }}
            </button>
          }
        </div>
      </div>
      <app-segmented #shown label="Show" i18n-label [options]="showOptions" [(value)]="show" />
      @for (option of showOptions; track option.value) {
        <p
          class="quiet"
          role="tabpanel"
          [id]="shown.tabPanelId(option.value)"
          [attr.aria-labelledby]="shown.tabId(option.value)"
          [hidden]="show() !== option.value"
          i18n
        >
          {{ option.label }} would show here.
        </p>
      }
    </div>

    <h3 i18n>Select menu</h3>
    <div class="stack">
      <app-form-field label="Expires" i18n-label>
        <app-select [options]="expiries" [(value)]="expiry" />
      </app-form-field>
      <!-- A field whose label is for screen readers only, next to a visible term (the issue's Labels). -->
      <app-form-field label="Labels" i18n-label hideLabel optional>
        <input appInput value="auth, tablet, sso" />
      </app-form-field>
      <app-form-field label="Role" i18n-label>
        <app-select
          [options]="roles"
          [(value)]="role"
          [disabled]="true"
          disabledReason="An organisation keeps at least one Owner."
          i18n-disabledReason
        />
      </app-form-field>
    </div>

    <h3 i18n>Disclosure</h3>
    <div class="stack">
      <app-disclosure heading="Ended tokens" i18n-heading>
        <p class="quiet" i18n>Revoked 20 Nov. Expired 12 Nov.</p>
      </app-disclosure>
      <app-disclosure heading="Keep it out of files" i18n-heading [open]="true">
        <p class="quiet" i18n>
          Put the token in your shell profile, and let the config name the variable instead.
        </p>
      </app-disclosure>
      <!-- A heading with a summary while closed, as the issue's Details at 390 (issue-c frame 09). -->
      <app-disclosure heading="Details" i18n-heading [level]="3">
        <span summary class="quiet" aria-hidden="true" i18n>Reopened · Piotr · Bug · Highest</span>
        <p class="quiet" i18n>The rows of the Details rail.</p>
      </app-disclosure>
    </div>

    <h3 i18n>Copy button, secret field and code block</h3>
    <div class="stack wide">
      <app-copy-button [text]="'FLT-449'" label="Copy the key" i18n-label />
      <app-secret-field
        [value]="secret"
        label="Token"
        i18n-label
        description="Copy your token now. It will not be shown again."
        i18n-description
        copyLabel="Copy token"
        i18n-copyLabel
        failedMessage="Copy did not work. The token is selected: press Ctrl+C or ⌘C."
        i18n-failedMessage
      />
      <app-code-block
        [code]="'codex'"
        label="Short command"
        i18n-label
        caption="Terminal"
        i18n-caption
        prompt
      />
      <app-code-block
        [code]="command"
        label="Claude Code command"
        i18n-label
        caption="Terminal"
        i18n-caption
        prompt
        wrap
      />
      <app-code-block
        [code]="config"
        label="Codex config"
        i18n-label
        [caption]="'~/.codex/config.toml'"
      />
    </div>

    <h3 i18n>Relative time</h3>
    <ul>
      @for (at of times; track at) {
        <li>
          <time [attr.datetime]="at">{{ at | relativeTime }}</time>
        </li>
      }
    </ul>

    <h3 i18n>Confirm dialog</h3>
    <ul>
      <li>
        <button type="button" appButton size="md" (click)="ask(false)" i18n>Ask to revoke</button>
      </li>
      <li>
        <button type="button" appButton size="md" (click)="ask(true)" i18n>
          Ask with a long name
        </button>
      </li>
    </ul>
    <p class="quiet" id="styleguide-answer" i18n>Last answer: {{ answer() }}</p>
  `,
  styles: `
    :host {
      display: block;
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    label {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--space-24);
    }
    .row-of {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      max-inline-size: var(--measure);
    }
    .wide {
      gap: var(--space-16);
      max-inline-size: var(--page-form);
    }
    .choice-tile {
      align-self: flex-start;
      padding: var(--space-10) var(--space-12);
    }
    .quiet {
      margin: 0;
      color: var(--text2);
    }
    #styleguide-answer {
      margin-block-start: var(--space-8);
    }
  `,
})
export class SharedControls {
  private readonly dialog = inject(ConfirmDialog);
  protected readonly answer = signal($localize`none yet`);
  protected readonly client = signal('claude');
  protected readonly clientOptions = [
    { value: 'claude', label: 'Claude Code' },
    { value: 'codex', label: 'Codex' },
  ];
  protected readonly show = signal('everything');
  /** The toggles of the pressed sample, as the issue's Activity filter words them. */
  protected readonly toggles = [$localize`Everything`, $localize`Comments`, $localize`Changes`];
  protected readonly toggle = signal(this.toggles[1]);
  protected readonly showOptions = [
    { value: 'everything', label: $localize`Everything` },
    { value: 'comments', label: $localize`Comments` },
    { value: 'history', label: $localize`History` },
  ];
  protected readonly expiry = signal(90);
  protected readonly expiries: readonly SelectOption<number>[] = [7, 30, 90, 365].map((days) => ({
    value: days,
    label: $localize`In ${days}:days: days`,
  }));
  /** Made-up values in the shape of the real ones: never a real token. */
  protected readonly secret = `wilco_3f9a1c2e${'0'.repeat(56)}`;
  protected readonly command = `claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp --header "Authorization: Bearer ${this.secret}"`;
  protected readonly config =
    '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"\nbearer_token_env_var = "WILCO_TOKEN"';
  /** Against the styleguide's clock (Friday 20 November 2026, 15:00 local): just now, minutes, hours and days back, hours and days ahead. */
  protected readonly times = [
    new Date(2026, 10, 20, 14, 59, 40),
    new Date(2026, 10, 20, 14, 58),
    new Date(2026, 10, 20, 12, 0),
    new Date(2026, 10, 19, 9, 0),
    new Date(2026, 10, 12, 9, 0),
    new Date(2026, 10, 20, 20, 30),
    new Date(2026, 10, 23, 10, 0),
    new Date(2027, 1, 18, 15, 0),
  ].map((date) => date.toISOString());
  protected readonly role = signal('Owner');
  protected readonly roles: readonly SelectOption<string>[] = [
    { value: 'Owner', label: $localize`Owner` },
  ];

  protected async ask(long: boolean): Promise<void> {
    const name = long
      ? 'Request review assistant for the maintenance crew, Außendienstmitarbeiterverwaltung'
      : 'Claude Code on laptop';
    const yes = await this.dialog.confirm({
      heading: $localize`Revoke “${name}:name:”?`,
      body: $localize`Assistants using it stop working at once. This cannot be undone.`,
      action: $localize`Revoke token`,
      tone: 'danger',
    });
    this.answer.set(yes ? $localize`revoke` : $localize`cancel`);
  }
}

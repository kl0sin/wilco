import {
  Component,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Token } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { Disclosure } from '../ui/molecules/disclosure';
import { SecretField } from '../ui/molecules/secret-field';
import { Segmented } from '../ui/molecules/segmented';
import { claudeCodeCommand, claudeCodeProjectFile, codexConfig, tokenExport } from './snippets';

let panels = 0;

/** The panel right after a create (connect mockup, frames 01 and 03 to 05): the heading, focused on open, says to copy the token now; the secret field; the lines for Claude Code and for Codex as two tab panels, both always in the page; whether an assistant has used the token yet, with Check again; and Done. The secret is passed in and shown only here: never in a label, a toast or the announcer. The connection line is a polite status, so a Check again that finds the assistant connected is said. */
@Component({
  selector: 'app-secret-panel',
  imports: [
    ButtonDirective,
    CodeBlock,
    StatusGlyph,
    RelativeTimePipe,
    Disclosure,
    SecretField,
    Segmented,
  ],
  template: `
    <section class="wl-card" [attr.aria-labelledby]="headingId">
      <h2 #heading class="wl-heading-section" [id]="headingId" tabindex="-1" i18n>
        Copy your token now. It will not be shown again.
      </h2>
      <!-- No description: the heading just above says it, and it would be read twice in a row. -->
      <app-secret-field
        [value]="secret()"
        label="Token"
        i18n-label
        copyLabel="Copy token"
        i18n-copyLabel
        failedMessage="Copy did not work. The token is selected: press Ctrl+C or ⌘C."
        i18n-failedMessage
      />
      <div class="clients">
        <p class="wl-label" i18n>Paste it into your assistant</p>
        <app-segmented #tabs label="Assistant" i18n-label [options]="clients" [(value)]="client" />
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('claude')"
          [attr.aria-labelledby]="tabs.tabId('claude')"
          [hidden]="client() !== 'claude'"
        >
          <app-code-block
            [code]="command()"
            label="Claude Code command"
            i18n-label
            caption="Terminal"
            i18n-caption
            prompt
          />
          <p class="note" i18n>
            The token is saved in <code>~/.claude.json</code>. Then run <code>/mcp</code> in Claude
            Code: wilco shows as connected.
          </p>
          <app-disclosure heading="Keep it out of files" i18n-heading>
            <div class="steps">
              <p i18n>
                Pasted into a terminal, a line is kept in your shell history; start it with a space
                if your shell leaves such lines out, or remove it from the history afterwards.
              </p>
              <p i18n>
                To keep the token out of <code>~/.claude.json</code>, put it in your shell profile
                (<code>~/.zshrc</code> or <code>~/.bashrc</code>):
              </p>
              <app-code-block
                [code]="exportLine()"
                label="Shell profile line"
                i18n-label
                [caption]="'~/.zshrc'"
              />
              <p i18n>
                Then add wilco to <code>.mcp.json</code> in your project. It names the variable,
                never the token, so the file is safe to commit:
              </p>
              <app-code-block
                [code]="projectFile()"
                label="Project file"
                i18n-label
                [caption]="'.mcp.json'"
              />
            </div>
          </app-disclosure>
        </div>
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('codex')"
          [attr.aria-labelledby]="tabs.tabId('codex')"
          [hidden]="client() !== 'codex'"
        >
          <p i18n>
            Put the token in your shell profile (<code>~/.zshrc</code> or <code>~/.bashrc</code>):
          </p>
          <app-code-block
            [code]="exportLine()"
            label="Shell profile line"
            i18n-label
            [caption]="'~/.zshrc'"
          />
          <p i18n>Add wilco to <code>~/.codex/config.toml</code>:</p>
          <app-code-block
            [code]="codex()"
            label="Codex config"
            i18n-label
            [caption]="'~/.codex/config.toml'"
          />
          <p i18n>Then open a new terminal, start <code>codex</code> and run <code>/mcp</code>.</p>
        </div>
      </div>
      <div class="foot">
        <div class="status">
          <p role="status">
            @if (token().lastUsedAt; as used) {
              <app-status-glyph [color]="'st-done'" /><span class="connected" i18n
                >Your assistant connected
                <time [attr.datetime]="used">{{ used | relativeTime }}</time>.</span
              >
            } @else {
              <app-status-glyph [color]="'st-todo'" /><span i18n>Not used yet.</span>
            }
          </p>
          <button
            type="button"
            appButton
            size="md"
            [busy]="checking()"
            busyLabel="Checking…"
            i18n-busyLabel
            (click)="checkAgain.emit()"
            i18n
          >
            Check again
          </button>
        </div>
        <button type="button" appButton="ink" (click)="done.emit()" i18n>Done</button>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    section {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      padding: var(--space-28);
    }
    .clients {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-10);
    }
    .clients > p {
      margin: 0;
    }
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      align-self: stretch;
      min-inline-size: 0;
      color: var(--text2);
    }
    .steps p {
      margin: 0;
    }
    .note {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    code {
      padding: 0 var(--space-4);
      border-radius: var(--radius-sm);
      background: var(--canvas);
      box-shadow: var(--ring-hairline);
      font-family: var(--font-mono);
      font-size: var(--fs-mono-sm);
      font-stretch: var(--stretch-mono);
      color: var(--text);
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-16);
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
    }
    .status {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12);
      color: var(--text2);
    }
    .status p {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      margin: 0;
    }
    .connected {
      color: var(--text);
    }
    @media (width < 640px) {
      section {
        padding: var(--space-20);
      }
    }
  `,
})
export class SecretPanel {
  /** Shown only here, and only while the panel is open. */
  readonly secret = input.required<string>();
  readonly mcpUrl = input.required<string>();
  /** The token as the list has it now, so a Check again shows its last use. */
  readonly token = input.required<Token>();
  /** A Check again is on its way. */
  readonly checking = input(false, { transform: booleanAttribute });
  readonly checkAgain = output<void>();
  readonly done = output<void>();

  protected readonly clients = [
    { value: 'claude', label: 'Claude Code' },
    { value: 'codex', label: 'Codex' },
  ];
  protected readonly client = signal('claude');
  protected readonly command = computed(() => claudeCodeCommand(this.mcpUrl(), this.secret()));
  protected readonly exportLine = computed(() => tokenExport(this.secret()));
  protected readonly projectFile = computed(() => claudeCodeProjectFile(this.mcpUrl()));
  protected readonly codex = computed(() => codexConfig(this.mcpUrl()));
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly headingId = `wl-secret-panel-${++panels}-heading`;

  constructor() {
    // A screen reader starts on what to do now, not on the secret.
    afterNextRender(() => this.heading().nativeElement.focus());
  }
}

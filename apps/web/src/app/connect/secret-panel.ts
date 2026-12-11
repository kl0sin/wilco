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
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type { Token } from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { Disclosure } from '../ui/molecules/disclosure';
import { SecretField } from '../ui/molecules/secret-field';
import { Segmented } from '../ui/molecules/segmented';
import { CLIENTS, clientDisplayName, type Client } from './clients';
import {
  authorizationHeader,
  claudeCodeCommand,
  claudeDesktopConfig,
  cliTokenSignIn,
  codexConfig,
  tokenExport,
} from './snippets';

let panels = 0;

/** The panel right after a create (connect mockup, frames 01 and 03 to 05): the heading, focused on open, says to copy the token now; the secret field; one ready step for each assistant (Claude Code, Codex, Claude Desktop, the wilco CLI, Other) as tab panels, all always in the page, each line wrapped so all of it shows; whether an assistant has called with the token yet ("Waiting for the first call…", then "Connected as Claude Code, just now"), with Check again; and Done. The secret is passed in and shown only here: never in a label, a toast or the announcer. The connection is said politely once, when it comes. */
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
            wrap
          />
          <p class="note" i18n>
            Then run <code>/mcp</code> in Claude Code: wilco shows as connected. Never use
            <code>--scope project</code> with the token in the line: it is written into the shared
            <code>.mcp.json</code>.
          </p>
          <app-disclosure heading="Keep it out of shell history and files" i18n-heading>
            <div class="steps">
              <p i18n>
                The line above is kept in your shell history and in <code>~/.claude.json</code>.
                Instead, install wilco's token plugin for Claude Code from a copy of wilco:
                <code
                  >claude plugin install wilco-token --marketplace &lt;wilco folder&gt; --config
                  mcp_url={{ mcpUrl() }}</code
                >. Then run <code>/plugin configure wilco-token&#64;wilco</code> in Claude Code: it
                asks for the token and keeps it in your keychain.
              </p>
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
            wrap
          />
          <p i18n>Add wilco to <code>~/.codex/config.toml</code>:</p>
          <app-code-block
            [code]="codex()"
            label="Codex config"
            i18n-label
            [caption]="'~/.codex/config.toml'"
            wrap
          />
          <p i18n>Then open a new terminal, start <code>codex</code> and run <code>/mcp</code>.</p>
        </div>
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('desktop')"
          [attr.aria-labelledby]="tabs.tabId('desktop')"
          [hidden]="client() !== 'desktop'"
        >
          <p i18n>
            In Claude Desktop, open Settings, Developer, Edit Config, and put wilco in
            <code>claude_desktop_config.json</code>. It runs a small bridge on your computer, so
            Node.js must be installed. Then restart Claude Desktop.
          </p>
          <app-code-block
            [code]="desktop()"
            label="Claude Desktop config"
            i18n-label
            [caption]="'claude_desktop_config.json'"
            wrap
          />
          <p class="note" i18n>
            The token is kept as plain text in <code>claude_desktop_config.json</code>. Claude
            Desktop's own connectors reach a server from the internet, so they work only with a
            public HTTPS address.
          </p>
        </div>
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('cli')"
          [attr.aria-labelledby]="tabs.tabId('cli')"
          [hidden]="client() !== 'cli'"
        >
          <app-code-block
            [code]="cli()"
            label="wilco CLI command"
            i18n-label
            caption="Terminal"
            i18n-caption
            prompt
            wrap
          />
          <p class="note" i18n>
            The line is kept in your shell history. In a script, pipe the token from where your
            secrets are kept instead.
          </p>
        </div>
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('other')"
          [attr.aria-labelledby]="tabs.tabId('other')"
          [hidden]="client() !== 'other'"
        >
          <p i18n>
            Add an MCP server over HTTP at <code>{{ mcpUrl() }}</code> and send the token in this
            header:
          </p>
          <app-code-block
            [code]="header()"
            label="Header"
            i18n-label
            caption="HTTP header"
            i18n-caption
            wrap
          />
        </div>
      </div>
      <div class="foot">
        <div class="status">
          <p>
            @if (token().lastUsedAt; as used) {
              <app-status-glyph [color]="'st-done'" />
              @if (connectedAs(); as name) {
                <span class="connected" i18n
                  >Connected as {{ name }},
                  <time [attr.datetime]="used">{{ used | relativeTime }}</time>.</span
                >
              } @else {
                <span class="connected" i18n
                  >Your assistant connected
                  <time [attr.datetime]="used">{{ used | relativeTime }}</time>.</span
                >
              }
            } @else {
              <app-status-glyph [color]="'st-todo'" /><span i18n>Waiting for the first call…</span>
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
      overflow-wrap: anywhere;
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
    /* The assistant's name is as it sent it, up to 100 characters with no space: it wraps, never pushes the card sideways. */
    .connected {
      min-inline-size: 0;
      color: var(--text);
      overflow-wrap: anywhere;
    }
    @media (width < 640px) {
      section {
        padding: var(--space-20);
      }
      /* The line, Check again and Done one under the other, waiting or connected alike, so Done stays put when the assistant's call arrives. */
      .foot,
      .status {
        flex-direction: column;
        align-items: flex-start;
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

  /** The assistant whose step shows; the page keeps it, as the form names a token after it. */
  readonly client = model<Client>('claude');

  protected readonly clients = CLIENTS;
  protected readonly command = computed(() => claudeCodeCommand(this.mcpUrl(), this.secret()));
  protected readonly exportLine = computed(() => tokenExport(this.secret()));
  protected readonly codex = computed(() => codexConfig(this.mcpUrl()));
  protected readonly desktop = computed(() => claudeDesktopConfig(this.mcpUrl(), this.secret()));
  protected readonly header = computed(() => authorizationHeader(this.secret()));
  protected readonly cli = computed(() =>
    cliTokenSignIn(new URL(this.mcpUrl()).origin, this.secret()),
  );
  /** The assistant's own name for itself, once it sent one, as people know it. */
  protected readonly connectedAs = computed(() => {
    const sent = this.token().lastClient;
    return sent ? clientDisplayName(sent) : null;
  });
  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly headingId = `wl-secret-panel-${++panels}-heading`;

  constructor() {
    // A screen reader starts on what to do now, not on the secret.
    afterNextRender(() => this.heading().nativeElement.focus());
    // The connection is said once, politely: the line itself is no live region, as its time changes with every check and every minute. A name that comes after the first use is shown, not said again.
    let said = false;
    effect(() => {
      if (said || !this.token().lastUsedAt) return;
      said = true;
      const name = this.connectedAs();
      untracked(() =>
        announcePolitely(
          this.injector,
          name ? $localize`Connected as ${name}:name:.` : $localize`Your assistant connected.`,
        ),
      );
    });
  }
}

import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { Icon } from '../ui/atoms/icon';
import type { Install, Use } from './connect-tiles';
import {
  claudeAiConnectorLink,
  claudeCodeSignIn,
  cliFirst,
  cliInstall,
  cliSignIn,
  codexSignIn,
} from './snippets';

/** Where the steps are: before the step's action, waiting for the assistant, or connected. */
export type Story = 'steps' | 'waiting' | 'connected';

/** The steps for the chosen tile (connect-simple prototype, "The words per tile"): a heading over one card, at most three numbered steps with the action inside its step, then the status line. Claude Desktop gets the add-on where Claude's servers cannot reach this wilco, and "Add to Claude" where they can; claude.ai there says plainly why not and offers Claude Desktop instead. The wilco CLI gets its install, its sign-in to this wilco's address and a first command; only the sign-in line's Copy starts the wait. The status line is one `role="status"` region that is there before it has words, so "Waiting…" and "Connected…" are said. From 960 px of room the steps stand side by side. It holds no state: the page says what happened. */
@Component({
  selector: 'app-connect-steps',
  imports: [ButtonDirective, CodeBlock, Icon, RouterLink],
  template: `
    <section aria-labelledby="wl-connect-steps">
      <h2 id="wl-connect-steps">{{ heading() }}</h2>
      <div class="wl-card steps">
        @switch (view()) {
          @case ('addon') {
            <p class="why">
              @if (install() === 'local') {
                <ng-container i18n
                  >This wilco runs on this computer. So Claude Desktop reaches it from your
                  computer, through a small add-on you install once.</ng-container
                >
              } @else {
                <ng-container i18n
                  >This wilco is on your company network, which Claude’s servers on the internet
                  can’t reach. So Claude Desktop reaches it from your computer, through a small
                  add-on you install once.</ng-container
                >
              }
            </p>
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Download the add-on</ng-container
                    >
                  </p>
                  <p i18n>
                    wilco.mcpb, set up for <code>{{ base() }}</code>
                  </p>
                </div>
                <div class="act">
                  <a appButton="ink" [href]="mcpbUrl()" download (click)="acted.emit()"
                    ><app-icon name="download" /><span i18n>Download for Claude Desktop</span></a
                  >
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >Open the file</ng-container
                    >
                  </p>
                  <p i18n>Claude Desktop asks to install it: click Install.</p>
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">3</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 3:</span>&ngsp;<ng-container i18n
                      >The first time, your browser opens wilco</ng-container
                    >
                  </p>
                  <p i18n>Click Allow. That is all.</p>
                </div>
              </li>
            </ol>
          }
          @case ('claude') {
            <p class="why" i18n>
              This wilco is on the internet, so Claude connects to it directly. Add it once and it
              works in Claude Desktop, on claude.ai and in the Claude app on your phone.
            </p>
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Add wilco to Claude</ng-container
                    >
                  </p>
                  <p i18n>Claude opens in a new tab with wilco filled in: click Add.</p>
                </div>
                <div class="act">
                  <a
                    appButton="ink"
                    [href]="claudeAi()"
                    target="_blank"
                    [attr.rel]="'noopener noreferrer'"
                    (click)="acted.emit()"
                    ><span i18n>Add to Claude</span><app-icon name="external" />&ngsp;<span
                      class="tw:sr-only"
                      i18n
                      >(opens in a new tab)</span
                    ></a
                  >
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >Your browser opens wilco</ng-container
                    >
                  </p>
                  <p i18n>Sign in if asked, then click Allow.</p>
                </div>
              </li>
            </ol>
          }
          @case ('away') {
            <p class="why">
              <ng-container i18n
                >Claude in the browser connects from Anthropic’s servers on the
                internet.</ng-container
              >&ngsp;
              @if (install() === 'local') {
                <ng-container i18n
                  >This wilco runs on this computer, so they can’t see it.</ng-container
                >
              } @else {
                <ng-container i18n
                  >This wilco is on your company network, behind the VPN, so they can’t reach
                  it.</ng-container
                >
              }
            </p>
            <p class="why" i18n>Claude Desktop can: it connects from your computer.</p>
            <p>
              <button type="button" appButton (click)="switchTo.emit('desktop')">
                <app-icon name="desktop" /><span i18n>Connect Claude Desktop instead</span>
              </button>
            </p>
          }
          @case ('code') {
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Paste this line in your terminal</ng-container
                    >
                  </p>
                  <app-code-block
                    [code]="claudeLine()"
                    label="Claude Code command"
                    i18n-label
                    copyAs="Copy the line"
                    i18n-copyAs
                    caption="Terminal"
                    i18n-caption
                    prompt
                    wrap
                    (copied)="acted.emit()"
                  />
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >In a new Claude Code session, type <code>/mcp</code></ng-container
                    >
                  </p>
                  <p i18n>
                    Choose wilco, then Authenticate. A session that was already open does not see
                    wilco yet.
                  </p>
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">3</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 3:</span>&ngsp;<ng-container i18n
                      >Your browser opens wilco</ng-container
                    >
                  </p>
                  <p i18n>Click Allow.</p>
                </div>
              </li>
            </ol>
          }
          @case ('codex') {
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Paste this line in your terminal</ng-container
                    >
                  </p>
                  <app-code-block
                    [code]="codexLine()"
                    label="Codex command"
                    i18n-label
                    copyAs="Copy the line"
                    i18n-copyAs
                    caption="Terminal"
                    i18n-caption
                    prompt
                    wrap
                    (copied)="acted.emit()"
                  />
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >Your browser opens wilco</ng-container
                    >
                  </p>
                  <p i18n>Click Allow.</p>
                </div>
              </li>
            </ol>
          }
          @case ('cli') {
            <p class="why" i18n>
              The wilco command lists, reads, creates, moves and comments on issues from your
              terminal, as you.
            </p>
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Install the wilco command</ng-container
                    >
                  </p>
                  <p i18n>It needs Node 24 or newer.</p>
                  <app-code-block
                    [code]="cliInstall"
                    label="Install command"
                    i18n-label
                    copyAs="Copy the line"
                    i18n-copyAs
                    caption="Terminal"
                    i18n-caption
                    prompt
                    wrap
                  />
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >Sign in</ng-container
                    >
                  </p>
                  <p i18n>Your browser opens wilco: click Allow.</p>
                  <app-code-block
                    [code]="cliLine()"
                    label="Sign-in command"
                    i18n-label
                    copyAs="Copy the line"
                    i18n-copyAs
                    caption="Terminal"
                    i18n-caption
                    prompt
                    wrap
                    (copied)="acted.emit()"
                  />
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">3</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 3:</span>&ngsp;<ng-container i18n
                      >Try it</ng-container
                    >
                  </p>
                  <p i18n>It lists the open issues assigned to you.</p>
                  <app-code-block
                    [code]="cliFirst"
                    label="First command"
                    i18n-label
                    copyAs="Copy the line"
                    i18n-copyAs
                    caption="Terminal"
                    i18n-caption
                    prompt
                    wrap
                  />
                </div>
              </li>
            </ol>
          }
          @default {
            <p class="why" i18n>
              Most assistants that can use tools from a server take wilco’s address and sign in with
              your browser.
            </p>
            <ol class="list">
              <li class="step">
                <span class="num" aria-hidden="true">1</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 1:</span>&ngsp;<ng-container i18n
                      >Give your assistant this address</ng-container
                    >
                  </p>
                  <p i18n>
                    Where it adds a server, often in its settings, called “MCP server” or
                    “connector”.
                  </p>
                  <app-code-block
                    [code]="oauthUrl()"
                    label="Address"
                    i18n-label
                    copyAs="Copy address"
                    i18n-copyAs
                    caption="Address"
                    i18n-caption
                    [captionIcon]="'copy'"
                    wrap
                    (copied)="acted.emit()"
                  />
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">2</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 2:</span>&ngsp;<ng-container i18n
                      >Your browser opens wilco</ng-container
                    >
                  </p>
                  <p i18n>Click Allow.</p>
                </div>
              </li>
              <li class="step">
                <span class="num" aria-hidden="true">3</span>
                <div class="body">
                  <p class="title">
                    <span class="tw:sr-only" i18n>Step 3:</span>&ngsp;<ng-container i18n
                      >It asks for a token instead?</ng-container
                    >
                  </p>
                  <p i18n>
                    Create one below; it goes with the address <code>{{ mcpUrl() }}</code>.
                  </p>
                </div>
                <div class="act">
                  <button type="button" appButton size="sm" (click)="useToken.emit()" i18n>
                    Use a token
                  </button>
                </div>
              </li>
            </ol>
          }
        }
        @if (view() !== 'away') {
          <p class="status" role="status" [class.ok]="story() === 'connected'">
            @switch (story()) {
              @case ('connected') {
                <app-icon name="check" [size]="16" /><span
                  ><b i18n>Connected as {{ connectedAs() }}, just now.</b>
                  @if (use() !== 'cli') {
                    &ngsp;<ng-container i18n
                      >Try asking it: “What needs me today in wilco?”</ng-container
                    >
                  }
                </span>
              }
              @case ('waiting') {
                <span class="dot" aria-hidden="true"></span
                ><span i18n
                  >Waiting for {{ waitingFor() }}. This page notices by itself when it
                  connects.</span
                >
              }
            }
          </p>
        }
        @if (view() === 'claude') {
          <p class="note">
            <ng-container i18n
              >On a Team or Enterprise plan only an Owner of your Claude organisation can add wilco:
              send them this page.</ng-container
            >
            @if (use() === 'desktop') {
              &ngsp;<ng-container i18n
                >Or
                <a class="wl-link" [href]="mcpbUrl()" download (click)="acted.emit()"
                  >download the add-on for Claude Desktop</a
                >
                instead.</ng-container
              >
            }
          </p>
        }
        @if (use() === 'code') {
          <p class="note" i18n>
            Added wilco with a token before? Run <code>claude mcp remove wilco</code> first.
          </p>
          <p class="note" i18n>
            Want wilco's skill too? Instead of the line, install wilco's plugin from a copy of
            wilco:
            <code
              >claude plugin install wilco --marketplace &lt;wilco folder&gt; --config mcp_url={{
                oauthUrl()
              }}</code
            >. It signs in the same way.
          </p>
        }
        @if (use() === 'codex') {
          <p class="note" i18n>No browser opened? Run <code>codex mcp login wilco</code>.</p>
        }
        @if (use() === 'cli') {
          <p class="note" i18n>
            For a script or a server, create a token below and pipe it to
            <code>{{ cliLine() }} --with-token</code>.
          </p>
          <p class="note" i18n>
            All its commands:
            <a class="wl-link" routerLink="/help/assistants/terminal-everyday-commands"
              >Everyday commands in the terminal</a
            >.
          </p>
        }
      </div>
    </section>
  `,
  styles: `
    /* The prototype's hairline rule between steps, the title's first line on the number's centre, and the waiting dot. */
    :host {
      --connect-rule: inset 0 1px 0 var(--hairline);
      --connect-title-drop: 5px;
      --connect-dot: 8px;
      --connect-dot-margin: 6px 4px 0;
      --connect-dot-beat: 1.4s;
      container: steps / inline-size;
      display: block;
    }
    h2 {
      margin: 0 0 var(--space-12);
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    p {
      margin: 0;
    }
    .steps {
      padding: var(--space-28);
    }
    .why {
      max-inline-size: var(--measure-reading);
      color: var(--text2);
    }
    .why + .why,
    .why + p {
      margin-block-start: var(--space-12);
    }
    .list {
      display: grid;
      margin: var(--space-8) 0 0;
      padding: 0;
      list-style: none;
    }
    .list:first-child {
      margin-block-start: 0;
    }
    .list:first-child > .step:first-child {
      padding-block-start: 0;
    }
    .step {
      display: grid;
      grid-template-columns: var(--control-md) minmax(0, 1fr);
      gap: var(--space-14);
      padding-block: var(--space-16);
    }
    .step + .step {
      box-shadow: var(--connect-rule);
    }
    .num {
      display: grid;
      place-items: center;
      inline-size: var(--control-md);
      block-size: var(--control-md);
      border-radius: var(--radius-round);
      box-shadow: var(--ring-hairline);
      font-weight: var(--fw-strong);
      color: var(--text2);
      font-variant-numeric: tabular-nums;
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      min-inline-size: 0;
      padding-block-start: var(--connect-title-drop);
      color: var(--text2);
    }
    .title {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    /* The step's action under its words, from the number's edge. */
    .act {
      grid-column: 1 / -1;
      margin-block-start: var(--space-6);
    }
    @container steps (width >= 960px) {
      .list {
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        column-gap: var(--space-28);
      }
      .step + .step {
        box-shadow: none;
      }
      .list > .step {
        padding-block-start: var(--space-8);
      }
      .list:first-child > .step {
        padding-block-start: 0;
      }
      /* A step with a line to paste takes two shares, so the line breaks at most once. */
      .step:has(app-code-block) {
        grid-column: span 2;
      }
    }
    .note {
      margin-block-start: var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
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
    /* The line under the steps: empty, waiting (a soft orange dot: something is about to happen here), then connected. */
    .status {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      color: var(--text2);
    }
    .status:not(:empty) {
      margin-block: var(--space-8) var(--space-4);
      padding-block-start: var(--space-16);
      box-shadow: var(--connect-rule);
    }
    .status b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .status app-icon {
      flex: none;
      margin-block-start: var(--space-2);
      color: var(--chip-ok);
    }
    .dot {
      flex: none;
      inline-size: var(--connect-dot);
      block-size: var(--connect-dot);
      margin: var(--connect-dot-margin);
      border-radius: var(--radius-round);
      background: var(--accent);
      animation: wl-wait var(--connect-dot-beat) var(--curve-out) infinite alternate;
    }
    @keyframes wl-wait {
      to {
        opacity: 0.35;
        transform: scale(0.8);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot {
        animation: none;
      }
    }
    @media (width < 640px) {
      .steps {
        padding: var(--space-20);
      }
    }
  `,
})
export class ConnectSteps {
  readonly use = input.required<Use>();
  readonly install = input.required<Install>();
  readonly oauthUrl = input.required<string>();
  readonly mcpUrl = input.required<string>();
  readonly mcpbUrl = input.required<string>();
  readonly story = input<Story>('steps');
  /** The name the assistant connected under, once it did. */
  readonly connectedAs = input<string | null>(null);
  /** The step's action was taken: Download, Add to Claude, or a Copy. */
  readonly acted = output<void>();
  /** "Connect Claude Desktop instead". */
  readonly switchTo = output<Use>();
  /** Other's "Use a token". */
  readonly useToken = output<void>();

  protected readonly view = computed(() => {
    const use = this.use();
    const away = this.install() !== 'public';
    if (use === 'desktop') return away ? 'addon' : 'claude';
    if (use === 'claudeai') return away ? 'away' : 'claude';
    return use;
  });
  protected readonly heading = computed(() => {
    switch (this.use()) {
      case 'desktop':
        return $localize`Connect Claude Desktop`;
      case 'claudeai':
        return this.view() === 'away'
          ? $localize`claude.ai can’t reach this wilco`
          : $localize`Connect claude.ai`;
      case 'code':
        return $localize`Connect Claude Code`;
      case 'codex':
        return $localize`Connect Codex`;
      case 'cli':
        return $localize`Use wilco from the terminal`;
      default:
        return $localize`Connect another assistant`;
    }
  });
  /** Who the line waits for: on the internet Desktop and claude.ai are one connector from Claude's servers, so "Claude". */
  protected readonly waitingFor = computed(() => {
    if (this.view() === 'claude') return 'Claude';
    if (this.use() === 'desktop') return 'Claude Desktop';
    if (this.use() === 'code') return 'Claude Code';
    if (this.use() === 'codex') return 'Codex';
    if (this.use() === 'cli') return 'wilco CLI';
    return $localize`your assistant`;
  });
  protected readonly base = computed(() => new URL(this.oauthUrl()).origin);
  protected readonly claudeLine = computed(() => claudeCodeSignIn(this.oauthUrl()));
  protected readonly codexLine = computed(() => codexSignIn(this.oauthUrl()));
  protected readonly cliInstall = cliInstall;
  protected readonly cliFirst = cliFirst;
  protected readonly cliLine = computed(() => cliSignIn(this.base()));
  protected readonly claudeAi = computed(() => claudeAiConnectorLink(this.oauthUrl()));
}

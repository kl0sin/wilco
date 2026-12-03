import { Component, computed, input, signal } from '@angular/core';
import { isLoopbackHost } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { Segmented } from '../ui/molecules/segmented';
import { claudeAiConnectorLink, claudeCodeSignIn, codexSignIn } from './snippets';

/** "Connect in one line" (MCP sign-in design, decision 14): the line for Claude Code or Codex, after which the browser opens wilco's consent page; the claude.ai button only for an https address that is not loopback, since claude.ai connects from Anthropic's servers. Shown above the token way when the server says sign-in is on. */
@Component({
  selector: 'app-sign-in-line',
  imports: [ButtonDirective, CodeBlock, Segmented],
  template: `
    <section class="wl-card" aria-labelledby="wl-sign-in-line">
      <h2 class="wl-heading-section" id="wl-sign-in-line" i18n>Connect in one line</h2>
      <div class="clients">
        <app-segmented #tabs label="Assistant" i18n-label [options]="clients" [(value)]="client" />
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('claude')"
          [attr.aria-labelledby]="tabs.tabId('claude')"
          [hidden]="client() !== 'claude'"
        >
          <app-code-block
            [code]="claude()"
            label="Claude Code command"
            i18n-label
            caption="Terminal"
            i18n-caption
            prompt
            wrap
          />
          <p i18n>
            Then run <code>/mcp</code> in Claude Code and choose wilco. Your browser opens wilco:
            click Allow.
          </p>
          <p class="note" i18n>
            Added wilco with a token before? Run <code>claude mcp remove wilco</code> first.
          </p>
        </div>
        <div
          class="steps"
          role="tabpanel"
          [id]="tabs.tabPanelId('codex')"
          [attr.aria-labelledby]="tabs.tabId('codex')"
          [hidden]="client() !== 'codex'"
        >
          <app-code-block
            [code]="codex()"
            label="Codex command"
            i18n-label
            caption="Terminal"
            i18n-caption
            prompt
            wrap
          />
          <p i18n>Your browser opens wilco: click Allow.</p>
          <p class="note" i18n>If no browser opens, run <code>codex mcp login wilco</code>.</p>
        </div>
      </div>
      @if (claudeAi(); as link) {
        <div class="claude-ai">
          <a appButton [href]="link" target="_blank" [attr.rel]="'noopener noreferrer'" i18n>
            Add to Claude
          </a>
          <p class="note" i18n>
            Claude connects from Anthropic's servers, so this address must be reachable from the
            internet. Behind a VPN, use Claude Code or Codex.
          </p>
        </div>
      }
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
    .steps,
    .claude-ai {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      align-self: stretch;
      min-inline-size: 0;
      color: var(--text2);
    }
    .claude-ai {
      align-items: flex-start;
      padding-block-start: var(--space-20);
      box-shadow: var(--divider);
    }
    p {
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
    @media (width < 640px) {
      section {
        padding: var(--space-20);
      }
    }
  `,
})
export class SignInLine {
  readonly oauthUrl = input.required<string>();
  protected readonly clients = [
    { value: 'claude', label: 'Claude Code' },
    { value: 'codex', label: 'Codex' },
  ] as const;
  protected readonly client = signal<string>('claude');
  protected readonly claude = computed(() => claudeCodeSignIn(this.oauthUrl()));
  protected readonly codex = computed(() => codexSignIn(this.oauthUrl()));
  protected readonly claudeAi = computed(() => {
    const url = new URL(this.oauthUrl());
    return url.protocol === 'https:' && !isLoopbackHost(url.hostname)
      ? claudeAiConnectorLink(this.oauthUrl())
      : null;
  });
}

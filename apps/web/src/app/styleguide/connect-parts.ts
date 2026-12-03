import { Component } from '@angular/core';
import { ConnectSteps } from '../connect/connect-steps';
import { ConnectTiles } from '../connect/connect-tiles';
import { ConnectionList } from '../connect/connection-list';
import { NOW_ISO, token } from '../connect/testing';
import { NOW } from '../ui/format/now';

const LOCAL = 'http://localhost:3230';
const VPN = 'https://wilco.corp.example';
const PUBLIC = 'https://wilco.example.com';

/** "Connect your assistant"'s parts (connect-simple prototype, approved 2026-12-03): "What do you use?" on a first visit and with Claude Desktop connected; the steps for each tile where they differ by install (this computer, a company network, the internet), waiting and connected; and "Your connections" with a sign-in that just arrived, a token, and the ended ones. On Fri 20 Nov 2026, the fixtures' clock. Invented data only. */
@Component({
  selector: 'app-connect-parts',
  imports: [ConnectTiles, ConnectSteps, ConnectionList],
  providers: [{ provide: NOW, useValue: () => new Date(NOW_ISO) }],
  template: `
    <h3 i18n>What do you use?, a first visit on this computer</h3>
    <app-connect-tiles class="first" [install]="'local'" />
    <h3 i18n>Claude Desktop chosen and connected, on a company network</h3>
    <app-connect-tiles
      class="connected"
      [install]="'vpn'"
      [use]="'desktop'"
      [connectedAs]="'Claude Desktop'"
    />
    <h3 i18n>Claude Desktop on this computer: the add-on</h3>
    <app-connect-steps
      class="addon"
      [use]="'desktop'"
      [install]="'local'"
      [oauthUrl]="local + '/mcp/oauth'"
      [mcpUrl]="local + '/mcp'"
      [mcpbUrl]="local + '/connect/wilco.mcpb'"
    />
    <h3 i18n>Claude Desktop on a company network, waiting</h3>
    <app-connect-steps
      class="waiting"
      [use]="'desktop'"
      [install]="'vpn'"
      [story]="'waiting'"
      [oauthUrl]="vpn + '/mcp/oauth'"
      [mcpUrl]="vpn + '/mcp'"
      [mcpbUrl]="vpn + '/connect/wilco.mcpb'"
    />
    <h3 i18n>Claude Desktop on the internet: Add to Claude</h3>
    <app-connect-steps
      class="public"
      [use]="'desktop'"
      [install]="'public'"
      [oauthUrl]="public + '/mcp/oauth'"
      [mcpUrl]="public + '/mcp'"
      [mcpbUrl]="public + '/connect/wilco.mcpb'"
    />
    <h3 i18n>claude.ai on a company network</h3>
    <app-connect-steps
      class="away"
      [use]="'claudeai'"
      [install]="'vpn'"
      [oauthUrl]="vpn + '/mcp/oauth'"
      [mcpUrl]="vpn + '/mcp'"
      [mcpbUrl]="vpn + '/connect/wilco.mcpb'"
    />
    <h3 i18n>Claude Code, connected</h3>
    <app-connect-steps
      class="code"
      [use]="'code'"
      [install]="'vpn'"
      [story]="'connected'"
      [connectedAs]="'Claude Code'"
      [oauthUrl]="vpn + '/mcp/oauth'"
      [mcpUrl]="vpn + '/mcp'"
      [mcpbUrl]="vpn + '/connect/wilco.mcpb'"
    />
    <h3 i18n>Codex</h3>
    <app-connect-steps
      class="codex"
      [use]="'codex'"
      [install]="'local'"
      [oauthUrl]="local + '/mcp/oauth'"
      [mcpUrl]="local + '/mcp'"
      [mcpbUrl]="local + '/connect/wilco.mcpb'"
    />
    <h3 i18n>Another assistant</h3>
    <app-connect-steps
      class="other"
      [use]="'other'"
      [install]="'public'"
      [oauthUrl]="public + '/mcp/oauth'"
      [mcpUrl]="public + '/mcp'"
      [mcpbUrl]="public + '/connect/wilco.mcpb'"
    />
    <div class="rail">
      <h3 i18n>Your connections, one just arrived</h3>
      <app-connection-list class="active" [tokens]="active" [fresh]="active[0]!.id" />
      <h3 i18n>Ended connections</h3>
      <app-connection-list class="ended" [tokens]="ended" ended />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    h3 {
      margin: var(--space-12) 0 0;
    }
    /* The rail's width, as the page draws it. */
    .rail {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      max-inline-size: var(--side-panel);
    }
  `,
})
export class ConnectParts {
  protected readonly local = LOCAL;
  protected readonly vpn = VPN;
  protected readonly public = PUBLIC;
  protected readonly active = [
    token('a1', {
      name: 'Claude Desktop',
      kind: 'sign-in',
      clientName: 'Claude Desktop',
      createdAt: '2026-11-20T14:34:00.000Z',
    }),
    token('a2', {
      name: 'Claude Code',
      kind: 'sign-in',
      clientName: 'Claude Code (wilco)',
      lastUsedAt: '2026-11-20T12:35:00.000Z',
    }),
    token('a3', {
      name: 'Codex on 18 Nov',
      prefix: 'wilco_7f3k9a2b',
      lastUsedAt: '2026-11-19T16:10:00.000Z',
    }),
  ];
  protected readonly ended = [
    token('e1', { name: 'Codex on 2 Nov', revokedAt: '2026-11-12T09:00:00.000Z' }),
    token('e2', { name: 'Script on 1 Oct', expiresAt: '2026-11-01T10:00:00.000Z' }),
  ];
}

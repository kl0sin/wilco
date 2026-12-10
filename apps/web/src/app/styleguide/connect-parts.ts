import { Component } from '@angular/core';
import { ConnectSteps } from '../connect/connect-steps';
import { ConnectTiles } from '../connect/connect-tiles';
import { ConnectedCard } from '../connect/connected-card';
import { ConnectionList } from '../connect/connection-list';
import { NOW_ISO, token } from '../connect/testing';
import { NOW } from '../ui/format/now';

const LOCAL = 'http://localhost:3230';
const VPN = 'https://wilco.corp.example';
const PUBLIC = 'https://wilco.example.com';
/** A long address with no break in it: its lines and the token note's code wrap at 390 px instead of pushing the page sideways. */
const LONG = 'https://wilco.dispatch-and-depot-floor.internal.example.com';

/** "Connect your assistant"'s parts (connect-simple prototype, approved 2026-12-03): "What do you use?" on a first visit and with Claude Desktop connected; the steps for each tile where they differ by install (this computer, a company network, the internet), waiting and connected, the wilco CLI's among them; and "Your connections" with a sign-in that just arrived, the wilco CLI, a token, and the ended ones. Then the Connected card (connect-done prototype, take A): Claude Desktop, an assistant wilco does not know, nothing just arrived, and Not connected. On Fri 20 Nov 2026, the fixtures' clock. Invented data only. */
@Component({
  selector: 'app-connect-parts',
  imports: [ConnectTiles, ConnectSteps, ConnectionList, ConnectedCard],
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
    <h3 i18n>The wilco CLI on a long address, connected</h3>
    <app-connect-steps
      class="cli"
      [use]="'cli'"
      [install]="'vpn'"
      [story]="'connected'"
      [connectedAs]="'wilco CLI'"
      [oauthUrl]="long + '/mcp/oauth'"
      [mcpUrl]="long + '/mcp'"
      [mcpbUrl]="long + '/connect/wilco.mcpb'"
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
    <h3 i18n>Connected, Claude Desktop</h3>
    <app-connected-card class="done known" [level]="2" [person]="anna" [token]="desktop" />
    <h3 i18n>Connected, an assistant wilco does not know, limited to two projects</h3>
    <app-connected-card class="done unknown" [level]="2" [person]="anna" [token]="unknown" />
    <h3 i18n>Connected, opened later: nothing just arrived</h3>
    <app-connected-card class="done later" [level]="2" [person]="anna" />
    <h3 i18n>Not connected</h3>
    <app-connected-card class="done denied" [level]="2" denied />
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
    /* The sign-in card's width, as the Connected page draws it. */
    .done {
      max-inline-size: var(--auth-width);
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
  protected readonly long = LONG;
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
    token('a4', {
      name: 'wilco CLI',
      kind: 'sign-in',
      clientName: 'wilco CLI',
      lastUsedAt: '2026-11-20T09:12:00.000Z',
    }),
    token('a3', {
      name: 'Codex on 18 Nov',
      prefix: 'wilco_7f3k9a2b',
      lastUsedAt: '2026-11-19T16:10:00.000Z',
    }),
  ];
  protected readonly anna = {
    id: '019aa0c0-0000-7000-8000-000000000201',
    name: 'Anna K.',
    image: null,
  };
  protected readonly desktop = token('d1', {
    name: 'Claude Desktop',
    kind: 'sign-in',
    clientName: 'Claude Desktop',
    scope: 'issues:write',
    createdAt: '2026-11-20T14:34:00.000Z',
    expiresAt: '2027-03-04T14:34:00.000Z',
  });
  protected readonly unknown = token('d2', {
    name: 'Zed',
    kind: 'sign-in',
    clientName: 'Zed (wilco)',
    projects: [
      { id: '019aa0c0-0000-7000-8000-000000000110', key: 'DSP', name: 'Dispatch' },
      { id: '019aa0c0-0000-7000-8000-000000000111', key: 'DPF', name: 'Depot floor' },
    ],
    createdAt: '2026-11-20T14:34:00.000Z',
    expiresAt: '2026-12-20T14:34:00.000Z',
  });
  protected readonly ended = [
    token('e1', { name: 'Codex on 2 Nov', revokedAt: '2026-11-12T09:00:00.000Z' }),
    token('e2', { name: 'Script on 1 Oct', expiresAt: '2026-11-01T10:00:00.000Z' }),
  ];
}

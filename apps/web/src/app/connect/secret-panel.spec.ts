import { Clipboard } from '@angular/cdk/clipboard';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Token } from '@wilco/contracts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { NOW } from '../ui/format/now';
import type { Client } from './clients';
import { SecretPanel } from './secret-panel';
import { MCP_URL, NOW_ISO, SECRET, token } from './testing';

@Component({
  imports: [SecretPanel],
  template: `
    <app-secret-panel
      [secret]="secret"
      [mcpUrl]="url"
      [token]="token()"
      [checking]="checking()"
      [(client)]="client"
      (checkAgain)="checks = checks + 1"
      (done)="dones = dones + 1"
    />
  `,
})
class Host {
  protected readonly secret = SECRET;
  protected readonly url = MCP_URL;
  readonly token = signal<Token>(token('d9'));
  readonly checking = signal(false);
  readonly client = signal<Client>('claude');
  checks = 0;
  dones = 0;
}

async function render() {
  TestBed.configureTestingModule({
    providers: [
      { provide: NOW, useValue: () => new Date(NOW_ISO) },
      { provide: Clipboard, useValue: { copy: () => true } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
    );
  const tabs = () => [...el.querySelectorAll<HTMLElement>('[role="tab"]')];
  const panels = () => [...el.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  return { fixture, el, settle, button, tabs, panels };
}

describe('SecretPanel', () => {
  it('focuses its heading, never the secret', async () => {
    const { el } = await render();
    const heading = el.querySelector('h2');
    expect(heading?.textContent?.trim()).toBe('Copy your token now. It will not be shown again.');
    expect(document.activeElement).toBe(heading);
  });

  it('shows the Claude Code command with the secret, wrapped, and switches to Codex with the arrow keys', async () => {
    const { fixture, el, settle, tabs, panels } = await render();
    expect(el.querySelector('textarea')?.value).toBe(SECRET);
    const [claude, codex] = panels();
    expect(claude?.hidden).toBe(false);
    const pre = claude?.querySelector('pre');
    expect(pre?.textContent).toContain(
      `claude mcp add --transport http --scope user wilco ${MCP_URL} --header "Authorization: Bearer ${SECRET}"`,
    );
    expect(pre && getComputedStyle(pre).whiteSpace).toBe('pre-wrap');
    expect(claude?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Never use --scope project with the token in the line: it is written into the shared .mcp.json.',
    );
    tabs()[0]?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }),
    );
    await settle();
    expect([claude?.hidden, codex?.hidden]).toEqual([true, false]);
    expect(fixture.componentInstance.client()).toBe('codex');
    expect(codex?.textContent).toContain(`export WILCO_TOKEN="${SECRET}"`);
    expect(codex?.textContent).toContain('bearer_token_env_var = "WILCO_TOKEN"');
    expect(codex?.textContent).toContain('Then open a new terminal, start codex and run /mcp.');
  });

  it('bridges Claude Desktop with the token filled in, and gives any other client the address and header', async () => {
    const { fixture, settle, panels } = await render();
    fixture.componentInstance.client.set('desktop');
    await settle();
    const [, , desktop, , other] = panels();
    expect(desktop?.hidden).toBe(false);
    const config = JSON.parse(desktop?.querySelector('pre')?.textContent ?? '{}') as {
      mcpServers: { wilco: { args: string[]; env: Record<string, string> } };
    };
    expect(config.mcpServers.wilco.args).toContain('mcp-remote');
    expect(config.mcpServers.wilco.env).toEqual({ WILCO_AUTH: `Bearer ${SECRET}` });
    expect(desktop?.textContent?.replace(/\s+/g, ' ')).toContain(
      'work only with a public HTTPS address',
    );
    expect(desktop?.textContent?.replace(/\s+/g, ' ')).toContain(
      'The token is kept as plain text in claude_desktop_config.json',
    );
    fixture.componentInstance.client.set('other');
    await settle();
    expect(other?.hidden).toBe(false);
    expect(other?.textContent).toContain(MCP_URL);
    expect(other?.querySelector('pre')?.textContent).toBe(`Authorization: Bearer ${SECRET}`);
  });

  it('keeps every client panel in the page, the others hidden, each named by its tab', async () => {
    const { tabs, panels } = await render();
    expect(
      tabs().map((tab) =>
        document.getElementById(tab.getAttribute('aria-controls') ?? '')?.getAttribute('role'),
      ),
    ).toEqual(['tabpanel', 'tabpanel', 'tabpanel', 'tabpanel', 'tabpanel']);
    expect(
      panels().map((panel) =>
        document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ),
    ).toEqual(['Claude Code', 'Codex', 'Claude Desktop', 'wilco CLI', 'Other']);
  });

  it('signs the wilco CLI in to this wilco with the token on its standard input', async () => {
    const { fixture, settle, panels } = await render();
    fixture.componentInstance.client.set('cli');
    await settle();
    const cli = panels()[3];
    expect(cli?.hidden).toBe(false);
    expect(cli?.querySelector('pre')?.textContent).toContain(
      `echo "${SECRET}" | wilco login --url ${new URL(MCP_URL).origin} --with-token`,
    );
  });

  it('offers the plugin to keep the token out of shell history and files', async () => {
    const { settle, button, panels } = await render();
    button('Keep it out of shell history and files')?.click();
    await settle();
    const text = panels()[0]?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain(
      `claude plugin install wilco-token --marketplace <wilco folder> --config mcp_url=${MCP_URL}`,
    );
    expect(text).toContain('Then run /plugin configure wilco-token@wilco in Claude Code');
  });

  it('never puts the secret in an aria-label, a live region or the announcer', async () => {
    const { el, button, settle } = await render();
    button('Copy')?.click();
    await settle();
    const labels = [...el.querySelectorAll('[aria-label]')].map((node) =>
      node.getAttribute('aria-label'),
    );
    const live = [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')].map(
      (node) => node.textContent,
    );
    expect(labels.join(' ')).not.toContain('wilco_');
    expect(live.join(' ')).not.toContain('wilco_');
  });

  it('waits for the first call, then names the assistant, and keeps Check again', async () => {
    const { fixture, el, settle, button } = await render();
    expect(el.textContent).toContain('Waiting for the first call…');
    fixture.componentInstance.token.set(
      token('d9', { lastUsedAt: '2026-11-20T14:35:00.000Z', lastClient: 'claude-code' }),
    );
    await settle();
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Connected as Claude Code, just now.');
    expect(el.querySelector('.foot time')?.getAttribute('datetime')).toBe(
      '2026-11-20T14:35:00.000Z',
    );
    expect(button('Check again')).toBeDefined();
  });

  it('says a client that gives no name connected, and a name it does not know as sent', async () => {
    const { fixture, el, settle } = await render();
    fixture.componentInstance.token.set(token('d9', { lastUsedAt: '2026-11-20T14:33:00.000Z' }));
    await settle();
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
      'Your assistant connected 2 minutes ago.',
    );
    fixture.componentInstance.token.set(
      token('d9', { lastUsedAt: '2026-11-20T14:33:00.000Z', lastClient: 'zed-agent' }),
    );
    await settle();
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
      'Connected as zed-agent, 2 minutes ago.',
    );
  });

  it('says the connection politely once, not again when the name or the time changes', async () => {
    const { fixture, settle } = await render();
    const region = () => document.getElementById('wl-announcer')?.textContent ?? '';
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    fixture.componentInstance.token.set(
      token('d9', { lastUsedAt: '2026-11-20T14:35:00.000Z', lastClient: 'codex' }),
    );
    await settle();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(region()).toBe('Connected as Codex.');
    document.getElementById('wl-announcer')?.replaceChildren();
    fixture.componentInstance.token.set(
      token('d9', { lastUsedAt: '2026-11-20T14:36:00.000Z', lastClient: 'codex-mcp-client' }),
    );
    await settle();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    vi.useRealTimers();
    expect(region()).toBe('');
    // The line itself is not a live region.
    expect(
      fixture.nativeElement.querySelector('.foot [role="status"], .foot [aria-live]'),
    ).toBeNull();
  });

  it('asks to check again, busy while it checks, and says it is done', async () => {
    const { fixture, settle, button } = await render();
    button('Check again')?.click();
    button('Done')?.click();
    await settle();
    expect([fixture.componentInstance.checks, fixture.componentInstance.dones]).toEqual([1, 1]);
    fixture.componentInstance.checking.set(true);
    await settle();
    expect(button('Check again')?.getAttribute('aria-busy')).toBe('true');
  });
});

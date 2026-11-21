import { Clipboard } from '@angular/cdk/clipboard';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Token } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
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

  it('shows the Claude Code command with the secret, and switches to Codex with the arrow keys', async () => {
    const { el, settle, tabs, panels } = await render();
    expect(el.querySelector('textarea')?.value).toBe(SECRET);
    const [claude, codex] = panels();
    expect(claude?.hidden).toBe(false);
    expect(claude?.querySelector('pre')?.textContent).toContain(
      `claude mcp add --transport http --scope user wilco ${MCP_URL} --header "Authorization: Bearer ${SECRET}"`,
    );
    tabs()[0]?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', keyCode: 39, bubbles: true }),
    );
    await settle();
    expect([claude?.hidden, codex?.hidden]).toEqual([true, false]);
    expect(codex?.textContent).toContain(`export WILCO_TOKEN="${SECRET}"`);
    expect(codex?.textContent).toContain('bearer_token_env_var = "WILCO_TOKEN"');
    expect(codex?.textContent).toContain('Then open a new terminal, start codex and run /mcp.');
  });

  it('keeps both client panels in the page, the other one hidden, each named by its tab', async () => {
    const { tabs, panels } = await render();
    expect(
      tabs().map((tab) =>
        document.getElementById(tab.getAttribute('aria-controls') ?? '')?.getAttribute('role'),
      ),
    ).toEqual(['tabpanel', 'tabpanel']);
    expect(
      panels().map((panel) =>
        document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ),
    ).toEqual(['Claude Code', 'Codex']);
  });

  it('keeps the token out of files on request: the shell line, the project file and the history warning', async () => {
    const { settle, button, panels } = await render();
    button('Keep it out of files')?.click();
    await settle();
    const text = panels()[0]?.textContent ?? '';
    expect(text).toContain('start it with a space if your shell leaves such lines out');
    expect(text).toContain('Bearer ${WILCO_TOKEN}');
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

  it('says the assistant connected once the token was used, and keeps Check again', async () => {
    const { fixture, el, settle, button } = await render();
    expect(el.textContent).toContain('Not used yet.');
    fixture.componentInstance.token.set(token('d9', { lastUsedAt: '2026-11-20T14:33:00.000Z' }));
    await settle();
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain(
      'Your assistant connected 2 minutes ago.',
    );
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-20T14:33:00.000Z');
    expect(button('Check again')).toBeDefined();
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

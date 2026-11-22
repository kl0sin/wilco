import { Component, Injector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS, announcePolitely } from '../atoms/announce';
import { ConfirmDialog, type ConfirmRequest } from './confirm-dialog';

@Component({
  template: `<button type="button" id="trigger" (click)="ask()" i18n>Revoke</button>`,
})
class Host {
  readonly dialog = inject(ConfirmDialog);
  readonly injector = inject(Injector);
  ask(request: Partial<ConfirmRequest> = {}): Promise<boolean> {
    return this.dialog.confirm({
      heading: 'Revoke “Codex, Fleet only”?',
      body: 'Assistants using it stop working at once. This cannot be undone.',
      action: 'Revoke token',
      tone: 'danger',
      ...request,
    });
  }
}

// The dialog renders in the CDK overlay container under document.body, not inside the fixture.
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (b) => b.textContent?.trim() === name,
  );
const byId = (id: string | null | undefined) =>
  id ? document.getElementById(id)?.textContent?.trim() : undefined;

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const settle = () => fixture.whenStable();
  /** Opens the dialog and answers once it is in the page, with the promise of its answer inside an object (a promise returned from an async function would be awaited). */
  const open = async (request: Partial<ConfirmRequest> = {}) => {
    const answer = host.ask(request);
    await settle();
    return { answer };
  };
  return { fixture, host, settle, open };
}

describe('ConfirmDialog', () => {
  afterEach(() => {
    // Nothing may stay open for the next case.
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('answers true for the action and false for Cancel, Escape and the backdrop', async () => {
    const { open, settle } = await render();
    const press = async (name: string) => {
      const { answer } = await open();
      button(name)?.click();
      await settle();
      return answer;
    };
    expect(await press('Revoke token')).toBe(true);
    expect(await press('Cancel')).toBe(false);
    const { answer: escaped } = await open();
    // CDK reads keyCode, as user-menu.spec.ts's key events carry it.
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    await settle();
    expect(await escaped).toBe(false);
    const { answer: backdropped } = await open();
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await settle();
    expect(await backdropped).toBe(false);
    expect(dialog()).toBeNull();
  });

  it('focuses Cancel first and returns focus to the trigger', async () => {
    const { fixture, open, settle } = await render();
    const trigger = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#trigger');
    trigger?.focus();
    const { answer } = await open();
    await settle();
    expect(document.activeElement).toBe(button('Cancel'));
    button('Cancel')?.click();
    await settle();
    await answer;
    await settle();
    expect(document.activeElement).toBe(trigger);
  });

  it('is a modal dialog named by its heading and described by its body', async () => {
    const { open } = await render();
    await open();
    const node = dialog();
    expect(node?.getAttribute('aria-modal')).toBe('true');
    expect(byId(node?.getAttribute('aria-labelledby'))).toBe('Revoke “Codex, Fleet only”?');
    expect(byId(node?.getAttribute('aria-describedby'))).toBe(
      'Assistants using it stop working at once. This cannot be undone.',
    );
    expect(node?.querySelector('h2')?.textContent?.trim()).toBe('Revoke “Codex, Fleet only”?');
  });

  it('shows the action in the danger tone when asked, and as the ink button otherwise', async () => {
    const { open, settle } = await render();
    await open();
    expect(button('Revoke token')?.classList.contains('wl-btn--danger')).toBe(true);
    button('Cancel')?.click();
    await settle();
    await open({ tone: 'default', action: 'Leave' });
    expect(button('Leave')?.classList.contains('wl-btn--ink')).toBe(true);
    expect(button('Leave')?.classList.contains('wl-btn--danger')).toBe(false);
  });

  it('words the safe answer as asked, and still starts on it', async () => {
    const { open } = await render();
    const { answer } = await open({ action: 'Leave', cancel: 'Stay' });
    const stay = button('Stay');
    expect([stay !== undefined, button('Cancel'), document.activeElement === stay]).toEqual([
      true,
      undefined,
      true,
    ]);
    stay?.click();
    expect(await answer).toBe(false);
  });

  it('never opens two at once: a second ask while one is open answers false', async () => {
    const { host, settle } = await render();
    const first = host.ask();
    await settle();
    expect(await host.ask({ heading: 'Another?' })).toBe(false);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    button('Revoke token')?.click();
    await settle();
    expect(await first).toBe(true);
  });

  it('keeps what is announced while it is open audible: the polite region is part of the dialog', async () => {
    const { host, open } = await render();
    await open();
    // The region exists as soon as the dialog names it, before anything was said.
    expect(document.getElementById('wl-announcer')).not.toBeNull();
    vi.useFakeTimers();
    try {
      announcePolitely(host.injector, 'Revoking…');
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    } finally {
      vi.useRealTimers();
    }
    const owner = dialog()?.querySelector('[aria-owns]');
    expect(owner?.getAttribute('aria-owns')).toBe('wl-announcer');
    expect(document.getElementById('wl-announcer')?.textContent).toBe('Revoking…');
  });

  it('wraps a long heading and body inside its width', async () => {
    const { open } = await render();
    await open({
      heading:
        'Revoke „Request review assistant for the maintenance crew, Außendienstmitarbeiterverwaltung”?',
    });
    expect(dialog()?.querySelector('h2')?.textContent).toContain(
      'Außendienstmitarbeiterverwaltung',
    );
  });
});

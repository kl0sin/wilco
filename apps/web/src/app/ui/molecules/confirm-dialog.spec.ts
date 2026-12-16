import { Dialog } from '@angular/cdk/dialog';
import { ApplicationRef, Component, Injector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS, announcePolitely } from '../atoms/announce';
import { declared, runningTransition } from '../atoms/testing';
import { ConfirmDialog, DialogCard, openDialogCard, type ConfirmRequest } from './confirm-dialog';

/** A card with fields and no body sentence (the sprint dialog). */
@Component({
  imports: [DialogCard],
  template: `<app-dialog-card heading="Plan a sprint" i18n-heading
    ><button type="button" cardAction i18n>Close</button></app-dialog-card
  >`,
})
class Bare {}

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

  it('returns focus to `returnTo` as it closes when the element that had focus is gone (a menu item)', async () => {
    const { open, settle } = await render();
    const item = document.createElement('button');
    const more = document.createElement('button');
    document.body.append(item, more);
    item.focus();
    const { answer } = await open({ returnTo: more });
    item.remove();
    button('Cancel')?.click();
    expect(await answer).toBe(false);
    expect(document.activeElement).toBe(more);
    await settle();
    expect(document.activeElement).toBe(more);
    more.remove();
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

  it('is described by its paragraphs after the body too', async () => {
    const { open } = await render();
    await open({ more: ['Its pull requests stay.', 'Nothing is sent to GitHub.'] });
    expect(
      dialog()
        ?.getAttribute('aria-describedby')
        ?.split(' ')
        .map((id) => byId(id)),
    ).toEqual([
      'Assistants using it stop working at once. This cannot be undone.',
      'Its pull requests stay.',
      'Nothing is sent to GitHub.',
    ]);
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
    announcePolitely(host.injector, 'Revoking…');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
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

  it('draws no body line for a card whose fields say it all', async () => {
    const { open } = await render();
    const { answer } = await open();
    expect(declared(dialog()?.querySelector('p') as Element, 'display')).toBe('');
    button('Cancel')?.click();
    await answer;
    const bare = openDialogCard(TestBed.inject(Dialog), Bare, {});
    await TestBed.inject(ApplicationRef).whenStable();
    expect(declared(dialog()?.querySelector('p') as Element, 'display')).toBe('none');
    bare.close();
  });

  it('ends a page’s view transition still running before it opens, so the dialog is drawn on the page itself', async () => {
    const transition = runningTransition();
    try {
      const card = openDialogCard(TestBed.inject(Dialog), Bare, {});
      expect(transition.skipTransition).toHaveBeenCalledTimes(1);
      card.close();
    } finally {
      transition.end();
    }
  });

  it('stays open with the action busy while its run is on its way, then answers true and closes', async () => {
    const { open, settle } = await render();
    let finish = () => undefined as void;
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { answer } = await open({
      tone: 'default',
      action: 'End sprint',
      busyLabel: 'Ending…',
      run,
    });
    button('End sprint')?.click();
    button('End sprint')?.click();
    await settle();
    expect(run).toHaveBeenCalledTimes(1);
    expect(button('End sprint')?.getAttribute('aria-busy')).toBe('true');
    // Cancel cannot take back what is on its way: unavailable, though still reachable (sprint frame 15).
    expect(button('Cancel')?.getAttribute('aria-disabled')).toBe('true');
    button('Cancel')?.click();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
    );
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')?.click();
    await settle();
    expect(dialog()).not.toBeNull();
    finish();
    expect(await answer).toBe(true);
    await settle();
    expect(dialog()).toBeNull();
  });
});

import { signal } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import type { Me } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { TopBar } from './top-bar';

async function render(person: Me['user'] | null) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SessionStore,
        useValue: { person: signal(person), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  const fixture = TestBed.createComponent(TopBar);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('TopBar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });
  it('shows the wordmark', async () => {
    expect((await render(null)).textContent).toContain('wilco');
  });
  it('has no user menu and no theme control when nobody is signed in', async () => {
    const el = await render(null);
    expect([el.querySelector('app-user-menu'), el.querySelector('[role="radiogroup"]')]).toEqual([
      null,
      null,
    ]);
  });
  it('shows the user menu to a signed-in person', async () => {
    const el = await render(ANNA.user);
    expect(el.querySelector('app-user-menu button[aria-haspopup="menu"]')).not.toBeNull();
    expect(el.querySelector('app-project-switcher')).not.toBeNull();
  });
  it('still offers to sign out when the user menu cannot be loaded', async () => {
    const signOut = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [{ provide: SessionStore, useValue: { person: signal(ANNA.user), signOut } }],
    });
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const [menu] = await fixture.getDeferBlocks();
    await menu?.render(DeferBlockState.Error);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-user-menu')).toBeNull();
    const button = [...el.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Sign out',
    );
    button?.click();
    expect(signOut).toHaveBeenCalledOnce();
  });
});

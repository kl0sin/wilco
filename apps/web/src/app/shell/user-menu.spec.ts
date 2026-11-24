import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ThemeService } from '../theme/theme.service';
import { UserMenu } from './user-menu';

// The CDK renders the menu in an overlay outside the component, so it is looked up in the document.
const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const items = () => [
  ...(menu()?.querySelectorAll<HTMLElement>('[role="menuitemradio"], [role="menuitem"]') ?? []),
];
const press = (target: Element | undefined, key: string, keyCode: number) =>
  target?.dispatchEvent(
    new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
  );

async function render(signedOut = true, definesFields = false) {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  const store = {
    person: signal(ANNA.user),
    signOut: vi.fn(() => Promise.resolve(signedOut)),
    can: (action: string, subject: string) =>
      definesFields && action === 'defineFields' && subject === 'Organisation',
  };
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: store }] });
  const fixture = TestBed.createComponent(UserMenu);
  await fixture.whenStable();
  const trigger = (fixture.nativeElement as HTMLElement).querySelector(
    'button',
  ) as HTMLButtonElement;
  const settle = () => fixture.whenStable();
  return { store, trigger, settle };
}

describe('UserMenu', () => {
  it('is the account row: the face, the name and the email, named by its words after "Signed in as"', async () => {
    const { trigger } = await render();
    // Named by its content, not an aria-label, so the name holds every visible word (WCAG 2.5.3, axe's label-content-name-mismatch).
    expect(
      ['aria-label', 'aria-haspopup', 'aria-expanded'].map((name) => trigger.getAttribute(name)),
    ).toEqual([null, 'menu', 'false']);
    expect(trigger.querySelector('app-face')).not.toBeNull();
    expect(trigger.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Signed in as Anna K. anna@example.com',
    );
    expect(menu()).toBeNull();
  });
  it('opens with the name, the email, the theme and sign out', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    // The person and the theme's heading sit on the panel around the menu: a menu holds only items, groups and separators.
    const panel = document.querySelector('.wl-menu-panel');
    expect(panel?.contains(menu())).toBe(true);
    expect(panel?.textContent).toContain('Anna K.');
    expect(panel?.textContent).toContain('anna@example.com');
    const group = menu()?.querySelector('[role="group"]');
    expect(document.getElementById(group?.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'Theme',
    );
    expect(panel?.textContent).toContain('Auto follows your system');
    expect(
      items().map((item) => [
        item.getAttribute('role'),
        item.textContent?.trim(),
        item.getAttribute('aria-checked'),
      ]),
    ).toEqual([
      ['menuitemradio', 'Light', 'false'],
      ['menuitemradio', 'Dark', 'false'],
      ['menuitemradio', 'Auto', 'true'],
      ['menuitem', 'Sign out', null],
    ]);
  });
  it('changes the theme and signs out', async () => {
    const { store, trigger, settle } = await render();
    trigger.click();
    await settle();
    items()[1]?.click();
    await settle();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    if (!menu()) trigger.click();
    await settle();
    items()[3]?.click();
    await settle();
    expect(store.signOut).toHaveBeenCalledOnce();
  });
  it('stays open and says so when the server does not confirm the sign-out', async () => {
    const { trigger, settle } = await render(false);
    trigger.click();
    await settle();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    items()[3]?.click();
    await settle();
    const alert = document.querySelector('[role="alert"]');
    expect([alert?.textContent?.trim(), menu()?.contains(alert ?? null)]).toEqual([
      'Could not sign out. Try again.',
      false,
    ]);
    expect([trigger.getAttribute('aria-expanded'), menu() !== null]).toEqual(['true', true]);
  });
  it('moves with the arrow keys, closes on Escape and gives focus back to the button', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    const [first, second] = items();
    first?.focus();
    press(first, 'ArrowDown', 40);
    await settle();
    expect(document.activeElement).toBe(second);
    press(second, 'Escape', 27);
    await settle();
    expect(menu()).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
  it.each([
    ['Enter', 13],
    [' ', 32],
  ] as const)('opens with %j on the first item', async (key, keyCode) => {
    const { trigger, settle } = await render();
    trigger.focus();
    press(trigger, key, keyCode);
    await settle();
    expect(document.activeElement).toBe(items()[0]);
  });
  // A trusted Space or Enter on a <button> item is left by the CDK to the native click (eventDispatchesNativeClick), and that click closes the menu, so Space could not keep it open. jsdom only dispatches untrusted events, which take the CDK's keydown path whatever the host, so it cannot show this: the theme items must be DIV hosts.
  it('hosts the theme items on divs, so that the CDK handles their keys itself', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    expect(items().map((item) => item.tagName)).toEqual(['DIV', 'DIV', 'DIV', 'BUTTON']);
  });
  it('on the CDK keydown path, picks a theme with Space and stays open, with Enter and closes', async () => {
    const { trigger, settle } = await render();
    trigger.focus();
    press(trigger, 'Enter', 13);
    await settle();
    press(items()[0], ' ', 32);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu() !== null]).toEqual(['light', true]);
    press(items()[1], 'Enter', 13);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu(), document.activeElement]).toEqual([
      'dark',
      null,
      trigger,
    ]);
  });
  it('leaves the organisation’s pages to the sidebar', async () => {
    const { trigger, settle } = await render(true, true);
    trigger.click();
    await settle();
    const names = items().map((item) => item.textContent?.trim());
    expect(names).not.toContain('Connect your assistant');
    expect(names).not.toContain('Custom fields');
  });
});

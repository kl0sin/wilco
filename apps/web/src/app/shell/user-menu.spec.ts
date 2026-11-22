import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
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
  it('is a face button named after the person', async () => {
    const { trigger } = await render();
    expect(
      ['aria-label', 'aria-haspopup', 'aria-expanded'].map((name) => trigger.getAttribute(name)),
    ).toEqual(['Signed in as Anna K.', 'menu', 'false']);
    expect(trigger.querySelector('app-face')).not.toBeNull();
    expect(menu()).toBeNull();
  });
  it('opens with the name, the email, the theme and sign out', async () => {
    const { trigger, settle } = await render();
    trigger.click();
    await settle();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu()?.textContent).toContain('Anna K.');
    expect(menu()?.textContent).toContain('anna@example.com');
    expect(menu()?.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Theme');
    expect(
      items().map((item) => [
        item.getAttribute('role'),
        item.textContent?.trim(),
        item.getAttribute('aria-checked'),
      ]),
    ).toEqual([
      ['menuitemradio', 'System', 'true'],
      ['menuitemradio', 'Light', 'false'],
      ['menuitemradio', 'Dark', 'false'],
      ['menuitem', 'Connect your assistant', null],
      ['menuitem', 'Sign out', null],
    ]);
  });
  it('changes the theme and signs out', async () => {
    const { store, trigger, settle } = await render();
    trigger.click();
    await settle();
    items()[2]?.click();
    await settle();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    if (!menu()) trigger.click();
    await settle();
    items()[4]?.click();
    await settle();
    expect(store.signOut).toHaveBeenCalledOnce();
  });
  it('stays open and says so when the server does not confirm the sign-out', async () => {
    const { trigger, settle } = await render(false);
    trigger.click();
    await settle();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    items()[4]?.click();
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
    expect(items().map((item) => item.tagName)).toEqual(['DIV', 'DIV', 'DIV', 'BUTTON', 'BUTTON']);
  });
  it('on the CDK keydown path, picks a theme with Space and stays open, with Enter and closes', async () => {
    const { trigger, settle } = await render();
    trigger.focus();
    press(trigger, 'Enter', 13);
    await settle();
    press(items()[1], ' ', 32);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu() !== null]).toEqual(['light', true]);
    press(items()[2], 'Enter', 13);
    await settle();
    expect([TestBed.inject(ThemeService).choice(), menu(), document.activeElement]).toEqual([
      'dark',
      null,
      trigger,
    ]);
  });
  it.each([
    ['Enter', 13],
    [' ', 32],
  ] as const)('goes to Connect your assistant, above Sign out, with %j', async (key, keyCode) => {
    const { trigger, settle } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    trigger.focus();
    press(trigger, 'Enter', 13);
    await settle();
    const connect = items()[3];
    expect(connect?.textContent?.trim()).toBe('Connect your assistant');
    press(connect, key, keyCode);
    await settle();
    expect(navigate).toHaveBeenCalledWith('/connect');
    expect(menu()).toBeNull();
  });
  it.each([
    ['Enter', 13],
    [' ', 32],
  ] as const)(
    'links to Custom fields for an Owner or Admin only, after Connect your assistant, with %j',
    async (key, keyCode) => {
      const member = await render();
      member.trigger.focus();
      press(member.trigger, 'Enter', 13);
      await member.settle();
      expect(items().map((item) => item.textContent?.trim())).not.toContain('Custom fields');
      press(menu() ?? undefined, 'Escape', 27);
      await member.settle();
      TestBed.resetTestingModule();
      const { trigger, settle } = await render(true, true);
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      trigger.focus();
      press(trigger, 'Enter', 13);
      await settle();
      expect(items().map((item) => item.textContent?.trim())).toEqual([
        'System',
        'Light',
        'Dark',
        'Connect your assistant',
        'Custom fields',
        'Sign out',
      ]);
      press(items()[4], key, keyCode);
      await settle();
      expect(navigate).toHaveBeenCalledWith('/settings/fields');
      expect(menu()).toBeNull();
    },
  );
});

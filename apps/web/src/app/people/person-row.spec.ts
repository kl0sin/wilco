import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { OrganisationRole, UserListItem } from '@wilco/contracts';
import { PersonRow } from './person-row';
import { rowActions, type RowActions } from './row-actions';
import { ANNA_ROW, PIOTR_ROW, TOM_ROW } from './testing';

const ANNA_ID = ANNA_ROW.id;

@Component({
  imports: [PersonRow],
  template: `
    <app-person-row
      [person]="person()"
      [actions]="actions()"
      [you]="you()"
      [busy]="busy()"
      (role)="roles.push($event)"
      (disable)="disabled = disabled + 1"
      (enable)="enabled = enabled + 1"
    />
  `,
})
class Host {
  readonly person = signal<UserListItem>(PIOTR_ROW);
  readonly actions = signal<RowActions>(rowActions({ id: ANNA_ID, role: 'Owner' }, PIOTR_ROW, 2));
  readonly you = signal(false);
  readonly busy = signal(false);
  readonly roles: OrganisationRole[] = [];
  disabled = 0;
  enabled = 0;
}

const named = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(' ');
const menu = () => document.querySelector('[role="menu"]');

async function render(setup?: (host: Host) => void) {
  const fixture = TestBed.createComponent(Host);
  setup?.(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const select = () => el.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
  const more = () => el.querySelector<HTMLButtonElement>('.more button');
  return { fixture, el, select, more, settle: () => fixture.whenStable() };
}

describe('PersonRow', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('names the select "Role of Piotr" and says the role with it', async () => {
    const { el, select } = await render();
    expect(named(select())).toBe('Role of Piotr Member');
    expect(el.textContent).toContain('piotr@example.com');
  });

  it('shows a badge with its reason as text in the row when the role cannot change', async () => {
    const { el, select } = await render((host) => {
      host.person.set(ANNA_ROW);
      host.actions.set(rowActions({ id: 'jan', role: 'Admin' }, ANNA_ROW, 1));
    });
    expect(select()).toBeNull();
    expect(el.querySelector('app-chip[data-tone="role"]')?.textContent?.trim()).toBe('Owner');
    // Text in the row, read in browse mode: not a description on a chip nobody can focus.
    expect(el.textContent).toContain('Only an Owner can change an Owner.');
    expect(el.querySelector('[aria-describedby]')).toBeNull();
  });

  it('disables the last Owner’s select but keeps it focusable, with the reason in aria-describedby', async () => {
    const { select, settle } = await render((host) => {
      host.person.set(ANNA_ROW);
      host.you.set(true);
      host.actions.set(rowActions({ id: ANNA_ID, role: 'Owner' }, ANNA_ROW, 1));
    });
    const trigger = select();
    expect([trigger?.getAttribute('aria-disabled'), trigger?.disabled]).toEqual(['true', false]);
    expect(
      document.getElementById(trigger?.getAttribute('aria-describedby') ?? '')?.textContent?.trim(),
    ).toBe(
      'You are the only active Owner. Make someone else an Owner before you change your role.',
    );
    trigger?.click();
    await settle();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('offers "More for Piotr" with Disable or Enable as rowActions says', async () => {
    const { fixture, more, settle } = await render();
    expect(more()?.getAttribute('aria-label')).toBe('More for Piotr');
    more()?.click();
    await settle();
    const items = [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])];
    expect(items.map((item) => item.textContent?.trim())).toEqual(['Disable Piotr…']);
    (items[0] as HTMLElement).click();
    await settle();
    expect(fixture.componentInstance.disabled).toBe(1);
    fixture.componentInstance.person.set(TOM_ROW);
    fixture.componentInstance.actions.set(rowActions({ id: ANNA_ID, role: 'Owner' }, TOM_ROW, 2));
    await settle();
    more()?.click();
    await settle();
    const enable = menu()?.querySelector<HTMLElement>('[role="menuitem"]');
    expect(enable?.textContent?.trim()).toBe('Enable Tom R.');
    enable?.click();
    await settle();
    expect(fixture.componentInstance.enabled).toBe(1);
  });

  it('has no More when the row offers nothing in it', async () => {
    const { more } = await render((host) => {
      host.person.set(ANNA_ROW);
      host.you.set(true);
      host.actions.set(rowActions({ id: ANNA_ID, role: 'Owner' }, ANNA_ROW, 2));
    });
    expect(more()).toBeNull();
  });

  it('marks "You" and "Disabled 12 Nov" in text', async () => {
    const { fixture, el, settle } = await render((host) => host.you.set(true));
    expect(el.querySelector('app-chip')?.textContent?.trim()).toBe('You');
    fixture.componentInstance.you.set(false);
    fixture.componentInstance.person.set(TOM_ROW);
    fixture.componentInstance.actions.set(rowActions({ id: ANNA_ID, role: 'Owner' }, TOM_ROW, 2));
    await settle();
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Disabled 12 Nov');
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe(TOM_ROW.disabledAt);
    // A disabled person's role is a badge, never a select.
    expect(el.querySelector('button[aria-haspopup="listbox"]')).toBeNull();
  });

  it('is busy while its change runs and keeps the old value', async () => {
    const { fixture, select, more, settle } = await render();
    fixture.componentInstance.busy.set(true);
    await settle();
    expect([select()?.getAttribute('aria-busy'), select()?.textContent?.trim()]).toEqual([
      'true',
      'Member',
    ]);
    expect(more()?.getAttribute('aria-disabled')).toBe('true');
    more()?.click();
    await settle();
    expect(menu()).toBeNull();
  });

  it('asks for a role and keeps showing the server’s until the answer replaces the person', async () => {
    const { fixture, select, settle } = await render();
    select()?.click();
    await settle();
    const admin = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent?.trim() === 'Admin',
    );
    admin?.click();
    await settle();
    expect(fixture.componentInstance.roles).toEqual(['Admin']);
    expect(select()?.textContent?.trim()).toBe('Member');
    fixture.componentInstance.person.set({ ...PIOTR_ROW, organisationRole: 'Admin' });
    await settle();
    expect(select()?.textContent?.trim()).toBe('Admin');
  });
});

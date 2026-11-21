import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ProjectMember, ProjectRole, Visibility } from '@wilco/contracts';
import { MemberRow } from './member-row';
import { ANNA_ROW, PIOTR_ROW, TOM_ROW, member } from './testing';

@Component({
  imports: [MemberRow],
  template: `
    <app-member-row
      [member]="member()"
      [project]="project()"
      [administers]="administers()"
      [you]="you()"
      [busy]="busy()"
      [confirms]="true"
      (role)="roles.push($event)"
      (remove)="removed = removed + 1"
    />
  `,
})
class Host {
  readonly member = signal<ProjectMember>(member(PIOTR_ROW, 'Viewer'));
  readonly project = signal<{ name: string; visibility: Visibility }>({
    name: 'Secret',
    visibility: 'private',
  });
  readonly administers = signal(true);
  readonly you = signal(false);
  readonly busy = signal(false);
  readonly roles: ProjectRole[] = [];
  removed = 0;
}

const named = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(' ');

async function render(setup?: (host: Host) => void) {
  const fixture = TestBed.createComponent(Host);
  setup?.(fixture.componentInstance);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const select = () => el.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]');
  const more = () => el.querySelector<HTMLButtonElement>('.more button');
  return { fixture, el, select, more, settle: () => fixture.whenStable() };
}

describe('MemberRow', () => {
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('names the select "Role of Piotr in Secret"', async () => {
    const { select, settle, fixture } = await render();
    expect(named(select())).toBe('Role of Piotr in Secret Viewer');
    select()?.click();
    await settle();
    expect(
      [...document.querySelectorAll('[role="option"]')].map((node) => node.textContent?.trim()),
    ).toEqual(['Admin', 'Member', 'Viewer']);
    [...document.querySelectorAll<HTMLElement>('[role="option"]')][1]?.click();
    await settle();
    expect(fixture.componentInstance.roles).toEqual(['Member']);
    // The server's answer replaces the member; until then the select shows what was.
    expect(select()?.textContent?.trim()).toBe('Viewer');
  });

  it('shows a badge to someone who cannot administer', async () => {
    const { el, select, more } = await render((host) => host.administers.set(false));
    expect([select(), more()]).toEqual([null, null]);
    expect(el.querySelector('app-chip[data-tone="role"]')?.textContent?.trim()).toBe('Viewer');
  });

  it('offers "Remove" in "More for Piotr"', async () => {
    const { fixture, more, settle } = await render();
    expect(more()?.getAttribute('aria-label')).toBe('More for Piotr');
    more()?.click();
    await settle();
    const item = document.querySelector<HTMLElement>('[role="menuitem"]');
    // A dialog follows (`confirms`), so the item ends in "…".
    expect(item?.textContent?.trim()).toBe('Remove…');
    item?.click();
    await settle();
    expect(fixture.componentInstance.removed).toBe(1);
  });

  it('shows decision 4’s note on a Viewer row of an organisation project', async () => {
    const note = 'Members of the organisation can already work in this project.';
    const { fixture, el, settle } = await render();
    expect(el.textContent).not.toContain(note);
    fixture.componentInstance.project.set({ name: 'Fleet', visibility: 'organisation' });
    await settle();
    expect(el.textContent).toContain(note);
    fixture.componentInstance.member.set(member(PIOTR_ROW, 'Member'));
    await settle();
    expect(el.textContent).not.toContain(note);
  });

  it('shows a disabled member’s role as a badge and still offers Remove', async () => {
    const { el, select, more } = await render((host) => host.member.set(member(TOM_ROW, 'Viewer')));
    expect(select()).toBeNull();
    expect(el.querySelector('app-chip[data-tone="role"]')?.textContent?.trim()).toBe('Viewer');
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Disabled 12 Nov');
    expect(more()?.getAttribute('aria-label')).toBe('More for Tom R.');
  });

  it('marks "You" and shows the email when the list carries it', async () => {
    const { el } = await render((host) => {
      host.member.set(member(ANNA_ROW, 'Admin'));
      host.you.set(true);
    });
    expect(el.querySelector('app-chip')?.textContent?.trim()).toBe('You');
    expect(el.textContent).toContain('anna@example.com');
  });

  it('is busy while its change runs: the old role stays and More does not open', async () => {
    const { select, more, settle } = await render((host) => host.busy.set(true));
    expect([select()?.getAttribute('aria-busy'), more()?.getAttribute('aria-disabled')]).toEqual([
      'true',
      'true',
    ]);
    more()?.click();
    await settle();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});

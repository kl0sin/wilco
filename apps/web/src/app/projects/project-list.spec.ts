import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PersonRef, ProjectListItem } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { ProjectList } from './project-list';

// The viewer's clock: Friday 20 November 2026, 15:00 in their zone.
const NOW_AT = new Date(2026, 10, 20, 15, 0);
const ANNA: PersonRef = {
  id: '019aa0c0-0000-7000-8000-000000000001',
  name: 'Anna K.',
  image: null,
};
const PIOTR: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const JAN: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
const FLT: ProjectListItem = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: 'Field crew app and offline sync',
  assignedToMe: 3,
  activity: [1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4],
  lastChangeAt: new Date(2026, 10, 20, 14, 35).toISOString(),
  recentActors: [ANNA, PIOTR, JAN],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
  customerService: false,
};
const OPS: ProjectListItem = {
  id: '019aa0c0-0000-7000-8000-000000000110',
  key: 'OPS',
  name: 'Operations',
  description: null,
  assignedToMe: 0,
  activity: Array<number>(14).fill(0),
  lastChangeAt: null,
  recentActors: [],
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
  customerService: false,
};

@Component({
  imports: [ProjectList],
  template: `<app-project-list [projects]="projects()" [stagger]="stagger()" />`,
})
class Host {
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  readonly stagger = input(false);
}

async function render(projects: readonly ProjectListItem[] | null, stagger = false) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => NOW_AT }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('projects', projects);
  fixture.componentRef.setInput('stagger', stagger);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const links = [...el.querySelectorAll<HTMLAnchorElement>('a.wl-row-link')];
  const byId = (id: string) => el.querySelector(`[id="${id}"]`);
  const squash = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
  /** The link's name and description, as its aria references say them. */
  const read = (link: HTMLAnchorElement) => ({
    // The link wraps the name alone: its name is the text it shows.
    name: squash(link.textContent),
    description: (link.getAttribute('aria-describedby') ?? '').split(' ').map((id) => {
      const node = byId(id);
      expect(node, `#${id} exists`).not.toBeNull();
      // The faces say nothing as text: their image's name is what a screen reader reads. The strip's name is text inside it.
      const faces = node?.querySelector('[role="img"][aria-label]');
      return faces ? faces.getAttribute('aria-label') : squash(node?.textContent);
    }),
  });
  return { el, links, read, fixture };
}

describe('ProjectList', () => {
  it('gives each project one link to its issues, named by the project and described by its signals', async () => {
    const { links, read } = await render([FLT, OPS]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/projects/FLT',
      '/projects/OPS',
    ]);
    expect(read(links[0] as HTMLAnchorElement)).toEqual({
      name: 'Fleet',
      description: [
        'Field crew app and offline sync',
        '3 assigned to you',
        'Active on 3 of the last 14 days Today, 14:35',
        'Recently active: Anna K., Piotr, Jan S.',
      ],
    });
  });
  it('says what is missing for a project without a description, work of yours, activity or people', async () => {
    const { links, read, el } = await render([FLT, OPS]);
    const ops = links[1] as HTMLAnchorElement;
    expect(read(ops)).toEqual({
      name: 'Operations',
      description: [
        'Nothing assigned to you',
        'No activity in the last 14 days No changes yet',
        '',
      ],
    });
    // No time to point at, no faces to name: looked for in the whole row, since the link holds only the name.
    const row = ops.closest('app-project-row');
    expect(row?.querySelector('.name')).not.toBeNull();
    expect([row?.querySelector('time'), row?.querySelector('app-face-stack[role]')]).toEqual([
      null,
      null,
    ]);
    expect(row?.querySelector('app-chip')).toBeNull();
    expect(el.querySelectorAll('app-chip').length).toBe(1);
  });
  it('counts your own issues up to 99 and shows the cap as 99+', async () => {
    const counts = [1, 99, 100];
    const { el } = await render(
      counts.map((assignedToMe, index) => ({
        ...FLT,
        id: `019aa0c0-0000-7000-8000-00000000020${index}`,
        key: `FL${index}`,
        assignedToMe,
      })),
    );
    expect(
      [...el.querySelectorAll('app-chip')].map((chip) =>
        chip.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['1 assigned to you', '99 assigned to you', '99+ assigned to you']);
  });
  // Flow fixes 2026-12-18, item 8: the count was not a link. The list has no "open" choice, so it opens the project's issues assigned to you.
  it('makes "N assigned to you" a link to the project’s issues assigned to you, over the row’s link; nothing assigned is no link', async () => {
    const { el } = await render([FLT, OPS]);
    const mine = [...el.querySelectorAll<HTMLAnchorElement>('.mine a')];
    expect(
      mine.map((link) => [
        link.getAttribute('href'),
        link.textContent?.replace(/\s+/g, ' ').trim(),
      ]),
    ).toEqual([['/projects/FLT/issues?assignee=me', '3 assigned to you']]);
    expect(mine[0]?.querySelector('app-chip')).not.toBeNull();
  });
  it('keeps a long name whole as the link name and the time machine-readable', async () => {
    const name = 'Projektverwaltungsübersichtsseite für Außendienstmitarbeiter und Lagerlogistik';
    const { links, read } = await render([{ ...FLT, key: 'FLEETOPS10', name }]);
    const link = links[0] as HTMLAnchorElement;
    expect([read(link).name, link.getAttribute('href')]).toEqual([name, '/projects/FLEETOPS10']);
    const row = link.closest('app-project-row');
    expect(row?.querySelector('time')?.getAttribute('datetime')).toBe(FLT.lastChangeAt);
    expect(row?.querySelector('app-project-tile text')?.textContent?.trim()).toBe('FLEETOPS10');
  });
  it('gives the rows of two projects their own ids', async () => {
    const { links } = await render([FLT, OPS]);
    const ids = links.flatMap((link) => (link.getAttribute('aria-describedby') ?? '').split(' '));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('keeps the ids apart when two lists on one page show the same project', async () => {
    const first = await render([FLT]);
    const second = TestBed.createComponent(Host);
    second.componentRef.setInput('projects', [FLT]);
    await second.whenStable();
    const ids = [first.el, second.nativeElement as HTMLElement].flatMap((el) =>
      [...el.querySelectorAll('[id]')].map((node) => node.id),
    );
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('heads the columns for sight only: each row says it all', async () => {
    const { el } = await render([FLT]);
    const head = el.querySelector('[aria-hidden="true"].cols');
    expect(head?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Project Yours Last 14 days');
  });
  it('fades the rows in one after another only when asked to', async () => {
    const quiet = await render([FLT, OPS]);
    expect(quiet.el.querySelector('.wl-stagger')).toBeNull();
    TestBed.resetTestingModule();
    const { el } = await render([FLT, OPS], true);
    const rows = [...el.querySelectorAll<HTMLElement>('.wl-stagger > *')];
    expect(rows.map((row) => row.style.getPropertyValue('--i'))).toEqual(['0', '1']);
  });
  it('draws placeholder rows, without links, while the list is on its way', async () => {
    const { el, links } = await render(null);
    expect(links).toEqual([]);
    expect(el.querySelectorAll('.wl-row .wl-skeleton').length).toBeGreaterThanOrEqual(3);
  });
});

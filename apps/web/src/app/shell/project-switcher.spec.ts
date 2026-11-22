import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { projectKeyOf } from './current-url';
import { ProjectSwitcher } from './project-switcher';

it.each([
  ['/projects/FLT', 'FLT'],
  ['/issues/FLT-449', 'FLT'],
  ['/projects/FLT?x=1', 'FLT'],
  ['/projects/new', null],
  ['/', null],
  ['/issues/FLT-0', null],
  ['/projectsX/FLT', null],
])('projectKeyOf(%j) is %j', (url, key) => {
  expect(projectKeyOf(url)).toBe(key);
});

describe('ProjectSwitcher', () => {
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
  const LIST: Reply = {
    status: 200,
    body: [
      {
        id: '019aa0c0-0000-7000-8000-000000000100',
        key: 'FLT',
        name: 'Fleet',
        description: null,
        assignedToMe: 3,
        activity: Array<number>(14).fill(0),
        lastChangeAt: '2026-11-20T14:35:00.000Z',
        recentActors: [],
        visibility: 'organisation',
        archivedAt: null,
        role: 'Admin',
      },
      {
        id: '019aa0c0-0000-7000-8000-000000000110',
        key: 'OPS',
        name: 'Operations',
        description: null,
        assignedToMe: 0,
        activity: Array<number>(14).fill(0),
        lastChangeAt: null,
        recentActors: [],
        visibility: 'organisation',
        archivedAt: null,
        role: 'Admin',
      },
    ],
  };
  async function at(url: string, replies: Reply | Reply[] = LIST) {
    const server = fakeServer({ 'GET /projects': replies });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: ProjectSwitcher }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const el = harness.fixture.nativeElement as HTMLElement;
    return {
      harness,
      el,
      trigger: el.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]'),
    };
  }
  afterEach(() => vi.restoreAllMocks());
  it('renders nothing away from a project', async () => {
    expect((await at('/')).trigger).toBeNull();
  });
  it('names the current project and lists them all', async () => {
    const { harness, trigger } = await at('/issues/FLT-449');
    expect(trigger?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Fleet FLT');
    trigger?.click();
    await harness.fixture.whenStable();
    const items = [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])];
    expect(
      items.map((item) => [
        item.textContent?.replace(/\s+/g, ' ').trim(),
        item.getAttribute('aria-current'),
      ]),
    ).toEqual([
      ['Fleet FLT', 'true'],
      ['Operations OPS', null],
      ['All projects', null],
    ]);
    // The current project is marked in sight too, not only by aria-current.
    expect(items.map((item) => item.querySelector('app-icon') !== null)).toEqual([
      true,
      false,
      false,
    ]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (items[1] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith('/projects/OPS');
  });
  it('leaves archived projects out, and still names one opened by its address', async () => {
    const body = (LIST as { body: object[] }).body;
    const harbour = {
      ...body[1],
      id: '019aa0c0-0000-7000-8000-000000000120',
      key: 'HRB',
      name: 'Harbour',
      archivedAt: '2026-11-13T10:00:00.000Z',
    };
    const { harness, trigger } = await at('/projects/HRB', {
      status: 200,
      body: [...body, harbour],
    });
    expect(trigger?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Harbour HRB');
    trigger?.click();
    await harness.fixture.whenStable();
    expect(
      [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) =>
        item.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Fleet FLT', 'Operations OPS', 'All projects']);
  });
  it('asks again when it is opened after the list could not be loaded', async () => {
    const { harness, trigger } = await at('/projects/FLT', ['offline', LIST]);
    expect(trigger?.textContent?.replace(/\s+/g, ' ').trim()).toBe('FLT');
    trigger?.click();
    await harness.fixture.whenStable();
    expect(
      [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) =>
        item.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['Fleet FLT', 'Operations OPS', 'All projects']);
  });
});

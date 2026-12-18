import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { CodeEpicBranch } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { NOW } from '../ui/format/now';
import { EpicBranchPage } from './epic-branch-page';
import {
  EPIC_NOW,
  longEpicBranch,
  mergedEpicBranch,
  midEpicBranch,
  multiEpicBranch,
  readyEpicBranch,
  twoEpicBranch,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const gone: Reply = {
  status: 404,
  body: { statusCode: 404, code: 'issue_not_found', message: 'x' },
};
const URL = '/issues/DSP-180/branch';

async function render(answer: Reply | readonly Reply[]) {
  const server = fakeServer({ 'GET /issues/DSP-180/epic-branch': answer });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'issues/:key/branch', component: EpicBranchPage },
        { path: '**', children: [] },
      ]),
      { provide: NOW, useValue: () => EPIC_NOW },
      {
        provide: SessionStore,
        useValue: { refresh: () => Promise.resolve(), person: signal({ id: 'anna' }) },
      },
      {
        provide: ProjectsStore,
        useValue: {
          ensure: () => Promise.resolve(),
          projects: signal([
            { id: '019aa0c0-0000-7000-8000-00000000d5b0', key: 'DSP', name: 'Dispatch' },
          ]),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
  await harness.navigateByUrl(URL);
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  /** A row as it reads: its cells' words, one space between. */
  const cells = (node: Element) =>
    [...node.children]
      .map((cell) => text(cell))
      .filter(Boolean)
      .join(' ');
  const all = (selector: string) => [...el.querySelectorAll(selector)].map(cells);
  return { harness, el, text, all, navigate, calls: server.calls };
}

describe('EpicBranchPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('heads the page with the crumbs, the epic, one h1, the branch and the share', async () => {
    const { el, text, all } = await render(ok(multiEpicBranch()));
    expect(
      [...el.querySelectorAll('nav.wl-crumbs a, nav.wl-crumbs [aria-current]')].map(text),
    ).toEqual(['DSP Dispatch', 'Issues', 'DSP-180', 'The epic’s branch']);
    expect(el.querySelector('nav.wl-crumbs [aria-current="page"]')?.textContent).toBe(
      'The epic’s branch',
    );
    expect(el.querySelector('nav.wl-crumbs a:last-of-type')?.getAttribute('href')).toBe(
      '/issues/DSP-180',
    );
    expect(text(el.querySelector('.kicker'))).toBe(
      'DSP-180 Driver app works offline in tunnels and car parks',
    );
    expect([...el.querySelectorAll('h1')].map(text)).toEqual(['The epic’s branch']);
    expect(all('.sum li')).toEqual([
      `feature/dsp-180-driver-app-offline Last into main: #${158} merged 22 hours ago by Piotr`,
    ]);
    expect(el.querySelector('.share')?.getAttribute('aria-label')).toBe(
      '44% in main · 22% only in the branch · 33% not in yet',
    );
    // The words beside the bar read as the sentence does, a space each side of each dot (review I4).
    expect(text(el.querySelector('.share > span[aria-hidden="true"]:last-child'))).toBe(
      '44% in main · 22% only in the branch · 33% not in yet',
    );
    expect([...el.querySelectorAll('h2')].map(text)).toEqual([
      'Needs action',
      'History, newest first',
    ]);
  });

  it('Needs action for mid: rows in order, a face only beside the assignee who must act; never in the head or History', async () => {
    const { el, text, all } = await render(ok(midEpicBranch()));
    // Cells read with one space between them; the words inside a cell are spaced in the template.
    const needs = el.querySelector('section[aria-labelledby="eb-needs"]')!;
    expect(all('section[aria-labelledby="eb-needs"] .row')).toEqual([
      `DSP-224 Show “Offline” in the app’s top bar Waits for Tom R.’s review #${146}`,
      `DSP-225 Settle two edits of one stop made offline Draft · Tom R. #${147}`,
      `DSP-229 Store scans in the phone’s database Closed without merging · Piotr #${144}`,
      'DSP-227 Retry rules for uploads that fail No code yet: nothing names it · nobody assigned',
    ]);
    expect(
      [...needs.querySelectorAll('.row')].map((row) => row.querySelectorAll('app-face').length),
    ).toEqual([0, 1, 1, 0]);
    expect(
      el.querySelectorAll('.sum app-face, section[aria-labelledby="eb-history"] app-face'),
    ).toHaveLength(0);
    expect(needs.querySelector('a')?.getAttribute('href')).toBe('/issues/DSP-224');
    // DSP-228 skipped the branch: nobody can act on it.
    expect(text(needs)).not.toContain('DSP-228');
    expect(el.querySelectorAll('.closing')).toHaveLength(0);
  });

  it('a child something names but with no part here gets no row', async () => {
    const mid = midEpicBranch();
    mid.children = mid.children.map((child) =>
      child.key === 'DSP-227' ? { ...child, named: true } : child,
    );
    const { el } = await render(ok(mid));
    expect(el.querySelector('section[aria-labelledby="eb-needs"]')?.textContent).not.toContain(
      'DSP-227',
    );
  });

  it('ready: the branch’s own pull request first, then the ready line in ink with a check; merged: everything is in main', async () => {
    const { el, all } = await render(ok(readyEpicBranch()));
    expect(all('section[aria-labelledby="eb-needs"] .row')).toEqual([
      `#${152} The epic’s branch into main Waits for Anna K.’s review`,
    ]);
    const ready = el.querySelector('.closing.ok')!;
    expect(ready.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `Ready to go into main: nothing holds #${152} back.`,
    );
    expect(ready.querySelector('app-icon')).not.toBeNull();
    TestBed.resetTestingModule();
    const merged = await render(ok(mergedEpicBranch()));
    expect([...merged.el.querySelectorAll('.closing')].map(merged.text)).toEqual([
      'Everything is in main. Nothing needs action.',
    ]);
  });

  it('two repositories: a part each with its heading, then no code in any repository', async () => {
    const { el, text, all } = await render(ok(twoEpicBranch()));
    expect([...el.querySelectorAll('section[aria-labelledby="eb-needs"] h3')].map(text)).toEqual([
      'dispatch-web',
      'dispatch-api',
      'No code in any repository',
    ]);
    // With two repositories a commit that names no issue says its repository (review M4).
    expect([...el.querySelectorAll('app-disclosure .row .what')].map((what) => text(what))).toEqual(
      [
        'only in the branch · dispatch-web · Piotr, 6 hours ago',
        'only in the branch · dispatch-web · Jan S., Wed 16 Dec',
      ],
    );
    expect(all('.sum li')).toEqual([
      'feature/dsp-180-driver-app-offline',
      'dispatch-web No pull request into main yet',
      `dispatch-api #${93} into main · opened 40 minutes ago · waiting for Piotr’s review`,
    ]);
  });

  it('History for multi: the lanes named once, stretches newest first, the skip on its own line; the fold closed', async () => {
    const { el, text, all } = await render(ok(multiEpicBranch()));
    const history = el.querySelector('section[aria-labelledby="eb-history"]')!;
    expect(all('.legend')).toEqual(['main', 'the epic’s branch']);
    expect([...history.querySelectorAll('.ht h3')].map((h) => text(h))).toEqual([
      `Since #${158}, not in main yet`,
      `Into main with #${158}`,
      `Into main with #${150}`,
      `Straight into main with #${139}`,
      'Branch started from main',
    ]);
    expect(all('.srow[data-kind="skip"]')).toEqual([
      'DSP-228 Offline banner unreadable in dark mode Skipped the epic’s branch',
    ]);
    expect(all('.srow[data-kind="pushed"]')).toEqual([
      'DSP-226 Keep the map tiles of the day’s route Pushed to the branch, no pull request · a91c3e2',
    ]);
    const fold = history.querySelector('app-disclosure button')!;
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(text(fold)).toBe('Commits that name no issue');
    expect([...el.querySelectorAll('app-disclosure .row .what')].map(text)).toEqual([
      'only in the branch · Piotr, 6 hours ago',
      `in main with #${158} · Jan S., Wed 16 Dec`,
    ]);
  });

  it('no orange on the page', async () => {
    const { el } = await render(ok(readyEpicBranch()));
    expect(el.innerHTML).not.toMatch(/accent|orange|beacon/);
  });

  it('a long branch name and a long title are kept whole', async () => {
    const { el, text } = await render(ok(longEpicBranch()));
    const long = longEpicBranch();
    expect(text(el.querySelector('.sum li'))).toContain(long.repositories[0]!.branch);
    expect(text(el.querySelector('section[aria-labelledby="eb-needs"]'))).toContain(
      long.children.find((child) => child.key === 'DSP-224')!.title,
    );
  });

  it('nothing to see here (404, no repository, no branch) replaces the address with the issue’s own', async () => {
    const cases: Reply[] = [
      gone,
      ok({ ...midEpicBranch(), connected: false, repositories: [], children: [] }),
      ok({ ...midEpicBranch(), repositories: [] } satisfies CodeEpicBranch),
    ];
    for (const answer of cases) {
      TestBed.resetTestingModule();
      const { navigate } = await render(answer);
      expect(navigate).toHaveBeenCalledWith(['/issues', 'DSP-180'], { replaceUrl: true });
    }
  });

  it('a failed read says so with Try again; a read again draws the page', async () => {
    const { el, harness, text } = await render([{ status: 500, body: '' }, ok(midEpicBranch())]);
    expect(el.querySelector('app-page-state')).not.toBeNull();
    const retry = [...el.querySelectorAll('button')].find((b) =>
      /Try again/.test(b.textContent ?? ''),
    )!;
    retry.click();
    await harness.fixture.whenStable();
    expect([...el.querySelectorAll('h1')].map(text)).toEqual(['The epic’s branch']);
  });

  it('reads again when its tab comes back', async () => {
    const { calls, harness } = await render(ok(midEpicBranch()));
    document.dispatchEvent(new Event('visibilitychange'));
    await harness.fixture.whenStable();
    expect(calls.filter((call) => call.path === '/issues/DSP-180/epic-branch')).toHaveLength(2);
  });
});

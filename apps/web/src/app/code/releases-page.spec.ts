import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { codeReleaseSchema, codeReleasesSchema } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ReleasesPage } from './releases-page';
import {
  CODE_NOW,
  RELEASES,
  RELEASES_CUT,
  RELEASES_BY_DONE,
  RELEASES_BY_DONE_EMPTY,
  RELEASES_EMPTY,
  RELEASE_24,
  RELEASE_24_BY_DONE,
  RELEASE_24_SHIPPED,
  RELEASE_24_WRITTEN,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(routes: Record<string, Reply | readonly Reply[]>, role = 'Member') {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'projects/:key/releases', component: ReleasesPage },
          { path: 'projects/:key/releases/:name', children: [] },
        ],
        withComponentInputBinding(),
      ),
      { provide: NOW, useValue: () => CODE_NOW },
      { provide: ToastService, useValue: { show } },
      {
        provide: SessionStore,
        useValue: { refresh: () => Promise.resolve(), person: signal({ id: 'anna' }) },
      },
      {
        provide: ProjectsStore,
        useValue: {
          ensure: () => Promise.resolve(),
          projects: signal([{ key: 'DSP', name: 'Dispatch', role, archivedAt: null }]),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/projects/DSP/releases');
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { harness, el, text, show, calls: server.calls };
}

describe('ReleasesPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fixtures parse through the contracts', () => {
    for (const one of [
      RELEASES,
      RELEASES_CUT,
      RELEASES_EMPTY,
      RELEASES_BY_DONE,
      RELEASES_BY_DONE_EMPTY,
    ])
      expect(codeReleasesSchema.safeParse(one).success).toBe(true);
    for (const one of [RELEASE_24, RELEASE_24_WRITTEN, RELEASE_24_SHIPPED, RELEASE_24_BY_DONE])
      expect(codeReleaseSchema.safeParse(one).success).toBe(true);
  });

  it('shows what the next release takes with Cut release in the accent, then each environment before it, then every release as rows; no count anywhere', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES) });
    const sections = [...el.querySelectorAll('section')];
    expect(sections.map((one) => text(one.querySelector('h2')))).toEqual([
      'Next release',
      'On dev',
      'Every release',
    ]);
    const cut = [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release');
    expect(cut?.classList).toContain('wl-btn--accent');
    expect(text(sections[0]!.querySelector('.sub'))).toBe('On staging, not on production');
    expect([...sections[0]!.querySelectorAll('.row')].map((row) => text(row))).toEqual([
      'DSP-221 Signature pad draws off-centre on small tablets yesterday 09:40',
      'DSP-230 Print the handover sheet from the tablet yesterday 09:40',
      'DSP-219 Show when the stop list was last synced yesterday 09:40',
    ]);
    expect(text(sections[1]!.querySelector('.sub'))).toBe('Not on staging yet');
    const parts = (row: Element) =>
      ['.name', '.line', '.meta .state', '.meta span:last-child']
        .map((part) => text(row.querySelector(part)))
        .join(' | ');
    expect([...el.querySelectorAll('.release')].map(parts)).toEqual([
      '2.3.1 | Proof-of-delivery photos wait for signal instead of failing. | Shipped | Mon 16:10',
      '2.3 | The driver app keeps its route after a restart. | Shipped | 19 Nov',
      '2.2 | No description yet | Shipped | 5 Nov',
    ]);
    // The arrival is the hover card's dotted word.
    expect(sections[0]!.querySelectorAll('app-where-card button')).toHaveLength(3);
    expect(text(el)).not.toMatch(/\(\d+\)|\b\d+ issues?\b/);
  });

  it('once cut, says "Next release 2.4 · open" with no button, and the open release first', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES_CUT) });
    expect(text(el.querySelector('#releases-next'))).toBe('Next release 2.4 · open');
    expect(el.querySelector('#releases-next a')?.getAttribute('href')).toBe(
      '/projects/DSP/releases/2.4',
    );
    expect([...el.querySelectorAll('button')].some((b) => text(b) === 'Cut release')).toBe(false);
    const first = el.querySelector('.release')!;
    expect(
      ['.name', '.line', '.meta .state', '.meta span:last-child'].map((part) =>
        text(first.querySelector(part)),
      ),
    ).toEqual(['2.4', 'No description yet', 'Open', 'cut yesterday 16:00']);
    expect(el.querySelector('.release .state.open')).not.toBeNull();
  });

  it('says nothing waits when both are even', async () => {
    const even = await render({ 'GET /projects/DSP/releases': ok(RELEASES_EMPTY) });
    expect([...even.el.querySelectorAll('.none')].map((one) => even.text(one))).toEqual([
      'Nothing waits. Production has all of staging.',
      'Nothing waits. Staging has all of dev.',
    ]);
    expect(
      [...even.el.querySelectorAll('button')].some((b) => even.text(b) === 'Cut release'),
    ).toBe(false);
    expect(even.el.querySelector('.later')).toBeNull();
  });

  it('releases by Done with fewer than two environments: the Done issues with Cut release in the accent, no On dev, a quiet line to Settings, never a block', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES_BY_DONE) });
    const sections = [...el.querySelectorAll('section')];
    expect(sections.map((one) => text(one.querySelector('h2')))).toEqual([
      'Next release',
      'Every release',
    ]);
    const cut = [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release');
    expect(cut?.classList).toContain('wl-btn--accent');
    expect(text(sections[0]!.querySelector('.sub'))).toBe('Done since 2.3.1');
    // When each was Done, plain words: no environment to show in a hover card.
    expect([...sections[0]!.querySelectorAll('.row')].map((row) => text(row))).toEqual([
      'DSP-219 Show when the stop list was last synced 10:12',
      'DSP-226 Driver app drops the last stop after a call yesterday 15:05',
    ]);
    expect(sections[0]!.querySelectorAll('app-where-card')).toHaveLength(0);
    const later = sections[0]!.querySelector('.later');
    expect(text(later)).toBe(
      'Where each issue is shows once the project has environments in Settings › Code and environments.',
    );
    expect(later?.querySelector('a')?.getAttribute('href')).toBe('/projects/DSP/settings/code');
    expect(el.querySelector('.need')).toBeNull();
    expect(text(el)).not.toMatch(/\(\d+\)|\b\d+ issues?\b/);
  });

  it('by Done, says nothing waits since the newest release, or before the first one', async () => {
    const since = await render({ 'GET /projects/DSP/releases': ok(RELEASES_BY_DONE_EMPTY) });
    expect(since.text(since.el.querySelector('.none'))).toBe(
      'Nothing waits. No issue is Done since 2.3.1.',
    );
    expect(
      [...since.el.querySelectorAll('button')].some((b) => since.text(b) === 'Cut release'),
    ).toBe(false);
    TestBed.resetTestingModule();
    const first = await render({
      'GET /projects/DSP/releases': ok({ ...RELEASES_BY_DONE_EMPTY, releases: [] }),
    });
    expect(first.text(first.el.querySelector('.sub'))).toBe('Done, in no release yet');
    expect(first.text(first.el.querySelector('.none'))).toBe(
      'Nothing waits. No issue is Done yet.',
    );
  });

  it('by Done, cuts at once, opens the new release and says it was cut from the Done issues', async () => {
    const { el, text, show, harness } = await render({
      'GET /projects/DSP/releases': [ok(RELEASES_BY_DONE), ok(RELEASES_BY_DONE_EMPTY)],
      'POST /projects/DSP/releases': { status: 201, body: RELEASE_24_BY_DONE },
    });
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release')!.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/projects/DSP/releases/2.4');
    expect(show).toHaveBeenCalledWith('Cut 2.4 from the Done issues', 'done');
  });

  it('gives a Viewer no Cut release, and answers a refused read as a missing project', async () => {
    const viewer = await render({ 'GET /projects/DSP/releases': ok(RELEASES) }, 'Viewer');
    expect(
      [...viewer.el.querySelectorAll('button')].some((b) => viewer.text(b) === 'Cut release'),
    ).toBe(false);
    TestBed.resetTestingModule();
    const gone = await render({});
    expect(gone.text(gone.el.querySelector('h1'))).toBe('Project not found');
    TestBed.resetTestingModule();
    const refused = await render({
      'GET /projects/DSP/releases': {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
      },
    });
    expect(refused.text(refused.el.querySelector('h1'))).toBe('Project not found');
  });

  it('says what each earlier environment lacks of the next one, nearest first', async () => {
    const qa = { id: 'e0e0e0e0-0000-4000-8000-000000000009', name: 'qa', branch: 'qa' };
    const { el, text } = await render({
      'GET /projects/DSP/releases': ok({
        ...RELEASES,
        earlier: [{ environment: qa, issues: RELEASES.earlier[0]!.issues }, ...RELEASES.earlier],
      }),
    });
    expect(
      [...el.querySelectorAll('section')].slice(1, 3).map((one) => text(one.querySelector('.sub'))),
    ).toEqual(['Not on staging yet', 'Not on qa yet']);
  });

  it('cuts at once, opens the new release and says where it was cut from', async () => {
    const { el, text, show, harness, calls } = await render({
      'GET /projects/DSP/releases': [ok(RELEASES), ok(RELEASES_CUT)],
      'POST /projects/DSP/releases': { status: 201, body: RELEASE_24 },
    });
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release')!.click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({});
    expect(TestBed.inject(Router).url).toBe('/projects/DSP/releases/2.4');
    expect(show).toHaveBeenCalledWith(
      'Cut 2.4 from',
      'done',
      undefined,
      undefined,
      'release/staging',
    );
  });

  it('says a refused cut in words', async () => {
    const { el, text, show, harness } = await render({
      'GET /projects/DSP/releases': ok(RELEASES),
      'POST /projects/DSP/releases': {
        status: 409,
        body: { statusCode: 409, code: 'release_open', message: 'open' },
      },
    });
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release')!.click();
    await harness.fixture.whenStable();
    expect(show).toHaveBeenCalledWith('A release is open already: it ships first.');
  });

  it('says a cut with nothing to take in words', async () => {
    const { el, text, show, harness } = await render({
      'GET /projects/DSP/releases': ok(RELEASES),
      'POST /projects/DSP/releases': {
        status: 409,
        body: { statusCode: 409, code: 'nothing_to_cut', message: 'nothing' },
      },
    });
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Cut release')!.click();
    await harness.fixture.whenStable();
    expect(show).toHaveBeenCalledWith('Nothing waits to be cut.');
  });
});

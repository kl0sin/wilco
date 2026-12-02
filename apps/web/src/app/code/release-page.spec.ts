import { Clipboard } from '@angular/cdk/clipboard';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { fakeServer, type Reply } from '../api/testing';
import { DESCRIPTION_EDITOR } from '../issues/description-field';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ReleasePage, releaseMarkdown } from './release-page';
import {
  CODE_NOW,
  DRAFT_24,
  RELEASE_24,
  RELEASE_24_BY_DONE,
  RELEASE_24_SHIPPED,
  RELEASE_24_WRITTEN,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const BASE = '/projects/DSP/releases/2.4';

async function render(routes: Record<string, Reply | readonly Reply[]>, role = 'Member') {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const show = vi.fn();
  const copy = vi.fn<(text: string) => boolean>(() => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'projects/:key/releases/:name', component: ReleasePage },
          { path: '**', children: [] },
        ],
        withComponentInputBinding(),
      ),
      { provide: NOW, useValue: () => CODE_NOW },
      { provide: ToastService, useValue: { show } },
      { provide: Clipboard, useValue: { copy } },
      // The plain text area stands in for the editor: what the page sends is what is typed.
      { provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) },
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
  await harness.navigateByUrl(BASE);
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (words: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === words);
  return { harness, el, text, show, copy, button, calls: server.calls };
}

describe('ReleasePage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads as the issue does: the key line, the name, the state, Details, then warnings and the issues under New and Fixes', async () => {
    const { el, text } = await render({
      [`GET ${BASE}`]: ok(RELEASE_24),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
    });
    expect(text(el.querySelector('.kicker'))).toBe('Release of Dispatch');
    expect(text(el.querySelector('h1'))).toBe('2.4');
    expect(text(el.querySelector('.bar .state.open'))).toBe('Open, ships to production');
    expect(el.querySelector('.bar a')?.getAttribute('href')).toBe(RELEASE_24.compareUrl);
    expect(text(el.querySelector('.bar a'))).toBe('Compare 2.3.1…2.4');
    expect(
      [...el.querySelectorAll('dl > div')].map(
        (row) => `${text(row.querySelector('dt'))} ${text(row.querySelector('dd'))}`,
      ),
    ).toEqual([
      'Environment production',
      'Cut yesterday 16:00',
      'Cut by Maja W.',
      'From 2.3.1 a90c3f1',
      'To 9f2c1e0 on release/staging',
    ]);
    const sections = [...el.querySelectorAll('section[aria-labelledby]')];
    expect(sections.map((one) => text(one.querySelector('h2')))).toEqual([
      'Before it ships',
      'Issues',
    ]);
    expect(text(sections[0]!.querySelector('.sub'))).toBe(
      'Done, but its pull request is still open',
    );
    expect(text(sections[0]!.querySelector('.row'))).toBe(
      `DSP-219 Show when the stop list was last synced #${135} waits for Maja W.`,
    );
    expect([...sections[1]!.querySelectorAll('.sub')].map((one) => text(one))).toEqual([
      'New',
      'Fixes',
    ]);
    expect(text(sections[1]!.querySelector('.row app-where-card'))).toBe('on staging');
    expect(text(el.querySelector('app-description-card'))).toContain('No description yet.');
  });

  it('reads a release cut by Done: shipped from the start, no Compare, no Environment, From or To, its issues on no environment', async () => {
    const { el, text, button } = await render({
      [`GET ${BASE}`]: ok(RELEASE_24_BY_DONE),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
    });
    expect(text(el.querySelector('.bar .state'))).toBe('Shipped yesterday 16:00');
    expect(el.querySelector('.bar .state.open')).toBeNull();
    expect(el.querySelector('.bar a')).toBeNull();
    expect(
      [...el.querySelectorAll('dl > div')].map(
        (row) => `${text(row.querySelector('dt'))} ${text(row.querySelector('dd'))}`,
      ),
    ).toEqual(['Cut yesterday 16:00', 'Cut by Maja W.']);
    const issues = el.querySelector('section[aria-labelledby="release-issues"]')!;
    expect([...issues.querySelectorAll('.row')].map((row) => text(row))).toEqual([
      'DSP-219 Show when the stop list was last synced',
      'DSP-226 Driver app drops the last stop after a call',
    ]);
    expect(issues.querySelector('app-where-card')).toBeNull();
    expect(button('Draft from the issues')).toBeDefined();
    expect(button('Copy as Markdown')).toBeDefined();
  });

  it('drafts from the issues into the editor under the hinted line, and saves it', async () => {
    const { el, harness, button, calls, show } = await render({
      [`GET ${BASE}`]: ok(RELEASE_24),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
      [`PATCH ${BASE}`]: ok(RELEASE_24_WRITTEN),
    });
    button('Draft from the issues')!.click();
    await harness.fixture.whenStable();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    expect([area.value, area.placeholder]).toEqual([
      DRAFT_24.description,
      'One line on what it brings',
    ]);
    area.value = `Depot tablets print.\n\n${DRAFT_24.description}`;
    area.dispatchEvent(new Event('input'));
    [...el.querySelectorAll<HTMLButtonElement>('app-editor-foot button')]
      .find((b) => b.textContent?.trim().startsWith('Save'))!
      .click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      version: 3,
      description: `Depot tablets print.\n\n${DRAFT_24.description}`,
    });
    expect(show).toHaveBeenCalledWith('Saved the description of 2.4', 'done');
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('copies the description as Markdown in the click, or the draft when none is written', async () => {
    const empty = await render({
      [`GET ${BASE}`]: ok(RELEASE_24),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
    });
    empty.button('Copy as Markdown')!.click();
    expect(empty.copy).toHaveBeenCalledWith(
      releaseMarkdown('Dispatch', '2.4', DRAFT_24.description),
    );
    expect(empty.copy.mock.calls[0]![0]).toMatch(/^## Dispatch 2\.4\n\n### New\n/);
    expect(empty.show).toHaveBeenCalledWith('Copied 2.4 as Markdown', 'done');
    TestBed.resetTestingModule();
    const written = await render({ [`GET ${BASE}`]: ok(RELEASE_24_WRITTEN) });
    written.button('Copy as Markdown')!.click();
    expect(written.copy.mock.calls[0]![0]).toMatch(/^## Dispatch 2\.4\n\nDepot tablets:/);
  });

  it('once shipped, says when and what is still to settle; a Viewer reads with no Draft', async () => {
    const { el, text, button } = await render(
      { [`GET ${BASE}`]: ok(RELEASE_24_SHIPPED) },
      'Viewer',
    );
    expect(text(el.querySelector('.bar .state'))).toBe('Shipped 11:38');
    expect(text(el.querySelector('#release-warnings'))).toBe('Still to settle');
    expect(text(el.querySelector('.sub.warn'))).toBe('On production, but not Done');
    expect(text(el.querySelector('.sub.warn + .rows .row .at'))).toBe('Ready for QA');
    expect(button('Draft from the issues')).toBeUndefined();
  });

  it('answers a release it cannot read as one that does not exist, refused (403) or missing (404)', async () => {
    const missing = await render({});
    expect(missing.text(missing.el.querySelector('h1'))).toBe('Release not found');
    TestBed.resetTestingModule();
    const refused = await render({
      [`GET ${BASE}`]: {
        status: 403,
        body: { statusCode: 403, code: 'forbidden', message: 'Forbidden' },
      },
    });
    expect(refused.text(refused.el.querySelector('h1'))).toBe('Release not found');
  });

  it('gives a Viewer neither Draft nor Edit on a release with no description', async () => {
    const { el, text, button } = await render(
      { [`GET ${BASE}`]: ok(RELEASE_24), [`GET ${BASE}/draft`]: ok(DRAFT_24) },
      'Viewer',
    );
    expect(text(el.querySelector('app-description-card'))).toContain('No description yet.');
    expect(button('Draft from the issues')).toBeUndefined();
    expect(el.querySelector('[aria-label="Edit description"]')).toBeNull();
  });

  it('keeps the draft on Escape as the issue does: "Draft kept", Edit brings it back, only Cancel throws it away', async () => {
    const { el, harness, button, text } = await render({
      [`GET ${BASE}`]: ok(RELEASE_24),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
    });
    const area = () => el.querySelector('textarea') as HTMLTextAreaElement | null;
    const edit = () => el.querySelector<HTMLButtonElement>('[aria-label="Edit description"]')!;
    button('Draft from the issues')!.click();
    await harness.fixture.whenStable();
    area()!.value = `Lost words\n\n${DRAFT_24.description}`;
    area()!.dispatchEvent(new Event('input'));
    area()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await harness.fixture.whenStable();
    expect(area()).toBeNull();
    expect(text(el.querySelector('.kept'))).toBe('Draft kept');
    expect(button('Draft from the issues')).toBeUndefined();
    expect(document.activeElement).toBe(edit());
    edit().click();
    await harness.fixture.whenStable();
    expect(area()!.value).toBe(`Lost words\n\n${DRAFT_24.description}`);
    [...el.querySelectorAll<HTMLButtonElement>('app-editor-foot button')]
      .find((b) => b.textContent?.trim() === 'Cancel')!
      .click();
    await harness.fixture.whenStable();
    expect(el.querySelector('.kept')).toBeNull();
    edit().click();
    await harness.fixture.whenStable();
    expect(area()!.value).toBe('');
  });

  it('saves without the blank lines a text starts with', async () => {
    const { el, harness, calls } = await render({
      [`GET ${BASE}`]: ok(RELEASE_24),
      [`GET ${BASE}/draft`]: ok(DRAFT_24),
      [`PATCH ${BASE}`]: ok(RELEASE_24_WRITTEN),
    });
    el.querySelector<HTMLButtonElement>('[aria-label="Edit description"]')!.click();
    await harness.fixture.whenStable();
    const area = el.querySelector('textarea') as HTMLTextAreaElement;
    area.value = '\n\n  Depot tablets print.';
    area.dispatchEvent(new Event('input'));
    [...el.querySelectorAll<HTMLButtonElement>('app-editor-foot button')]
      .find((b) => b.textContent?.trim().startsWith('Save'))!
      .click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      version: 3,
      description: 'Depot tablets print.',
    });
  });
});

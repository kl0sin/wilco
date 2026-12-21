import { Clipboard } from '@angular/cdk/clipboard';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
  RELEASE_25,
  RELEASE_26,
  RELEASES,
  SUGGESTION_247,
  SUGGESTION_250,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const BASE = '/projects/DSP/releases/2.4';

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  role = 'Member',
  url = BASE,
  customerService = false,
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const show = vi.fn();
  const copy = vi.fn<(text: string) => boolean>(() => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/releases/:name', component: ReleasePage },
        { path: '**', children: [] },
      ]),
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
          projects: signal([
            { key: 'DSP', name: 'Dispatch', role, archivedAt: null, customerService },
          ]),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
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
      'Name 2.4',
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
    // An open release is a fact: no Add issues, no row menu.
    expect(sections[1]!.querySelector('button')).toBeNull();
    expect(text(sections[0]!.querySelector('.sub'))).toBe(
      'Done, but its pull request is still open',
    );
    expect(text(sections[0]!.querySelector('.row'))).toBe(
      `DSP-219 Show when the stop list was last synced #${135} waits for Maja W.`,
    );
    expect([...sections[1]!.querySelectorAll('.sub')].map((one) => text(one))).toEqual([
      'In progress',
      'Done',
    ]);
    expect(text(sections[1]!.querySelector('.row .how'))).toBe('joined on staging yesterday');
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
    ).toEqual(['Name 2.4', 'Cut yesterday 16:00', 'Cut by Maja W.']);
    const issues = el.querySelector('app-release-issues')!;
    expect([...issues.querySelectorAll('.row')].map((row) => text(row))).toEqual([
      'DSP-221 Signature pad draws off-centre on small tablets joined when Done yesterday',
      'DSP-230 Print the handover sheet from the tablet joined when Done yesterday',
      'DSP-219 Show when the stop list was last synced joined when Done yesterday',
    ]);
    expect(button('Draft from the issues')).toBeDefined();
    expect(button('Copy as Markdown')).toBeDefined();
  });

  it('says under Issues how a customer’s request joins, only with Customer Service on', async () => {
    const routes = { [`GET ${BASE}`]: ok(RELEASE_24), [`GET ${BASE}/draft`]: ok(DRAFT_24) };
    const on = await render(routes, 'Member', BASE, true);
    const line = on.el.querySelector('app-release-issues + .joins');
    expect(on.text(line)).toBe(
      'A customer’s request joins a release only when code names it or someone plans it. The work that fixes it joins as before.',
    );
    on.harness.fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const off = await render(routes);
    expect(off.el.querySelector('app-release-issues')).not.toBeNull();
    expect(off.el.querySelector('.joins')).toBeNull();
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

  it('a planned next release: Next release, the target, the share, Cut 2.5; Details with Name and Target in place, Planned by, Target set, Cut from and Ships to', async () => {
    const { el, text, button } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.5': ok(RELEASE_25),
        'GET /projects/DSP/releases/2.5/draft': ok(DRAFT_24),
      },
      'Member',
      '/projects/DSP/releases/2.5',
    );
    expect(
      [el.querySelector('.bar .state'), el.querySelector('.bar .target')].map((one) => text(one)),
    ).toEqual(['Next release', 'Target Fri 11 Dec · in 8 days']);
    expect(el.querySelector('.bar [role="img"]')?.getAttribute('aria-label')).toBe(
      '33% done, 33% in progress',
    );
    expect(button('Cut 2.5')?.className).toContain('accent');
    expect(
      [...el.querySelectorAll('dl > div')].map(
        (row) => `${text(row.querySelector('dt'))} ${text(row.querySelector('dd'))}`,
      ),
    ).toEqual([
      'Name 2.5',
      'Target Fri 11 Dec · in 8 days',
      'Planned by Anna K.',
      'Target set Mon 30 Nov',
      'Cut from staging (release/*)',
      'Ships to production',
    ]);
    expect(el.querySelectorAll('dd .value-btn').length).toBe(2);
    expect(button('Copy line for assistant')).toBeDefined();
    expect(text(el.querySelector('.why'))).toBe(
      '2.5 is cut from staging and ships when production gets it. Done issues go with it only once their code is on staging. At the cut, you choose where the rest go.',
    );
    expect(el.querySelector('.bar .wait')).toBeNull();
  });

  it('by environments with nothing on staging: “No Cut yet” where Cut would be, and a Done row not on staging says so', async () => {
    const release = {
      ...RELEASE_25,
      // Every row not on staging; only the Done one says so (the others are not done yet anyway).
      issues: RELEASE_25.issues.map((one) =>
        one.key === 'DSP-242'
          ? { ...one, where: null, unfinished: true }
          : { ...one, unfinished: true },
      ),
    };
    const { el, text, button } = await render(
      {
        'GET /projects/DSP/releases': ok({ ...RELEASES, takes: false }),
        'GET /projects/DSP/releases/2.5': ok(release),
        'GET /projects/DSP/releases/2.5/draft': ok(DRAFT_24),
      },
      'Member',
      '/projects/DSP/releases/2.5',
    );
    expect(button('Cut 2.5')).toBeUndefined();
    expect(text(el.querySelector('.bar .wait'))).toBe('No Cut yet: nothing in 2.5 is on staging.');
    const row = [...el.querySelectorAll('app-release-issues li')].find((li) =>
      text(li).includes('DSP-242'),
    );
    expect(text(row?.querySelector('.how'))).toMatch(/ · not on staging$/);
    expect(text(row?.querySelector('.how b'))).toBe('not on staging');
    expect(release.issues.some((one) => one.group !== 'done')).toBe(true);
    expect(el.querySelectorAll('app-release-issues .how b')).toHaveLength(
      release.issues.filter((one) => one.group === 'done').length,
    );
  });

  it('shows the code’s suggestions with their evidence, a weak one marked; Move and Keep each described by its issue; the plan stands', async () => {
    const { el, text, calls, harness } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.5': ok(RELEASE_25),
        'GET /projects/DSP/releases/2.5/draft': ok(DRAFT_24),
        [`POST /projects/DSP/release-suggestions/${SUGGESTION_247.id}`]: ok({
          suggestion: { ...SUGGESTION_247, answer: 'move' },
          move: '019aa0c0-0000-7000-8000-0000000000aa',
        }),
      },
      'Member',
      '/projects/DSP/releases/2.5',
    );
    const section = el.querySelector('section[aria-labelledby="release-suggestions"]')!;
    expect(text(section.querySelector('.head .small'))).toBe(
      'The plan stands until a person moves it.',
    );
    const [strong, weak] = [...section.querySelectorAll('app-release-suggestion')];
    expect(text(strong!.querySelector('.say'))).toBe(
      'Planned for 2.6, but its code is on staging. Cutting 2.5 takes the code, not the issue.',
    );
    expect(
      [...strong!.querySelectorAll('[aria-label="How wilco matched it"] li')].map((li) => text(li)),
    ).toEqual([
      'feature/dsp-247-driver-breaks branch: the key in its name',
      `#${141} pull request from that branch: merged into main Mon 14:10 by Jan S.`,
      `9f2c1e0 commit on staging: “(#${141})” in its message, so it carries #${141}`,
    ]);
    // Its code came to staging by a cut from main: the commit that named it on dev, quoted.
    expect(
      [...weak!.querySelectorAll('[aria-label="How wilco matched it"] li')].map((li) => text(li)),
    ).toEqual([
      '3b7d0e4 commit on dev, now on staging: the key in its message: “Tidy the stop list, prepares DSP-250”',
    ]);
    expect(text(weak!.querySelector('.weak'))).toBe(
      'No branch or pull request names it, and it is still To do. This may be a stray reference.',
    );
    const move = [...strong!.querySelectorAll('button')];
    expect(move.map((one) => text(one))).toEqual(['Move to 2.5', 'Keep in 2.6']);
    const described = el.querySelector(`#${move[0]!.getAttribute('aria-describedby')}`);
    expect(text(described)).toBe('DSP-247 Show a driver’s breaks on the route');
    move[0]!.click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ answer: 'move' });
  });

  it('after a suggestion’s Move, focus goes to the next entry’s first button, not the page body', async () => {
    const after = { ...RELEASE_25, suggestions: [SUGGESTION_250] };
    const { el, harness } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.5': [ok(RELEASE_25), ok(after)],
        'GET /projects/DSP/releases/2.5/draft': ok(DRAFT_24),
        [`POST /projects/DSP/release-suggestions/${SUGGESTION_247.id}`]: ok({
          suggestion: { ...SUGGESTION_247, answer: 'move' },
          move: '019aa0c0-0000-7000-8000-0000000000aa',
        }),
      },
      'Member',
      '/projects/DSP/releases/2.5',
    );
    const first = el.querySelector<HTMLButtonElement>('app-release-suggestion button')!;
    first.focus();
    first.click();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
    const entries = [...el.querySelectorAll('app-release-suggestion')];
    expect(entries).toHaveLength(1);
    expect(document.activeElement).toBe(entries[0]!.querySelector('button'));
  });

  it('a later release: Planned, rows grouped with how each came in, a row’s menu, the kept line', async () => {
    const { el, text } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.6': ok(RELEASE_26),
        'GET /projects/DSP/releases/2.6/draft': ok(DRAFT_24),
      },
      'Member',
      '/projects/DSP/releases/2.6',
    );
    expect(text(el.querySelector('.bar .state'))).toBe('Planned');
    const issues = el.querySelector('app-release-issues')!;
    expect([...issues.querySelectorAll('.sub')].map((one) => text(one))).toEqual([
      'Not started',
      'In progress',
    ]);
    expect([...issues.querySelectorAll('.how')].map((one) => text(one))).toEqual([
      'planned',
      'planned · on staging',
      'planned · on staging',
    ]);
    expect(issues.querySelector('.row .more')?.getAttribute('aria-label')).toBe('More for DSP-251');
    expect(text(issues.querySelector('.decided'))).toBe(
      'DSP-252 stays in 2.6: kept by Anna K., though its code is on staging.',
    );
    expect(el.querySelector('button.accent, [class*="accent"]')).toBeNull();
  });

  it('a row’s menu moves an issue to another planned release or takes it out, each with a toast whose Undo names the request', async () => {
    const MOVE = '019aa0c0-0000-7000-8000-0000000000aa';
    const { el, show, calls, harness } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.6': ok(RELEASE_26),
        'GET /projects/DSP/releases/2.6/draft': ok(DRAFT_24),
        'PUT /projects/DSP/release-issues': ok({ moved: ['DSP-251'], stayed: [], move: MOVE }),
        'POST /projects/DSP/undo': ok({}),
      },
      'Member',
      '/projects/DSP/releases/2.6',
    );
    const open = async () => {
      el.querySelector<HTMLButtonElement>('[aria-label="More for DSP-251"]')!.click();
      await harness.fixture.whenStable();
      return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    };
    const items = await open();
    expect(items.map((one) => one.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Move to 2.5 Fri 11 Dec',
      'Move to 2.7 no target yet',
      'Take out of 2.6',
    ]);
    items[2]!.click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      release: null,
      keys: ['DSP-251'],
    });
    const [words, tone, , action] = show.mock.calls.at(-1)!;
    expect([words, tone, action.label]).toEqual([
      'Took DSP-251 out of 2.6. It stays out until someone plans it.',
      'done',
      'Undo',
    ]);
    action.run();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(calls.find((call) => call.path === '/projects/DSP/undo')?.body).toEqual({
      key: 'DSP-251',
      move: MOVE,
    });
  });

  it('a row taken out leaves focus on the next row’s More, and the adder’s Escape on Add issues', async () => {
    const without = {
      ...RELEASE_26,
      issues: RELEASE_26.issues.filter((one) => one.key !== 'DSP-251'),
    };
    const { el, harness, button } = await render(
      {
        'GET /projects/DSP/releases': ok(RELEASES),
        'GET /projects/DSP/releases/2.6': [ok(RELEASE_26), ok(without)],
        'GET /projects/DSP/releases/2.6/draft': ok(DRAFT_24),
        'PUT /projects/DSP/release-issues': ok({
          moved: ['DSP-251'],
          stayed: [],
          move: '019aa0c0-0000-7000-8000-0000000000aa',
        }),
      },
      'Member',
      '/projects/DSP/releases/2.6',
    );
    const more = el.querySelector<HTMLButtonElement>('[aria-label="More for DSP-251"]')!;
    more.focus();
    more.click();
    await harness.fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].at(-1)!.click();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
    expect(el.querySelector('[aria-label="More for DSP-251"]')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('.row .more'));

    const add = button('Add issues')!;
    add.click();
    await harness.fixture.whenStable();
    const find = el.querySelector<HTMLInputElement>('.find input')!;
    expect(document.activeElement).toBe(find);
    find.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await harness.fixture.whenStable();
    expect(el.querySelector('.find input')).toBeNull();
    expect(document.activeElement).toBe(add);
  });
});

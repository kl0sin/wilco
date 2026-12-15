import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdeaHealth, Me, PersonRef, StatusUpdate } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { IdeaPageState } from './idea-page-state';
import { IDEA_PEOPLE, ideaState, pageBoard } from './page-testing';
import { UpdateStream } from './update-stream';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const meAs = (person: PersonRef): Me => ({
  ...PIOTR,
  user: { ...PIOTR.user, id: person.id, name: person.name, email: 'someone@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
});
const uid = (n: number) => `019aa0c0-0000-7000-8000-${String(7000 + n).padStart(12, '0')}`;
const TITLE = 'Drivers can work a whole shift without signal';

/** A status update of IDEA-3 as `GET /issues/IDEA-3/updates` answers it. */
function update(
  n: number,
  author: PersonRef,
  health: IdeaHealth,
  body: string,
  day: string,
  extra: Partial<StatusUpdate> = {},
): StatusUpdate {
  return {
    id: uid(n),
    issueKey: 'IDEA-3',
    author,
    occurredAt: `${day}T09:00:00.000Z`,
    via: 'web',
    clientName: null,
    body,
    version: 1,
    editedAt: null,
    deleted: null,
    health,
    ...extra,
  };
}

const { jan, olek, anna, maja } = IDEA_PEOPLE;
/** Newest first: On track (from At risk), At risk (edited; from On track, past the deleted one), Olek's deleted one, Anna's first On track. */
const STREAM: StatusUpdate[] = [
  update(
    1,
    jan,
    'on_track',
    'Tunnel test passed at the Northgate depot; car parks are next week.',
    '2026-11-24',
  ),
  update(2, jan, 'at_risk', 'Photos pile up when the queue **stalls**.', '2026-11-17', {
    editedAt: '2026-11-18T09:00:00.000Z',
    version: 2,
  }),
  update(3, olek, 'off_track', '', '2026-11-10', {
    deleted: { at: '2026-11-11T09:00:00.000Z', by: olek, via: 'web', clientName: null },
  }),
  update(4, anna, 'on_track', '', '2026-11-03'),
];

interface Options {
  me?: PersonRef;
  admin?: boolean;
  onBoard?: boolean;
  /** What the board's read says of the person (`you.onBoard`); the page's word (`onBoard`) by default. */
  boardSays?: boolean;
  mayPost?: boolean;
  pages?: Reply[];
  routes?: Record<string, Reply | readonly Reply[]>;
}

async function render({
  me = jan,
  admin = false,
  onBoard = true,
  boardSays = onBoard,
  mayPost = onBoard,
  pages = [ok({ items: STREAM, nextCursor: null })],
  routes = {},
}: Options = {}) {
  const server = fakeServer({
    'GET /issues/IDEA-3/updates?limit=20': pages,
    'GET /ideas/IDEA-3': ok(ideaState(3)),
    'GET /ideas': ok(pageBoard({ you: { onBoard: boardSays, admin } })),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      // Provided by the issue's container on the page (issue preview design, call 15).
      IdeaPageState,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(meAs(me)) } },
      // Friday 27 November 2026, 10:00 (plan call 8).
      { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(IdeaPageState).open('IDEA-3');
  const fixture = TestBed.createComponent(UpdateStream);
  fixture.componentRef.setInput('key', 'IDEA-3');
  fixture.componentRef.setInput('title', TITLE);
  fixture.componentRef.setInput('latest', ideaState(3).latestUpdate);
  fixture.componentRef.setInput('mayPost', mayPost);
  fixture.componentRef.setInput('onBoard', onBoard);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(el.querySelectorAll('ol.ups > li').length).toBeGreaterThan(0));
  const rows = () => [...el.querySelectorAll<HTMLElement>('ol.ups > li')];
  const toasts = TestBed.inject(ToastService);
  const field = () => el.querySelector<HTMLTextAreaElement>('app-update-composer textarea');
  return { fixture, el, server, rows, toasts, field };
}

async function type(field: HTMLTextAreaElement, words: string): Promise<void> {
  field.value = words;
  field.dispatchEvent(new Event('input'));
}
const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
const menuItems = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) =>
    tidy(item.textContent),
  );
async function choose(row: HTMLElement, fixture: { whenStable(): Promise<unknown> }, name: string) {
  row.querySelector<HTMLButtonElement>('button.more')!.click();
  await fixture.whenStable();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (each) => tidy(each.textContent) === name,
  )!;
  item.click();
  await fixture.whenStable();
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('UpdateStream (ideas plan, task 4.3)', () => {
  it('draws the stream newest first: the health in its column with "from …" where it changed, the face, name, day, "edited", the sentence as plain text, a deleted update as its one line', async () => {
    const { rows } = await render();
    const [first, second, gone, last] = rows();
    expect(tidy(first!.querySelector('.health')!.textContent)).toBe('On track from At risk');
    expect(tidy(first!.querySelector('.head')!.textContent)).toContain('Jan S.');
    expect(tidy(first!.querySelector('.head')!.textContent)).toContain('Tue 24 Nov');
    expect(first!.querySelector('app-face')).not.toBeNull();
    expect(tidy(first!.querySelector('.say')!.textContent)).toBe(
      'Tunnel test passed at the Northgate depot; car parks are next week.',
    );
    // The course past a deleted update: At risk came after Anna's On track.
    expect(tidy(second!.querySelector('.health')!.textContent)).toBe('At risk from On track');
    expect(tidy(second!.querySelector('.head')!.textContent)).toContain('edited');
    // Plain text, never Markdown.
    expect(second!.querySelector('.say strong')).toBeNull();
    expect(tidy(second!.querySelector('.say')!.textContent)).toBe(
      'Photos pile up when the queue **stalls**.',
    );
    expect(gone!.classList).toContain('gone');
    expect(tidy(gone!.textContent)).toContain('Olek B. deleted an update');
    expect(gone!.querySelector('.health')).toBeNull();
    // The first update has nothing before it; a health alone reads as one.
    expect(tidy(last!.querySelector('.health')!.textContent)).toBe('On track');
    expect(tidy(last!.querySelector('.say')!.textContent)).toBe('Set to On track');
  });

  it('heads the card with the composer signed with your face for people on the board, without taking the caret on load', async () => {
    const { el, field } = await render();
    const compose = el.querySelector('.compose')!;
    expect(compose).not.toBeNull();
    expect(compose.querySelector('app-face')).not.toBeNull();
    expect(compose.compareDocumentPosition(el.querySelector('ol.ups')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(field()).not.toBeNull();
    expect(document.activeElement).not.toBe(field());
    // On the page the composer is always open: no Cancel.
    expect(compose.querySelector('button.cancel')).toBeNull();
  });

  it('draws no composer and no menu for a reader, nor a composer on an idea that takes none', async () => {
    const reader = await render({ me: IDEA_PEOPLE.ewa, onBoard: false });
    expect(reader.el.querySelector('app-update-composer')).toBeNull();
    expect(reader.el.querySelector('button.more')).toBeNull();
    document.body.innerHTML = '';
    TestBed.resetTestingModule();
    const done = await render({ mayPost: false });
    expect(done.el.querySelector('app-update-composer')).toBeNull();
    // The writer still has the row's menu on an idea that takes no new update.
    expect(done.el.querySelector('ol.ups > li button.more')).not.toBeNull();
  });

  // Integration 4, point (c): "on the board" has one source, the page's (its canUpdate()); the board's read still says on the board on an archived board or for an Admin reading a deleted idea, and must not bring the menus back.
  it('takes "on the board" from the page alone: no menu where the page says not, whatever the board’s read says', async () => {
    const { el } = await render({ onBoard: false, boardSays: true });
    expect([el.querySelector('app-update-composer'), el.querySelector('button.more')]).toEqual([
      null,
      null,
    ]);
  });

  // Ideas review 4: the empty line is an answer, so it waits for the updates to come.
  it('draws nothing in the stream until the updates answer, then says it is empty', async () => {
    const server = fakeServer({
      'GET /issues/IDEA-3/updates?limit=20': ok({ items: [], nextCursor: null }),
      'GET /ideas/IDEA-3': ok(ideaState(3)),
      'GET /ideas': ok(pageBoard({ you: { onBoard: true, admin: false } })),
    });
    let release: (() => void) | undefined;
    const held = new Promise<void>((done) => (release = done));
    let asked = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/updates')) {
        asked = true;
        await held;
      }
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Provided by the issue's container on the page (issue preview design, call 15).
        IdeaPageState,
        { provide: SessionClient, useValue: { me: () => Promise.resolve(meAs(jan)) } },
        { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
      ],
    });
    await TestBed.inject(SessionStore).load();
    await TestBed.inject(IdeaPageState).open('IDEA-3');
    const fixture = TestBed.createComponent(UpdateStream);
    fixture.componentRef.setInput('key', 'IDEA-3');
    fixture.componentRef.setInput('title', TITLE);
    fixture.componentRef.setInput('latest', null);
    fixture.componentRef.setInput('mayPost', true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(asked).toBe(true));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('ol.ups > li')).toBeNull();
    release?.();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(tidy(el.querySelector('ol.ups > li.none')?.textContent)).toContain(
        'Nobody has posted an update.',
      );
    });
  });

  it('says the stream is empty in words', async () => {
    const { rows } = await render({ pages: [ok({ items: [], nextCursor: null })] });
    expect(tidy(rows()[0]!.textContent)).toBe(
      'Nobody has posted an update. The first one sets the health the list shows.',
    );
  });

  it('posts from the composer: the update leads the stream, the header is read again, the field is empty with the caret in it, the toast takes it back', async () => {
    const posted = update(9, jan, 'at_risk', 'Car park two has no signal at all.', '2026-11-27');
    const { el, server, rows, toasts, field, fixture } = await render({
      routes: {
        'POST /issues/IDEA-3/updates': { status: 201, body: posted },
        [`DELETE /comments/${uid(9)}`]: { status: 204 },
      },
    });
    el.querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!.click();
    await fixture.whenStable();
    await type(field()!, 'Car park two has no signal at all.');
    press(field()!, 'Enter');
    // Kept by the page state until its toast, so a preview's walk or close waits for it (review of issue preview delivery 4b).
    expect(TestBed.inject(IdeaPageState).busy()).toBe(true);
    await vi.waitFor(() => expect(rows()).toHaveLength(5));
    const post = server.calls.find((call) => call.method === 'POST')!;
    expect(post.path).toBe('/issues/IDEA-3/updates');
    expect(post.body).toMatchObject({
      health: 'at_risk',
      body: 'Car park two has no signal at all.',
    });
    expect((post.body as { id: string }).id).toMatch(/^[0-9a-f-]{36}$/);
    expect(tidy(rows()[0]!.querySelector('.say')!.textContent)).toBe(
      'Car park two has no signal at all.',
    );
    expect(tidy(rows()[0]!.querySelector('.health')!.textContent)).toBe('At risk from On track');
    expect(server.calls.filter((call) => call.path === '/ideas/IDEA-3')).toHaveLength(2);
    await vi.waitFor(() => expect(document.activeElement).toBe(field()));
    expect(field()!.value).toBe('');
    expect(toasts.current()?.text).toBe(`Posted on “${TITLE}”`);
    expect(toasts.current()?.action?.label).toBe('Undo');
    expect(TestBed.inject(IdeaPageState).busy()).toBe(false);
    toasts.current()!.action!.run();
    // Undo goes as it runs, so it cannot be pressed twice (ideas review 4).
    expect(toasts.current()?.action).toBeUndefined();
    await vi.waitFor(() =>
      expect(
        server.calls.some(
          (call) => call.method === 'DELETE' && call.path === `/comments/${uid(9)}`,
        ),
      ).toBe(true),
    );
    await vi.waitFor(() => expect(rows()[0]!.classList).toContain('gone'));
    expect(tidy(rows()[0]!.textContent)).toContain('Jan S. deleted an update');
    await vi.waitFor(() => expect(document.activeElement).toBe(field()));
  });

  it('says a health alone in the toast, and keeps the text and the reason when the post is refused', async () => {
    const { el, server, toasts, field, fixture } = await render({
      routes: {
        'POST /issues/IDEA-3/updates': [
          { status: 403, body: { statusCode: 403, code: 'forbidden', message: 'No' } },
          { status: 201, body: update(9, jan, 'off_track', '', '2026-11-27') },
        ],
      },
    });
    await type(field()!, 'Kept');
    el.querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[2]!.click();
    await fixture.whenStable();
    press(field()!, 'Enter');
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('app-update-composer .why')?.textContent)).toBe(
        'Only people on the board post updates. Anyone on it can add you.',
      ),
    );
    expect(field()!.value).toBe('Kept');
    await type(field()!, '');
    press(field()!, 'Enter');
    await vi.waitFor(() => expect(toasts.current()?.text).toBe(`Set to Off track on “${TITLE}”`));
    expect(server.calls.filter((call) => call.method === 'POST')).toHaveLength(2);
  });

  it('shows 20 a page with Show more, focus on the first row that came', async () => {
    const more = Array.from({ length: 3 }, (_, i) =>
      update(20 + i, maja, 'on_track', `Older ${i}`, '2026-10-01'),
    );
    const { el, rows, fixture } = await render({
      pages: [ok({ items: STREAM, nextCursor: 'c1' })],
      routes: {
        'GET /issues/IDEA-3/updates?limit=20&cursor=c1': ok({ items: more, nextCursor: null }),
      },
    });
    const button = el.querySelector<HTMLButtonElement>('app-entries-foot button')!;
    expect(tidy(button.textContent)).toBe('Show more');
    button.click();
    await vi.waitFor(() => expect(rows()).toHaveLength(7));
    await fixture.whenStable();
    expect(el.querySelector('app-entries-foot')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(rows()[4]));
  });

  it('gives a row its menu by rights: Edit, Copy link and Delete… to its writer, Copy link to others on the board, Delete… to an Admin of Ideas', async () => {
    const writer = await render();
    writer.rows()[0]!.querySelector<HTMLButtonElement>('button.more')!.click();
    await writer.fixture.whenStable();
    expect(menuItems()).toEqual(['Edit', 'Copy link', 'Delete…']);
    document.body.innerHTML = '';
    TestBed.resetTestingModule();
    const other = await render({ me: maja });
    other.rows()[0]!.querySelector<HTMLButtonElement>('button.more')!.click();
    await other.fixture.whenStable();
    expect(menuItems()).toEqual(['Copy link']);
    document.body.innerHTML = '';
    TestBed.resetTestingModule();
    const admin = await render({ me: anna, admin: true });
    admin.rows()[0]!.querySelector<HTMLButtonElement>('button.more')!.click();
    await admin.fixture.whenStable();
    expect(menuItems()).toEqual(['Copy link', 'Delete…']);
    // A deleted update has no menu.
    expect(admin.rows()[2]!.querySelector('button.more')).toBeNull();
  });

  it('edits in place in a plain field: Enter saves with the version, Escape cancels, focus back on the row’s menu', async () => {
    const saved = {
      ...STREAM[0]!,
      body: 'Tunnel test passed; car parks on Monday.',
      version: 2,
      editedAt: '2026-11-27T09:30:00.000Z',
    };
    const { rows, server, fixture } = await render({
      routes: { [`PATCH /comments/${uid(1)}`]: ok(saved) },
    });
    await choose(rows()[0]!, fixture, 'Edit');
    const edit = () => rows()[0]!.querySelector<HTMLTextAreaElement>('textarea.edit');
    await vi.waitFor(() => expect(document.activeElement).toBe(edit()));
    expect(edit()!.value).toBe(STREAM[0]!.body);
    // Never the comment editor.
    expect(rows()[0]!.querySelector('app-comment-form, app-markdown-editor')).toBeNull();
    press(edit()!, 'Escape');
    await fixture.whenStable();
    expect(edit()).toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(rows()[0]!.querySelector('button.more')),
    );
    await choose(rows()[0]!, fixture, 'Edit');
    await vi.waitFor(() => expect(edit()).not.toBeNull());
    edit()!.value = 'Tunnel test passed; car parks on Monday.';
    edit()!.dispatchEvent(new Event('input'));
    press(edit()!, 'Enter');
    await vi.waitFor(() => expect(edit()).toBeNull());
    expect(server.calls.find((call) => call.method === 'PATCH')!.body).toEqual({
      body: 'Tunnel test passed; car parks on Monday.',
      version: 1,
    });
    expect(tidy(rows()[0]!.querySelector('.say')!.textContent)).toBe(
      'Tunnel test passed; car parks on Monday.',
    );
    expect(tidy(rows()[0]!.querySelector('.head')!.textContent)).toContain('edited');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(rows()[0]!.querySelector('button.more')),
    );
  });

  it('says a mention in an update as "@" and its name, never its id, and keeps it through an edit', async () => {
    const said = `Waiting on [@Olek B.](mention:user/${olek.id}) for the depot photos.`;
    const mentioned = update(1, jan, 'at_risk', said, '2026-11-24');
    const saved = { ...mentioned, body: `${said} Today.`, version: 2 };
    const { el, rows, server, fixture } = await render({
      pages: [ok({ items: [mentioned], nextCursor: null })],
      routes: { [`PATCH /comments/${uid(1)}`]: ok(saved) },
    });
    expect(tidy(rows()[0]!.querySelector('.say')!.textContent)).toBe(
      'Waiting on @Olek B. for the depot photos.',
    );
    await choose(rows()[0]!, fixture, 'Edit');
    const edit = () => rows()[0]!.querySelector<HTMLTextAreaElement>('textarea.edit');
    await vi.waitFor(() => expect(document.activeElement).toBe(edit()));
    expect([edit()!.value, el.innerHTML.includes(olek.id)]).toEqual([
      'Waiting on @Olek B. for the depot photos.',
      false,
    ]);
    edit()!.value = `${edit()!.value} Today.`;
    edit()!.dispatchEvent(new Event('input'));
    press(edit()!, 'Enter');
    await vi.waitFor(() => expect(edit()).toBeNull());
    expect(server.calls.find((call) => call.method === 'PATCH')!.body).toEqual({
      body: `${said} Today.`,
      version: 1,
    });
    expect(el.innerHTML.includes(olek.id)).toBe(false);
  });

  it('leaves a newer toast of the same words (a second post’s, with its Undo) when the take-back answers (review 2026-12-12)', async () => {
    const posted = update(9, jan, 'at_risk', 'Car park two has no signal at all.', '2026-11-27');
    const { toasts, field, fixture } = await render({
      routes: {
        'POST /issues/IDEA-3/updates': { status: 201, body: posted },
        [`DELETE /comments/${uid(9)}`]: { status: 204 },
      },
    });
    document
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    await fixture.whenStable();
    await type(field()!, 'Car park two has no signal at all.');
    press(field()!, 'Enter');
    await vi.waitFor(() => expect(toasts.current()?.action?.label).toBe('Undo'));
    const words = toasts.current()!.text;
    toasts.current()!.action!.run();
    const undo = { label: 'Undo', run: () => undefined };
    toasts.show(words, 'done', undefined, undo);
    await fixture.whenStable();
    await fixture.whenStable();
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([words, undo]);
  });

  it('still says “Taken back.” when the session was read again while the take-back was on its way (live-guard review 2026-12-12)', async () => {
    const posted = update(9, jan, 'at_risk', 'Car park two has no signal at all.', '2026-11-27');
    const { toasts, field, fixture } = await render({
      routes: {
        'POST /issues/IDEA-3/updates': { status: 201, body: posted },
        [`DELETE /comments/${uid(9)}`]: { status: 204 },
      },
    });
    let answer = () => undefined as void;
    const held = new Promise<void>((done) => (answer = done));
    const served = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (init?.method === 'DELETE') await held;
      return served(input, init);
    });
    document
      .querySelectorAll<HTMLInputElement>('app-update-composer input[type="radio"]')[1]!
      .click();
    await fixture.whenStable();
    await type(field()!, 'Car park two has no signal at all.');
    press(field()!, 'Enter');
    await vi.waitFor(() => expect(toasts.current()?.action?.label).toBe('Undo'));
    toasts.current()!.action!.run();
    // A read of /me (the window's focus) builds the same person again as a new object.
    await TestBed.inject(SessionStore).refresh();
    answer();
    await vi.waitFor(() => expect(toasts.current()?.text).toBe('Taken back.'));
  });

  it('deletes after the app’s question, leaving the line; the board and the header are read again', async () => {
    const { rows, server, fixture } = await render({
      routes: { [`DELETE /comments/${uid(1)}`]: { status: 204 } },
    });
    await choose(rows()[0]!, fixture, 'Delete…');
    const button = () =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (each) => tidy(each.textContent) === 'Delete update',
      );
    await vi.waitFor(() => expect(button()).toBeDefined());
    button()!.click();
    await vi.waitFor(() => expect(rows()[0]!.classList).toContain('gone'));
    expect(tidy(rows()[0]!.textContent)).toContain('Jan S. deleted an update');
    expect(server.calls.filter((call) => call.path === '/ideas')).toHaveLength(2);
    expect(server.calls.filter((call) => call.path === '/ideas/IDEA-3')).toHaveLength(2);
    await vi.waitFor(() => expect(document.activeElement).toBe(rows()[0]));
  });

  it('focusComposer() and the page state’s focusComposer() put the caret in the composer', async () => {
    const { fixture, field } = await render();
    (document.activeElement as HTMLElement | null)?.blur();
    fixture.componentInstance.focusComposer();
    expect(document.activeElement).toBe(field());
    field()!.blur();
    TestBed.inject(IdeaPageState).focusComposer();
    expect(document.activeElement).toBe(field());
  });
});

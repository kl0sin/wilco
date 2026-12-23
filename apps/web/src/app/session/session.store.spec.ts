import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me } from '@wilco/contracts';
import { readRecentIssues, rememberIssue } from '../commands/recent-issues';
import { readRecent, rememberRecent } from '../shell/recent-projects';
import { keepDraft, readDraft } from './drafts';
import { remoteImages } from './remote-images';
import { SessionClient } from './session.client';
import { SessionStore } from './session.store';
import { ANNA, PIOTR } from './testing';

function setup(me: Me | null | 'customer' | 'error' = ANNA) {
  const client = {
    me: vi.fn(() => Promise.resolve(me)),
    signOut: vi.fn(() => Promise.resolve(true)),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: SessionClient, useValue: client }],
  });
  return { client, store: TestBed.inject(SessionStore), router: TestBed.inject(Router) };
}

describe('SessionStore', () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  it('has nobody before it has asked', () => {
    const { store } = setup();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'loading',
      null,
      null,
      [],
    ]);
  });
  it.each([
    [null, 'signedOut'],
    ['error', 'error'],
  ] as const)('tells nobody from an error: %s is %s', async (me, status) => {
    const { store } = setup(me);
    await store.load();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      status,
      null,
      null,
      [],
    ]);
  });
  it('takes a customer’s session for nobody, and says it is a customer’s (portal_only)', async () => {
    const { store } = setup('customer');
    await store.load();
    expect([store.status(), store.person(), store.customer()]).toEqual(['signedOut', null, true]);
  });
  it('signs the tab out after a refused stream only when the server says nobody is signed in (review 2026-12-11)', async () => {
    const { client, store, router } = setup();
    const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    client.me.mockResolvedValueOnce('error');
    await store.endedIfGone();
    expect(store.status()).toBe('ready');
    expect(go).not.toHaveBeenCalled();
    client.me.mockResolvedValueOnce(null);
    await store.endedIfGone();
    expect([store.status(), store.person()]).toEqual(['signedOut', null]);
    expect(go).toHaveBeenCalledWith('/sign-in?returnUrl=%2F');
  });
  it('loads the person, their role and their rules once, and again on refresh', async () => {
    const { client, store } = setup();
    await Promise.all([store.load(), store.load()]);
    await store.load();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'ready',
      ANNA.user,
      'Owner',
      ANNA.rules,
    ]);
    expect(client.me).toHaveBeenCalledTimes(1);
    await store.refresh();
    expect(client.me).toHaveBeenCalledTimes(2);
  });
  it('reads the session again on focus with one request at a time, and keeps it only once an assistant has connected', async () => {
    const { client, store } = setup({ ...ANNA, assistantConnected: false });
    await store.load();
    const before = store.me();
    // Two focuses at once: one request.
    await Promise.all([store.recheck(), store.recheck()]);
    expect(client.me).toHaveBeenCalledTimes(2);
    // Still not connected: the session is left as it was, so nothing that reads it starts again.
    expect(store.me()).toBe(before);
    client.me.mockResolvedValue({ ...ANNA, assistantConnected: true });
    await store.recheck();
    expect(store.me()?.assistantConnected).toBe(true);
    // Another person's session, an error or no session never replace it.
    for (const answer of [{ ...PIOTR, assistantConnected: true }, 'error', null] as const) {
      client.me.mockResolvedValue(answer);
      await store.recheck();
      expect([store.status(), store.person()]).toEqual(['ready', ANNA.user]);
    }
  });
  it('signs out, forgets the person and goes to the sign-in page', async () => {
    const { client, store, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    expect(await store.signOut()).toBe(true);
    expect(client.signOut).toHaveBeenCalledOnce();
    expect([store.status(), store.person(), store.role(), store.rules()]).toEqual([
      'signedOut',
      null,
      null,
      [],
    ]);
    expect(navigate).toHaveBeenCalledWith('/sign-in');
  });
  it('forgets the recent issues and projects (their titles) and the boards’ lanes at a confirmed sign-out, and only then', async () => {
    const { client, store, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    const id = ANNA.user.id;
    rememberIssue(id, {
      key: 'DSP-1',
      title: 'Bay 7 pad is short',
      status: { name: 'To do', color: 'grey', category: 'todo' },
    });
    rememberRecent('DSP', id);
    // The lanes a person's boards drew (minors round 2, review B1).
    const lanes = `wilco.board-lanes:${id}:DSP`;
    localStorage.setItem(lanes, '4');
    client.signOut.mockResolvedValueOnce(false);
    await store.signOut();
    const kept = [readRecentIssues(id).length, readRecent(id), localStorage.getItem(lanes)];
    await store.signOut();
    expect([
      kept,
      [readRecentIssues(id).length, readRecent(id), localStorage.getItem(lanes)],
    ]).toEqual([
      [1, ['DSP'], '4'],
      [0, [], null],
    ]);
  });
  it('keeps the person when the server did not confirm the sign-out', async () => {
    const { client, store, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    client.signOut.mockResolvedValue(false);
    await store.load();
    expect(await store.signOut()).toBe(false);
    expect([store.status(), store.person()]).toEqual(['ready', ANNA.user]);
    expect(navigate).not.toHaveBeenCalled();
  });
  it('keeps the answer of the last refresh started, whatever order the answers come in', async () => {
    const { client, store } = setup();
    const answers: ((me: Me | null | 'error') => void)[] = [];
    client.me.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const first = store.refresh();
    const second = store.refresh();
    answers[1]?.(ANNA);
    await second;
    answers[0]?.('error');
    await first;
    expect([store.status(), store.person()]).toEqual(['ready', ANNA.user]);
  });
  it('does not bring the person back when a refresh answers after the sign-out', async () => {
    const { client, store, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    let answer: (me: Me | null | 'error') => void = () => undefined;
    client.me.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const late = store.refresh();
    await store.signOut();
    answer(ANNA);
    await late;
    expect([store.status(), store.person()]).toEqual(['signedOut', null]);
  });
  it('says what the rules allow, without their conditions, and nothing for nobody', async () => {
    const { client, store } = setup();
    expect(store.can('read', 'Project')).toBe(false);
    await store.load();
    expect([
      store.can('create', 'Project'),
      store.can('transition', 'Issue'),
      store.can('delete', 'Issue'),
    ]).toEqual([true, true, false]);
    client.me.mockResolvedValue(PIOTR);
    await store.refresh();
    expect([
      store.can('create', 'Project'),
      store.can('read', 'Project'),
      store.can('update', 'Issue'),
    ]).toEqual([false, true, true]);
  });
  it('lets load() wait for a refresh that started before the first answer came', async () => {
    const { client, store } = setup();
    const answers: ((me: Me) => void)[] = [];
    client.me.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    let loaded = false;
    const load = store.load().then(() => {
      loaded = true;
    });
    const refresh = store.refresh();
    answers[0]?.(ANNA);
    await new Promise((resolve) => setTimeout(resolve));
    expect([loaded, store.status()]).toEqual([false, 'loading']);
    answers[1]?.(PIOTR);
    await Promise.all([load, refresh]);
    expect([store.status(), store.role()]).toEqual(['ready', 'Member']);
  });
  it("keeps a person's drafts while the session ends, and drops them on sign-out or for another person", async () => {
    const { client, store, router } = setup();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.load();
    keepDraft(ANNA.user.id, 'FLT-2', 'Anna wrote');
    client.me.mockResolvedValue(null);
    await store.refresh();
    client.me.mockResolvedValue(ANNA);
    await store.refresh();
    expect(readDraft(ANNA.user.id, 'FLT-2')).toBe('Anna wrote');
    client.me.mockResolvedValue(PIOTR);
    await store.refresh();
    expect(readDraft(ANNA.user.id, 'FLT-2')).toBeNull();
    keepDraft(PIOTR.user.id, 'FLT-2', 'Piotr wrote');
    await store.signOut();
    expect(readDraft(PIOTR.user.id, 'FLT-2')).toBeNull();
  });
  it('tells the drawings whether the install lets pictures from other hosts load', async () => {
    const { client, store } = setup({ ...ANNA, remoteImages: true });
    await store.load();
    const on = remoteImages();
    client.me.mockResolvedValue(ANNA);
    await store.refresh();
    expect([on, remoteImages()]).toEqual([true, false]);
  });
  it('knows the Ideas board the person reads by its key alone, and none before the answer, for nobody or with no board', async () => {
    const { client, store } = setup({
      ...PIOTR,
      ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
    });
    expect(store.ideasBoard()).toBeNull();
    await store.load();
    expect(store.ideasBoard()).toEqual({ key: 'IDEA', onBoard: true, archived: false });
    client.me.mockResolvedValue(PIOTR);
    await store.refresh();
    expect(store.ideasBoard()).toBeNull();
    client.me.mockResolvedValue(null);
    await store.refresh();
    expect(store.ideasBoard()).toBeNull();
  });
});

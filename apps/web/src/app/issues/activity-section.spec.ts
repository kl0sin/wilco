import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ActivityItem, ActivityShow, Comment } from '@wilco/contracts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { fakeClock } from '../ui/atoms/testing';
import { By } from '@angular/platform-browser';
import { ActivitySection, type ComposerState } from './activity-section';
import type { CommentWriting } from './activity-list';
import { CommentEntry } from './comment-entry';
import { FLEET, PLAIN_DESCRIPTION } from './testing';

type HistoryEntry = Extract<ActivityItem, { type: 'change' }>;
const created: HistoryEntry = {
  type: 'change',
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:15:00.000Z',
  actor: { id: '019aa0c0-0000-7000-8000-000000000101', name: 'Anna K.', image: null },
  via: 'web',
  clientName: null,
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};

const comment = (n: number, occurredAt: string, extra: Partial<Comment> = {}): ActivityItem => ({
  type: 'comment',
  id: `019aa0c0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
  issueKey: 'DSP-14',
  author: created.actor!,
  occurredAt,
  via: 'web',
  clientName: null,
  body: '1. first\n2. second',
  version: 1,
  editedAt: null,
  deleted: null,
  health: null,
  ...extra,
});

async function render(
  hasMore: boolean,
  entries: ActivityItem[] = [created],
  show: ActivityShow = 'changes',
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(ActivitySection);
  fixture.componentRef.setInput('items', entries);
  fixture.componentRef.setInput('show', show);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('hasMore', hasMore);
  const more = vi.fn();
  fixture.componentInstance.more.subscribe(more);
  const shows: ActivityShow[] = [];
  fixture.componentInstance.showChange.subscribe((choice) => shows.push(choice));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const earlier = () =>
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Show earlier changes');
  return { fixture, el, text, more, earlier, shows };
}

describe('ActivitySection', () => {
  it('ends a request’s stream with the message as sent, folding the portal’s own rows into it; under Changes they stay (review I3)', async () => {
    const lena = { id: '019aa0c0-0000-7000-8000-000000000911', name: 'Lena P.', image: null };
    const file = {
      id: '019aa0c0-0000-7000-8000-000000000921',
      name: 'scan.png',
      kind: 'image',
      size: 2048,
    };
    const raised: HistoryEntry = {
      ...created,
      requestId: '019aa0c0-0000-7000-8000-000000000690',
      actor: lena,
      via: 'portal',
      changes: [
        ...created.changes,
        {
          kind: 'attachment_added',
          field: null,
          oldId: null,
          newId: file.id,
          oldDisplay: null,
          newDisplay: 'scan.png',
        },
      ],
    };
    const { fixture, el, text } = await render(
      false,
      [comment(1, '2026-11-10T10:00:00.000Z'), raised],
      'everything',
    );
    fixture.componentRef.setInput('request', {
      number: 14,
      requester: lena,
      company: {
        id: '019aa0c0-0000-7000-8000-000000000990',
        name: 'Northwind Logistics',
        mark: 'Northwind',
      },
      title: 'Gate 3 scanner offline',
      message: 'It shows nothing since this morning.',
      emailed: [lena],
      seenBy: [lena],
      files: [file],
      sentAt: raised.occurredAt,
      follows: null,
      clock: null,
      waitingSince: raised.occurredAt,
      firstReplyDueAt: null,
      firstRepliedAt: null,
      firstReplyMinutes: null,
      firstReplyTargetMinutes: null,
      solveDueAt: null,
      dayMinutes: 480,
      live: true,
    });
    await fixture.whenStable();
    expect(text(el.querySelector('.first-entry .as-sent'))).toBe('As sent: Gate 3 scanner offline');
    // The portal's "created" and its file are said by the first entry, not twice.
    expect(el.textContent).not.toContain('created this issue');
    expect(el.querySelectorAll('.wl-entries:not(.first-entry) > li')).toHaveLength(1);
    fixture.componentRef.setInput('show', 'changes');
    await fixture.whenStable();
    expect(el.querySelector('.first-entry')).toBeNull();
    expect(el.textContent).toContain('scan.png');
  });

  it('shows the heading, the lead and the list', async () => {
    const { el, text } = await render(false);
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('.head + p')),
      el.querySelector('.head + p')?.classList.contains('wl-lead'),
      el.querySelectorAll('ol[aria-label="Activity"] li').length,
      el.querySelector('.card'),
      el.querySelector('ol')?.closest('.wl-card') !== null,
    ]).toEqual([
      'Activity',
      'Every change is kept with who made it, when and how.',
      false,
      1,
      null,
      true,
    ]);
  });

  it('offers Show earlier changes inside the card only while there are more, without a number', async () => {
    const more = await render(true);
    const button = more.earlier();
    expect([
      !!button?.closest('.box'),
      button?.closest('ol'),
      button?.classList.contains('wl-link'),
      /\d/.test(more.text(button) ?? ''),
    ]).toEqual([true, null, true, false]);
    const done = await render(false);
    expect(done.earlier()).toBeUndefined();
  });

  it('emits more once per press', async () => {
    const { earlier, more } = await render(true);
    earlier()?.click();
    earlier()?.click();
    expect(more.mock.calls.length).toBe(2);
  });

  it('draws no empty card for a history without entries', async () => {
    const { el } = await render(false, []);
    expect([el.querySelector('h2') !== null, el.querySelector('.box')]).toEqual([true, null]);
  });

  it('says politely that earlier changes are loading once the wait lasts, and nothing for a quick answer', async () => {
    const { fixture } = await render(true);
    const said = () => document.getElementById('wl-announcer')?.textContent ?? '';
    const elapse = fakeClock(fixture);
    fixture.componentRef.setInput('loading', true);
    await elapse(BUSY_DELAY_MS - 1);
    fixture.componentRef.setInput('loading', false);
    await elapse(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS);
    expect(said()).not.toBe('Loading earlier changes…');
    fixture.componentRef.setInput('loading', true);
    await elapse(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS - 1);
    expect(said()).not.toBe('Loading earlier changes…');
    await elapse(1);
    expect(said()).toBe('Loading earlier changes…');
  });

  it('finds the row of an entry by its place, for focus', async () => {
    const second = { ...created, requestId: '019aa0c0-0000-7000-8000-000000000601' };
    const { fixture, el } = await render(false, [created, second]);
    const section = fixture.componentInstance;
    expect([section.row(1) === el.querySelectorAll('ol > li')[1], section.row(2)]).toEqual([
      true,
      null,
    ]);
  });

  it('finds the shown row of an entry when order moves fold (plan decision 40)', async () => {
    const move = (n: number, minute: number): HistoryEntry => ({
      ...created,
      requestId: `019aa0c0-0000-7000-8000-00000000063${n}`,
      occurredAt: `2026-11-20T09:0${minute}:00.000Z`,
      changes: [
        {
          kind: 'field_changed',
          field: 'rank',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: `after FLT-${n}`,
        },
      ],
    });
    // Shown: move 3 (holding 2 and 1), then created. A page that arrived at index 1 or 2 starts inside the fold.
    const { fixture, el } = await render(false, [move(3, 3), move(2, 2), move(1, 1), created]);
    const rows = [...el.querySelectorAll('ol > li')];
    const section = fixture.componentInstance;
    expect([rows.length, section.row(1) === rows[1], section.row(3) === rows[1]]).toEqual([
      2,
      true,
      true,
    ]);
  });

  it('offers the filter as three toggles in a group named Show, beside the heading, one pressed', async () => {
    const { el, text } = await render(false, [created], 'comments');
    const group = el.querySelector('[role="group"]');
    const buttons = [...(group?.querySelectorAll('button') ?? [])];
    expect([
      group?.getAttribute('aria-label'),
      group?.classList.contains('wl-segmented'),
      group?.parentElement === el.querySelector('h2')?.parentElement,
      buttons.map((button) => [text(button), button.getAttribute('aria-pressed')]),
    ]).toEqual([
      'Show',
      true,
      true,
      [
        ['Everything', 'false'],
        ['Comments', 'true'],
        ['Changes', 'false'],
      ],
    ]);
  });

  it('asks for another filter on a click, keeps focus on the pressed button, and asks nothing for the one shown', async () => {
    const { el, fixture, shows } = await render(false, [created], 'everything');
    const button = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('[role="group"] button')].find(
        (each) => each.textContent?.trim() === name,
      )!;
    button('Comments').focus();
    button('Comments').click();
    button('Everything').click();
    await fixture.whenStable();
    expect([shows, document.activeElement === button('Comments')]).toEqual([['comments'], true]);
  });

  it('marks the list busy while another filter’s page is on its way', async () => {
    const { el, fixture } = await render(false);
    expect(el.querySelector('ol.wl-entries')?.closest('[aria-busy="true"]')).toBeNull();
    fixture.componentRef.setInput('switching', true);
    await fixture.whenStable();
    expect(el.querySelector('.box')?.getAttribute('aria-busy')).toBe('true');
  });

  it.each([
    ['everything', 'Show earlier comments and changes', 'Loading earlier comments and changes…'],
    ['comments', 'Show earlier comments', 'Loading earlier comments…'],
    ['changes', 'Show earlier changes', 'Loading earlier changes…'],
  ] as const)('words the foot by the filter: %s', async (show, words, busy) => {
    const { el, fixture, text } = await render(true, [created], show);
    const foot = el.querySelector('app-entries-foot');
    const before = text(foot);
    const elapse = fakeClock(fixture);
    fixture.componentRef.setInput('loading', true);
    await elapse(BUSY_DELAY_MS + ANNOUNCE_DELAY_MS);
    expect([before, document.getElementById('wl-announcer')?.textContent]).toEqual([words, busy]);
  });

  it('draws no card under Comments on an issue without comments (plan decision 9)', async () => {
    const { el } = await render(false, [], 'comments');
    expect([el.querySelector('[role="group"]') !== null, el.querySelector('.box')]).toEqual([
      true,
      null,
    ]);
  });

  it('clips the card without making it a scroll container', async () => {
    const { el } = await render(false);
    expect(getComputedStyle(el.querySelector('.box')!).overflow).toBe('clip');
  });

  it('finds the row of an entry when a comment stands between folded moves, never a list inside a comment', async () => {
    const move = (n: number, minute: number): ActivityItem => ({
      ...created,
      requestId: `019aa0c0-0000-7000-8000-00000000064${n}`,
      occurredAt: `2026-11-20T09:0${minute}:00.000Z`,
      changes: [
        {
          kind: 'field_changed',
          field: 'rank',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: `after FLT-${n}`,
        },
      ],
    });
    // Shown: the comment (its body a numbered list), move 3 (holding 2), move 1, created.
    const { fixture, el } = await render(
      false,
      [
        comment(1, '2026-11-20T09:05:00.000Z'),
        move(3, 3),
        move(2, 2),
        comment(2, '2026-11-20T09:01:30.000Z'),
        move(1, 1),
        created,
      ],
      'everything',
    );
    const rows = [...el.querySelectorAll('ol.wl-entries > li')];
    const section = fixture.componentInstance;
    expect([
      rows.length,
      section.row(0) === rows[0],
      section.row(1) === rows[1],
      section.row(2) === rows[2], // move 2 folded: the first row shown from there on, the comment
      section.row(4) === rows[3],
    ]).toEqual([5, true, true, true, true]);
  });
});

describe('ActivitySection, writing (comments plan Task 3.8)', () => {
  const ME = created.actor!;
  const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000102', name: 'Piotr', image: null };
  const composer = (extra: Partial<ComposerState> = {}): ComposerState => ({
    person: ME,
    may: 'write',
    projectName: 'Dispatch',
    open: false,
    draft: '',
    restored: false,
    sending: false,
    status: null,
    readOnly: false,
    ...extra,
  });
  const writing = (extra: Partial<CommentWriting> = {}): CommentWriting => ({
    me: ME.id,
    mayWork: true,
    admin: false,
    editing: null,
    editText: '',
    editBusy: false,
    editStatus: null,
    editReadOnly: false,
    editRestored: false,
    deleting: null,
    ...extra,
  });
  const mine = comment(1, '2026-11-20T09:05:00.000Z');
  const theirs = comment(2, '2026-11-20T09:04:00.000Z', { author: PIOTR });

  async function write(
    entries: ActivityItem[],
    state: ComposerState | null = composer(),
    rules: CommentWriting = writing(),
    show: ActivityShow = 'everything',
  ) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        PLAIN_DESCRIPTION,
      ],
    });
    const fixture = TestBed.createComponent(ActivitySection);
    fixture.componentRef.setInput('items', entries);
    fixture.componentRef.setInput('show', show);
    fixture.componentRef.setInput('statuses', FLEET.statuses);
    fixture.componentRef.setInput('composer', state);
    fixture.componentRef.setInput('writing', rules);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const entry = (id: string) =>
      fixture.debugElement
        .queryAll(By.directive(CommentEntry))
        .map((each) => each.componentInstance as CommentEntry)
        .find((each) => each.comment().id === id)!;
    return { fixture, el, entry, section: fixture.componentInstance };
  }

  it('draws the composer as the card’s first row, above the list, with the hairline while the list has a row', async () => {
    const { el } = await write([mine, created]);
    const box = el.querySelector('.box');
    expect([
      [...(box?.children ?? [])].map((child) => child.tagName.toLowerCase()),
      el.querySelector('app-comment-composer')?.classList.contains('divided'),
    ]).toEqual([['app-comment-composer', 'div'], true]);
  });

  it('always draws the card when there is a composer: under Comments with none, the composer asking for the first one and "No comments yet."', async () => {
    const { el } = await write([], composer(), writing(), 'comments');
    expect([
      [...(el.querySelector('.box')?.children ?? [])].map((child) => child.tagName.toLowerCase()),
      el.querySelector('app-comment-composer')?.classList.contains('divided'),
      el.querySelectorAll('ol.wl-entries > li').length,
      el.querySelector('app-entries-foot'),
      el.querySelector('app-comment-composer .write')?.textContent?.trim(),
      el.querySelector('.rows > .none')?.textContent?.trim(),
    ]).toEqual([
      ['app-comment-composer', 'div'],
      false,
      0,
      null,
      'Write the first comment',
      'No comments yet.',
    ]);
  });

  it('asks for the first comment only while all of the stream is drawn and none is a comment', async () => {
    const changes = await write([created], composer(), writing(), 'changes');
    const first = await write([created]);
    const later = await write([mine, created]);
    const unknown = await write([created]);
    unknown.fixture.componentRef.setInput('hasMore', true);
    await unknown.fixture.whenStable();
    const words = (el: HTMLElement) =>
      el.querySelector('app-comment-composer .write')?.textContent?.trim();
    expect([
      words(first.el),
      words(later.el),
      words(unknown.el),
      // Changes never holds a comment: it tells nothing, so the field keeps its usual words.
      words(changes.el),
      first.el.querySelector('.none'),
    ]).toEqual([
      'Write the first comment',
      'Write a comment',
      'Write a comment',
      'Write a comment',
      null,
    ]);
  });

  it('shows the read-only line in the composer’s place for a Viewer and an archived project', async () => {
    const viewer = await write([created], composer({ may: 'viewer' }));
    const archived = await write([created], composer({ may: 'archived' }));
    const line = (el: HTMLElement) =>
      el.querySelector('app-comment-composer p')?.textContent?.trim();
    expect([line(viewer.el), line(archived.el)]).toEqual([
      'You can read Dispatch. Members can comment.',
      'Dispatch is archived. Its comments can be read, not changed.',
    ]);
  });

  describe('leads the rows when the composer opens and closes (comments design, composer variant A)', () => {
    /** jsdom lays nothing out: the first row stands 64 px under the card's top with the field closed, 196 px with the form open, and each further row 50 px lower. */
    function layout(): string[] {
      const seen: string[] = [];
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const box = this.closest('.box');
        const open = !!box?.querySelector('app-comment-form');
        const at = box ? [...box.querySelectorAll('ol.wl-entries > li')].indexOf(this) : -1;
        if (at === 0) seen.push(open ? 'open' : 'closed');
        return new DOMRect(0, at < 0 ? 0 : (open ? 196 : 64) + 50 * at, 600, at < 0 ? 0 : 50);
      });
      return seen;
    }
    /** Every style the element wore, in order (a style set and cleared in one task leaves no trace in the DOM). */
    function worn(node: Element): () => string[] {
      const styles: string[] = [];
      const keep = (records: MutationRecord[]) =>
        styles.push(...records.map((record) => record.oldValue ?? ''));
      const watch = new MutationObserver(keep);
      watch.observe(node, { attributeFilter: ['style'], attributeOldValue: true });
      return () => {
        keep(watch.takeRecords());
        return [...styles, node.getAttribute('style') ?? ''];
      };
    }
    const card = (el: HTMLElement) => el.querySelector<HTMLElement>('.box')!;
    const rows = (el: HTMLElement) => el.querySelector<HTMLElement>('.rows')!;
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('opening: measures the rows before the form is drawn, moves them back 132 px and lets them slide down', async () => {
      const { el, fixture } = await write([mine, created]);
      const seen = layout();
      const styles = worn(rows(el));
      el.querySelector<HTMLButtonElement>('app-comment-composer button.write')?.click();
      fixture.componentRef.setInput('composer', composer({ open: true }));
      await fixture.whenStable();
      const all = styles();
      expect([
        seen[0],
        all.some((style) => style.includes('translateY(-132px)')),
        all.at(-1)?.includes('transition: transform'),
        card(el).classList.contains('flying'),
      ]).toEqual(['closed', true, true, true]);
    });

    it('closing: leads the rows up 132 px while the card keeps its height for the flight', async () => {
      const { el, fixture } = await write([mine, created], composer({ open: true }));
      layout();
      const styles = worn(rows(el));
      fixture.componentRef.setInput('composer', composer());
      await fixture.whenStable();
      expect([
        styles().some((style) => style.includes('translateY(132px)')),
        card(el).style.minHeight !== '',
        card(el).classList.contains('flying'),
      ]).toEqual([true, true, true]);
    });

    it('stays still for a draft restored on load, and under reduced motion', async () => {
      layout();
      const restored = await write([mine, created]);
      restored.fixture.componentRef.setInput('composer', composer({ open: true, restored: true }));
      await restored.fixture.whenStable();
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
      const reduced = await write([mine, created]);
      reduced.el.querySelector<HTMLButtonElement>('app-comment-composer button.write')?.click();
      reduced.fixture.componentRef.setInput('composer', composer({ open: true }));
      await reduced.fixture.whenStable();
      expect([
        card(restored.el).classList.contains('flying'),
        rows(restored.el).getAttribute('style'),
        card(reduced.el).classList.contains('flying'),
        rows(reduced.el).getAttribute('style'),
      ]).toEqual([false, null, false, null]);
    });
  });

  it('passes the composer’s asks up', async () => {
    const { el, fixture, section } = await write([created]);
    const asked: string[] = [];
    section.compose.subscribe(() => asked.push('open'));
    el.querySelector<HTMLButtonElement>('app-comment-composer button')?.click();
    fixture.componentRef.setInput('composer', composer({ open: true, draft: 'Seen at the depot' }));
    await fixture.whenStable();
    section.composeTyped.subscribe((text) => asked.push(`typed ${text}`));
    section.composeSend.subscribe(() => asked.push('send'));
    section.composeCancel.subscribe(() => asked.push('cancel'));
    section.composeEscape.subscribe(() => asked.push('escape'));
    const area = el.querySelector<HTMLTextAreaElement>('app-comment-composer textarea')!;
    area.value = 'Seen at the depot twice';
    area.dispatchEvent(new Event('input'));
    area.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
    );
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(asked).toEqual(['open', 'typed Seen at the depot twice', 'send', 'escape']);
  });

  it.each([
    ['the writer who may work', writing(), mine, [true, true]],
    ['another Member', writing(), theirs, [false, false]],
    ['an Admin on another’s', writing({ admin: true }), theirs, [false, true]],
    ['an Admin on their own', writing({ admin: true }), mine, [true, true]],
    ['the writer who may no longer work', writing({ mayWork: false }), mine, [false, false]],
  ] as const)(
    'offers Edit and Delete by the rules (plan decision 27): %s',
    async (_, rules, shown, may) => {
      const { entry } = await write([shown], composer(), rules);
      expect([
        entry(shown.type === 'comment' ? shown.id : '').mayEdit(),
        entry(shown.type === 'comment' ? shown.id : '').mayDelete(),
      ]).toEqual(may);
    },
  );

  it('puts the open edit in its row with what was typed, locks Edit on the others, and passes its asks up', async () => {
    const id = mine.type === 'comment' ? mine.id : '';
    const other = theirs.type === 'comment' ? theirs.id : '';
    const { el, fixture, entry, section } = await write(
      [mine, theirs],
      composer(),
      writing({ editing: id, editText: 'Changed at the depot', editStatus: 'Not saved.' }),
    );
    const asked: string[] = [];
    section.editTyped.subscribe((text) => asked.push(`typed ${text}`));
    section.editSave.subscribe(() => asked.push('save'));
    section.editCancel.subscribe(() => asked.push('cancel'));
    section.editEscape.subscribe(() => asked.push('escape'));
    const area = el.querySelector<HTMLTextAreaElement>(`#comment-${id} textarea`)!;
    const before = [
      area.value,
      entry(id).editing(),
      entry(other).editing(),
      entry(other).editLocked(),
      entry(id).editStatus(),
    ];
    area.value = 'Changed at the depot again';
    area.dispatchEvent(new Event('input'));
    area.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
    );
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect([before, asked, section.entry(id) === entry(id)]).toEqual([
      ['Changed at the depot', true, false, true, 'Not saved.'],
      ['typed Changed at the depot again', 'save', 'escape'],
      true,
    ]);
  });

  it('holds the row whose delete is on its way, and passes Edit and Delete up with the id', async () => {
    const id = mine.type === 'comment' ? mine.id : '';
    const { entry, section } = await write([mine], composer(), writing({ deleting: id }));
    const asked: string[] = [];
    section.edit.subscribe((each) => asked.push(`edit ${each}`));
    section.remove.subscribe((each) => asked.push(`remove ${each}`));
    entry(id).edit.emit(id);
    entry(id).remove.emit(id);
    expect([entry(id).deleting(), asked]).toEqual([true, [`edit ${id}`, `remove ${id}`]]);
  });
});

describe('ActivitySection in a frame: the newest three (issue preview plan, task 2b.4)', () => {
  const five = [1, 2, 3, 4, 5].map((n) => comment(n, `2026-11-2${9 - n}T09:00:00.000Z`));

  async function three(entries: ActivityItem[], hasMore = false, editing: string | null = null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        PLAIN_DESCRIPTION,
      ],
    });
    const fixture = TestBed.createComponent(ActivitySection);
    fixture.componentRef.setInput('items', entries);
    fixture.componentRef.setInput('show', 'everything');
    fixture.componentRef.setInput('statuses', FLEET.statuses);
    fixture.componentRef.setInput('hasMore', hasMore);
    fixture.componentRef.setInput('limit', 3);
    fixture.componentRef.setInput('foot', { key: 'DSP-14' });
    if (editing)
      fixture.componentRef.setInput('writing', {
        me: created.actor!.id,
        mayWork: true,
        admin: false,
        editing,
        editText: 'x',
        editBusy: false,
        editStatus: null,
        editReadOnly: false,
        editRestored: false,
        deleting: null,
      } satisfies CommentWriting);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const foot = () => el.querySelector<HTMLAnchorElement>('.to-page a');
    return { el, foot, rows: () => el.querySelectorAll('ol.wl-entries > li').length };
  }

  it('draws the newest three and, with more in the stream, the sentence that leads to the page in place of Show earlier, with no number', async () => {
    const { el, foot, rows } = await three(five);
    expect([
      rows(),
      foot()?.textContent?.trim(),
      foot()?.getAttribute('href'),
      foot()?.hasAttribute('data-to-page'),
      el.querySelector('app-entries-foot'),
      /\d/.test(foot()?.textContent?.replace('DSP-14', '') ?? ''),
    ]).toEqual([3, "Earlier entries are on DSP-14's page.", '/issues/DSP-14', true, null, false]);
  });

  it('leads to the page when the server has more, though three or fewer are read; no sentence when all are in sight', async () => {
    expect((await three(five.slice(0, 2), true)).foot() !== null).toBe(true);
    const all = await three(five.slice(0, 3));
    expect([all.rows(), all.foot()]).toEqual([3, null]);
  });

  it('counts a run of order moves as the one row it folds into', async () => {
    const move = (n: number): ActivityItem => ({
      ...created,
      requestId: `019aa0c0-0000-7000-8000-00000000070${n}`,
      occurredAt: `2026-11-27T08:0${n}:00.000Z`,
      changes: [
        {
          kind: 'field_changed',
          field: 'rank',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: 'after DSP-2',
        },
      ],
    });
    const { rows } = await three([
      five[0]!,
      move(3),
      move(2),
      move(1),
      five[1]!,
      five[2]!,
      five[3]!,
    ]);
    expect(rows()).toBe(3);
  });

  it('keeps an edit left open further down in sight, so its field is never hidden', async () => {
    const { rows } = await three(five, false, five[4]!.type === 'comment' ? five[4]!.id : null);
    expect(rows()).toBe(5);
  });
});

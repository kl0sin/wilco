import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import type { IdeaRow as Row } from '@wilco/contracts';
import { fyAct, fyItem, FY_PIOTR } from '../for-you/testing';
import { FOOT_LINES } from '../session/for-you.client';
import { declared } from '../ui/atoms/testing';
import { ADD_BOARD_OPTIONS } from '../issues/add-options';
import { Select } from '../ui/molecules/select';
import { IdeaActs } from './idea-acts';
import { IdeaRow } from './idea-row';
import {
  IDEA_FIELDS,
  IDEA_PEOPLE,
  NO_SHARE,
  ROW_COLUMNS,
  STAGES,
  ideaNumbered,
  ideasBoard,
} from './testing';

/** Friday 27 November 2026, 10:00 in the browser's zone (ideas plan, call 8). */
const CLOCK = new Date(2026, 10, 27, 10, 0);

async function render(
  idea: Row,
  { onBoard = true, columns = ROW_COLUMNS, fields = ideasBoard().fields } = {},
) {
  vi.useFakeTimers({ now: CLOCK, toFake: ['Date'] });
  const fixture = TestBed.createComponent(IdeaRow);
  const opened: string[] = [];
  fixture.componentInstance.opened.subscribe((key) => opened.push(key));
  fixture.componentRef.setInput('idea', idea);
  fixture.componentRef.setInput('columns', columns);
  fixture.componentRef.setInput('fields', fields);
  fixture.componentRef.setInput('statuses', ideasBoard().statuses);
  fixture.componentRef.setInput('onBoard', onBoard);
  fixture.componentRef.setInput('now', new Date());
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const words = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  return { fixture, el, words, opened };
}

const updated = (n: number, change: Partial<NonNullable<Row['latestUpdate']>>): Row => {
  const idea = ideaNumbered(n);
  return { ...idea, latestUpdate: { ...idea.latestUpdate!, ...change } };
};

describe('IdeaRow: the foot line (For you plan, task 5.2)', () => {
  const lines = (opened: boolean) =>
    signal(
      new Map([
        [
          'IDEA-3',
          fyItem(
            'IDEA-3',
            'Drivers can work a whole shift without signal',
            [
              fyAct('health', FY_PIOTR, new Date(2026, 10, 27, 8, 15).toISOString(), {
                health: 'at_risk',
              }),
            ],
            { opened },
          ),
        ],
      ]),
    );

  it('says what needs the person under the owner’s line, in the words of every view, the phrase strong', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: FOOT_LINES, useValue: lines(false) }],
    });
    const { el, words } = await render(ideaNumbered(3));
    expect(words('.idea .foot')).toBe('Set it to At risk · Piotr · 08:15');
    expect(el.querySelector('.idea .foot b')?.textContent).toBe('Set it to At risk');
    expect(el.querySelector('.idea .foot app-face')).not.toBeNull();
    const foot = el.querySelector('.idea .foot');
    expect(el.querySelector('.facts')?.compareDocumentPosition(foot!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('draws none for what was opened, or without the page’s lines', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: FOOT_LINES, useValue: lines(true) }] });
    expect((await render(ideaNumbered(3))).el.querySelector('.foot')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(ideaNumbered(3))).el.querySelector('.foot')).toBeNull();
  });
});

describe('IdeaRow', () => {
  it('draws the idea on the left: the title as a link to the idea, the pitch, then the owner, Impact and Effort in their slots', async () => {
    const { el, words } = await render(ideaNumbered(3));
    const title = el.querySelector<HTMLAnchorElement>('.idea a.title');
    expect([
      title?.textContent?.trim(),
      title?.getAttribute('href'),
      words('.idea .pitch'),
      words('.facts .owner'),
      [...el.querySelectorAll('.facts .scale app-scale-ticks .sr')].map((n) => n.textContent),
      el.querySelector('.idea .stage'),
    ]).toEqual([
      'Drivers can work a whole shift without signal',
      '/issues/IDEA-3',
      'The driver app keeps the day’s stops, photos and signatures, and sends them the moment signal is back.',
      'Jan S.',
      ['Impact: very high', 'Effort: high'],
      null,
    ]);
  });

  it('draws the state on the right: the health, the share with “from”, the signature and the sentence, and no Update (delivery 3)', async () => {
    const { el, words } = await render(ideaNumbered(3));
    const from = el.querySelector('.state .from');
    expect([
      words('.state app-health'),
      el.querySelector('.state .bar .done')?.getAttribute('style'),
      words('.state .pct'),
      from?.textContent?.trim(),
      from?.getAttribute('title'),
      words('.state .who'),
      words('.state .day'),
      words('.state .say'),
      el.textContent?.includes('Update'),
    ]).toEqual([
      'On track',
      'inline-size: 37%;',
      '37% done',
      'from 27% a week ago',
      'Of the work attached today, 27% was done a week ago.',
      'Jan S.',
      'Tue 24 Nov',
      'Tunnel test passed at the Northgate depot; car parks are next week.',
      false,
    ]);
  });

  it('names the title link for a screen reader with the idea’s whole state, as the design writes it', async () => {
    const { el } = await render(ideaNumbered(3));
    expect(el.querySelector('a.title')?.getAttribute('aria-label')).toBe(
      'Drivers can work a whole shift without signal. On track, 37% done, from 27% a week ago. Jan S., Tue 24 Nov: Tunnel test passed at the Northgate depot; car parks are next week.',
    );
  });

  it('says “from” only above 0 and below today’s share', async () => {
    const equal = await render(ideaNumbered(9));
    expect([equal.words('.state .pct'), equal.el.querySelector('.state .from')]).toEqual([
      '16% done',
      null,
    ]);
    TestBed.resetTestingModule();
    const none = await render({
      ...ideaNumbered(3),
      delivery: { ...ideaNumbered(3).delivery, doneWeekAgo: 0 },
    });
    expect([none.words('.state .pct'), none.el.querySelector('.state .from')]).toEqual([
      '37% done',
      null,
    ]);
  });

  it('reads a health alone as “Set to Off track”, signed', async () => {
    const { words } = await render(updated(9, { body: '' }));
    expect([words('.state app-health'), words('.state .who'), words('.state .say')]).toEqual([
      'Off track',
      'Maja W.',
      'Set to Off track',
    ]);
  });

  it('says a mention in the latest update as "@" and its name, never its id', async () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    const { el, words } = await render(
      updated(9, { body: `Waiting on [@Anna K.](mention:user/${id}).` }),
    );
    expect([words('.state .say'), el.innerHTML.includes(id)]).toEqual([
      'Waiting on @Anna K..',
      false,
    ]);
  });

  it('says Today, Yesterday and “edited” in the signature', async () => {
    const today = await render(updated(3, { occurredAt: '2026-11-27T08:00:00.000Z' }));
    expect(today.words('.state .day')).toBe('Today');
    TestBed.resetTestingModule();
    const yesterday = await render(
      updated(3, { occurredAt: '2026-11-26T09:30:00.000Z', editedAt: '2026-11-26T10:00:00.000Z' }),
    );
    expect([yesterday.words('.state .day'), yesterday.words('.state .edited')]).toEqual([
      'Yesterday',
      'edited',
    ]);
  });

  it('with no update yet: “No update yet” at the health’s place, “Raised by …” as the signature, the stage as a quiet fourth line', async () => {
    const { el, words } = await render(ideaNumbered(21));
    expect([
      words('.state app-health'),
      el.querySelector('.state app-health svg'),
      words('.state .raised'),
      el.querySelector('.state .say'),
      words('.idea .stage'),
    ]).toEqual([
      'No update yet',
      null,
      'Raised by Olek B., Fri 13 Nov',
      null,
      'New, waiting to be looked at',
    ]);
  });

  it('with no delivery draws no share, except “Nothing attached yet” while the idea is being built', async () => {
    const worked = await render(ideaNumbered(15));
    expect(worked.el.querySelector('.state .share')).toBeNull();
    TestBed.resetTestingModule();
    const built = await render({ ...ideaNumbered(24), delivery: NO_SHARE });
    expect(built.words('.state .share')).toBe('Nothing attached yet');
  });

  it('says “Not started” for an attached set with nothing begun and “Started” with work in progress and none done', async () => {
    const empty = await render(ideaNumbered(12));
    expect([empty.words('.state .share'), empty.el.querySelector('.state .bar')]).toEqual([
      'Not started',
      null,
    ]);
    TestBed.resetTestingModule();
    const started = await render(ideaNumbered(24));
    expect([
      started.words('.state .pct'),
      started.el.querySelector('.state .bar .done')?.getAttribute('style'),
    ]).toEqual(['Started', 'inline-size: 0%;']);
  });

  it('draws a shipped idea with its one mark (no second check for “Delivered”, which says no more than Shipped) and its note signed by whoever moved it', async () => {
    const { el, words } = await render(ideaNumbered(5));
    expect([
      words('.state app-health'),
      el.querySelector('.state .share'),
      el.querySelectorAll('.state app-status-glyph').length,
      words('.state .who'),
      words('.state .day'),
      words('.state .say'),
      el.querySelector('.idea .stage'),
    ]).toEqual([
      'Shipped',
      null,
      1,
      'Tom R.',
      'Thu 12 Nov',
      'Live at every depot since 12 November; the spreadsheet is retired.',
      null,
    ]);
    expect(el.querySelector('a.title')?.getAttribute('aria-label')).not.toContain('Delivered');
  });

  it('keeps a shipped idea’s share where it says more than Shipped: work attached and not all done', async () => {
    const { words } = await render({
      ...ideaNumbered(5),
      delivery: { attached: true, empty: false, done: 80, inProgress: 20, doneWeekAgo: 0 },
    });
    expect([words('.state app-health'), words('.state .pct')]).toEqual(['Shipped', '80% done']);
  });

  it('draws a declined idea as “Not doing” with no share and the reason signed', async () => {
    const { el, words } = await render({
      ...ideaNumbered(11),
      delivery: { attached: true, empty: false, done: 20, inProgress: 0, doneWeekAgo: 0 },
    });
    expect([
      words('.state app-health'),
      el.querySelector('.state .share'),
      words('.state .who'),
      words('.state .say'),
      el.querySelector('.idea .stage'),
    ]).toEqual([
      'Not doing',
      null,
      'Anna K.',
      'Every customer we asked takes the digital note; printers at five depots would cost more than they save.',
      null,
    ]);
  });

  it('cuts a long title and a long pitch at two lines, and the sentence too, never the signature', async () => {
    const long: Row = {
      ...ideaNumbered(3),
      title: 'Drivers can work a whole shift without signal '.repeat(6).trim().slice(0, 255),
      pitch: 'The driver app keeps the day’s stops. '.repeat(8).trim(),
    };
    const { el } = await render(long);
    expect([
      declared(el.querySelector('a.title')!, '-webkit-line-clamp'),
      declared(el.querySelector('.pitch')!, '-webkit-line-clamp'),
      declared(el.querySelector('.say')!, '-webkit-line-clamp'),
      declared(el.querySelector('.signature')!, 'white-space'),
    ]).toEqual(['2', '2', '2', 'nowrap']);
  });

  it('names the empty shown fields at the end of the facts line for people on the board, drawn only on hover or focus, and not for a reader', async () => {
    const bare: Row = { ...ideaNumbered(38), customValues: {} };
    const member = await render(bare);
    const empty = [...member.el.querySelectorAll('.facts .empty')];
    expect([
      empty.map((node) => node.textContent?.trim()),
      declared(empty[0]!, 'display'),
      member.el.querySelector('.facts .owner'),
    ]).toEqual([['Impact', 'Effort'], 'none', null]);
    TestBed.resetTestingModule();
    const reader = await render(bare, { onBoard: false });
    expect(reader.el.querySelectorAll('.facts .empty').length).toBe(0);
  });

  it('says where options are added in the menu of a list field with none, for a person on the board', async () => {
    // What people on the board do on the row: here only what the row reads to draw its controls.
    TestBed.configureTestingModule({
      providers: [
        {
          provide: IdeaActs,
          useValue: {
            isSaving: () => false,
            lastSaved: signal(null),
            fresh: signal(null),
            people: signal(null),
            refused: signal(null),
            posting: signal(null),
            composing: signal(null),
          },
        },
      ],
    });
    const area = { ...IDEA_FIELDS.area, options: [] };
    const fields = ideasBoard().fields.map((field) => (field.id === area.id ? area : field));
    const columns = [...ROW_COLUMNS, `field:${area.id}` as const];
    const { fixture } = await render(
      { ...ideaNumbered(38), customValues: {} },
      { columns, fields },
    );
    const select = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((part) => (part.componentInstance as Select<string>).label() === area.name);
    expect((select?.componentInstance as Select<string> | undefined)?.emptyLabel()).toBe(
      ADD_BOARD_OPTIONS,
    );
  });

  it('draws a field that is not a scale as its label and value, and the owner as a face and name', async () => {
    const columns = [...ROW_COLUMNS, `field:${IDEA_FIELDS.area.id}` as const];
    const { words, el } = await render(ideaNumbered(3), { columns });
    expect([
      words('.facts .fact small'),
      words('.facts .fact .value'),
      el.querySelector('.facts .owner app-face') !== null,
      words('.facts .owner'),
    ]).toEqual(['Area', 'Driver app', true, IDEA_PEOPLE.jan.name]);
  });

  it('opens the idea through `opened` on a plain click or Enter, and leaves a click with a modifier or a middle click to the browser', async () => {
    const { el, opened } = await render(ideaNumbered(3));
    const title = el.querySelector<HTMLAnchorElement>('a.title')!;
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    title.dispatchEvent(plain);
    const modified = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
      ctrlKey: true,
    });
    title.dispatchEvent(modified);
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    title.dispatchEvent(middle);
    expect([
      opened,
      plain.defaultPrevented,
      modified.defaultPrevented,
      middle.defaultPrevented,
    ]).toEqual([['IDEA-3'], true, false, false]);
  });

  it('is never coloured, edged or filled at rest, an Off track row included', async () => {
    const { el } = await render(ideaNumbered(9));
    const state = el.querySelector('.state')!;
    expect([
      declared(el, 'border-left'),
      declared(el, 'border-inline-start'),
      declared(el, 'box-shadow'),
      declared(el, 'background'),
      declared(state, 'background'),
      declared(state, 'box-shadow'),
    ]).toEqual(['', '', '', '', '', '']);
  });

  it('gives a narrow row’s idea its room: the zone 42% of the row between 340 and 420, the gutter 6% between 32 and 64', async () => {
    const { el } = await render(ideaNumbered(3));
    expect([declared(el, '--state-zone'), declared(el, '--zone-gap')]).toEqual([
      'clamp(calc(var(--space-20) * 17), 42%, calc(var(--space-20) * 21))',
      'clamp(var(--space-32), 6%, calc(var(--space-32) * 2))',
    ]);
  });

  it('stacks the state under the idea below 640 px, and narrows its zone to 340 px with a 32 px gutter below 900', async () => {
    const { el } = await render(ideaNumbered(3));
    expect([
      declared(el, 'grid-template-columns'),
      declared(el, '--state-zone', 'width < 900px'),
      declared(el, '--zone-gap', 'width < 900px'),
      declared(el, 'grid-template-columns', 'width < 640px'),
    ]).toEqual([
      'minmax(0, 1fr) var(--state-zone)',
      'calc(var(--space-20) * 17)',
      'var(--space-32)',
      'minmax(0px, 1fr)',
    ]);
  });

  it('draws only the state zone’s shown columns: no health without Health, no share without Delivery', async () => {
    const without = (column: string) => ROW_COLUMNS.filter((each) => each !== column);
    const noHealth = await render(ideaNumbered(3), { columns: without('health') });
    expect([noHealth.el.querySelector('.state app-health'), noHealth.words('.state .pct')]).toEqual(
      [null, '37% done'],
    );
    TestBed.resetTestingModule();
    const noDelivery = await render(ideaNumbered(3), { columns: without('delivery') });
    expect([
      noDelivery.words('.state app-health'),
      noDelivery.el.querySelector('.state .share'),
    ]).toEqual(['On track', null]);
  });

  it('keeps the stage name of a status the board renamed', async () => {
    const renamed: Row = { ...ideaNumbered(21), status: { ...STAGES.triage, name: 'Inbox' } };
    const { words } = await render(renamed);
    expect(words('.idea .stage')).toBe('Inbox');
  });

  it('marks its title as the preview’s opener, and the idea the preview shows as the current one in the press fill (issue preview plan 4b.3)', async () => {
    const { fixture, el } = await render(ideaNumbered(3));
    const title = el.querySelector<HTMLAnchorElement>('a.title')!;
    const before = [
      title.dataset['peek'],
      title.getAttribute('aria-current'),
      el.classList.contains('open'),
    ];
    fixture.componentRef.setInput('current', true);
    await fixture.whenStable();
    expect([before, title.getAttribute('aria-current'), el.classList.contains('open')]).toEqual([
      ['IDEA-3', null, false],
      'true',
      true,
    ]);
  });
});

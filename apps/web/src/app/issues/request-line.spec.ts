import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueRequest } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE } from '../ui/format/request-time';
import { RequestLine, followWords, previewOf, seenByWords, targetParts } from './request-line';

const NOW_AT = new Date('2026-12-17T10:00:00.000Z');
const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const REQUEST: IssueRequest = {
  number: 14,
  kind: 'Something is broken',
  state: 'with_team',
  requester: { id: id(1), name: 'Lena P.', image: null },
  company: { id: id(2), name: 'Northwind Logistics', mark: 'Northwind' },
  emailed: [{ id: id(1), name: 'Lena P.', image: null }],
  seenBy: [{ id: id(1), name: 'Lena P.', image: null }],
  sentAt: '2026-12-17T09:20:00.000Z',
  follows: null,
  followedBy: [],
  clock: {
    kind: 'due',
    target: 'reply',
    at: '2026-12-17T10:40:00.000Z',
    soonAt: '2026-12-17T09:40:00.000Z',
  },
  waitingSince: '2026-12-17T09:20:00.000Z',
  waitingBy: 'Lena P.',
  firstReplyDueAt: '2026-12-17T10:40:00.000Z',
  firstRepliedAt: null,
  firstReplyMinutes: null,
  firstReplyTargetMinutes: 80,
  solveDueAt: null,
  solveMinutes: null,
  solveTargetMinutes: null,
  dayMinutes: 480,
  live: true,
  done: false,
  toldAt: null,
  toldWith: null,
  solvedWhen: 'ships',
  fix: [],
};
const words = (request: Partial<IssueRequest>, now = NOW_AT) =>
  targetParts({ ...REQUEST, ...request }, now, 'en-US').map((part) => [part.text, part.tone]);

describe('targetParts', () => {
  it('says the first reply due, orange in its last quarter, and late once past', () => {
    expect(words({})).toEqual([['First reply due in 40 min', 'soon']]);
    expect(words({}, new Date('2026-12-17T12:40:00.000Z'))).toEqual([
      ['First reply 2 h late', 'late'],
    ]);
  });

  it('says how the first reply went once it came, then the solve time', () => {
    expect(
      words({
        firstRepliedAt: '2026-12-17T09:50:00.000Z',
        firstReplyMinutes: 120,
        firstReplyTargetMinutes: 240,
        clock: {
          kind: 'due',
          target: 'solve',
          at: '2026-12-23T14:20:00.000Z',
          soonAt: '2026-12-23T10:00:00.000Z',
        },
        solveDueAt: '2026-12-23T14:20:00.000Z',
      })[0],
    ).toEqual(['Replied in 2 h, target 4 h', null]);
  });

  it('says how long the customer has waited without targets, and nothing once no longer live', () => {
    expect(
      words({
        clock: { kind: 'waiting', since: '2026-12-17T09:20:00.000Z' },
        firstReplyDueAt: null,
        firstReplyTargetMinutes: null,
      }),
    ).toEqual([['Waiting 40 min', null]]);
    expect(words({ live: false })).toEqual([]);
  });

  it('says how solving went once solved, never a due or late time; nothing of the solve once closed (team review I2)', () => {
    const later = new Date('2026-12-30T10:00:00.000Z');
    const solved = {
      state: 'solved' as const,
      clock: null,
      firstRepliedAt: '2026-12-17T09:50:00.000Z',
      firstReplyMinutes: 30,
      solveDueAt: '2026-12-21T14:00:00.000Z',
      solveMinutes: 960,
      solveTargetMinutes: 1440,
    };
    expect(words(solved, later)).toEqual([
      ['Replied in 30 min, target 1 h', null],
      ['Solved in 2 days, target 3 days', null],
    ]);
    expect(words({ ...solved, solveTargetMinutes: null, solveDueAt: null }, later)[1]).toEqual([
      'Solved in 2 days',
      null,
    ]);
    // Solved before any reply, and closed: nothing is late.
    expect(
      words({ ...solved, state: 'closed', firstRepliedAt: null, solveMinutes: null }, later),
    ).toEqual([]);
  });

  it('says a solve already past late even while the clock shows the first reply (review minor 20)', () => {
    expect(
      words({ solveDueAt: '2026-12-17T12:00:00.000Z' }, new Date('2026-12-17T12:40:00.000Z')),
    ).toEqual([
      ['First reply 2 h late', 'late'],
      ['Solve 40 min late', 'late'],
    ]);
  });
});

describe('the wait and the follow-ups', () => {
  /** "07:50" of an instant in the viewer's zone, as the line says it. */
  const time = (at: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: VIEWER_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(at));
  const replied = {
    firstRepliedAt: '2026-12-17T08:00:00.000Z',
    firstReplyMinutes: 85,
    firstReplyTargetMinutes: 240,
    waitingSince: '2026-12-17T09:00:00.000Z',
    waitingBy: 'Lena P.',
    clock: {
      kind: 'due' as const,
      target: 'solve' as const,
      at: '2026-12-24T08:40:00.000Z',
      soonAt: '2026-12-23T08:40:00.000Z',
    },
    solveDueAt: '2026-12-24T08:40:00.000Z',
  };

  it('adds the wait after the first reply, with whose message and when', () => {
    const parts = targetParts({ ...REQUEST, ...replied }, NOW_AT, 'en-US');
    expect(parts.map((part) => part.text)).toEqual([
      'Replied in 1 h, target 4 h',
      `Waiting 1 h, since Lena P.’s message at ${time(replied.waitingSince)}`,
      expect.stringMatching(/^Solve by Thu 24 Dec, /),
    ]);
    // Its words in ink: "Waiting 1 h"; it is plain words, not a chip.
    expect(parts[1]).toEqual({
      text: `Waiting 1 h, since Lena P.’s message at ${time(replied.waitingSince)}`,
      tone: null,
      lead: 'Waiting 1 h',
    });
    // A message of another day says its day; a message whose author cannot be named, no name and no time.
    expect(words({ ...replied, waitingSince: '2026-12-14T09:00:00.000Z' })[1]).toEqual([
      `Waiting 3 days, since Lena P.’s message of Mon 14 Dec, ${time('2026-12-14T09:00:00.000Z')}`,
      null,
    ]);
    expect(words({ ...replied, waitingBy: null })[1]).toEqual(['Waiting 1 h', null]);
    // The team spoke last, or the request is solved: no wait.
    expect(words({ ...replied, waitingSince: null, waitingBy: null })).toHaveLength(2);
    expect(
      words({ ...replied, state: 'solved', clock: null, solveMinutes: 960 }).map(([text]) => text),
    ).toEqual(['Replied in 1 h, target 4 h', 'Solved in 2 days']);
  });

  it('keeps one waiting part without targets, before the first reply and after it', () => {
    const none = {
      firstReplyDueAt: null,
      firstReplyTargetMinutes: null,
      solveDueAt: null,
      clock: { kind: 'waiting' as const, since: '2026-12-17T09:00:00.000Z' },
    };
    expect(words({ ...none, waitingSince: '2026-12-17T09:00:00.000Z' })).toEqual([
      ['Waiting 1 h', null],
    ]);
    const after = words({
      ...none,
      firstRepliedAt: '2026-12-17T08:00:00.000Z',
      firstReplyMinutes: 30,
      waitingSince: '2026-12-17T09:00:00.000Z',
    });
    expect(after).toEqual([
      ['Replied in 30 min', null],
      [`Waiting 1 h, since Lena P.’s message at ${time('2026-12-17T09:00:00.000Z')}`, null],
    ]);
    expect(after.filter(([text]) => text?.startsWith('Waiting'))).toHaveLength(1);
  });

  it('says the request it follows and those that follow it, a key a link only for a readable project', () => {
    const said = (parts: { text: string }[] | null) => parts?.map((part) => part.text).join('');
    const both = followWords(
      {
        ...REQUEST,
        follows: {
          number: 10,
          key: 'DSP-54',
          title: 'Wrong depot on van WX 4420',
          solvedAt: '2026-12-15T10:00:00.000Z',
        },
        followedBy: [
          { number: 12, key: 'DSP-57', title: 'Wrong depot is back on van WX 4420' },
          { number: 13, key: null, title: null },
        ],
      },
      'en-US',
    );
    expect(said(both.follows)).toBe(
      'Follows request 10, DSP-54 “Wrong depot on van WX 4420”, solved Tue 15 Dec.',
    );
    expect(said(both.followedBy)).toBe(
      'Followed by request 12, DSP-57 “Wrong depot is back on van WX 4420” and request 13.',
    );
    expect(both.follows?.filter((part) => part.key).map((part) => part.key)).toEqual(['DSP-54']);
    expect(both.followedBy?.filter((part) => part.key).map((part) => part.key)).toEqual(['DSP-57']);
    // Not solved yet, in a project the reader cannot see, three followers, none.
    const other = followWords(
      {
        ...REQUEST,
        follows: { number: 10, key: null, title: null, solvedAt: null },
        followedBy: [
          { number: 12, key: null, title: null },
          { number: 13, key: null, title: null },
          { number: 15, key: 'DSP-61', title: 'Gate 3' },
        ],
      },
      'en-US',
    );
    expect(said(other.follows)).toBe('Follows request 10.');
    expect(said(other.followedBy)).toBe(
      'Followed by request 12, request 13 and request 15, DSP-61 “Gate 3”.',
    );
    expect(followWords(REQUEST, 'en-US')).toEqual({ follows: null, followedBy: null });
  });

  it('draws the follow-ups under the customer line, each readable key a link', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: NOW, useValue: () => NOW_AT }, provideRouter([])],
    });
    const fixture = TestBed.createComponent(RequestLine);
    fixture.componentRef.setInput('request', {
      ...REQUEST,
      ...replied,
      follows: { number: 10, key: 'DSP-54', title: 'Wrong depot on van WX 4420', solvedAt: null },
      followedBy: [{ number: 13, key: null, title: null }],
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const lines = [...el.querySelectorAll('.follow')];
    // Exactly the words, no stray spaces from the template.
    expect(lines.map((line) => line.textContent?.trim())).toEqual([
      'Follows request 10, DSP-54 “Wrong depot on van WX 4420”.',
      'Followed by request 13.',
    ]);
    expect([...el.querySelectorAll('.follow a')].map((a) => a.getAttribute('href'))).toEqual([
      '/issues/DSP-54',
    ]);
    // Right under the customer line, before the targets.
    expect([...el.children].map((child) => child.className.split(' ')[0])).toEqual([
      'raised',
      'follow',
      'follow',
      'targets',
    ]);
    // The wait's first words in ink.
    expect(el.querySelector('.targets b')?.textContent).toBe('Waiting 1 h');
  });
});

describe('seenByWords and previewOf', () => {
  const person = (n: number, name: string) => ({ id: id(n), name, image: null });
  it('names the company’s people, the rest of it past three, and only the team once not live', () => {
    const seen = (seenBy: IssueRequest['seenBy'], live = true) =>
      seenByWords({ ...REQUEST, seenBy, live });
    expect(seen([person(1, 'Lena P.')])).toBe('Lena P.');
    expect(seen([person(1, 'Lena P.'), person(3, 'Marek D.'), person(4, 'Ola S.')])).toBe(
      'Lena P., Marek D. and Ola S.',
    );
    expect(
      seen([person(1, 'Lena P.'), person(3, 'Marek D.'), person(4, 'Ola S.'), person(5, 'Ewa N.')]),
    ).toBe('Lena P., Marek D., Ola S. and the rest of Northwind Logistics');
    expect(seen([], false)).toBe('Only the team');
  });

  it('opens the preview of this request as the person who raised it (team review I3)', () => {
    expect(previewOf(REQUEST)).toBe(`/support/requests/14?preview=${id(2)}&person=${id(1)}`);
  });
});

describe('RequestLine', () => {
  it('says who raised it, and the time as a chip', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: NOW, useValue: () => NOW_AT }] });
    const fixture = TestBed.createComponent(RequestLine);
    fixture.componentRef.setInput('request', REQUEST);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.raised .words')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Raised by Lena P., Northwind Logistics, through support',
    );
    expect(el.querySelector('.targets app-request-time')?.getAttribute('data-tone')).toBe('soon');
    // The chip carries its own clock: the line has none before it (team review minor 12).
    expect(el.querySelectorAll('.targets > app-icon')).toHaveLength(0);
    fixture.componentRef.setInput('request', {
      ...REQUEST,
      solveDueAt: '2026-12-21T14:00:00.000Z',
    });
    await fixture.whenStable();
    // Each dot goes with the part after it, so a wrapped line never ends in one (design review minor 10).
    const parts = [...el.querySelectorAll('.targets > .part')];
    expect(parts.map((part) => part.firstElementChild?.className ?? '')).toEqual(['', 'dot']);
    // Plain words first: the line's clock leads.
    fixture.componentRef.setInput('request', {
      ...REQUEST,
      solveDueAt: '2026-12-21T14:00:00.000Z',
      firstRepliedAt: '2026-12-17T09:50:00.000Z',
      firstReplyMinutes: 30,
    });
    await fixture.whenStable();
    expect(el.querySelectorAll('.targets > app-icon')).toHaveLength(1);
  });
});

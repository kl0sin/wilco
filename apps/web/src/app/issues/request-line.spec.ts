import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueRequest } from '@wilco/contracts';
import { declared } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { VIEWER_ZONE } from '../ui/format/request-time';
import {
  RequestLine,
  followWords,
  hearWords,
  moveHearWords,
  previewOf,
  seenByWords,
  targetParts,
} from './request-line';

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
  toldTo: [],
  solvedWhen: 'ships',
  fix: [],
  writeUntil: null,
  after: null,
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
      done: true,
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

describe('a done request’s targets (solved-when-shipped design)', () => {
  const later = new Date('2026-12-30T10:00:00.000Z');
  const fixed = {
    state: 'fixed' as const,
    done: true,
    clock: null,
    firstRepliedAt: '2026-12-17T09:50:00.000Z',
    firstReplyMinutes: 30,
    firstReplyTargetMinutes: 60,
    solveDueAt: '2026-12-21T14:00:00.000Z',
    solveMinutes: 960,
    solveTargetMinutes: 1440,
  };

  it('keeps the solve target from reading late on a fixed request', () => {
    const parts = words(fixed, later).map(([text]) => text);
    expect(parts).toEqual(['Replied in 30 min, target 1 h', 'Solved in 2 days, target 3 days']);
    expect(parts.join(' ')).not.toMatch(/late|Solve by/);
  });

  it('on a done request whose customer waits, says Solved in 3 days, target 5 days · Waiting 1 h, since Lena P.’s message at 08:15', () => {
    const since = '2026-12-30T09:00:00.000Z';
    const at = new Intl.DateTimeFormat('en-US', {
      timeZone: VIEWER_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(since));
    const waits = {
      ...fixed,
      state: 'with_team' as const,
      solveMinutes: 1440,
      solveTargetMinutes: 2400,
      waitingSince: since,
      waitingBy: 'Lena P.',
    };
    expect(words(waits, later).map(([text]) => text)).toEqual([
      'Replied in 30 min, target 1 h',
      'Solved in 3 days, target 5 days',
      `Waiting 1 h, since Lena P.’s message at ${at}`,
    ]);
    // Solved before any reply: the wait all the same.
    expect(
      words({ ...waits, firstRepliedAt: null, firstReplyMinutes: null }, later).map(
        ([text]) => text,
      ),
    ).toEqual(['Solved in 3 days, target 5 days', `Waiting 1 h, since Lena P.’s message at ${at}`]);
    // Solved and nobody waits: no wait.
    expect(words({ ...waits, state: 'solved' }, later)).toHaveLength(2);
  });
});

describe('when the customer hears', () => {
  const clock = (at: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: VIEWER_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(at));
  const IN_11 = { name: '1.1', target: '2026-12-24', project: null };
  const BLOCKER = {
    key: 'DSP-55',
    self: false,
    release: IN_11,
    environment: null,
    reopened: false,
  };
  const hear = (request: Partial<IssueRequest>) =>
    hearWords({ ...REQUEST, ...request }, NOW_AT, 'en-US');
  const move = (request: Partial<IssueRequest>, closed = false) =>
    moveHearWords({ ...REQUEST, ...request }, closed);
  const TOLD = '2026-12-15T12:00:00.000Z';

  it('says when the customer hears, by the setting and the stamps', () => {
    // Open, by the project's setting.
    expect(hear({ fix: [BLOCKER] })).toBe(
      'Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1, target Thu 24 Dec.',
    );
    expect(hear({ fix: [] })).toBe('Lena P. hears it is solved when its fix ships.');
    expect(
      hear({
        fix: [
          BLOCKER,
          { key: 'DSP-56', self: false, release: IN_11, environment: null, reopened: false },
          {
            key: 'DSP-42',
            self: true,
            release: { name: '2.0', target: null, project: 'Depot floor' },
            environment: null,
            reopened: false,
          },
        ],
      }),
    ).toBe(
      'Lena P. hears it is solved when its fix ships. DSP-55 and DSP-56 are in 1.1, target Thu 24 Dec. DSP-42 is in Depot floor 2.0.',
    );
    expect(hear({ solvedWhen: 'done', fix: [BLOCKER] })).toBe(
      'Lena P. hears it is solved when it is Done.',
    );
    // Held: Done, its fix on its way.
    const held = { done: true, state: 'fixed' as const, clock: null };
    expect(hear({ ...held, fix: [BLOCKER] })).toBe(
      'Lena P. hears it is solved when 1.1 ships, Thu 24 Dec. Until then the portal says “Fixed, on its way”.',
    );
    expect(
      hear({
        ...held,
        fix: [
          BLOCKER,
          {
            key: 'DSP-56',
            self: false,
            release: { ...IN_11, name: '1.2', target: null },
            environment: null,
            reopened: false,
          },
        ],
      }),
    ).toBe(
      'Lena P. hears it is solved when 1.1 and 1.2 ship. Until then the portal says “Fixed, on its way”.',
    );
    // The customer wrote while held: the portal says With the team, so no "Until then".
    expect(hear({ ...held, state: 'with_team', fix: [BLOCKER] })).toBe(
      'Lena P. hears it is solved when 1.1 ships, Thu 24 Dec.',
    );
    // What the reader cannot read is never named.
    expect(hear({ ...held, fix: [{ hidden: true }] })).toBe(
      'Lena P. hears when work in another project ships.',
    );
    expect(hear({ ...held, fix: [BLOCKER, { hidden: true }] })).toBe(
      'Lena P. hears it is solved when 1.1 and work in another project ship. Until then the portal says “Fixed, on its way”.',
    );
    // A blocker open again since its Done (owner, 2026-12-22): it waits for that one to be done again, alone or with a release.
    const AGAIN = { key: 'DSP-57', self: false, release: null, environment: null, reopened: true };
    expect(hear({ ...held, fix: [AGAIN] })).toBe(
      'Lena P. hears it is solved when DSP-57 is done again and ships. Until then the portal says “Fixed, on its way”.',
    );
    expect(hear({ ...held, fix: [BLOCKER, AGAIN] })).toBe(
      'Lena P. hears it is solved when 1.1 ships and DSP-57 is done again. Until then the portal says “Fixed, on its way”.',
    );
    expect(hear({ ...held, fix: [AGAIN, { ...AGAIN, key: 'DSP-58' }] })).toBe(
      'Lena P. hears it is solved when DSP-57 and DSP-58 are done again and ship. Until then the portal says “Fixed, on its way”.',
    );
    expect(hear({ ...held, state: 'with_team', fix: [AGAIN, { hidden: true }] })).toBe(
      'Lena P. hears it is solved when work in another project ships and DSP-57 is done again.',
    );
    // Told: with the release whose ship told it, or at Done.
    const told = {
      done: true,
      state: 'solved' as const,
      clock: null,
      toldAt: TOLD,
      toldTo: ['Lena P.'],
    };
    expect(hear({ ...told, toldWith: IN_11 })).toBe(
      `Lena P. heard it is solved Tue ${clock(TOLD)}, when 1.1 shipped.`,
    );
    expect(hear({ ...told, toldWith: { hidden: true } })).toBe(
      `Lena P. heard it is solved Tue ${clock(TOLD)}, when work in another project shipped.`,
    );
    expect(hear(told)).toBe(`Lena P. heard it is solved Tue ${clock(TOLD)}.`);
    expect(hear({ ...told, state: 'closed' })).toBe(
      `Lena P. heard it is closed Tue ${clock(TOLD)}.`,
    );
    expect(hear({ ...told, toldAt: '2026-12-01T12:00:00.000Z' })).toBe(
      `Lena P. heard it is solved Tue 1 Dec, ${clock('2026-12-01T12:00:00.000Z')}.`,
    );
    // A told request keeps who got the email then, as the told row says it, though nobody would get one now (CS D2 review, minor 1).
    expect(hear({ ...told, emailed: [] })).toBe(`Lena P. heard it is solved Tue ${clock(TOLD)}.`);
    expect(hear({ ...told, toldTo: [] })).toBe('No one at Northwind got the email.');
    // The names are the mail's own; nobody to mail is said; nothing once the request is not live.
    expect(
      hear({
        solvedWhen: 'done',
        emailed: [
          { id: id(1), name: 'Lena P.', image: null },
          { id: id(3), name: 'Kasia W.', image: null },
        ],
      }),
    ).toBe('Lena P. and Kasia W. hear it is solved when it is Done.');
    expect(hear({ emailed: [] })).toBe('No one at Northwind gets the email.');
    expect(hear({ live: false })).toBeNull();
  });

  it('says in the Move panel who hears and when, as if the request were Done', () => {
    expect(move({ fix: [BLOCKER] })).toBe(
      'Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”.',
    );
    expect(move({ fix: [{ ...BLOCKER, release: { ...IN_11, target: null } }] })).toBe(
      'Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55. Until then the portal says “Fixed, on its way”.',
    );
    expect(move({ fix: [{ hidden: true }] })).toBe(
      'Lena P. hears request 14 is solved when work in another project ships. Until then the portal says “Fixed, on its way”.',
    );
    expect(move({ fix: [] })).toBe('Lena P. gets an email now that request 14 is solved.');
    expect(move({ solvedWhen: 'done', fix: [BLOCKER] })).toBe(
      'Lena P. gets an email now that request 14 is solved.',
    );
    expect(move({ fix: [BLOCKER] }, true)).toBe(
      'Lena P. gets an email now that request 14 is closed.',
    );
    expect(move({ emailed: [] })).toBe('No one at Northwind gets the email.');
    expect(move({ live: false })).toBeNull();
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
      words({ ...replied, state: 'solved', done: true, clock: null, solveMinutes: 960 }).map(
        ([text]) => text,
      ),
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

  // A key never breaks at its hyphen (review d2 minor: "… ships. DSP-" / "51 is in 1.1" at 390).
  it('keeps each key of the hear line in one piece', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: NOW, useValue: () => NOW_AT }, provideRouter([])],
    });
    const fixture = TestBed.createComponent(RequestLine);
    fixture.componentRef.setInput('request', {
      ...REQUEST,
      fix: [
        {
          key: 'DSP-55',
          self: false,
          release: { name: '1.1', target: null, project: null },
          environment: null,
          reopened: false,
        },
      ],
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.hear .words')?.textContent).toBe(
      'Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1.',
    );
    expect(
      [...el.querySelectorAll('.hear app-whole-keys .key')].map((key) => key.textContent),
    ).toEqual(['DSP-55']);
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
    // Right under the customer line, before the targets; when the customer hears last, with the mail glyph.
    expect([...el.children].map((child) => child.className.split(' ')[0])).toEqual([
      'raised',
      'follow',
      'follow',
      'targets',
      'hear',
    ]);
    expect(el.querySelector('.hear app-icon')?.getAttribute('name')).toBe('mail');
    expect(el.querySelector('.hear')?.textContent?.trim()).toBe(
      'Lena P. hears it is solved when its fix ships.',
    );
    // The wait's first words in ink.
    expect(el.querySelector('.targets b')?.textContent).toBe('Waiting 1 h');
  });
});

describe('seenByWords and previewOf', () => {
  const person = (n: number, name: string) => ({ id: id(n), name, image: null });
  it('says everyone at the company by its short name, nobody yet when it has nobody active, and only the team once not live', () => {
    const seen = (seenBy: IssueRequest['seenBy'], live = true) =>
      seenByWords({ ...REQUEST, seenBy, live });
    expect(seen([person(1, 'Lena P.')])).toBe('Everyone at Northwind');
    // Never names or a count, however many people the company has.
    expect(
      seen([person(1, 'Lena P.'), person(3, 'Marek D.'), person(4, 'Ola S.'), person(5, 'Ewa N.')]),
    ).toBe('Everyone at Northwind');
    expect(seen([])).toBe('Nobody at Northwind yet');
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
    // The clock hangs in the line's start, so a wrapped line starts under the words (CS D1 review); stacked under 640 as before.
    const line = el.querySelector('.targets')!;
    const glyph = el.querySelector('.targets > app-icon')!;
    expect([
      declared(line, 'padding-inline-start'),
      declared(glyph, 'margin-inline-start'),
      declared(line, 'padding-inline-start', 'width < 640px'),
      declared(glyph, 'margin-inline-start', 'width < 640px'),
    ]).toEqual([
      'calc(var(--space-14) + var(--space-8))',
      'calc(-1 * (var(--space-14) + var(--space-8)))',
      '0px | 0px',
      '0px | 0px',
    ]);
  });
});

// A week to answer (solved-when-shipped plan, Task 4.5): a message after "solved", and the team's three answers to it.
describe('a message after solved', () => {
  const TOLD = '2026-12-15T12:00:00.000Z';
  const WROTE: IssueRequest = {
    ...REQUEST,
    done: true,
    state: 'with_team',
    clock: null,
    toldAt: TOLD,
    toldTo: ['Lena P.'],
    waitingSince: '2026-12-16T08:15:00.000Z',
    waitingBy: 'Lena P.',
    writeUntil: '2026-12-22',
    after: 'solved',
    solveMinutes: 1440,
    solveTargetMinutes: 2400,
  };
  const hear = (request: Partial<IssueRequest>, closed = false) =>
    hearWords({ ...WROTE, ...request }, NOW_AT, 'en-US', closed);

  it('says who wrote after it was solved or closed and until when, else when it was told', () => {
    expect(hear({})).toBe('Lena P. wrote after it was solved and can write until Tue 22 Dec.');
    expect(hear({ after: 'closed' }, true)).toBe(
      'Lena P. wrote after it was closed and can write until Tue 22 Dec.',
    );
    expect(hear({ waitingBy: 'Kasia W.' })).toBe(
      'Kasia W. wrote after it was solved and can write until Tue 22 Dec.',
    );
    // The week is over, the message still waits.
    expect(hear({ writeUntil: null })).toBe('Lena P. wrote after it was solved.');
    // Written while held, then told by the ship: when it was told.
    const at = new Intl.DateTimeFormat('en-US', {
      timeZone: VIEWER_ZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date('2026-12-16T09:00:00.000Z'));
    expect(hear({ toldAt: '2026-12-16T09:00:00.000Z', after: 'fixed' })).toBe(
      `Lena P. heard it is solved Wed ${at}.`,
    );
    expect(hear({ toldAt: '2026-12-16T09:00:00.000Z', after: 'fixed' }, true)).toBe(
      `Lena P. heard it is closed Wed ${at}.`,
    );
    // Written while held, told, then written again: the read's `after` says so, as the queue and MCP do (review d4, minor 5).
    expect(hear({ toldAt: '2026-12-16T09:00:00.000Z' })).toBe(
      'Lena P. wrote after it was solved and can write until Tue 22 Dec.',
    );
    // A closed request written on says nothing of the solve.
    expect(targetParts(WROTE, NOW_AT, 'en-US', true).map((part) => part.text)[0]).toMatch(
      /^Waiting /,
    );
  });

  it('after a message after solved, says until when and offers Reply, Reopen and Nothing to answer in that order', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NOW, useValue: () => NOW_AT }],
    });
    const fixture = TestBed.createComponent(RequestLine);
    fixture.componentRef.setInput('request', WROTE);
    fixture.componentRef.setInput('may', true);
    fixture.componentRef.setInput('reopens', true);
    const said: string[] = [];
    fixture.componentInstance.reply.subscribe(() => said.push('reply'));
    fixture.componentInstance.reopen.subscribe(() => said.push('reopen'));
    fixture.componentInstance.settle.subscribe(() => said.push('settle'));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    expect(text(el.querySelector('.hear .words'))).toBe(
      'Lena P. wrote after it was solved and can write until Tue 22 Dec.',
    );
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.acts button')];
    expect(buttons.map((button) => text(button))).toEqual([
      'Reply to Lena P.',
      'Reopen',
      'Nothing to answer',
    ]);
    buttons.forEach((button) => button.click());
    expect(said).toEqual(['reply', 'reopen', 'settle']);
    // No status pill to open: no Reopen; one who may not reply: none.
    fixture.componentRef.setInput('reopens', false);
    await fixture.whenStable();
    expect([...el.querySelectorAll('.acts button')].map((button) => text(button))).toEqual([
      'Reply to Lena P.',
      'Nothing to answer',
    ]);
    fixture.componentRef.setInput('may', false);
    await fixture.whenStable();
    expect(el.querySelectorAll('.acts button')).toHaveLength(0);
    // Answered: no buttons.
    fixture.componentRef.setInput('may', true);
    fixture.componentRef.setInput('request', { ...WROTE, state: 'solved', waitingSince: null });
    await fixture.whenStable();
    expect(el.querySelectorAll('.acts button')).toHaveLength(0);
    // Open and waiting for the team: the composer answers it, not these (review d4, W1; the API refuses nothing_waits).
    fixture.componentRef.setInput('request', {
      ...WROTE,
      done: false,
      state: 'with_team',
      toldAt: null,
      writeUntil: null,
      after: null,
    });
    await fixture.whenStable();
    expect(el.querySelector('.hear')).not.toBeNull();
    expect(el.querySelectorAll('.acts button')).toHaveLength(0);
  });
});

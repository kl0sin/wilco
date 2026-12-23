import type { ForYouAct, ForYouItem, PersonRef } from '@wilco/contracts';
import {
  actedLine,
  endsLine,
  faceOf,
  footFaceOf,
  footOf,
  footsIt,
  nextFor,
  nextForYouVerb,
  nothingElse,
  forYouWords,
  planLine,
  reasonOf,
  releaseBig,
  releaseUnder,
  releaseWords,
  requestBig,
  sprintBig,
  standsLine,
  waitingOf,
  type ReasonPart,
} from './for-you-words';

const ME = '019aa0c0-0000-7000-8000-000000000001';
const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-00000000000${n}`,
  name,
  image: null,
});
const ANNA = { ...person(1, 'Anna K.'), id: ME };
const PIOTR = person(2, 'Piotr');
const TOM = person(3, 'Tom R.');
const JAN = person(4, 'Jan S.');
const MAJA = person(5, 'Maja W.');

const AT = '2026-11-30T08:52:00.000Z';
const act = (kind: ForYouAct['kind'], actor: PersonRef | null, extra: Partial<ForYouAct> = {}) =>
  ({ kind, actor, viaMcp: false, at: AT, ...extra }) as ForYouAct;

function item(acts: ForYouAct[], quote: string | null = null, more = false): ForYouItem {
  return {
    issue: {
      key: 'DSP-221',
      title: 'Retry queue stalls after 200 photos',
      kind: 'issue',
      type: { name: 'Task', icon: 'task' },
      status: { name: 'In progress', color: 'st-progress', category: 'in_progress' },
      projectKey: 'DSP',
    },
    at: AT,
    opened: false,
    waits: null,
    acts,
    more,
    quote:
      quote === null ? null : { commentId: '019aa0c0-0000-7000-8000-0000000000c1', text: quote },
  };
}

/** The sentence as read, names in `**`. */
const read = (parts: readonly ReasonPart[]) =>
  parts.map((part) => (part.strong ? `**${part.text}**` : part.text)).join('');
const say = (acts: ForYouAct[], quote: string | null = null, more = false) =>
  read(reasonOf(item(acts, quote, more), ME));

describe('For you words: one sentence per kind (design "Every sentence a person reads")', () => {
  it.each<[string, ForYouAct, string]>([
    ['assigned you', act('assigned_you', PIOTR), '**Piotr** assigned it to you'],
    [
      'created it assigned to you',
      act('created_assigned_you', PIOTR),
      '**Piotr** created it and assigned it to you',
    ],
    [
      'a closed blocker, by key alone',
      act('blocker_closed', JAN, { blocker: { key: 'DSP-219' } }),
      '**Jan S.** closed DSP-219, which blocked it',
    ],
    [
      'a visible delivery',
      act('delivered', JAN, { delivery: { key: 'DPF-140' } }),
      '**Jan S.** closed DPF-140, which delivers this idea',
    ],
    ['a move', act('moved', PIOTR, { status: 'Review' }), '**Piotr** moved it to Review'],
    [
      'a code rule’s move, wilco’s own',
      act('moved', null, { status: 'Code review' }),
      '**wilco** moved it to Code review',
    ],
    ['a creation', act('created', TOM), '**Tom R.** created it'],
    ['a restore', act('restored', TOM), '**Tom R.** restored it'],
    ['taking it', act('took', TOM), '**Tom R.** took it'],
    [
      'taken off you and given on',
      act('took_off_you', PIOTR, { person: TOM }),
      '**Piotr** took it off you and gave it to **Tom R.**',
    ],
    ['taken off you', act('took_off_you', PIOTR, { person: null }), '**Piotr** took it off you'],
    [
      'assigned to another',
      act('changed', PIOTR, { field: 'assignee', value: 'Tom R.', person: TOM }),
      '**Piotr** assigned it to **Tom R.**',
    ],
    [
      'taken off another',
      act('changed', PIOTR, { field: 'assignee', value: null, person: TOM }),
      '**Piotr** took it off **Tom R.**',
    ],
    [
      'renamed',
      act('changed', PIOTR, { field: 'title', value: 'New', was: 'Old' }),
      '**Piotr** renamed it',
    ],
    [
      'the description',
      act('changed', PIOTR, { field: 'description', value: null, was: null }),
      '**Piotr** changed the description',
    ],
    [
      'the type',
      act('changed', PIOTR, { field: 'type', value: 'Bug', was: 'Task' }),
      '**Piotr** changed the type to Bug',
    ],
    [
      'the priority',
      act('changed', PIOTR, { field: 'priority', value: 'high', was: 'medium' }),
      '**Piotr** changed the priority to High',
    ],
    [
      'the size',
      act('changed', PIOTR, { field: 'size', value: 'M', was: null }),
      '**Piotr** changed the size to M',
    ],
    [
      'the labels',
      act('changed', PIOTR, { field: 'labels', value: null, was: null }),
      '**Piotr** changed the labels',
    ],
    [
      'the colour',
      act('changed', PIOTR, { field: 'color', value: 'teal', was: null }),
      '**Piotr** changed the colour',
    ],
    [
      'a custom field, by its name',
      act('changed', PIOTR, { field: 'custom', value: 'Customer' }),
      '**Piotr** changed Customer',
    ],
    [
      'into a sprint',
      act('changed', PIOTR, { field: 'sprint', value: 'Sprint 14', was: null }),
      '**Piotr** added it to Sprint 14',
    ],
    [
      'out of a sprint',
      act('changed', PIOTR, { field: 'sprint', value: null, was: 'Sprint 14' }),
      '**Piotr** took it out of Sprint 14',
    ],
    [
      'into an epic',
      act('changed', PIOTR, { field: 'parent', value: 'Offline tunnels', was: null }),
      '**Piotr** put it in Offline tunnels',
    ],
    [
      'out of an epic',
      act('changed', PIOTR, { field: 'parent', value: null, was: 'Offline tunnels' }),
      '**Piotr** took it out of Offline tunnels',
    ],
    [
      'into a release',
      act('changed', PIOTR, { field: 'release', value: '2.6', was: '2.5' }),
      '**Piotr** moved it to 2.6',
    ],
    [
      'out of a release',
      act('changed', PIOTR, { field: 'release', value: null, was: '2.5' }),
      '**Piotr** took it out of 2.5',
    ],
  ])('%s', (_name, given, said) => {
    expect(say([given])).toBe(said);
  });

  it('quotes the comment at the end of the act that carries it', () => {
    expect(say([act('commented', TOM)], 'The gate camera lags.')).toBe(
      '**Tom R.** commented: “The gate camera lags.”',
    );
    expect(say([act('answered', TOM)], 'Its feed lags by one van.')).toBe(
      '**Tom R.** answered you: “Its feed lags by one van.”',
    );
    expect(say([act('updated', MAJA)], 'Pilot moved a week.')).toBe(
      '**Maja W.** posted an update: “Pilot moved a week.”',
    );
  });

  it('says a health: At risk and Off track under Needs you, On track as a followed update', () => {
    expect(say([act('health', PIOTR, { health: 'at_risk' })], 'The pad draws off-centre.')).toBe(
      '**Piotr** set it to At risk: “The pad draws off-centre.”',
    );
    expect(say([act('health', PIOTR, { health: 'off_track' })], 'Stopped.')).toBe(
      '**Piotr** set it to Off track: “Stopped.”',
    );
    expect(say([act('updated', PIOTR, { health: 'on_track' })], 'Back on.')).toBe(
      '**Piotr** set it to On track: “Back on.”',
    );
  });

  it('says no quote when the comment was deleted', () => {
    expect(say([act('commented', TOM)])).toBe('**Tom R.** commented');
  });
});

describe('For you words: a late request', () => {
  const late = (target: 'reply' | 'solve', customer: string | null) =>
    read(
      reasonOf(
        { ...item([act('late', null, { target })]), issue: { ...item([]).issue, customer } },
        ME,
      ),
    );

  it('says the request is late for its first reply or to be solved, by its company, the request strong and a full stop', () => {
    expect(late('reply', 'Northwind')).toBe(
      'DSP-221, **Northwind’s request**, is late for its first reply.',
    );
    expect(late('solve', 'Northwind')).toBe(
      'DSP-221, **Northwind’s request**, is late to be solved.',
    );
    expect(late('reply', null)).toBe(
      'DSP-221, **a customer’s request**, is late for its first reply.',
    );
  });

  it('says a customer’s acts in the portal’s words: raised it, wrote (review I4)', () => {
    const lena = { id: '019aa0c0-0000-7000-8000-000000000901', name: 'Lena P.', image: null };
    expect(read(reasonOf(item([act('created', lena, { viaPortal: true })]), ME))).toBe(
      '**Lena P.** raised it in the portal',
    );
    expect(read(reasonOf(item([act('commented', lena, { viaPortal: true })]), ME))).toBe(
      '**Lena P.** wrote',
    );
  });

  // A week to answer (solved-when-shipped design, "For you"): a customer's message on a done request says when it came.
  it('says wrote after it was solved, after it was closed, and while its fix is on its way', () => {
    const lena = { id: '019aa0c0-0000-7000-8000-000000000901', name: 'Lena P.', image: null };
    const wrote = (after: 'fixed' | 'solved' | 'closed') =>
      read(reasonOf(item([act('commented', lena, { viaPortal: true, after })]), ME));
    expect(wrote('solved')).toBe('**Lena P.** wrote after it was solved');
    expect(wrote('closed')).toBe('**Lena P.** wrote after it was closed');
    expect(wrote('fixed')).toBe('**Lena P.** wrote while its fix is on its way');
  });
});

describe('For you words: the joiners', () => {
  it('joins one person’s two and three acts, and more than three as other changes', () => {
    expect(say([act('moved', JAN, { status: 'Review' }), act('commented', JAN)], 'Read it?')).toBe(
      '**Jan S.** moved it to Review and commented: “Read it?”',
    );
    expect(
      say(
        [
          act('changed', PIOTR, { field: 'priority', value: 'high' }),
          act('changed', PIOTR, { field: 'sprint', value: 'Sprint 14' }),
          act('commented', PIOTR),
        ],
        'Moving it up.',
      ),
    ).toBe(
      '**Piotr** changed the priority to High, added it to Sprint 14 and commented: “Moving it up.”',
    );
    expect(
      say([
        act('changed', PIOTR, { field: 'priority', value: 'high' }),
        act('changed', PIOTR, { field: 'sprint', value: 'Sprint 14' }),
        act('changed', PIOTR, { field: 'labels', value: null }),
        act('moved', PIOTR, { status: 'Review' }),
      ]),
    ).toBe('**Piotr** changed the priority to High, added it to Sprint 14 and made other changes');
  });

  it('says one act once when a person did it twice in a row', () => {
    expect(say([act('commented', TOM), act('commented', TOM)], 'Twice.')).toBe(
      '**Tom R.** commented: “Twice.”',
    );
  });

  it('puts a comma before the "and" that follows a phrase with a clause of its own', () => {
    expect(
      say([
        act('delivered', PIOTR, { delivery: { key: 'DSP-2' } }),
        act('health', PIOTR, { health: 'at_risk' }),
      ]),
    ).toBe('**Piotr** closed DSP-2, which delivers this idea, and set it to At risk');
    expect(
      say([
        act('moved', JAN, { status: 'Review' }),
        act('blocker_closed', JAN, { blocker: { key: 'DSP-219' } }),
        act('commented', JAN),
      ]),
    ).toBe('**Jan S.** moved it to Review, closed DSP-219, which blocked it, and commented');
    expect(say([act('blocker_closed', JAN, { blocker: { key: 'DSP-219' } })], null, true)).toBe(
      '**Jan S.** closed DSP-219, which blocked it, and made other changes',
    );
    expect(
      say([
        act('blocker_closed', JAN, { blocker: { key: 'DSP-219' } }),
        act('moved', JAN, { status: 'Review' }),
        act('commented', JAN),
      ]),
    ).toBe('**Jan S.** closed DSP-219, which blocked it, moved it to Review and commented');
  });

  it('says other changes when the read had more acts than it sent', () => {
    expect(say([act('moved', PIOTR, { status: 'Review' })], null, true)).toBe(
      '**Piotr** moved it to Review and made other changes',
    );
  });

  it('joins two people with a semicolon, and after three says others changed it too', () => {
    expect(
      say([act('moved', PIOTR, { status: 'In progress' }), act('commented', TOM)], 'Seen again.'),
    ).toBe('**Piotr** moved it to In progress; **Tom R.** commented: “Seen again.”');
    expect(
      say([
        act('moved', PIOTR, { status: 'In progress' }),
        act('changed', TOM, { field: 'labels' }),
        act('changed', JAN, { field: 'title' }),
        act('changed', MAJA, { field: 'description' }),
      ]),
    ).toBe(
      '**Piotr** moved it to In progress; **Tom R.** changed the labels; **Jan S.** renamed it; others changed it too',
    );
  });

  it('says the person’s own token over MCP as You, with "You took it" for start_issue', () => {
    const mine = (kind: ForYouAct['kind'], extra: Partial<ForYouAct> = {}) =>
      act(kind, ANNA, { viaMcp: true, ...extra });
    expect(say([mine('moved', { status: 'Review' }), mine('commented')], 'Renamed.')).toBe(
      '**You** moved it to Review and commented, over MCP: “Renamed.”',
    );
    expect(say([mine('took'), mine('moved', { status: 'In progress' })])).toBe(
      '**You** took it and moved it to In progress, over MCP',
    );
  });

  it('says the person’s own act without the token by their name, never as You over MCP', () => {
    expect(say([act('moved', ANNA, { status: 'Review' })])).toBe('**Anna K.** moved it to Review');
  });

  it('puts the quote after the run that holds the newest quoted act', () => {
    expect(say([act('commented', PIOTR), act('commented', TOM)], 'Newest.')).toBe(
      '**Piotr** commented; **Tom R.** commented: “Newest.”',
    );
  });

  it('gives the face of the last actor', () => {
    expect(faceOf(item([act('moved', PIOTR, { status: 'Review' }), act('commented', TOM)]))).toBe(
      TOM,
    );
    expect(faceOf(item([]))).toBeNull();
  });
});

describe('For you words: the page and the acted lines', () => {
  it('has the page’s sentences', () => {
    expect(forYouWords.title).toBe('For you');
    expect(forYouWords.lead).toBe('What needs you, your work, and what is coming');
    expect(forYouWords.firstLook).toBe('This is your first look.');
    expect(forYouWords.needs).toBe('Needs you');
    expect(forYouWords.follow).toBe('Moved on what you follow');
    expect(forYouWords.nothing).toBe('Nothing new since your last look.');
    expect(forYouWords.older).toBe("Older moves are in each issue's Activity.");
    expect(forYouWords.failed).toBe('For you could not be loaded.');
  });

  it('says what the person did, in place of the reason', () => {
    expect(actedLine({ kind: 'commented', time: '09:41' })).toBe('You commented at 09:41');
    expect(actedLine({ kind: 'sent', time: '09:42', status: 'Ready for QA' })).toBe(
      'You sent it to Ready for QA at 09:42',
    );
    expect(actedLine({ kind: 'changed', time: '09:42' })).toBe('You changed it at 09:42');
  });
});

describe('For you words: mentions (plan task 4c.3)', () => {
  it('says each mention sentence, with the quote', () => {
    expect(say([act('mentioned', PIOTR)], 'can you check the tablets?')).toBe(
      '**Piotr** mentioned you: “can you check the tablets?”',
    );
    expect(say([act('mentioned', JAN, { status: 'Review' })], 'ready.')).toBe(
      '**Jan S.** moved it to Review and mentioned you: “ready.”',
    );
    expect(say([act('assigned_you', MAJA), act('mentioned', MAJA)], 'yours now.')).toBe(
      '**Maja W.** assigned it to you and mentioned you: “yours now.”',
    );
    expect(say([act('mentioned_in_description', TOM)])).toBe(
      '**Tom R.** mentioned you in the description',
    );
  });

  it('says an opened waiting mention as waiting since its time, from that mention alone', () => {
    const waiting: ForYouItem = {
      ...item(
        [act('assigned_you', MAJA, { at: '2026-11-30T08:00:00.000Z' }), act('mentioned', PIOTR)],
        'can you check?',
      ),
      waits: { since: AT, by: PIOTR, commentId: '019aa0c0-0000-7000-8000-0000000000c1' },
    };
    expect(read(waitingOf(waiting, ME, '08:52') ?? [])).toBe(
      'Waiting on your answer since 08:52 · **Piotr** mentioned you: “can you check?”',
    );
    expect(waitingOf(item([act('mentioned', PIOTR)]), ME, '08:52')).toBeNull();
  });

  it('says Nothing to answer, its toast, its command row and the line after it', () => {
    expect([
      releaseWords.button,
      releaseWords.toast('DSP-221'),
      releaseWords.command('DSP-221'),
      releaseWords.line('09:43'),
    ]).toEqual([
      'Nothing to answer',
      'Nothing to answer on DSP-221.',
      'Nothing to answer on DSP-221',
      'You said there was nothing to answer at 09:43',
    ]);
  });
});

describe('For you words: the foot line on the work (plan task 5.2)', () => {
  // Monday 30 November 2026, 09:40 in the browser's zone; the acts' times in it too.
  const NOW = new Date(2026, 10, 30, 9, 40);
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 10, day, hour, minute).toISOString();
  const relative = (when: Date) => (when.getDate() === 27 ? 'Fri 27 Nov' : 'yesterday');
  const foot = (given: ForYouItem) => read(footOf(given, ME, NOW, relative));
  const on = (acts: ForYouAct[], more: Partial<ForYouItem> = {}): ForYouItem => ({
    ...item(acts, 'can you check?'),
    at: acts.at(-1)?.at ?? AT,
    ...more,
  });

  it('says the newest run’s verb phrase capitalised, then who and when, with no quote', () => {
    expect(foot(on([act('mentioned', PIOTR, { at: at(30, 8, 52) })]))).toBe(
      '**Mentioned you** · Piotr · 08:52',
    );
    expect(foot(on([act('mentioned', JAN, { at: at(27, 11, 30), status: 'Review' })]))).toBe(
      '**Moved it to Review and mentioned you** · Jan S. · Fri 27 Nov',
    );
    expect(
      foot(
        on([
          act('assigned_you', MAJA, { at: at(27, 16, 10) }),
          act('mentioned', MAJA, { at: at(27, 16, 10) }),
        ]),
      ),
    ).toBe('**Assigned it to you and mentioned you** · Maja W. · Fri 27 Nov');
    expect(
      foot(on([act('blocker_closed', JAN, { at: at(27, 15, 45), blocker: { key: 'DSP-219' } })])),
    ).toBe('**Closed DSP-219, which blocked it** · Jan S. · Fri 27 Nov');
    expect(
      foot(on([act('delivered', JAN, { at: at(27, 8, 15), delivery: { key: 'DPF-140' } })])),
    ).toBe('**Closed DPF-140, which delivers this idea** · Jan S. · Fri 27 Nov');
    expect(foot(on([act('health', PIOTR, { at: at(27, 17, 5), health: 'at_risk' })]))).toBe(
      '**Set it to At risk** · Piotr · Fri 27 Nov',
    );
  });

  it('tells only the newest person’s acts, as one phrase', () => {
    expect(
      foot(
        on([
          act('commented', TOM, { at: at(29, 9, 0) }),
          act('assigned_you', PIOTR, { at: at(30, 8, 0) }),
        ]),
      ),
    ).toBe('**Assigned it to you** · Piotr · 08:00');
  });

  it('says the person’s own token as You … over MCP, with no name', () => {
    expect(
      foot(
        on([
          act('moved', ANNA, { at: at(30, 7, 30), viaMcp: true, status: 'Review' }),
          act('commented', ANNA, { at: at(30, 7, 30), viaMcp: true }),
        ]),
      ),
    ).toBe('**You moved it to Review and commented, over MCP** · 07:30');
  });

  it('says an opened mention still waiting as waiting since its time, by its author', () => {
    const waiting = on([act('mentioned', PIOTR, { at: at(27, 8, 52) })], {
      opened: true,
      waits: { since: at(27, 8, 52), by: PIOTR, commentId: '019aa0c0-0000-7000-8000-0000000000c1' },
    });
    expect(foot(waiting)).toBe('**Waiting on your answer since Fri 27 Nov** · Piotr');
    expect(footFaceOf(waiting)).toEqual(PIOTR);
  });

  it('draws a line only while not opened, or while a mention waits', () => {
    const fresh = on([act('assigned_you', PIOTR)]);
    expect(footsIt(fresh)).toBe(true);
    expect(footsIt({ ...fresh, opened: true })).toBe(false);
    expect(
      footsIt({
        ...fresh,
        opened: true,
        waits: { since: AT, by: PIOTR, commentId: '019aa0c0-0000-7000-8000-0000000000c1' },
      }),
    ).toBe(true);
  });

  it('finds the next key with a line in the view’s order, and none past the last', () => {
    const lines = new Map([
      ['DSP-2', on([act('assigned_you', PIOTR)])],
      ['DSP-4', on([act('assigned_you', PIOTR)], { opened: true })],
      ['DSP-5', on([act('mentioned', PIOTR)])],
    ]);
    const order = ['DSP-1', 'DSP-2', 'DSP-3', 'DSP-4', 'DSP-5', 'DSP-6'];
    expect(nextFor(order, lines, null)).toBe('DSP-2');
    expect(nextFor(order, lines, 'DSP-2')).toBe('DSP-5');
    expect(nextFor(order, lines, 'DSP-3')).toBe('DSP-5');
    expect(nextFor(order, lines, 'DSP-5')).toBeNull();
    expect(nextFor(order, new Map(), null)).toBeNull();
  });

  it('says the toast and the command row', () => {
    expect(nothingElse).toBe('Nothing else needs you here.');
    const run = vi.fn();
    const verb = nextForYouVerb(run);
    expect([verb.id, verb.label, verb.keys]).toEqual(['next-for-you', 'Next for you', 'N']);
    verb.open?.({ title: null, returnTo: null });
    expect(run).toHaveBeenCalledWith(null);
  });
});

describe('For you words: the desk (2026-12-21 design)', () => {
  it('has the desk’s own words, none with a digit', () => {
    expect(forYouWords.caption).toBe('What needs you and your work');
    expect(forYouWords.columns).toEqual({
      status: 'Status',
      issue: 'Issue',
      where: 'Where it stands',
      plan: 'Plan',
      when: 'Last move',
    });
    expect(forYouWords.groups).toEqual({
      progress: 'In progress',
      next: 'Next',
      waiting: 'Waiting on someone else',
      blocked: 'Blocked',
      done: 'Done lately',
    });
    expect([
      forYouWords.showAll,
      forYouWords.olderWork,
      forYouWords.coming,
      forYouWords.yoursNotDone,
      forYouWords.andOthers,
    ]).toEqual([
      'Show all your next work',
      "More is in each project's Issues.",
      'Coming',
      'Yours not done:',
      'and others',
    ]);
  });

  it('says each fact line', () => {
    const blocker = { key: 'DSP-7', status: 'In progress', assignee: JAN };
    expect(standsLine({ kind: 'blocked', blocker, more: false }, null)).toBe(
      'Blocked by DSP-7, In progress with Jan S.',
    );
    expect(
      standsLine(
        { kind: 'blocked', blocker: { ...blocker, status: 'To do', assignee: null }, more: false },
        null,
      ),
    ).toBe('Blocked by DSP-7, To do, nobody has it');
    expect(standsLine({ kind: 'blocked', blocker, more: true }, null)).toBe(
      'Blocked by DSP-7, In progress with Jan S. and other issues',
    );
    const reviewer = (name: string) => ({ login: name.toLowerCase(), name });
    expect(
      standsLine({ kind: 'review', number: 1163, reviewers: [reviewer('Jan S.')] }, null),
    ).toBe('#1163 waits for Jan S.’s review');
    expect(
      standsLine(
        { kind: 'review', number: 1163, reviewers: [reviewer('Jan S.'), reviewer('Tom R.')] },
        null,
      ),
    ).toBe('#1163 waits for Jan S.’s and Tom R.’s review');
    expect(
      standsLine(
        {
          kind: 'review',
          number: 1163,
          reviewers: [reviewer('Jan S.'), reviewer('Tom R.'), reviewer('tom-r')],
        },
        null,
      ),
    ).toBe('#1163 waits for Jan S.’s review and others’');
    expect(standsLine({ kind: 'customer', company: 'Northwind' }, null)).toBe('Northwind’s turn');
    const built = { kind: 'built' as const, project: 'Dispatch', key: 'DSP-25', more: false };
    expect(standsLine({ ...built, assignee: PIOTR }, null)).toBe('In Dispatch: Piotr has DSP-25');
    expect(standsLine({ ...built, assignee: null }, null)).toBe(
      'In Dispatch: DSP-25, nobody has it yet',
    );
    expect(standsLine({ ...built, assignee: PIOTR, more: true }, null)).toBe(
      'In Dispatch: Piotr has DSP-25, and other work',
    );
    expect(standsLine({ kind: 'no_pull_request' }, null)).toBe('No pull request yet');
    const back = { kind: 'moved_back' as const, by: MAJA, at: AT };
    expect(standsLine(back, { words: 'Thu 17 Dec', on: true })).toBe(
      'Moved back by Maja W. on Thu 17 Dec',
    );
    expect(standsLine(back, { words: 'yesterday', on: false })).toBe(
      'Moved back by Maja W. yesterday',
    );
  });

  it('says the plan: the sprint, the release and a request’s due time, late in words', () => {
    const plan = { sprint: 'Sprint 2', release: '1.1' };
    expect(planLine(plan, null)).toBe('Sprint 2 · 1.1');
    expect(planLine({ sprint: null, release: '1.2' }, null)).toBe('1.2');
    expect(planLine({ sprint: null, release: null }, null)).toBeNull();
    expect(
      planLine({ sprint: null, release: null }, { target: 'reply', when: '13:00', late: false }),
    ).toBe('Reply by 13:00');
    expect(planLine(plan, { target: 'solve', when: 'Tue 14:00', late: true })).toBe(
      'Sprint 2 · 1.1 · Solve late',
    );
  });

  it('says a sprint’s big line in its order: Began today, Last day, No working day left, then the working days left', () => {
    const sprint = (startDate: string, endDate: string, today: string) => ({
      project: { key: 'DSP', name: 'Dispatch' },
      name: 'Sprint 2',
      startDate,
      endDate,
      today,
    });
    // A one-day sprint begins and ends today: it began today.
    expect(sprintBig(sprint('2026-12-21', '2026-12-21', '2026-12-21'), 1)).toBe('Began today');
    expect(sprintBig(sprint('2026-12-14', '2026-12-21', '2026-12-21'), 1)).toBe('Last day');
    expect(sprintBig(sprint('2026-12-14', '2026-12-27', '2026-12-26'), 0)).toBe(
      'No working day left',
    );
    expect(sprintBig(sprint('2026-12-14', '2026-12-27', '2026-12-25'), 1)).toBe(
      '1 working day left',
    );
    expect(sprintBig(sprint('2026-12-14', '2026-12-27', '2026-12-21'), 5)).toBe(
      '5 working days left',
    );
    expect(endsLine('Sun 27 Dec')).toBe('Ends Sun 27 Dec');
  });

  it('says a release’s due day: today, tomorrow, a weekday within six days, a day further, and was due once passed', () => {
    expect(releaseBig(0, 'Monday', 'Mon 21 Dec')).toBe('Due today');
    expect(releaseBig(1, 'Tuesday', 'Tue 22 Dec')).toBe('Due tomorrow');
    expect(releaseBig(3, 'Thursday', 'Thu 24 Dec')).toBe('Due Thursday');
    expect(releaseBig(6, 'Sunday', 'Sun 27 Dec')).toBe('Due Sunday');
    expect(releaseBig(7, 'Monday', 'Mon 28 Dec')).toBe('Due Mon 28 Dec');
    expect(releaseBig(-4, 'Thursday', 'Thu 17 Dec')).toBe('Was due Thu 17 Dec');
  });

  it('says before which sprint a release is due', () => {
    expect(releaseUnder('Thu 24 Dec', 'Sprint 2')).toBe('Thu 24 Dec, before Sprint 2 ends');
    expect(releaseUnder('Sun 10 Jan', null)).toBe('Sun 10 Jan');
  });

  it('says a request’s due time and late', () => {
    expect(requestBig({ target: 'reply', when: '13:00', late: false })).toBe('Reply by 13:00');
    expect(requestBig({ target: 'solve', when: 'Tue 14:00', late: false })).toBe(
      'Solve by Tue 14:00',
    );
    expect(requestBig({ target: 'reply', when: '13:00', late: true })).toBe('Reply late');
    expect(requestBig({ target: 'solve', when: 'Tue 14:00', late: true })).toBe('Solve late');
  });
});

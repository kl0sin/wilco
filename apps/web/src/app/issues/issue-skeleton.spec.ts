import { TestBed } from '@angular/core/testing';
import { declared } from '../ui/atoms/testing';
import type { IdeaRow, IdeasBoard } from '@wilco/contracts';
import { IDEA_FIELDS, IDEA_PEOPLE, ideasBoard } from '../ideas/testing';
import {
  READER_DETAILS,
  TEMPLATE_DETAILS,
  ideaShapeOf,
  type IdeaShape,
} from './idea-skeleton-head';
import type { IssueHint } from '../commands/issue-hints';
import { IssueSkeleton } from './issue-skeleton';
import type { SkeletonCrumbs } from './issue-crumbs-skeleton';

const FULL: IdeaShape = { share: 'line', last: 'sentence' };

async function render(
  part: 'all' | 'body' = 'all',
  framed = false,
  idea: IdeaShape | null = null,
  hint: IssueHint | null = null,
) {
  const fixture = TestBed.createComponent(IssueSkeleton);
  fixture.componentRef.setInput('part', part);
  fixture.componentRef.setInput('framed', framed);
  fixture.componentRef.setInput('idea', idea);
  fixture.componentRef.setInput('hint', hint);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('IssueSkeleton', () => {
  it('draws only what stands under the header with part body, its cards waiting out the busy delay themselves (issue preview plan, task 2b.1)', async () => {
    const el = await render('body');
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.classList.contains('body-only'),
    ]).toEqual([['rail', 'body'], true]);
  });
  it('draws the header, the rail’s eleven rows, the description and two activity rows on the page’s areas, with no text', async () => {
    const el = await render();
    expect([
      [...el.children].map((part) => part.classList[0]),
      el.querySelectorAll('.rail .row').length,
      el.querySelectorAll('.description .line').length,
      el.querySelectorAll('.entry').length,
      el.textContent?.trim(),
    ]).toEqual([['head', 'rail', 'body'], 11, 3, 2, '']);
  });
  // Review-skeletons minor 16: the page's card held 8 rows against the drawn 11, and grew when the issue landed.
  it('draws the rail as tall as the drawn one at every width Details is open: eleven rows, the group gap before Type and Created, on a sheet 640 to 960 wide the plan from Sprint on the right', async () => {
    const el = await render();
    const rows = [...el.querySelectorAll<HTMLElement>('.rail .rows > .row')];
    const marked = (name: string) =>
      rows.flatMap((row, at) => (row.classList.contains(name) ? [at] : []));
    expect([
      rows.length,
      rows.filter((row) => declared(row, 'display').endsWith('none')).length,
      marked('group'),
      declared(rows[3]!, 'margin-block-start'),
      marked('column-start'),
    ]).toEqual([11, 0, [3, 10], 'var(--space-2) | var(--issue-skeleton-group)', [6]]);
  });
  // Review-phone minor 7: the plain issue's eleven rows stood for every issue, so the card shrank when an epic (−30), a Simple project's issue (−60) or one with sprints off (−30) arrived.
  it('draws Details as the project and the row say it will: an epic’s Colour for Parent and no Size unless sized, no Parent without an epic type, no Sprint with sprints off, Environment once the project’s code says it has some; the right column from the first plan row', async () => {
    const plain: IssueHint = {
      title: 'Retry queue stalls',
      status: { name: 'To do', color: 'grey', category: 'todo' },
      type: { name: 'Task', icon: 'task' },
    };
    const shape = async (
      hint: IssueHint | null,
      project: { sprints?: boolean; environments?: boolean } | null = null,
    ) => {
      const fixture = TestBed.createComponent(IssueSkeleton);
      fixture.componentRef.setInput('hint', hint);
      fixture.componentRef.setInput('project', project);
      await fixture.whenStable();
      const rows = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll('.rail .rows > .row'),
      ];
      const marked = (name: string) =>
        rows.flatMap((row, at) => (row.classList.contains(name) ? [at] : []));
      return [rows.length, marked('group'), marked('column-start')];
    };
    const epic = { ...plain, type: { name: 'Epic', icon: 'epic' }, epicColor: 'olive' as const };
    expect([
      await shape(null),
      await shape({ ...plain, epics: true }, { sprints: true, environments: false }),
      await shape({ ...epic, size: null }),
      await shape({ ...epic, size: 'L' }),
      await shape({ ...plain, epics: false }),
      await shape(plain, { sprints: false }),
      await shape({ ...plain, epics: false }, { sprints: false }),
      await shape(plain, { environments: true }),
    ]).toEqual([
      [11, [3, 10], [6]],
      [11, [3, 10], [6]],
      [10, [3, 9], [5]],
      [11, [3, 10], [6]],
      [10, [3, 9], [6]],
      [10, [3, 9], [6]],
      [9, [3, 8], [6]],
      [12, [3, 11], [6]],
    ]);
  });
  it('draws a header as tall as the page’s: the crumbs, the key line, a title of two lines, the status row with Send to, the two copies and Assigned to, and the follow line; in a frame no crumbs and no help’s room', async () => {
    const parts = (el: HTMLElement) =>
      [...el.querySelector('.head')!.children].map((part) => part.classList[0]);
    const page = await render();
    const frame = await render('all', true);
    expect([
      parts(page),
      page.querySelectorAll('.title > .wl-skeleton').length,
      [...page.querySelector('.status')!.children].map((part) => part.classList[0]),
      page.querySelectorAll('.copies .copy > .wl-skeleton').length,
      declared(page.querySelector('.head')!, 'padding-inline-end'),
      parts(frame),
      frame.querySelector('.head')!.classList.contains('framed'),
    ]).toEqual([
      ['crumbs', 'key', 'title', 'status', 'wl-skeleton'],
      2,
      ['wl-skeleton', 'wl-skeleton', 'copies', 'wl-skeleton'],
      2,
      'var(--issue-skeleton-help)',
      ['key', 'title', 'status', 'wl-skeleton'],
      true,
    ]);
  });
  // Review-phone I-2: one line of bars stood for the crumbs, and a long project name or epic moved the page down when the issue arrived.
  it('lays out the page’s crumbs as they will be drawn, over the help’s room: an idea’s project, Ideas and its title’s least room; an issue’s tile and project, Issues, its epic and its key; a project not read yet as a bar', async () => {
    const drawn = async (crumbs: SkeletonCrumbs) => {
      const fixture = TestBed.createComponent(IssueSkeleton);
      fixture.componentRef.setInput('crumbs', crumbs);
      await fixture.whenStable();
      const strip = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '.head > app-issue-crumbs-skeleton',
      )!;
      return [
        strip.className,
        [...strip.children].map((part) =>
          [
            part.localName.startsWith('app-') ? part.localName : part.className,
            part.querySelector('.tile') ? 'tile' : '',
            part.querySelector('.name') ? 'bar' : '',
            part.textContent?.trim(),
          ]
            .filter(Boolean)
            .join(' '),
        ),
        declared(strip, 'margin-inline-end'),
      ];
    };
    expect([
      await drawn({ idea: true, project: 'Dispatch north yard crews' }),
      await drawn({ idea: true, project: null }),
      await drawn({
        idea: false,
        project: 'Dispatch',
        epic: 'Night shift handover for the whole yard',
        key: 'DSP-12',
      }),
      (await drawn({ idea: false, project: null, epic: null, key: 'DSP-12' }))[1],
    ]).toEqual([
      [
        'wl-crumbs crumbs',
        ['crumb Dispatch north yard crews', 'sep', 'crumb Ideas', 'sep', 'wl-crumb-title title'],
        'calc(-1 * var(--issue-skeleton-help))',
      ],
      ['wl-crumbs crumbs', ['crumb Ideas', 'sep', 'wl-crumb-title title'], expect.anything()],
      [
        'wl-crumbs crumbs',
        [
          'crumb tile Dispatch',
          'sep',
          'crumb Issues',
          'sep',
          'crumb epic Night shift handover for the whole yard',
          'sep',
          'app-skeleton-words DSP-12',
        ],
        expect.anything(),
      ],
      ['crumb tile bar', 'sep', 'crumb Issues', 'sep', 'app-skeleton-words DSP-12'],
    ]);
  });
  it('draws an idea’s header for a key known to be an idea’s: the crumbs, then the stage’s key line, a display title of two lines, the follow line, the pitch of two lines, Raised by, the share with its line, and the latest update with its sentence, no status row; under 640 a line more for the title and the pitch (not in a frame) and a second for the sentence; in a frame no crumbs', async () => {
    const page = await render('all', false, FULL);
    const frame = await render('all', true, FULL);
    const head = (el: HTMLElement) =>
      [...el.querySelector('.head')!.children].map((part) =>
        part.localName.startsWith('app-') ? part.localName : part.classList[0],
      );
    const idea = page.querySelector('app-idea-skeleton-head')!;
    expect([
      head(page),
      [...idea.children].map((part) => part.className),
      idea.querySelectorAll('.title > .wl-skeleton:not(.small)').length,
      idea.querySelectorAll('.pitch > .line:not(.small)').length,
      [
        idea.querySelector('.title > .small')!,
        idea.querySelector('.pitch > .small')!,
        idea.querySelector('.say > .narrow')!,
      ].map((line) => [declared(line, 'display'), declared(line, 'display', 'width < 640px')]),
      page.querySelector('.status'),
      head(frame),
      [idea, frame.querySelector('app-idea-skeleton-head')!].map((part) =>
        part.classList.contains('framed'),
      ),
      page.textContent?.trim(),
    ]).toEqual([
      ['crumbs', 'app-idea-skeleton-head'],
      ['key', 'title', 'line follow', 'pitch', 'line raised', 'share', 'line now', 'say'],
      2,
      2,
      [
        ['block | none', 'flex | flex'],
        ['flex | none', 'flex | flex'],
        ['flex | none', 'flex | flex'],
      ],
      null,
      ['app-idea-skeleton-head'],
      [false, true],
      // No words but the template's long term, laid out unseen in Details.
      'Customer segments',
    ]);
  });
  it('draws the share alone, "Not in delivery yet" or neither, and the last line signed with its sentence, signed alone, "No update yet" or none, as the Ideas list’s row says the idea holds', async () => {
    const parts = async (shape: IdeaShape) =>
      [...(await render('all', false, shape)).querySelector('app-idea-skeleton-head')!.children]
        .slice(5)
        .map((part) => `${part.className}${part.querySelector('.share-line') ? '+line' : ''}`);
    expect([
      await parts(FULL),
      await parts({ share: 'bar', last: 'signed' }),
      await parts({ share: 'not-yet', last: 'alone' }),
      await parts({ share: null, last: null }),
    ]).toEqual([
      ['share+line', 'line now', 'say'],
      ['share', 'line now'],
      ['not-yet', 'line now alone'],
      [],
    ]);
    const say = async (last: IdeaShape['last']) =>
      (await render('all', false, { share: 'bar', last })).querySelectorAll('.say > .line').length;
    // A health-only update's "Set to At risk" never wraps: no second line for a narrow column.
    expect([await say('sentence'), await say('set')]).toEqual([2, 1]);
  });
  it('draws the reader’s line last for a person not on the board, a second line under 640 on the page, as a phone’s column wraps it (a frame’s is wide enough for one)', async () => {
    const reader = async (shape: IdeaShape) =>
      [
        ...(await render('all', false, shape)).querySelectorAll(
          'app-idea-skeleton-head > .reader > .line',
        ),
      ].map((line) => line.className);
    expect([await reader({ ...FULL, reader: true }), await reader(FULL)]).toEqual([
      ['line', 'line small'],
      [],
    ]);
    const el = await render('all', false, { share: null, last: null, reader: true });
    expect(el.querySelector('app-idea-skeleton-head')!.lastElementChild?.className).toBe('reader');
  });
  describe('reads an idea’s shape from its row on the Ideas list, as its header draws it', () => {
    const BEING_BUILT = { id: 'built', category: 'in_progress' };
    const SHIPPED = { id: 'shipped', name: 'Shipped', category: 'done' };
    const NOT_DOING = { id: 'not-doing', name: 'Not doing', category: 'done' };
    const board = {
      statuses: [BEING_BUILT, SHIPPED, NOT_DOING],
      fields: [{ id: 'target-field', role: 'target', name: 'Target' }],
      view: { columns: [] },
      you: { onBoard: true },
      project: { archived: false },
    } as unknown as IdeasBoard;
    const row = (
      delivery: Partial<IdeaRow['delivery']>,
      body: string | null,
      more: Partial<Omit<IdeaRow, 'delivery'>> = {},
    ) =>
      ({
        status: { ...BEING_BUILT, name: 'Being built' },
        owner: null,
        customValues: {},
        doneWords: null,
        delivery: {
          attached: true,
          empty: false,
          done: 20,
          inProgress: 0,
          doneWeekAgo: 20,
          ...delivery,
        },
        latestUpdate: body === null ? null : { body },
        ...more,
      }) as IdeaRow;
    const words = (note: string | null) => ({
      note,
      by: { id: 'p', name: 'Olek B.', image: null },
      at: '2026-12-01T10:00:00Z',
    });
    it('with no row, the whole header (its share “Not in delivery yet”, as most open ideas’), and Details as the template board draws them (16 rows in five groups, Customer segments on two lines)', () => {
      const cold = ideaShapeOf(undefined, board);
      expect([cold.share, cold.last, cold.words]).toEqual(['not-yet', 'sentence', undefined]);
      expect([
        TEMPLATE_DETAILS.groups.map((group) => group.length),
        TEMPLATE_DETAILS.groups.flat().indexOf('Customer segments'),
        TEMPLATE_DETAILS.left,
      ]).toEqual([[5, 4, 4, 2, 1], 11, 2]);
    });
    it('takes the row’s stage, title, pitch and update sentence, each drawn on its own lines in the header’s type; an idea without a pitch draws none (minors round 2)', async () => {
      const said = ideaShapeOf(
        row({}, 'Tunnel test passed.', { title: 'Offline maps', pitch: '' }),
        board,
      );
      const el = await render('all', false, {
        ...said,
        words: {
          stage: 'New, waiting to be looked at',
          title: 'Offline maps',
          pitch: 'Drivers keep their route in a tunnel.',
          say: 'Two depots tried it.',
        },
      });
      const bare = await render('all', false, said);
      expect([
        said.words,
        el.querySelector('app-skeleton-stage')?.textContent?.trim(),
        // Unseen as app-skeleton-words' words are (review minor 7), not a transparent colour.
        declared(el.querySelector('app-skeleton-stage .pill > span')!, 'visibility'),
        [...el.querySelectorAll('app-skeleton-words')].map((part) => [
          part.classList[0],
          part.textContent?.trim(),
        ]),
        el.querySelector('app-idea-skeleton-head .pitch'),
        [...bare.querySelectorAll('app-skeleton-words')].map((part) => part.classList[0]),
      ]).toEqual([
        { stage: 'Being built', title: 'Offline maps', pitch: '', say: 'Tunnel test passed.' },
        'New, waiting to be looked at',
        'hidden',
        [
          ['idea-title', 'Offline maps'],
          ['idea-pitch', 'Drivers keep their route in a tunnel.'],
          ['idea-say', 'Two depots tried it.'],
        ],
        null,
        ['idea-title', 'idea-say'],
      ]);
    });
    it('Details as the idea’s part will count them: every field the board shows for a person on it, only those with a value for a reader, each field’s term by its name (laid out as the rail lays it, review-phone fix round); the stage and owner the summary says', () => {
      const values = { [IDEA_FIELDS.goal.id]: 'Fewer calls to the depot' };
      const idea = row({}, 'x', {
        customValues: values,
        owner: IDEA_PEOPLE.jan,
        status: { ...BEING_BUILT, name: 'Being worked out' } as IdeaRow['status'],
      });
      const shape = (onBoard: boolean, archived = false) =>
        ideaShapeOf(
          idea,
          ideasBoard({
            statuses: board.statuses,
            you: { onBoard, admin: false },
            project: { key: 'IDEA', name: 'Ideas', archived },
          }),
        ).details;
      expect(shape(true)).toEqual({
        groups: [
          [false, false, 'Horizon', false, false],
          ['Impact', 'Effort', 'Category', 'Confidence'],
          ['Goal', 'Area', 'Customer segments', 'Customers'],
          ['Start', 'Target'],
          [false],
        ],
        left: 2,
        summary: ['Being worked out'.length, IDEA_PEOPLE.jan.name.length],
      });
      const reader = { groups: [[false, false, false, false], ['Goal'], [false]], left: 1 };
      expect([shape(false), shape(true, true)]).toEqual([
        { ...reader, summary: [16, IDEA_PEOPLE.jan.name.length] },
        { ...reader, summary: [16, IDEA_PEOPLE.jan.name.length] },
      ]);
      expect(ideaShapeOf(row({}, 'x'), null).details?.groups).toEqual(TEMPLATE_DETAILS.groups);
    });
    it('with no row: the board’s own fields when it was read, else the template board’s for a person on it and the usual reader’s (who, Impact, Effort, Area, Key) for one who only reads, by the session’s place', () => {
      const on = { onBoard: true, archived: false };
      const off = { onBoard: false, archived: false };
      const sizes = (shape: IdeaShape) => shape.details?.groups.map((group) => group.length);
      expect([
        ideaShapeOf(undefined, null, on).details,
        ideaShapeOf(undefined, null, null).details,
        ideaShapeOf(undefined, null, off).details,
        ideaShapeOf(undefined, null, { onBoard: true, archived: true }).details,
      ]).toEqual([TEMPLATE_DETAILS, TEMPLATE_DETAILS, READER_DETAILS, READER_DETAILS]);
      expect([READER_DETAILS.groups.map((group) => group.length), READER_DETAILS.left]).toEqual([
        [5, 2, 1, 1],
        2,
      ]);
      const extra = { ...IDEA_FIELDS.goal, id: 'extra', name: 'Cost', role: null };
      expect([
        sizes(
          ideaShapeOf(
            undefined,
            ideasBoard({ fields: [...Object.values(IDEA_FIELDS), extra] }),
            off,
          ),
        ),
        sizes(ideaShapeOf(undefined, ideasBoard({ you: { onBoard: false, admin: false } }), on)),
        sizes(ideaShapeOf(row({}, 'x'), null, off)),
      ]).toEqual([
        [5, 4, 4, 2, 1, 1],
        [5, 2, 1, 1],
        [5, 2, 1, 1],
      ]);
      expect(ideaShapeOf(row({}, 'x'), null, off).details?.summary).toEqual([11, 10]);
    });
    it('the reader’s line for a person not on a live board, by the board’s answer or else the session’s place; none while unknown', () => {
      const off = { onBoard: false, archived: false };
      const reader = (shape: IdeaShape) => shape.reader;
      expect([
        reader(ideaShapeOf(undefined, null, off)),
        reader(ideaShapeOf(row({}, 'x'), null, off)),
        reader(ideaShapeOf(undefined, null, { onBoard: false, archived: true })),
        reader(ideaShapeOf(undefined, null, { onBoard: true, archived: false })),
        reader(ideaShapeOf(undefined, null, null)),
        reader(ideaShapeOf(row({}, 'x'), ideasBoard({ you: { onBoard: false, admin: false } }))),
        reader(ideaShapeOf(row({}, 'x'), ideasBoard(), off)),
      ]).toEqual([true, true, false, false, false, true, false]);
    });
    it('the share with its line when some is moving or it grew in a week, else alone; "Not in delivery yet" when nothing is attached', () => {
      expect([
        ideaShapeOf(row({ inProgress: 10 }, 'Tunnel test passed.'), board).share,
        ideaShapeOf(row({ doneWeekAgo: 10 }, 'x'), board).share,
        ideaShapeOf(row({ done: 100, inProgress: 10, doneWeekAgo: 100 }, 'x'), board).share,
        ideaShapeOf(row({ attached: false, done: 0, doneWeekAgo: 0 }, 'x'), board).share,
      ]).toEqual(['line', 'line', 'bar', 'not-yet']);
    });
    it('the share’s line for a Target alone, even with nothing moving', () => {
      const target = (value: string | null) =>
        ideaShapeOf(
          row({}, 'x', { customValues: value === null ? {} : { 'target-field': value } }),
          board,
        ).share;
      expect([target('2027-01-31'), target(null), target('')]).toEqual(['line', 'bar', 'bar']);
    });
    it('the sentence under any update of an open idea, a health-only one’s short "Set to At risk" too, and "No update yet" without one', () => {
      expect([
        ideaShapeOf(row({}, 'Tunnel test passed.'), board).last,
        ideaShapeOf(row({}, ''), board).last,
        ideaShapeOf(row({}, null), board).last,
      ]).toEqual(['sentence', 'set', 'alone']);
    });
    it('a done idea: never "Not in delivery yet", its last line from its done words, not its updates, and no Post an update in it (an open one’s has it)', () => {
      expect(ideaShapeOf(row({}, 'x'), board).post).toBe(true);
      const done = (status: object, note: string | null | undefined, attached = false) =>
        (({ share, last, post }) => ({ share, last, post }))(
          ideaShapeOf(
            row({ attached }, 'An old update.', {
              status: status as IdeaRow['status'],
              doneWords: note === undefined ? null : words(note),
            }),
            board,
          ),
        );
      expect([
        done(SHIPPED, 'Live in every depot.'),
        done(SHIPPED, null),
        done(SHIPPED, undefined),
        done(NOT_DOING, 'Carriers do it already.', true),
        done(NOT_DOING, null),
        done(NOT_DOING, undefined),
      ]).toEqual([
        { share: null, last: 'sentence', post: false },
        { share: null, last: 'signed', post: false },
        { share: null, last: 'signed', post: false },
        { share: 'bar', last: 'sentence', post: false },
        { share: null, last: 'signed', post: false },
        { share: null, last: null, post: false },
      ]);
    });
  });
  it('keeps Details open in a frame, as the frame draws it at every width: all eleven rows of a plain issue with the rail’s group gap, never the page’s closed Details under 640', async () => {
    const page = await render('body');
    const frame = await render('body', true);
    const narrow = 'width < 640px';
    expect([
      frame.classList.contains('framed'),
      declared(frame.querySelector('.row.group')!, 'margin-block-start'),
      declared(frame.querySelector('.rows')!, 'display', narrow),
      declared(frame.querySelector('.summary')!, 'display', narrow),
      declared(frame, '--issue-skeleton-row', narrow),
      declared(page.querySelector('.rows')!, 'display', narrow),
      declared(page.querySelector('.summary')!, 'display', narrow),
    ]).toEqual([
      true,
      'var(--space-2) | var(--issue-skeleton-group)',
      '',
      '',
      'var(--control-lg) | var(--control-lg)',
      'none | none',
      'flex | flex',
    ]);
  });
  it('draws what the page shows under 640 too: the closed Details with its summary’s four labels (status, assignee, type, priority) wrapping as the rail’s, and each entry’s time with its sentence', async () => {
    const el = await render();
    expect([
      [...el.querySelectorAll<HTMLElement>('.rail .summary .wl-skeleton')].map((bar) =>
        bar.style.getPropertyValue('--w'),
      ),
      [...el.querySelectorAll('.entry')].map((entry) =>
        [...(entry.querySelector('.text')?.children ?? [])].map((part) => part.classList[1]),
      ),
    ]).toEqual([
      ['55px', '74px', '49px', '72px'],
      [
        ['sentence', 'time'],
        ['sentence', 'time'],
      ],
    ]);
  });
  it('takes what a row said of the issue (minors round 2): the title’s own words, unseen, under its bars; a done issue’s row without Send to or the line to copy; the project’s fields as Details’ last group', async () => {
    const el = await render('all', false, null, {
      title: 'Retry queue stalls',
      status: { name: 'Done', color: 'green', category: 'done' },
      type: { name: 'Task', icon: 'task' },
      assignee: null,
      priority: 'low',
      size: 'M',
      may: true,
      next: null,
      fields: 2,
    });
    const words = el.querySelector<HTMLElement>('.title > app-skeleton-words')!;
    const rows = [...el.querySelectorAll('.rail .rows > .row')];
    expect([
      words.textContent?.trim(),
      declared(words.querySelector('.words')!, 'visibility'),
      words.querySelectorAll('.wl-skeleton').length > 0,
      [...el.querySelector('.status')!.children].map((part) => part.classList[0]),
      el.querySelectorAll('.copies .copy').length,
      rows.length,
      rows.flatMap((row, at) => (row.classList.contains('group') ? [at] : [])),
    ]).toEqual([
      'Retry queue stalls',
      'hidden',
      true,
      ['wl-skeleton', 'copies', 'said'],
      1,
      13,
      // The fields' group before Created's, as the rail draws them.
      [3, 10, 12],
    ]);
  });
  it('lays out the status row and the closed Details’ labels the row said, unseen under bars, so they wrap where the drawn ones will (review I1)', async () => {
    const el = await render('all', false, null, {
      title: 'Gate scanner reads the wrong bay at night',
      status: { name: 'In progress', color: 'blue', category: 'in_progress' },
      type: { name: 'Bug', icon: 'bug' },
      assignee: { id: 'p1', name: 'Rosa Teodora Wiśniewska-Kowalczyk', image: null },
      priority: 'high',
      size: null,
      may: true,
      next: { name: 'Code review', color: 'violet' },
      fields: 0,
    });
    const status = el.querySelector('.status')!;
    const summary = [...el.querySelectorAll<HTMLElement>('.summary > app-skeleton-words')];
    expect([
      [...status.querySelectorAll('.named')].map((box) => box.textContent?.trim()),
      declared(status.querySelector('.named > span')!, 'visibility'),
      status.querySelector('.assigned')?.textContent?.replace(/\s+/g, ' ').trim(),
      status.querySelectorAll('.copies .copy').length,
      summary.map((label) => label.querySelector('.words > *')?.localName),
      summary[1]?.textContent?.trim(),
      el.querySelectorAll('.body > .links > .wl-skeleton').length,
    ]).toEqual([
      ['In progress', 'Send to Code review'],
      'hidden',
      'Assigned to Rosa Teodora Wiśniewska-Kowalczyk',
      2,
      ['app-status-label', 'app-person-label', 'app-type-label', 'app-priority-label'],
      'Rosa Teodora Wiśniewska-Kowalczyk',
      2,
    ]);
  });
  // Minors round 5: an epic's header draws its share beside the status ("No issues yet", or the bar and "40% done"), which the skeleton's head did not: the copies (1440) or Send to (390) dropped a row when the epic arrived.
  it('lays out an epic’s share after the status as its header draws it, unseen under a bar: the bar and its words from the list row’s counts, "No issues yet" with none, the bar with a share of two digits when no row said the counts; none for a standard issue', async () => {
    const epic = (children?: IssueHint['children']): IssueHint => ({
      title: 'Night shift handover',
      status: { name: 'To do', color: 'grey', category: 'todo' },
      type: { name: 'Epic', icon: 'epic' },
      epicColor: 'olive',
      ...(children !== undefined && { children }),
    });
    const share = async (hint: IssueHint) => {
      const el = await render('all', false, null, hint);
      const said = el.querySelector('.status > app-skeleton-words.share');
      return said
        ? [
            [...el.querySelector('.status')!.children].indexOf(said),
            said.querySelector('.words > app-share-bar')?.textContent?.replace(/\s+/g, ' ').trim(),
            declared(said.querySelector('.words')!, 'visibility'),
          ]
        : null;
    };
    expect([
      await share(epic({ todo: 2, inProgress: 1, done: 2 })),
      await share(epic({ todo: 0, inProgress: 0, done: 0 })),
      await share(epic()),
      await share({ ...epic(), epicColor: null, type: { name: 'Task', icon: 'task' } }),
      // For you says the type alone (round 7).
      await share({
        title: 'Night shift handover',
        status: { name: 'To do', color: 'grey', category: 'todo' },
        type: { name: 'Epic', icon: 'epic' },
      }),
    ]).toEqual([
      [1, '40% done', 'hidden'],
      [1, 'No issues yet', 'hidden'],
      [1, '40% done', 'hidden'],
      null,
      [1, '40% done', 'hidden'],
    ]);
  });
  it('lays out the epic a row said twice, unseen: in the key line and in the Parent row, so a long name takes its lines in both (round 7)', async () => {
    const title = 'Driver app works offline in tunnels and car parks';
    const el = await render('all', false, null, {
      title: 'Retry queue stalls',
      status: { name: 'To do', color: 'grey', category: 'todo' },
      type: { name: 'Task', icon: 'task' },
      epicColor: null,
      epic: { key: 'DSP-180', title, color: 'violet' },
    });
    expect(
      ['.keyline > .epic', '.rail .rows > .row app-skeleton-parent'].map((each) => {
        const tag = el.querySelector(`${each} app-epic-tag`)!;
        return [tag.textContent?.trim(), getComputedStyle(tag).visibility];
      }),
    ).toEqual([
      [title, 'hidden'],
      [title, 'hidden'],
    ]);
  });
  it('keeps the default room for what the row did not say (For you: no assignee, priority or project), and leaves out Send to, the line to copy and Linked issues for a person who may not work on the issue', async () => {
    const forYou = await render('all', false, null, {
      title: 'Route export',
      status: { name: 'To do', color: 'grey', category: 'todo' },
      type: { name: 'Task', icon: 'task' },
    });
    const reader = await render('all', false, null, {
      title: 'Route export',
      status: { name: 'To do', color: 'grey', category: 'todo' },
      type: { name: 'Task', icon: 'task' },
      assignee: null,
      priority: 'medium',
      may: false,
      next: null,
    });
    expect([
      [...forYou.querySelector('.status')!.children].map((part) => part.classList[1]),
      [...forYou.querySelectorAll<HTMLElement>('.summary > .wl-skeleton')].map((bar) =>
        bar.style.getPropertyValue('--w'),
      ),
      forYou.querySelectorAll('.copies .copy').length,
      [...reader.querySelector('.status')!.children].map((part) => part.classList[1]),
      reader.querySelectorAll('.copies .copy').length,
      reader.querySelectorAll('.body > .links').length,
    ]).toEqual([
      ['pill', 'send', undefined, 'assignee'],
      ['74px', '72px'],
      2,
      ['pill', undefined, 'assigned'],
      1,
      0,
    ]);
  });
  it('draws an idea’s Details as its shape says: its groups behind the rail’s gap at every width, the right column from the third, a long term laid out by its name, and one summary line for the stage and the owner', async () => {
    const el = await render('all', false, FULL);
    const rows = [...el.querySelectorAll('.rail .rows > .row')];
    const marked = (name: string) =>
      rows.flatMap((row, at) => (row.classList.contains(name) ? [at] : []));
    const summary = [...el.querySelectorAll<HTMLElement>('.summary > .wl-skeleton')];
    expect([
      rows.length,
      marked('group'),
      marked('column-start'),
      rows.flatMap((row, at) => (row.querySelector('.term-words') ? [at] : [])),
      rows[11]!.querySelector('.term-words')?.textContent?.trim(),
      declared(rows[5]!, 'margin-block-start'),
      summary.map((bar) => bar.style.getPropertyValue('--w')),
      declared(el.querySelector('.summary')!, 'flex-flow'),
    ]).toEqual([
      16,
      [5, 9, 13, 15],
      [9],
      [11],
      'Customer segments',
      'var(--space-2) | var(--issue-skeleton-group)',
      ['98px', '65px'],
      'wrap',
    ]);
    const reader = await render('all', false, {
      ...FULL,
      details: { groups: [[false, false, false, false], [false]], left: 1, summary: [30, 10] },
    });
    expect(reader.querySelectorAll('.rail .rows > .row').length).toBe(5);
  });
  // Review-phone fix round: a guess by length ("over 16 characters wraps") missed terms such as "Horizon (Ideas 7)" and names of three lines by a line, so the card grew when the idea arrived.
  it('lays a field’s term out by its name, unseen, in the rail’s term column and type, so its row is as tall as the drawn one whatever the name’s lines', async () => {
    const name = 'Depots the night shift reaches (Ideas 7)';
    const el = await render('all', false, {
      ...FULL,
      details: { groups: [[false, 'Horizon'], [name], [false]], left: 1, summary: [30, 10] },
    });
    const rows = [...el.querySelectorAll<HTMLElement>('.rail .rows > .row')];
    const words = el.querySelector<HTMLElement>('.rows .term-words')!;
    expect([
      rows.map((row) => row.querySelector('.term-words')?.textContent?.trim() ?? null),
      [...rows[2]!.children].map((part) => part.classList.value),
      [
        declared(words, 'visibility'),
        declared(words, 'inline-size'),
        declared(words, 'margin-inline-end'),
        declared(words, 'font-size'),
        declared(words, 'line-height'),
        declared(words, 'padding-block'),
      ],
    ]).toEqual([
      [null, 'Horizon', name, null],
      ['wl-skeleton term', 'term-words', 'wl-skeleton value'],
      [
        'hidden',
        'var(--term-w)',
        'calc(-1 * var(--term-w) - var(--space-32))',
        'var(--fs-small)',
        'var(--lh-small)',
        'calc((var(--issue-skeleton-row) - var(--lh-small)) / 2)',
      ],
    ]);
  });
  it('starts the rail’s values where the rail’s own values start, and draws the time as wide as frame 01', async () => {
    const el = await render();
    expect([
      declared(el.querySelector('.rail .row')!, 'gap'),
      declared(el.querySelector('.time')!, 'inline-size'),
    ]).toEqual(['var(--space-32)', 'var(--issue-skeleton-time)']);
  });
});

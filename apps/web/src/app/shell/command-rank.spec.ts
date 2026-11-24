import { normaliseQuery, rank, scoreText, type RankRow } from './command-rank';

let order = 0;
const row = (
  id: string,
  kind: RankRow['kind'],
  group: RankRow['group'],
  text: string,
  more: Partial<RankRow> = {},
): RankRow => ({
  id,
  kind,
  group,
  order: order++,
  text,
  ofCurrentProject: false,
  ...more,
});

/** The board of Dispatch for Anna K., with Depot floor as the other project, and the rows later parts add as fixtures (Move, New issue, End the sprint, Sign out). */
function board(): RankRow[] {
  order = 0;
  const here = { ofCurrentProject: true };
  return [
    row('move', 'action', 'subject', 'Move DSP-14 to…', {
      ...here,
      synonyms: ['status', 'done', 'resolve'],
    }),
    row('new-issue', 'action', 'project', 'New issue', {
      ...here,
      newIssue: true,
      synonyms: ['create', 'add'],
    }),
    row('end-sprint', 'action', 'project', 'End Route stability now…', {
      ...here,
      typedOnly: true,
      phrases: ['End the sprint', 'end sprint', 'finish sprint'],
    }),
    row('dsp-issues', 'page', 'project', 'Issues', here),
    row('dsp-backlog', 'page', 'project', 'Backlog', here),
    row('dsp-board', 'page', 'project', 'Board', { ...here, current: true }),
    row('dsp-members', 'page', 'project', 'Members', here),
    row('dsp-settings', 'page', 'project', 'Settings', here),
    row('dpf', 'project', 'projects', 'Depot floor', { altText: 'DPF' }),
    row('dsp', 'project', 'projects', 'Dispatch', {
      altText: 'DSP',
      typedOnly: true,
      ownProjectRow: true,
    }),
    row('dpf-board', 'page', 'pages', 'Board in Depot floor', { typedOnly: true }),
    row('dpf-backlog', 'page', 'pages', 'Backlog in Depot floor', { typedOnly: true }),
    row('new-project', 'page', 'pages', 'New project', { typedOnly: true }),
    row('people', 'page', 'workspace', 'People', { typedOnly: true }),
    row('theme', 'general', 'general', 'Switch to the dark theme', {
      synonyms: ['theme', 'dark', 'light'],
    }),
    row('connect', 'page', 'general', 'Connect your assistant'),
    row('auto', 'general', 'general', 'Use the Auto theme', {
      typedOnly: true,
      phrases: ['Use the Auto theme', 'auto theme', 'system theme'],
    }),
    row('sign-out', 'general', 'general', 'Sign out', {
      typedOnly: true,
      phrases: ['Sign out', 'log out', 'logout'],
    }),
  ];
}

const ids = (groups: ReturnType<typeof rank>) =>
  groups.map((group) => [group.group, group.rows.map((ranked) => ranked.row.id)]);
const first = (groups: ReturnType<typeof rank>) =>
  groups.flatMap((group) => group.rows).find((ranked) => !ranked.row.locked)?.row.id;

describe('normaliseQuery', () => {
  it('trims, makes runs of spaces single, lower-cases and keeps at most 100 characters', () => {
    expect(normaliseQuery('  Board   in  Depot ')).toBe('board in depot');
    expect(normaliseQuery('x'.repeat(120))).toHaveLength(100);
  });
});

describe('scoreText', () => {
  it('scores the four label tiers and marks the matched letters', () => {
    expect(scoreText('bo', 'Board in Depot floor')).toEqual({ score: 300, marks: [[0, 2]] });
    expect(scoreText('dep', 'Board in Depot floor')).toEqual({ score: 230, marks: [[9, 12]] });
    expect(scoreText('bo fl', 'Board in Depot floor')).toEqual({
      score: 180,
      marks: [
        [0, 2],
        [15, 17],
      ],
    });
    expect(scoreText('log', 'Backlog')).toEqual({ score: 120, marks: [[4, 7]] });
    expect(scoreText('zz', 'Backlog')).toBeNull();
  });

  it('tries synonyms from 2 characters and only when the label misses, marking nothing', () => {
    expect(scoreText('done', 'Move DSP-14 to…', ['status', 'done'])).toEqual({
      score: 90,
      marks: [],
    });
    expect(scoreText('q', 'Move DSP-14 to…', ['quit'])).toBeNull();
    // "mo" is in the label: the label's tier counts, not the synonym's.
    expect(scoreText('mo', 'Move DSP-14 to…', ['move'])?.score).toBe(300);
  });
});

describe('rank', () => {
  it('gives the empty list in its fixed order, without typed-only rows, and row 1 is the first verb', () => {
    const groups = rank('', board());
    expect(ids(groups)).toEqual([
      ['subject', ['move']],
      [
        'project',
        ['new-issue', 'dsp-issues', 'dsp-backlog', 'dsp-board', 'dsp-members', 'dsp-settings'],
      ],
      ['projects', ['dpf']],
      ['general', ['theme', 'connect']],
    ]);
    expect(first(groups)).toBe('move');
  });

  it('makes row 1 of an empty query the current project’s first page with no verb, and the first project with no project', () => {
    const pages = board().filter((each) => each.kind !== 'action');
    expect(first(rank('', pages))).toBe('dsp-issues');
    const workspace = pages.filter((each) => !each.ofCurrentProject && !each.ownProjectRow);
    expect(first(rank('', workspace))).toBe('dpf');
    // A locked row is never row 1.
    expect(first(rank('', [{ ...pages[0]!, locked: true }, ...pages.slice(1)]))).toBe(
      'dsp-backlog',
    );
  });

  it('adds the kind, current-project, New issue and own-project terms to the text score', () => {
    const scores = (query: string) =>
      Object.fromEntries(
        rank(query, board()).flatMap((group) =>
          group.rows.map((ranked) => [ranked.row.id, ranked.score]),
        ),
      );
    expect(scores('bac')).toEqual({ 'dsp-backlog': 300 + 45 + 20, 'dpf-backlog': 300 + 45 });
    expect(scores('dep')['dpf']).toBe(300 + 60);
    expect(scores('dis')['dsp']).toBe(300 + 60 - 40);
    expect(scores('new')).toEqual({ 'new-issue': 300 + 25 + 20 + 40, 'new-project': 300 + 45 });
  });

  it('ranks New issue above New project for "new", and the current Board first for "board"', () => {
    expect(ids(rank('new', board()))).toEqual([
      ['project', ['new-issue']],
      ['pages', ['new-project']],
    ]);
    const groups = rank('board', board());
    expect(ids(groups)).toEqual([
      ['project', ['dsp-board']],
      ['pages', ['dpf-board']],
    ]);
    expect(groups[0]?.rows[0]?.row.current).toBe(true);
  });

  it('finds a project by its key, marking the key', () => {
    const groups = rank('dpf', board());
    expect(ids(groups)[0]).toEqual(['projects', ['dpf']]);
    expect(groups[0]?.rows[0]).toMatchObject({ marks: [], keyMarks: [[0, 3]] });
  });

  it('never shows a row whose text does not match, whatever its bonuses', () => {
    expect(rank('zzqx', board())).toEqual([]);
    expect(ids(rank('issue', board()))).toEqual([['project', ['dsp-issues', 'new-issue']]]);
  });

  it('finds a synonym only when the label misses ("done" finds Move)', () => {
    expect(ids(rank('done', board()))).toEqual([['subject', ['move']]]);
  });

  it('matches the phrase rows only from 3 characters and only at a phrase start, flat 150 with no letters marked', () => {
    const found = (query: string) =>
      rank(query, board()).flatMap((group) => group.rows.map((ranked) => ranked.row.id));
    for (const query of ['end', 'end spr', 'finish', 'End the sprint'])
      expect(found(query)).toContain('end-sprint');
    for (const query of ['en', 'sprint', 'route', 'stability'])
      expect(found(query)).not.toContain('end-sprint');
    for (const query of ['log', 'logout', 'sign']) expect(found(query)).toContain('sign-out');
    expect(found('auto theme')).toEqual(['auto']);
    const end = rank('finish', board())[0]?.rows[0];
    expect([end?.row.id, end?.score, end?.marks]).toEqual(['end-sprint', 150, []]);
  });

  it('keeps General last whatever its score, and orders the other groups by their best row', () => {
    const groups = rank('d', board());
    expect(groups.at(-1)?.group).toBe('general');
    const scores = groups.slice(0, -1).map((group) => group.rows[0]?.score ?? 0);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('shows at most 5 pages and 5 projects, and never caps actions', () => {
    order = 0;
    const many = [
      ...Array.from({ length: 8 }, (_, n) =>
        row(`page-${n}`, 'page', 'pages', `Board in Depot ${n}`, { typedOnly: true }),
      ),
      ...Array.from({ length: 8 }, (_, n) =>
        row(`project-${n}`, 'project', 'projects', `Board ${n}`),
      ),
      ...Array.from({ length: 8 }, (_, n) =>
        row(`action-${n}`, 'action', 'project', `Board action ${n}`, { ofCurrentProject: true }),
      ),
    ];
    expect(rank('board', many).map((group) => [group.group, group.rows.length])).toEqual([
      ['projects', 5],
      ['pages', 5],
      ['project', 8],
    ]);
  });

  it('keeps the empty-state order for ties, and puts the workspace pages with the pages while typing', () => {
    expect(ids(rank('pe', board()))).toEqual([['pages', ['people']]]);
    expect(ids(rank('s', board()))[0]).toEqual([
      'project',
      ['dsp-settings', 'new-issue', 'dsp-issues', 'dsp-members'],
    ]);
  });
});

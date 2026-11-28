import {
  normaliseQuery,
  parseKey,
  rank,
  scoreIssue,
  scoreText,
  selectableWhilePending,
  steady,
  type IssueRankInput,
  type RankRow,
} from './command-rank';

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

  // Deleted issues, delivery 3: "delete issue" typed on an issue page means its Delete…, not the Admin's "Deleted issues in Settings", whose label it starts words of.
  it('puts a row whose whole phrase is typed above any label match', () => {
    order = 0;
    const rows = [
      row('settings-deleted', 'page', 'project', 'Deleted issues in Settings', {
        ofCurrentProject: true,
      }),
      row('delete', 'action', 'subject', 'Delete DSP-221…', {
        ofCurrentProject: true,
        typedOnly: true,
        phrases: ['Delete DSP-221', 'delete issue', 'delete the issue', 'remove issue'],
      }),
    ];
    expect(first(rank('delete issue', rows))).toBe('delete');
    expect(first(rank('Delete DSP-221', rows))).toBe('delete');
    // Only the whole phrase: its start still scores the flat 150.
    expect(first(rank('delete', rows))).toBe('settings-deleted');
    expect(
      rank('delete iss', rows)
        .flatMap((group) => group.rows)
        .find((each) => each.row.id === 'delete')?.score,
    ).toBe(150);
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
    // Ideas is a workspace page like People: found by typing from a project, with the pages.
    const ideas = row('ideas', 'page', 'workspace', 'Ideas', { typedOnly: true });
    expect(ids(rank('ide', [...board(), ideas]))).toEqual([['pages', ['ideas']]]);
    expect(ids(rank('s', board()))[0]).toEqual([
      'project',
      ['dsp-settings', 'new-issue', 'dsp-issues', 'dsp-members'],
    ]);
  });
});

const issue = (
  key: string,
  title: string,
  more: Partial<IssueRankInput> = {},
  row: Partial<RankRow> = {},
): RankRow => ({
  id: `issue-${key}`,
  kind: 'issue',
  group: 'issues',
  order: order++,
  text: title,
  ofCurrentProject: false,
  issue: {
    key,
    title,
    open: true,
    recent: false,
    inCurrentProject: key.startsWith('DSP-'),
    ...more,
  },
  ...row,
});

describe('parseKey', () => {
  it('reads a whole key in any case, upper-cased, and a key prefix with no key', () => {
    expect(parseKey('dpf-11', 'DSP')).toEqual({ key: 'DPF-11' });
    expect(parseKey('DSP-140', null)).toEqual({ key: 'DSP-140' });
    expect(parseKey('dpf-', 'DSP')).toEqual({ key: null });
    for (const query of ['board', 'd-1', 'dpf-011', 'dpf-0', 'dpf-11 x', 'dep'])
      expect(parseKey(query, 'DSP')).toBeNull();
  });

  it('reads a bare number of 1 to 6 digits as a key of the current project, and not without one', () => {
    expect(parseKey('2026', 'DSP')).toEqual({ key: 'DSP-2026' });
    expect(parseKey('7', 'DSP')).toEqual({ key: 'DSP-7' });
    expect(parseKey('2026', null)).toBeNull();
    expect(parseKey('1234567', 'DSP')).toBeNull();
    expect(parseKey('07', 'DSP')).toBeNull();
  });
});

describe('scoreIssue', () => {
  const dpf11 = {
    key: 'DPF-11',
    title: 'Dock doors stay locked',
    open: true,
    recent: false,
    inCurrentProject: false,
  };

  it('scores an exact key 10,000 plus its terms, marking the whole key, or only the digits of a bare number', () => {
    expect(scoreIssue('dpf-11', dpf11, 'DPF-11')).toEqual({
      score: 10_000 + 18,
      marks: [],
      keyMarks: [[0, 6]],
    });
    const dsp = { ...dpf11, key: 'DSP-2026', inCurrentProject: true };
    expect(scoreIssue('2026', dsp, 'DSP-2026')).toEqual({
      score: 10_000 + 18 + 8,
      marks: [],
      keyMarks: [[4, 8]],
    });
  });

  it('scores a key prefix from 2 characters as 520 − 4 × the key’s length', () => {
    const dpf110 = { ...dpf11, key: 'DPF-110' };
    expect(scoreIssue('dpf-11', dpf110, 'DPF-11')).toEqual({
      score: 520 - 28 + 18,
      marks: [],
      keyMarks: [[0, 6]],
    });
    expect(scoreIssue('d', dpf11, null)).toBeNull();
  });

  it('scores a title 260, 200 or 110 from 2 characters, with +18 open, +45 recent and +8 in the current project', () => {
    expect(scoreIssue('dock', dpf11, null)?.score).toBe(260 + 18);
    expect(scoreIssue('doors', dpf11, null)).toEqual({
      score: 200 + 18,
      marks: [[5, 10]],
      keyMarks: [],
    });
    expect(
      scoreIssue('oors', { ...dpf11, open: false, recent: true, inCurrentProject: true }, null)
        ?.score,
    ).toBe(110 + 45 + 8);
    expect(scoreIssue('d', dpf11, null)).toBeNull();
    expect(scoreIssue('zzqx', dpf11, null)).toBeNull();
  });
});

describe('rank with issues', () => {
  it('puts an exact key first in any case, then the current project’s issues, then the others, at most 7', () => {
    order = 0;
    const rows = [
      issue('DPF-110', 'Dock doors for the night crew'),
      issue('DPF-11', 'Looking up this key…', {}, { lookup: true }),
      ...Array.from({ length: 7 }, (_, n) => issue(`DSP-${n + 20}`, `Dock schedule ${n}`)),
    ];
    const groups = rank('dpf-11', rows, 'DPF-11');
    expect(ids(groups)).toEqual([['issues', ['issue-DPF-11', 'issue-DPF-110']]]);
    const dock = steady(null, rank('dock', rows, null));
    expect(dock[0]?.rows.map((ranked) => ranked.row.id)).toEqual([
      ...Array.from({ length: 7 }, (_, n) => `issue-DSP-${n + 20}`),
    ]);
  });

  it('shows recent issues in their own group in the empty list, and with the issues while typing', () => {
    order = 0;
    const rows = [
      ...board().filter((each) => each.group !== 'general'),
      // Recent comes after the current project's rows and before other projects (`rootRows` adds it there).
      issue('DPF-7', 'Dock doors stay locked', { recent: true }, { group: 'recent', order: 7.5 }),
    ];
    expect(ids(rank('', rows)).map(([group]) => group)).toEqual([
      'subject',
      'project',
      'recent',
      'projects',
    ]);
    expect(ids(rank('dock', rows))).toEqual([['issues', ['issue-DPF-7']]]);
  });
});

describe('selectableWhilePending', () => {
  const picked = (query: string, rows: readonly RankRow[] = board()) => {
    const first = rank(query, rows)
      .flatMap((group) => group.rows)
      .find((ranked) => !ranked.row.locked)?.row;
    return first && selectableWhilePending(first, query) ? first.id : null;
  };

  it('selects only the current project’s rows, issues and a project named by its whole key while a search is on its way', () => {
    expect(picked('bac')).toBe('dsp-backlog');
    expect(picked('dpf')).toBe('dpf');
    for (const query of ['dep', 'dark', 'pe']) expect(picked(query)).toBeNull();
    // On the board "log" finds Backlog first, a page of the current project; away from a project it finds Sign out, which waits.
    expect(picked('log')).toBe('dsp-backlog');
    expect(
      picked(
        'log',
        board().filter((each) => !each.ofCurrentProject),
      ),
    ).toBeNull();
    order = 0;
    expect(picked('dpf-11', [issue('DPF-11', 'Looking up this key…', {}, { lookup: true })])).toBe(
      'issue-DPF-11',
    );
    // Another project's server row (kept from the last answer) waits: this project's match may still land above it. A recent of any project and this project's server row may be picked.
    expect(picked('dock', [issue('DPF-7', 'Dock doors stay locked')])).toBeNull();
    expect(picked('dock', [issue('DPF-7', 'Dock doors stay locked', { recent: true })])).toBe(
      'issue-DPF-7',
    );
    expect(picked('dock', [issue('DSP-9', 'Dock schedule slips')])).toBe('issue-DSP-9');
  });
});

describe('steady', () => {
  it('keeps the rows shown in place when late rows land: the group stays, its rows stay, late ones join below and before General', () => {
    order = 0;
    const shown = board();
    const recentRow = issue(
      'DPF-7',
      'Board doors stay locked',
      { recent: true },
      { group: 'recent' },
    );
    const before = steady(null, rank('board', [...shown, recentRow]));
    expect(ids(before)).toEqual([
      ['project', ['dsp-board']],
      ['pages', ['dpf-board']],
      ['issues', ['issue-DPF-7']],
    ]);
    // A late row of the current project would rank above the recent one: it joins below it.
    const late = issue('DSP-31', 'Board columns lose their order');
    const now = steady(before, rank('board', [...shown, recentRow, late]));
    expect(ids(now)).toEqual([
      ['project', ['dsp-board']],
      ['pages', ['dpf-board']],
      ['issues', ['issue-DPF-7', 'issue-DSP-31']],
    ]);
    const theme = row('dark', 'general', 'general', 'Board theme');
    const added = steady(
      steady(null, rank('board', [...shown, theme])),
      rank('board', [...shown, theme, late]),
    );
    expect(ids(added).map(([group]) => group)).toEqual(['project', 'pages', 'issues', 'general']);
  });

  it('keeps at most 7 issue rows, those shown first', () => {
    order = 0;
    const first = Array.from({ length: 3 }, (_, n) => issue(`DPF-${n + 1}`, `Dock ${n}`));
    const late = Array.from({ length: 7 }, (_, n) => issue(`DSP-${n + 1}`, `Dock ${n}`));
    const before = steady(null, rank('dock', first));
    const now = steady(before, rank('dock', [...first, ...late]));
    expect(now[0]?.rows.map(({ row }) => row.id)).toEqual([
      'issue-DPF-1',
      'issue-DPF-2',
      'issue-DPF-3',
      'issue-DSP-1',
      'issue-DSP-2',
      'issue-DSP-3',
      'issue-DSP-4',
    ]);
  });
});

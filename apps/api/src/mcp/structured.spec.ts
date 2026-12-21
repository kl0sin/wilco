import {
  type Attachment,
  type CodeIssue,
  type CodeIssueEnvironments,
  type ForYou,
  type ForYouItem,
  getForYouOutput,
  type IdeaState,
  type Issue,
  type IssueLink,
  type IssueList,
  searchIssuesOutput,
} from '@wilco/contracts';
import * as z from 'zod/mini';
import { forYouLines, issueLines } from './text.js';
import { shown } from './tools.js';

// Claude Code hands the model only a tool's structured part (live test 2, N9: "Release 1.0, shipped." was in get_issue's text alone, so the model said wilco has no releases). Each line a tool's text can say is listed here with where its facts are in the structured part; a text line no rule matches fails, so a new line needs its field first.
type Rule = { line: RegExp; at: (structured: Record<string, unknown>) => unknown };

// A captured fact as the structured JSON holds it: a time printed `2026-12-02 09:40 UTC` is stored `2026-12-02T09:40…`.
const stored = (fact: string) =>
  fact.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC$/, '$1T$2').replaceAll('"', '\\"');

/** Every line of `text` matches a rule, and every fact it captures is in the structured value the rule names. */
function expectCounterparts(text: string, structured: unknown, rules: readonly Rule[]): void {
  const root = structured as Record<string, unknown>;
  for (const line of text.split('\n')) {
    const rule = rules.find((r) => r.line.test(line));
    expect(
      rule,
      `no structured counterpart for the text line ${JSON.stringify(line)}`,
    ).toBeDefined();
    if (!rule) continue;
    const value = rule.at(root);
    expect(value, `the field for ${JSON.stringify(line)}`).toBeDefined();
    const json = JSON.stringify(value) ?? '';
    for (const fact of rule.line.exec(line)?.slice(1) ?? [])
      if (fact !== undefined)
        expect(json, `${JSON.stringify(fact)} of ${JSON.stringify(line)}`).toContain(stored(fact));
  }
}

const id = (n: number) => `019ad2c0-0000-7000-8000-0000000000${String(n).padStart(2, '0')}`;
const ANNA = { id: id(1), name: 'Anna K.', image: null };
const PIOTR = { id: id(2), name: 'Piotr', image: null };
const status = (name: string, category: 'todo' | 'in_progress' | 'done') => ({
  id: id(3),
  name,
  category,
  color: 'st-progress',
  resolutions: [],
});
const issue: Issue = {
  id: id(4),
  key: 'DSP-221',
  projectKey: 'DSP',
  title: 'Signature pad draws off centre',
  description: 'The pad is 4 mm short.\nOn every tablet.',
  type: { id: id(5), name: 'Bug', icon: 'bug', level: 'standard' },
  status: status('Review', 'in_progress'),
  resolution: null,
  assignee: ANNA,
  reporter: PIOTR,
  priority: 'high',
  labels: ['tablet', 'pad'],
  size: 'M',
  parentId: id(6),
  parent: { key: 'DSP-180', title: 'Driver app works offline', color: 'violet' },
  epicColor: null,
  children: null,
  sprint: { number: 14, name: 'Sprint 14' },
  version: 7,
  createdVia: 'web',
  createdAt: '2026-11-20T08:00:00.000Z',
  updatedAt: '2026-12-02T09:40:00.000Z',
  resolvedAt: null,
  transitions: [{ id: id(7), name: 'Done', fromStatusId: null, toStatusId: id(8) }],
  customValues: { [id(9)]: 'Rivermouth Freight' },
  projectKind: 'delivery',
  delivers: { key: 'IDEA-3', title: 'Drivers sign on the glass' },
};
const custom = {
  fields: [{ id: id(9), name: 'Customer', type: 'text' as const, options: [] }],
  people: new Map<string, string>(),
};
const links: IssueLink[] = [
  {
    id: id(10),
    as: 'blocked_by',
    issue: {
      id: id(11),
      key: 'DPF-41',
      title: 'Pad driver update',
      type: issue.type,
      status: status('To do', 'todo'),
      assignee: null,
    },
  },
];
const files: Attachment[] = [
  {
    id: id(12),
    issueKey: 'DSP-221',
    name: 'route-import-spec.pdf',
    kind: 'pdf',
    look: 'pdf',
    size: 336,
    thumb: false,
    inDescription: false,
    commentId: null,
    uploader: ANNA,
    addedAt: '2026-12-02T09:36:00.000Z',
    mayDelete: true,
    held: false,
  },
];
const code: CodeIssue = {
  connected: true,
  branchName: 'feature/dsp-221-signature-pad',
  counts: { pullRequests: 1, commits: 0 },
  pullRequests: [
    {
      repository: 'dispatch-team/dispatch-web',
      number: 128,
      title: 'Keep the pad centred',
      state: 'merged',
      headBranch: 'feature/dsp-221-signature-pad',
      baseBranch: 'main',
      url: 'https://github.com/dispatch-team/dispatch-web/pull/128',
      author: { login: 'jan-s', name: 'Jan S.' },
      openedAt: '2026-11-30T09:00:00.000Z',
      mergedAt: '2026-12-01T14:02:00.000Z',
      mergedBy: { login: 'jan-s', name: 'Jan S.' },
      closedAt: null,
      waitingFor: [],
    },
  ],
  branches: [],
  direct: [],
};
const env = (name: string, at: string | null) => ({
  id: id(13),
  name,
  branch: `release/${name}`,
  url: null,
  reached:
    at === null
      ? null
      : { at, sha: 'a'.repeat(40), how: 'merge_commit' as const, pullRequest: null, by: null },
});
const follow = { following: true, why: 'reported' as const, hand: null, waiting: null };

const ISSUE_RULES: Rule[] = [
  { line: /^(DSP-\d+): (.+)$/, at: (s) => s['issue'] },
  { line: /^Labels: (?:-|(\w+), (\w+))$/, at: (s) => (s['issue'] as Issue).labels },
  ...['Type', 'Status', 'Priority', 'Size', 'Resolution', 'Sprint'].map((label): Rule => ({
    line: new RegExp(`^${label}: (?:-|none|backlog|(.+))$`),
    at: (s) => s['issue'],
  })),
  { line: /^(?:Assignee|Reporter): (?:-|(.+) \((.+)\))$/, at: (s) => s['issue'] },
  { line: /^Epic: (?:none|(\S+) (.+))$/, at: (s) => (s['issue'] as Issue).parent },
  { line: /^Issues: (\d+) done, (\d+) in progress, (\d+) to do$/, at: (s) => s['issue'] },
  { line: /^Customer: (.+)$/, at: (s) => (s['issue'] as Issue).customValues },
  { line: /^(?:Version|Created|Updated): (.+)$/, at: (s) => s['issue'] },
  { line: /^Can move to: (?:-|(.+))$/, at: (s) => (s['issue'] as Issue).transitions },
  { line: /^Delivers the idea (\S+) (.+)$/, at: (s) => (s['issue'] as Issue).delivers },
  { line: /^(?:Links:|No links\.)$/, at: (s) => s['links'] },
  { line: /^Blocked by: (\S+) (.+) \((.+)\)$/, at: (s) => s['links'] },
  { line: /^Files:$/, at: (s) => s['attachments'] },
  { line: /^(\S+)  pdf  336 bytes  (.+)  (\S+)$/, at: (s) => s['attachments'] },
  { line: /^Code: #(\d+) merged into (\S+) (\d{4}-\d{2}-\d{2})$/, at: (s) => s['code'] },
  { line: /^Branch name: (.+)$/, at: (s) => s['code'] },
  // The release line of N9, and where the issue is.
  { line: /^Release (.+), (open|shipped)\.$/, at: (s) => s['release'] },
  {
    line: /^On (\S+) since (.+ UTC)(?: \(release (.+), (open|shipped)\))?$/,
    at: (s) => [s['environments'], s['release']],
  },
  { line: /^Not on any environment yet\.$/, at: (s) => s['environments'] },
  { line: /^You (?:do not )?follow it(?:: you (\w+) it)?\.$/, at: (s) => s['follow'] },
  {
    line: /^Health: (?:no update yet\.|At risk, (Jan S\.) on .+: (Photos pile up\.))$/,
    at: (s) => s['idea'],
  },
  { line: /^Delivery: (?:Nothing attached yet\.|(\d+)% done)/, at: (s) => s['idea'] },
  { line: /^(?:Delivered by:|and other work you cannot open)$/, at: (s) => s['idea'] },
  // The blank line, then the description as written, then how to read on.
  { line: /^$/, at: (s) => s['issue'] },
  { line: /^(The pad is 4 mm short\.|On every tablet\.)$/, at: (s) => s['issue'] },
];

describe('every fact a text says is in the structured part', () => {
  it('get_issue: a delivery issue with every optional line', () => {
    const where: CodeIssueEnvironments = {
      environments: [
        env('dev', '2026-12-01T16:00:00.000Z'),
        env('staging', '2026-12-02T09:40:00.000Z'),
      ],
      release: { name: '2.4', state: 'open', next: false, target: null, byFact: false },
      planned: [],
      suggestion: null,
      openPullRequests: [],
    };
    const { text, structured } = shown(
      issue,
      undefined,
      custom,
      links,
      null,
      new Map(),
      follow,
      code,
      where,
      files,
    );
    expect(text).toContain('On staging since 2026-12-02 09:40 UTC (release 2.4, open)');
    expectCounterparts(text, structured, ISSUE_RULES);
  });

  it('get_issue: a planned release and the code’s pending suggestion', () => {
    const suggestion = {
      id: '019ad2c0-0000-7000-8000-0000000000a1',
      issue: {
        key: issue.key,
        title: issue.title,
        status: { name: 'To do', color: 'st-todo', category: 'todo' as const },
      },
      from: '2.6',
      to: '2.5',
      toState: 'planned' as const,
      strength: 'weak' as const,
      evidence: {
        branch: null,
        pullRequest: null,
        commit: {
          sha: 'a'.repeat(40),
          how: 'key_in_message' as const,
          environment: 'staging',
          matchedOn: null,
          message: null,
          at: '2026-12-02T09:40:00.000Z',
        },
      },
      answer: null,
      answeredBy: null,
      answeredAt: null,
    };
    const { text, structured } = shown(
      issue,
      undefined,
      undefined,
      [],
      null,
      new Map(),
      null,
      null,
      {
        environments: [env('staging', '2026-12-02T09:40:00.000Z')],
        release: { name: '2.6', state: 'planned', next: false, target: null, byFact: false },
        planned: [],
        suggestion,
        openPullRequests: [],
      },
    );
    expect(text).toContain('Planned for release 2.6.');
    expect(text).toContain('A commit on staging names it, so cutting 2.5 would take that commit.');
    expect(structured).toMatchObject({
      release: { name: '2.6', state: 'planned' },
      suggestion: {
        from: '2.6',
        to: '2.5',
        strength: 'weak',
        evidence: { commit: { environment: 'staging' } },
      },
    });
  });

  it('get_issue: the release of a project without environments (N9), and nowhere yet', () => {
    for (const where of [
      {
        environments: [],
        release: {
          name: '1.0',
          state: 'shipped' as const,
          next: false,
          target: null,
          byFact: false,
        },
        planned: [],
        suggestion: null,
        openPullRequests: [],
      },
      {
        environments: [env('dev', null)],
        release: null,
        planned: [],
        suggestion: null,
        openPullRequests: [],
      },
    ]) {
      const { text, structured } = shown(
        issue,
        undefined,
        undefined,
        [],
        null,
        new Map(),
        { ...follow, following: false, why: null },
        null,
        where,
        [],
      );
      expectCounterparts(text, structured, ISSUE_RULES);
    }
    const shipped = shown(issue, undefined, undefined, [], null, new Map(), null, null, {
      environments: [],
      release: { name: '1.0', state: 'shipped', next: false, target: null, byFact: false },
      planned: [],
      suggestion: null,
      openPullRequests: [],
    });
    expect(shipped.text).toContain('Release 1.0, shipped.');
    expect((shipped.structured as { release: unknown }).release).toEqual({
      name: '1.0',
      state: 'shipped',
    });
  });

  it('get_issue: an epic and its issues', () => {
    const epic: Issue = {
      ...issue,
      type: { id: id(5), name: 'Epic', icon: 'epic', level: 'epic' },
      parentId: null,
      parent: null,
      epicColor: 'olive',
      children: { todo: 3, inProgress: 2, done: 1 },
      delivers: null,
      customValues: {},
    };
    const { text, structured } = shown(epic, undefined, undefined, []);
    expect(text).toContain('Issues: 1 done, 2 in progress, 3 to do');
    expectCounterparts(text, structured, ISSUE_RULES);
  });

  it('get_issue: an idea, its health and what delivers it', () => {
    const idea: IdeaState = {
      latestUpdate: {
        id: id(20),
        health: 'at_risk',
        body: 'Photos pile up.',
        author: { id: id(21), name: 'Jan S.', image: null },
        occurredAt: '2026-11-17T10:00:00.000Z',
        editedAt: null,
      },
      doneWords: null,
      delivery: { attached: true, empty: false, done: 37, inProgress: 0, doneWeekAgo: 0 },
      items: [{ visible: false, level: 'epic', title: 'Hidden work' }],
      otherHiddenWork: true,
    };
    const ideaIssue: Issue = {
      ...issue,
      key: 'IDEA-3',
      projectKind: 'ideas',
      delivers: null,
      customValues: {},
    };
    const { text, structured } = shown(
      ideaIssue,
      undefined,
      undefined,
      [],
      idea,
      new Map(),
      follow,
    );
    expectCounterparts(text, structured, [
      ...ISSUE_RULES,
      { line: /^An epic you cannot open: (.+)$/, at: (s) => s['idea'] },
      { line: /^(IDEA-\d+): (.+)$/, at: (s) => s['issue'] },
    ]);
  });

  it('get_for_you: each row, its time and a waiting answer', () => {
    const item = (key: string, more: Partial<ForYouItem> = {}): ForYouItem => ({
      issue: {
        key,
        title: 'Route sheet prints the old depot',
        kind: 'issue',
        type: { name: 'Task', icon: 'task' },
        status: { name: 'Review', color: 'st-review', category: 'in_progress' },
        projectKey: 'DSP',
        request: null,
      },
      at: '2026-11-30T08:52:00.000Z',
      opened: false,
      waits: null,
      acts: [{ kind: 'commented', actor: PIOTR, viaMcp: false, at: '2026-11-30T08:52:00.000Z' }],
      more: false,
      quote: { commentId: id(30), text: 'Can you read it?' },
      since: '2026-11-27T10:00:00.000Z',
      plan: { sprint: null, release: null },
      stands: null,
      ...more,
    });
    const read: ForYou = {
      readAt: '2026-11-30T09:00:00.000Z',
      look: null,
      needs: [
        item('DSP-221', {
          waits: { since: '2026-11-30T08:52:00.000Z', by: PIOTR, commentId: id(30) },
        }),
      ],
      follow: [item('DPF-140')],
      work: {
        progress: [],
        next: [
          item('DSP-230', {
            at: '2026-11-27T10:00:00.000Z',
            opened: true,
            acts: [],
            quote: null,
            plan: { sprint: 'Sprint 14', release: '1.1' },
            stands: { kind: 'no_pull_request' },
          }),
        ],
        waiting: [],
        blocked: [],
        done: [],
      },
      coming: {
        today: '2026-11-30',
        sprints: [
          {
            project: { key: 'DSP', name: 'Dispatch' },
            name: 'Sprint 14',
            startDate: '2026-11-23',
            endDate: '2026-12-04',
            today: '2026-11-30',
          },
        ],
        releases: [
          {
            project: { key: 'DSP', name: 'Dispatch' },
            name: '1.1',
            target: '2026-12-03',
            beforeSprint: 'Sprint 14',
            mine: [{ key: 'DSP-230' }],
            more: false,
          },
        ],
        requests: [],
      },
      older: { needs: false, follow: true, work: false },
    };
    const structured = z.parse(getForYouOutput, read);
    const row =
      /^(\S+-\d+) (Route sheet prints the old depot): (Piotr) commented: “(Can you read it\?)” \((.+ UTC)\)(?:, waiting on your answer)?$/;
    const work = (s: Record<string, unknown>) => s['work'];
    const coming = (s: Record<string, unknown>) => s['coming'];
    expectCounterparts(forYouLines(read, ANNA.id), structured, [
      {
        line: /^(?:Needs you:|Moved on what you follow:|Nothing\.|)$/,
        at: (s) => [s['needs'], s['follow']],
      },
      { line: /^(?:Coming:)$/, at: coming },
      { line: /^(?:Next:)$/, at: work },
      { line: row, at: (s) => [s['needs'], s['follow']] },
      {
        line: /^(\S+-\d+) (Route sheet prints the old depot): (Review) since .+\. No pull request yet\. (Sprint 14), release (1\.1)\.$/,
        at: work,
      },
      {
        line: /^(Sprint 14) in (Dispatch): \d+ working days left, ends .+\.$/,
        at: coming,
      },
      {
        line: /^Release (1\.1) of (Dispatch): due .+, before (Sprint 14) ends\. Yours not done: (DSP-230)\.$/,
        at: coming,
      },
      {
        line: /^Older moves are in each issue's Activity\.$/,
        at: (s) => (s['older'] as { follow: boolean }).follow || undefined,
      },
    ]);
    // The waiting answer is the row's waits.
    expect(structured.needs[0]?.waits).not.toBeNull();
  });

  it('search_issues: each row and how to read on', () => {
    const list: IssueList = {
      items: [
        {
          id: issue.id,
          key: issue.key,
          title: issue.title,
          type: issue.type,
          status: issue.status,
          assignee: issue.assignee,
          priority: issue.priority,
          labels: issue.labels,
          size: issue.size,
          updatedAt: issue.updatedAt,
          parent: issue.parent,
          sprint: issue.sprint,
          epicColor: null,
        },
        { ...issue, assignee: null, size: null, epicColor: null },
      ],
      nextCursor: 'abc',
    };
    const structured = z.parse(searchIssuesOutput, {
      issues: list.items,
      nextCursor: list.nextCursor,
    });
    expectCounterparts(issueLines(list), structured, [
      {
        line: /^(\S+-\d+) {2}(.+?) {2}(?:-|(\S+)) {2}(?:-|(.+?)) {2}(.+)$/,
        at: (s) => s['issues'],
      },
      { line: /^More: call again with cursor (\S+)$/, at: (s) => s['nextCursor'] },
    ]);
  });
});

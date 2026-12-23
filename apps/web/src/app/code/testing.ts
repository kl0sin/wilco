import type {
  CodeActor,
  CodeBranch,
  CodeCommit,
  CodeEpicBranch,
  CodeEpicPart,
  CodeEpicRepository,
  CodeEnvironment,
  CodeGithub,
  CodeIssue,
  CodeIssueEnvironments,
  CodeProject,
  CodePullRequest,
  CodeRelease,
  CodeReleaseCustomer,
  CodeReleaseHow,
  CodeReleaseIssue,
  CodeReleaseSuggestion,
  CodeReleases,
  CodeRepository,
  CodeRuleCause,
  CodeRuleDraft,
  CodeRules,
} from '@wilco/contracts';

/** For specs and the styleguide: the Code section's invented data (round 2 of the code-and-releases prototype), typed by the contracts. Dispatch's GitHub organisation dispatch-team with dispatch-web and dispatch-api; Thu 3 Dec 2026 at 11:40, so two days back is a Tuesday. */
export const CODE_NOW = new Date(2026, 11, 3, 11, 40);
/** A local time `days` from CODE_NOW at `hhmm`, as the API answers it. */
export const at = (days: number, hhmm: string): string => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 11, 3 + days, h, m).toISOString();
};

const WEB = 'dispatch-team/dispatch-web';
const API = 'dispatch-team/dispatch-api';
const gh = (path: string) => `https://github.com/${path}`;
const person = (login: string | null, name: string): CodeActor => ({ login, name });
export const ANNA = person('anna-k', 'Anna K.');
export const JAN = person('jan-s', 'Jan S.');
export const TOM = person('tom-r', 'Tom R.');
export const PIOTR = person('piotr-p', 'Piotr');
/** A GitHub person wilco has no commit by yet: named by the login. */
export const MAJA_LOGIN = person('maja-w', 'maja-w');

let shas = 0;
/** A commit with a made-up 40-character SHA starting with `short`. */
function commit(
  short: string,
  firstLine: string,
  author: CodeActor,
  when: string,
  repo = WEB,
): CodeCommit {
  const sha = (short + (++shas).toString(16).padStart(4, '0')).padEnd(40, '0');
  return { sha, firstLine, author, at: when, url: gh(`${repo}/commit/${sha}`) };
}

function pr(
  number: number,
  title: string,
  state: CodePullRequest['state'],
  extra: Partial<CodePullRequest> = {},
): CodePullRequest {
  return {
    repository: WEB,
    number,
    title,
    state,
    headBranch: 'main',
    baseBranch: 'main',
    url: gh(`${WEB}/pull/${number}`),
    author: ANNA,
    openedAt: at(0, '09:38'),
    mergedAt: null,
    mergedBy: null,
    closedAt: null,
    waitingFor: [],
    ...extra,
  };
}

export const PR_133 = pr(133, 'Keep the pad centred after rotation', 'open', {
  headBranch: 'feature/dsp-221-pad-rotation',
  waitingFor: [TOM],
});
export const PR_128 = pr(128, 'Fix offset on small screens', 'merged', {
  headBranch: 'feature/dsp-221-signature-pad-off-centre',
  openedAt: at(-3, '16:10'),
  mergedAt: at(-2, '14:02'),
  mergedBy: JAN,
  closedAt: at(-2, '14:02'),
});

function branch(
  name: string,
  commits: CodeCommit[],
  pull: CodeBranch['pullRequest'],
  deleted = false,
  repository = WEB,
): CodeBranch {
  return {
    repository,
    name,
    deleted,
    pullRequest: pull,
    pushedSinceMerge: false,
    lastCommitAt: commits[0]?.at ?? null,
    commits,
  };
}

/** DSP-221: two pull requests (133 open, waiting for Tom R.; 128 merged by Jan S.) and seven commits: two branches in dispatch-web, one in dispatch-api, one direct commit on main. */
export const DSP_221_CODE: CodeIssue = {
  connected: true,
  branchName: 'feature/dsp-221-signature-pad-draws-off-centre',
  counts: { pullRequests: 2, commits: 7 },
  pullRequests: [PR_133, PR_128],
  branches: [
    branch(
      'feature/dsp-221-pad-rotation',
      [
        commit('0c4b8d9', 'Keep the stroke under the pen after rotation', ANNA, at(0, '09:31')),
        commit('e5f0a17', 'Re-measure the pad on rotation', ANNA, at(0, '09:12')),
      ],
      { number: 133, state: 'open', base: 'main' },
    ),
    branch(
      'feature/dsp-221-signature-pad-off-centre',
      [
        commit('2a9d6c3', 'Test on the 8-inch layout', PIOTR, at(-2, '13:20')),
        commit(
          'b81e0f4',
          'Measure the pad from its own box, not the window',
          ANNA,
          at(-2, '11:47'),
        ),
        commit('7c3d2a1', 'Read the pad size after the keyboard closes', ANNA, at(-2, '11:02')),
      ],
      { number: 128, state: 'merged', base: 'main' },
      true,
    ),
    branch(
      'feature/dsp-221-pad-size',
      [commit('d93a5e2', 'Store the pad’s size with the signature', PIOTR, at(-2, '10:15'), API)],
      null,
      false,
      API,
    ),
  ],
  direct: [
    {
      repository: WEB,
      branch: 'main',
      // A key of another project in a commit line is plain text, never a link (design, "Privacy").
      commits: [
        commit('3f7b1c8', 'Fix the hint under the pad (DSP-221, DPF-41)', JAN, at(-2, '16:40')),
      ],
    },
  ],
};

/** DSP-228: a draft pull request waiting for a person known only by the login, and a closed one; one branch, two commits. */
export const DSP_228_CODE: CodeIssue = {
  connected: true,
  branchName: 'feature/dsp-228-warn-when-storage-is-nearly',
  counts: { pullRequests: 2, commits: 2 },
  pullRequests: [
    pr(137, 'Warn when storage is nearly full', 'draft', {
      repository: API,
      url: gh(`${API}/pull/137`),
      headBranch: 'feature/dsp-228-storage-warning',
      openedAt: at(0, '09:40'),
      waitingFor: [MAJA_LOGIN],
      author: TOM,
    }),
    pr(127, 'Storage warning, first try', 'closed', {
      repository: API,
      url: gh(`${API}/pull/127`),
      headBranch: 'feature/dsp-228-storage-warning',
      openedAt: at(-4, '10:00'),
      closedAt: at(-2, '14:02'),
      author: TOM,
    }),
  ],
  branches: [
    branch(
      'feature/dsp-228-storage-warning',
      [
        commit('5aa01c3', 'Show the warning under the photo queue', TOM, at(0, '09:20'), API),
        commit('91be7d0', 'Read the free space on start', TOM, at(-4, '09:50'), API),
      ],
      { number: 137, state: 'draft', base: 'main' },
      false,
      API,
    ),
  ],
  direct: [],
};

/** DSP-224: connected, no code yet. */
export const DSP_224_CODE: CodeIssue = {
  connected: true,
  branchName: 'feature/dsp-224-keep-the-map-tiles',
  counts: { pullRequests: 0, commits: 0 },
  pullRequests: [],
  branches: [],
  direct: [],
};

const repo = (n: number, name: string, used: boolean) => ({
  id: `5a1e0c0d-0000-4000-8000-00000000000${n}`,
  fullName: `dispatch-team/${name}`,
  url: gh(`dispatch-team/${name}`),
  used,
  usedBy: [] as (string | null)[],
});
export const REPOSITORIES = [
  repo(1, 'dispatch-web', true),
  repo(2, 'dispatch-api', true),
  repo(3, 'depot-kiosk', false),
];

/** Dispatch's code settings, connected, as a project Admin reads them (every repository of the installation). */
export const CODE_PROJECT: CodeProject = {
  version: 7,
  connection: {
    state: 'installed',
    app: {
      slug: 'wilco-dispatch',
      installUrl: 'https://wilco.dispatch.test/api/v1/code/github/install',
    },
    account: 'dispatch-team',
    accountType: 'Organization',
    startedBy: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    since: new Date(2026, 10, 12, 10, 0).toISOString(),
    lastHeardAt: at(0, '11:38'),
    manageUrl: gh('organizations/dispatch-team/settings/installations/1'),
  },
  repositories: REPOSITORIES,
  branchPrefix: 'feature/',
  hiddenTicks: false,
  nextIssueNumber: 48,
  environments: [
    {
      id: 'e0e0e0e0-0000-4000-8000-000000000001',
      name: 'dev',
      repositoryId: REPOSITORIES[0]!.id,
      repository: 'dispatch-team/dispatch-web',
      branch: 'main',
      url: null,
      headSha: null,
      lastArrivalAt: null,
    },
  ],
};

/** No GitHub App yet: no repository, no environment. */
export const CODE_PROJECT_NONE: CodeProject = {
  version: 7,
  connection: {
    state: 'none',
    app: null,
    account: null,
    accountType: null,
    startedBy: null,
    since: null,
    lastHeardAt: null,
    manageUrl: null,
  },
  repositories: [],
  branchPrefix: 'feature/',
  hiddenTicks: false,
  nextIssueNumber: 48,
  environments: [],
};

/** The App exists, not installed yet. */
export const CODE_PROJECT_CREATED: CodeProject = {
  ...CODE_PROJECT_NONE,
  connection: {
    ...CODE_PROJECT.connection,
    state: 'created',
    since: null,
    lastHeardAt: null,
  },
};

/** GitHub suspended the installation. */
export const CODE_PROJECT_SUSPENDED: CodeProject = {
  ...CODE_PROJECT,
  connection: { ...CODE_PROJECT.connection, state: 'suspended' },
};

const heard = ({ id, fullName, url }: CodeRepository, usedBy: (string | null)[]) => ({
  id,
  fullName,
  url,
  usedBy,
});
/** Organisation › GitHub, connected: every repository wilco hears, with the projects that use it. */
export const CODE_GITHUB: CodeGithub = {
  connection: CODE_PROJECT.connection,
  repositories: [
    heard(REPOSITORIES[1]!, ['Dispatch']),
    heard(REPOSITORIES[0]!, ['Dispatch', 'Depot floor', null]),
    heard(REPOSITORIES[2]!, []),
  ],
};
/** Organisation › GitHub before the App exists, and once it does. */
export const CODE_GITHUB_NONE: CodeGithub = {
  connection: CODE_PROJECT_NONE.connection,
  repositories: [],
};
export const CODE_GITHUB_CREATED: CodeGithub = {
  connection: CODE_PROJECT_CREATED.connection,
  repositories: [],
};
export const CODE_GITHUB_SUSPENDED: CodeGithub = {
  ...CODE_GITHUB,
  connection: CODE_PROJECT_SUSPENDED.connection,
};

/* ===== Delivery 4: environments, where an issue is, releases (round 2's story: 2.3.1 shipped Mon 30 Nov 16:10; DSP-219, DSP-230 and DSP-221 reached staging yesterday 09:40 with 9f2c1e0) ===== */

const sha40 = (short: string) => short.padEnd(40, '0');
const env = (n: number, name: string, branch: string, url: string | null): CodeEnvironment => ({
  id: `e0e0e0e0-0000-4000-8000-00000000000${n}`,
  name,
  repositoryId: REPOSITORIES[0]!.id,
  repository: 'dispatch-team/dispatch-web',
  branch,
  url,
  headSha: null,
  lastArrivalAt: null,
});
/** Dispatch's three environments, in the order code moves. */
export const ENVIRONMENTS: CodeEnvironment[] = [
  env(1, 'dev', 'main', 'https://dev.dispatch.test'),
  env(2, 'staging', 'release/*', 'https://staging.dispatch.test'),
  env(3, 'production', 'production', 'https://app.dispatch.test'),
];
/** Connected, with the three environments: the Releases row shows. */
export const CODE_PROJECT_ENVIRONMENTS: CodeProject = {
  ...CODE_PROJECT,
  environments: ENVIRONMENTS,
};
/** Maja W., heard from a commit she wrote: named. */
export const MAJA = person('maja-w', 'Maja W.');
const ref = (e: CodeEnvironment) => ({ id: e.id, name: e.name, branch: e.branch });
const where = (
  e: CodeEnvironment,
  reached: NonNullable<CodeIssueEnvironments['environments'][number]['reached']> | null,
) => ({ id: e.id, name: e.name, branch: e.branch, url: e.url, reached });

/** The planned releases the Details picker offers: 2.5 next (Fri 11 Dec), 2.6 (Fri 18 Dec), 2.7 with no target. */
export const PLANNED: CodeIssueEnvironments['planned'] = [
  { name: '2.5', target: '2026-12-11', next: true },
  { name: '2.6', target: '2026-12-18', next: false },
  { name: '2.7', target: null, next: false },
];

/** DSP-221: on dev since Tue 14:02 (pull request 128 merged by Jan S.), on staging since yesterday 09:40 (promoted by maja-w, a login-only person), production next with 2.4; pull request 133 still open, waiting for Tom R. */
export const DSP_221_WHERE: CodeIssueEnvironments = {
  environments: [
    where(ENVIRONMENTS[0]!, {
      at: at(-2, '14:02'),
      sha: sha40('4e1a9c2'),
      how: 'merge_commit',
      pullRequest: { number: 128, url: PR_128.url },
      by: JAN,
    }),
    where(ENVIRONMENTS[1]!, {
      at: at(-1, '09:40'),
      sha: sha40('9f2c1e0'),
      how: 'promotion',
      pullRequest: null,
      by: MAJA_LOGIN,
    }),
    where(ENVIRONMENTS[2]!, null),
  ],
  release: { name: '2.4', state: 'open', next: false, target: null, byFact: false },
  planned: PLANNED,
  suggestion: null,
  openPullRequests: [{ number: 133, url: PR_133.url, waitingFor: [TOM] }],
};
/** DSP-224: no code anywhere yet. */
export const DSP_224_WHERE: CodeIssueEnvironments = {
  environments: ENVIRONMENTS.map((e) => where(e, null)),
  release: null,
  planned: PLANNED,
  suggestion: null,
  openPullRequests: [],
};
/** DSP-216: on production with 2.3.1, shipped. */
export const DSP_216_WHERE: CodeIssueEnvironments = {
  environments: [
    where(ENVIRONMENTS[0]!, {
      at: at(-6, '10:12'),
      sha: sha40('a41c0d2'),
      how: 'key_in_message',
      pullRequest: null,
      by: ANNA,
    }),
    where(ENVIRONMENTS[1]!, {
      at: at(-6, '11:30'),
      sha: sha40('a41c0d2'),
      how: 'promotion',
      pullRequest: null,
      by: MAJA,
    }),
    where(ENVIRONMENTS[2]!, {
      at: at(-3, '16:10'),
      sha: sha40('a90c3f1'),
      how: 'promotion',
      pullRequest: null,
      by: MAJA,
    }),
  ],
  release: { name: '2.3.1', state: 'shipped', next: false, target: null, byFact: false },
  planned: PLANNED,
  suggestion: null,
  openPullRequests: [],
};

/* ===== Releases (release planning design): Dispatch plans 2.5 (next, target Fri 11 Dec), 2.6 (Fri 18 Dec) and 2.7 (no target); 2.3.1, 2.3 and 2.2 shipped. ===== */

const STATUS = {
  todo: { name: 'To do', color: 'st-todo', category: 'todo' },
  progress: { name: 'In progress', color: 'st-progress', category: 'in_progress' },
  qa: { name: 'Ready for QA', color: 'st-readyqa', category: 'in_progress' },
  done: { name: 'Done', color: 'st-done', category: 'done' },
} as const;
const GROUP = {
  todo: 'not_started',
  progress: 'in_progress',
  qa: 'in_progress',
  done: 'done',
} as const;
const TASK = { name: 'Task', icon: 'task' } as const;
const BUG = { name: 'Bug', icon: 'bug' } as const;
const ref_ = (id: number, name: string) => ({
  id: `019aa0c0-0000-7000-8000-00000000000${id}`,
  name,
  image: null,
});
export const ANNA_REF = ref_(1, 'Anna K.');
export const MAJA_REF = ref_(5, 'Maja W.');
const issue = (
  key: string,
  title: string,
  bug: boolean,
  status: keyof typeof STATUS,
  reachedAt: string | null,
): CodeReleaseIssue => ({
  key,
  title,
  type: bug ? BUG : TASK,
  status: STATUS[status],
  section: bug ? 'fixes' : 'new',
  reachedAt,
});
const how = (
  added: CodeReleaseHow['added'],
  extra: Partial<CodeReleaseHow> = {},
): CodeReleaseHow => ({
  added,
  by: added === 'planned' || added === 'moved' ? ANNA_REF : null,
  at: at(-3, '10:05'),
  from: null,
  epic: null,
  joinedAt: null,
  ...extra,
});
type Row = CodeRelease['issues'][number];
const row = (
  one: CodeReleaseIssue,
  status: keyof typeof STATUS,
  added: CodeReleaseHow,
  where: string | null = null,
  unfinished = false,
): Row => ({ ...one, where, how: added, group: GROUP[status], unfinished });
const counts = (rows: readonly { group: string }[]) => ({
  todo: rows.filter((one) => one.group === 'not_started').length,
  inProgress: rows.filter((one) => one.group === 'in_progress').length,
  done: rows.filter((one) => one.group === 'done').length,
});

const ON_STAGING = [
  issue('DSP-221', 'Signature pad draws off-centre on small tablets', true, 'qa', at(-1, '09:40')),
  issue('DSP-230', 'Print the handover sheet from the tablet', false, 'qa', at(-1, '09:40')),
  issue('DSP-219', 'Show when the stop list was last synced', false, 'done', at(-1, '09:40')),
];
const SHIPPED: CodeReleases['releases'] = [
  {
    name: '2.3.1',
    firstLine: 'Proof-of-delivery photos wait for signal instead of failing.',
    state: 'shipped',
    cutAt: at(-3, '11:00'),
    shippedAt: at(-3, '16:10'),
  },
  {
    name: '2.3',
    firstLine: 'The driver app keeps its route after a restart.',
    state: 'shipped',
    cutAt: new Date(2026, 10, 18, 15, 0).toISOString(),
    shippedAt: new Date(2026, 10, 19, 10, 30).toISOString(),
  },
  {
    name: '2.2',
    firstLine: null,
    state: 'shipped',
    cutAt: new Date(2026, 10, 4, 15, 0).toISOString(),
    shippedAt: new Date(2026, 10, 5, 11, 0).toISOString(),
  },
];

/** The rows of 2.5 by environments: three planned (one not started, one in progress and not on staging, one on staging), one added after the target was set, two joined on staging by fact. */
const ROWS_25: Row[] = [
  row(
    issue('DSP-240', 'Warn when a stop’s time window has already closed', false, 'todo', null),
    'todo',
    how('planned'),
    null,
    true,
  ),
  row(
    issue('DSP-241', 'Reassign a stop without calling the driver', false, 'progress', null),
    'progress',
    how('planned'),
    'dev',
    true,
  ),
  row(
    issue(
      'DSP-242',
      'Print the day’s route sheet from the console',
      false,
      'done',
      at(-1, '09:40'),
    ),
    'done',
    how('planned'),
    'staging',
  ),
  row(
    issue('DSP-249', 'Pin a note for the driver to a stop', false, 'todo', null),
    'todo',
    how('planned', { at: at(-1, '14:20') }),
    null,
    true,
  ),
  row(ON_STAGING[0]!, 'qa', how('cut', { at: null, joinedAt: at(-1, '09:40') }), 'staging'),
  row(ON_STAGING[2]!, 'done', how('cut', { at: null, joinedAt: at(-1, '09:40') }), 'staging'),
];
const EVIDENCE_247: CodeReleaseSuggestion['evidence'] = {
  branch: { repository: WEB, name: 'feature/dsp-247-driver-breaks' },
  pullRequest: {
    repository: WEB,
    number: 141,
    url: gh(`${WEB}/pull/141`),
    base: 'main',
    mergedAt: at(-3, '14:10'),
    mergedBy: 'Jan S.',
  },
  commit: {
    sha: sha40('9f2c1e0'),
    how: 'pull_request_in_message',
    environment: 'staging',
    matchedOn: null,
    message: null,
    at: at(-1, '16:20'),
  },
};
/** DSP-247, planned for 2.6, its pull request's commit on staging: a strong suggestion. */
export const SUGGESTION_247: CodeReleaseSuggestion = {
  id: '019aa0c0-0000-7000-8000-0000000002f7',
  issue: { key: 'DSP-247', title: 'Show a driver’s breaks on the route', status: STATUS.qa },
  from: '2.6',
  to: '2.5',
  toState: 'planned',
  strength: 'strong',
  evidence: EVIDENCE_247,
  answer: null,
  answeredBy: null,
  answeredAt: null,
};
/** DSP-250, planned for 2.7, named only in a commit's message on dev that reached staging by a cut from main: weak. */
export const SUGGESTION_250: CodeReleaseSuggestion = {
  id: '019aa0c0-0000-7000-8000-0000000002fa',
  issue: { key: 'DSP-250', title: 'Group the stop list by postcode', status: STATUS.todo },
  from: '2.7',
  to: '2.5',
  toState: 'planned',
  strength: 'weak',
  evidence: {
    branch: null,
    pullRequest: null,
    commit: {
      sha: sha40('3b7d0e4'),
      how: 'key_in_message',
      environment: 'staging',
      matchedOn: 'dev',
      message: 'Tidy the stop list, prepares DSP-250',
      at: at(-1, '16:20'),
    },
  },
  answer: null,
  answeredBy: null,
  answeredAt: null,
};
/** DSP-252, planned for 2.6, kept there by Anna K. */
export const SUGGESTION_252_KEPT: CodeReleaseSuggestion = {
  ...SUGGESTION_247,
  id: '019aa0c0-0000-7000-8000-0000000002fc',
  issue: { key: 'DSP-252', title: 'Export the week’s routes as a PDF', status: STATUS.progress },
  answer: 'keep',
  answeredBy: ANNA_REF,
  answeredAt: at(-1, '17:00'),
};

const planned = (name: string, rows: Row[], extra: Partial<CodeRelease> = {}): CodeRelease => ({
  name,
  version: 2,
  state: 'planned',
  next: false,
  target: null,
  targetSetAt: null,
  plannedBy: ANNA_REF,
  cutFrom: ref(ENVIRONMENTS[1]!),
  shipsTo: ref(ENVIRONMENTS[2]!),
  cutAt: null,
  cutBy: null,
  shippedAt: null,
  from: { release: '2.3.1', sha: sha40('a90c3f1') },
  to: null,
  toBranch: null,
  compareUrl: null,
  description: '',
  counts: counts(rows),
  issues: rows,
  suggestions: [],
  warnings: [],
  customers: [],
  customersHidden: false,
  hiddenHear: { move: false, out: false },
  ...extra,
});

/** 2.5, the next release by environments: target Fri 11 Dec, set Mon 30 Nov; two suggestions to it (DSP-247 strong from 2.6, DSP-250 weak from 2.7). */
export const RELEASE_25 = planned('2.5', ROWS_25, {
  next: true,
  target: '2026-12-11',
  targetSetAt: new Date(2026, 10, 30, 10, 0).toISOString(),
  suggestions: [SUGGESTION_247, SUGGESTION_250],
});
/** 2.6, planned after it: DSP-247 waits for an answer, DSP-252 was kept. */
export const RELEASE_26 = planned(
  '2.6',
  [
    row(
      issue('DSP-247', 'Show a driver’s breaks on the route', false, 'qa', null),
      'qa',
      how('planned', { at: at(-2, '09:10') }),
      'staging',
    ),
    row(
      issue('DSP-251', 'Driver app speaks Ukrainian', false, 'todo', null),
      'todo',
      how('planned', { at: at(-2, '09:10') }),
    ),
    row(
      issue('DSP-252', 'Export the week’s routes as a PDF', false, 'progress', null),
      'progress',
      how('planned', { at: at(-2, '09:10') }),
      'staging',
    ),
  ],
  {
    target: '2026-12-18',
    targetSetAt: at(-2, '09:20'),
    suggestions: [SUGGESTION_247, SUGGESTION_252_KEPT],
  },
);
/** 2.7, planned with no target and no issues. */
export const RELEASE_27 = planned('2.7', [], { plannedBy: MAJA_REF });
/** 2.5 by Done: no environments, no suggestions. */
export const RELEASE_25_BY_DONE = planned(
  '2.5',
  ROWS_25.map((one) => ({ ...one, where: null })),
  {
    next: true,
    target: '2026-12-11',
    targetSetAt: new Date(2026, 10, 30, 10, 0).toISOString(),
    cutFrom: null,
    shipsTo: null,
    from: null,
  },
);

const NORTHWIND = { name: 'Northwind Logistics', mark: 'Northwind' };
const customer = (
  key: string,
  number: number,
  title: string,
  more: Partial<CodeReleaseCustomer> = {},
): CodeReleaseCustomer => ({
  key,
  title,
  number,
  company: NORTHWIND,
  people: ['Lena P.'],
  fixedBy: ['DSP-242'],
  self: false,
  hears: 'ship',
  // Taken out, the ship tells what it tells anyway.
  whenOut: (more.hears ?? 'ship') === 'ship' || more.hears === 'nobody' ? 'ship' : null,
  later: null,
  laterEnvironment: false,
  reopened: null,
  toldAt: null,
  closed: false,
  ...more,
});
/** The customers waiting for 2.5 (solved-when-shipped design, "The release page and the Ship dialog"), one of each: hears at the ship, nobody left to mail (the request itself in 2.5), also waits for 2.6, its fix in progress (the request itself in 2.5 and Done, so the ship tells it when DSP-241 is taken out), its fix Done and the request not, its project tells at Done. */
export const CUSTOMERS_25: CodeReleaseCustomer[] = [
  customer('DSP-260', 14, 'Route export leaves out the last stop'),
  customer('DSP-261', 12, 'Driver app logs out every hour', {
    company: { name: 'Saltmarsh Haulage', mark: 'Saltmarsh' },
    people: [],
    fixedBy: [],
    self: true,
    hears: 'nobody',
  }),
  customer('DSP-262', 15, 'Van list sorts by plate', {
    people: ['Lena P.', 'Marek D.'],
    hears: 'later',
    later: '2.6',
  }),
  customer('DSP-263', 16, 'Stop times show in the wrong zone', {
    fixedBy: ['DSP-241'],
    self: true,
    hears: 'fix_open',
    whenOut: 'ship',
  }),
  customer('DSP-264', 17, 'Signature pad freezes on the last stop', { hears: 'request_open' }),
  customer('DPF-31', 3, 'Depot gate list is out of date', { hears: 'at_done' }),
];
/** Done and in no release, its blocker DSP-240 not started in 2.5: taken out, nothing of it ships, so the minute pass tells it. */
export const CUSTOMER_BY_PASS: CodeReleaseCustomer = customer(
  'DSP-265',
  18,
  'Proof photo uploads twice',
  { fixedBy: ['DSP-240'], hears: 'fix_open', whenOut: 'pass' },
);
/** 2.5 by Done with its customers, and some of a project the reader cannot read who hear at this ship either way. */
export const RELEASE_25_CUSTOMERS: CodeRelease = {
  ...RELEASE_25_BY_DONE,
  customers: CUSTOMERS_25,
  customersHidden: true,
  hiddenHear: { move: true, out: true },
};
/** Who a shipped 2.4 reached: Lena P. at its ship, and a request nobody was left to mail. */
export const CUSTOMERS_24_REACHED: CodeReleaseCustomer[] = [
  customer('DSP-260', 14, 'Route export leaves out the last stop', {
    fixedBy: ['DSP-221'],
    hears: 'told',
    toldAt: at(0, '11:38'),
  }),
  customer('DSP-261', 12, 'Driver app logs out every hour', {
    company: { name: 'Saltmarsh Haulage', mark: 'Saltmarsh' },
    people: [],
    fixedBy: ['DSP-221'],
    hears: 'told',
    toldAt: at(0, '11:38'),
  }),
];

const summary = (release: CodeRelease, firstLine: string | null = null) => ({
  name: release.name,
  firstLine,
  target: release.target,
  targetSetAt: release.targetSetAt,
  counts: release.counts,
});

/** Releases by environments: 2.5 next (Cut offered), 2.6 and 2.7 later, two issues on dev (DSP-241 in 2.5), three shipped. */
export const RELEASES: CodeReleases = {
  mode: 'environments',
  cutFrom: ref(ENVIRONMENTS[1]!),
  shipsTo: ref(ENVIRONMENTS[2]!),
  next: summary(RELEASE_25),
  takes: true,
  open: null,
  later: [
    summary(RELEASE_26, 'Drivers see their breaks; routes export as a PDF.'),
    summary(RELEASE_27),
  ],
  earlier: [
    {
      environment: ref(ENVIRONMENTS[0]!),
      issues: [
        {
          ...issue(
            'DSP-241',
            'Reassign a stop without calling the driver',
            false,
            'progress',
            at(0, '10:12'),
          ),
          release: '2.5',
        },
        {
          ...issue(
            'DSP-243',
            'Round arrival times to the nearest five minutes',
            false,
            'progress',
            at(-1, '15:05'),
          ),
          release: null,
        },
      ],
    },
  ],
  releases: SHIPPED,
};
/** 2.4 open by environments: "Cut 2.5 once 2.4 has shipped" instead of the button. */
export const RELEASES_OPEN: CodeReleases = {
  ...RELEASES,
  takes: false,
  open: {
    name: '2.4',
    firstLine: null,
    target: null,
    targetSetAt: null,
    counts: { todo: 0, inProgress: 2, done: 1 },
  },
  releases: [
    { name: '2.4', firstLine: null, state: 'open', cutAt: at(-1, '16:00'), shippedAt: null },
    ...SHIPPED,
  ],
};
/** Nothing planned after the next release, and nothing in it: no button. */
export const RELEASES_EMPTY: CodeReleases = {
  ...RELEASES,
  next: {
    name: '2.5',
    firstLine: null,
    target: null,
    targetSetAt: null,
    counts: { todo: 0, inProgress: 0, done: 0 },
  },
  takes: false,
  later: [],
  earlier: [{ environment: ref(ENVIRONMENTS[0]!), issues: [] }],
};
/** By Done: 2.5 next with Ship, no On dev. */
export const RELEASES_BY_DONE: CodeReleases = {
  ...RELEASES,
  mode: 'done',
  cutFrom: null,
  shipsTo: null,
  earlier: [],
};

/** Release 2.4, open: cut yesterday 16:00 by Maja W. from release/staging, no description yet, DSP-219 done with pull request 135 still open. */
export const RELEASE_24: CodeRelease = {
  ...planned(
    '2.4',
    ON_STAGING.map((one) =>
      row(
        one,
        one.status.category === 'done' ? 'done' : 'qa',
        how('cut', { at: null, joinedAt: one.reachedAt }),
        'staging',
      ),
    ),
  ),
  version: 3,
  state: 'open',
  plannedBy: null,
  cutAt: at(-1, '16:00'),
  cutBy: MAJA_REF,
  to: sha40('9f2c1e0'),
  toBranch: 'release/staging',
  compareUrl: gh('dispatch-team/dispatch-web/compare/a90c3f1...9f2c1e0'),
  warnings: [
    {
      kind: 'done_pull_request_open',
      issues: [
        {
          key: 'DSP-219',
          title: 'Show when the stop list was last synced',
          status: STATUS.done,
          pullRequest: { number: 135, waitingFor: [MAJA] },
        },
      ],
    },
  ],
};
/** 2.4 with its description written. */
export const RELEASE_24_WRITTEN: CodeRelease = {
  ...RELEASE_24,
  version: 4,
  description:
    'Depot tablets: the handover sheet prints, and the pad sits under the pen.\n\n### New\n\n- Print the handover sheet from the tablet (DSP-230)\n- Show when the stop list was last synced (DSP-219)\n\n### Fixes\n\n- Signature pad draws off-centre on small tablets (DSP-221)\n',
};
/** 2.4 shipped: two issues on production are not Done yet. */
export const RELEASE_24_SHIPPED: CodeRelease = {
  ...RELEASE_24_WRITTEN,
  state: 'shipped',
  shippedAt: at(0, '11:38'),
  issues: RELEASE_24.issues.map((one) => ({ ...one, where: 'production' })),
  warnings: [
    {
      kind: 'shipped_not_done',
      issues: ON_STAGING.slice(0, 2).map(({ key, title, status }) => ({
        key,
        title,
        status,
        pullRequest: null,
      })),
    },
  ],
};
/** "Draft from the issues" for 2.4: headings and items only. */
export const DRAFT_24 = {
  description:
    '### New\n\n- Print the handover sheet from the tablet (DSP-230)\n- Show when the stop list was last synced (DSP-219)\n\n### Fixes\n\n- Signature pad draws off-centre on small tablets (DSP-221)\n',
};
/** 2.4 shipped by Done: shipped at its cut, no environment and no commits. */
export const RELEASE_24_BY_DONE: CodeRelease = {
  ...RELEASE_24,
  state: 'shipped',
  cutFrom: null,
  shipsTo: null,
  shippedAt: RELEASE_24.cutAt,
  from: null,
  to: null,
  toBranch: null,
  compareUrl: null,
  issues: RELEASE_24.issues.map((one) => ({ ...one, where: null })),
  warnings: [],
};

/** DSP-247 in Details: on staging, planned for 2.6, the code suggests 2.5. */
export const DSP_247_WHERE: CodeIssueEnvironments = {
  environments: [
    where(ENVIRONMENTS[0]!, {
      at: at(-3, '14:10'),
      sha: sha40('7c1d2e3'),
      how: 'merge_commit',
      pullRequest: { number: 141, url: gh(`${WEB}/pull/141`) },
      by: JAN,
    }),
    where(ENVIRONMENTS[1]!, {
      at: at(-1, '16:20'),
      sha: sha40('9f2c1e0'),
      how: 'pull_request_in_message',
      pullRequest: { number: 141, url: gh(`${WEB}/pull/141`) },
      by: MAJA,
    }),
    where(ENVIRONMENTS[2]!, null),
  ],
  release: { name: '2.6', state: 'planned', next: false, target: '2026-12-18', byFact: false },
  planned: PLANNED,
  suggestion: SUGGESTION_247,
  openPullRequests: [],
};
/** A project without environments: DSP-260 in no release, the picker offers the planned ones. */
export const DSP_260_WHERE: CodeIssueEnvironments = {
  environments: [],
  release: null,
  planned: PLANNED,
  suggestion: null,
  openPullRequests: [],
};

/* ===== Rules that move issues with their code (code rules design; the code-rules prototype's Dispatch rules), on Fleet's statuses ===== */

const FLT_STATUS = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const ruleDraft = (more: Partial<CodeRuleDraft> & { toStatusId: string }): CodeRuleDraft => ({
  trigger: 'pr_ready',
  basePattern: null,
  environmentId: null,
  resolution: null,
  direction: 'forward',
  ...more,
});
const cause = (more: Partial<CodeRuleCause>): CodeRuleCause => ({
  trigger: 'pr_merged',
  repository: WEB,
  number: null,
  title: null,
  url: null,
  login: null,
  branch: null,
  environment: null,
  sha: null,
  ...more,
});
/** No rules yet: the suggested set for the software template with one environment. */
export const CODE_RULES_EMPTY: CodeRules = {
  version: 7,
  rules: [],
  suggested: [
    ruleDraft({ trigger: 'branch_pushed', toStatusId: FLT_STATUS(403) }),
    ruleDraft({ trigger: 'pr_ready', toStatusId: FLT_STATUS(404) }),
    ruleDraft({ trigger: 'pr_merged', basePattern: 'main', toStatusId: FLT_STATUS(405) }),
    ruleDraft({ trigger: 'pr_closed', toStatusId: FLT_STATUS(403), direction: 'back' }),
  ],
};
/** Three rules on: ready for review, merged into main with its recent lines, closed (switched off). */
export const CODE_RULES: CodeRules = {
  version: 7,
  suggested: [],
  rules: [
    {
      id: 'c0de0000-0000-4000-8000-000000000001',
      position: 0,
      name: 'Ready for review',
      trigger: 'pr_ready',
      basePattern: null,
      environment: null,
      toStatus: { id: FLT_STATUS(404), name: 'Code review' },
      resolution: null,
      direction: 'forward',
      enabled: true,
      offReason: null,
      recent: [],
    },
    {
      id: 'c0de0000-0000-4000-8000-000000000002',
      position: 1,
      name: 'Merged into main',
      trigger: 'pr_merged',
      basePattern: 'main',
      environment: null,
      toStatus: { id: FLT_STATUS(405), name: 'Ready for QA' },
      resolution: null,
      direction: 'forward',
      enabled: true,
      offReason: null,
      recent: [
        {
          issue: { key: 'FLT-215', title: 'Signature pad draws off-centre' },
          state: 'moved',
          reason: null,
          from: 'Code review',
          to: 'Ready for QA',
          cause: cause({ number: 1128, login: 'jan-s', branch: 'main' }),
          at: at(-2, '14:02'),
        },
        {
          issue: { key: 'FLT-221', title: 'Route sheet prints twice' },
          state: 'skipped',
          reason: 'other_pr_open',
          from: 'Code review',
          to: null,
          cause: cause({ number: 1131, login: 'maja-w', branch: 'main' }),
          at: at(-2, '13:40'),
        },
      ],
    },
    {
      id: 'c0de0000-0000-4000-8000-000000000003',
      position: 2,
      name: 'Closed',
      trigger: 'pr_closed',
      basePattern: null,
      environment: null,
      toStatus: { id: FLT_STATUS(403), name: 'In progress' },
      resolution: null,
      direction: 'back',
      enabled: false,
      offReason: null,
      recent: [],
    },
  ],
};

/* ===== The epic's branch (design 2026-12-18-wilco-epic-branch, prototype H5): DSP-180 "Driver app works offline in tunnels and car parks" and its nine children, read on Fri 18 Dec 2026 at 15:00. `mid`, `multi`, `two`, `ready` and `merged` are the prototype's states. ===== */

export const EPIC_NOW = new Date(2026, 11, 18, 15, 0);
/** A local time on `day` December 2026 at `hhmm`, as the API answers it. */
const dec = (day: number, hhmm: string): string => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2026, 11, day, h, m).toISOString();
};
export const OLEK = person('olek-b', 'Olek B.');
const epicRef = (id: number, name: string) => ({
  id: `019aa0c0-0000-7000-8000-0000000001${String(id).padStart(2, '0')}`,
  name,
  image: null,
});
const KID = {
  anna: epicRef(1, 'Anna K.'),
  piotr: epicRef(2, 'Piotr'),
  jan: epicRef(3, 'Jan S.'),
  tom: epicRef(4, 'Tom R.'),
  maja: epicRef(5, 'Maja W.'),
  olek: epicRef(6, 'Olek B.'),
};
export const EPIC_BRANCH = 'feature/dsp-180-driver-app-offline';
const ebPr = (
  repo: string,
  number: number,
  state: CodePullRequest['state'],
  extra: { waitingFor?: CodeActor[]; mergedBy?: CodeActor | null } = {},
): NonNullable<CodeEpicPart['pullRequest']> => ({
  number,
  state,
  url: gh(`${repo}/pull/${number}`),
  waitingFor: extra.waitingFor ?? [],
  mergedBy: extra.mergedBy ?? null,
});
const part = (
  key: string,
  standing: CodeEpicPart['standing'],
  when: string,
  extra: Partial<CodeEpicPart> = {},
): CodeEpicPart => ({
  key,
  standing,
  at: when,
  pullRequest: null,
  commit: null,
  branchName: null,
  inMain: null,
  ...extra,
});
const merged = (
  key: string,
  n: number,
  when: string,
  by: CodeActor,
  inMain: number | null = null,
  repo = WEB,
) => part(key, 'in', when, { pullRequest: ebPr(repo, n, 'merged', { mergedBy: by }), inMain });
const pushed = (key: string, short: string, when: string, inMain: number | null = null) =>
  part(key, 'pushed', when, {
    commit: { sha: sha40(short), url: gh(`${WEB}/commit/${sha40(short)}`) },
    inMain,
  });
const skipped = part('DSP-228', 'skipped', dec(14, '09:12'), {
  pullRequest: ebPr(WEB, 139, 'merged', { mergedBy: OLEK }),
});
const loose = (
  short: string,
  firstLine: string,
  author: CodeActor,
  when: string,
  inMain: number | null = null,
) => ({
  sha: sha40(short),
  firstLine,
  author,
  at: when,
  url: gh(`${WEB}/commit/${sha40(short)}`),
  inMain,
});
const ebRepo = (extra: Partial<CodeEpicRepository> = {}): CodeEpicRepository => ({
  repository: WEB,
  branch: EPIC_BRANCH,
  found: 'key',
  deleted: false,
  startedAt: dec(7, '10:00'),
  defaultBranch: 'main',
  intoMain: null,
  merges: [],
  parts: [],
  loose: [],
  ...extra,
});
const kid = (
  key: string,
  title: string,
  assignee: keyof typeof KID | null,
  done = false,
  named = true,
) => ({
  key,
  title,
  done,
  named,
  assignee: assignee ? KID[assignee] : null,
});
/** The children in the epic list's order; `done` lists the done ones. */
const kids = (done: readonly string[], unnamed: readonly string[] = ['DSP-227']) =>
  (
    [
      ['DSP-221', 'Keep the day’s stop list on the phone', 'maja'],
      ['DSP-222', 'Queue proof-of-delivery photos until the phone is online', 'jan'],
      ['DSP-223', 'Sync endpoint takes scans that arrive late', 'piotr'],
      ['DSP-224', 'Show “Offline” in the app’s top bar', 'olek'],
      ['DSP-225', 'Settle two edits of one stop made offline', 'tom'],
      ['DSP-226', 'Keep the map tiles of the day’s route', 'maja'],
      ['DSP-227', 'Retry rules for uploads that fail', null],
      ['DSP-228', 'Offline banner unreadable in dark mode', 'olek'],
      ['DSP-229', 'Store scans in the phone’s database', 'piotr'],
    ] as const
  ).map(([key, title, who]) => kid(key, title, who, done.includes(key), !unnamed.includes(key)));
const epicOf = (
  repositories: CodeEpicRepository[],
  children: CodeEpicBranch['children'],
): CodeEpicBranch => ({
  connected: true,
  epic: {
    key: 'DSP-180',
    title: 'Driver app works offline in tunnels and car parks',
    color: 'violet',
    project: { key: 'DSP', name: 'Dispatch' },
  },
  repositories,
  unbranched: [],
  children,
});
const way = (
  key: string,
  n: number,
  state: 'open' | 'draft',
  when: string,
  waitingFor: CodeActor[] = [],
  repo = WEB,
) => part(key, 'way', when, { pullRequest: ebPr(repo, n, state, { waitingFor }) });
const MID_PARTS = (): CodeEpicPart[] => [
  merged('DSP-221', 141, dec(15, '10:12'), MAJA),
  merged('DSP-222', 143, dec(16, '16:40'), JAN),
  merged('DSP-223', 145, dec(17, '09:05'), PIOTR),
  way('DSP-224', 146, 'open', dec(18, '13:00'), [TOM]),
  way('DSP-225', 147, 'draft', dec(17, '16:40')),
  pushed('DSP-226', 'a91c3e2', dec(17, '18:02')),
  skipped,
  part('DSP-229', 'closed', dec(16, '11:20'), { pullRequest: ebPr(WEB, 144, 'closed') }),
];
const MID_LOOSE = () => [
  loose('c7e41a9', 'Fix lint after the merge', PIOTR, dec(18, '08:31')),
  loose('3f0b2d1', 'Bump the map library to 4.2', JAN, dec(16, '09:12')),
];

/** Mid: three children in the branch, one pushed straight to it, one open and one draft on their way, one closed, one with no code, one that skipped the branch with pull request 139; no pull request into main yet. */
export const midEpicBranch = (): CodeEpicBranch =>
  epicOf(
    [ebRepo({ parts: MID_PARTS(), loose: MID_LOOSE() })],
    kids(['DSP-221', 'DSP-223', 'DSP-228']),
  );

/** Multi: the branch went into main twice (pull request 150 Tue by Anna K. took DSP-221; pull request 158 yesterday by Piotr took DSP-222 and DSP-223); since then DSP-229 (pull request 161) and DSP-226 (pushed) came in, DSP-224 is on its way, DSP-225 has a branch and no pull request. */
export const multiEpicBranch = (): CodeEpicBranch =>
  epicOf(
    [
      ebRepo({
        merges: [
          { number: 158, url: gh(`${WEB}/pull/158`), mergedAt: dec(17, '17:00'), mergedBy: PIOTR },
          { number: 150, url: gh(`${WEB}/pull/150`), mergedAt: dec(15, '10:30'), mergedBy: ANNA },
        ],
        parts: [
          merged('DSP-221', 141, dec(14, '11:05'), MAJA, 150),
          merged('DSP-222', 143, dec(16, '10:40'), JAN, 158),
          merged('DSP-223', 145, dec(16, '15:10'), PIOTR, 158),
          way('DSP-224', 146, 'open', dec(18, '13:00'), [TOM]),
          part('DSP-225', 'branch', dec(17, '18:00'), { branchName: 'feature/dsp-225-two-edits' }),
          pushed('DSP-226', 'a91c3e2', dec(17, '18:02')),
          skipped,
          merged('DSP-229', 161, dec(18, '09:40'), PIOTR),
        ],
        loose: [
          loose('c7e41a9', 'Fix lint after the merge', PIOTR, dec(18, '08:31')),
          loose('3f0b2d1', 'Bump the map library to 4.2', JAN, dec(16, '09:12'), 158),
        ],
      }),
    ],
    kids(['DSP-221', 'DSP-222', 'DSP-223', 'DSP-228']),
  );

/** Two: DSP-223's server half went into dispatch-api's branch with #88, whose own #93 into main waits for Piotr; its web half pull request 149 waits for Maja W. in dispatch-web. */
export const twoEpicBranch = (): CodeEpicBranch => {
  const web = MID_PARTS().map((one) =>
    one.key === 'DSP-223' ? way('DSP-223', 149, 'open', dec(17, '11:02'), [MAJA]) : one,
  );
  return epicOf(
    [
      ebRepo({ parts: web, loose: MID_LOOSE() }),
      ebRepo({
        repository: API,
        startedAt: dec(8, '09:00'),
        intoMain: {
          number: 93,
          state: 'open',
          url: gh(`${API}/pull/93`),
          openedAt: dec(18, '14:20'),
          waitingFor: [PIOTR],
        },
        parts: [merged('DSP-223', 88, dec(17, '09:05'), PIOTR, null, API)],
      }),
    ],
    kids(['DSP-221', 'DSP-223', 'DSP-228']),
  );
};

const READY_PARTS = (inMain: number | null): CodeEpicPart[] => [
  merged('DSP-221', 141, dec(15, '10:12'), MAJA, inMain),
  merged('DSP-222', 143, dec(16, '16:40'), JAN, inMain),
  merged('DSP-223', 145, dec(17, '09:05'), PIOTR, inMain),
  merged('DSP-224', 146, dec(17, '15:30'), TOM, inMain),
  merged('DSP-225', 147, dec(17, '17:02'), TOM, inMain),
  merged('DSP-226', 148, dec(17, '12:15'), JAN, inMain),
  merged('DSP-227', 150, dec(18, '10:05'), MAJA, inMain),
  skipped,
  merged('DSP-229', 151, dec(18, '09:40'), PIOTR, inMain),
];
const ALL = [
  'DSP-221',
  'DSP-222',
  'DSP-223',
  'DSP-224',
  'DSP-225',
  'DSP-226',
  'DSP-227',
  'DSP-228',
];

/** Ready: every child is in the branch and pull request 152 into main waits for Anna K.'s review. */
export const readyEpicBranch = (): CodeEpicBranch =>
  epicOf(
    [
      ebRepo({
        intoMain: {
          number: 152,
          state: 'open',
          url: gh(`${WEB}/pull/152`),
          openedAt: dec(18, '13:00'),
          waitingFor: [ANNA],
        },
        parts: READY_PARTS(null),
      }),
    ],
    kids(ALL, []),
  );

/** Merged: pull request 152 took everything into main today and GitHub deleted the branch. */
export const mergedEpicBranch = (): CodeEpicBranch =>
  epicOf(
    [
      ebRepo({
        deleted: true,
        merges: [
          { number: 152, url: gh(`${WEB}/pull/152`), mergedAt: dec(18, '14:02'), mergedBy: ANNA },
        ],
        parts: READY_PARTS(152),
      }),
    ],
    kids([...ALL, 'DSP-229'], []),
  );

/** Mid with a 60-character branch name and a 120-character title on a child in Needs action: both wrap whole at 390. */
export const longEpicBranch = (): CodeEpicBranch => {
  const mid = midEpicBranch();
  mid.repositories[0]!.branch = 'feature/dsp-180-driver-app-works-offline-in-tunnel-car-parks';
  mid.children = mid.children.map((child) =>
    child.key === 'DSP-224'
      ? {
          ...child,
          title:
            'Show “Offline” in the app’s top bar while the phone has no signal, and say how many stops wait to be sent once it is on',
        }
      : child,
  );
  return mid;
};

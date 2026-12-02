import type {
  CodeActor,
  CodeBranch,
  CodeCommit,
  CodeEnvironment,
  CodeIssue,
  CodeIssueEnvironments,
  CodeProject,
  CodePullRequest,
  CodeRelease,
  CodeReleaseIssue,
  CodeReleases,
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
      { number: 133, state: 'open' },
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
      { number: 128, state: 'merged' },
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
      { number: 137, state: 'draft' },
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
      installUrl: 'https://wilco.dispatch.test/api/v1/code/github/install?project=DSP',
    },
    account: 'dispatch-team',
    since: new Date(2026, 10, 12, 10, 0).toISOString(),
    lastHeardAt: at(0, '11:38'),
    manageUrl: gh('organizations/dispatch-team/settings/installations/1'),
  },
  repositories: REPOSITORIES,
  branchPrefix: 'feature/',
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
    since: null,
    lastHeardAt: null,
    manageUrl: null,
  },
  repositories: [],
  branchPrefix: 'feature/',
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
  release: { name: '2.4', state: 'open' },
  openPullRequests: [{ number: 133, url: PR_133.url, waitingFor: [TOM] }],
};
/** DSP-224: no code anywhere yet. */
export const DSP_224_WHERE: CodeIssueEnvironments = {
  environments: ENVIRONMENTS.map((e) => where(e, null)),
  release: null,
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
  release: { name: '2.3.1', state: 'shipped' },
  openPullRequests: [],
};

const STATUS = {
  progress: { name: 'In progress', color: 'st-progress', category: 'in_progress' },
  qa: { name: 'Ready for QA', color: 'st-readyqa', category: 'in_progress' },
  done: { name: 'Done', color: 'st-done', category: 'done' },
} as const;
const TASK = { name: 'Task', icon: 'task' } as const;
const BUG = { name: 'Bug', icon: 'bug' } as const;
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
const ON_STAGING = [
  issue('DSP-221', 'Signature pad draws off-centre on small tablets', true, 'qa', at(-1, '09:40')),
  issue('DSP-230', 'Print the handover sheet from the tablet', false, 'qa', at(-1, '09:40')),
  issue('DSP-219', 'Show when the stop list was last synced', false, 'done', at(-1, '09:40')),
];
const SHIPPED = [
  {
    name: '2.3.1',
    firstLine: 'Proof-of-delivery photos wait for signal instead of failing.',
    state: 'shipped' as const,
    cutAt: at(-3, '11:00'),
    shippedAt: at(-3, '16:10'),
  },
  {
    name: '2.3',
    firstLine: 'The driver app keeps its route after a restart.',
    state: 'shipped' as const,
    cutAt: new Date(2026, 10, 18, 15, 0).toISOString(),
    shippedAt: new Date(2026, 10, 19, 10, 30).toISOString(),
  },
  {
    name: '2.2',
    firstLine: null,
    state: 'shipped' as const,
    cutAt: new Date(2026, 10, 4, 15, 0).toISOString(),
    shippedAt: new Date(2026, 10, 5, 11, 0).toISOString(),
  },
];

/** Releases before the cut: three issues on staging wait, two on dev, "Cut release" offered. */
export const RELEASES: CodeReleases = {
  cutFrom: ref(ENVIRONMENTS[1]!),
  shipsTo: ref(ENVIRONMENTS[2]!),
  next: { open: null, issues: ON_STAGING },
  earlier: [
    {
      environment: ref(ENVIRONMENTS[0]!),
      issues: [
        issue(
          'DSP-244',
          'Group stops by depot on the route map',
          false,
          'progress',
          at(0, '10:12'),
        ),
        issue(
          'DSP-240',
          'Driver app forgets the filter after a call',
          true,
          'progress',
          at(-1, '15:05'),
        ),
      ],
    },
  ],
  releases: SHIPPED,
};
/** After "Cut release": 2.4 open, holding the three; no button. */
export const RELEASES_CUT: CodeReleases = {
  ...RELEASES,
  next: { open: { name: '2.4' }, issues: ON_STAGING },
  releases: [
    { name: '2.4', firstLine: null, state: 'open', cutAt: at(-1, '16:00'), shippedAt: null },
    ...SHIPPED,
  ],
};
/** After production was promoted: nothing waits on staging or on dev. */
export const RELEASES_EMPTY: CodeReleases = {
  ...RELEASES,
  next: { open: null, issues: [] },
  earlier: [{ environment: ref(ENVIRONMENTS[0]!), issues: [] }],
};
/** Fewer than two environments: releases by Done (design, "Releases without environments"): two issues Done since 2.3.1 was cut, "Cut release" offered, no On dev part. */
export const RELEASES_BY_DONE: CodeReleases = {
  cutFrom: null,
  shipsTo: null,
  next: {
    open: null,
    issues: [
      issue('DSP-219', 'Show when the stop list was last synced', false, 'done', at(0, '10:12')),
      issue(
        'DSP-226',
        'Driver app drops the last stop after a call',
        true,
        'done',
        at(-1, '15:05'),
      ),
    ],
  },
  earlier: [],
  releases: SHIPPED,
};
/** By Done, nothing Done since 2.3.1 was cut. */
export const RELEASES_BY_DONE_EMPTY: CodeReleases = {
  ...RELEASES_BY_DONE,
  next: { open: null, issues: [] },
};

/** Release 2.4, open: cut yesterday 16:00 by Maja W. from release/staging, no description yet, DSP-219 done with pull request 135 still open. */
export const RELEASE_24: CodeRelease = {
  name: '2.4',
  version: 3,
  state: 'open',
  cutFrom: ref(ENVIRONMENTS[1]!),
  shipsTo: ref(ENVIRONMENTS[2]!),
  cutAt: at(-1, '16:00'),
  cutBy: { id: '019aa0c0-0000-7000-8000-000000000005', name: 'Maja W.', image: null },
  shippedAt: null,
  from: { release: '2.3.1', sha: sha40('a90c3f1') },
  to: sha40('9f2c1e0'),
  toBranch: 'release/staging',
  compareUrl: gh('dispatch-team/dispatch-web/compare/a90c3f1...9f2c1e0'),
  description: '',
  issues: ON_STAGING.map((one) => ({ ...one, where: 'staging' })),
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
/** 2.4 cut by Done: shipped at its cut, no environment and no commits, its issues on no environment. */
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
  issues: RELEASES_BY_DONE.next.issues.map((one) => ({ ...one, where: null })),
  warnings: [],
};

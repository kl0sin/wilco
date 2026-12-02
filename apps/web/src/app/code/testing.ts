import type {
  CodeActor,
  CodeBranch,
  CodeCommit,
  CodeIssue,
  CodeProject,
  CodePullRequest,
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

import {
  baseFits,
  type Facts,
  judge,
  ruleName,
  ruleSentence,
  statusRanks,
  suggestedRules,
  triggerOf,
  type SuggestStatus,
} from './rules.js';

// The software template's statuses, as a project made from it has them (positions as Statuses lists them).
const status = (
  id: string,
  name: string,
  category: string,
  position: number,
  resolutions: string[] = [],
): SuggestStatus => ({ id, name, category, position, resolutions });
const SOFTWARE = [
  status('todo', 'To do', 'todo', 0),
  status('reopened', 'Reopened', 'todo', 1),
  status('progress', 'In progress', 'in_progress', 2),
  status('review', 'Code review', 'in_progress', 3),
  status('qa', 'Ready for QA', 'in_progress', 4),
  status('inqa', 'In QA', 'in_progress', 5),
  status('done', 'Done', 'done', 6),
  status('closed', 'Closed', 'done', 7, ['Fixed', 'Duplicate']),
];
const SIMPLE = [
  status('todo', 'To do', 'todo', 0),
  status('progress', 'In progress', 'in_progress', 1),
  status('done', 'Done', 'done', 2),
];

describe('the trigger an event makes', () => {
  it('reads each pull request action, a draft or not, merged or not', () => {
    const open = { draft: false, merged: false };
    const draft = { draft: true, merged: false };
    expect([
      triggerOf('opened', draft),
      triggerOf('opened', open),
      triggerOf('ready_for_review', open),
      triggerOf('review_requested', open),
      triggerOf('review_requested', draft),
      triggerOf('closed', { draft: false, merged: true }),
      triggerOf('closed', open),
      triggerOf('edited', open),
      triggerOf('synchronize', open),
      triggerOf('reopened', open),
    ]).toEqual([
      'pr_draft',
      'pr_ready',
      'pr_ready',
      'pr_review',
      null,
      'pr_merged',
      'pr_closed',
      null,
      null,
      null,
    ]);
  });

  it('takes a base branch by the environments’ pattern: none takes any, * stops at /', () => {
    expect([
      baseFits(null, 'develop'),
      baseFits('main', 'main'),
      baseFits('main', 'mainline'),
      baseFits('release/*', 'release/2.4'),
      baseFits('release/*', 'release/2.4/hotfix'),
    ]).toEqual([true, true, false, true, false]);
  });
});

describe('a rule’s words', () => {
  it('names a rule short, as Activity quotes it', () => {
    expect(
      (
        [
          ['branch_pushed', null, null],
          ['branch_deleted', null, null],
          ['pr_ready', null, null],
          ['pr_ready', 'release/*', null],
          ['pr_merged', 'main', null],
          ['pr_closed', null, null],
          ['reached', null, 'production'],
        ] as const
      ).map(([trigger, basePattern, environment]) =>
        ruleName({ trigger, basePattern, environment }),
      ),
    ).toEqual([
      'Branch',
      'Branch deleted',
      'Ready for review',
      'Ready for review into release/*',
      'Merged into main',
      'Closed',
      'Reached production',
    ]);
  });

  it('says a rule in one sentence for assistants', () => {
    expect(
      ruleSentence({
        trigger: 'pr_merged',
        basePattern: 'main',
        environment: null,
        toStatus: 'Ready for QA',
        resolution: null,
        direction: 'forward',
        enabled: true,
      }),
    ).toBe('When a pull request is merged into main, move it to Ready for QA. Only forward. On.');
    expect(
      ruleSentence({
        trigger: 'reached',
        basePattern: null,
        environment: 'production',
        toStatus: 'Closed',
        resolution: 'Fixed',
        direction: 'reopen',
        enabled: false,
      }),
    ).toBe('When the code reaches production, move it to Closed (Fixed). Also out of Done. Off.');
    expect(
      ruleSentence({
        trigger: 'branch_deleted',
        basePattern: null,
        environment: null,
        toStatus: 'To do',
        resolution: null,
        direction: 'back',
        enabled: true,
      }),
    ).toBe(
      'When a branch named with the key is deleted, move it to To do. Forward or back, never out of Done. On.',
    );
  });
});

describe('judging one issue', () => {
  const ranks = statusRanks(SOFTWARE);
  const facts = (more: Partial<Facts> = {}): Facts => ({
    deleted: false,
    archived: false,
    epic: false,
    personMovedSince: false,
    statusId: 'progress',
    statusCategory: 'in_progress',
    strong: true,
    otherOpen: false,
    mergedElsewhere: false,
    branchPullRequest: false,
    reachable: true,
    resolutionOk: true,
    ranks,
    ...more,
  });
  const rule = (
    toStatusId: string,
    direction: 'forward' | 'back' | 'reopen' = 'forward',
    trigger = 'pr_ready',
  ) => ({ trigger, toStatusId, direction, on: true });

  it('orders statuses by category, then by their place', () => {
    const mixed = statusRanks([
      status('d', 'Done', 'done', 0),
      status('p', 'In progress', 'in_progress', 1),
      status('t', 'To do', 'todo', 2),
      status('r', 'Review', 'in_progress', 0),
    ]);
    expect([...mixed.keys()]).toEqual(['t', 'r', 'p', 'd']);
  });

  it('moves forward only by default, and never back', () => {
    expect(judge(rule('review'), facts())).toBeNull();
    expect(judge(rule('todo'), facts())).toBe('not_forward');
    expect(judge(rule('progress'), facts())).toBe('already_there');
  });

  it('moves back with “forward or back”, never out of Done; reopens only with “also out of Done”', () => {
    expect(judge(rule('progress', 'back'), facts({ statusId: 'review' }))).toBeNull();
    expect(
      judge(rule('progress', 'back'), facts({ statusId: 'done', statusCategory: 'done' })),
    ).toBe('in_done');
    expect(judge(rule('qa'), facts({ statusId: 'todo', statusCategory: 'todo' }))).toBeNull();
    expect(
      judge(rule('reopened', 'reopen'), facts({ statusId: 'done', statusCategory: 'done' })),
    ).toBeNull();
  });

  it('leaves alone a deleted issue, an archived project’s, an epic, a rule switched off, and an issue a person moved since', () => {
    expect(judge(rule('review'), facts({ deleted: true }))).toBe('deleted');
    expect(judge(rule('review'), facts({ archived: true }))).toBe('archived');
    expect(judge(rule('review'), facts({ epic: true }))).toBe('epic');
    expect(judge({ ...rule('review'), on: false }, facts())).toBe('rule_off');
    expect(judge(rule('review'), facts({ personMovedSince: true }))).toBe('person_moved');
  });

  it('moves only an issue named for real, and waits for its other open pull requests on merge or close', () => {
    expect(judge(rule('review'), facts({ strong: false }))).toBe('weak_reference');
    expect(judge(rule('qa', 'forward', 'pr_merged'), facts({ otherOpen: true }))).toBe(
      'other_pr_open',
    );
    // Ready for review moves on the first pull request.
    expect(judge(rule('review'), facts({ otherOpen: true }))).toBeNull();
    expect(
      judge(
        rule('progress', 'back', 'pr_closed'),
        facts({ statusId: 'review', mergedElsewhere: true }),
      ),
    ).toBe('merged_elsewhere');
  });

  it('moves on a deleted branch only while no pull request from it is open or merged', () => {
    const deleted = rule('todo', 'back', 'branch_deleted');
    expect(judge(deleted, facts())).toBeNull();
    expect(judge(deleted, facts({ branchPullRequest: true }))).toBe('has_pull_request');
    // Done stays Done; the pull request fact means nothing to another trigger.
    expect(judge(deleted, facts({ statusId: 'done', statusCategory: 'done' }))).toBe('in_done');
    expect(judge(rule('review'), facts({ branchPullRequest: true }))).toBeNull();
    // Another pull request for the issue open, or its code merged through another one: the work goes on, or is done.
    expect(judge(deleted, facts({ otherOpen: true }))).toBe('other_pr_open');
    expect(judge(deleted, facts({ mergedElsewhere: true }))).toBe('merged_elsewhere');
    // Its own pull request says why first.
    expect(judge(deleted, facts({ branchPullRequest: true, otherOpen: true }))).toBe(
      'has_pull_request',
    );
  });

  it('moves only where the workflow leads, with a resolution its status offers', () => {
    expect(judge(rule('review'), facts({ reachable: false }))).toBe('workflow');
    expect(judge(rule('review'), facts({ resolutionOk: false }))).toBe('resolution');
  });
});

describe('the suggested set', () => {
  const sentence = (rules: ReturnType<typeof suggestedRules>) =>
    rules.map((r) => [r.trigger, r.basePattern ?? r.environmentId, r.toStatusId, r.direction]);

  it('for the software template with two environments: branch, ready, merged into main, closed, reached production', () => {
    expect(
      sentence(suggestedRules(SOFTWARE, [{ id: 'staging' }, { id: 'production' }], 'main')),
    ).toEqual([
      ['branch_pushed', null, 'progress', 'forward'],
      ['pr_ready', null, 'review', 'forward'],
      ['pr_merged', 'main', 'qa', 'forward'],
      ['pr_closed', null, 'progress', 'back'],
      ['reached', 'production', 'done', 'forward'],
    ]);
  });

  it('for the simple template: branch, merged into the default branch → Done, closed', () => {
    expect(sentence(suggestedRules(SIMPLE, [], 'develop'))).toEqual([
      ['branch_pushed', null, 'progress', 'forward'],
      ['pr_merged', 'develop', 'done', 'forward'],
      ['pr_closed', null, 'progress', 'back'],
    ]);
  });

  it('without a review status, and with one environment, offers no ready or reached rule', () => {
    const noReview = SOFTWARE.filter((s) => s.id !== 'review');
    expect(sentence(suggestedRules(noReview, [{ id: 'staging' }], 'main'))).toEqual([
      ['branch_pushed', null, 'progress', 'forward'],
      ['pr_merged', 'main', 'done', 'forward'],
      ['pr_closed', null, 'progress', 'back'],
    ]);
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CUSTOMERS,
  DEPOT,
  DEPOT_STATUSES,
  DEPOT_WORKFLOW,
  DISPATCH,
  PEOPLE,
  followsWorkflow,
} from './demo-seed.mjs';

const SOFTWARE_STATUSES = [
  'To do',
  'Reopened',
  'In progress',
  'Code review',
  'Ready for QA',
  'In QA',
  'Done',
  'Closed',
];

test('followsWorkflow refuses a move the workflow does not offer', () => {
  assert.equal(followsWorkflow([['Doing'], ['Review'], ['Done']], DEPOT_WORKFLOW), true);
  assert.equal(followsWorkflow([['Review']], DEPOT_WORKFLOW), false);
  assert.equal(followsWorkflow([['Doing'], ['Done']], DEPOT_WORKFLOW), false);
});

for (const spec of [DISPATCH, DEPOT]) {
  test(`${spec.key}: every issue fits what the API takes and the project's flow`, () => {
    const statuses = spec === DEPOT ? DEPOT_STATUSES.map(({ name }) => name) : SOFTWARE_STATUSES;
    const titles = spec.issues.map((issue) => issue.title);
    assert.equal(new Set(titles).size, titles.length, 'titles are unique');
    for (const issue of spec.issues) {
      assert.ok(issue.title.length <= 255, issue.title);
      assert.ok(issue.labels.length <= 20 && issue.labels.every((label) => label.length <= 50));
      assert.ok(issue.by in PEOPLE && (issue.assignee == null || issue.assignee in PEOPLE));
      assert.ok(issue.customer === undefined || CUSTOMERS.includes(issue.customer));
      for (const [status, who] of issue.steps ?? []) {
        assert.ok(statuses.includes(status), `${issue.title}: ${status}`);
        assert.ok(who in PEOPLE);
      }
      if (spec === DEPOT)
        assert.ok(followsWorkflow(issue.steps ?? [], DEPOT_WORKFLOW), issue.title);
    }
    // Several faces: nobody reports or holds most of the work.
    for (const role of ['by', 'assignee']) {
      const counts = Object.groupBy(spec.issues, (issue) => issue[role] ?? 'nobody');
      assert.ok(Object.keys(counts).length >= 4, `${role} spread`);
      assert.ok(
        Math.max(...Object.values(counts).map((list) => list.length)) < spec.issues.length / 3,
      );
    }
  });
}

test('DSP: the active sprint shows every status of the workflow', () => {
  const reached = new Set(
    DISPATCH.issues
      .filter((issue) => issue.plan === 'active')
      .map((issue) => issue.steps?.at(-1)?.[0] ?? 'To do'),
  );
  assert.deepEqual([...reached].sort(), [...SOFTWARE_STATUSES].sort());
});

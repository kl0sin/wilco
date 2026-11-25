import type { ProjectDetail, Transition } from '@wilco/contracts';
import { orderTargets } from './move-order';
import { FLEET, fleetIssue, status } from './testing';

/** Fleet's statuses in its order: To do, Reopened, In progress, Code review, Ready for QA, In QA (open), Done, Closed (done). */
const names = (list: readonly { name: string }[]) => list.map((each) => each.name);
const from = (fromName: string | null, toName: string, name = toName): Transition => ({
  id: `${fromName ?? 'any'} to ${toName}`,
  name,
  fromStatusId: fromName === null ? null : status(fromName).id,
  toStatusId: status(toName).id,
});
const issueIn = (current: string, transitions: Transition[]) =>
  fleetIssue({ status: status(current), transitions });

describe('orderTargets', () => {
  it('puts forward targets first (nearest first), then done ones, then backward ones (nearest first)', () => {
    const issue = issueIn('Code review', [
      from(null, 'To do'),
      from(null, 'In progress'),
      from('Code review', 'In QA'),
      from('Code review', 'Ready for QA'),
      from(null, 'Closed'),
      from(null, 'Done'),
    ]);
    const targets = orderTargets(FLEET, issue);
    expect(targets.allowed.map((target) => [target.status.name, target.direction])).toEqual([
      ['Ready for QA', 'forward'],
      ['In QA', 'forward'],
      ['Done', 'done'],
      ['Closed', 'done'],
      ['In progress', 'back'],
      ['To do', 'back'],
    ]);
    expect(targets.preselect).toBe(status('Ready for QA').id);
  });

  it('leaves the current status out, and locks the project’s other statuses in its order', () => {
    const issue = issueIn('Code review', [from(null, 'Code review'), from(null, 'Done')]);
    const targets = orderTargets(FLEET, issue);
    expect(names(targets.allowed.map((target) => target.status))).toEqual(['Done']);
    expect(names(targets.locked)).toEqual([
      'To do',
      'Reopened',
      'In progress',
      'Ready for QA',
      'In QA',
      'Closed',
    ]);
  });

  it('preselects the first done target of an open issue with no forward move', () => {
    const issue = issueIn('In QA', [from(null, 'In progress'), from(null, 'Closed')]);
    expect(orderTargets(FLEET, issue).preselect).toBe(status('Closed').id);
  });

  it('preselects nothing when only backward moves exist', () => {
    const issue = issueIn('In QA', [from(null, 'To do'), from(null, 'Code review')]);
    const targets = orderTargets(FLEET, issue);
    expect(targets.allowed.every((target) => target.direction === 'back')).toBe(true);
    expect(targets.preselect).toBeNull();
  });

  it('counts every open target of a done issue as backward, and preselects nothing for it', () => {
    const issue = issueIn('Done', [
      from(null, 'Reopened'),
      from(null, 'In QA'),
      from(null, 'Closed'),
    ]);
    const targets = orderTargets(FLEET, issue);
    expect(targets.allowed.map((target) => [target.status.name, target.direction])).toEqual([
      ['Closed', 'done'],
      ['In QA', 'back'],
      ['Reopened', 'back'],
    ]);
    expect(targets.preselect).toBeNull();
  });

  it('counts a transition from any status, and gives two transitions to one status one target, the one from the current status', () => {
    const issue = issueIn('Code review', [
      from(null, 'Ready for QA', 'Ready for QA'),
      from('Code review', 'Ready for QA', 'Send to QA'),
    ]);
    const targets = orderTargets(FLEET, issue);
    expect(targets.allowed).toHaveLength(1);
    expect(targets.allowed[0]?.transition.name).toBe('Send to QA');
    // In either order the API may send them.
    const reversed = orderTargets(FLEET, {
      ...issue,
      transitions: [...issue.transitions].reverse(),
    });
    expect(reversed.allowed[0]?.transition.name).toBe('Send to QA');
  });

  it('leaves out a target the project no longer has', () => {
    const project: ProjectDetail = {
      ...FLEET,
      statuses: FLEET.statuses.filter((each) => each.name !== 'In QA'),
    };
    const issue = issueIn('Code review', [from(null, 'In QA'), from(null, 'Done')]);
    expect(names(orderTargets(project, issue).allowed.map((target) => target.status))).toEqual([
      'Done',
    ]);
  });
});

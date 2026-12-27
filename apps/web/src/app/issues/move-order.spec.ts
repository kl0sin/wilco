import type { ProjectDetail, Status, Transition } from '@wilco/contracts';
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

  describe('the next step passes over a status drawn with the red ring (flow scan 2026-12-18: Send to Reopened; the owner, 2026-12-24)', () => {
    const anyMove = (current: string) => issueIn(current, FLEET.transitions.slice());
    const preselected = (project: ProjectDetail, issue: ReturnType<typeof issueIn>) =>
      project.statuses.find((each) => each.id === orderTargets(project, issue).preselect)?.name ??
      null;
    /** A delivery project of `names` in this order, each status with its category and colour, every move allowed. */
    const workflow = (names: readonly (readonly [string, Status['category'], string])[]) => {
      const statuses = names.map(([name, category, color], at) => ({
        id: `step-${at}`,
        name,
        category,
        color,
        resolutions: [],
      }));
      const project: ProjectDetail = {
        ...FLEET,
        statuses,
        transitions: statuses.map((each) => ({
          id: `to ${each.id}`,
          name: each.name,
          fromStatusId: null,
          toStatusId: each.id,
        })),
      };
      const at = (name: string) => {
        const here = statuses.find((each) => each.name === name)!;
        return fleetIssue({
          status: here,
          transitions: project.transitions.filter((each) => each.toStatusId !== here.id),
        });
      };
      return { project, at };
    };

    it('passes over Reopened: To do and Reopened go to In progress', () => {
      expect(preselected(FLEET, anyMove('To do'))).toBe('In progress');
      expect(preselected(FLEET, anyMove('Reopened'))).toBe('In progress');
    });

    it('keeps the nearest step otherwise: In progress goes to Code review', () => {
      expect(preselected(FLEET, anyMove('In progress'))).toBe('Code review');
    });

    it('sends a Backlog / Selected for development workflow one step at a time', () => {
      const { project, at } = workflow([
        ['Backlog', 'todo', 'st-todo'],
        ['Selected for development', 'todo', 'st-todo'],
        ['In progress', 'in_progress', 'st-progress'],
        ['In review', 'in_progress', 'st-review'],
        ['Done', 'done', 'st-done'],
      ]);
      expect(preselected(project, at('Backlog'))).toBe('Selected for development');
      expect(preselected(project, at('Selected for development'))).toBe('In progress');
    });

    it('passes over a red-ring step after In progress too, which the list still offers', () => {
      const { project, at } = workflow([
        ['To do', 'todo', 'st-todo'],
        ['In progress', 'in_progress', 'st-progress'],
        ['Sent back', 'todo', 'st-reopened'],
        ['In review', 'in_progress', 'st-review'],
        ['Done', 'done', 'st-done'],
      ]);
      const targets = orderTargets(project, at('In progress'));
      expect(preselected(project, at('In progress'))).toBe('In review');
      expect(targets.allowed.map((target) => target.status.name)).toContain('Sent back');
    });

    it('takes the first forward target when every one is drawn with the red ring', () => {
      const issue = issueIn('To do', [from(null, 'Reopened'), from(null, 'Done')]);
      expect(preselected(FLEET, issue)).toBe('Reopened');
    });

    it('goes To do to Doing in a simple project (Depot floor)', () => {
      const statuses = (['To do', 'Doing', 'Done'] as const).map((name, at) => ({
        id: `depot-${at}`,
        name,
        category: (['todo', 'in_progress', 'done'] as const)[at]!,
        color: 'st-todo',
        resolutions: [],
      }));
      const depot: ProjectDetail = {
        ...FLEET,
        key: 'DPF',
        statuses,
        transitions: statuses.map((each) => ({
          id: `to ${each.id}`,
          name: each.name,
          fromStatusId: null,
          toStatusId: each.id,
        })),
      };
      const issue = fleetIssue({
        status: statuses[0]!,
        transitions: depot.transitions.filter((each) => each.toStatusId !== statuses[0]!.id),
      });
      expect(preselected(depot, issue)).toBe('Doing');
    });

    it('still preselects nothing on a done issue', () => {
      expect(orderTargets(FLEET, anyMove('Done')).preselect).toBeNull();
    });

    it('keeps an idea’s stages one by one: its second stage is a to-do status too', () => {
      const stages = (
        [
          ['New, waiting to be looked at', 'todo'],
          ['Being worked out', 'todo'],
          ['Being built', 'in_progress'],
          ['Shipped', 'done'],
        ] as const
      ).map(([name, category], at) => ({
        id: `stage-${at}`,
        name,
        category,
        color: 'st-todo',
        resolutions: [],
      }));
      const ideas: ProjectDetail = {
        ...FLEET,
        key: 'IDEA',
        kind: 'ideas',
        statuses: stages,
        transitions: stages.map((each) => ({
          id: `to ${each.id}`,
          name: each.name,
          fromStatusId: null,
          toStatusId: each.id,
        })),
      };
      const idea = fleetIssue({
        status: stages[0]!,
        transitions: ideas.transitions.filter((each) => each.toStatusId !== stages[0]!.id),
      });
      expect(preselected(ideas, idea)).toBe('Being worked out');
    });

    it('keeps an idea’s stages one by one even where a to-do stage is drawn with the red ring: the rule is a delivery project’s', () => {
      const { project, at } = workflow([
        ['New, waiting to be looked at', 'todo', 'st-todo'],
        ['Being worked out', 'todo', 'st-reopened'],
        ['Being built', 'in_progress', 'st-progress'],
        ['Shipped', 'done', 'st-done'],
      ]);
      const ideas: ProjectDetail = { ...project, key: 'IDEA', kind: 'ideas' };
      expect(preselected(ideas, at('New, waiting to be looked at'))).toBe('Being worked out');
    });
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

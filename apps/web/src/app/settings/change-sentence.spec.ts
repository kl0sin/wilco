import type { ConfigChange } from '@wilco/contracts';
import { changeSentence } from './change-sentence';

const change = (rest: Partial<ConfigChange>): ConfigChange => ({
  id: '1',
  occurredAt: '2026-11-21T10:48:00.000Z',
  actor: null,
  action: 'project_created',
  subject: null,
  movedTo: null,
  fields: [],
  from: null,
  to: null,
  enabled: null,
  required: null,
  view: null,
  ...rest,
});
const say = (rest: Partial<ConfigChange>) => changeSentence(change(rest), 'Fleet', 'en-US');

describe('changeSentence', () => {
  it.each<[string, Partial<ConfigChange>, string]>([
    [
      'view_created',
      { action: 'view_created', subject: 'Customer bugs' },
      'saved the view Customer bugs',
    ],
    [
      'view_changed, the name',
      { action: 'view_changed', subject: 'Customer bugs', fields: ['name'] },
      'renamed the view Customer bugs',
    ],
    [
      'view_changed, the query',
      { action: 'view_changed', subject: 'Customer bugs', fields: ['query'] },
      'changed the view Customer bugs',
    ],
    ['views_reordered', { action: 'views_reordered' }, 'reordered the views'],
    [
      'view_removed',
      { action: 'view_removed', subject: 'Customer bugs' },
      'removed the view Customer bugs',
    ],
    [
      'view_restored',
      { action: 'view_restored', subject: 'Customer bugs' },
      'put back the view Customer bugs',
    ],
    ['view_removed, unreadable', { action: 'view_removed', subject: null }, 'removed a view'],
    [
      'code_rule_added',
      { action: 'code_rule_added', subject: 'Merged into main' },
      'turned on the rule Merged into main',
    ],
    [
      'code_rule_changed, its switch off',
      {
        action: 'code_rule_changed',
        subject: 'Merged into main',
        fields: ['enabled'],
        enabled: false,
      },
      'turned off the rule Merged into main',
    ],
    [
      'code_rule_changed',
      { action: 'code_rule_changed', subject: 'Merged into main', fields: ['to_status_id'] },
      'changed the rule Merged into main',
    ],
    ['code_rule_removed', { action: 'code_rule_removed', subject: null }, 'removed a rule'],
    ['code_rules_reordered', { action: 'code_rules_reordered' }, 'reordered the rules'],
    [
      'customer_service_switched',
      { action: 'customer_service_switched', enabled: true },
      'turned Customer Service on',
    ],
    [
      'customer_service_switched off',
      { action: 'customer_service_switched', enabled: false },
      'turned Customer Service off',
    ],
    [
      'customer_service_changed',
      { action: 'customer_service_changed', fields: ['info'] },
      'changed the Customer Service settings',
    ],
    [
      'project_sprints_changed',
      { action: 'project_sprints_changed', enabled: true },
      'turned sprints on',
    ],
    [
      'project_sprints_changed off',
      { action: 'project_sprints_changed', enabled: false },
      'turned sprints off',
    ],
    ['project_created', { action: 'project_created' }, 'created Fleet'],
    [
      'project_updated',
      { action: 'project_updated', fields: ['name', 'description'] },
      'changed the project’s name and description',
    ],
    [
      'project_visibility_changed to private',
      { action: 'project_visibility_changed', from: 'organisation', to: 'private' },
      'made Fleet private',
    ],
    [
      'project_visibility_changed to the organisation',
      { action: 'project_visibility_changed', from: 'private', to: 'organisation' },
      'made Fleet visible to everyone in the organisation',
    ],
    [
      'project_visibility_changed to read by the organisation',
      { action: 'project_visibility_changed', from: 'organisation', to: 'organisation_read' },
      'made Fleet read by everyone in the organisation and changed by its members',
    ],
    ['project_archived', { action: 'project_archived' }, 'archived Fleet'],
    ['project_unarchived', { action: 'project_unarchived' }, 'unarchived Fleet'],
    [
      'issue_type_added',
      { action: 'issue_type_added', subject: 'Incident' },
      'added the issue type Incident',
    ],
    [
      'issue_type_changed',
      { action: 'issue_type_changed', subject: 'Story', fields: ['name'] },
      'changed the name of the issue type Story',
    ],
    [
      'issue_type_retired without issues',
      { action: 'issue_type_retired', subject: 'Spike' },
      'removed the issue type Spike',
    ],
    [
      'issue_type_retired with its issues moved',
      { action: 'issue_type_retired', subject: 'Spike', movedTo: 'Task' },
      'removed the issue type Spike and moved its issues to Task',
    ],
    ['issue_types_reordered', { action: 'issue_types_reordered' }, 'reordered the issue types'],
    ['status_added', { action: 'status_added', subject: 'Blocked' }, 'added the status Blocked'],
    [
      'status_changed with two parts',
      { action: 'status_changed', subject: 'Blocked', fields: ['name', 'color'] },
      'changed the name and colour of the status Blocked',
    ],
    [
      'status_changed with three parts',
      { action: 'status_changed', subject: 'Closed', fields: ['category', 'color', 'resolutions'] },
      'changed the category, colour, and resolutions of the status Closed',
    ],
    [
      'status_retired with its issues moved',
      { action: 'status_retired', subject: 'Ready for QA', movedTo: 'In QA' },
      'removed the status Ready for QA and moved its issues to In QA',
    ],
    [
      'status_retired of a status that no longer exists',
      { action: 'status_retired', subject: null },
      'removed a status that no longer exists',
    ],
    ['statuses_reordered', { action: 'statuses_reordered' }, 'reordered the statuses'],
    ['workflow_changed', { action: 'workflow_changed' }, 'changed the workflow'],
    [
      'project_field_changed on',
      { action: 'project_field_changed', subject: 'Customer', enabled: true },
      'showed the field Customer',
    ],
    [
      'project_field_changed off',
      { action: 'project_field_changed', subject: 'Release note', enabled: false },
      'hid the field Release note',
    ],
    [
      'project_field_changed of a field that no longer exists',
      { action: 'project_field_changed', subject: null, enabled: true },
      'showed a field that no longer exists',
    ],
    [
      'project_field_changed, made required',
      {
        action: 'project_field_changed',
        subject: 'Customer',
        fields: ['required'],
        enabled: true,
        required: true,
      },
      'made the field Customer required',
    ],
    [
      'project_field_changed, made not required',
      {
        action: 'project_field_changed',
        subject: 'Customer',
        fields: ['required'],
        enabled: true,
        required: false,
      },
      'made the field Customer not required',
    ],
    [
      'project_field_changed, the types',
      { action: 'project_field_changed', subject: 'Customer', fields: ['typeIds'], enabled: true },
      'changed which issue types show the field Customer',
    ],
    [
      'project_field_changed, shown and required at once',
      {
        action: 'project_field_changed',
        subject: 'Customer',
        fields: ['enabled', 'required'],
        enabled: true,
        required: true,
      },
      'showed the field Customer',
    ],
    [
      'issue_type_changed of a type that no longer exists',
      { action: 'issue_type_changed', subject: null, fields: ['icon', 'level'] },
      'changed the icon and level of an issue type that no longer exists',
    ],
  ])('words %s', (_, rest, sentence) => {
    expect(say(rest)).toBe(sentence);
  });

  it('names a part it does not know by its own word', () => {
    expect(say({ action: 'status_changed', subject: 'Done', fields: ['shape'] })).toBe(
      'changed the shape of the status Done',
    );
  });
});

describe('the sentence for the Ideas board’s default view', () => {
  const EFFORT = '019aa0c0-0000-7000-8000-0000000000e1';
  const IMPACT = '019aa0c0-0000-7000-8000-0000000000e2';
  const HORIZON = '019aa0c0-0000-7000-8000-0000000000e3';
  const AREA = '019aa0c0-0000-7000-8000-0000000000e4';
  const START = '019aa0c0-0000-7000-8000-0000000000e5';
  const REGION = '019aa0c0-0000-7000-8000-0000000000e6';
  const fields = {
    [EFFORT]: { name: 'Effort', type: 'select', scale: true },
    [IMPACT]: { name: 'Impact', type: 'select', scale: true },
    [HORIZON]: { name: 'Horizon', type: 'select', scale: false },
    [AREA]: { name: 'Area', type: 'select', scale: false },
    [START]: { name: 'Start', type: 'date', scale: false },
    [REGION]: { name: 'Region', type: 'text', scale: false },
  } as const;
  const made = (view: Partial<NonNullable<ConfigChange['view']>>) =>
    say({
      action: 'board_view_default_changed',
      view: {
        columns: [],
        group: 'stage',
        sort: 'rank',
        fields: { ...fields },
        ...view,
      },
    });

  it('names the columns, leaving out the one that is the groups, then the group and the sort', () => {
    expect(
      made({
        columns: [
          'health',
          'update',
          'delivery',
          `field:${IMPACT}`,
          `field:${EFFORT}`,
          `field:${HORIZON}`,
          'owner',
        ],
        group: `field:${HORIZON}`,
      }),
    ).toBe(
      'made their view the board’s default: Health, Latest update, Delivery, Impact, Effort, Owner; grouped by Horizon; our order',
    );
  });

  it('names every built-in column in the list’s words', () => {
    expect(
      made({ columns: ['stage', 'raised', 'comment', 'updated'], group: 'none', sort: 'title' }),
    ).toBe(
      'made their view the board’s default: Stage, Raised by, Last comment, Updated; not grouped; sorted by title',
    );
  });

  it.each<[string, string, string]>([
    ['owner', 'health', 'grouped by owner; sorted by health, worst first'],
    ['health', 'delivery', 'grouped by health; sorted by delivery, furthest first'],
    ['stage', 'update', 'grouped by stage; sorted by latest update, newest first'],
    ['stage', 'updated', 'grouped by stage; sorted by updated, newest first'],
    ['stage', `field:${EFFORT}`, 'grouped by stage; sorted by Effort'],
    ['stage', `field:${EFFORT}:reverse`, 'grouped by stage; sorted by Effort, lowest first'],
    ['stage', `field:${START}:reverse`, 'grouped by stage; sorted by Start, latest first'],
    ['stage', `field:${REGION}:reverse`, 'grouped by stage; sorted by Region, Z to A'],
    [
      `field:${AREA}`,
      `field:${AREA}:reverse`,
      'grouped by Area; sorted by Area, last option first',
    ],
  ])('words a group %s and a sort %s', (group, sort, words) => {
    expect(made({ columns: ['health'], group, sort })).toBe(
      `made their view the board’s default: Health; ${words}`,
    );
  });

  it('says so when no column is shown, and never counts them', () => {
    expect(made({ columns: [] })).toBe(
      'made their view the board’s default: no columns; grouped by stage; our order',
    );
    expect(made({ columns: ['health', 'owner'] })).not.toMatch(/\d/);
  });

  it('names a field it cannot name as one that no longer exists', () => {
    const gone = '019aa0c0-0000-7000-8000-0000000000ef';
    expect(made({ columns: [`field:${gone}`], group: 'stage', sort: `field:${gone}` })).toBe(
      'made their view the board’s default: a field that no longer exists; grouped by stage; sorted by a field that no longer exists',
    );
  });
});

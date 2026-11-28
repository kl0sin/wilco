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
  ...rest,
});
const say = (rest: Partial<ConfigChange>) => changeSentence(change(rest), 'Fleet', 'en-US');

describe('changeSentence', () => {
  it.each<[string, Partial<ConfigChange>, string]>([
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

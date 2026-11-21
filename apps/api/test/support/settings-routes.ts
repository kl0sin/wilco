import type { AuditAction } from '../../src/audit/audit-log.service.js';

export type SettingsRoute = {
  method: 'get' | 'post' | 'patch' | 'put';
  path: string;
  body: object;
  action: AuditAction | null; // what a refusal records; null for a read
};

// Every route of milestone 7 under a project, each with a body that passes its contract, so an answer is the project's and never the body check's. `id` stands for a type, status or field id.
export function settingsRoutes(key: string, id: string): SettingsRoute[] {
  const name = { version: 1, name: 'Parked' };
  const route = (
    method: SettingsRoute['method'],
    path: string,
    body: object,
    action: AuditAction | null,
  ): SettingsRoute => ({ method, path: `/projects/${key}${path}`, body, action });
  return [
    route('get', '/settings', {}, null),
    route('get', '/changes', {}, null),
    route('patch', '', { version: 1, name: 'Parked' }, 'project_updated'),
    route('post', '/archive', { version: 1 }, 'project_archived'),
    route('post', '/unarchive', { version: 1 }, 'project_unarchived'),
    route('post', '/types', { ...name, icon: 'task', level: 'standard' }, 'issue_type_added'),
    route('put', '/types/order', { version: 1, ids: [id] }, 'issue_types_reordered'),
    route('patch', `/types/${id}`, name, 'issue_type_changed'),
    route('post', `/types/${id}/retire`, { version: 1, moveTo: id }, 'issue_type_retired'),
    route('post', '/statuses', { ...name, category: 'todo', color: 'st-todo' }, 'status_added'),
    route('put', '/statuses/order', { version: 1, ids: [id] }, 'statuses_reordered'),
    route('patch', `/statuses/${id}`, name, 'status_changed'),
    route('post', `/statuses/${id}/retire`, { version: 1, moveTo: id }, 'status_retired'),
    route(
      'put',
      '/workflow',
      { version: 1, targets: [{ toStatusId: id, from: 'any' }] },
      'workflow_changed',
    ),
    route(
      'put',
      `/fields/${id}`,
      { version: 1, enabled: true, required: false, typeIds: null },
      'project_field_changed',
    ),
  ];
}

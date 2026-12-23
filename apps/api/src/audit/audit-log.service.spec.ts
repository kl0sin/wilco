import {
  AUDIT_DETAIL_KEYS,
  type AuditAction,
  type AuditChange,
  type AuditEntry,
  AuditLogService,
  Denied,
} from './audit-log.service.js';

const entry = (action: AuditAction, details: Record<string, unknown>) =>
  ({
    action,
    outcome: 'success',
    actor: { kind: 'system', userId: null, credential: null },
    origin: {
      via: 'web',
      ip: null,
      userAgent: null,
      requestId: '019aa0c0-0000-7000-8000-0000000000c0',
      clientName: null,
    },
    details,
  }) as AuditEntry;

describe('audit details', () => {
  it('lists the keys each action may carry, and none is a name or an address', () => {
    expect(AUDIT_DETAIL_KEYS).toEqual({
      sign_in: ['method'],
      sign_in_rejected: ['reason', 'method', 'hostedDomain'],
      sign_out: [],
      user_role_changed: ['from', 'to'],
      user_disabled: ['tokensRevoked'],
      user_enabled: [],
      invitation_created: ['role'],
      invitation_cancelled: ['role'],
      project_created: ['key', 'template', 'visibility'],
      issue_created: ['key'],
      issue_updated: ['key'],
      issue_transitioned: ['key'],
      issue_deleted: ['key'],
      issue_restored: ['key'],
      comment_added: ['key'],
      comment_edited: ['key', 'commentId'],
      comment_deleted: ['key', 'commentId'],
      issue_linked: ['key', 'otherId', 'as'],
      issue_unlinked: ['key', 'linkId'],
      attachment_deleted: ['key', 'attachmentId'],
      project_member_added: ['projectId', 'role'],
      project_member_role_changed: ['projectId', 'from', 'to'],
      project_member_removed: ['projectId', 'role', 'tokensRevoked'],
      token_created: ['scope', 'projectIds', 'expiresAt', 'oauthClientId'],
      token_revoked: ['reason'],
      jira_imported: ['runId', 'replay', 'issues', 'events', 'placeholders', 'unmapped'],
      project_updated: ['fields'],
      project_visibility_changed: ['from', 'to'],
      project_sprints_changed: ['from', 'to'],
      project_archived: [],
      project_unarchived: [],
      ideas_started: ['key'],
      issue_type_added: ['typeId'],
      issue_type_changed: ['typeId', 'fields'],
      issue_type_retired: ['typeId', 'movedTo', 'issuesMoved'],
      issue_types_reordered: [],
      status_added: ['statusId'],
      status_changed: ['statusId', 'fields'],
      status_retired: ['statusId', 'movedTo', 'issuesMoved'],
      statuses_reordered: [],
      workflow_changed: ['statusIds'],
      project_field_changed: ['fieldId', 'enabled', 'required', 'typeIds', 'fields'],
      custom_field_created: ['type'],
      custom_field_changed: ['fields', 'optionIds'],
      custom_field_retired: [],
      custom_field_restored: [],
      board_view_default_changed: ['columns', 'group', 'sort'],
      organisation_updated: ['fields'],
      sprint_created: ['projectId', 'number'],
      sprint_changed: ['projectId', 'number', 'fields', 'shifted'],
      sprint_ended: ['projectId', 'number', 'early', 'moved', 'shifted'],
      view_created: ['viewId', 'page'],
      view_changed: ['viewId', 'fields'],
      views_reordered: [],
      view_removed: ['viewId'],
      view_restored: ['viewId'],
      code_connected: ['appId'],
      code_installation_added: ['installationId'],
      code_installation_removed: ['installationId'],
      code_repositories_changed: ['added', 'removed'],
      code_settings_changed: ['fields'],
      environment_added: ['environmentId'],
      environment_changed: ['environmentId', 'fields'],
      environment_removed: ['environmentId'],
      environments_reordered: [],
      code_release_cut: ['releaseId', 'unfinished'],
      code_release_planned: ['releaseId'],
      code_release_changed: ['releaseId', 'fields'],
      code_release_issues_changed: ['releaseId', 'issueIds'],
      code_release_suggestion_answered: ['suggestionId', 'answer'],
      epic_branch_set: ['repositoryId', 'branch'],
      code_rule_added: ['ruleId'],
      code_rule_changed: ['ruleId', 'fields', 'enabled'],
      code_rule_removed: ['ruleId'],
      code_rules_reordered: [],
      customer_company_created: [],
      customer_company_changed: ['fields'],
      customer_company_archived: [],
      customer_person_added: ['userId'],
      customer_person_disabled: ['userId'],
      customer_person_enabled: ['userId'],
      customer_person_removed: ['userId'],
      customer_access_given: ['projectId', 'companyId'],
      customer_access_taken: ['projectId', 'companyId'],
      customer_service_changed: ['fields'],
      customer_service_switched: ['enabled'],
      request_watcher_added: ['userId'],
      request_watcher_removed: ['userId'],
    });
  });
  it.each<[AuditAction, Record<string, unknown>]>([
    ['user_disabled', { project: 'Fleet' }],
    ['sign_in', { method: 'dev', email: 'anna@example.com' }],
    ['project_created', { key: 'FLT', name: 'Fleet' }],
    ['code_release_planned', { releaseId: 'r', name: '2.6' }],
  ])(
    'refuses details of %s with a key it does not declare, before touching the database',
    async (action, details) => {
      const refused = new AuditLogService({} as never).record(entry(action, details));
      await expect(refused).rejects.toThrow(action);
      await expect(refused).rejects.not.toThrow(/Fleet|anna/);
    },
  );
  it('records a Denied refusal after the work failed, and answers 403', async () => {
    const recorded: AuditEntry[] = [];
    const service = Object.assign(Object.create(AuditLogService.prototype) as AuditLogService, {
      record: async (entry: AuditEntry) => void recorded.push(entry),
    });
    const entry: AuditEntry = {
      action: 'issue_updated',
      outcome: 'denied',
      actor: { kind: 'user', userId: 'u', credential: null },
      origin: { via: 'web', ip: null, userAgent: null, requestId: 'r', clientName: null },
      target: { type: 'issue', id: 'i' },
      details: { key: 'FLT-1' },
    };
    await expect(service.refusals(() => Promise.reject(new Denied(entry)))).rejects.toMatchObject({
      status: 403,
    });
    await expect(service.refusals(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(recorded).toEqual([entry]);
  });
  it('keeps an action and its details together in a change, so a refusal cannot carry the keys of another action', () => {
    const changes: AuditChange[] = [
      { action: 'status_retired', details: { statusId: 's', movedTo: null } },
      // @ts-expect-error a type's key on a status action
      { action: 'status_retired', details: { typeId: 't' } },
      // @ts-expect-error a detail of the wrong kind
      { action: 'issue_type_retired', details: { issuesMoved: 'many' } },
    ];
    expect(changes).toHaveLength(3);
  });
});

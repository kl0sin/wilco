import { Inject, Injectable } from '@nestjs/common';
import type {
  CustomFieldType,
  LinkAs,
  OrganisationRole,
  ProjectRole,
  TemplateName,
  TokenScope,
  Visibility,
} from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { Caller, RequestOrigin, Via } from '../access/caller.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { forbidden } from '../http/api-error.js';

// Which parts of a configuration row a change touched: fixed words, never the values (decision 26).
type ChangedFields = (
  'name' | 'description' | 'icon' | 'level' | 'color' | 'category' | 'resolutions' | 'options'
)[];

// What each action may carry in `details`. People are referenced by id only: no email address or name goes into an entry, its details included. Issue commands write no entry here: their record is `issue_event`.
export type AuditDetails = {
  sign_in: { method: 'google' | 'dev' | 'magic_link' };
  sign_in_rejected: {
    // `domain_not_allowed` stays in entries written before invitations (sign-in invitations design, "API"). `customer_account`: a customer's address tried to sign in to the team (Customer Service design).
    reason:
      | 'domain_not_allowed'
      | 'not_invited'
      | 'user_disabled'
      | 'account_not_linked'
      | 'customer_account';
    method: 'google' | 'dev' | 'magic_link';
    hostedDomain?: string | null;
  };
  sign_out: Record<string, never>;
  user_role_changed: { from: OrganisationRole | null; to: OrganisationRole };
  user_disabled: { tokensRevoked: number };
  user_enabled: Record<string, never>;
  // An invitation by its id (the target) and its role, never its address. `role` is absent on a refusal made before the invitation was read.
  invitation_created: { role: OrganisationRole };
  invitation_cancelled: { role?: OrganisationRole };
  project_created: { key: string; template?: TemplateName; visibility?: Visibility };
  // Refusals of issue commands for lack of a role (decision 31); successes are in issue_event.
  issue_created: { key: string };
  issue_updated: { key: string };
  issue_transitioned: { key: string };
  issue_deleted: { key: string };
  issue_restored: { key: string };
  // Refusals of comment commands, the issue as target (comments design, "Permissions"); ids and keys only, never a body.
  comment_added: { key: string };
  comment_edited: { key: string; commentId: string };
  comment_deleted: { key: string; commentId: string };
  // Refusals of link commands, the request's issue as target (links design, "Permissions and visibility"): the other issue by id, never by key or title, so no key of another project is frozen here.
  issue_linked: { key: string; otherId: string; as: LinkAs };
  issue_unlinked: { key: string; linkId: string };
  // Refused deletes of an attachment (attachments design, "Access"), the issue as target: the file by id, never its name. Uploads and deletes themselves are in issue_event.
  attachment_deleted: { key: string; attachmentId: string };
  // A project's explicit bindings (decision 40). `role` is null on a refused removal of someone without a binding.
  project_member_added: { projectId: string; role: ProjectRole };
  project_member_role_changed: { projectId: string; from: ProjectRole; to: ProjectRole };
  project_member_removed: { projectId: string; role: ProjectRole | null; tokensRevoked?: number };
  // A token's name is never recorded: a person may write anything into it.
  // `oauthClientId` for a token minted by MCP sign-in; the client's name is never recorded either, as anyone who registers chooses it.
  token_created: {
    scope: TokenScope;
    projectIds: string[] | null;
    expiresAt: string;
    oauthClientId?: string;
  };
  // `replaced`: a fresh consent of the same sign-in client; `code_reused`: its authorization code was presented twice (MCP sign-in, decisions 6 and 8).
  token_revoked: { reason: 'by_owner' | 'replaced' | 'code_reused' };
  // A trial import from Jira (milestone 4, decision 24): numbers only, never a name, a site or a key from Jira.
  jira_imported: {
    runId: string;
    replay: boolean;
    issues: number;
    events: number;
    placeholders: number;
    unmapped: number;
  };
  // Project configuration and the organisation's field definitions (decision 26). Ids and fixed words only: never a name, a description, a label or a resolution. Every key is optional, so a refusal records the action with only what it knows.
  project_updated: { fields?: ChangedFields };
  project_visibility_changed: { from?: Visibility; to?: Visibility };
  // The sprints switch (sprints switch design): before and after.
  project_sprints_changed: { from?: boolean; to?: boolean };
  project_archived: Record<string, never>;
  project_unarchived: Record<string, never>;
  // A project's own Ideas started, or brought back from an Undo, recorded on the project (Ideas per project design, "Starting"): the Ideas' key. Absent on a refusal.
  ideas_started: { key?: string };
  issue_type_added: { typeId?: string };
  issue_type_changed: { typeId?: string; fields?: ChangedFields };
  issue_type_retired: { typeId?: string; movedTo?: string | null; issuesMoved?: number };
  issue_types_reordered: Record<string, never>;
  status_added: { statusId?: string };
  status_changed: { statusId?: string; fields?: ChangedFields };
  status_retired: { statusId?: string; movedTo?: string | null; issuesMoved?: number };
  statuses_reordered: Record<string, never>;
  workflow_changed: { statusIds?: string[] };
  // `fields`: which of the three the change made (since 2026-12-18); an older entry has none.
  project_field_changed: {
    fieldId?: string;
    enabled?: boolean;
    required?: boolean;
    typeIds?: string[] | null;
    fields?: ('enabled' | 'required' | 'typeIds')[];
  };
  custom_field_created: { type?: CustomFieldType };
  custom_field_changed: { fields?: ChangedFields; optionIds?: string[] };
  custom_field_retired: Record<string, never>;
  custom_field_restored: Record<string, never>;
  // The Ideas board's default view (Ideas design, "API"): its column, group and sort ids as stored (a field by its id, never its name), so Settings › Changes names the columns, never counts them. Absent on a refusal.
  board_view_default_changed: { columns?: string[]; group?: string; sort?: string };
  // The organisation's own settings: which of them changed, never a value.
  organisation_updated: { fields?: ('name' | 'timeZone')[] };
  // A project's sprints (decision 21): numbers and field names, never a name or a goal. `number` is absent on a refused create; `moved` counts the issues that moved on, `shifted` the later sprints whose days moved with it.
  sprint_created: { projectId: string; number?: number };
  sprint_changed: { projectId: string; number?: number; fields?: string[]; shifted?: number };
  sprint_ended: {
    projectId: string;
    number?: number;
    early?: boolean;
    moved?: number;
    shifted?: number;
  };
  // Saved views (views design, "Routes and contracts"): the view by id and the page by its fixed word, never a name or a query. The target is the project. `viewId` is absent on a refused create.
  view_created: { viewId?: string; page?: 'issues' | 'backlog' | 'board' | 'ideas' };
  view_changed: { viewId?: string; fields?: ('name' | 'query')[] };
  views_reordered: Record<string, never>;
  view_removed: { viewId?: string };
  view_restored: { viewId?: string };
  // Code linked to issues (code and releases design, "Security"): GitHub's own numbers (the App's, an installation's) and repository ids, never a name, a login or a secret. A connection and an installation target the organisation, a project's repositories and branch prefix the project. An installation heard by the webhook is recorded by the system, through `automation`. Not in CONFIG_ACTIONS: Settings › Changes does not list code settings in v1.
  code_connected: { appId?: string };
  code_installation_added: { installationId?: string };
  code_installation_removed: { installationId?: string };
  code_repositories_changed: { added?: string[]; removed?: string[] };
  code_settings_changed: { fields?: 'branchPrefix'[] };
  // Environments and releases (code and releases design, "Security"): the environment and the release by id, never a name, a branch or an address. The target is the project. Not in CONFIG_ACTIONS either.
  environment_added: { environmentId?: string };
  environment_changed: {
    environmentId?: string;
    fields?: ('name' | 'repositoryId' | 'branch' | 'url')[];
  };
  environment_removed: { environmentId?: string };
  environments_reordered: Record<string, never>;
  // Release planning (release planning design, "Access and audit"): ids only. `code_release_cut` also covers Ship by Done, with what happened to unfinished work.
  code_release_cut: { releaseId?: string; unfinished?: 'move' | 'out' };
  code_release_planned: { releaseId?: string };
  code_release_changed: { releaseId?: string; fields?: ('name' | 'target')[] };
  code_release_issues_changed: { releaseId?: string | null; issueIds?: string[] };
  code_release_suggestion_answered: { suggestionId?: string; answer?: 'move' | 'keep' };
  // The epic's branch set by hand (epic's branch design, "Permissions and privacy"): the epic is the target, the repository by id and the branch name (null: the setting cleared). Absent on a refusal. Not in CONFIG_ACTIONS, and no Activity line on the epic.
  epic_branch_set: { repositoryId?: string; branch?: string | null };
  // Rules that move issues with their code (code rules design, decision 10): the rule by id, which parts changed and its switch, never a branch, a status or an environment by name. The target is the project. Unlike the other code settings these are in CONFIG_ACTIONS: a rule changes issues, so Settings › Changes shows who set it up.
  code_rule_added: { ruleId?: string };
  code_rule_changed: { ruleId?: string; fields?: string[]; enabled?: boolean };
  code_rule_removed: { ruleId?: string };
  code_rules_reordered: Record<string, never>;
  // Organisation › Customers (Customer Service design, "Who manages what"): the company is the target; a person and a project by id, never a name or an address. Absent on a refusal.
  customer_company_created: Record<string, never>;
  customer_company_changed: { fields?: ('name' | 'shortName' | 'domain')[] };
  customer_company_archived: Record<string, never>;
  customer_person_added: { userId?: string };
  customer_person_disabled: { userId?: string };
  customer_person_enabled: { userId?: string };
  customer_person_removed: { userId?: string };
  // From the company (target the company, the project by id) or from the project (target the project, the company by id).
  customer_access_given: { projectId?: string; companyId?: string };
  customer_access_taken: { projectId?: string; companyId?: string };
  // A project's Customer Service settings (target the project): which parts changed, never a value; its switch; who hears about requests, by id.
  customer_service_changed: { fields?: string[] };
  customer_service_switched: { enabled?: boolean };
  request_watcher_added: { userId?: string };
  request_watcher_removed: { userId?: string };
};
export type AuditAction = keyof AuditDetails;

type AuditEntryOf<A extends AuditAction> = {
  action: A;
  outcome: 'success' | 'denied' | 'failed';
  actor: {
    kind: 'user' | 'system';
    userId: string | null;
    credential: Caller['credential'] | null;
  };
  // `automation` is the system's channel: only the settle of sprints writes it (decision 17).
  origin: Omit<RequestOrigin, 'via'> & { via: Via | 'automation' };
  target?: {
    type:
      | 'user'
      | 'project'
      | 'token'
      | 'issue'
      | 'custom_field'
      | 'sprint'
      | 'organisation'
      | 'invitation'
      | 'customer_company';
    id: string;
  };
  details?: AuditDetails[A];
};
export type AuditEntry = { [A in AuditAction]: AuditEntryOf<A> }[AuditAction];
// An action with the details that action carries, kept together: what a command records, done or refused, before the caller and the target are added.
export type AuditChange = {
  [A in AuditAction]: Pick<AuditEntryOf<A>, 'action' | 'details'>;
}[AuditAction];

// The keys `record()` lets through for each action, checked at run time too, since a cast or an object spread can carry more than the type says.
export const AUDIT_DETAIL_KEYS: { readonly [A in AuditAction]: readonly string[] } = {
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
};

// A refusal for lack of permission inside a transaction. It carries its audit entry out, so `refusals` writes it after the rollback has released the locks.
export class Denied extends Error {
  constructor(readonly entry: AuditEntry) {
    super('Denied');
  }
}

export function byCaller(caller: Caller): Pick<AuditEntry, 'actor' | 'origin'> {
  const { userId, credential, ...origin } = caller;
  return { actor: { kind: 'user', userId, credential }, origin };
}

@Injectable()
export class AuditLogService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  // Runs a command whose transaction may throw `Denied`: the transaction has rolled back and released its locks by then, so the entry is written on the plain connection, kept although the change was not, and the answer is 403 `forbidden`.
  async refusals<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Denied)) throw error;
      await this.record(error.entry);
      throw forbidden();
    }
  }

  // Pass the transaction as `executor` when there is one, so the entry stands or falls with the change it records.
  async record(entry: AuditEntry, executor: Kysely<DB> = this.db): Promise<void> {
    const allowedKeys = AUDIT_DETAIL_KEYS[entry.action];
    for (const key of Object.keys(entry.details ?? {}))
      if (!allowedKeys.includes(key))
        throw new Error(`Audit details of ${entry.action} may not carry the key ${key}.`);
    await executor
      .insertInto('audit_log')
      .values({
        org_id: await organisationId(executor),
        actor_id: entry.actor.userId,
        actor_kind: entry.actor.kind,
        via: entry.origin.via,
        credential_kind: entry.actor.credential?.kind ?? null,
        credential_id: entry.actor.credential?.id ?? null,
        ip: entry.origin.ip,
        user_agent: entry.origin.userAgent,
        action: entry.action,
        target_type: entry.target?.type ?? null,
        target_id: entry.target?.id ?? null,
        outcome: entry.outcome,
        request_id: entry.origin.requestId,
        details: JSON.stringify(entry.details ?? {}),
      })
      .execute();
  }
}

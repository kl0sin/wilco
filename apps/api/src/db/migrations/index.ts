import type { Migration } from 'kysely/migration';
import { baseline } from './0001_baseline.js';
import { auth } from './0002_auth.js';
import { projectsAndIssues } from './0003_projects_and_issues.js';
import { projectDescription } from './0004_project_description.js';
import { apiTokens } from './0005_api_tokens.js';
import { projectAccess } from './0006_project_access.js';
import { projectImporting } from './0007_project_importing.js';
import { projectConfiguration } from './0008_project_configuration.js';
import { orderAndSprints } from './0009_order_and_sprints.js';
import { boardVisits } from './0010_board_visits.js';
import { organisationVersion } from './0011_organisation_version.js';
import { issueComments } from './0012_issue_comments.js';
import { issueLinks } from './0013_issue_links.js';
import { epics } from './0014_epics.js';
import { deletedIssues } from './0015_deleted_issues.js';
import { ideas } from './0016_ideas.js';
import { forYou } from './0017_for_you.js';
import { issueMention } from './0018_issue_mention.js';
import { ideasPerProject } from './0021_ideas_per_project.js';
import { projectViews } from './0022_project_views.js';
import { issueFollow } from './0023_issue_follow.js';
import { code } from './0024_code.js';
import { environments } from './0025_environments.js';
import { releasesByDone } from './0026_releases_by_done.js';
import { attachments } from './0027_attachments.js';
import { tokenLastClient } from './0028_token_last_client.js';
import { releasePlanning } from './0029_release_planning.js';
import { mcpOauth } from './0030_mcp_oauth.js';
import { textSearch } from './0031_text_search.js';
import { codeAccountType } from './0032_code_account_type.js';
import { userLastSeen } from './0033_user_last_seen.js';
import { issueEventActor } from './0034_issue_event_actor.js';
import { live } from './0035_live.js';
import { codeRules } from './0036_code_rules.js';
import { codeRuleRuns } from './0037_code_rule_runs.js';
import { branchDeleted } from './0038_branch_deleted.js';
import { invitations } from './0039_invitations.js';
import { customerService } from './0040_customer_service.js';
import { requestText } from './0041_request_text.js';
import { requestKind } from './0042_request_kind.js';
import { epicBranch } from './0043_epic_branch.js';
import { projectSprints } from './0044_project_sprints.js';
import { requestTold } from './0045_request_told.js';
import { ideasDemoOptions } from './0046_ideas_demo_options.js';
import { pullRequestFork } from './0047_pull_request_fork.js';
import { invitationMail } from './0048_invitation_mail.js';

// A new migration is a new file plus one entry here. Names sort in the order they run.
const factories: Record<string, (appRole: string) => Migration> = {
  '0001_baseline': baseline,
  '0002_auth': auth,
  '0003_projects_and_issues': projectsAndIssues,
  '0004_project_description': projectDescription,
  '0005_api_tokens': apiTokens,
  '0006_project_access': projectAccess,
  '0007_project_importing': projectImporting,
  '0008_project_configuration': projectConfiguration,
  '0009_order_and_sprints': orderAndSprints,
  '0010_board_visits': boardVisits,
  '0011_organisation_version': organisationVersion,
  '0012_issue_comments': issueComments,
  '0013_issue_links': issueLinks,
  '0014_epics': epics,
  '0015_deleted_issues': deletedIssues,
  '0016_ideas': ideas,
  '0017_for_you': forYou,
  '0018_issue_mention': issueMention,
  '0021_ideas_per_project': ideasPerProject,
  '0022_project_views': projectViews,
  '0023_issue_follow': issueFollow,
  '0024_code': code,
  '0025_environments': environments,
  '0026_releases_by_done': releasesByDone,
  '0027_attachments': attachments,
  '0028_token_last_client': tokenLastClient,
  '0029_release_planning': releasePlanning,
  '0030_mcp_oauth': mcpOauth,
  '0031_text_search': textSearch,
  '0032_code_account_type': codeAccountType,
  '0033_user_last_seen': userLastSeen,
  '0034_issue_event_actor': issueEventActor,
  '0035_live': live,
  '0036_code_rules': codeRules,
  '0037_code_rule_runs': codeRuleRuns,
  '0038_branch_deleted': branchDeleted,
  '0039_invitations': invitations,
  '0040_customer_service': customerService,
  '0041_request_text': requestText,
  '0042_request_kind': requestKind,
  '0043_epic_branch': epicBranch,
  '0044_project_sprints': projectSprints,
  '0045_request_told': requestTold,
  '0046_ideas_demo_options': ideasDemoOptions,
  '0047_pull_request_fork': pullRequestFork,
  '0048_invitation_mail': invitationMail,
};

export const MIGRATION_NAMES: readonly string[] = Object.keys(factories).sort();

export function migrations(appRole: string): Record<string, Migration> {
  return Object.fromEntries(
    Object.entries(factories).map(([name, factory]) => [name, factory(appRole)]),
  );
}

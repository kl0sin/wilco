import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Kysely } from 'kysely';
import { AuthGuard } from './access/auth.guard.js';
import { SessionController } from './access/session.controller.js';
import { AttachmentSweep } from './attachments/sweep.js';
import { AuditLogService } from './audit/audit-log.service.js';
import { AUTH, createAuth } from './auth/auth.js';
import { CodeController, CodeDevController } from './code/code.controller.js';
import { CodeService } from './code/code.service.js';
import { EnvironmentsService } from './code/environments.service.js';
import { ReleasesController } from './code/releases.controller.js';
import { ReleasesService } from './code/releases.service.js';
import { RuleRunner } from './code/rule-runs.js';
import { RulesService } from './code/rules.service.js';
import { WebhookHandler } from './code/webhook.js';
import { CONFIG, type Config } from './config/config.js';
import { DbModule, KYSELY } from './db/db.module.js';
import { CustomFieldService } from './fields/custom-field.service.js';
import { FieldsController } from './fields/fields.controller.js';
import { ForYouModule } from './for-you/for-you.module.js';
import { OrganisationController } from './organisation/organisation.controller.js';
import { OrganisationService } from './organisation/organisation.service.js';
import { UpdateCheck } from './organisation/update-check.js';
import type { DB } from './db/db.types.js';
import { HealthController } from './health/health.controller.js';
import { Guide } from './help/guide.js';
import { HelpController } from './help/help.controller.js';
import { IdeasController, ProjectIdeasController } from './ideas/ideas.controller.js';
import { IdeasService } from './ideas/ideas.service.js';
import { ReadinessService } from './health/readiness.service.js';
import { FileLinkService } from './mcp/file-links.js';
import { LiveHub } from './live/live-hub.js';
import { MailOutbox } from './mail/outbox.js';
import { Sender } from './mail/sender.js';
import { LiveController } from './live/live.controller.js';
import { McpHandler } from './mcp/mcp.handler.js';
import { MembershipService } from './people/membership.service.js';
import { LinkSignInController } from './auth/link-sign-in.controller.js';
import { InvitationsController } from './people/invitations.controller.js';
import { InvitationsService } from './people/invitations.service.js';
import { UsersController } from './people/users.controller.js';
import { AttachmentService } from './issues/attachment.service.js';
import { AttachmentsController } from './issues/attachments.controller.js';
import { BoardController } from './issues/board.controller.js';
import { BoardService } from './issues/board.service.js';
import { CommentService } from './issues/comment.service.js';
import { CommentsController } from './issues/comments.controller.js';
import { IssueService } from './issues/issue.service.js';
import { IssuesController } from './issues/issues.controller.js';
import { LinkService } from './issues/link.service.js';
import { COMES_WITH, COMES_WITH_SECONDS } from './issues/mention-rows.js';
import { LinksController } from './issues/links.controller.js';
import { PlanningController } from './issues/planning.controller.js';
import { PlanningService } from './issues/planning.service.js';
import { UndoService } from './issues/undo.service.js';
import { ProjectMembersService } from './projects/project-members.service.js';
import { ProjectSettingsService } from './projects/project-settings.service.js';
import { ProjectWorkflowService } from './projects/project-workflow.service.js';
import { ProjectService } from './projects/project.service.js';
import { ProjectsController } from './projects/projects.controller.js';
import { TokenService } from './tokens/token.service.js';
import { TokensController } from './tokens/tokens.controller.js';
import { OauthController } from './oauth/oauth.controller.js';
import { OauthService } from './oauth/oauth.service.js';
import { ViewsController } from './views/views.controller.js';
import { PortalSignInController } from './service/portal-sign-in.controller.js';
import { CustomersController } from './service/customers.controller.js';
import { CustomersService } from './service/customers.service.js';
import {
  ProjectServiceController,
  RequestQueueController,
  RequestSettleController,
} from './service/project-service.controller.js';
import { PortalController } from './service/portal.controller.js';
import { PortalService } from './service/portal.service.js';
import { ProjectServiceService } from './service/project-service.service.js';
import { LateWatch } from './service/late-watch.js';
import { QueueService } from './service/queue.service.js';
import { ViewsService } from './views/views.service.js';
import { StaticWebModule } from './web/static-web.module.js';

@Module({
  imports: [DbModule, ForYouModule],
  controllers: [
    HealthController,
    SessionController,
    UsersController,
    InvitationsController,
    ProjectsController,
    IssuesController,
    CommentsController,
    AttachmentsController,
    LinksController,
    IdeasController,
    ProjectIdeasController,
    PlanningController,
    BoardController,
    TokensController,
    OauthController,
    FieldsController,
    OrganisationController,
    ViewsController,
    CodeController,
    ReleasesController,
    HelpController,
    LiveController,
    PortalSignInController,
    LinkSignInController,
    CustomersController,
    ProjectServiceController,
    RequestQueueController,
    RequestSettleController,
    PortalController,
  ],
  providers: [
    ReadinessService,
    AuditLogService,
    MembershipService,
    InvitationsService,
    ProjectService,
    ProjectMembersService,
    ProjectSettingsService,
    ProjectWorkflowService,
    IssueService,
    CommentService,
    AttachmentService,
    AttachmentSweep,
    LinkService,
    IdeasService,
    PlanningService,
    UndoService,
    BoardService,
    TokenService,
    FileLinkService,
    OauthService,
    CustomFieldService,
    OrganisationService,
    UpdateCheck,
    ViewsService,
    CodeService,
    EnvironmentsService,
    ReleasesService,
    RulesService,
    RuleRunner,
    WebhookHandler,
    McpHandler,
    Guide,
    LiveHub,
    Sender,
    MailOutbox,
    CustomersService,
    ProjectServiceService,
    QueueService,
    LateWatch,
    PortalService,
    // How long before a comment an assignment or a move still comes with it (For you design, call 43); the end-to-end module sets it.
    { provide: COMES_WITH, useValue: COMES_WITH_SECONDS },
    // Every Nest route needs a session unless it is marked Public().
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: config.webDist ? [StaticWebModule.forRoot(config.webDist)] : [],
      // The development seed of a GitHub connection, where development sign-in is on only (never in production).
      controllers: config.devSignIn ? [CodeDevController] : [],
      providers: [
        { provide: CONFIG, useValue: config },
        {
          provide: AUTH,
          inject: [KYSELY, AuditLogService, MembershipService, InvitationsService, MailOutbox],
          useFactory: (
            db: Kysely<DB>,
            audit: AuditLogService,
            membership: MembershipService,
            invitations: InvitationsService,
            outbox: MailOutbox,
          ) =>
            createAuth({
              db,
              config,
              audit,
              invitations,
              mailQueued: () => outbox.sendSoon(),
              beforeSession: (user, origin, viaDomain) =>
                membership.ensure(user, origin, viaDomain).then(() => undefined),
            }),
        },
      ],
      exports: [CONFIG, AUTH],
    };
  }
}

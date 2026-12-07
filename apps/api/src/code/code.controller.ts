import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  type CodeEnvironmentCreate,
  type CodeEnvironmentPatch,
  type CodeIssue,
  type CodeProject,
  type CodeRepositoriesPut,
  type CodeSettingsPatch,
  type Reorder,
  codeConnectQuery,
  codeEnvironmentCreateSchema,
  codeEnvironmentPatchSchema,
  codeRepositoriesPutSchema,
  codeSettingsPatchSchema,
  reorderSchema,
} from '@wilco/contracts';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import { highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { forbidden } from '../http/api-error.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CodeService, saveConnection } from './code.service.js';
import { EnvironmentsService } from './environments.service.js';
import { recordInstallation } from './webhook.js';

// A removal's version, from the query (a DELETE has no body), as a saved view's removal takes it.
const versionQuery = new ZodPipe(z.coerce.number().int().positive());

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const redirect = (res: ServerResponse, location: string): void => {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.end();
};

// Code linked to issues (design 2026-12-02-wilco-code-and-releases): the issue's code, the project's code settings, and the GitHub App's connect flow. Session only, like every /api/v1 route.
@Controller()
export class CodeController {
  constructor(
    private readonly code: CodeService,
    private readonly environments: EnvironmentsService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Get('issues/:key/code')
  issue(@CurrentAccess() access: Access, @Param('key') key: string): Promise<CodeIssue> {
    return this.code.issue(access, key);
  }

  @Get('projects/:key/code')
  project(@CurrentAccess() access: Access, @Param('key') key: string): Promise<CodeProject> {
    return this.code.project(access, key);
  }

  @Patch('projects/:key/code')
  settings(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeSettingsPatchSchema)) body: CodeSettingsPatch,
  ): Promise<CodeProject> {
    return this.code.settings(access, key, body);
  }

  @Put('projects/:key/code/repositories')
  repositories(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeRepositoriesPutSchema)) body: CodeRepositoriesPut,
  ): Promise<CodeProject> {
    return this.code.repositories(access, key, body);
  }

  @Post('projects/:key/environments')
  addEnvironment(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeEnvironmentCreateSchema)) body: CodeEnvironmentCreate,
  ): Promise<CodeProject> {
    return this.environments.add(access, key, body);
  }

  // Before `:id`, so "order" is never read as an id.
  @Put('projects/:key/environments/order')
  reorderEnvironments(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(reorderSchema)) body: Reorder,
  ): Promise<CodeProject> {
    return this.environments.reorder(access, key, body);
  }

  @Patch('projects/:key/environments/:id')
  changeEnvironment(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id') id: string,
    @Body(new ZodPipe(codeEnvironmentPatchSchema)) body: CodeEnvironmentPatch,
  ): Promise<CodeProject> {
    return this.environments.change(access, key, id, body);
  }

  @Delete('projects/:key/environments/:id')
  removeEnvironment(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id') id: string,
    @Query('version', versionQuery) version: number,
  ): Promise<CodeProject> {
    return this.environments.remove(access, key, id, { version });
  }

  // A page that posts the App's manifest to GitHub, with its own CSP (the app's `form-action 'self'` forbids posting to GitHub): the form may go to GitHub only, and the one script that submits it runs by its nonce.
  @Get('code/github/connect')
  async connect(
    @CurrentAccess() access: Access,
    @Query() raw: Record<string, unknown>,
    @Res() res: ServerResponse,
  ): Promise<void> {
    // An empty `account` is the person's own GitHub account.
    const query = new ZodPipe(codeConnectQuery).transform(
      Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== '')),
      { type: 'query' },
    );
    const { key } = await this.code.connector(access, query.project);
    const state = await this.code.mintState(access, 'manifest', key);
    const github = this.config.github.url;
    const base = this.config.baseUrl;
    const action = new URL(
      query.account === undefined
        ? '/settings/apps/new'
        : `/organizations/${query.account}/settings/apps/new`,
      `${github}/`,
    );
    action.searchParams.set('state', state);
    const manifest = {
      name: `wilco ${new URL(base).hostname}`.slice(0, 34),
      url: base,
      hook_attributes: { url: `${base}/api/v1/code/github/webhook`, active: true },
      redirect_url: `${base}/api/v1/code/github/manifest-return`,
      setup_url: `${base}/api/v1/code/github/setup`,
      setup_on_update: false,
      public: false,
      default_permissions: { contents: 'read', pull_requests: 'read', metadata: 'read' },
      default_events: ['push', 'pull_request'],
    };
    const nonce = randomBytes(16).toString('base64');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; form-action ${new URL(github).origin}; base-uri 'none'; frame-ancestors 'none'`,
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Connecting to GitHub</title></head>
<body style="font: 15px system-ui, sans-serif; margin: 48px;">
<form id="manifest" method="post" action="${escape(action.href)}">
<input type="hidden" name="manifest" value="${escape(JSON.stringify(manifest))}">
<p>Taking you to GitHub to create wilco's app.</p>
<noscript><button type="submit">Continue to GitHub</button></noscript>
</form>
<script nonce="${nonce}">document.getElementById('manifest').submit();</script>
</body></html>`);
  }

  @Get('code/github/manifest-return')
  async manifestReturn(
    @CurrentAccess() access: Access,
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Res() res: ServerResponse,
  ): Promise<void> {
    const key = await this.code.connect(access, code, state);
    redirect(res, `${this.config.baseUrl}/projects/${key}/settings/code`);
  }

  // "Install it on GitHub": a one-use `state` for the setup return, since GitHub passes it on only when the installation URL had one.
  @Get('code/github/install')
  async install(
    @CurrentAccess() access: Access,
    @Query('project') project: unknown,
    @Res() res: ServerResponse,
  ): Promise<void> {
    const { key } = await this.code.connector(access, typeof project === 'string' ? project : '');
    const connection = await this.code.openConnection();
    const url = new URL(`${connection.githubUrl}/apps/${connection.slug}/installations/new`);
    url.searchParams.set('state', await this.code.mintState(access, 'install', key));
    redirect(res, url.href);
  }

  @Get('code/github/setup')
  async setup(
    @CurrentAccess() access: Access,
    @Query('installation_id') installationId: unknown,
    @Query('state') state: unknown,
    @Res() res: ServerResponse,
  ): Promise<void> {
    const key = await this.code.setup(access, installationId, state);
    redirect(res, `${this.config.baseUrl}/projects/${key}/settings/code`);
  }
}

const seedSchema = z.strictObject({
  appId: z
    .number()
    .int()
    .positive()
    .max(2 ** 50),
  webhookSecret: z.string().min(16).max(200),
  account: z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/),
  accountType: z.enum(['User', 'Organization']).default('Organization'),
  installationId: z
    .number()
    .int()
    .positive()
    .max(2 ** 50),
  repositories: z
    .array(
      z.strictObject({
        id: z
          .number()
          .int()
          .positive()
          .max(2 ** 50),
        fullName: z.string().regex(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/),
      }),
    )
    .max(20),
});

// `POST /api/v1/dev/code/connection` (plan, "How GitHub is simulated"): mounted only where development sign-in is on, never in production. Seeds the organisation's connection (made again, it replaces the App), an installation and its repositories, sealed as the real path seals them, so specs and flows can post signed webhooks. An organisation Owner or Admin only.
@Controller('dev/code')
export class CodeDevController {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Post('connection')
  @HttpCode(201)
  async seed(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(seedSchema)) body: z.infer<typeof seedSchema>,
  ): Promise<{
    appId: number;
    repositories: { id: string; githubId: number; fullName: string }[];
  }> {
    const role = highestRole(access.bindings);
    if (role !== 'Owner' && role !== 'Admin') throw forbidden();
    return this.db.transaction().execute(async (trx) => {
      const connection = await saveConnection(
        trx,
        this.config,
        await organisationId(trx),
        access.caller.userId,
        {
          appId: String(body.appId),
          slug: `wilco-${body.account.toLowerCase()}`,
          clientId: `Iv1.dev${body.appId}`,
          account: body.account,
          accountType: body.accountType,
          pem: 'development seed: no key',
          webhookSecret: body.webhookSecret,
          clientSecret: 'development seed: no secret',
        },
      );
      const installation = await recordInstallation(trx, connection, {
        githubId: String(body.installationId),
        account: body.account,
        repositories: body.repositories.map((r) => ({ id: r.id, full_name: r.fullName })),
      });
      const rows = await trx
        .selectFrom('code_repository')
        .select(['id', 'github_id', 'full_name'])
        .where('installation_id', '=', installation)
        .where(
          'github_id',
          'in',
          body.repositories.length === 0 ? ['0'] : body.repositories.map((r) => String(r.id)),
        )
        .orderBy('full_name')
        .execute();
      return {
        appId: body.appId,
        repositories: rows.map((r) => ({
          id: r.id,
          githubId: Number(r.github_id),
          fullName: r.full_name,
        })),
      };
    });
  }
}

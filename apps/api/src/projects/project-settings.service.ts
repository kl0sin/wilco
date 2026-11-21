import { Inject, Injectable } from '@nestjs/common';
import type { ProjectSettings, UpdateProject, Visibility } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { readableProject } from '../access/visible-projects.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { configCommand } from './config-command.js';
import { settingsOf, snapshot } from './project-detail.js';

// A project's general settings (decisions 15 to 17, 25): read by anyone who reads the project; name, description, visibility, archive and unarchive by its Admins, each a settings command.
@Injectable()
export class ProjectSettingsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // The visibility check inside the snapshot, as getSchema: checked outside it, a change in between would make `readRole` see a project the check let through as unreadable (a 500).
  read(access: Access, key: string): Promise<ProjectSettings> {
    return snapshot(this.db, async (trx) =>
      settingsOf(trx, access, (await readableProject(trx, access, key)).id),
    );
  }

  // Name and description write one entry naming what changed; visibility writes its own (decision 26). The same values again change nothing.
  update(access: Access, key: string, body: UpdateProject): Promise<ProjectSettings> {
    return configCommand(
      this.db,
      this.audit,
      access,
      key,
      { version: body.version, refused: { action: 'project_updated', details: {} } },
      async (trx, project) => {
        const stored = await trx
          .selectFrom('project')
          .select(['name', 'description', 'visibility'])
          .where('id', '=', project.id)
          .executeTakeFirstOrThrow();
        const description = body.description === undefined ? undefined : body.description || null;
        const fields: ('name' | 'description')[] = [];
        if (body.name !== undefined && body.name !== stored.name) fields.push('name');
        if (description !== undefined && description !== stored.description)
          fields.push('description');
        const visibility =
          body.visibility !== undefined && body.visibility !== stored.visibility
            ? body.visibility
            : undefined;
        if (fields.length === 0 && visibility === undefined) return false;
        await trx
          .updateTable('project')
          .set({
            ...(fields.includes('name') ? { name: body.name } : {}),
            ...(fields.includes('description') ? { description } : {}),
            ...(visibility ? { visibility } : {}),
          })
          .where('id', '=', project.id)
          .execute();
        const by = {
          outcome: 'success' as const,
          ...byCaller(access.caller),
          target: { type: 'project' as const, id: project.id },
        };
        if (fields.length > 0)
          await this.audit.record({ action: 'project_updated', details: { fields }, ...by }, trx);
        if (visibility)
          await this.audit.record(
            {
              action: 'project_visibility_changed',
              details: { from: stored.visibility as Visibility, to: visibility },
              ...by,
            },
            trx,
          );
        return true;
      },
    );
  }

  archive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, true);
  }

  unarchive(access: Access, key: string, version: number): Promise<ProjectSettings> {
    return this.archiving(access, key, version, false);
  }

  private archiving(
    access: Access,
    key: string,
    version: number,
    archive: boolean,
  ): Promise<ProjectSettings> {
    const action = archive ? 'project_archived' : 'project_unarchived';
    return configCommand(
      this.db,
      this.audit,
      access,
      key,
      { version, refused: { action, details: {} }, archived: archive ? 'refuse' : 'only' },
      async (trx, project) => {
        await trx
          .updateTable('project')
          .set({ archived_at: archive ? sql<Date>`now()` : null })
          .where('id', '=', project.id)
          .execute();
        await this.audit.record(
          {
            action,
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: project.id },
            details: {},
          },
          trx,
        );
        return true;
      },
    );
  }
}

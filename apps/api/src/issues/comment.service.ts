import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type Comment,
  type CommentVisibility,
  type CreateComment,
  commentBodySchema,
  type IdeaHealth,
  type PostUpdate,
  type StatusUpdate,
  type UpdateComment,
  updateBodySchema,
} from '@wilco/contracts';
import { type Kysely, type Transaction, sql } from 'kysely';
import { afterTeamReply } from '../service/request-hooks.js';
import { isLiveRequest } from './requests.js';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { type Locked, mayRead } from '../access/may-read.js';
import { stillActive } from '../access/still-active.js';
import { lockVisibleProject, visibleProjectIds } from '../access/visible-projects.js';
import {
  type AuditChange,
  type AuditEntry,
  AuditLogService,
  byCaller,
  Denied,
} from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { UUID } from '../fields/custom-values.js';
import * as z from 'zod';
import { apiError, validationFailed } from '../http/api-error.js';
import { settingsError } from '../projects/config-command.js';
import { commentNotFound, readComments } from './comment-rows.js';
import { bindToComment, removeWithComment } from './attachment.service.js';
import { actorColumns } from './history-rows.js';
import { COMES_WITH, addedMentions, writeMentionRows } from './mention-rows.js';
import { idConflict, issueNotFound } from './issue.service.js';
import { parseIssueKey } from './issue-key.js';

export { commentNotFound } from './comment-rows.js';
const notARequest = () =>
  apiError(422, 'not_a_request', 'Only a request has replies to the customer.');
const replyMentions = () =>
  apiError(
    422,
    'reply_mentions',
    'A reply to the customer mentions nobody. Mention people in a note.',
  );
const commentDeleted = () => apiError(409, 'comment_deleted', 'This comment was deleted.');
const versionConflict = (version: number) =>
  apiError(409, 'version_conflict', 'This comment has changed since you loaded it.', { version });

// The comment commands (comments design, "The order of checks"), step for step. A comment's text is written to `issue_comment.body` and nowhere else: never to an event, an audit entry, a log line or an error.
@Injectable()
export class CommentService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    @Inject(COMES_WITH) private readonly comesWith: number,
  ) {}

  /** 201 with the new comment, or `created: false` with the stored one when the same id, author, issue and body come again. */
  add(
    access: Access,
    issueKey: string,
    input: CreateComment,
  ): Promise<{ comment: Comment; created: boolean }> {
    return this.post(access, issueKey, { ...input, health: null });
  }

  /** A status update (Ideas design, "Status updates"): a comment with a health, on an idea only (422 `{ key: 'not_idea' }` after the read and the ability). `created: false` with the stored one when the same id comes again for a live update of this idea by the caller with the same health and body; any other use of the id, a deleted update included, 409 `id_conflict`. */
  async postUpdate(
    access: Access,
    issueKey: string,
    input: PostUpdate,
  ): Promise<{ update: StatusUpdate; created: boolean }> {
    const { comment, created } = await this.post(access, issueKey, input);
    return { update: { ...comment, health: input.health }, created };
  }

  private async post(
    access: Access,
    issueKey: string,
    input: {
      id?: string | undefined;
      body: string;
      health: IdeaHealth | null;
      attachments?: string[] | undefined;
      visibility?: CommentVisibility | undefined;
    },
  ): Promise<{ comment: Comment; created: boolean }> {
    const reply = input.visibility === 'public';
    const { caller } = access;
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw issueNotFound();
    const key = `${parsed.projectKey}-${parsed.number}`;
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // FOR KEY SHARE: it waits for a settings command, never for an issue command or another comment.
        const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
        if (!project) throw issueNotFound();
        await stillActive(trx, access, project.id);
        mayRead(access, project, issueNotFound);
        const issue = await trx
          .selectFrom('issue')
          .select('id')
          .where('project_id', '=', project.id)
          .where('number', '=', parsed.number)
          .where('deleted_at', 'is', null)
          .executeTakeFirst();
        if (!issue) throw issueNotFound();
        if (
          !allowed(
            access.ability,
            'update',
            subject('Issue', {
              id: issue.id,
              projectId: project.id,
              projectVisibility: project.visibility,
            }),
          )
        )
          throw this.denied(access, { action: 'comment_added', details: { key } }, issue.id);
        if (input.health !== null && project.kind !== 'ideas')
          throw validationFailed({ key: 'not_idea' });
        // A reply to the customer (Customer Service design, "Words"): only on a live request, never with a mention (mentions belong in notes).
        if (reply) {
          if (!(await isLiveRequest(trx, issue.id))) throw notARequest();
          if (addedMentions(input.body).length > 0) throw replyMentions();
        }

        // The same create again: the stored comment, nothing written. Read in any project, not through visibleProjectIds: an id used anywhere, by a comment or an issue, is a clash, and the 409 says nothing about where.
        const repeat = async (id: string) => {
          const used = await trx
            .selectFrom('issue_comment')
            .select(['issue_id', 'author_id', 'body', 'health', 'deleted_at', 'visibility'])
            .where('id', '=', id)
            .executeTakeFirst();
          if (!used) return undefined;
          // A repeat only of a live one: a health alone has the body '' a deleted comment has, so the body cannot tell. A comment and an update never answer each other.
          if (
            used.deleted_at !== null ||
            used.issue_id !== issue.id ||
            used.author_id !== caller.userId ||
            used.health !== input.health ||
            used.body !== input.body ||
            used.visibility !== (input.visibility ?? 'internal')
          )
            throw idConflict();
          return { comment: await this.readOne(trx, id, key), created: false };
        };
        if (input.id !== undefined) {
          const again = await repeat(input.id);
          if (again) return again;
          const issueId = await trx
            .selectFrom('issue')
            .select('id')
            .where('id', '=', input.id)
            .executeTakeFirst();
          if (issueId) throw idConflict();
        }
        // After the repeat: an add that committed just before the archive and is retried gets its comment back.
        if (project.archived_at !== null) throw settingsError.archived();

        const inserted = await trx
          .insertInto('issue_comment')
          .values({
            ...(input.id === undefined ? {} : { id: input.id }),
            issue_id: issue.id,
            project_id: project.id,
            author_id: caller.userId,
            body: input.body,
            ...(input.health === null ? {} : { health: input.health }),
            ...(reply ? { visibility: 'public' } : {}),
          })
          .onConflict((conflict) => conflict.column('id').doNothing())
          .returning('id')
          .executeTakeFirst();
        if (!inserted) {
          // A twin with the same id committed while this one ran (FOR KEY SHARE lets two adds pass together): the repeat rule answers it, never a 500.
          const twin = input.id === undefined ? undefined : await repeat(input.id);
          if (!twin) throw new Error('A comment insert conflicted on an id it did not send.');
          return twin;
        }
        await trx
          .insertInto('issue_event')
          .values({
            ...actorColumns(caller),
            issue_id: issue.id,
            project_id: project.id,
            kind: 'commented',
            comment_id: inserted.id,
          })
          .execute();
        await writeMentionRows(trx, {
          issueId: issue.id,
          projectId: project.id,
          author: caller,
          ids: addedMentions(input.body),
          commentId: inserted.id,
          comesWith: this.comesWith,
        });
        // The files it carries and the pictures its text took (attachments design, "Routes"), after the repeat rule: a retry answered above has them already.
        await bindToComment(trx, caller, issue.id, inserted.id, input.body, input.attachments);
        const comment = await this.readOne(trx, inserted.id, key);
        if (reply)
          await afterTeamReply(trx, issue.id, { by: comment.author.name, body: input.body });
        return { comment, created: true };
      }),
    );
  }

  // One select with both checks on purpose (plan decision 26): the SQL filter and the read rule each refuse alone.
  async get(access: Access, id: string): Promise<Comment> {
    if (!UUID.test(id)) throw commentNotFound();
    const row = await this.db
      .selectFrom('issue_comment as c')
      .innerJoin('issue', (join) =>
        join.onRef('issue.id', '=', 'c.issue_id').onRef('issue.project_id', '=', 'c.project_id'),
      )
      .innerJoin('project', 'project.id', 'issue.project_id')
      .select([
        'c.id',
        'issue.id as issue_id',
        'issue.number',
        'project.id as project_id',
        'project.key',
        'project.visibility',
      ])
      .where('c.id', '=', id.toLowerCase())
      .where('issue.deleted_at', 'is', null)
      .where('issue.project_id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    if (
      !row ||
      !allowed(
        access.ability,
        'read',
        subject('Issue', {
          id: row.issue_id,
          projectId: row.project_id,
          projectVisibility: row.visibility as Locked['visibility'],
        }),
      )
    )
      throw commentNotFound();
    return this.readOne(this.db, row.id, `${row.key}-${row.number}`);
  }

  /** The stored comment unchanged (no event, no new version) when the body is the stored one. The body is checked once the comment is read, by its own rule: a status update's (plain, trimmed, '' allowed, 2,000) or a comment's (Ideas design, "The body"); the health never changes. */
  async edit(
    access: Access,
    id: string,
    input: Pick<UpdateComment, 'version'> & { body: string },
  ): Promise<Comment> {
    return this.command(access, id, 'comment_edited', async (trx, current, project, key) => {
      const checked = z.safeParse(
        current.health === null ? commentBodySchema : updateBodySchema,
        input.body,
      );
      if (!checked.success) throw validationFailed({ body: checked.error.issues[0]?.code ?? '_' });
      const body = checked.data;
      if (project.archived_at !== null) throw settingsError.archived();
      if (current.deleted_at !== null) throw commentDeleted();
      if (input.version !== current.version) throw versionConflict(current.version);
      // A reply stays a reply when edited, and still names nobody.
      if (current.visibility === 'public' && addedMentions(body).length > 0) throw replyMentions();
      if (body !== current.body) {
        await trx
          .updateTable('issue_comment')
          .set((eb) => ({
            body,
            version: eb('version', '+', 1),
            edited_at: sql`now()`,
          }))
          .where('id', '=', current.id)
          .execute();
        await this.event(trx, access, current, 'comment_edited');
        // A picture pasted while editing: the caller's held files the new text links.
        await bindToComment(trx, access.caller, current.issue_id, current.id, body);
        // Only the people the edit adds: a mention already there was heard when it was written.
        await writeMentionRows(trx, {
          issueId: current.issue_id,
          projectId: current.project_id,
          author: access.caller,
          ids: addedMentions(body, current.body),
          commentId: current.id,
          comesWith: this.comesWith,
        });
      }
      return this.readOne(trx, current.id, key);
    });
  }

  /** Nothing written when it was already deleted (after the ability check). */
  async remove(access: Access, id: string): Promise<void> {
    await this.command(access, id, 'comment_deleted', async (trx, current, project) => {
      // Before the archive: a delete whose answer was lost before an archive still gets its 204.
      if (current.deleted_at !== null) return;
      if (project.archived_at !== null) throw settingsError.archived();
      await trx
        .updateTable('issue_comment')
        .set({ body: '', deleted_at: sql`now()`, deleted_by: access.caller.userId })
        .where('id', '=', current.id)
        .execute();
      await this.event(trx, access, current, 'comment_deleted');
      // Its files go with it (owner's choice 8).
      await removeWithComment(trx, access.caller, current.id);
    });
  }

  // Edit and delete by comment id: the id parsed, the project of a comment the caller can see found by its key and locked, the caller and the read checked on the locked row, the comment locked (FOR NO KEY UPDATE of the comment only: an issue save never waits for it), then the ability; `work` does the rest.
  private async command<T>(
    access: Access,
    id: string,
    action: 'comment_edited' | 'comment_deleted',
    work: (trx: Transaction<DB>, current: Current, project: Locked, key: string) => Promise<T>,
  ): Promise<T> {
    if (!UUID.test(id)) throw commentNotFound();
    const commentId = id.toLowerCase();
    const where = await this.db
      .selectFrom('issue_comment')
      .innerJoin('project', 'project.id', 'issue_comment.project_id')
      .select('project.key')
      .where('issue_comment.id', '=', commentId)
      // A hidden comment ends here, as a made-up id does: no transaction, no lock, nothing to time.
      .where('project.id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    if (!where) throw commentNotFound();
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const project = await lockVisibleProject(trx, access, where.key, 'key share');
        if (!project) throw commentNotFound();
        await stillActive(trx, access, project.id);
        mayRead(access, project, commentNotFound);
        const current = await trx
          .selectFrom('issue_comment')
          .innerJoin('issue', (join) =>
            join
              .onRef('issue.id', '=', 'issue_comment.issue_id')
              .onRef('issue.project_id', '=', 'issue_comment.project_id'),
          )
          .select([
            'issue_comment.id',
            'issue_comment.issue_id',
            'issue_comment.project_id',
            'issue_comment.author_id',
            'issue_comment.body',
            'issue_comment.version',
            'issue_comment.deleted_at',
            'issue_comment.health',
            'issue_comment.visibility',
            'issue.number',
          ])
          .where('issue_comment.id', '=', commentId)
          .where('issue_comment.project_id', '=', project.id)
          .where('issue.deleted_at', 'is', null)
          .forNoKeyUpdate('issue_comment')
          .executeTakeFirst();
        if (!current) throw commentNotFound();
        const key = `${project.key}-${current.number}`;
        const issueRow = subject('Issue', {
          id: current.issue_id,
          projectId: project.id,
          projectVisibility: project.visibility,
        });
        const own =
          allowed(access.ability, 'update', issueRow) && current.author_id === access.caller.userId;
        const moderates =
          action === 'comment_deleted' &&
          allowed(
            access.ability,
            'administer',
            subject('Project', { id: project.id, visibility: project.visibility }),
          );
        if (!own && !moderates)
          throw this.denied(access, { action, details: { key, commentId } }, current.issue_id);
        return work(trx, current, project, key);
      }),
    );
  }

  // Ids and keys only, never a body (comments design, "Permissions").
  private denied(
    access: Access,
    change: Extract<
      AuditChange,
      { action: 'comment_added' | 'comment_edited' | 'comment_deleted' }
    >,
    issueId: string,
  ): Denied {
    return new Denied({
      ...change,
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'issue', id: issueId },
    } as AuditEntry);
  }

  // The command's one event: the caller's columns, the issue, the kind and the comment, nothing else.
  private async event(
    trx: Transaction<DB>,
    access: Access,
    comment: Pick<Current, 'id' | 'issue_id' | 'project_id'>,
    kind: 'comment_edited' | 'comment_deleted',
  ): Promise<void> {
    await trx
      .insertInto('issue_event')
      .values({
        ...actorColumns(access.caller),
        issue_id: comment.issue_id,
        project_id: comment.project_id,
        kind,
        comment_id: comment.id,
      })
      .execute();
  }

  private async readOne(db: Kysely<DB>, id: string, issueKey: string): Promise<Comment> {
    const comment = (await readComments(db, [id], issueKey)).get(id);
    if (!comment) throw new Error(`Comment ${id} cannot be read back.`);
    return comment;
  }
}

type Current = {
  id: string;
  issue_id: string;
  project_id: string;
  author_id: string;
  body: string;
  version: number;
  deleted_at: Date | null;
  health: string | null;
  visibility: string;
  number: number;
};

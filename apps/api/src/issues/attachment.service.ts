import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type Attachment,
  attachmentIdsIn,
  type AttachmentKind,
  type AttachmentList,
  type AttachmentRemoved,
  lookOf,
  POSTER_MAX_BYTES,
  type RestoreAttachment,
  type UploadQuery,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, type RawBuilder, type SqlBool, type Transaction, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller } from '../access/caller.js';
import { mayRead } from '../access/may-read.js';
import { stillActive } from '../access/still-active.js';
import { lockVisibleProject, visibleProjectIds } from '../access/visible-projects.js';
import { sniffKind } from '../attachments/sniff.js';
import { UNDO_MINUTES } from '../attachments/sweep.js';
import {
  BadImage,
  place,
  prepareImage,
  readHead,
  receive,
  removeAll,
  roomFor,
  sha256Of,
  writePoster,
} from '../attachments/storage.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { containsPattern } from '../db/like.js';
import { UUID } from '../fields/custom-values.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';
import { actorColumns, json, peopleById } from './history-rows.js';
import { parseIssueKey } from './issue-key.js';

export const attachmentNotFound = () =>
  apiError(404, 'attachment_not_found', 'Attachment not found');
export const tooLarge = (maxBytes: number) =>
  apiError(413, 'too_large', `Too large: ${Math.floor(maxBytes / 1024 / 1024)} MB at most.`);
const storageFull = () => apiError(507, 'storage_full', 'The server has no room for more files.');
export const kindNotAllowed = () => apiError(415, 'kind_not_allowed', 'This kind is not allowed.');
const undoExpired = () => apiError(409, 'undo_expired', 'The time to undo this has passed.');
const idLinkedElsewhere = () =>
  apiError(
    409,
    'id_conflict',
    "Another issue's text links this file id. Send the file without an id, or with a new one.",
  );

/** How long a held file waits for a save to take it. */
const HELD_FOR = sql<Date>`now() + interval '1 day'`;

type Row = {
  id: string;
  issue_id: string;
  project_id: string;
  comment_id: string | null;
  in_description: boolean;
  uploader_id: string;
  name: string;
  kind: string;
  size: string;
  thumb: boolean;
  width: number | null;
  height: number | null;
  added_at: Date;
  held_until: Date | null;
  from_customer: boolean;
};
const COLUMNS = [
  'a.id',
  'a.issue_id',
  'a.project_id',
  'a.comment_id',
  'a.in_description',
  'a.uploader_id',
  'a.name',
  'a.kind',
  'a.size',
  'a.thumb',
  'a.width',
  'a.height',
  'a.added_at',
  'a.held_until',
  'a.from_customer',
] as const;

type Place = { issueId: string; projectId: string; visibility: Visibility; key: string };

/** A file as the routes serve it: what the headers need. */
export type Served = { id: string; name: string; kind: AttachmentKind; thumb: boolean };

// What the caller may do on an issue: add (update) and delete any file (administer the project).
function abilities(access: Access, at: Place) {
  const issue = subject('Issue', {
    id: at.issueId,
    projectId: at.projectId,
    projectVisibility: at.visibility,
  });
  return {
    read: allowed(access.ability, 'read', issue),
    update: allowed(access.ability, 'update', issue),
    administer: allowed(
      access.ability,
      'administer',
      subject('Project', { id: at.projectId, visibility: at.visibility }),
    ),
  };
}
const mayDelete = (access: Access, at: Place, uploaderId: string) => {
  const may = abilities(access, at);
  return may.administer || (may.update && uploaderId === access.caller.userId);
};

export type Received = {
  tmp: string;
  kind: AttachmentKind;
  image: boolean;
  pixels: { width: number; height: number } | null;
  size: number;
  sha256: Buffer;
};

/** A file sent as a request's body, checked before a byte is read (its declared length, the free space), streamed to a temporary file under the limit, sniffed and an image re-encoded. The caller stores it and removes `tmp` in the end; a refusal removes it here. The team's uploads and a customer's (Customer Service design, "Attachments") take this one way in. */
export async function receiveUpload(
  config: Config['attachments'],
  request: Readable & { headers: IncomingHttpHeaders },
  name: string,
  max: number,
): Promise<Received> {
  const length = request.headers['content-length'];
  if (length !== undefined && Number(length) > max) throw tooLarge(max);
  // Before a byte is read: as much as the file may be, under the floor of free space ATTACHMENTS_MIN_FREE_MB keeps.
  const room = await roomFor(
    config.dir,
    length === undefined ? max : Number(length),
    config.minFreeBytes,
  );
  if (!room) throw storageFull();
  const { tmp } = await receive(request, config.dir, max);
  try {
    const kind = sniffKind(await readHead(tmp), name);
    if (kind === null) throw kindNotAllowed();
    const image = lookOf(kind) === 'image';
    const pixels = image
      ? await prepareImage(tmp, kind).catch(() => Promise.reject(kindNotAllowed()))
      : null;
    return { tmp, kind, image, pixels, size: (await stat(tmp)).size, sha256: await sha256Of(tmp) };
  } catch (error) {
    await removeAll(tmp);
    throw error;
  }
}

// The attachment commands and reads (attachments design, "Routes" and "Access"). Every file a caller cannot read answers as one that does not exist: 404 `attachment_not_found`.
@Injectable()
export class AttachmentService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  get maxBytes(): number {
    return this.config.attachments.maxBytes;
  }
  private path(id: string): string {
    return join(this.config.attachments.dir, id);
  }
  get dir(): string {
    return this.config.attachments.dir;
  }

  /** The issue's live files, newest first, with the caller's own held ones (`held: true`); `withHeld` false leaves those out (MCP). */
  async list(access: Access, issueKey: string, withHeld = true): Promise<AttachmentList> {
    const at = await this.readableIssue(access, issueKey);
    const rows = await this.db
      .selectFrom('attachment as a')
      .select(COLUMNS)
      .where('a.issue_id', '=', at.issueId)
      .where('a.deleted_at', 'is', null)
      .where((eb) =>
        withHeld
          ? eb.or([eb('a.held_until', 'is', null), eb('a.uploader_id', '=', access.caller.userId)])
          : eb('a.held_until', 'is', null),
      )
      .orderBy('a.added_at', 'desc')
      .orderBy('a.id', 'desc')
      .execute();
    return { items: await this.answers(this.db, access, at, rows), maxBytes: this.maxBytes };
  }

  /** `POST /issues/:key/attachments`: checked before a byte is read, streamed to disk under the limit, sniffed, an image re-encoded, then stored with its event in one transaction. `created: false` with the stored file when the caller sends the same id again. The body is a request, or MCP's inline bytes as a stream; `max` is lower for an MCP upload link (its declared size). */
  async upload(
    access: Access,
    issueKey: string,
    query: UploadQuery,
    request: Readable & { headers: IncomingHttpHeaders },
    max = this.maxBytes,
  ): Promise<{ attachment: Attachment; created: boolean }> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw attachmentNotFound();
    const at = await this.mayAdd(access, issueKey);
    if (query.id !== undefined) {
      const again = await this.repeat(access, at, query.id);
      if (again) return { attachment: again, created: false };
      if (await linkedElsewhere(this.db, access, at, query.id)) throw idLinkedElsewhere();
    }
    const { tmp, kind, image, pixels, size, sha256 } = await receiveUpload(
      this.config.attachments,
      request,
      query.name,
      max,
    );
    let placed: string | undefined;
    try {
      return await this.db.transaction().execute(async (trx) => {
        const now = await this.lockIssue(trx, access, parsed);
        if (!abilities(access, now).update) throw forbidden();
        // A file the stored description already links is taken at once, as its save would have taken it (the New issue dialog sends its pictures after the create). Read under the issue's lock, so a save running beside it either sees the row or is seen. Only from whoever wrote that text: anyone else's upload under its id is refused, so no one puts their file into another person's text or takes the id its writer is about to send.
        const { description } = await trx
          .selectFrom('issue')
          .select('description')
          .where('id', '=', now.issueId)
          .forShare()
          .executeTakeFirstOrThrow();
        const linked = query.id !== undefined && attachmentIdsIn(description).includes(query.id);
        if (linked && (await descriptionWriter(trx, now.issueId)) !== access.caller.userId)
          throw attachmentNotFound();
        const held = query.held === 'true' && !linked;
        const inserted = await trx
          .insertInto('attachment')
          .values({
            ...(query.id === undefined ? {} : { id: query.id }),
            issue_id: now.issueId,
            project_id: now.projectId,
            uploader_id: access.caller.userId,
            name: query.name,
            kind,
            size: String(size),
            sha256,
            thumb: image,
            width: pixels?.width ?? null,
            height: pixels?.height ?? null,
            held_until: held ? HELD_FOR : null,
          })
          .onConflict((conflict) => conflict.column('id').doNothing())
          .returning('id')
          .executeTakeFirst();
        if (!inserted) {
          // A twin with the same id committed while this one streamed: the repeat rule answers it.
          const twin =
            query.id === undefined ? undefined : await this.repeat(access, now, query.id, trx);
          if (!twin) throw attachmentNotFound();
          return { attachment: twin, created: false };
        }
        if (!held)
          await trx
            .insertInto('issue_event')
            .values({
              ...actorColumns(access.caller),
              issue_id: now.issueId,
              project_id: now.projectId,
              kind: 'attachment_added',
              new_value: json(inserted.id),
              new_display: query.name,
            })
            .execute();
        if (linked)
          await trx
            .updateTable('attachment')
            .set({ in_description: true })
            .where('id', '=', inserted.id)
            .execute();
        // Moved to its id before the commit: a failed commit removes them below; a committed row always has its bytes.
        await place(tmp, this.path(inserted.id), image);
        placed = this.path(inserted.id);
        return { attachment: await this.readOne(trx, access, now, inserted.id), created: true };
      });
    } catch (error) {
      if (placed !== undefined) await removeAll(placed);
      throw error;
    } finally {
      await removeAll(tmp);
    }
  }

  /** The file behind `GET /attachments/:id[...]`, read by the issue's rule: a missing, deleted, someone else's held or unreadable file is the same 404. */
  async file(access: Access, id: string): Promise<Served> {
    const { row } = await this.readable(access, id);
    return { id: row.id, name: row.name, kind: row.kind as AttachmentKind, thumb: row.thumb };
  }

  /** One file as the list answers it, by the same rule (MCP's get_attachment), with where its bytes are. */
  async get(access: Access, id: string): Promise<{ attachment: Attachment; path: string }> {
    const { row, at } = await this.readable(access, id);
    return { attachment: await this.readOne(this.db, access, at, row.id), path: this.path(row.id) };
  }

  /** `PUT /attachments/:id/poster`: a PDF's or video's first picture from its uploader, PNG or JPEG under POSTER_MAX_BYTES, re-encoded into the thumbnail once; a second is ignored. A write on the issue (security review A2-4): the uploader still needs `update` on it and a project that is not archived, as an upload does, checked again under the lock. */
  async poster(access: Access, id: string, request: IncomingMessage): Promise<void> {
    const { row, at } = await this.readable(access, id);
    const look = lookOf(row.kind as AttachmentKind);
    if (row.uploader_id !== access.caller.userId || (look !== 'pdf' && look !== 'video'))
      throw attachmentNotFound();
    await this.mayAdd(access, at.key);
    const length = request.headers['content-length'];
    if (length !== undefined && Number(length) > POSTER_MAX_BYTES) throw tooLarge(POSTER_MAX_BYTES);
    if (row.thumb) return;
    const { tmp } = await receive(request, this.dir, POSTER_MAX_BYTES);
    try {
      const head = await readHead(tmp);
      if (sniffKind(head, 'poster.png') === null && sniffKind(head, 'poster.jpg') === null)
        throw kindNotAllowed();
      await writePoster(tmp, `${tmp}.thumb`, look).catch(() => Promise.reject(kindNotAllowed()));
      await this.db.transaction().execute(async (trx) => {
        const parsed = parseIssueKey(at.key);
        if (!parsed) throw attachmentNotFound(); // never: `at.key` is built from the row
        await this.lockIssue(trx, access, parsed);
        const taken = await trx
          .updateTable('attachment')
          .set({ thumb: true })
          .where('id', '=', row.id)
          .where('thumb', '=', false)
          .where('deleted_at', 'is', null)
          .returning('id')
          .executeTakeFirst();
        if (taken) await place(`${tmp}.thumb`, `${this.path(row.id)}.thumb`, false);
      });
    } catch (error) {
      if (error instanceof BadImage) throw kindNotAllowed();
      throw error;
    } finally {
      await removeAll(tmp);
    }
  }

  /** `DELETE /attachments/:id`: the removal an Undo names; the bytes stay until `until`. The same caller again inside that time gets the same answer; anyone else a 404. A refusal for lack of permission is audited. */
  async remove(access: Access, id: string): Promise<AttachmentRemoved> {
    return this.command(access, id, async (trx, row, at) => {
      if (row.deleted_at !== null) {
        const open = await this.undoOpen(trx, row.id);
        if (row.deleted_by !== access.caller.userId || row.removal_id === null || !open)
          throw attachmentNotFound();
        return this.removed(row.id, row.removal_id, row.deleted_at);
      }
      if (!mayDelete(access, at, row.uploader_id))
        throw new Denied({
          action: 'attachment_deleted',
          outcome: 'denied',
          ...byCaller(access.caller),
          target: { type: 'issue', id: at.issueId },
          details: { key: at.key, attachmentId: row.id },
        });
      if (row.archived) throw settingsError.archived();
      const done = await trx
        .updateTable('attachment')
        .set({
          deleted_at: sql`now()`,
          deleted_by: access.caller.userId,
          removal_id: access.caller.requestId,
        })
        .where('id', '=', row.id)
        .returning('deleted_at')
        .executeTakeFirstOrThrow();
      if (row.held_until === null) await removedEvent(trx, access.caller, row);
      return this.removed(row.id, access.caller.requestId, done.deleted_at as Date);
    });
  }

  /** `POST /attachments/:id/restore`: the Undo, only by the person who deleted it while they still may delete it, naming that removal; after the Undo time 409 `undo_expired`. */
  async restore(access: Access, id: string, input: RestoreAttachment): Promise<Attachment> {
    return this.command(access, id, async (trx, row, at) => {
      if (
        row.deleted_at === null ||
        row.deleted_by !== access.caller.userId ||
        row.removal_id !== input.removal ||
        !mayDelete(access, at, row.uploader_id)
      )
        throw attachmentNotFound();
      if (!(await this.undoOpen(trx, row.id))) throw undoExpired();
      if (row.archived) throw settingsError.archived();
      await trx
        .updateTable('attachment')
        .set({ deleted_at: null, deleted_by: null, removal_id: null })
        .where('id', '=', row.id)
        .execute();
      if (row.held_until === null)
        await trx
          .insertInto('issue_event')
          .values({
            ...actorColumns(access.caller),
            issue_id: row.issue_id,
            project_id: row.project_id,
            kind: 'attachment_added',
            new_value: json(row.id),
            new_display: row.name,
            meta: JSON.stringify({ undoes: input.removal }),
          })
          .execute();
      return this.readOne(trx, access, at, row.id);
    });
  }

  // A delete or a restore by the file's id: the project found among those the caller can see, locked FOR KEY SHARE, the caller and the read checked, the file locked; a hidden one ends before any lock, as a made-up id does.
  private async command<T>(
    access: Access,
    id: string,
    work: (trx: Transaction<DB>, row: Locked, at: Place) => Promise<T>,
  ): Promise<T> {
    if (!UUID.test(id)) throw attachmentNotFound();
    const fileId = id.toLowerCase();
    const where = await this.db
      .selectFrom('attachment')
      .innerJoin('project', 'project.id', 'attachment.project_id')
      .select('project.key')
      .where('attachment.id', '=', fileId)
      .where('project.id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    if (!where) throw attachmentNotFound();
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const project = await lockVisibleProject(trx, access, where.key, 'key share');
        if (!project) throw attachmentNotFound();
        await stillActive(trx, access, project.id);
        mayRead(access, project, attachmentNotFound);
        const row = await trx
          .selectFrom('attachment as a')
          .innerJoin('issue', (join) =>
            join
              .onRef('issue.id', '=', 'a.issue_id')
              .onRef('issue.project_id', '=', 'a.project_id'),
          )
          .select([...COLUMNS, 'a.deleted_at', 'a.deleted_by', 'a.removal_id', 'issue.number'])
          .where('a.id', '=', fileId)
          .where('a.project_id', '=', project.id)
          .where('issue.deleted_at', 'is', null)
          .forNoKeyUpdate('a')
          .executeTakeFirst();
        if (!row || (row.held_until !== null && row.uploader_id !== access.caller.userId))
          throw attachmentNotFound();
        const at: Place = {
          issueId: row.issue_id,
          projectId: project.id,
          visibility: project.visibility,
          key: `${project.key}-${row.number}`,
        };
        if (!abilities(access, at).read) throw attachmentNotFound();
        return work(trx, { ...row, archived: project.archived_at !== null }, at);
      }),
    );
  }

  private async undoOpen(db: Kysely<DB>, id: string): Promise<boolean> {
    const row = await db
      .selectFrom('attachment')
      .select(sql<boolean>`deleted_at > now() - make_interval(mins => ${UNDO_MINUTES})`.as('open'))
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    return row.open;
  }

  private removed(id: string, removal: string, deletedAt: Date): AttachmentRemoved {
    return {
      id,
      removal,
      until: new Date(deletedAt.getTime() + UNDO_MINUTES * 60_000).toISOString(),
    };
  }

  // A repeat of the caller's own upload on this issue answers that file; any other use of the id is 404.
  private async repeat(
    access: Access,
    at: Place,
    id: string,
    db: Kysely<DB> = this.db,
  ): Promise<Attachment | undefined> {
    const used = await db
      .selectFrom('attachment')
      .select(['issue_id', 'uploader_id', 'deleted_at'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!used) return undefined;
    if (
      used.issue_id !== at.issueId ||
      used.uploader_id !== access.caller.userId ||
      used.deleted_at !== null
    )
      throw attachmentNotFound();
    return this.readOne(db, access, at, id);
  }

  /** The issue of a key if the caller may add a file to it now: read, change, and not archived, as the upload's transaction checks again. Before any byte is read, and before MCP signs an upload link, so no link is made that cannot work. */
  async mayAdd(access: Access, issueKey: string): Promise<Place> {
    const at = await this.readableIssue(access, issueKey);
    if (!abilities(access, at).update) throw forbidden();
    if (at.archived) throw settingsError.archived();
    return at;
  }

  // The issue of a key as the caller may read it, without a lock.
  private async readableIssue(
    access: Access,
    issueKey: string,
  ): Promise<Place & { archived: boolean }> {
    const parsed = parseIssueKey(issueKey);
    if (!parsed) throw attachmentNotFound();
    const row = await this.db
      .selectFrom('issue')
      .innerJoin('project', 'project.id', 'issue.project_id')
      .select([
        'issue.id',
        'project.id as project_id',
        'project.visibility',
        'project.key',
        'project.archived_at',
      ])
      .where('project.key', '=', parsed.projectKey)
      .where('issue.number', '=', parsed.number)
      .where('issue.deleted_at', 'is', null)
      .where('project.id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    const at = row && {
      issueId: row.id,
      projectId: row.project_id,
      visibility: row.visibility as Visibility,
      key: `${row.key}-${parsed.number}`,
      archived: row.archived_at !== null,
    };
    if (!at || !abilities(access, at).read) throw attachmentNotFound();
    return at;
  }

  // The upload's transaction: the project FOR KEY SHARE (it waits for a settings command, never for an issue command), the caller and the read on the locked row, the issue still live, the archive.
  private async lockIssue(
    trx: Transaction<DB>,
    access: Access,
    parsed: { projectKey: string; number: number },
  ): Promise<Place> {
    const project = await lockVisibleProject(trx, access, parsed.projectKey, 'key share');
    if (!project) throw attachmentNotFound();
    await stillActive(trx, access, project.id);
    mayRead(access, project, attachmentNotFound);
    const issue = await trx
      .selectFrom('issue')
      .select('id')
      .where('project_id', '=', project.id)
      .where('number', '=', parsed.number)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!issue) throw attachmentNotFound();
    const at = {
      issueId: issue.id,
      projectId: project.id,
      visibility: project.visibility,
      key: `${project.key}-${parsed.number}`,
    };
    if (!abilities(access, at).update) throw forbidden();
    if (project.archived_at !== null) throw settingsError.archived();
    return at;
  }

  // One live file by id, readable by the issue's rule.
  private async readable(access: Access, id: string): Promise<{ row: Row; at: Place }> {
    if (!UUID.test(id)) throw attachmentNotFound();
    const row = await this.db
      .selectFrom('attachment as a')
      .innerJoin('issue', (join) =>
        join.onRef('issue.id', '=', 'a.issue_id').onRef('issue.project_id', '=', 'a.project_id'),
      )
      .innerJoin('project', 'project.id', 'issue.project_id')
      .select([...COLUMNS, 'project.visibility', 'project.key', 'issue.number'])
      .where('a.id', '=', id.toLowerCase())
      .where('a.deleted_at', 'is', null)
      .where('issue.deleted_at', 'is', null)
      .where((eb) =>
        eb.or([eb('a.held_until', 'is', null), eb('a.uploader_id', '=', access.caller.userId)]),
      )
      .where('project.id', 'in', visibleProjectIds(this.db, access))
      .executeTakeFirst();
    const at = row && {
      issueId: row.issue_id,
      projectId: row.project_id,
      visibility: row.visibility as Visibility,
      key: `${row.key}-${row.number}`,
    };
    if (!row || !at || !abilities(access, at).read) throw attachmentNotFound();
    return { row, at };
  }

  private async readOne(
    db: Kysely<DB>,
    access: Access,
    at: Place,
    id: string,
  ): Promise<Attachment> {
    const rows = await db
      .selectFrom('attachment as a')
      .select(COLUMNS)
      .where('a.id', '=', id)
      .execute();
    const [answer] = await this.answers(db, access, at, rows);
    if (!answer) throw new Error(`Attachment ${id} cannot be read back.`);
    return answer;
  }

  private async answers(
    db: Kysely<DB>,
    access: Access,
    at: Place,
    rows: readonly Row[],
  ): Promise<Attachment[]> {
    const people = await peopleById(
      db,
      rows.map((row) => row.uploader_id),
    );
    return rows.map((row) => {
      const kind = row.kind as AttachmentKind;
      const uploader = people.get(row.uploader_id);
      return {
        id: row.id,
        issueKey: at.key,
        name: row.name,
        kind,
        look: lookOf(kind),
        size: Number(row.size),
        thumb: row.thumb,
        inDescription: row.in_description,
        commentId: row.comment_id,
        uploader: {
          id: row.uploader_id,
          name: uploader?.name ?? '',
          image: httpsImage(uploader?.image),
        },
        addedAt: row.added_at.toISOString(),
        mayDelete: mayDelete(access, at, row.uploader_id),
        width: row.width,
        height: row.height,
        held: row.held_until !== null,
        fromCustomer: row.from_customer,
      };
    });
  }
}

type Locked = Row & {
  deleted_at: Date | null;
  deleted_by: string | null;
  removal_id: string | null;
  number: number;
  archived: boolean;
};

async function removedEvent(
  trx: Kysely<DB>,
  caller: Caller,
  row: Pick<Row, 'id' | 'issue_id' | 'project_id' | 'name'>,
): Promise<void> {
  await trx
    .insertInto('issue_event')
    .values({
      ...actorColumns(caller),
      issue_id: row.issue_id,
      project_id: row.project_id,
      kind: 'attachment_removed',
      old_value: json(row.id),
      old_display: row.name,
    })
    .execute();
}

// Who wrote the issue's stored description: the person of its last change, else whoever created the issue.
async function descriptionWriter(trx: Kysely<DB>, issueId: string): Promise<string | null> {
  const last = await trx
    .selectFrom('issue_event')
    .select('actor_id')
    .where('issue_id', '=', issueId)
    .where((eb) =>
      eb.or([
        eb('kind', '=', 'created'),
        eb.and([eb('kind', '=', 'field_changed'), eb('field_key', '=', 'description')]),
      ]),
    )
    .orderBy('id', 'desc')
    .limit(1)
    .executeTakeFirst();
  return last?.actor_id ?? null;
}

// Whether another live issue of the organisation that the caller can read links `id` in a description someone else wrote (minors list, "A file id can be taken first on another issue"): that writer sends the file right after the text, so anyone else's upload under the id is refused before a byte is read and the writer's still lands. The text is stored before anyone else can read the id, so no lock is needed. Only texts the caller can read count, so the answer tells nothing of a project they cannot open (nobody reads an id from a text they cannot open). Found through the trigram index on live descriptions, then read as links. Never for the writer of the issue's own text that links it, wherever else that text was copied; the writer's own upload elsewhere is left as before. Left: a person who copies the text into an issue they write and sends a file there under its id first still takes it.
async function linkedElsewhere(
  db: Kysely<DB>,
  access: Access,
  at: Place,
  id: string,
): Promise<boolean> {
  const { userId } = access.caller;
  const linking = (
    await db
      .selectFrom('issue as i')
      .innerJoin('project as p', 'p.id', 'i.project_id')
      .select(['i.id', 'i.description'])
      .where(
        'p.org_id',
        '=',
        db.selectFrom('project').select('org_id').where('id', '=', at.projectId),
      )
      .where('i.project_id', 'in', visibleProjectIds(db, access))
      .where('i.deleted_at', 'is', null)
      .where('i.description', 'ilike', containsPattern(id))
      .execute()
  ).filter((text) => attachmentIdsIn(text.description).includes(id));
  if (
    linking.some((text) => text.id === at.issueId) &&
    (await descriptionWriter(db, at.issueId)) === userId
  )
    return false;
  for (const text of linking)
    if (text.id !== at.issueId && (await descriptionWriter(db, text.id)) !== userId) return true;
  return false;
}

// The caller's held files of an issue among `ids`, locked; the rest are someone else's, taken, deleted or of another issue.
async function heldOf(
  trx: Kysely<DB>,
  caller: Caller,
  issueId: string,
  ids: readonly string[],
): Promise<{ id: string; name: string; project_id: string; issue_id: string }[]> {
  if (ids.length === 0) return [];
  return trx
    .selectFrom('attachment')
    .select(['id', 'name', 'project_id', 'issue_id'])
    .where(sql<SqlBool>`id = any(${[...ids]}::uuid[])`)
    .where('issue_id', '=', issueId)
    .where('uploader_id', '=', caller.userId)
    .where('held_until', 'is not', null)
    .where('deleted_at', 'is', null)
    .forNoKeyUpdate()
    .execute();
}

// Takes held files: no longer held, with `set`, and each its `attachment_added` in the caller's request.
async function take(
  trx: Kysely<DB>,
  caller: Caller,
  files: readonly { id: string; name: string; project_id: string; issue_id: string }[],
  set: { comment_id: string } | { in_description: true },
): Promise<void> {
  if (files.length === 0) return;
  await trx
    .updateTable('attachment')
    .set({ ...set, held_until: null })
    .where(sql<SqlBool>`id = any(${files.map((file) => file.id)}::uuid[])`)
    .execute();
  await trx
    .insertInto('issue_event')
    .values(
      files.map((file) => ({
        ...actorColumns(caller),
        issue_id: file.issue_id,
        project_id: file.project_id,
        kind: 'attachment_added',
        new_value: json(file.id),
        new_display: file.name,
      })),
    )
    .execute();
}

/** A comment's files (design, "Routes", `POST /issues/:key/comments` and `PATCH /comments/:id`): each id of `sent` must be the caller's held file of the issue, else 422 `attachments: 'not_held'`; those and the caller's held files the body links get the comment and are taken. Linked ids that are not are left in the text. */
export async function bindToComment(
  trx: Kysely<DB>,
  caller: Caller,
  issueId: string,
  commentId: string,
  body: string,
  sent: readonly string[] = [],
): Promise<void> {
  const wanted = [...new Set([...sent, ...attachmentIdsIn(body)])];
  const held = await heldOf(trx, caller, issueId, wanted);
  const heldIds = new Set(held.map((file) => file.id));
  if (sent.some((id) => !heldIds.has(id))) throw validationFailed({ attachments: 'not_held' });
  await take(trx, caller, held, { comment_id: commentId });
}

/** A deleted comment's files go with it (owner's choice 8): each deleted with an `attachment_removed`, with no removal to undo. A picture the description also links stays, the description's from now on. */
export async function removeWithComment(
  trx: Kysely<DB>,
  caller: Caller,
  commentId: string,
): Promise<void> {
  await trx
    .updateTable('attachment')
    .set({ comment_id: null })
    .where('comment_id', '=', commentId)
    .where('in_description', '=', true)
    .where('deleted_at', 'is', null)
    .execute();
  const files = await trx
    .updateTable('attachment')
    .set({ deleted_at: sql`now()`, deleted_by: caller.userId })
    .where('comment_id', '=', commentId)
    .where('deleted_at', 'is', null)
    .returning(['id', 'issue_id', 'project_id', 'name'])
    .execute();
  for (const file of files) await removedEvent(trx, caller, file);
}

/** The description's save (design, "Routes"): the issue's files its text links are marked `in_description`, the caller's held ones among them taken; files it no longer links lose the mark and show in the strip. */
export async function bindToDescription(
  trx: Kysely<DB>,
  caller: Caller,
  issueId: string,
  description: string,
): Promise<void> {
  const linked = attachmentIdsIn(description);
  await take(trx, caller, await heldOf(trx, caller, issueId, linked), { in_description: true });
  await trx
    .updateTable('attachment')
    .set({ in_description: sql<boolean>`id = any(${linked}::uuid[])` })
    .where('issue_id', '=', issueId)
    .where('held_until', 'is', null)
    .where((eb) =>
      eb.or([eb('in_description', '=', true), sql<SqlBool>`id = any(${linked}::uuid[])`]),
    )
    .execute();
}

/** The history rows an attachment's Undo hides (design, "What is stored"): a removal so undone and the add that undid it (`meta.undoes`), and the adds of a request that wrote or edited a comment, which shows its files itself. One condition, put beside `visibleLinkEvent` in the stream's query, history's and the change entries'. A CASE, so the lookups run only for the two kinds, and `offset 0` keeps each a lookup by the issue's index: without it the planner may hash all of history instead. */
export function visibleAttachmentEvent(event: 'e' | 'issue_event'): RawBuilder<SqlBool> {
  const ref = (column: string) => sql.ref(`${event}.${column}`);
  return sql<SqlBool>`(case
    when ${ref('kind')} = 'attachment_added' then ${ref('meta')}->>'undoes' is null and not exists (
      select from issue_event c
      where c.issue_id = ${ref('issue_id')} and c.request_id = ${ref('request_id')}
        and c.kind in ('commented', 'comment_edited') offset 0)
    when ${ref('kind')} = 'attachment_removed' then not exists (
      select from issue_event undo
      where undo.issue_id = ${ref('issue_id')} and undo.kind = 'attachment_added'
        and undo.meta->>'undoes' = ${ref('request_id')}::text and undo.new_value = ${ref('old_value')} offset 0)
    else true end)`;
}

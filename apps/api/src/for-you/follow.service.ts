import { Inject, Injectable } from '@nestjs/common';
import type { Follow, FollowBody, FollowWhy } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { followWhy } from './classify.js';
import { FOR_YOU_SETTINGS, type ForYouSettings } from './for-you.service.js';
import { readerIssue } from './seen.service.js';

// Following (design "Following"): whether a person follows an issue and why, by the read's own rule (`followWhy`), and their hand choice. Anyone who reads the issue; a person's own preference, not history, not audited, like board_visit. A hidden, missing or deleted issue answers the missing issue's 404.
@Injectable()
export class FollowService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(FOR_YOU_SETTINGS) private readonly settings: ForYouSettings,
  ) {}

  async read(access: Access, key: string): Promise<Follow> {
    const issue = await readerIssue(this.db, access, key);
    return this.answer(access.caller.userId, issue.id);
  }

  /** `follow` and `stop` write the hand choice; `default` takes it away. Answers as the read. */
  async put(access: Access, key: string, { state }: FollowBody): Promise<Follow> {
    const issue = await readerIssue(this.db, access, key);
    const user = access.caller.userId;
    if (state === 'default')
      await this.db
        .deleteFrom('issue_follow')
        .where('user_id', '=', user)
        .where('issue_id', '=', issue.id)
        .execute();
    else
      await sql`
        insert into issue_follow (user_id, issue_id, state, changed_at)
        values (${user}::uuid, ${issue.id}::uuid, ${state}, now())
        on conflict (user_id, issue_id) do update set state = excluded.state, changed_at = excluded.changed_at`.execute(
        this.db,
      );
    return this.answer(user, issue.id);
  }

  /** The follow line's answer for one issue the caller reads, with the stored hand choice. `waiting` stays null until mentions wait. */
  async answer(user: string, issueId: string): Promise<Follow> {
    const horizon = sql`(now() - make_interval(secs => ${this.settings.horizonSeconds}))`;
    const hand = sql`(select h.state from issue_follow h where h.user_id = ${user}::uuid and h.issue_id = i.id)`;
    const { rows } = await sql<{ why: FollowWhy | null; hand: Follow['hand'] }>`
      select ${hand} as hand, ${followWhy(
        user,
        {
          id: sql`i.id`,
          assigneeId: sql`i.assignee_id`,
          reporterId: sql`i.reporter_id`,
          resolvedAt: sql`i.resolved_at`,
          projectKind: sql`p.kind`,
        },
        hand,
        horizon,
      )} as why
      from issue i join project p on p.id = i.project_id
      where i.id = ${issueId}::uuid`.execute(this.db);
    const why = rows[0]?.why ?? null;
    return { following: why !== null, why, hand: rows[0]?.hand ?? null, waiting: null };
  }
}

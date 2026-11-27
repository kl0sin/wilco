import { type Kysely, sql } from 'kysely';
import request from 'supertest';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { UNKNOWN_ACCOUNT, UNKNOWN_NAME } from '../src/import/jira-mapper.js';
import {
  matchPeople,
  PLACEHOLDER_DOMAIN,
  placeholderEmail,
} from '../src/people/placeholder-users.js';
import { signInAs } from './support/auth.js';
import { one, rows, TEST_APP_URL } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import type { Person } from './support/http.js';

const SOURCE = 'jira:jira.example.net';
const ANNA = '712020:0f6a1c9e-3b1d-4c2a-9a51-anna00000001';
const JAN = '712020:9d3e4f55-1c2b-4a6d-8e7f-jans00000003';
const TOM = '712020:5c7e2b10-8a44-4e0f-b3d2-tomr00000004';
const PIOTR = '712020:2a8b7c66-4d3e-4f1a-9b0c-piot00000002';
const BOT = '557058:f0000000-0000-4000-8000-automation01';
const ILKER = '712020:7e1f0a22-5b6c-4d7e-8f90-ilke00000005';

describe('matching Jira people', () => {
  let f: Fleet;
  let tom: Person;
  let db: Kysely<DB>;
  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    db = createDb<DB>(TEST_APP_URL);
  });
  afterAll(async () => {
    await db?.destroy();
    await f?.app.close();
  });
  const accounts = (...entries: [string, string, boolean?][]) =>
    new Map(entries.map(([id, name, app]) => [id, { name, app: app ?? false }]));

  it('matches by display name only, and only one person', async () => {
    const match = await matchPeople(db, SOURCE, accounts([ANNA, 'Anna K.'], [TOM, '  tom r. ']));
    expect(match.people).toEqual(
      new Map([
        [ANNA, f.anna.userId],
        [TOM, tom.userId],
      ]),
    );
    expect(match).toMatchObject({
      created: 0,
      findings: [
        { kind: 'mapped', field: 'person' },
        { kind: 'matched_person', value: 'Anna K.' },
        { kind: 'mapped', field: 'person' },
        { kind: 'matched_person', value: '  tom r. ' },
      ],
    });
  });

  // One normalisation, PostgreSQL's, for both sides: JavaScript's toLowerCase and the database's lower() disagree on some letters (review finding).
  it('matches a name whatever letters it holds, as the database compares them', async () => {
    const ilker = await signInAs(f.app, 'ilker@example.com', 'İlker Łukasz');
    const match = await matchPeople(db, SOURCE, accounts([ILKER, 'İlker Łukasz']));
    expect(match.people.get(ILKER)).toBe(ilker.userId);
    expect(match.created).toBe(0);
  });

  it('gives every other account a disabled placeholder, once', async () => {
    const first = await matchPeople(
      db,
      SOURCE,
      accounts(
        [JAN, 'Jan S.'],
        [BOT, 'Automation for Jira', true],
        [UNKNOWN_ACCOUNT, UNKNOWN_NAME],
      ),
    );
    const again = await matchPeople(
      db,
      SOURCE,
      accounts(
        [JAN, 'Jan S.'],
        [BOT, 'Automation for Jira', true],
        [UNKNOWN_ACCOUNT, UNKNOWN_NAME],
      ),
    );
    expect(first.created).toBe(3);
    expect(again.created).toBe(0);
    expect(again.people).toEqual(first.people);
    const placeholders = await rows(sql<{
      name: string;
      email: string;
      kind: string;
      disabled: boolean;
    }>`
      select name, email, kind, disabled_at is not null as disabled from "user" where email like ${'%@' + PLACEHOLDER_DOMAIN} order by name`);
    expect(placeholders).toEqual([
      {
        name: 'Automation for Jira',
        email: placeholderEmail(SOURCE, BOT),
        kind: 'internal',
        disabled: true,
      },
      { name: 'Jan S.', email: placeholderEmail(SOURCE, JAN), kind: 'internal', disabled: true },
      {
        name: UNKNOWN_NAME,
        email: placeholderEmail(SOURCE, UNKNOWN_ACCOUNT),
        kind: 'internal',
        disabled: true,
      },
    ]);
    expect(placeholderEmail(SOURCE, JAN)).toMatch(/^jira-[0-9a-f]{24}@placeholder\.invalid$/);
    expect(
      await rows(
        sql`select 1 from role_binding where principal_id = any(${[...first.people.values()]}::uuid[])`,
      ),
    ).toEqual([]);
    expect(first.findings).toEqual(
      expect.arrayContaining([
        { kind: 'placeholder', value: 'Jan S.' },
        { kind: 'app_account', value: 'Automation for Jira' },
      ]),
    );
  });

  it('never matches a placeholder, and gives an app a placeholder even when a person has its name', async () => {
    await signInAs(f.app, 'auto@example.com', 'Automation for Jira');
    const match = await matchPeople(
      db,
      'jira:other.example.net',
      accounts([JAN, 'Jan S.'], [BOT, 'Automation for Jira', true]),
    );
    expect(match.created).toBe(2); // another site: other placeholders; the first site's Jan S. is not a person to match
    expect(match.people.get(BOT)).not.toBe(
      (await one(sql<{ id: string }>`select id from "user" where email = 'auto@example.com'`)).id,
    );
  });

  it('treats a name two people share as no match', async () => {
    await signInAs(f.app, 'piotr.two@example.com', 'Piotr');
    const match = await matchPeople(db, SOURCE, accounts([PIOTR, 'Piotr']));
    expect(match.people.get(PIOTR)).not.toBe(f.piotr.userId);
    expect(match.findings).toEqual(
      expect.arrayContaining([
        { kind: 'ambiguous_person', value: 'Piotr' },
        { kind: 'placeholder', value: 'Piotr' },
      ]),
    );
  });

  it("never gives the missing author's stand-in to a person of that name", async () => {
    const someone = await signInAs(f.app, 'unknown.user@example.com', UNKNOWN_NAME);
    const match = await matchPeople(db, SOURCE, accounts([UNKNOWN_ACCOUNT, UNKNOWN_NAME]));
    expect(match.people.get(UNKNOWN_ACCOUNT)).not.toBe(someone.userId);
    expect(match.people.get(UNKNOWN_ACCOUNT)).toBe(
      (
        await one(
          sql<{
            id: string;
          }>`select id from "user" where email = ${placeholderEmail(SOURCE, UNKNOWN_ACCOUNT)}`,
        )
      ).id,
    );
  });

  // Whitespace around a name is not part of it, whichever kind: a tab must not split one name into two (review finding).
  it('treats names that differ only in surrounding whitespace as one name', async () => {
    await signInAs(f.app, 'zofia@example.com', 'Zofia');
    await rows(
      sql`insert into "user" (name, email, kind) values (${'Zofia\t'}, 'zofia.two@example.com', 'internal')`,
    );
    const match = await matchPeople(db, SOURCE, accounts([ILKER, ' Zofia\n']));
    expect(match.findings).toEqual(
      expect.arrayContaining([{ kind: 'ambiguous_person', value: ' Zofia\n' }]),
    );
  });

  it('never uses the email Jira sends', async () => {
    expect(await rows(sql`select 1 from "user" where email = 'jan@example.org'`)).toEqual([]);
  });

  // Two guards: the `.invalid` domain is in no allowed list, so the development sign-in refuses it first; `disabled_at` (asserted above) is the second, which this request cannot reach.
  it('cannot be signed in as: its domain is refused', async () => {
    const answer = await request(f.app.getHttpServer())
      .post('/api/auth/dev/sign-in')
      .send({ email: placeholderEmail(SOURCE, JAN), name: 'Jan S.' });
    expect(answer.status).not.toBe(200);
  });
});

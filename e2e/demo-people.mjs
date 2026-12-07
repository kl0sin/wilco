// The seven demo people with fixed ids, so the README's and the guide's pictures draw each of them with the same face on every run: a face is picked from the person's id (apps/web/src/app/ui/atoms/face-index.ts), and an id the database makes is new on every seed. scripts/demo-seed.mjs signs in through the public API only, which cannot choose an id, so on a fresh test stack, after its migrations and before the seed, print these rows into its database (never `wilco`):
//   node e2e/demo-people.mjs | docker compose -p wilco exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d wilco_e2e_<slot>
// The development sign-in then finds each person by email and keeps the row. Each id draws a look of its own (drawing, tone), the ones the guide was shot with on 2026-12-07.
import { PEOPLE } from '../scripts/demo-seed.mjs';

export const IDS = {
  anna: '00000000-0000-7000-8000-000000000024', // 1, 1
  piotr: '00000000-0000-7000-8000-000000000038', // 2, 4
  jan: '00000000-0000-7000-8000-000000000050', // 4, 1
  tom: '00000000-0000-7000-8000-000000000064', // 1, 2
  maja: '00000000-0000-7000-8000-000000000073', // 1, 3
  olek: '00000000-0000-7000-8000-000000000076', // 4, 2
  ewa: '00000000-0000-7000-8000-000000000119', // 4, 3
};

/** Refuses a stack whose people were not given these ids, so a shot run never brings other faces back. */
export function checkId(who, userId) {
  if (userId !== IDS[who])
    throw new Error(
      `${who} has the id ${userId}, not ${IDS[who]}: load e2e/demo-people.mjs into the stack's database before the seed.`,
    );
}

if (import.meta.main) {
  const rows = Object.entries(IDS).map(
    ([who, id]) => `('${id}', '${PEOPLE[who].email}', '${PEOPLE[who].name}', true)`,
  );
  console.log(
    `INSERT INTO "user" (id, email, name, email_verified) VALUES\n  ${rows.join(',\n  ')};`,
  );
}

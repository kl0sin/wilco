# Try an import from Jira

<!-- also: Jira, migrate from Jira, migration, import, Atlassian, Jira Cloud, move from Jira -->

The trial import reads one Jira Cloud project, its issues and their history, into a wilco project of the same key. It is there to check wilco's history model against real data (section 13 of [the design](../superpowers/specs/2026-11-19-wilco-design.md)).

It runs on a development instance only: the command refuses to start unless `NODE_ENV` is `development` or `test`. Run it first on a throw-away database. People are matched by display name, which can attribute history to the wrong person, and history cannot be corrected once written.

## Before the run

1. Create a wilco project with the Jira project's key from the software template. It must be empty, or hold only issues imported from the same Jira site.
2. Ask the people who should be matched to sign in to wilco once. Each Jira account is matched to the one wilco person whose name equals its display name; every other account gets a disabled placeholder.
3. In the terminal you run it from, set `DATABASE_URL` as the application role. The command refuses the migration role, and refuses to start when `MIGRATION_DATABASE_URL` is set.
4. Set `JIRA_EMAIL` (the Jira administrator's email) and `JIRA_API_TOKEN`. Use a classic API token, without scopes: a scoped token is not supported. Read the token so it never reaches a file or the shell history:

   ```sh
   read -rs JIRA_API_TOKEN && export JIRA_API_TOKEN
   ```

   The command takes it from the environment only; it has no option for it.

## Run it

Run it in a plain terminal, not inside an assistant's session, because the report it prints names people from Jira:

```sh
NODE_ENV=development pnpm --filter @wilco/api import:jira -- --site https://your-site.atlassian.net --project FLT --as anna@example.com --size-field customfield_10016
```

- `--site` is required and has no default: the bare `https://` address of the site.
- `--as` is the email of a wilco person who is Admin of the project, recorded as the one who ran the import.
- `--size-field` is optional: the id of the field that holds the size or the story points. Find it in Jira's list of fields (`/rest/api/3/field` on the site, opened in a browser where you are signed in) by its name, "Story point estimate" in team-managed projects or "Story Points" in company-managed ones. Its id is `customfield_` and digits. Story points are not converted to sizes: the report lists them.

As soon as the run ends, run `unset JIRA_API_TOKEN JIRA_EMAIL`, so no later command in that shell inherits them.

## The run folder

The command first fetches everything into a run folder, then imports from it. The folder is `~/.wilco-import/<KEY>-<time>-<hex>/`, or under `--out <folder>`.

- `--out` and `--replay` take absolute paths only: pnpm runs the script in `apps/api`, so a relative path would land inside the checkout, and the command refuses it.
- The folder holds every response Jira sent (emails blanked) and the reports. It contains people's names and avatar addresses from Jira: keep it out of the repository, git and any build context, and delete it after the trial. `.gitignore` and `.dockerignore` list `.wilco-import` in case it ends up inside the checkout.

To rework the mapping without asking Jira again, start a fresh database and replay the folder. A replay needs no Jira variables:

```sh
NODE_ENV=development pnpm --filter @wilco/api import:jira -- --replay /absolute/path/to/the/run/folder --project FLT --as anna@example.com
```

Running the import again, or replaying it, writes nothing that is already there.

## If something goes wrong

| You see                                                           | It means, and what to do                                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A stop while fetching (401, 429, an error, a timeout, a redirect) | Nothing was written to wilco. The message names the request; for a 429 it gives Jira's `Retry-After` and reason. Run again later; a fetch is never resumed. |
| An issue named as skipped in the report                           | The database refused it (a value it cannot store, a time in the future), or the mapping cannot handle it. The run went on.                       |
| The project takes no new issues after a failure                   | The import holds a lock while it runs. Run again with `--replay` of the same folder to finish. If a replay keeps failing, clear the lock as the migration role: `update project set importing_since = null where key = 'FLT';` |

## Placeholders

Placeholders are disabled people without a role. They cannot sign in, do not appear on the people screen, and show only in imported history and as imported assignees. They can be renamed only with SQL on the database, and never deleted, because history refers to them.

## After the trial

The report ends with what looked wrong in the history model. Copy its numbers, never names, keys or text from Jira, into [docs/release/import-trial-findings.md](../release/import-trial-findings.md).
